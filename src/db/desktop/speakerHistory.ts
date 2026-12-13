import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { getSpeaker, createSpeaker, type Speaker, type SpeakerFieldRevisions } from './speakers';
import { patchSpeaker, type SpeakerPatch } from './speakerFields';
import { editHistory, historyHoldsIds, rememberHistoryFrame } from './sessionHistory';
import { getProjectIdentity } from './projectIdentity';
import { withEditReceipt } from './editReceipts';
import { writeRequiredFieldValues } from './customFields';

type Db = InstanceType<typeof Database>;
type Field = keyof SpeakerFieldRevisions;
type Delta = {
  field: Field;
  before: Speaker[Field];
  after: Speaker[Field];
  revision: number;
  neighbor: number;
};
export type SpeakerUndo = { sessionId: string; id: string } & (
  { created: Speaker } | { changes: Delta[] }
);

function remember(db: Db, undo: SpeakerUndo) {
  const project = getProjectIdentity(db);
  if (!project) throw new Error('project is missing');
  rememberHistoryFrame(undo.sessionId, { kind: 'speaker', undo: structuredClone(undo) }, [
    `project/${project.id}`,
  ]);
}
export function createDirectorySpeaker(
  db: Db,
  sessionId: string,
  input: { name: string; operationId?: string },
) {
  return withEditReceipt(
    db,
    {
      operationId: input.operationId,
      kind: 'speakerCreate',
      payload: { name: input.name },
      manuscriptId: () => null,
    },
    () => {
      const created = createSpeaker(db, input);
      remember(db, { sessionId, id: created.id, created });
      return created;
    },
  );
}
export function editDirectorySpeaker(db: Db, sessionId: string, input: SpeakerPatch) {
  const before = getSpeaker(db, input.id);
  const after = patchSpeaker(db, input);
  if (before) {
    const changes = (Object.keys(before.revisions) as Field[])
      .filter((field) => before.revisions[field] !== after.revisions[field])
      .map((field) => ({
        field,
        before: before[field],
        after: after[field],
        revision: after.revisions[field],
        neighbor: before.revisions[field],
      }));
    if (changes.length > 0) remember(db, { sessionId, id: input.id, changes });
  }
  return after;
}
function stale(): never {
  throw new Error('speaker undo is stale');
}
function referenced(db: Db, sessionId: string, id: string) {
  for (const scope of editHistory().books.get(sessionId)?.keys() ?? []) {
    if (scope.startsWith('manuscript/') && historyHoldsIds(sessionId, scope, new Set([id])))
      return true;
  }
  return (
    db
      .prepare(
        `SELECT 1 FROM units WHERE speaker_id=@id
 UNION ALL SELECT 1 FROM layer_lane_locks WHERE speaker_id=@id
 UNION ALL SELECT 1 FROM custom_field_values WHERE (target_type='speaker' AND target_id=@id)
 OR EXISTS (SELECT 1 FROM json_tree(value_json) WHERE atom=@id)
 LIMIT 1`,
      )
      .get({ id }) !== undefined
  );
}
export function replaySpeaker(db: Db, undo: SpeakerUndo, redo: boolean) {
  const { id, sessionId } = undo;
  const current = getSpeaker(db, id);
  if ('created' in undo) {
    const created = undo.created;
    if (redo) {
      if (current) stale();
      writeRequiredFieldValues(db, 'speaker', id, undefined);
      db.prepare(
        'INSERT INTO speakers(id,name,created_at,updated_at,field_revisions_json) VALUES (?,?,?,?,?)',
      ).run(
        id,
        created.name,
        created.createdAt,
        created.updatedAt,
        JSON.stringify(created.revisions),
      );
    } else {
      if (
        !current ||
        JSON.stringify(current) !== JSON.stringify(created) ||
        referenced(db, sessionId, id)
      )
        stale();
      db.prepare('DELETE FROM speakers WHERE id=?').run(id);
    }
    return;
  }
  if (!current) stale();
  const input: SpeakerPatch = { operationId: randomUUID(), id };
  for (const { field, before, after, revision } of undo.changes) {
    if (
      current.revisions[field] !== revision ||
      JSON.stringify(current[field]) !== JSON.stringify(redo ? before : after)
    )
      stale();
    Object.assign(input, { [field]: { expectedRevision: revision, value: redo ? after : before } });
  }
  const book = editHistory()
    .books.get(sessionId)
    ?.get(`project/${getProjectIdentity(db)!.id}`);
  const stack = redo ? book?.redo : book?.undo;
  if (!stack) stale();
  const result = patchSpeaker(db, input);
  // Rebase only the adjacent steps for these fields. Never bless a newer external edit.
  for (const change of undo.changes) {
    const { field, revision, neighbor } = change;
    change.neighbor = revision;
    change.revision = result.revisions[field];
    for (let i = stack.length - 2; i >= 0; i--) {
      const edit = stack[i]!.edit;
      if (edit.kind !== 'speaker' || edit.undo.id !== id) continue;
      if ('created' in edit.undo) {
        if (edit.undo.created.revisions[field] === neighbor) {
          edit.undo.created.revisions[field] = change.revision;
          edit.undo.created.updatedAt = result.updatedAt;
        }
        break;
      }
      const next = edit.undo.changes.find((item) => item.field === field);
      if (!next) continue;
      if (next.revision === neighbor) next.revision = change.revision;
      break;
    }
  }
}
