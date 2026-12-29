import type { EditWrite } from '../../db/desktop/standaloneEdits';
import { publicLabel } from '../../db/desktop/formalText';
import {
  participantRequest,
  participantReceiptRequest,
} from '../../db/desktop/standaloneParticipant';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { existsSync, lstatSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, relative, sep, isAbsolute } from 'node:path';
import { parseArgs } from 'node:util';
import { z } from 'zod';
import {
  callStandaloneSpeaker,
  callStandaloneEdit,
  callStandaloneParticipant,
  SpeakerApprovalError,
  SpeakerRequestError,
} from '../../db/desktop/desktopCall';
import { InvalidLibrary, ProjectBusy } from '../../db/desktop/readOnlyProject';
import { desktopOperations } from '../../db/desktop/operationContract';

const contract = desktopOperations['speakers.create'].standaloneWrite!;
const full = desktopOperations['participants.save'].standaloneWrite!;
export const participantCommand = 'participants.create';
const text = z.string().regex(/\S/);
const payload = z.strictObject({
  operationId: text,
  name: text.regex(publicLabel),
  code: text.regex(publicLabel).optional(),
});
const speakerReceiptRequest = payload.extend({ name: text, code: text.optional() });
const common = {
  schemaVersion: z.literal(1),
  command: z.literal('speakers.create'),
  projectId: text,
  undo: z.literal('none'),
};
const output = z.union([
  z.strictObject({
    ...common,
    status: z.literal('preview'),
    code: text.regex(publicLabel),
    confirmation: text,
  }),
  z.strictObject({ ...common, status: z.literal('committed'), speakerId: text }),
  z.strictObject({ ...common, status: z.enum(['not-submitted', 'conflict']) }),
]);
export function speakerSummary(purpose: string, participant = false) {
  return {
    id: participant ? 'cli.participantCreate' : 'cli.speakerCreate',
    domain: participant ? 'participants' : 'speakers',
    command: participant ? participantCommand : contract.method,
    branch: 'directory',
    revision: 1,
    purpose,
    effect: 'projectWrite',
    entry: 'cli',
    availability: 'requiresProject',
    conditions: ['existingProject', 'supportedFormat', 'exclusiveAccess', 'explicitConfirmation'],
  };
}
const participantCommon = { ...common, command: z.literal(participantCommand) };
const participantOutput = z.union([
  z.strictObject({
    ...participantCommon,
    status: z.literal('preview'),
    code: text.regex(publicLabel),
    confirmation: text,
  }),
  z.strictObject({ ...participantCommon, status: z.literal('committed'), participantId: text }),
  z.strictObject({ ...participantCommon, status: z.enum(['not-submitted', 'conflict']) }),
]);
export function speakerDetail(purpose: string, participant = false) {
  return {
    ...speakerSummary(purpose, participant),
    scope: 'project',
    protocol: 'json',
    projectWrite: true,
    network: false,
    undo: 'none',
    receipt: participant ? full.receipt : contract.receipt,
    preview: 'default',
    authorization: 'explicitConfirmation',
    confirmationLifetimeSeconds: 300,
    exitCodes: { success: 0, failed: 1, usageOrExpired: 2, busy: 3, invalid: 4, conflict: 6 },
    inputSchema: z.toJSONSchema(participant ? participantRequest : payload, { target: 'draft-7' }),
    verifyInputSchema: z.toJSONSchema(
      participant ? participantReceiptRequest : speakerReceiptRequest,
      { target: 'draft-7' },
    ),
    outputSchema: z.toJSONSchema(participant ? participantOutput : output, { target: 'draft-7' }),
    examples: {
      valid: participant
        ? {
            operationId: 'unique-operation-id',
            projectId: 'project-id',
            fields: { name: '<display-name>' },
          }
        : { operationId: 'unique-operation-id', name: '<display-name>' },
      invalid: { name: '' },
      argv: [
        participant ? participantCommand : contract.method,
        'sample-project',
        '--input',
        'request.json',
        '--json',
      ],
      commit: ['--confirm', '<confirmation>'],
      verify: ['--verify'],
    },
  };
}

// A profile secret authenticates the short-lived preview across invocations. No plan is persisted.
function key(profile: string, folder: string, create: boolean) {
  const dir = realpathSync(profile);
  const rel = relative(realpathSync(folder), dir);
  if (!rel || (!rel.startsWith('..' + sep) && rel !== '..' && !isAbsolute(rel)))
    throw new SpeakerApprovalError();
  const file = join(dir, '.cli-preview-key');
  if (create && !existsSync(file)) {
    try {
      writeFileSync(file, randomBytes(32), { flag: 'wx', mode: 0o600 });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
  }
  const info = lstatSync(file);
  if (!info.isFile() || info.size !== 32 || info.nlink !== 1) throw new SpeakerApprovalError();
  const secret = readFileSync(file);
  if (secret.length !== 32) throw new SpeakerApprovalError();
  return secret;
}
function sign(method: string, secret: Buffer, basis: string, issued: number) {
  return (
    issued +
    '.' +
    createHmac('sha256', secret)
      .update(JSON.stringify([method, issued, basis]))
      .digest('hex')
  );
}
export function speakerCommand(argv: string[], profile: string, edit?: EditWrite) {
  const participant = argv[0] === participantCommand;
  const method = edit ? edit.command : participant ? participantCommand : 'speakers.create';
  const recoveryHint = edit
    ? `jieyu schema ${edit.id} --json`
    : participant
      ? 'jieyu schema cli.participantCreate --json'
      : 'jieyu schema cli.speakerCreate --json';
  function reply(exitCode: number, result: object) {
    return {
      exitCode,
      stdout: JSON.stringify({ schemaVersion: 1, command: method, ...result }) + '\n',
      stderr: '',
    };
  }
  function failure(exitCode: number, error: string, recovery: string) {
    return reply(exitCode, { error, recovery });
  }
  let parsed;
  try {
    const { positionals, values, tokens } = parseArgs({
      args: argv,
      allowPositionals: true,
      tokens: true,
      options: {
        input: { type: 'string' },
        confirm: { type: 'string' },
        verify: { type: 'boolean' },
        json: { type: 'boolean' },
      },
    });
    const options = tokens.filter((t) => t.kind === 'option').map((t) => t.name);
    const [command, folder] = positionals;
    if (
      command !== method ||
      !folder?.trim() ||
      positionals.length !== 2 ||
      !values.json ||
      !values.input ||
      new Set(options).size !== options.length ||
      (values.confirm !== undefined && (values.verify || !values.confirm))
    )
      throw Error();
    const info = lstatSync(values.input);
    if (!info.isFile() || info.size > 65536) throw Error();
    const schema = edit
      ? edit.schema
      : participant
        ? values.verify
          ? participantReceiptRequest
          : participantRequest
        : values.verify
          ? speakerReceiptRequest
          : payload;
    const request = schema.parse(
      JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(values.input))),
    );
    parsed = { folder, request, confirm: values.confirm, verify: values.verify };
  } catch {
    return failure(2, 'usage', recoveryHint);
  }
  const { folder, request, confirm, verify } = parsed;
  try {
    const mode = verify ? 'verify' : confirm ? 'commit' : 'preview';
    const authorize = (basis: string) => {
      if (!confirm || !/^\d{13}\.\w{64}$/.test(confirm)) return false;
      const issued = Number(confirm.split('.')[0]);
      const age = Date.now() - issued;
      if (age < 0 || age >= 300000) return false;
      try {
        return timingSafeEqual(
          Buffer.from(confirm),
          Buffer.from(sign(method, key(profile, folder, false), basis, issued)),
        );
      } catch {
        return false;
      }
    };
    const result = edit
      ? callStandaloneEdit(folder, edit.command, request, mode, authorize)
      : participant
        ? callStandaloneParticipant(
            folder,
            participantReceiptRequest.parse(request),
            mode,
            authorize,
          )
        : 'name' in request && typeof request.name === 'string'
          ? callStandaloneSpeaker(
              folder,
              {
                operationId: request.operationId,
                name: request.name,
                ...('code' in request && request.code !== undefined ? { code: request.code } : {}),
              },
              mode,
              authorize,
            )
          : undefined;
    if (!result) throw new SpeakerRequestError();
    if (participant && result.status === 'committed' && 'speakerId' in result)
      return reply(0, {
        status: result.status,
        projectId: result.projectId,
        participantId: result.speakerId,
        undo: 'none',
      });
    if (result.status === 'preview') {
      const { basis, ...preview } = result;
      return reply(0, {
        ...preview,
        undo: 'none',
        confirmation: sign(method, key(profile, folder, true), basis, Date.now()),
      });
    }
    return reply(result.status === 'conflict' ? 6 : 0, { ...result, undo: 'none' });
  } catch (error) {
    if (error instanceof SpeakerApprovalError)
      return failure(2, 'invalidConfirmation', 'previewAgain');
    if (error instanceof SpeakerRequestError) return failure(2, 'usage', recoveryHint);
    if (error instanceof InvalidLibrary) return failure(4, 'invalid', 'checkProject');
    if (error instanceof ProjectBusy) return failure(3, 'busy', 'closeProject');
    return failure(1, 'failed', 'verifySameRequest');
  }
}
