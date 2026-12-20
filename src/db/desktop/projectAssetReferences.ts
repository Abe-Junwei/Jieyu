import { desktopMediaFileHeld } from '../../desktop/skeleton/desktopMediaGrant';
import type Database from 'better-sqlite3';
type Sqlite = InstanceType<typeof Database>;
export type AssetFile = { kind: 'attachment' | 'media' | 'source'; id: string };
let historyHolds: (
  file: AssetFile,
  excludingAssetId?: string,
  mode?: 'undo-registration',
) => boolean = () => false;
const snapshots = new WeakSet<Sqlite>();
export function bindAssetHistoryHolds(read: typeof historyHolds): void {
  historyHolds = read;
}
const leases = new WeakMap<Sqlite, Map<string, number>>();
export function assetFileLeased(db: Sqlite, file: AssetFile): boolean {
  return (leases.get(db)?.get(`${file.kind}/${file.id}`) ?? 0) > 0;
}
export function holdAssetFile(db: Sqlite, file: AssetFile): () => void {
  const held = leases.get(db) ?? new Map<string, number>();
  leases.set(db, held);
  const key = `${file.kind}/${file.id}`;
  held.set(key, (held.get(key) ?? 0) + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const count = held.get(key) ?? 0;
    if (count <= 1) held.delete(key);
    else held.set(key, count - 1);
  };
}
export function assetFilePinned(db: Sqlite, file: AssetFile): boolean {
  return (
    snapshots.has(db) ||
    assetFileLeased(db, file) ||
    (file.kind === 'media' && desktopMediaFileHeld(file.id))
  );
}
export function assetFileHeld(db: Sqlite, file: AssetFile, excludingAssetId?: string): boolean {
  return assetFilePinned(db, file) || historyHolds(file, excludingAssetId);
}
export function registrationHeld(db: Sqlite, file: AssetFile, assetId: string) {
  return assetFilePinned(db, file) || historyHolds(file, assetId, 'undo-registration');
}
export function assetFileRegistered(db: Sqlite, file: AssetFile): boolean {
  const column = { attachment: 'file_id', media: 'media_id', source: 'source_file_id' }[file.kind];
  return (
    db.prepare(`SELECT 1 FROM project_assets WHERE ${column}=? LIMIT 1`).get(file.id) !== undefined
  );
}
export function assetFileUsed(db: Sqlite, file: AssetFile): boolean {
  if (file.kind === 'attachment')
    return (
      db.prepare('SELECT 1 FROM unit_text_audios WHERE file_id=? LIMIT 1').get(file.id) !==
      undefined
    );
  if (file.kind === 'media')
    return (
      db
        .prepare(
          `SELECT 1 FROM manuscripts WHERE asset_id IN (SELECT id FROM project_assets WHERE media_id=?)
           UNION ALL SELECT 1 FROM manuscript_source_alignments WHERE original_asset_id IN (SELECT id FROM project_assets WHERE media_id=?)
           UNION ALL SELECT 1 FROM sources WHERE media_id=? LIMIT 1`,
        )
        .get(file.id, file.id, file.id) !== undefined
    );
  const row = db.prepare('SELECT relpath FROM project_source_files WHERE id=?').get(file.id) as
    { relpath: string } | undefined;
  return (
    row !== undefined &&
    db
      .prepare(
        `SELECT 1 FROM unit_texts WHERE json_extract(provenance_json,'$.relpath')=?
    UNION ALL SELECT 1 FROM lexemes WHERE json_extract(provenance_json,'$.relpath')=? LIMIT 1`,
      )
      .get(row.relpath, row.relpath) !== undefined
  );
}
export function assetFileProtected(db: Sqlite, file: AssetFile): boolean {
  return assetFileRegistered(db, file) || assetFileUsed(db, file) || assetFileHeld(db, file);
}
export function assertAssetFileReady(db: Sqlite, file: AssetFile, allowDeletedMedia = false): void {
  if (file.kind === 'media') {
    const media = db.prepare('SELECT deleted_at FROM media WHERE id=?').get(file.id) as
      { deleted_at: string | null } | undefined;
    if (
      !media ||
      (media.deleted_at !== null && !allowDeletedMedia) ||
      db
        .prepare("SELECT 1 FROM media_cleanups WHERE media_id=? AND state IN ('intent','unknown')")
        .get(file.id) !== undefined
    )
      throw new Error('media file is unresolved');
  } else {
    const table = file.kind === 'source' ? 'project_source_files' : 'attachment_files';
    const row = db.prepare(`SELECT state FROM ${table} WHERE id=?`).get(file.id) as
      { state: string } | undefined;
    if (row?.state !== 'ready') throw new Error('attachment file is unresolved');
  }
}
/** Packaging stays synchronous: the lease and SQL snapshot cover every table and byte read. */
export function withAssetFileSnapshot<T>(db: Sqlite, run: () => T): T {
  if (snapshots.has(db)) return run();
  if (
    db
      .prepare(
        "SELECT 1 FROM attachment_files WHERE state='cleanup_unknown' UNION ALL SELECT 1 FROM project_source_files WHERE state='cleanup_unknown' UNION ALL SELECT 1 FROM media_cleanups WHERE state IN ('intent','unknown') LIMIT 1",
      )
      .get() !== undefined
  )
    throw new Error('project file cleanup is unresolved');
  snapshots.add(db);
  try {
    return db.transaction(run)();
  } finally {
    snapshots.delete(db);
  }
}

export function attachmentReferenced(db: Sqlite, fileId: string): boolean {
  return (
    assetFileRegistered(db, { kind: 'attachment', id: fileId }) ||
    assetFileUsed(db, { kind: 'attachment', id: fileId })
  );
}
export function queueUnreferencedAttachment(db: Sqlite, fileId: string): void {
  if (attachmentReferenced(db, fileId)) return;
  db.prepare(
    `UPDATE attachment_files SET state = 'cleanup_pending' WHERE id = ? AND state = 'ready'`,
  ).run(fileId);
}
