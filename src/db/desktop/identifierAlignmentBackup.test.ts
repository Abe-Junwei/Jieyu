import Database from 'better-sqlite3';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import { openProject, readExistingProjectIdentity } from './openProject';
import { createConfiguredProject } from './projectCreation';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import { assetBytesHash } from './projectAssetFiles';
import { readNumberState } from './projectIdentifiers';
import type { Manuscript } from './manuscripts';
import type { SourceAlignment, SourceAlignmentPreview } from './manuscriptSourceAlignment';
import {
  createSourceAlignmentBackup,
  restoreSourceAlignmentBackup,
  listSourceAlignmentBackups,
  sourceAlignmentBackupPoolDir,
  type SourceAlignmentBackupManifest,
} from './sourceAlignmentBackup';

vi.mock('./schema', async (importOriginal) => {
  const base = await importOriginal<typeof import('./schema')>();
  const { identifierSchema } = await import('../../test/identifierSchema');
  return { ...base, DESKTOP_PROJECT_SCHEMA_SQL: identifierSchema(base.DESKTOP_PROJECT_SCHEMA_SQL) };
});

const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  vi.unstubAllEnvs();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function setup() {
  vi.stubEnv('VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED', '1');
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'jieyu-numbered-alignment-')));
  roots.push(root);
  const folder = join(root, 'source'),
    backupDir = join(root, 'backups'),
    destination = join(root, 'restored');
  const project = openProject(folder);
  try {
    createConfiguredProject(project.db, {
      operationId: 'create',
      projectId: 'p',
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
  } finally {
    project.close();
  }
  const { sessionId } = openDesktopSession(folder, [folder]);
  const { db } = requireDesktopSession(sessionId);
  function audio(name: string, duration: number) {
    const bytes = Buffer.from('RIFF0000WAVEfmt ' + name);
    const sha256 = assetBytesHash(bytes);
    const relpath = 'media/' + sha256 + '.wav';
    mkdirSync(join(folder, 'media'), { recursive: true });
    writeFileSync(join(folder, relpath), bytes);
    const media = callDesktopFixture(sessionId, 'media.create', {
      relpath,
      sha256,
      filename: name,
      duration,
    }) as { id: string };
    const row = db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(media.id) as {
      id: string;
    };
    return { assetId: row.id, relpath, bytes };
  }
  const orig = audio('orig.wav', 20),
    target = audio('target.wav', 10);
  const manuscript = callDesktopFixture(sessionId, 'manuscripts.create', {
    title: { und: 'Backup test' },
    assetId: orig.assetId,
  }) as Manuscript;
  declareFixtureRoles(db);
  const layer = callDesktopFixture(sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Transcription' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  callDesktopFixture(sessionId, 'units.create', {
    layerId: layer.id,
    startMs: 12000,
    endMs: 16000,
    text: 'Outside unit',
  });
  db.prepare(
    "INSERT INTO identifier_origins (asset_id,relation,source_project_id,source_domain,source_object_id,source_number) VALUES(?,'imported','foreign','asset','old','ABC_aud_0001')",
  ).run(orig.assetId);
  db.exec("UPDATE identifier_counters SET high_water=55 WHERE kind='vid'");
  const align = callDesktopFixture(sessionId, 'manuscripts.beginSourceAlignment', {
    manuscriptId: manuscript.id,
    assetId: target.assetId,
    expectedLifecycle: manuscript.lifecycleGeneration,
    operationId: 'begin-backup',
  }) as SourceAlignment;
  const preview = callDesktopFixture(sessionId, 'manuscripts.previewSourceAlignmentCompletion', {
    manuscriptId: manuscript.id,
    alignmentId: align.id,
    expectedRevision: 0,
  }) as SourceAlignmentPreview;
  expect(preview.backupRequired).toBe(true);
  const operationId = 'numbered-backup';
  const save = () =>
    createSourceAlignmentBackup({
      db,
      folder,
      backupDir,
      sessionId,
      operationId,
      alignmentId: align.id,
      expectedRevision: 0,
      previewDigest: preview.previewDigest,
    });
  const restore = () =>
    restoreSourceAlignmentBackup({ backupDir, projectFolder: folder, operationId, destination });
  const entry = join(sourceAlignmentBackupPoolDir(backupDir), operationId);
  return { db, backupDir, entry, save, restore, destination, align, manuscript, orig, target };
}
it('keeps the private numbered alignment snapshot, including its unused pools, after restore and reopen', async () => {
  const { db, backupDir, save, restore, destination, align, manuscript, orig, target } = setup();
  const result = await save();
  expect(result.state).toBe('verified');
  expect(await save()).toEqual(result);
  expect(await listSourceAlignmentBackups({ backupDir, projectId: 'p' })).toHaveLength(1);
  db.exec("UPDATE identifier_counters SET high_water=56 WHERE kind='vid'");
  await restore();
  expect(readExistingProjectIdentity(destination)).toBe('p');
  const project = openProject(destination);
  try {
    expect(readNumberState(project.db)).toEqual({ shortCode: 'MiX4', locked: true });
    expect(
      project.db.prepare('SELECT kind,high_water FROM identifier_counters ORDER BY kind').all(),
    ).toEqual([
      { kind: 'aud', high_water: 2 },
      { kind: 'doc', high_water: 1 },
      { kind: 'img', high_water: 0 },
      { kind: 'res', high_water: 0 },
      { kind: 'vid', high_water: 55 },
    ]);
    expect(project.db.prepare('SELECT id,serial,asset_id FROM manuscripts').get()).toEqual({
      id: manuscript.id,
      serial: 1,
      asset_id: target.assetId,
    });
    expect(
      project.db.prepare('SELECT id,original_asset_id FROM manuscript_source_alignments').get(),
    ).toEqual({ id: align.id, original_asset_id: orig.assetId });
    expect(
      project.db.prepare('SELECT asset_id,source_number FROM identifier_origins').get(),
    ).toEqual({ asset_id: orig.assetId, source_number: 'ABC_aud_0001' });
    for (const [index, asset] of [orig, target].entries()) {
      expect(
        project.db
          .prepare('SELECT number_kind,serial FROM project_assets WHERE id=?')
          .get(asset.assetId),
      ).toEqual({ number_kind: 'aud', serial: index + 1 });
      expect(readFileSync(join(destination, asset.relpath))).toEqual(asset.bytes);
    }
  } finally {
    project.close();
  }
});

function removeCounter(db: InstanceType<typeof Database>) {
  const sql = (
    db.prepare("SELECT sql FROM sqlite_master WHERE name='identifier_counter_keep'").get() as {
      sql: string;
    }
  ).sql;
  db.exec(
    "DROP TRIGGER identifier_counter_keep; DELETE FROM identifier_counters WHERE kind='res';" + sql,
  );
}
it('rejects a missing unused counter before publishing a source-alignment backup', async () => {
  const { db, save, entry } = setup();
  removeCounter(db);
  await expect(save()).rejects.toThrow('invalid material identifier');
  expect(existsSync(entry)).toBe(false);
});
it('rejects reuse and restore of a backup with a valid file manifest but a missing pool', async () => {
  const { entry, save, restore, destination } = setup();
  await save();
  const file = join(entry, 'project', 'project.sqlite');
  const snapshot = new Database(file, { fileMustExist: true });
  try {
    removeCounter(snapshot);
  } finally {
    snapshot.close();
  }
  const path = join(entry, 'manifest.json');
  const manifest = JSON.parse(readFileSync(path, 'utf8')) as SourceAlignmentBackupManifest;
  const bytes = readFileSync(file);
  const database = manifest.files.find((x) => x.relpath === 'project.sqlite')!;
  database.sha256 = assetBytesHash(bytes);
  database.byteSize = bytes.length;
  writeFileSync(path, JSON.stringify(manifest));
  await expect(save()).rejects.toThrow('invalid material identifier');
  await expect(restore()).rejects.toThrow('invalid material identifier');
  expect(existsSync(destination)).toBe(false);
});
