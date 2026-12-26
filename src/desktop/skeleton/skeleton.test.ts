import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DESKTOP_CSP } from './desktopCsp';
import {
  isAllowedAiOutboundUrl,
  isAllowedProjectFolder,
  isAppNavigation,
  secretStoreRefusal,
} from './desktopSecurity';
import { sliceForRange } from './mediaRange';
import { packagedPageFile } from './packagedPage';
import { openProjectFolder } from './openProject';
import { writeProbeAndReadBack } from './probeStore';
import {
  PROJECT_LOCK_NAME,
  PROJECT_LOCK_STALE_MS,
  releaseAllProjectLocks,
  releaseProjectLock,
} from './projectLock';
import { syncFolderWarning } from './syncFolder';
import {
  USER_DATA_DIRS,
  ensureUserDataLayout,
  projectBackupDir,
  projectBackupKey,
} from './userDataLayout';
import { listDailyBackupDays, saveDailyProjectBackup } from '../../db/desktop/dailyBackup';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';

const temps: string[] = [];

function tempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jieyu-skeleton-'));
  temps.push(dir);
  return dir;
}

afterEach(() => {
  releaseAllProjectLocks();
  for (const dir of temps.splice(0)) fs.rmSync(dir, { recursive: true, force: true });
});

describe('packaged page files', () => {
  it('serves dist files and app routes, and refuses paths outside dist', () => {
    const root = tempDir();
    fs.mkdirSync(path.join(root, 'assets'));
    fs.writeFileSync(path.join(root, 'index.html'), '<html></html>');
    fs.writeFileSync(path.join(root, 'assets', 'main.js'), 'export {}');
    const exists = (file: string) => fs.existsSync(file);
    expect(packagedPageFile(root, '/assets/main.js', exists)).toBe(
      path.join(root, 'assets', 'main.js'),
    );
    expect(packagedPageFile(root, '/desktop-project', exists)).toBe(path.join(root, 'index.html'));
    expect(packagedPageFile(root, '/', exists)).toBe(path.join(root, 'index.html'));
    expect(packagedPageFile(root, '/assets/missing.js', exists)).toBeNull();
    expect(packagedPageFile(root, '/../secret', exists)).toBeNull();
    expect(packagedPageFile(root, '/%2e%2e/secret', exists)).toBeNull();
  });
});

describe('desktop skeleton', () => {
  it('refuses to store secrets with the Linux basic_text backend outside the smoke run', () => {
    expect(secretStoreRefusal(true, 'basic_text', false)).toBe('basic_text');
    expect(secretStoreRefusal(true, 'basic_text', true)).toBeNull();
    expect(secretStoreRefusal(true, 'gnome_libsecret', false)).toBeNull();
    expect(secretStoreRefusal(true, null, false)).toBeNull();
    expect(secretStoreRefusal(false, null, true)).toBe('unavailable');
  });

  it('attaches a bearer only for origins main configured', () => {
    const allowed = ['http://127.0.0.1:4312', 'https://api.example.test'];
    expect(isAllowedAiOutboundUrl('http://127.0.0.1:4312/stream', allowed)).toBe(true);
    expect(isAllowedAiOutboundUrl('https://api.example.test/v1', allowed)).toBe(true);
    expect(isAllowedAiOutboundUrl('http://127.0.0.1:1/nope', allowed)).toBe(false);
    expect(isAllowedAiOutboundUrl('https://evil.example/v1', allowed)).toBe(false);
    expect(isAllowedAiOutboundUrl('http://user:pass@127.0.0.1:4312/stream', allowed)).toBe(false);
    expect(isAllowedAiOutboundUrl('file:///etc/passwd', allowed)).toBe(false);
    expect(isAllowedAiOutboundUrl('http://127.0.0.1:4312/stream', [])).toBe(false);
  });

  it('rejects a project folder main did not grant', () => {
    const granted = path.resolve(path.join(tempDir(), 'notes'));
    expect(isAllowedProjectFolder(granted, [granted])).toBe(true);
    expect(isAllowedProjectFolder(`${granted}${path.sep}`, [granted])).toBe(true);
    expect(
      isAllowedProjectFolder(path.join(granted, '..', path.basename(granted)), [granted]),
    ).toBe(true);
    expect(isAllowedProjectFolder(path.join(granted, 'child'), [granted])).toBe(false);
    expect(isAllowedProjectFolder(`${granted}-evil`, [granted])).toBe(false);
    expect(isAllowedProjectFolder(path.parse(granted).root, [path.parse(granted).root])).toBe(
      false,
    );
    expect(isAllowedProjectFolder(granted, [])).toBe(false);
  });

  it('only allows navigation that stays on the app page', () => {
    expect(isAppNavigation('http://localhost:5173/#/x', 'http://localhost:5173/')).toBe(true);
    expect(isAppNavigation('https://evil.example/', 'http://localhost:5173/')).toBe(false);
    expect(isAppNavigation('file:///app/dist/index.html#a', 'file:///app/dist/index.html')).toBe(
      true,
    );
    expect(isAppNavigation('file:///etc/passwd', 'file:///app/dist/index.html')).toBe(false);
    expect(
      isAppNavigation('jieyu-app://local/desktop-project', 'jieyu-app://local/desktop-project'),
    ).toBe(true);
    expect(isAppNavigation('jieyu-app://local/lexicon', 'jieyu-app://other/desktop-project')).toBe(
      false,
    );
    expect(isAppNavigation('javascript:alert(1)', 'http://localhost:5173/')).toBe(false);
    expect(isAppNavigation('http://localhost:5173/', '')).toBe(false);
  });

  it('writes one probe row and reads it back', () => {
    const dir = tempDir();
    const row = writeProbeAndReadBack(path.join(dir, 'project.sqlite'), 'ping');
    expect(row).toEqual({ id: 1, note: 'ping' });
    const again = writeProbeAndReadBack(path.join(dir, 'project.sqlite'), 'pong');
    expect(again).toEqual({ id: 2, note: 'pong' });
  });

  it('warns for sync folders and still records the path', () => {
    expect(syncFolderWarning('/Users/a/Library/CloudStorage/OneDrive-Personal/proj')).toBe(
      'sync-folder',
    );
    expect(syncFolderWarning('/tmp/field-notes')).toBeNull();
    expect(syncFolderWarning('/tmp/BaiduNetdisk/proj')).toBe('sync-folder');
  });

  it('blocks a second opener while this process holds the lock', () => {
    const dir = tempDir();
    const userData = tempDir();
    ensureUserDataLayout(userData);
    for (const name of USER_DATA_DIRS) {
      expect(fs.statSync(path.join(userData, name)).isDirectory()).toBe(true);
    }
    const project = path.join(dir, 'notes');
    const first = openProjectFolder({
      folder: project,
      userDataRoot: userData,
    });
    const second = openProjectFolder({
      folder: project,
      userDataRoot: userData,
    });
    expect(first.lock).toBe('acquired');
    expect(second.lock).toBe('busy');
    expect(fs.statSync(path.join(project, PROJECT_LOCK_NAME)).isDirectory()).toBe(true);
    expect(first.backupDir && fs.statSync(first.backupDir).isDirectory()).toBe(true);
  });

  it('takes over a lock that has not been refreshed', () => {
    const project = path.join(tempDir(), 'notes');
    fs.mkdirSync(project, { recursive: true });
    const lockDir = path.join(project, PROJECT_LOCK_NAME);
    fs.mkdirSync(lockDir);
    const old = new Date(Date.now() - PROJECT_LOCK_STALE_MS - 1000);
    fs.utimesSync(lockDir, old, old);
    const next = openProjectFolder({ folder: project });
    expect(next.lock).toBe('acquired');
    expect(fs.existsSync(path.join(lockDir, fs.readdirSync(lockDir)[0]!))).toBe(true);
  });

  it('slices a Range header and rejects an empty span', () => {
    expect(sliceForRange(8, null)).toEqual({ status: 200, start: 0, end: 7 });
    expect(sliceForRange(8, 'bytes=0-3')).toEqual({ status: 206, start: 0, end: 3 });
    expect(sliceForRange(8, 'bytes=0-')).toEqual({ status: 206, start: 0, end: 7 });
    expect(sliceForRange(8, 'bytes=-')).toEqual({ status: 416, start: 0, end: 0 });
    expect(sliceForRange(10, 'bytes=-20')).toEqual({ status: 206, start: 0, end: 9 });
  });

  it('keeps desktop connect-src on this machine', () => {
    expect(DESKTOP_CSP).toContain("connect-src 'self'");
    expect(DESKTOP_CSP).not.toContain('https:');
  });

  it('lists daily backups from the same path-hash dir used for writes (#428)', () => {
    const userData = tempDir();
    ensureUserDataLayout(userData);
    const folder = path.join(tempDir(), 'shared-name');
    fs.mkdirSync(folder, { recursive: true });
    const opened = openProjectFolder({ folder, userDataRoot: userData });
    expect(opened.backupDir).toBe(projectBackupDir(userData, folder));
    expect(path.basename(opened.backupDir!)).toBe(projectBackupKey(folder));
    expect(path.basename(opened.backupDir!)).not.toBe('shared-name');
    releaseProjectLock(folder);
    const project = openConfiguredFixture(folder);
    try {
      saveDailyProjectBackup({
        db: project.db,
        folder,
        backupDir: opened.backupDir!,
        now: new Date(2026, 9, 29, 12),
      });
    } finally {
      project.close();
    }
    expect(listDailyBackupDays(projectBackupDir(userData, folder))).toEqual(['2026-10-29']);
    expect(listDailyBackupDays(path.join(userData, 'backups', path.basename(folder)))).toEqual([]);
  });

  it('keeps daily backups apart when two projects share a folder basename (#404)', () => {
    const userData = tempDir();
    ensureUserDataLayout(userData);
    const left = path.join(tempDir(), 'shared-name');
    const right = path.join(tempDir(), 'shared-name');
    fs.mkdirSync(left, { recursive: true });
    fs.mkdirSync(right, { recursive: true });

    const openedLeft = openProjectFolder({ folder: left, userDataRoot: userData });
    const openedRight = openProjectFolder({ folder: right, userDataRoot: userData });
    expect(openedLeft.backupDir).toBeTruthy();
    expect(openedRight.backupDir).toBeTruthy();
    expect(openedLeft.backupDir).not.toBe(openedRight.backupDir);
    expect(path.basename(openedLeft.backupDir!)).not.toBe('shared-name');
    expect(path.basename(openedRight.backupDir!)).not.toBe('shared-name');

    fs.writeFileSync(path.join(openedLeft.backupDir!, '2026-10-28.jym'), Buffer.from('left-jym'));
    fs.writeFileSync(path.join(openedRight.backupDir!, '2026-10-28.jym'), Buffer.from('right-jym'));
    expect(fs.readFileSync(path.join(openedLeft.backupDir!, '2026-10-28.jym'))).toEqual(
      Buffer.from('left-jym'),
    );
    expect(fs.readFileSync(path.join(openedRight.backupDir!, '2026-10-28.jym'))).toEqual(
      Buffer.from('right-jym'),
    );
  });
});
