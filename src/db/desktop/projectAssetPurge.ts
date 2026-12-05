import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { withEditReceipt } from './editReceipts';
import { assetContentFile, assetFileStamp, type AssetContentFile } from './projectAssetContent';
import { assetHasUsage, projectAssetUsage, type AssetLifecycleEdit } from './projectAssetLifecycle';
import { assetFileHeld, assetFilePinned } from './projectAssetReferences';
import { getProjectAsset, type ProjectAssetRow } from './projectAssets';
import { hashAssetFileSync, managedAssetPath } from './projectAssetFiles';
import { earliestPurgeAt } from './retention';
import { readCommittedHistory } from './sessionHistory';
import type { MediaTrash } from './mediaCleanup';
type Sqlite = InstanceType<typeof Database>;
const directoryId = (folder: string) => {
  const stat = lstatSync(folder, { bigint: true });
  return `${stat.dev}:${stat.ino}`;
};
export type AssetPurgeBlocker =
  | 'active'
  | 'unreminded'
  | 'retention'
  | 'referenced'
  | 'history'
  | 'pinned'
  | 'unresolved'
  | 'held'
  | null;
export interface AssetPurgeResult {
  assetId: string;
  state: 'purged' | 'failed' | 'unknown';
  fileRemoved: boolean;
}
function hasHistory(sessionId: string, assetId: string): boolean {
  for (const book of readCommittedHistory().books.get(sessionId)?.values() ?? [])
    if (
      [...book.undo, ...book.redo].some(
        (frame) =>
          (frame.edit.kind === 'projectAsset' && frame.edit.undo.id === assetId) ||
          ((frame.edit.kind === 'split' || frame.edit.kind === 'merge') &&
            frame.edit.undo.assetAllocations?.some((item) => item.before.asset.id === assetId) ===
              true),
      )
    )
      return true;
  return false;
}
function shared(db: Sqlite, file: AssetContentFile, assetId: string): boolean {
  const column = { attachment: 'file_id', media: 'media_id', source: 'source_file_id' }[
    file.file.kind
  ];
  return (
    db
      .prepare(`SELECT 1 FROM project_assets WHERE ${column}=? AND id<>? LIMIT 1`)
      .get(file.file.id, assetId) !== undefined
  );
}
function blocker(
  db: Sqlite,
  sessionId: string,
  asset: ProjectAssetRow,
  file: AssetContentFile,
  ignoreUnresolved = false,
): AssetPurgeBlocker {
  if (asset.deleted_at === null || asset.retain_until === null) return 'active';
  if (asset.reminder_shown_at === null) return 'unreminded';
  if (new Date().toISOString() < earliestPurgeAt(asset.retain_until, asset.reminder_shown_at))
    return 'retention';
  if (assetHasUsage(projectAssetUsage(db, asset.id))) return 'referenced';
  if (hasHistory(sessionId, asset.id)) return 'history';
  if (assetFilePinned(db, file.file)) return 'pinned';
  if (!ignoreUnresolved && !file.ready) return 'unresolved';
  if (!shared(db, file, asset.id) && assetFileHeld(db, file.file)) return 'held';
  return null;
}
export function previewAssetPurge(db: Sqlite, sessionId: string, assetId: string) {
  const asset = getProjectAsset(db, assetId).asset,
    file = assetContentFile(db, assetId),
    blocked = blocker(db, sessionId, asset, file);
  return {
    assetId,
    canPurge: blocked === null,
    blocker: blocked,
    removesFile: !shared(db, file, assetId),
    purgeAfter:
      asset.retain_until !== null && asset.reminder_shown_at !== null
        ? earliestPurgeAt(asset.retain_until, asset.reminder_shown_at)
        : null,
  };
}
function checked(
  db: Sqlite,
  sessionId: string,
  input: AssetLifecycleEdit,
  ignoreUnresolved = false,
): AssetContentFile {
  const asset = getProjectAsset(db, input.assetId).asset;
  if (asset.metadata_revision !== input.assetExpectedRevision)
    throw new Error('asset revision conflict');
  if (asset.lifecycle_generation !== input.assetExpectedGeneration)
    throw new Error('asset lifecycle changed');
  const file = assetContentFile(db, input.assetId),
    blocked = blocker(db, sessionId, asset, file, ignoreUnresolved);
  if (blocked !== null) throw new Error(`asset purge blocked: ${blocked}`);
  return file;
}
function markFile(
  db: Sqlite,
  file: AssetContentFile,
  input: AssetLifecycleEdit,
  state: 'unknown' | 'failed',
): void {
  if (file.file.kind === 'media') {
    if (state === 'unknown')
      db.prepare(
        "INSERT INTO media_cleanups(id,media_id,relpath,sha256,state) VALUES (?,?,?,?,'unknown')",
      ).run(input.operationId, file.file.id, file.relpath, file.sha256);
    else
      db.prepare("UPDATE media_cleanups SET state='failed' WHERE id=? AND state='unknown'").run(
        input.operationId,
      );
  } else {
    const table = file.file.kind === 'attachment' ? 'attachment_files' : 'project_source_files';
    db.prepare(`UPDATE ${table} SET state=? WHERE id=?`).run(
      state === 'unknown' ? 'cleanup_unknown' : 'ready',
      file.file.id,
    );
  }
}
function ownIntent(db: Sqlite, file: AssetContentFile, input: AssetLifecycleEdit): boolean {
  if (file.file.kind === 'media')
    return (
      db
        .prepare(
          "SELECT 1 FROM media_cleanups WHERE id=? AND media_id=? AND relpath=? AND sha256=? AND state='unknown'",
        )
        .get(input.operationId, file.file.id, file.relpath, file.sha256) !== undefined
    );
  const table = file.file.kind === 'attachment' ? 'attachment_files' : 'project_source_files';
  return (
    db
      .prepare(
        `SELECT 1 FROM ${table} WHERE id=? AND relpath=? AND sha256=? AND state='cleanup_unknown'`,
      )
      .get(file.file.id, file.relpath, file.sha256) !== undefined
  );
}
function receiptResult(db: Sqlite, input: AssetLifecycleEdit, result: AssetPurgeResult): void {
  db.prepare(
    "UPDATE edit_receipts SET result_json=? WHERE operation_id=? AND kind='assets.purge' AND json_extract(result_json,'$.state')='unknown'",
  ).run(JSON.stringify(result), input.operationId);
  const stored = db
    .prepare("SELECT result_json FROM edit_receipts WHERE operation_id=? AND kind='assets.purge'")
    .get(input.operationId) as { result_json: string } | undefined;
  if (stored?.result_json !== JSON.stringify(result))
    throw new Error('asset purge receipt changed');
}
/** Persist uncertainty before awaiting trash. An expired session never reuses its old database. */
export async function purgeProjectAsset(
  db: Sqlite,
  folder: string,
  sessionId: string,
  input: AssetLifecycleEdit,
  trash: MediaTrash | undefined,
  isCurrent: () => boolean,
): Promise<AssetPurgeResult> {
  if (db.inTransaction) throw new Error('asset purge requires the outermost transaction');
  let prepared:
    | { file: AssetContentFile; absolute: string; stamp: string; rootId: string; parentId: string }
    | undefined;
  const initial = withEditReceipt<AssetPurgeResult>(
    db,
    {
      operationId: input.operationId,
      kind: 'assets.purge',
      payload: { ...input },
      manuscriptId: () => null,
    },
    () => {
      const file = checked(db, sessionId, input);
      if (shared(db, file, input.assetId)) {
        db.prepare('DELETE FROM project_assets WHERE id=?').run(input.assetId);
        return { assetId: input.assetId, state: 'purged', fileRemoved: false };
      }
      if (trash === undefined) throw new Error('desktop trash unavailable');
      try {
        const absolute = managedAssetPath(folder, file.relpath);
        const stamp = assetFileStamp(absolute);
        const rootId = directoryId(realpathSync(folder));
        const parentId = directoryId(path.dirname(absolute));
        if (hashAssetFileSync(absolute) !== file.sha256 || assetFileStamp(absolute) !== stamp)
          return { assetId: input.assetId, state: 'failed', fileRemoved: false };
        prepared = { file, absolute, stamp, rootId, parentId };
      } catch {
        return { assetId: input.assetId, state: 'failed', fileRemoved: false };
      }
      markFile(db, file, input, 'unknown');
      return { assetId: input.assetId, state: 'unknown', fileRemoved: false };
    },
  );
  if (prepared === undefined) return initial;
  const { file, absolute, stamp, rootId, parentId } = prepared;
  let outcome: 'moved' | 'unknown' | 'failed';
  try {
    outcome = await trash!(absolute);
  } catch {
    outcome = 'failed';
  }
  if (!isCurrent()) return initial;
  try {
    if (
      managedAssetPath(folder, file.relpath) !== absolute ||
      directoryId(realpathSync(folder)) !== rootId ||
      directoryId(path.dirname(absolute)) !== parentId
    )
      return initial;
  } catch {
    return initial;
  }
  if (outcome === 'failed') {
    try {
      if (assetFileStamp(absolute) !== stamp || hashAssetFileSync(absolute) !== file.sha256)
        return initial;
      return db.transaction(() => {
        const live = checked(db, sessionId, input, true);
        if (
          !ownIntent(db, file, input) ||
          live.sha256 !== file.sha256 ||
          live.relpath !== file.relpath
        )
          return initial;
        markFile(db, file, input, 'failed');
        const result: AssetPurgeResult = {
          assetId: input.assetId,
          state: 'failed',
          fileRemoved: false,
        };
        receiptResult(db, input, result);
        return result;
      })();
    } catch {
      return initial;
    }
  }
  if (outcome !== 'moved') return initial;
  try {
    lstatSync(absolute);
    return initial;
  } catch (error) {
    if (
      error === null ||
      typeof error !== 'object' ||
      !('code' in error) ||
      error.code !== 'ENOENT'
    )
      return initial;
  }
  try {
    return db.transaction(() => {
      const live = checked(db, sessionId, input, true);
      if (
        !ownIntent(db, file, input) ||
        shared(db, live, input.assetId) ||
        live.sha256 !== file.sha256 ||
        live.relpath !== file.relpath
      )
        return initial;
      db.prepare('DELETE FROM project_assets WHERE id=?').run(input.assetId);
      const table = {
        media: 'media',
        source: 'project_source_files',
        attachment: 'attachment_files',
      }[file.file.kind];
      db.prepare(`DELETE FROM ${table} WHERE id=?`).run(file.file.id);
      if (file.file.kind === 'media')
        db.prepare("UPDATE media_cleanups SET state='confirmed' WHERE id=?").run(input.operationId);
      const result: AssetPurgeResult = {
        assetId: input.assetId,
        state: 'purged',
        fileRemoved: true,
      };
      receiptResult(db, input, result);
      return result;
    })();
  } catch {
    return initial;
  }
}
