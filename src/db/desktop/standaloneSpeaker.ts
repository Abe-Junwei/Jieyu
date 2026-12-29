import {
  checkedEdit,
  editIdentity,
  editPreview,
  saveEdit,
  type EditAction,
  type EditWrite,
} from './standaloneEdits';
import { publicLabel } from './formalText';
import {
  checkedParticipant,
  saveStandaloneParticipant,
  previewParticipant,
  type ParticipantRequest,
} from './standaloneParticipant';
import { readProfile } from './speakers';
import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import { closeSync, lstatSync, openSync, readSync } from 'node:fs';
import { join } from 'node:path';
import { projectLease } from '../../desktop/skeleton/projectLock';
import { requiredDefinitionIds } from './customFields';
import { inspectEditReceipt, receiptOf } from './editReceipts';
import { assertDatabaseInsideFolder, acceptedSchema } from './openProject';
import { desktopOperations } from './operationContract';
import { codeKey, planCode } from './personSerials';
import { getProjectIdentity } from './projectIdentity';
import { assertProjectBusinessIntegrity } from './projectIntegrity';
import { guardProjectWrites } from './projectWriteLease';
import { InvalidLibrary, withReadOnlyProject } from './readOnlyProject';
import { createDirectorySpeaker } from './speakerHistory';

export class SpeakerRequestError extends Error {}
export class SpeakerApprovalError extends Error {}
type Request = { operationId: string; name: string; code?: string | undefined };
type Db = InstanceType<typeof Database>;
type Mode = 'preview' | 'commit' | 'verify';
type Result =
  | { status: 'preview'; projectId: string; code: string; basis: string }
  | { status: 'committed'; projectId: string; speakerId: string }
  | { status: 'not-submitted' | 'conflict'; projectId: string };

function checked(request: Request, verify: boolean) {
  const contract = desktopOperations['speakers.create'];
  const access = contract.standaloneWrite;
  if (
    access?.method !== 'speakers.create' ||
    access.receipt !== 'speakerCreate' ||
    access.operationId !== 'required' ||
    access.preview !== 'required'
  )
    throw new SpeakerRequestError();
  try {
    const input = contract.check(request);
    if (
      input.viewScope ||
      input.name === null ||
      (!verify && !publicLabel.test(input.name)) ||
      input.name.trim() === '' ||
      Object.values(input).some(
        (v) => typeof v === 'string' && (v.includes('\0') || /[\uD800-\uDFFF]/u.test(v)),
      )
    )
      throw new SpeakerRequestError();
    if (input.code !== undefined) {
      if (!verify && !publicLabel.test(input.code)) throw new SpeakerRequestError();
      codeKey(input.code);
    }
    return { input: { ...input, name: input.name }, kind: access.receipt };
  } catch {
    throw new SpeakerRequestError();
  }
}

// Hash under a SQLite transaction. DELETE mode ensures the file is the whole snapshot.
function basisFor(
  fd: number,
  folder: string,
  projectId: string,
  request: object,
  code: string,
  method: string,
) {
  const digest = createHash('sha256').update(
    JSON.stringify([method, folder, projectId, request, code]),
  );
  const block = Buffer.allocUnsafe(65536);
  let count;
  while ((count = readSync(fd, block, 0, block.length, null)) > 0)
    digest.update(block.subarray(0, count));
  return digest.digest('hex');
}

export function callStandaloneSpeaker(
  path: string,
  request: Request,
  mode: Mode,
  authorize?: (basis: string) => boolean,
) {
  return standalone(path, checked(request, mode === 'verify'), mode, authorize);
}
export function callStandaloneParticipant(
  path: string,
  request: ParticipantRequest,
  mode: Mode,
  authorize?: (basis: string) => boolean,
) {
  let input;
  try {
    input = checkedParticipant(request, mode === 'verify');
  } catch {
    throw new SpeakerRequestError();
  }
  return standalone(path, { kind: 'participantSave', input }, mode, authorize);
}

export function callStandaloneEdit(
  path: string,
  method: EditWrite['command'],
  request: unknown,
  mode: Mode,
  authorize?: (basis: string) => boolean,
) {
  let action;
  try {
    action = checkedEdit(method, request);
  } catch {
    throw new SpeakerRequestError();
  }
  return standalone(path, action, mode, authorize);
}

type PersonAction =
  ReturnType<typeof checked> | { kind: 'participantSave'; input: ParticipantRequest };
type EditResult =
  | ({ status: 'preview'; projectId: string; basis: string } & ReturnType<typeof editPreview>)
  | ({ status: 'committed'; projectId: string } & NonNullable<ReturnType<typeof editIdentity>>)
  | { status: 'not-submitted' | 'conflict'; projectId: string };
function standalone(
  path: string,
  action: PersonAction,
  mode: Mode,
  authorize?: (basis: string) => boolean,
): Result;
function standalone(
  path: string,
  action: EditAction,
  mode: Mode,
  authorize?: (basis: string) => boolean,
): EditResult;
function standalone(
  path: string,
  action: PersonAction | EditAction,
  mode: Mode,
  authorize?: (basis: string) => boolean,
): Result | EditResult {
  if (!['preview', 'verify', 'commit'].includes(mode)) throw new SpeakerRequestError();
  const { input, kind } = action;
  const method =
    'method' in action
      ? action.method
      : kind === 'participantSave'
        ? 'participants.save'
        : 'speakers.create';
  return withReadOnlyProject<Result | EditResult>(path, (reader, folder) => {
    const lease = projectLease(folder);
    const file = join(folder, 'project.sqlite');
    let fd: number | undefined;
    function execute(db: Db): Result | EditResult {
      const projectId = getProjectIdentity(db)?.id;
      if (projectId === undefined || projectId === '') throw new InvalidLibrary();
      if (
        ('projectId' in action && action.projectId !== projectId) ||
        (kind === 'participantSave' && input.projectId !== projectId)
      )
        throw new SpeakerRequestError();
      const { operationId } = input;
      const row = receiptOf(db, operationId);
      if (row && row.kind !== kind) return { status: 'conflict', projectId };
      const existing = inspectEditReceipt(db, { operationId, kind, payload: { ...input } });
      if (existing.status === 'committed') {
        if ('method' in action) {
          const identity = editIdentity(db, action, existing.result);
          if (!identity) return { status: 'conflict', projectId };
          return { status: 'committed', projectId, ...identity };
        }
        const speakerId = (existing.result as { id: string }).id;
        if (kind === 'participantSave' && !readProfile(db, speakerId))
          return { status: 'conflict', projectId };
        return { status: 'committed', projectId, speakerId };
      }
      if (existing.status === 'conflict' || mode === 'verify')
        return { status: existing.status, projectId };
      assertProjectBusinessIntegrity(db);
      if (kind !== 'participantSave' && kind !== 'speakerCreate') {
        if (!('method' in action)) throw new SpeakerRequestError();
        fd = openSync(file, 'r');
        const basis = basisFor(
          fd,
          folder,
          projectId,
          'layerId' in action ? { ...input, layerId: action.layerId } : input,
          '',
          method,
        );
        if (mode === 'preview') {
          try {
            return { status: 'preview', projectId, basis, ...editPreview(db, action, folder) };
          } catch {
            throw new SpeakerRequestError();
          }
        }
        if (authorize?.(basis) !== true) throw new SpeakerApprovalError();
        lease.check();
        const identity = editIdentity(db, action, saveEdit(db, action, folder));
        if (!identity) throw new SpeakerRequestError();
        lease.check();
        return { status: 'committed', projectId, ...identity };
      }
      const { code } = planCode(
        db,
        kind === 'participantSave'
          ? (input.fields.code?.trim() ?? '') !== ''
            ? input.fields.code
            : undefined
          : input.code,
      );
      if (
        (kind === 'speakerCreate' && requiredDefinitionIds(db, 'speaker').length > 0) ||
        db.prepare('SELECT 1 FROM speakers WHERE code_key=?').get(codeKey(code)) !== undefined
      )
        return { status: 'conflict', projectId };
      fd = openSync(file, 'r');
      const basis = basisFor(fd, folder, projectId, input, code, method);
      if (mode === 'preview' && kind === 'participantSave') {
        try {
          previewParticipant(db, input);
        } catch {
          throw new SpeakerRequestError();
        }
      }
      if (mode === 'preview') return { status: 'preview', projectId, code, basis };
      if (authorize?.(basis) !== true) throw new SpeakerApprovalError();
      lease.check();
      const person =
        kind === 'participantSave'
          ? readProfile(db, saveStandaloneParticipant(db, input).id)
          : createDirectorySpeaker(db, null, input);
      if (!person || person.code !== code) throw new InvalidLibrary();
      lease.check();
      return { status: 'committed', projectId, speakerId: person.id };
    }
    try {
      if (mode !== 'commit') return reader.transaction(() => execute(reader))();
      // Never recover a journal or create a library in an independent write.
      for (const suffix of ['-journal', '-wal', '-shm']) {
        if (lstatSync(file + suffix, { throwIfNoEntry: false })) throw new InvalidLibrary();
      }
      assertDatabaseInsideFolder(folder, file);
      const writer = new Database(file, { fileMustExist: true });
      try {
        writer.pragma('foreign_keys = ON');
        guardProjectWrites(writer, lease.check);
        return writer.transaction(() => {
          if (!acceptedSchema(writer)) throw new InvalidLibrary();
          return execute(writer);
        })();
      } finally {
        writer.close();
      }
    } finally {
      // On POSIX closing any descriptor for the file releases process-wide
      // advisory locks, so this must follow transaction completion.
      if (fd !== undefined) closeSync(fd);
    }
  });
}
