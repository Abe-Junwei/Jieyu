import Database from 'better-sqlite3';
import { existsSync, realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';
import {
  PROJECT_CREATION_MARKER_NAME,
  projectLease,
  tryAcquireProjectLock,
} from '../../desktop/skeleton/projectLock';
import {
  acceptedSchema,
  assertDatabaseInsideFolder,
  projectLibraryHeaderMatches,
} from './openProject';
import { DESKTOP_PROJECT_USER_VERSION } from './schema';

export class ProjectBusy extends Error {}
export class InvalidLibrary extends Error {}

function connect(folder: string) {
  const file = join(folder, 'project.sqlite');
  let db: InstanceType<typeof Database> | undefined;
  try {
    if (existsSync(join(folder, PROJECT_CREATION_MARKER_NAME)) || !statSync(file).isFile())
      throw new InvalidLibrary();
    assertDatabaseInsideFolder(folder, file);
    if (!projectLibraryHeaderMatches(file)) throw new InvalidLibrary();
    db = new Database(file, { readonly: true, fileMustExist: true });
    if (
      db.pragma('user_version', { simple: true }) !== DESKTOP_PROJECT_USER_VERSION ||
      !acceptedSchema(db)
    )
      throw new InvalidLibrary();
    return db;
  } catch (error) {
    db?.close();
    throw new InvalidLibrary('invalid library', { cause: error });
  }
}

// Callbacks are synchronous. Never run recovery, migration or attachment cleanup here.
export function withReadOnlyProject<T>(
  path: string,
  read: (
    db: InstanceType<typeof Database>,
    folder: string,
  ) => T extends PromiseLike<unknown> ? never : T,
  assertScope?: (folder: string) => void,
): T {
  let folder: string;
  try {
    folder = realpathSync.native(path);
    if (!statSync(folder).isDirectory()) throw new InvalidLibrary();
  } catch {
    throw new InvalidLibrary();
  }
  assertScope?.(folder);
  if (!tryAcquireProjectLock(folder, { createFolder: false, reclaimStale: false }).ok)
    throw new ProjectBusy();
  const lease = projectLease(folder);
  try {
    assertScope?.(realpathSync.native(folder));
    const db = connect(folder);
    try {
      if (lease.lost()) throw new ProjectBusy();
      const result = read(db, folder);
      if (lease.lost()) throw new ProjectBusy();
      assertScope?.(realpathSync.native(folder));
      return result;
    } finally {
      db.close();
    }
  } finally {
    lease.release('temporary');
  }
}
