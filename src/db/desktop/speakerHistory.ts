import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { createSpeaker, readProfile, getSpeaker, type Profile } from './speakers';
import {
  patchSpeaker,
  patchFields,
  fieldRevision,
  type PatchField,
  type SpeakerPatch,
} from './speakerFields';
import { editHistory, historyHoldsIds, rememberHistoryFrame } from './sessionHistory';
import { getProjectIdentity } from './projectIdentity';
import { withEditReceipt } from './editReceipts';
import { writeRequiredFieldValues } from './customFields';
import { languageDetails, roleBasis } from './personCatalog';
import { isPersonReferenced } from './personReferences';
import { codeKey } from './personSerials';
import { advanceParticipant } from './participantHistory';

type Db = InstanceType<typeof Database>;
type Delta = {
  field: PatchField;
  before: Profile[PatchField];
  after: Profile[PatchField];
  revision: number;
  neighbor: number;
};
type Details = ReturnType<typeof languageDetails>;
export type SpeakerUndo = { sessionId: string; id: string } & (
  | { created: Profile; evidenceRevision: number }
  | {
      changes: Delta[];
      revision: number;
      neighbor: number;
      languages?: { before: Details; after: Details };
      terms?: ReturnType<typeof roleBasis>;
    }
);

function remember(db: Db, undo: SpeakerUndo) {
  const project = getProjectIdentity(db);
  if (!project) throw Error('project is missing');
  rememberHistoryFrame(undo.sessionId, { kind: 'speaker', undo: structuredClone(undo) }, [
    `project/${project.id}`,
  ]);
}
export function createDirectorySpeaker(
  db: Db,
  sessionId: string | null,
  input: { name: string | null; code?: string; operationId: string },
) {
  const { id } = withEditReceipt(
    db,
    {
      operationId: input.operationId,
      kind: 'speakerCreate',
      payload: input,
      manuscriptId: () => null,
    },
    () => {
      const { id } = createSpeaker(db, input);
      const created = readProfile(db, id);
      if (!created) throw Error('speaker readback failed');
      if (sessionId !== null) remember(db, { sessionId, id, created, evidenceRevision: 0 });
      return { id };
    },
  );
  const speaker = getSpeaker(db, id);
  if (!speaker) throw Error('speaker is missing');
  return speaker;
}
export function editDirectorySpeaker(db: Db, sessionId: string, input: SpeakerPatch) {
  const before = readProfile(db, input.id);
  const previous = input.catalogLanguages ? languageDetails(db, input.id) : undefined;
  const reading = patchSpeaker(db, input);
  const after = readProfile(db, input.id);
  if (!before || !after) throw Error('speaker is missing');
  const changes = patchFields
    .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
    .map((field) => ({
      field,
      before: before[field],
      after: after[field],
      revision: fieldRevision(after, field),
      neighbor: fieldRevision(before, field),
    }));
  if (changes.length > 0) {
    remember(db, {
      sessionId,
      id: input.id,
      changes,
      revision: after.profileRevision,
      neighbor: before.profileRevision,
      ...(previous && changes.some((c) => c.field === 'catalogLanguages')
        ? { languages: { before: previous, after: languageDetails(db, input.id) } }
        : {}),
      ...(changes.some((c) => c.field === 'projectRoles')
        ? { terms: roleBasis(db, [...(before.projectRoles ?? []), ...(after.projectRoles ?? [])]) }
        : {}),
    });
  }
  return reading;
}
function stale(): never {
  throw Error('speaker undo is stale');
}
export function speakerReferenced(db: Db, sessionId: string, id: string, exceptScope?: string) {
  for (const scope of editHistory().books.get(sessionId)?.keys() ?? []) {
    if (
      scope !== exceptScope &&
      scope.startsWith('manuscript/') &&
      historyHoldsIds(sessionId, scope, new Set([id]))
    )
      return true;
  }
  return isPersonReferenced(db, id);
}

// Only the next edit of this identity can inherit the restored profile's revision.
// The redo stack is a transaction-local copy. Never update an unrelated stale basis.
export function restoreProfileRevision(
  db: Db,
  sessionId: string,
  id: string,
  revision: number,
  updated: string,
) {
  const stack = editHistory()
    .books.get(sessionId)
    ?.get(`project/${getProjectIdentity(db)!.id}`)?.redo;
  if (!stack || !Number.isSafeInteger(revision + 1)) stale();
  const restored = {
    profileRevision: revision + 1,
    updatedAt: new Date(Math.max(Date.now(), Date.parse(updated) + 1)).toISOString(),
  };
  for (let i = stack.length - 2; i >= 0; i--) {
    const edit = stack[i]!.edit;
    if (edit.kind === 'participant' && edit.undo.id === id) {
      advanceParticipant(edit.undo.before, revision, restored);
      break;
    }
    if (edit.kind !== 'speaker' || edit.undo.id !== id) continue;
    if ('changes' in edit.undo && edit.undo.revision === revision) edit.undo.revision++;
    break;
  }
  return restored;
}

export function replaySpeaker(db: Db, undo: SpeakerUndo, redo: boolean) {
  const { id, sessionId } = undo;
  const current = readProfile(db, id);
  if ('created' in undo) {
    const created = undo.created;
    if (redo) {
      if (current) stale();
      Object.assign(
        created,
        restoreProfileRevision(db, sessionId, id, created.profileRevision, created.updatedAt),
      );
      db.prepare(
        'INSERT INTO speakers(id,name,code,code_key,created_at,updated_at,field_revisions_json,profile_revision,evidence_revision) VALUES(?,?,?,?,?,?,?,?,?)',
      ).run(
        id,
        created.name,
        created.code,
        codeKey(created.code),
        created.createdAt,
        created.updatedAt,
        JSON.stringify(created.revisions),
        created.profileRevision,
        undo.evidenceRevision,
      );
      writeRequiredFieldValues(db, 'speaker', id, undefined);
      if (
        JSON.stringify(readProfile(db, id)) !== JSON.stringify(created) ||
        db
          .prepare('SELECT 1 FROM speakers WHERE id=? AND evidence_revision=?')
          .get(id, undo.evidenceRevision) === undefined
      )
        stale();
    } else {
      if (
        !current ||
        JSON.stringify(current) !== JSON.stringify(created) ||
        db
          .prepare('SELECT 1 FROM speakers WHERE id=? AND evidence_revision=?')
          .get(id, undo.evidenceRevision) === undefined ||
        speakerReferenced(db, sessionId, id)
      )
        stale();
      db.prepare('DELETE FROM speakers WHERE id=?').run(id);
      if (readProfile(db, id)) stale();
    }
    return;
  }
  if (!current) stale();
  const input: SpeakerPatch = { operationId: randomUUID(), id };
  if (
    undo.languages &&
    JSON.stringify(languageDetails(db, id)) !==
      JSON.stringify(redo ? undo.languages.before : undo.languages.after)
  )
    stale();
  if (
    undo.terms &&
    JSON.stringify(
      roleBasis(
        db,
        undo.terms.map((t) => t.id),
      ),
    ) !== JSON.stringify(undo.terms)
  )
    stale();
  for (const { field, before, after, revision } of undo.changes) {
    const expectedRevision =
      field === 'projectRoles' || field === 'catalogLanguages' ? undo.revision : revision;
    if (
      fieldRevision(current, field) !== expectedRevision ||
      JSON.stringify(current[field]) !== JSON.stringify(redo ? before : after)
    )
      stale();
    Object.assign(input, { [field]: { expectedRevision, value: redo ? after : before } });
  }
  const book = editHistory()
    .books.get(sessionId)
    ?.get(`project/${getProjectIdentity(db)!.id}`);
  const stack = redo ? book?.redo : book?.undo;
  if (!stack) stale();
  const result = patchSpeaker(
    db,
    input,
    redo ? undo.languages?.after : undo.languages?.before,
    'history',
  );
  // Profile and scalar revisions have different neighbours in an interleaved history.
  let rebaseProfile = current.profileRevision === undo.revision;
  const profileNeighbor = undo.neighbor;
  undo.neighbor = current.profileRevision;
  undo.revision = result.profileRevision;
  const remaining = new Map(undo.changes.map((c) => [c.field, c.neighbor]));
  for (const change of undo.changes) {
    change.neighbor = change.revision;
    change.revision = fieldRevision(result, change.field);
  }
  for (let i = stack.length - 2; i >= 0; i--) {
    const edit = stack[i]!.edit;
    if (edit.kind === 'participant' && edit.undo.id === id) {
      if (rebaseProfile)
        advanceParticipant(redo ? edit.undo.before : edit.undo.after, profileNeighbor, result);
      break;
    }
    if (edit.kind === 'manuscriptCreate') {
      const row = edit.undo.people?.entries.find((p) => p.id === id)?.profile;
      if (!row) continue;
      if (rebaseProfile && row.profile_revision === profileNeighbor) {
        row.profile_revision = result.profileRevision;
        row.field_revisions_json = JSON.stringify(result.revisions);
        row.updated_at = result.updatedAt;
      }
      break;
    }
    if (edit.kind !== 'speaker' || edit.undo.id !== id) continue;
    const adjacent = edit.undo;
    if ('created' in adjacent) {
      if (rebaseProfile && adjacent.created.profileRevision === profileNeighbor)
        adjacent.created.profileRevision = result.profileRevision;
      for (const [key, expected] of remaining) {
        if (key === 'projectRoles' || key === 'catalogLanguages') continue;
        if (adjacent.created.revisions[key] === expected)
          adjacent.created.revisions[key] = result.revisions[key];
      }
      adjacent.created.updatedAt = result.updatedAt;
      break;
    }
    if (rebaseProfile && adjacent.revision === profileNeighbor)
      adjacent.revision = result.profileRevision;
    rebaseProfile = false;
    for (const next of adjacent.changes) {
      if (remaining.get(next.field) === next.revision)
        next.revision = fieldRevision(result, next.field);
      remaining.delete(next.field);
    }
  }
}
