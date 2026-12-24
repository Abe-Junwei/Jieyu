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
import type { Manuscript } from './manuscripts';
import type { SourceAlignment, SourceAlignmentPreview } from './manuscriptSourceAlignment';
import {
  createSourceAlignmentBackup,
  restoreSourceAlignmentBackup,
  listSourceAlignmentBackups,
  sourceAlignmentBackupPoolDir,
  type SourceAlignmentBackupManifest,
} from './sourceAlignmentBackup';

const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  vi.unstubAllEnvs();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

function setup() {
  vi.stubEnv('VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED', '1');
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'jieyu-alignment-')));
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
    languageId: (
      db.prepare("SELECT language_id AS id FROM project_languages WHERE role='object'").get() as {
        id: string;
      }
    ).id,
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
  const operationId = 'backup';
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
it('keeps the asset identities and pre-edit names in the alignment snapshot, after restore and reopen', async () => {
  const { db, backupDir, save, restore, destination, align, manuscript, orig, target } = setup();
  const result = await save();
  expect(result.state).toBe('verified');
  expect(await save()).toEqual(result);
  expect(await listSourceAlignmentBackups({ backupDir, projectId: 'p' })).toHaveLength(1);
  db.exec("UPDATE project_assets SET display_name='renamed.wav'");
  await restore();
  expect(readExistingProjectIdentity(destination)).toBe('p');
  const project = openProject(destination);
  try {
    expect(project.db.prepare('SELECT id,asset_id FROM manuscripts').get()).toEqual({
      id: manuscript.id,
      asset_id: target.assetId,
    });
    expect(
      project.db.prepare('SELECT id,original_asset_id FROM manuscript_source_alignments').get(),
    ).toEqual({ id: align.id, original_asset_id: orig.assetId });
    for (const [asset, label] of [
      [orig, 'orig.wav'],
      [target, 'target.wav'],
    ] as const) {
      expect(
        project.db.prepare('SELECT display_name FROM project_assets WHERE id=?').get(asset.assetId),
      ).toEqual({ display_name: label });
      expect(readFileSync(join(destination, asset.relpath))).toEqual(asset.bytes);
    }
  } finally {
    project.close();
  }
});

function corruptDate(db: InstanceType<typeof Database>) {
  db.exec("UPDATE project_assets SET updated_at='not-a-date'");
}
it('rejects an invalid asset timestamp before publishing a source-alignment backup', async () => {
  const { db, save, entry } = setup();
  corruptDate(db);
  await expect(save()).rejects.toThrow('asset date is invalid');
  expect(existsSync(entry)).toBe(false);
});
it('rejects reuse and restore of a backup with a valid file manifest but an invalid asset timestamp', async () => {
  const { entry, save, restore, destination } = setup();
  await save();
  const file = join(entry, 'project', 'project.sqlite');
  const snapshot = new Database(file, { fileMustExist: true });
  try {
    corruptDate(snapshot);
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
  await expect(save()).rejects.toThrow('asset date is invalid');
  await expect(restore()).rejects.toThrow('asset date is invalid');
  expect(existsSync(destination)).toBe(false);
});
