import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { releaseProjectLock, tryAcquireProjectLock } from './projectLock';

export interface RecentProject {
  projectId: string;
  absolutePath: string;
  displayTitle: Record<string, string>;
  lastOpenedAt: string;
  backupPaths?: string[];
}

interface RecentProjectsFile {
  schemaVersion: 1;
  entries: RecentProject[];
}

const pending = new Map<string, Promise<unknown>>();
const invalid = () => new Error('recent projects file is invalid or unsupported');

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validEntry(value: unknown): value is RecentProject {
  if (!record(value)) return false;
  return (
    typeof value.projectId === 'string' &&
    value.projectId.trim().length > 0 &&
    typeof value.absolutePath === 'string' &&
    path.isAbsolute(value.absolutePath) &&
    !value.absolutePath.includes('\0') &&
    record(value.displayTitle) &&
    Object.keys(value.displayTitle).length > 0 &&
    Object.values(value.displayTitle).every((title) => typeof title === 'string') &&
    Object.values(value.displayTitle).some((title) => typeof title === 'string' && title.trim()) &&
    (value.backupPaths === undefined ||
      (Array.isArray(value.backupPaths) &&
        value.backupPaths.every(
          (p) => typeof p === 'string' && path.isAbsolute(p) && !p.includes('\0'),
        ))) &&
    typeof value.lastOpenedAt === 'string' &&
    Number.isFinite(Date.parse(value.lastOpenedAt))
  );
}

function parse(raw: string, registered = false): RecentProjectsFile {
  const value: unknown = JSON.parse(raw);
  if (
    !record(value) ||
    value.schemaVersion !== 1 ||
    !Array.isArray(value.entries) ||
    (!registered && value.entries.length > 20) ||
    !value.entries.every(validEntry)
  )
    throw invalid();
  const paths = value.entries.map((entry) => entry.absolutePath);
  if (new Set(paths).size !== paths.length) throw invalid();
  return { schemaVersion: 1, entries: value.entries };
}

function missing(error: unknown): boolean {
  return record(error) && error.code === 'ENOENT';
}

function inside(folder: string, file: string): boolean {
  const relative = path.relative(path.resolve(folder), path.resolve(file));
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

/** Main-process only. Paths stay outside projects and are never probed when listing. */
export class RecentProjectsStore {
  private readonly file: string;

  constructor(
    private readonly userDataRoot: string,
    private readonly registered = false,
  ) {
    const name = registered ? 'registered-projects.json' : 'recent-projects.json';
    this.file = path.resolve(userDataRoot, 'preferences', name);
  }

  registry(): RecentProjectsStore {
    return new RecentProjectsStore(this.userDataRoot, true);
  }

  /** One-way migration from already-authorized recent locators, including disconnected folders. */
  seedFromRecent(): Promise<void> {
    if (!this.registered) return Promise.reject(invalid());
    return this.serial(async () => {
      // Take the snapshot under the same directory lease as explicit removal.
      const { entries } = await new RecentProjectsStore(this.userDataRoot).read();
      const current = (await this.read()).entries;
      const added = entries.filter(
        (row) => !current.some((known) => known.absolutePath === row.absolutePath),
      );
      if (added.length) await this.publish([...current, ...added]);
    });
  }

  private async read(): Promise<RecentProjectsFile> {
    try {
      return parse(await fs.readFile(this.file, 'utf8'), this.registered);
    } catch (error) {
      if (missing(error)) return { schemaVersion: 1, entries: [] };
      // Do not include paths or file contents in errors crossing IPC.
      throw invalid();
    }
  }

  private serial<T>(run: () => Promise<T>, write = true): Promise<T> {
    const pendingKey = write ? path.dirname(this.file) : this.file;
    const previous = pending.get(pendingKey) ?? Promise.resolve();
    const locked = async () => {
      if (!write) return run(); // Atomic replacement keeps cross-process reads whole.
      const folder = path.dirname(this.file);
      // Reuse the host's cross-process directory lease; contention is a preferences warning.
      if (!tryAcquireProjectLock(folder).ok) throw new Error('recent projects store is busy');
      try {
        return await run();
      } finally {
        releaseProjectLock(folder, 'temporary');
      }
    };
    const next = previous.then(locked, locked);
    pending.set(pendingKey, next);
    void next
      .finally(() => {
        if (pending.get(pendingKey) === next) pending.delete(pendingKey);
      })
      .catch(() => undefined);
    return next;
  }

  list(): Promise<RecentProject[]> {
    return this.serial(async () => (await this.read()).entries, false);
  }

  private async publish(entries: RecentProject[]): Promise<void> {
    const folder = path.dirname(this.file);
    await fs.mkdir(folder, { recursive: true });
    const temporary = path.join(folder, `.recent-projects-${randomUUID()}.tmp`);
    let owned = false;
    try {
      const handle = await fs.open(temporary, 'wx', 0o600);
      owned = true;
      try {
        await handle.writeFile(JSON.stringify({ schemaVersion: 1, entries }) + '\n');
        await handle.sync();
      } finally {
        await handle.close();
      }
      await fs.rename(temporary, this.file);
      // POSIX needs the directory flushed as well; Windows cannot open directories this way.
      if (process.platform !== 'win32') {
        const directory = await fs.open(folder, 'r');
        try {
          await directory.sync();
        } finally {
          await directory.close();
        }
      }
    } finally {
      if (owned) await fs.rm(temporary, { force: true });
    }
  }

  /** Caller supplies identity read from a successfully opened, authorized session. */
  remember(input: RecentProject): Promise<RecentProject[]> {
    const captured = structuredClone(input);
    if (validEntry(captured) && inside(captured.absolutePath, this.file)) {
      return Promise.reject(new Error('recent projects location is inside project'));
    }
    return this.serial(async () => {
      if (!validEntry(captured)) throw new Error('invalid recent project');
      const current = await this.read();
      const absolutePath = await fs.realpath(captured.absolutePath);
      const actualFile = path.join(
        await fs.realpath(path.dirname(this.file)),
        path.basename(this.file),
      );
      if (inside(absolutePath, actualFile))
        throw new Error('recent projects location is inside project');
      const existing = current.entries.find((entry) => entry.absolutePath === absolutePath);
      if (existing && existing.projectId !== captured.projectId) {
        throw new Error('recent project identity changed');
      }
      const next = [
        {
          ...captured,
          absolutePath,
          ...(this.registered
            ? // Backup directories are keyed by the path used to open the project.
              // A symlink and its real path share an entry, but can have separate snapshots.
              {
                backupPaths: [
                  ...new Set([
                    ...(existing?.backupPaths ?? []),
                    path.resolve(captured.absolutePath),
                    absolutePath,
                  ]),
                ],
              }
            : {}),
        },
        ...current.entries.filter((entry) => entry.absolutePath !== absolutePath),
      ].slice(0, this.registered ? undefined : 20);
      await this.publish(next);
      return next;
    });
  }

  /** Refresh an existing title without re-adding a removed record or changing recent order. */
  refreshTitle(
    projectId: string,
    absolutePath: string,
    displayTitle: Record<string, string>,
  ): Promise<RecentProject[]> {
    const captured = structuredClone(displayTitle);
    return this.serial(async () => {
      const current = await this.read();
      const canonicalPath = await fs.realpath(absolutePath);
      const entry = current.entries.find(
        (row) => row.projectId === projectId && row.absolutePath === canonicalPath,
      );
      if (!entry || JSON.stringify(entry.displayTitle) === JSON.stringify(captured))
        return current.entries;
      const updated = { ...entry, displayTitle: captured };
      if (!validEntry(updated)) throw invalid();
      const next = current.entries.map((row) => (row === entry ? updated : row));
      await this.publish(next);
      return next;
    });
  }

  /** Relocation changes one local locator, never project bytes or the last-opened order. */
  relocate(projectId: string, previousPath: string, newPath: string): Promise<RecentProject[]> {
    return this.serial(async () => {
      const current = await this.read();
      const entry = current.entries.find(
        (row) => row.projectId === projectId && row.absolutePath === previousPath,
      );
      if (!entry) throw new Error('recent project is missing');
      const absolutePath = await fs.realpath(newPath);
      const actualFile = path.join(
        await fs.realpath(path.dirname(this.file)),
        path.basename(this.file),
      );
      if (inside(absolutePath, actualFile))
        throw new Error('recent projects location is inside project');
      if (absolutePath === previousPath) return current.entries;
      if (current.entries.some((row) => row.absolutePath === absolutePath)) {
        throw new Error('recent project location is already recorded');
      }
      const next = current.entries.map((row) =>
        row === entry
          ? {
              ...entry,
              absolutePath,
              ...(this.registered
                ? {
                    backupPaths: [
                      ...new Set([...(entry.backupPaths ?? [previousPath]), absolutePath]),
                    ],
                  }
                : {}),
            }
          : row,
      );
      await this.publish(next);
      return next;
    });
  }

  remove(projectId: string, absolutePath: string): Promise<RecentProject[]> {
    return this.serial(() => this.removeLocked(projectId, absolutePath));
  }

  unregister(projectId: string, absolutePath: string): Promise<RecentProject[]> {
    if (this.registered) return Promise.reject(invalid());
    return this.serial(async () => {
      // If the second write fails, the remaining recent record can seed registration again.
      await this.registry().removeLocked(projectId, absolutePath);
      return this.removeLocked(projectId, absolutePath);
    });
  }

  private async removeLocked(projectId: string, absolutePath: string): Promise<RecentProject[]> {
    if (typeof projectId !== 'string' || typeof absolutePath !== 'string')
      throw new Error('invalid recent project');
    const current = await this.read();
    const entry = current.entries.find((entry) => entry.absolutePath === absolutePath);
    if (entry && entry.projectId !== projectId) throw new Error('recent project identity changed');
    if (!entry) return current.entries;
    const next = current.entries.filter((candidate) => candidate !== entry);
    await this.publish(next);
    return next;
  }
}
