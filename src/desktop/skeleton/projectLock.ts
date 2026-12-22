import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const PROJECT_LOCK_NAME = '.jieyu.lock';
export const PROJECT_CREATION_MARKER_NAME = '.jieyu-creation.json';

/** ponytail: mtime refresh, not flock. A holder whose event loop stalls longer than this can be taken over. Upgrade path is LockFileEx / flock when Node exposes both. */
export const PROJECT_LOCK_STALE_MS = 10_000;

const UPDATE_MS = PROJECT_LOCK_STALE_MS / 2;

export type ProjectLockResult = { ok: true } | { ok: false; reason: 'busy' };

type HeldLock = {
  token: string;
  timer: ReturnType<typeof setInterval>;
  lockDir: string;
  removing?: { dev: number; ino: number };
  retired?: true;
};

const heldByFolder = new Map<string, HeldLock>();

export function tryAcquireProjectLock(
  projectDir: string,
  options: { createFolder?: boolean } = {},
): ProjectLockResult {
  const folder = path.resolve(projectDir);
  if (options.createFolder !== false) fs.mkdirSync(folder, { recursive: true });
  if (heldByFolder.get(folder)?.retired) releaseProjectLock(folder);
  if (heldByFolder.has(folder)) return { ok: false, reason: 'busy' };
  const lockDir = path.join(folder, PROJECT_LOCK_NAME);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      fs.mkdirSync(lockDir);
    } catch (error) {
      if (errorCode(error) !== 'EEXIST') throw error;
      if (!lockIsStale(lockDir) || !removeStaleLock(lockDir)) return { ok: false, reason: 'busy' };
      continue;
    }
    const token = randomUUID();
    try {
      fs.writeFileSync(path.join(lockDir, 'owner'), token);
    } catch (error) {
      fs.rmSync(lockDir, { recursive: true, force: true });
      throw error;
    }
    const timer = setInterval(() => {
      const held = heldByFolder.get(folder);
      if (held === undefined || held.token !== token) return;
      if (held.retired) return releaseProjectLock(folder);
      try {
        if (fs.readFileSync(path.join(lockDir, 'owner'), 'utf8') !== token) {
          clearInterval(timer);
          heldByFolder.delete(folder);
          return;
        }
        const now = new Date();
        fs.utimesSync(lockDir, now, now);
      } catch {
        // A failed heartbeat is not proof of release. Keep the token so a
        // subsequent close or retry can verify ownership after storage recovers.
      }
    }, UPDATE_MS);
    timer.unref();
    heldByFolder.set(folder, { token, timer, lockDir });
    return { ok: true };
  }
  return { ok: false, reason: 'busy' };
}

export function releaseProjectLock(projectDir: string, mode?: 'retire' | 'temporary'): void {
  const folder = path.resolve(projectDir);
  const held = heldByFolder.get(folder);
  if (held === undefined) return;
  // A superseded project can finish cleanup in the background.
  if (mode === 'retire') held.retired = true;
  try {
    removeOwnedLock(held);
  } catch (error) {
    if (held.retired) return;
    // A one-shot operation has no close dialog to retry from. Preserve the first
    // error for its caller, then retry token-checked cleanup without renewing.
    if (mode === 'temporary') held.retired = true;
    throw error;
  }
  clearInterval(held.timer);
  heldByFolder.delete(folder);
}

function removeOwnedLock(held: HeldLock): void {
  let owner = '';
  try {
    owner = fs.readFileSync(path.join(held.lockDir, 'owner'), 'utf8');
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error;
  }
  // Keep our token and heartbeat available for retry until removal actually succeeds.
  if (owner === held.token) {
    const { dev, ino } = fs.statSync(held.lockDir);
    held.removing = { dev, ino };
    fs.rmSync(held.lockDir, { recursive: true, force: true });
  } else if (!owner && held.removing) {
    // A failed recursive remove may have unlinked our token already. Only
    // finish the same, now empty directory. Never recurse into a replacement.
    try {
      const { dev, ino } = fs.statSync(held.lockDir);
      if (dev === held.removing.dev && ino === held.removing.ino) fs.rmdirSync(held.lockDir);
    } catch (error) {
      if (errorCode(error) !== 'ENOENT') throw error;
    }
  }
}

export function releaseAllProjectLocks(): void {
  for (const folder of [...heldByFolder.keys()]) releaseProjectLock(folder);
}

export function projectFolderLockedByThisProcess(projectDir: string): boolean {
  return heldByFolder.has(path.resolve(projectDir));
}

function lockIsStale(lockDir: string): boolean {
  try {
    // A directory without owner is still being created. Only an old mtime is stale.
    return Date.now() - fs.statSync(lockDir).mtimeMs > PROJECT_LOCK_STALE_MS;
  } catch {
    return false;
  }
}

function removeStaleLock(lockDir: string): boolean {
  const aside = `${lockDir}.${randomUUID()}.stale`;
  try {
    fs.renameSync(lockDir, aside);
  } catch {
    return false;
  }
  try {
    if (!lockIsStale(aside)) {
      fs.renameSync(aside, lockDir);
      return false;
    }
    fs.rmSync(aside, { recursive: true, force: true });
    return true;
  } catch {
    try {
      if (!fs.existsSync(lockDir)) fs.renameSync(aside, lockDir);
    } catch {
      // The aside name is unique. A failed restore is collected on the next acquire.
    }
    return false;
  }
}

function errorCode(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('code' in error)) return '';
  const code = error.code;
  return typeof code === 'string' ? code : '';
}

process.on('exit', releaseAllProjectLocks);
