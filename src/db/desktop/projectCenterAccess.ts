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
 * Global recycle bin lists deleted manuscripts and recordings only. Deleted layers are intentionally
 * excluded (#739, decided not to change); do not add listDeletedLayers here as a "missing" item.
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
    if (sessionId !== null) {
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
