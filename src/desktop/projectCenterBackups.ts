import { createHash } from 'node:crypto';
import { lstatSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';
import {
  dailyBackupCreatedAt,
  listDailyBackupDays,
  restoreDailyBackup,
} from '../db/desktop/dailyBackup';
import {
  listSourceAlignmentBackups,
  restoreSourceAlignmentBackup,
  sourceAlignmentBackupPoolDir,
} from '../db/desktop/sourceAlignmentBackup';
import { projectBackupKey } from './skeleton/userDataLayout';
import type { RecentProject } from './skeleton/recentProjects';
import type { CenterItem } from './projectCenterTypes';

type Backup = {
  item: CenterItem;
  restore: (destination: string) => Promise<void>;
};

function inside(root: string, destination: string) {
  const path = relative(root, destination);
  return !isAbsolute(path) && path !== '..' && !path.startsWith(`..${sep}`);
}

export function checkRestoreLocation(
  root: string,
  entries: RecentProject[],
  destination: string,
  extra: string[],
) {
  const protectedPaths = new Set([join(root, 'backups'), ...extra]);
  for (const entry of entries) {
    protectedPaths.add(entry.absolutePath);
    for (const path of entry.backupPaths ?? []) protectedPaths.add(path);
  }
  for (const dir of protectedPaths) {
    let canonical = dir;
    try {
      canonical = realpathSync(dir);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (inside(canonical, destination) || inside(destination, canonical))
      throw new Error('restore destination overlaps project or backup directory');
  }
}

// Only these main-process closures know the source paths and restore arguments.
export async function centerBackups(root: string, entry: RecentProject) {
  const backups: Backup[] = [];
  let failed = false;
  const onFailure = () => {
    failed = true;
  };
  const projectId = entry.projectId;
  for (const folder of new Set([...(entry.backupPaths ?? []), entry.absolutePath])) {
    const backupKey = projectBackupKey(folder);
    const backupDir = join(root, 'backups', backupKey);
    const id = (...parts: unknown[]) =>
      createHash('sha256')
        .update(JSON.stringify([backupKey, ...parts]))
        .digest('hex');
    try {
      if (!lstatSync(backupDir).isDirectory()) throw new Error('invalid backup directory');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') onFailure();
      continue;
    }
    try {
      for (const day of listDailyBackupDays(backupDir, projectId, onFailure)) {
        const createdAt = dailyBackupCreatedAt(backupDir, day);
        backups.push({
          item: {
            id: id('daily', day, createdAt),
            kind: 'backup',
            backupType: 'daily',
            title: { und: day },
            retainUntil: null,
            createdAt,
          },
          restore: async (destination) =>
            restoreDailyBackup({
              backupDir,
              day,
              destination,
              expectedProjectId: projectId,
              expectedCreatedAt: createdAt,
            }),
        });
      }
    } catch {
      onFailure();
    }
    try {
      const summaries = await listSourceAlignmentBackups({
        backupDir,
        projectId,
        backupKey,
        onFailure,
      });
      for (const { operationId, attemptId, publishedAt } of summaries) {
        backups.push({
          item: {
            id: id('source-alignment', operationId, attemptId),
            kind: 'backup',
            backupType: 'source-alignment',
            backupLocation: join(sourceAlignmentBackupPoolDir(backupDir), operationId),
            title: { und: publishedAt },
            retainUntil: null,
            createdAt: publishedAt,
          },
          restore: async (destination) => {
            await restoreSourceAlignmentBackup({
              backupDir,
              operationId,
              destination,
              projectFolder: entry.absolutePath,
              expected: { projectId, backupKey, attemptId },
            });
          },
        });
      }
    } catch {
      onFailure();
    }
  }
  return { backups, failed };
}
