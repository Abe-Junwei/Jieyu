import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, expect, it } from 'vitest';
import { listDailyBackupDays, restoreDailyBackup, saveDailyProjectBackup } from './dailyBackup';
import { readExistingProjectIdentity, openProject } from './openProject';
import { createConfiguredProject } from './projectCreation';
import { assetBytesHash } from './projectAssetFiles';
import { storeAttachmentFile } from './attachments';
import { registerProjectAsset } from './projectAssets';
import {
  exportDesktopJyt,
  importDesktopJyt,
  exportDesktopJym,
  importDesktopJym,
  isCurrentDesktopBackup,
} from './projectExchange';
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function audio(folder: string, name: string) {
  const bytes = Buffer.from('RIFF0000WAVEfmt ' + name);
  const relpath = 'media/' + name + '.wav';
  mkdirSync(join(folder, 'media'), { recursive: true });
  writeFileSync(join(folder, relpath), bytes);
  return { relpath, sha256: assetBytesHash(bytes), duration: 2 };
}
function fixture(projectId = 'p') {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-archive-backup-'));
  roots.push(root);
  const folder = join(root, 'original'),
    backupDir = join(root, 'backups');
  const project = openProject(folder);
  try {
    const db = project.db;
    createConfiguredProject(db, {
      operationId: 'create',
      projectId,
      authorizedTarget: folder,
      title: { und: 'Archive' },
      objectLanguages: [{ languageId: 'a' }],
      workingLanguages: [{ languageId: 'b' }],
      newLanguages: ['a', 'b'].map((draftId) => ({
        draftId,
        definition: { name: { und: draftId }, sourceType: 'user-custom' },
      })),
    });
    const media = project.media.create(audio(folder, 'original'));
    const { id } = db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(media.id) as {
      id: string;
    };
    db.prepare("UPDATE project_assets SET display_name='current.wav' WHERE id=?").run(id);
    const file = saveDailyProjectBackup({ db, folder, backupDir, now: new Date(2026, 11, 23, 12) });
    const backup = readFileSync(file);
    const exchange = exportDesktopJym(db, folder);
    return { root, folder, backupDir, file, backup, exchange, id, media };
  } finally {
    project.close();
  }
}
it('keeps current names and identities through backup and exchange and edit after install', () => {
  const { root, folder, backupDir, backup, exchange, id, media } = fixture();
  expect(listDailyBackupDays(backupDir, 'p')).toEqual(['2026-12-23']);
  expect(isCurrentDesktopBackup(backup, 'p')).toBe(true);
  for (const [purpose, bytes] of [
    ['daily', backup],
    ['exchange', exchange],
  ] as const) {
    const destination = join(root, purpose);
    const data = strFromU8(unzipSync(bytes)['data/project.json']!);
    expect(JSON.parse(data).selection).toBe(false);
    expect(
      JSON.parse(data).tables.edit_receipts.some(
        (row: { operation_id: string }) => row.operation_id === 'create',
      ),
    ).toBe(purpose === 'daily');
    if (purpose === 'daily')
      restoreDailyBackup({ backupDir, day: '2026-12-23', destination, expectedProjectId: 'p' });
    else importDesktopJym(destination, bytes);
    expect(readExistingProjectIdentity(destination)).toBe('p');
    const restored = openProject(destination);
    try {
      const db = restored.db;
      expect(db.prepare('SELECT id,media_id,display_name FROM project_assets').all()).toEqual([
        { id, media_id: media.id, display_name: 'current.wav' },
      ]);
      expect(readFileSync(join(destination, media.relpath))).toEqual(
        readFileSync(join(folder, media.relpath)),
      );
      restored.media.create(audio(destination, 'next'));
    } finally {
      restored.close();
    }
    const again = openProject(destination);
    try {
      expect(again.db.prepare('SELECT id FROM project_assets').all()).toHaveLength(2);
      expect(
        again.db.prepare('SELECT display_name FROM project_assets WHERE id=?').get(id),
      ).toEqual({ display_name: 'current.wav' });
    } finally {
      again.close();
    }
  }
});
it('rejects malformed packages before writing media or replacing an unreadable daily archive', () => {
  const { root, folder, backupDir, file, backup } = fixture();
  const packed = unzipSync(backup);
  const original = strFromU8(packed['data/project.json']!);
  for (const mode of ['missing', 'dangling', 'column', 'title', 'duplicate']) {
    const { tables } = JSON.parse(original);
    if (mode === 'missing') delete tables.project_assets;
    if (mode === 'dangling') tables.project_assets[0].media_id = 'unknown';
    if (mode === 'column') tables.project_assets[0].extra = 'unsupported';
    if (mode === 'title') tables.project[0].title_json = '{}';
    if (mode === 'duplicate') tables.project_assets.push(tables.project_assets[0]);
    const damaged = zipSync({
      ...packed,
      'data/project.json': strToU8(JSON.stringify({ ...JSON.parse(original), tables })),
    });
    expect(isCurrentDesktopBackup(damaged, 'p')).toBe(false);
    const destination = join(root, mode);
    expect(() => importDesktopJym(destination, damaged)).toThrow();
    expect(existsSync(destination)).toBe(false);
    writeFileSync(file, damaged);
    expect(listDailyBackupDays(backupDir, 'p')).toEqual([]);
    expect(() =>
      restoreDailyBackup({ backupDir, day: '2026-12-23', destination, expectedProjectId: 'p' }),
    ).toThrow();
    expect(existsSync(destination)).toBe(false);
  }
  const before = readFileSync(file);
  const project = openProject(folder);
  try {
    expect(() =>
      saveDailyProjectBackup({
        db: project.db,
        folder,
        backupDir,
        now: new Date(2026, 11, 23, 15),
      }),
    ).toThrow('incompatible');
    expect(readFileSync(file).equals(before)).toBe(true);
  } finally {
    project.close();
  }
});

it('keeps sensitivity and distinct asset IDs sharing the same bytes in a metadata-only JYT', () => {
  const { root, folder, media, id } = fixture();
  const source = openProject(folder);
  try {
    const { db } = source;
    const { fileId } = storeAttachmentFile(db, folder, {
      bytes: readFileSync(join(folder, media.relpath)),
      kind: 'audio',
      mimeType: 'audio/wav',
      operationId: 'alias',
    });
    const alias = db.transaction(() =>
      registerProjectAsset(db, { kind: 'attachment', id: fileId }, 'Restricted alias'),
    )();
    db.prepare("INSERT INTO asset_sensitivity VALUES(?,'identity')").run(alias);
    const jyt = exportDesktopJyt(db);
    const destination = join(root, 'metadata');
    importDesktopJyt(destination, jyt);
    expect(readExistingProjectIdentity(destination)).toBe('p');
    expect(existsSync(join(destination, media.relpath))).toBe(false);
    const restored = openProject(destination);
    try {
      expect(restored.db.prepare('SELECT asset_id FROM asset_sensitivity').get()).toEqual({
        asset_id: alias,
      });
      expect(restored.db.prepare('SELECT id FROM project_assets').all()).toEqual(
        expect.arrayContaining([{ id }, { id: alias }]),
      );
    } finally {
      restored.close();
    }
  } finally {
    source.close();
  }
});

it('does not overwrite or prune a valid daily package from a different project', () => {
  const { file, backupDir, folder } = fixture();
  const foreign = fixture('other').backup;
  const project = openProject(folder);
  const save = (day: number) =>
    saveDailyProjectBackup({ db: project.db, folder, backupDir, now: new Date(2026, 11, day, 12) });
  try {
    writeFileSync(file, foreign);
    expect(() => save(23)).toThrow('incompatible');
    for (const day of [24, 25, 26, 27]) save(day);
    expect(readFileSync(file).equals(foreign)).toBe(true);
    expect(listDailyBackupDays(backupDir, 'other')).toEqual(['2026-12-23']);
    expect(listDailyBackupDays(backupDir, 'p')).toEqual(['2026-12-27', '2026-12-26', '2026-12-25']);
  } finally {
    project.close();
  }
});

it('opens a complete format 53 backup without the optional selection flag', () => {
  const { backup, root, id } = fixture();
  const files = unzipSync(backup),
    key = 'data/project.json';
  const data = JSON.parse(strFromU8(files[key]!));
  delete data.selection;
  delete data.purpose;
  const legacy = zipSync({ ...files, [key]: strToU8(JSON.stringify(data)) });
  expect(isCurrentDesktopBackup(legacy, 'p')).toBe(true);
  const folder = join(root, 'legacy');
  importDesktopJym(folder, legacy, { expectedProjectId: 'p' });
  const project = openProject(folder);
  try {
    expect(project.db.prepare('SELECT id FROM project_assets').get()).toEqual({ id });
  } finally {
    project.close();
  }
});

it('refuses a redacted ordinary exchange in a daily backup slot', () => {
  const { exchange, root, backupDir, file } = fixture();
  expect(isCurrentDesktopBackup(exchange, 'p')).toBe(false);
  writeFileSync(file, exchange);
  expect(listDailyBackupDays(backupDir, 'p')).toEqual([]);
  const destination = join(root, 'refused');
  expect(() => importDesktopJym(destination, exchange, { expectedProjectId: 'p' })).toThrow(
    /backup/,
  );
  expect(existsSync(destination)).toBe(false);
});
