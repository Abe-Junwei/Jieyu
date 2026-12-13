import type Database from 'better-sqlite3';
import { withEditReceipt } from './editReceipts';
import { blockMediaRestore } from './mediaCleanup';
import { getProjectIdentity } from './projectIdentity';
import { assertAssetFileDigest, managedAssetPath } from './projectAssetFiles';
import { projectFolder } from './manuscriptSourceAlignment';
import { rejectPendingSourceEdit } from './sourceAlignmentGuard';
import { manuscriptScope, rememberHistoryFrame } from './sessionHistory';

type Db = InstanceType<typeof Database>;
type Cycle = {
  id: string;
  deleted_at: string | null;
  retain_until: string | null;
  reminder_shown_at: string | null;
};
type Linked = Cycle & { asset_id: string; lifecycle_generation: number };
type State = { media: Cycle & { sha256: string; relpath: string }; linked: Linked[] };
export type MediaLifecycleUndo = { id: string; before: State; after: State };

function state(db: Db, id: string): State {
  const media = db
    .prepare(
      'SELECT id,sha256,relpath,deleted_at,retain_until,reminder_shown_at FROM media WHERE id=?',
    )
    .get(id) as State['media'] | undefined;
  if (!media) throw new Error('media is missing');
  const linked = db
    .prepare(
      `SELECT id,asset_id,lifecycle_generation,deleted_at,retain_until,reminder_shown_at FROM manuscripts
 WHERE asset_id IN (SELECT id FROM project_assets WHERE media_id=?) ORDER BY id`,
    )
    .all(id) as Linked[];
  for (const row of linked) rejectPendingSourceEdit(db, row.id);
  return { media, linked };
}
export function changeMediaLifecycle<T>(
  ctx: { db: Db; sessionId: string },
  kind: 'media.delete' | 'media.restoreRegistered',
  input: { id: string; operationId?: string },
  write: () => T,
) {
  const { id, operationId } = input;
  const { db, sessionId } = ctx;
  return withEditReceipt(
    db,
    { kind, operationId, payload: { ...input }, manuscriptId: () => null },
    () => {
      const before = state(db, id);
      const result = write();
      const after = state(db, id);
      const project = getProjectIdentity(db);
      if (!project) throw new Error('project is missing');
      rememberHistoryFrame(sessionId, { kind: 'mediaLifecycle', undo: { id, before, after } }, [
        `project/${project.id}`,
        ...before.linked.map((row) => manuscriptScope(row.id)),
      ]);
      return result;
    },
  );
}

function comparable({ media, linked }: State) {
  // A reminder can be shown while a deletion is still undoable.
  return JSON.stringify([media, linked], (key, value: unknown) =>
    key === 'reminder_shown_at' ? undefined : value,
  );
}
export function replayMediaLifecycle(db: Db, undo: MediaLifecycleUndo, forward: boolean) {
  const live = state(db, undo.id),
    expected = forward ? undo.before : undo.after,
    target = forward ? undo.after : undo.before;
  if (comparable(live) !== comparable(expected)) throw new Error('media lifecycle is stale');
  blockMediaRestore(db, undo.id);
  if (target.media.deleted_at === null) {
    const folder = projectFolder(db);
    if (folder === undefined) throw new Error('media folder missing');
    assertAssetFileDigest(managedAssetPath(folder, target.media.relpath), target.media.sha256);
  }
  const media = target.media;
  db.prepare('UPDATE media SET deleted_at=?,retain_until=?,reminder_shown_at=? WHERE id=?').run(
    media.deleted_at,
    media.retain_until,
    media.reminder_shown_at,
    media.id,
  );
  for (const [i, row] of target.linked.entries()) {
    const from = live.linked[i]!;
    if (row.deleted_at === from.deleted_at && row.retain_until === from.retain_until) continue;
    if (
      db
        .prepare("SELECT 1 FROM model_runs WHERE manuscript_id=? AND status='running'")
        .get(row.id) !== undefined
    )
      throw new Error('manuscript has a running task');
    const transition = row.deleted_at !== from.deleted_at;
    db.prepare(
      `UPDATE manuscripts SET deleted_at=?,retain_until=?,reminder_shown_at=?,lifecycle_generation=lifecycle_generation+?,updated_at=? WHERE id=?`,
    ).run(
      row.deleted_at,
      row.retain_until,
      transition ? row.reminder_shown_at : from.reminder_shown_at,
      Number(transition),
      new Date().toISOString(),
      row.id,
    );
  }
  const saved = state(db, undo.id);
  undo.before = forward ? live : saved;
  undo.after = forward ? saved : live;
}
