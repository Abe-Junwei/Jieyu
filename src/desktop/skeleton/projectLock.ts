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
  removing?: boolean;
  retired?: true;
};

let reportLoss: ((folder: string) => void) | undefined;

export function onProjectLockLost(listener: typeof reportLoss) {
  reportLoss = listener;
}

const heldByFolder = new Map<string, HeldLock>();

export function tryAcquireProjectLock(
  projectDir: string,
  options: { createFolder?: boolean; reclaimStale?: boolean } = {},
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
      // A missed heartbeat alone cannot prove that a desktop writer has exited.
      if (options.reclaimStale === false) return { ok: false, reason: 'busy' };
      if (!lockIsStale(lockDir) || !removeStaleLock(lockDir)) return { ok: false, reason: 'busy' };
      continue;
    }
    const token = randomUUID();
    const owner = path.join(lockDir, 'owner-' + token);
    try {
      fs.writeFileSync(owner, token, { flag: 'wx' });
      // A stalled creator can resume inside an already replaced directory.
      if (fs.readdirSync(lockDir).join(',') !== 'owner-' + token) {
        fs.rmSync(owner, { force: true });
        return { ok: false, reason: 'busy' };
      }
    } catch (error) {
      removeEmptyLock(lockDir);
      throw error;
    }
    const timer = setInterval(() => {
      const held = heldByFolder.get(folder);
      if (held === undefined || held.token !== token) return;
      if (held.retired) return releaseProjectLock(folder);
      if (held.removing) return;
      try {
        if (ownerOf(held) !== token) {
          clearInterval(timer);
          heldByFolder.delete(folder);
          reportLoss?.(folder);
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

function ownerOf(held: HeldLock): string | undefined {
  try {
    return fs.readFileSync(path.join(held.lockDir, 'owner-' + held.token), 'utf8');
  } catch (error) {
    if (errorCode(error) !== 'ENOENT') throw error;
    return undefined;
  }
}

/** Bind both access and close to this acquisition, even if this process later reacquires. */
export function projectLease(projectDir: string) {
  const folder = path.resolve(projectDir);
  const held = heldByFolder.get(folder);
  if (!held) throw new Error('project folder is busy');
  const lost = () => heldByFolder.get(folder) !== held || ownerOf(held) !== held.token;
  return {
    token: held.token,
    lost,
    check() {
      if (held.retired || held.removing || lost()) throw new Error('project folder is busy');
    },
    release(mode?: 'retire' | 'temporary') {
      if (heldByFolder.get(folder) === held) releaseProjectLock(folder, mode);
    },
  };
}

// The token is part of the filename. Even if a takeover occurs immediately
// after reading it, neither unlink nor rmdir can remove a successor's token.
function removeOwnedLock(held: HeldLock): void {
  if (!held.removing && ownerOf(held) !== held.token) return;
  held.removing = true;
  fs.rmSync(path.join(held.lockDir, 'owner-' + held.token), { force: true });
  removeEmptyLock(held.lockDir);
}

function removeEmptyLock(dir: string) {
  try {
    fs.rmdirSync(dir);
  } catch (error) {
    if (!['ENOENT', 'ENOTEMPTY', 'EEXIST'].includes(errorCode(error))) throw error;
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
  try {
    if (!fs.lstatSync(lockDir).isDirectory()) return false;
    const files = fs.readdirSync(lockDir);
    const owner = files[0];
    if (files.length > 1 || (owner && !/^owner(?:-[0-9a-f-]{36})?$/.test(owner))) return false;
    if (!lockIsStale(lockDir)) return false;
    // Older versions wrote a single file named "owner".
    if (owner) fs.unlinkSync(path.join(lockDir, owner));
    fs.rmdirSync(lockDir);
    return true;
  } catch {
    return false;
  }
}

function errorCode(error: unknown): string {
  if (typeof error !== 'object' || error === null || !('code' in error)) return '';
  const code = error.code;
  return typeof code === 'string' ? code : '';
}

process.on('exit', releaseAllProjectLocks);
