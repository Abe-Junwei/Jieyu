import fs from 'node:fs';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import {
  projectLease,
  onProjectLockLost,
  PROJECT_LOCK_STALE_MS,
  PROJECT_LOCK_NAME,
  releaseAllProjectLocks,
  tryAcquireProjectLock,
} from './projectLock';

afterEach(() => {
  releaseAllProjectLocks();
  vi.restoreAllMocks();
});

it('does not recreate a missing project folder when opening an existing project', () => {
  const parent = mkdtempSync(join(tmpdir(), 'jieyu-existing-lock-'));
  const folder = join(parent, 'missing');
  try {
    expect(() => tryAcquireProjectLock(folder, { createFolder: false })).toThrow();
    expect(fs.existsSync(folder)).toBe(false);
    fs.mkdirSync(folder);
    expect(tryAcquireProjectLock(folder, { createFolder: false })).toEqual({ ok: true });
    expect(tryAcquireProjectLock(folder, { createFolder: false })).toEqual({
      ok: false,
      reason: 'busy',
    });
  } finally {
    releaseAllProjectLocks();
    rmSync(parent, { recursive: true, force: true });
  }
});

it('does not take a lock that is still waiting for its owner file', () => {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-fix-owner-'));
  const mkdir = fs.mkdirSync.bind(fs);
  let competitor: unknown;
  let inserted = false;
  const spy = vi.spyOn(fs, 'mkdirSync').mockImplementation(((
    file: fs.PathLike,
    options?: fs.MakeDirectoryOptions,
  ) => {
    const result = mkdir(file, options);
    if (String(file) === join(folder, PROJECT_LOCK_NAME) && !inserted) {
      inserted = true;
      competitor = tryAcquireProjectLock(folder);
    }
    return result;
  }) as typeof fs.mkdirSync);
  try {
    expect(tryAcquireProjectLock(folder)).toEqual({ ok: true });
    expect(competitor).toEqual({ ok: false, reason: 'busy' });
  } finally {
    spy.mockRestore();
    releaseAllProjectLocks();
    rmSync(folder, { recursive: true, force: true });
  }
});

it('leaves a replacement owner intact when takeover occurs during release', () => {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-lock-replace-'));
  const lock = join(folder, PROJECT_LOCK_NAME);
  const replacement = join(lock, 'owner-replacement');
  try {
    expect(tryAcquireProjectLock(folder).ok).toBe(true);
    const owner = join(lock, fs.readdirSync(lock)[0]!);
    const read = fs.readFileSync;
    let replaced = false;
    vi.spyOn(fs, 'readFileSync').mockImplementation((file, options) => {
      const value = read(file, options);
      if (file === owner && !replaced) {
        replaced = true;
        fs.renameSync(lock, lock + '.old');
        fs.mkdirSync(lock);
        fs.writeFileSync(replacement, 'replacement');
      }
      return value;
    });
    releaseAllProjectLocks();
    expect(replaced).toBe(true);
    expect(read(replacement, 'utf8')).toBe('replacement');
    expect(tryAcquireProjectLock(folder).ok).toBe(false);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

it('notifies once after takeover and keeps an old lease fenced after local reacquisition', () => {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-lost-lease-'));
  const lost = vi.fn();
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  onProjectLockLost(lost);
  try {
    expect(tryAcquireProjectLock(folder).ok).toBe(true);
    const old = projectLease(folder);
    fs.renameSync(join(folder, PROJECT_LOCK_NAME), join(folder, 'old'));
    vi.advanceTimersByTime(PROJECT_LOCK_STALE_MS);
    expect(lost).toHaveBeenCalledExactlyOnceWith(folder);
    expect(tryAcquireProjectLock(folder).ok).toBe(true);
    const current = projectLease(folder);
    expect(old.check).toThrow('busy');
    old.release();
    expect(current.check).not.toThrow();
  } finally {
    releaseAllProjectLocks();
    onProjectLockLost(undefined);
    vi.useRealTimers();
    rmSync(folder, { recursive: true, force: true });
  }
});
