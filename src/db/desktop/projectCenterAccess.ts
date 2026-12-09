import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { tryAcquireProjectLock, releaseProjectLock } from '../../desktop/skeleton/projectLock';
import { assertExistingProjectIdentity } from './openProject';
import { liveDesktopSession, requireDesktopSession } from './projectSession';
import { callDesktopSession } from './desktopCall';
import { getProjectIdentity } from './projectIdentity';
import { listDeletedManuscripts, restoreManuscript } from './manuscripts';
import { restoreLayer, type LayerDefaultRestore } from './layerStructure';
import { listDeletedMedia } from './media';
import { restoreRegisteredMedia } from './mediaReregister';
import { assetContentFile } from './projectAssetContent';
import { getProjectAsset } from './projectAssets';
import type { RecentProject } from '../../desktop/skeleton/recentProjects';
import type { CenterItem, RecycleKind } from '../../desktop/projectCenterTypes';

type Db = InstanceType<typeof Database>;
function access<T>(
  entry: RecentProject,
  write: boolean,
  run: (db: Db, liveId: string | null) => T,
): T {
  const folder = realpathSync(entry.absolutePath);
  const live = liveDesktopSession();
  if (live && realpathSync(live.folder) === folder) {
    const db = requireDesktopSession(live.sessionId).db;
    if (getProjectIdentity(db)?.id !== entry.projectId) throw new Error('project identity changed');
    return run(db, live.sessionId);
  }
  if (!tryAcquireProjectLock(folder, { createFolder: false }).ok)
    throw new Error('project folder is busy');
  let db: Db | undefined;
  try {
    assertExistingProjectIdentity(folder, entry.projectId);
    db = new Database(join(folder, 'project.sqlite'), { readonly: !write, fileMustExist: true });
    if (write) db.exec('PRAGMA foreign_keys = ON');
    return run(db, null);
  } finally {
    db?.close();
    releaseProjectLock(folder);
  }
}
/**
 * Global recycle bin lists deleted manuscripts, recordings and project assets. Deleted layers are
 * intentionally excluded (#739, decided not to change); do not add listDeletedLayers here.
 */
export function readProjectCenter(entry: RecentProject): {
  title: Record<string, string>;
  deleted: CenterItem[];
} {
  return access(entry, false, (db) => ({
    title: getProjectIdentity(db)!.title,
    deleted: [
      ...listDeletedManuscripts(db).map((row) => ({
        id: row.id,
        kind: 'manuscript' as const,
        title: row.title,
        retainUntil: row.retainUntil,
      })),
      ...listDeletedMedia(db).map((row) => ({
        id: row.id,
        kind: 'recording' as const,
        title: { und: row.relpath },
        retainUntil: row.retainUntil,
      })),
      ...(
        db
          .prepare(
            'SELECT id, display_name, retain_until FROM project_assets WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC, id',
          )
          .all() as { id: string; display_name: string; retain_until: string | null }[]
      ).map((row) => ({
        id: row.id,
        kind: 'asset' as const,
        title: { und: row.display_name },
        retainUntil: row.retain_until,
      })),
    ],
  }));
}
export function restoreProjectCenterItem(
  entry: RecentProject,
  kind: RecycleKind,
  id: string,
  defaultConflict?: LayerDefaultRestore,
): string | null {
  return access(entry, true, (db, sessionId) => {
    if (kind === 'asset') restoreProjectAsset(db, sessionId, id);
    else if (sessionId !== null) {
      const method =
        kind === 'manuscript'
          ? 'manuscripts.restore'
          : kind === 'layer'
            ? 'layers.restore'
            : 'media.restoreRegistered';
      callDesktopSession(sessionId, method, {
        id,
        ...(defaultConflict ? { defaultConflict } : {}),
      });
    } else if (kind === 'manuscript') restoreManuscript(db, id);
    else if (kind === 'layer') restoreLayer(db, id, defaultConflict);
    else restoreRegisteredMedia(db, id);
    return sessionId;
  });
}
function restoreProjectAsset(db: Db, sessionId: string | null, id: string): void {
  const asset = getProjectAsset(db, id).asset;
  if (sessionId !== null) {
    callDesktopSession(sessionId, 'assets.restore', {
      assetId: id,
      assetExpectedRevision: asset.metadata_revision,
      assetExpectedGeneration: asset.lifecycle_generation,
      operationId: randomUUID(),
    });
    return;
  }
  if (asset.deleted_at === null) throw new Error('asset is active');
  if (!assetContentFile(db, id).ready) throw new Error('asset file is unresolved');
  db.prepare(
    `UPDATE project_assets SET deleted_at=NULL, retain_until=NULL, reminder_shown_at=NULL,
       metadata_revision=metadata_revision+1, lifecycle_generation=lifecycle_generation+1
     WHERE id=? AND deleted_at IS NOT NULL`,
  ).run(id);
  if (getProjectAsset(db, id).asset.deleted_at !== null)
    throw new Error('asset restore readback failed');
}
