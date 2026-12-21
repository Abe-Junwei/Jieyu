import type Database from 'better-sqlite3';
import { getProjectIdentity } from './projectIdentity';
import { sessionHeldAssetId, readCommittedHistory } from './sessionHistory';
type Db = InstanceType<typeof Database>;

// Export treats the digest as the identity of the original. Its sensitive
// categories must outlive the asset row that first recorded them, including
// when a surviving copy is recycled or belongs to a different file store.
function protection(db: Db, assetId: string, sha256: string) {
  const labels = db
    .prepare('SELECT category FROM asset_sensitivity WHERE asset_id=?')
    .all(assetId) as { category: string }[];
  if (labels.length === 0) return [];
  const matches = db
    .prepare(
      `SELECT a.id FROM media m LEFT JOIN project_assets a ON a.media_id=m.id WHERE m.sha256=@sha256
    UNION ALL SELECT a.id FROM attachment_files f LEFT JOIN project_assets a ON a.file_id=f.id WHERE f.sha256=@sha256
    UNION ALL SELECT a.id FROM project_source_files s LEFT JOIN project_assets a ON a.source_file_id=s.id WHERE s.sha256=@sha256`,
    )
    .all({ sha256 }) as { id: string | null }[];
  // A registration may currently be absent but still be restorable. An
  // existing copy must not lose its inherited labels on undo and redo either.
  const project = getProjectIdentity(db);
  if (!project) return null;
  const copies = new Set(matches.map((row) => row.id));
  for (const books of readCommittedHistory().books.values()) {
    const book = books.get(`project/${project.id}`);
    if (!book) continue;
    for (const { edit } of [...book.undo, ...book.redo]) {
      if (edit.kind !== 'projectAsset' && edit.kind !== 'liftImport') continue;
      const changes = edit.kind === 'liftImport' ? edit.undo.assets : [edit.undo];
      for (const undo of changes) {
        if (undo.id === assetId) continue;
        if (
          undo.registration?.media.sha256 === sha256 ||
          (copies.has(undo.id) && (!undo.before || !undo.after))
        )
          return null;
      }
    }
  }
  const keep: { id: string; category: string }[] = [];
  for (const { id } of matches) {
    if (id === assetId) continue;
    // An unregistered copy cannot hold labels. A pending undo may own and
    // remove the same consent label, so defer purge until that history clears.
    if (id === null || sessionHeldAssetId(id)) return null;
    for (const { category } of labels) keep.push({ id, category });
  }
  return keep;
}

export function canPreserveSensitivity(db: Db, assetId: string, sha256: string) {
  return protection(db, assetId, sha256) !== null;
}

export function purgeAssetRecord(db: Db, assetId: string, sha256: string) {
  const keep = protection(db, assetId, sha256);
  if (!db.inTransaction || !keep) throw Error('asset purge blocked: held');
  const insert = db.prepare(
    'INSERT INTO asset_sensitivity(asset_id,category) VALUES(@id,@category) ON CONFLICT(asset_id,category) DO NOTHING',
  );
  for (const label of keep) insert.run(label);
  const removed = db.prepare('DELETE FROM project_assets WHERE id=?').run(assetId);
  const marked = db.prepare(
    'SELECT 1 FROM asset_sensitivity WHERE asset_id=@id AND category=@category',
  );
  if (
    removed.changes !== 1 ||
    db.prepare('SELECT 1 FROM project_assets WHERE id=?').get(assetId) !== undefined ||
    keep.some((label) => marked.get(label) === undefined)
  )
    throw Error('asset purge readback failed');
}
