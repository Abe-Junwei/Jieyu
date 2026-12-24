import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  realpathSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import {
  exportDesktopJym,
  importDesktopJym,
  isCurrentDesktopBackup,
  desktopBackupCreatedAt,
} from './projectExchange';
import { DESKTOP_PROJECT_USER_VERSION } from './schema';

type SqliteDatabase = InstanceType<typeof Database>;

/** ADR-0046 keeps three daily packages. Other files in the directory stay. */
export const DAILY_BACKUP_KEEP = 3;
const DAY_FILE = /^(\d{4}-\d{2}-\d{2})\.jym$/;

export function saveDailyProjectBackup(input: {
  db: SqliteDatabase;
  folder: string;
  backupDir: string;
  now?: Date;
}): string {
  const folderRoot = realpathSync(input.folder);
  const requested = canonicalPath(input.backupDir);
  if (isInside(folderRoot, requested)) throw new Error('backup directory is inside the project');
  mkdirSync(requested, { recursive: true });
  const baseRoot = realpathSync(requested);
  if (isInside(folderRoot, baseRoot)) throw new Error('backup directory is inside the project');
  const grouped = formatBackupRoot(baseRoot);
  mkdirSync(grouped, { recursive: true });
  const backupRoot = realpathSync(grouped);
  if (isInside(folderRoot, backupRoot)) throw new Error('backup directory is inside the project');
  const day = localDay(input.now ?? new Date());
  if (!DAY_FILE.test(`${day}.jym`)) throw new Error('backup day is invalid');
  const project = input.db.prepare('SELECT id FROM project').get() as { id: string } | undefined;
  if (!project || typeof project.id !== 'string' || project.id.trim() === '')
    throw Error('project identity is missing');
  const bytes = exportDesktopJym(input.db, input.folder, 'backup');
  const target = path.join(backupRoot, `${day}.jym`);
  if (
    existsSync(target) &&
    (!lstatSync(target).isFile() || !isCurrentDesktopBackup(readFileSync(target), project.id))
  )
    throw new Error('backup file format is incompatible');
  const temporary = path.join(backupRoot, `.${day}.${process.pid}.jym.tmp`);
  try {
    writeFileSync(temporary, bytes);
    const stored = readFileSync(temporary);
    if (Buffer.compare(stored, Buffer.from(bytes)) !== 0) {
      throw new Error('backup readback failed');
    }
    if (!isCurrentDesktopBackup(stored, project.id)) throw new Error('backup is not restorable');
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
  // Valid backups are a subset of the candidates. Only pruning needs their identities.
  const candidates = backupDayCandidates(backupRoot);
  if (candidates.length <= DAILY_BACKUP_KEEP) return target;
  const names = backupDayFiles(backupRoot, project.id, undefined, {
    name: path.basename(target),
    bytes,
    candidates,
  });
  for (const name of names.slice(0, Math.max(0, names.length - DAILY_BACKUP_KEEP))) {
    rmSync(path.join(backupRoot, name));
  }
  return target;
}

export function listDailyBackupDays(
  backupDir: string,
  expectedProjectId?: string,
  onFailure?: () => void,
): string[] {
  if (!existsSync(backupDir)) return [];
  return backupDayFiles(formatBackupRoot(backupDir), expectedProjectId, onFailure)
    .map((name) => DAY_FILE.exec(name)?.[1])
    .filter((day): day is string => day !== undefined)
    .sort((left, right) => right.localeCompare(left))
    .slice(0, DAILY_BACKUP_KEEP);
}

export function restoreDailyBackup(input: {
  backupDir: string;
  day: string;
  destination: string;
  expectedProjectId?: string;
  expectedCreatedAt?: string | null;
}): void {
  if (!DAY_FILE.test(`${input.day}.jym`)) throw new Error('backup day is invalid');
  const file = path.join(formatBackupRoot(input.backupDir), `${input.day}.jym`);
  if (!existsSync(file)) throw new Error('backup file is missing');
  if (!lstatSync(file).isFile()) throw new Error('backup file is invalid');
  const bytes = readFileSync(file);
  if (
    input.expectedCreatedAt !== undefined &&
    desktopBackupCreatedAt(bytes) !== input.expectedCreatedAt
  )
    throw new Error('backup changed');
  importDesktopJym(
    input.destination,
    bytes,
    input.expectedProjectId === undefined ? {} : { expectedProjectId: input.expectedProjectId },
  );
}

function formatBackupRoot(base: string): string {
  const root = path.join(base, `format-${DESKTOP_PROJECT_USER_VERSION}`);
  if (existsSync(root) && (lstatSync(root).isSymbolicLink() || !lstatSync(root).isDirectory()))
    throw new Error('backup format directory is invalid');
  return root;
}

function backupDayCandidates(backupRoot: string): string[] {
  if (!existsSync(backupRoot)) return [];
  return readdirSync(backupRoot).filter(
    (name) => DAY_FILE.test(name) && lstatSync(path.join(backupRoot, name)).isFile(),
  );
}

function backupDayFiles(
  backupRoot: string,
  expectedProjectId?: string,
  onFailure?: () => void,
  verified?: { name: string; bytes: Uint8Array; candidates: string[] },
): string[] {
  if (!existsSync(backupRoot)) return [];
  return (verified?.candidates ?? readdirSync(backupRoot))
    .filter((name) => {
      if (!DAY_FILE.test(name)) return false;
      try {
        const file = path.join(backupRoot, name);
        if (lstatSync(file).isFile()) {
          const bytes = readFileSync(file);
          // The published bytes were already checked against this project in this save.
          if (verified?.name === name && bytes.equals(verified.bytes)) return true;
          if (isCurrentDesktopBackup(bytes, expectedProjectId)) return true;
          if (expectedProjectId !== undefined && (!onFailure || isCurrentDesktopBackup(bytes)))
            return false;
        }
      } catch (error) {
        if (!onFailure) throw error;
      }
      onFailure?.();
      return false;
    })
    .sort();
}

function localDay(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function canonicalPath(target: string): string {
  let cursor = path.resolve(target);
  const suffix: string[] = [];
  while (!existsSync(cursor)) {
    const parent = path.dirname(cursor);
    if (parent === cursor) break;
    suffix.push(path.basename(cursor));
    cursor = parent;
  }
  const real = realpathSync(cursor);
  return suffix.length === 0 ? real : path.join(real, ...suffix.reverse());
}

function isInside(root: string, candidate: string): boolean {
  return candidate === root || candidate.startsWith(`${root}${path.sep}`);
}

/** Timestamp comes from the package manifest, never the date-only filename or filesystem mtime. */
export function dailyBackupCreatedAt(backupDir: string, day: string): string | null {
  if (!DAY_FILE.test(`${day}.jym`)) throw new Error('backup day is invalid');
  return desktopBackupCreatedAt(readFileSync(path.join(formatBackupRoot(backupDir), `${day}.jym`)));
}
