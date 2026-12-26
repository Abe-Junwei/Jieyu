import fs from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import {
  PROJECT_LOCK_NAME,
  PROJECT_LOCK_STALE_MS,
  projectFolderLockedByThisProcess,
} from '../../desktop/skeleton/projectLock';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';
import { tempFolder } from './historyCoverage.fixture';
import { exportDesktopJyt, importDesktopJyt } from './projectExchange';
import { getProjectIdentity } from './projectIdentity';
import { openDesktopSession, requireDesktopSession } from './projectSession';

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function failOneRelease(folder: string) {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const remove = fs.rmSync;
  let failed = false;
  vi.spyOn(fs, 'rmSync').mockImplementation((file, options) => {
    if (!failed && String(file).startsWith(join(folder, PROJECT_LOCK_NAME, 'owner-'))) {
      failed = true;
      throw Object.assign(Error('disk unavailable'), { code: 'EIO' });
    }
    remove(file, options);
  });
  return () => {
    expect(failed).toBe(true);
    vi.advanceTimersByTime(PROJECT_LOCK_STALE_MS);
    expect(projectFolderLockedByThisProcess(folder)).toBe(false);
    expect(fs.existsSync(join(folder, PROJECT_LOCK_NAME))).toBe(false);
  };
}

it('can retry package installation after its temporary database fails to release the lock', () => {
  const source = openConfiguredFixture(tempFolder('temp-source-'));
  const identity = getProjectIdentity(source.db);
  const bytes = exportDesktopJyt(source.db);
  source.close();
  const dest = tempFolder('temp-destination-');
  const recover = failOneRelease(dest);
  expect(() => importDesktopJyt(dest, bytes)).toThrow('disk unavailable');
  recover();
  expect(fs.readdirSync(dest)).toEqual([]);
  importDesktopJyt(dest, bytes);
  const { sessionId } = openDesktopSession(dest, [dest]);
  expect(getProjectIdentity(requireDesktopSession(sessionId).db)).toEqual(identity);
});

it('retires the lock of an unpublished session when initialization and cleanup both fail', () => {
  const dir = tempFolder('temp-unpublished-');
  const source = openConfiguredFixture(dir);
  const identity = getProjectIdentity(source.db);
  source.close();
  const recover = failOneRelease(dir);
  expect(() => openDesktopSession(dir, [dir], undefined, {})).toThrow('already initialized');
  recover();
  const { sessionId } = openDesktopSession(dir, [dir]);
  expect(getProjectIdentity(requireDesktopSession(sessionId).db)).toEqual(identity);
});
