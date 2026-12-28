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
import { purgeManuscript, purgeSessionManuscript } from './manuscriptPurge';
import { restoreLayer, type LayerDefaultRestore } from './layerStructure';
import { listDeletedMedia } from './media';
import { restoreRegisteredMedia } from './mediaReregister';
import type { MediaTrash } from './mediaCleanup';
import { changeAssetLifecycle } from './projectAssetLifecycle';
import { purgeProjectAsset } from './projectAssetPurge';
import { getProjectAsset } from './projectAssets';
import type { RecentProject } from '../../desktop/skeleton/recentProjects';
import type { CenterItem, PurgeVersion, RecycleKind } from '../../desktop/projectCenterTypes';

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
    releaseProjectLock(folder, 'temporary');
  }
}
/**
 * Global recycle bin lists deleted manuscripts, recordings and project assets. Deleted layers are
 * intentionally excluded (#739, decided not to change); do not add listDeletedLayers here.
 */
export function readProjectCenter(
  entry: RecentProject,
  scope: 'recycle' | 'backups' = 'recycle',
): {
  title: Record<string, string>;
  deleted: CenterItem[];
} {
  return access(entry, false, (db) => projectCenterSnapshot(db, scope));
}
export function projectCenterSnapshot(
  db: Db,
  scope: 'recycle' | 'backups',
): { title: Record<string, string>; deleted: CenterItem[] } {
  return {
    title: getProjectIdentity(db)!.title,
    deleted:
      scope === 'backups'
        ? []
        : [
            ...listDeletedManuscripts(db).map((row) => ({
              id: row.id,
              kind: 'manuscript' as const,
              ...(row.importRetracted ? { importRetracted: true as const } : {}),
              version: { generation: row.lifecycleGeneration, revision: null },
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
                  `SELECT id, display_name, lifecycle_generation, metadata_revision, retain_until,
              (EXISTS (SELECT 1 FROM attachment_files WHERE id=a.file_id AND state='cleanup_unknown')
               OR EXISTS (SELECT 1 FROM project_source_files WHERE id=a.source_file_id AND state='cleanup_unknown')
               OR EXISTS (SELECT 1 FROM media_cleanups WHERE media_id=a.media_id AND state IN ('intent','unknown'))) AS cleanup_unknown
             FROM project_assets a WHERE deleted_at IS NOT NULL ORDER BY deleted_at DESC, id`,
                )
                .all() as {
                id: string;
                display_name: string;
                cleanup_unknown: number;
                lifecycle_generation: number;
                metadata_revision: number;
                retain_until: string | null;
              }[]
            ).map((row) => ({
              id: row.id,
              kind: 'asset' as const,
              cleanupUnknown: Boolean(row.cleanup_unknown),
              version: { generation: row.lifecycle_generation, revision: row.metadata_revision },
              title: { und: row.display_name },
              retainUntil: row.retain_until,
            })),
          ],
  };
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
  const input = {
    assetId: id,
    assetExpectedRevision: asset.metadata_revision,
    assetExpectedGeneration: asset.lifecycle_generation,
    operationId: randomUUID(),
  };
  if (sessionId !== null) {
    callDesktopSession(sessionId, 'assets.restore', input);
    return;
  }
  changeAssetLifecycle(db, null, input, 'restore');
}
export async function purgeProjectCenterItem(
  entry: RecentProject,
  kind: 'asset' | 'manuscript',
  id: string,
  version: PurgeVersion,
  trash: MediaTrash | undefined,
): Promise<string | null> {
  if (kind === 'manuscript') {
    return access(entry, true, (db, sessionId) => {
      const options = { allowEarly: true as const, expectedGeneration: version.generation };
      if (sessionId !== null) purgeSessionManuscript(db, sessionId, id, options);
      else purgeManuscript(db, id, options);
      return sessionId;
    });
  }
  if (version.revision === null) throw new Error('missing asset revision');
  return purgeProjectCenterAsset(
    entry,
    {
      assetId: id,
      assetExpectedRevision: version.revision,
      assetExpectedGeneration: version.generation,
      operationId: randomUUID(),
    },
    trash,
  );
}
async function purgeProjectCenterAsset(
  entry: RecentProject,
  input: Parameters<typeof purgeProjectAsset>[3],
  trash: MediaTrash | undefined,
): Promise<string | null> {
  const folder = realpathSync(entry.absolutePath);
  const live = liveDesktopSession();
  if (live && realpathSync(live.folder) === folder) {
    const db = requireDesktopSession(live.sessionId).db;
    if (getProjectIdentity(db)?.id !== entry.projectId) throw new Error('project identity changed');
    const result = await purgeProjectAsset(
      db,
      folder,
      live.sessionId,
      input,
      trash,
      () => liveDesktopSession()?.sessionId === live.sessionId,
    );
    if (result.state !== 'purged') throw new Error(`asset purge ${result.state}`);
    return live.sessionId;
  }
  if (!tryAcquireProjectLock(folder, { createFolder: false }).ok)
    throw new Error('project folder is busy');
  let db: Db | undefined;
  try {
    assertExistingProjectIdentity(folder, entry.projectId);
    db = new Database(join(folder, 'project.sqlite'), { fileMustExist: true });
    db.exec('PRAGMA foreign_keys = ON');
    if (getProjectIdentity(db)?.id !== entry.projectId) throw new Error('project identity changed');
    const result = await purgeProjectAsset(db, folder, 'project-center', input, trash, () => true);
    if (result.state !== 'purged') throw new Error(`asset purge ${result.state}`);
    return null;
  } finally {
    db?.close();
    releaseProjectLock(folder, 'temporary');
  }
}
