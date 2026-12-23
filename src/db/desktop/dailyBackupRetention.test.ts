import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';
import { listDailyBackupDays, saveDailyProjectBackup } from './dailyBackup';
import * as exchange from './projectExchange';

const fault = vi.hoisted(() => ({ corruptRead: false, denyWrite: false, published: 'normal' }));
vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof import('node:fs')>();
  return {
    ...fs,
    writeFileSync(...args: Parameters<typeof fs.writeFileSync>) {
      if (fault.denyWrite && String(args[0]).endsWith('.jym.tmp')) throw new Error('EACCES');
      return fs.writeFileSync(...args);
    },
    readFileSync(...args: Parameters<typeof fs.readFileSync>) {
      if (fault.corruptRead && String(args[0]).endsWith('.jym.tmp')) return Buffer.from('partial');
      if (String(args[0]).endsWith('2026-12-04.jym')) {
        if (fault.published === 'unreadable') throw new Error('EACCES');
        if (fault.published === 'replaced') {
          const bytes = fs.readFileSync(String(args[0]));
          fs.writeFileSync(String(args[0]), Buffer.alloc(bytes.length));
        }
      }
      return fs.readFileSync(...args);
    },
  };
});

const roots: string[] = [];
afterEach(() => {
  fault.corruptRead = false;
  fault.published = 'normal';
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-retention-'));
  roots.push(root);
  const folder = join(root, 'project');
  const project = openConfiguredFixture(folder);
  const backupDir = join(root, 'backups');
  const save = (day: number) =>
    saveDailyProjectBackup({
      db: project.db,
      folder,
      backupDir,
      now: new Date(2026, 11, day, 12),
    });
  return { project, save, backupDir };
}

it('checks the replacement and new bytes, scanning all candidates only for pruning or listing', () => {
  const { project, save, backupDir } = fixture();
  try {
    const check = vi.spyOn(exchange, 'isCurrentDesktopBackup');
    for (const [day, calls] of [
      [1, 1],
      [1, 2],
      [2, 1],
      [3, 1],
      [3, 2],
      [4, 4],
    ] as const) {
      check.mockClear();
      save(day);
      expect(check).toHaveBeenCalledTimes(calls);
    }
    check.mockClear();
    expect(listDailyBackupDays(backupDir)).toEqual(['2026-12-04', '2026-12-03', '2026-12-02']);
    expect(check).toHaveBeenCalledTimes(3);
  } finally {
    project.close();
  }
});

it.each(['damaged', 'different format'])(
  'keeps three valid days alongside a %s package',
  (kind) => {
    const { project, save, backupDir } = fixture();
    try {
      const first = save(1);
      const old = readFileSync(first);
      const bad = join(dirname(first), '2026-12-02.jym');
      const archive = unzipSync(old);
      const manifest = 'META-INF/manifest.json';
      const metadata = JSON.parse(strFromU8(archive[manifest]!)) as { formatVersion: number };
      metadata.formatVersion += 1;
      archive[manifest] = strToU8(JSON.stringify(metadata));
      const invalid = kind === 'damaged' ? Buffer.from('broken') : Buffer.from(zipSync(archive));
      writeFileSync(bad, invalid);
      expect(() => save(2)).toThrow('incompatible');
      save(3);
      save(4);
      expect(listDailyBackupDays(backupDir)).toEqual(['2026-12-04', '2026-12-03', '2026-12-01']);
      expect(readFileSync(first).equals(old)).toBe(true);
      expect(readFileSync(bad).equals(invalid)).toBe(true);
    } finally {
      project.close();
    }
  },
);

it.each(['readback', 'permission'])('preserves all previous bytes on %s failure', (mode) => {
  const { project, save } = fixture();
  try {
    save(1);
    save(2);
    const root = dirname(save(3));
    const snapshot = () =>
      readdirSync(root)
        .sort()
        .map((name) => [name, readFileSync(join(root, name)).toString('base64')]);
    const before = snapshot();
    project.manuscripts.create({ title: { und: 'changed' } });
    try {
      if (mode === 'permission') fault.denyWrite = true;
      else fault.corruptRead = true;
      expect(() => save(3)).toThrow(mode === 'permission' ? /EACCES|EPERM/ : /readback failed/);
    } finally {
      fault.denyWrite = false;
      fault.corruptRead = false;
    }
    expect(snapshot()).toEqual(before);
  } finally {
    project.close();
  }
});

it.each(['replaced', 'unreadable'])(
  'retains all three older backups if the published package is %s before pruning',
  (mode) => {
    const { project, save, backupDir } = fixture();
    try {
      const older = [1, 2, 3].map((day) => save(day));
      const original = older.map((file) => readFileSync(file));
      fault.published = mode;
      if (mode === 'unreadable') expect(() => save(4)).toThrow('EACCES');
      else save(4);
      fault.published = 'normal';
      expect(older.map((file) => readFileSync(file))).toEqual(original);
      if (mode === 'replaced')
        expect(listDailyBackupDays(backupDir)).toEqual(['2026-12-03', '2026-12-02', '2026-12-01']);
    } finally {
      project.close();
    }
  },
);
