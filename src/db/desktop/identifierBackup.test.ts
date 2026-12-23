import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { afterEach, expect, it, vi } from 'vitest';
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
import { readNumberState } from './projectIdentifiers';

// Only the test schema changes. Run the actual archive writer, validator, installer and opener.
vi.mock('./schema', async (importOriginal) => {
  const base = await importOriginal<typeof import('./schema')>();
  const { identifierSchema } = await import('../../test/identifierSchema');
  return { ...base, DESKTOP_PROJECT_SCHEMA_SQL: identifierSchema(base.DESKTOP_PROJECT_SCHEMA_SQL) };
});
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const counters = [
  ['aud', 128],
  ['doc', 12],
  ['img', 18],
  ['res', 0],
  ['vid', 4],
] as const;
const origin = {
  relation: 'imported',
  source_project_id: 'private-project',
  source_domain: 'asset',
  source_object_id: 'private-record',
  source_number: 'FoO_aud_0009',
};
function audio(folder: string, name: string) {
  const bytes = Buffer.from('RIFF0000WAVEfmt ' + name);
  const relpath = 'media/' + name + '.wav';
  mkdirSync(join(folder, 'media'), { recursive: true });
  writeFileSync(join(folder, relpath), bytes);
  return { relpath, sha256: assetBytesHash(bytes), duration: 2 };
}
function fixture(projectId = 'p') {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-numbered-backup-'));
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
      shortCode: 'MiX4',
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
    db.prepare(
      'INSERT INTO identifier_origins (asset_id,relation,source_project_id,source_domain,source_object_id,source_number) VALUES (?,?,?,?,?,?)',
    ).run(
      id,
      origin.relation,
      origin.source_project_id,
      origin.source_domain,
      origin.source_object_id,
      origin.source_number,
    );
    for (const [kind, value] of counters)
      db.prepare('UPDATE identifier_counters SET high_water=? WHERE kind=?').run(value, kind);
    const file = saveDailyProjectBackup({ db, folder, backupDir, now: new Date(2026, 11, 23, 12) });
    const backup = readFileSync(file);
    const exchange = exportDesktopJym(db, folder);
    return { root, folder, backupDir, file, backup, exchange, id, media };
  } finally {
    project.close();
  }
}
it('restores private origins only from daily backup and continues both archives above retired numbers', () => {
  const { root, folder, backupDir, backup, exchange, id, media } = fixture();
  expect(listDailyBackupDays(backupDir, 'p')).toEqual(['2026-12-23']);
  expect(isCurrentDesktopBackup(backup, 'p')).toBe(true);
  for (const [purpose, bytes] of [
    ['daily', backup],
    ['exchange', exchange],
  ] as const) {
    const destination = join(root, purpose);
    const data = strFromU8(unzipSync(bytes)['data/project.json']!);
    for (const secret of ['private-project', 'private-record', 'FoO_aud_0009'])
      expect(data.includes(secret)).toBe(purpose === 'daily');
    if (purpose === 'daily')
      restoreDailyBackup({ backupDir, day: '2026-12-23', destination, expectedProjectId: 'p' });
    else importDesktopJym(destination, bytes);
    expect(readExistingProjectIdentity(destination)).toBe('p');
    const restored = openProject(destination);
    try {
      const db = restored.db;
      expect(readNumberState(db)).toEqual({ shortCode: 'MiX4', locked: true });
      expect(db.prepare('SELECT * FROM identifier_counters ORDER BY kind').all()).toEqual(
        counters.map(([kind, high_water]) => ({ kind, high_water })),
      );
      expect(db.prepare('SELECT * FROM identifier_origins').all()).toEqual(
        purpose === 'daily' ? [{ ...origin, asset_id: id, manuscript_id: null }] : [],
      );
      expect(db.prepare('SELECT id,media_id,number_kind,serial FROM project_assets').all()).toEqual(
        [{ id, media_id: media.id, number_kind: 'aud', serial: 1 }],
      );
      expect(readFileSync(join(destination, media.relpath))).toEqual(
        readFileSync(join(folder, media.relpath)),
      );
      restored.media.create(audio(destination, 'next'));
    } finally {
      restored.close();
    }
    const again = openProject(destination);
    try {
      expect(
        again.db
          .prepare("SELECT serial FROM project_assets WHERE number_kind='aud' ORDER BY serial")
          .all(),
      ).toEqual([{ serial: 1 }, { serial: 129 }]);
      expect(
        again.db.prepare("SELECT high_water FROM identifier_counters WHERE kind='aud'").get(),
      ).toEqual({ high_water: 129 });
    } finally {
      again.close();
    }
  }
});
it('rejects malformed numbered packages before writing media or replacing an unreadable daily archive', () => {
  const { root, folder, backupDir, file, backup } = fixture();
  const packed = unzipSync(backup);
  const original = strFromU8(packed['data/project.json']!);
  for (const mode of ['missing', 'low', 'coercion', 'overflow', 'origin']) {
    const { tables } = JSON.parse(original) as {
      tables: {
        identifier_counters: { kind: string; high_water: unknown }[];
        identifier_origins: { source_number: string }[];
      };
    };
    const rows = tables.identifier_counters;
    if (mode === 'missing') tables.identifier_counters = rows.filter((r) => r.kind !== 'res');
    else if (mode === 'origin') tables.identifier_origins[0]!.source_number = 'invalid';
    else
      rows.find((r) => r.kind === 'aud')!.high_water =
        mode === 'low' ? 0 : mode === 'coercion' ? '128' : Number.MAX_SAFE_INTEGER + 1;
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

it('round-trips a full JYT and filters derived origins if either side shares bytes with a restricted attachment', () => {
  const { root, folder, media, id } = fixture();
  const source = openProject(folder);
  const { db } = source;
  try {
    const ids = ['second', 'third'].map((name) => {
      const value = source.media.create(audio(folder, name));
      return (
        db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(value.id) as { id: string }
      ).id;
    });
    const second = ids[0]!,
      third = ids[1]!;
    const insert = db.prepare(
      "INSERT INTO identifier_origins(asset_id,relation,source_project_id,source_domain,source_object_id,source_number) VALUES(?,'derived','p','asset',?,?)",
    );
    insert.run(second, id, 'MiX4_aud_0001');
    insert.run(id, third, 'MiX4_aud_0130');
    insert.run(second, third, 'MiX4_aud_0130');
    const rows = (archive: Uint8Array) => {
      const body = JSON.parse(strFromU8(unzipSync(archive)['data/project.json']!)) as {
        tables: { identifier_origins: unknown[] };
      };
      return body.tables.identifier_origins;
    };
    expect(rows(exportDesktopJyt(db))).toHaveLength(3);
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
    const safe = {
      asset_id: second,
      manuscript_id: null,
      relation: 'derived',
      source_project_id: 'p',
      source_domain: 'asset',
      source_object_id: third,
      source_number: 'MiX4_aud_0130',
    };
    const jyt = exportDesktopJyt(db);
    expect(rows(jyt)).toEqual([safe]);
    expect(rows(exportDesktopJym(db, folder))).toEqual([safe]);
    expect(rows(exportDesktopJym(db, folder, 'backup'))).toHaveLength(4);
    const destination = join(root, 'metadata');
    importDesktopJyt(destination, jyt);
    expect(readExistingProjectIdentity(destination)).toBe('p');
    expect(existsSync(join(destination, media.relpath))).toBe(false);
    const restored = openProject(destination);
    try {
      expect(readNumberState(restored.db)).toEqual({ shortCode: 'MiX4', locked: true });
      expect(restored.db.prepare('SELECT * FROM identifier_origins').all()).toEqual([safe]);
      expect(restored.db.prepare('SELECT * FROM identifier_counters ORDER BY kind').all()).toEqual(
        counters.map(([kind, value]) => ({ kind, high_water: kind === 'aud' ? 131 : value })),
      );
      expect(
        restored.db
          .prepare('SELECT id,number_kind,serial FROM project_assets ORDER BY serial')
          .all(),
      ).toEqual(
        [id, second, third, alias].map((asset, index) => ({
          id: asset,
          number_kind: 'aud',
          serial: [1, 129, 130, 131][index],
        })),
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
