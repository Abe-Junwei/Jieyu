import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { listDailyBackupDays, restoreDailyBackup, saveDailyProjectBackup } from './dailyBackup';
import { DESKTOP_PROJECT_USER_VERSION } from './schema';
import { strFromU8, strToU8, zipSync, unzipSync } from 'fflate';
import { afterEach, expect, it, vi } from 'vitest';
import { openProject } from './openProject';
import { createConfiguredProject, createConfiguredManuscript } from './projectCreation';
import { createMedia } from './media';
import { withEditReceipt } from './editReceipts';
import { getProjectAsset } from './projectAssets';
import { assetBytesHash } from './projectAssetFiles';
import { assertProjectBusinessIntegrity } from './projectIntegrity';
import {
  exportDesktopManuscriptJyt,
  exportDesktopVideoManuscript,
  isCurrentDesktopBackup,
  importDesktopJym,
  importDesktopJyt,
  videoExchangeReviewKey,
} from './projectExchange';

// Substitute only the candidate DDL. Exercise the desktop archive, installer and opener.
vi.mock('./schema', async (importOriginal) => {
  const original = await importOriginal<typeof import('./schema')>();
  const { identifierSchema } = await import('../../test/identifierSchema');
  return {
    ...original,
    DESKTOP_PROJECT_SCHEMA_SQL: identifierSchema(original.DESKTOP_PROJECT_SCHEMA_SQL),
  };
});

type Db = ReturnType<typeof openProject>['db'];
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
const video = Buffer.from(
  '1a45dfa3874282847765626d18538067ff1654ae6b8aae83838101ae83838102',
  'hex',
);
const relpath = 'media/clip.webm';
const counters = (db: Db) =>
  db.prepare('SELECT kind,high_water FROM identifier_counters ORDER BY kind').all();

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-selected-ids-'));
  roots.push(root);
  const folder = join(root, 'source'),
    destination = join(root, 'destination');
  const source = openProject(folder);
  const { db } = source;
  try {
    const { objectLanguages, workingLanguages } = createConfiguredProject(db, {
      operationId: 'private-creation',
      projectId: 'p',
      authorizedTarget: folder,
      title: { und: 'Field notes' },
      shortCode: 'Fn8',
      objectLanguages: [{ languageId: 'a' }],
      workingLanguages: [{ languageId: 'b' }],
      newLanguages: ['a', 'b'].map((draftId) => ({
        draftId,
        definition: { name: { und: draftId }, sourceType: 'user-custom' },
      })),
    });
    mkdirSync(join(folder, 'media'));
    writeFileSync(join(folder, relpath), video);
    const media = createMedia(db, folder, { relpath, sha256: assetBytesHash(video), duration: 1 });
    const { id: assetId } = db
      .prepare("SELECT id FROM project_assets WHERE media_id=? AND number_kind='vid'")
      .get(media.id) as { id: string };
    db.prepare('UPDATE project_assets SET sharing_allowed=1 WHERE id=?').run(assetId);
    const create = (db: Db, title: string, assetId: string | null = null) =>
      createConfiguredManuscript(db, {
        encodingVersion: 1,
        operationId: 'private-operation-' + title,
        title: { und: title },
        mode: assetId === null ? 'text' : 'recording',
        assetId,
        objectLanguages,
        workingLanguages,
        newLanguages: [],
        fieldValues: {},
      }).manuscript.id;
    const selected = create(db, 'selected', assetId);
    const other = create(db, 'unselected');
    withEditReceipt(
      db,
      {
        operationId: 'private-live-asset',
        kind: 'assets.patch',
        payload: { assetId },
        manuscriptId: () => selected,
      },
      () => getProjectAsset(db, assetId),
    );
    db.exec(
      "UPDATE identifier_counters SET high_water=CASE kind WHEN 'doc' THEN 12 WHEN 'vid' THEN 31 WHEN 'aud' THEN 8 WHEN 'img' THEN 67 ELSE 0 END",
    );
    const origin = db.prepare(
      'INSERT INTO identifier_origins(manuscript_id,relation,source_project_id,source_domain,source_object_id,source_number) VALUES(?,?,?,?,?,?)',
    );
    origin.run(selected, 'derived', 'p', 'asset', assetId, 'Fn8_vid_0001');
    origin.run(selected, 'derived', 'p', 'manuscript', other, 'Fn8_doc_0002');
    origin.run(selected, 'derived', 'p', 'asset', 'private-missing-asset', 'Fn8_img_0021');
    origin.run(selected, 'imported', 'private-project', 'asset', 'private-source', 'Else_res_0006');
    origin.run(other, 'derived', 'p', 'asset', assetId, 'Fn8_vid_0001');
    assertProjectBusinessIntegrity(db);
    return { source, folder, destination, selected, other, assetId, create };
  } catch (error) {
    source.close();
    throw error;
  }
}

it('invalidates a reviewed video even when only the high water of an unrelated pool changes', () => {
  const { source, selected } = fixture();
  try {
    const original = videoExchangeReviewKey(source.db, selected);
    source.db.exec("UPDATE identifier_counters SET high_water=68 WHERE kind='img'");
    expect(videoExchangeReviewKey(source.db, selected)).not.toBe(original);
  } finally {
    source.close();
  }
});

it.each(['ordinary', 'annotations', 'original'] as const)(
  'scopes %s archive provenance and continues numbering across install and reopen',
  (mode) => {
    const { source, folder, destination, selected, other, assetId, create } = fixture();
    let bytes: Uint8Array;
    try {
      bytes =
        mode === 'ordinary'
          ? exportDesktopManuscriptJyt(source.db, [selected])
          : exportDesktopVideoManuscript(source.db, folder, selected, mode);
    } finally {
      source.close();
    }
    const json = strFromU8(unzipSync(bytes)['data/project.json']!);
    expect(json).not.toContain(other);
    expect(json).not.toContain('private-');
    expect(json).not.toContain('Else_res_0006');
    if (mode === 'original') importDesktopJym(destination, bytes);
    else importDesktopJyt(destination, bytes);
    const project = openProject(destination, undefined, 'p');
    try {
      const { db } = project;
      assertProjectBusinessIntegrity(db);
      expect(db.prepare('SELECT short_code FROM project').get()).toEqual({ short_code: 'Fn8' });
      expect(counters(db)).toEqual([
        { kind: 'aud', high_water: 8 },
        { kind: 'doc', high_water: 12 },
        { kind: 'img', high_water: 67 },
        { kind: 'res', high_water: 0 },
        { kind: 'vid', high_water: 31 },
      ]);
      expect(db.prepare('SELECT id,serial FROM manuscripts').all()).toEqual([
        { id: selected, serial: 1 },
      ]);
      expect(db.prepare('SELECT id,number_kind,serial FROM project_assets').all()).toEqual([
        { id: assetId, number_kind: 'vid', serial: 1 },
      ]);
      expect(
        db
          .prepare('SELECT manuscript_id,source_object_id,source_number FROM identifier_origins')
          .all(),
      ).toEqual(
        mode === 'ordinary'
          ? [{ manuscript_id: selected, source_object_id: assetId, source_number: 'Fn8_vid_0001' }]
          : [],
      );
      expect(db.prepare('SELECT * FROM edit_receipts').all()).toEqual([]);
      if (mode === 'original') expect(readFileSync(join(destination, relpath))).toEqual(video);
      else expect(existsSync(join(destination, relpath))).toBe(false);
      create(db, 'continued');
    } finally {
      project.close();
    }
    const reopened = openProject(destination, undefined, 'p');
    try {
      assertProjectBusinessIntegrity(reopened.db);
      expect(reopened.db.prepare('SELECT serial FROM manuscripts ORDER BY serial').all()).toEqual([
        { serial: 1 },
        { serial: 13 },
      ]);
    } finally {
      reopened.close();
    }
  },
);

it('retains in-scope derived endpoints and only a redacted text-origin marker for a mixed selection', () => {
  const { source, destination, selected, other } = fixture();
  try {
    const bytes = exportDesktopManuscriptJyt(source.db, [selected, other, selected]);
    const json = strFromU8(unzipSync(bytes)['data/project.json']!);
    expect(json).not.toContain('private-');
    importDesktopJyt(destination, bytes);
  } finally {
    source.close();
  }
  const project = openProject(destination, undefined, 'p');
  try {
    const { db } = project;
    assertProjectBusinessIntegrity(db);
    expect(
      db.prepare('SELECT source_number FROM identifier_origins ORDER BY source_number').all(),
    ).toEqual([
      { source_number: 'Fn8_doc_0002' },
      { source_number: 'Fn8_vid_0001' },
      { source_number: 'Fn8_vid_0001' },
    ]);
    expect(
      db.prepare('SELECT kind,digest,manuscript_id,result_json FROM edit_receipts').all(),
    ).toEqual([
      {
        kind: 'createConfigured',
        digest: '0'.repeat(64),
        manuscript_id: other,
        result_json: '{"mode":"text"}',
      },
    ]);
  } finally {
    project.close();
  }
});

it('does not relax protected-original checks for ordinary or video scopes', () => {
  const { source, folder, assetId, selected } = fixture();
  try {
    const { db } = source;
    db.prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES (?,'identity')").run(
      assetId,
    );
    expect(() => exportDesktopManuscriptJyt(db, [selected])).toThrow('restricted original');
    expect(() => exportDesktopVideoManuscript(db, folder, selected, 'annotations')).toThrow(
      'restricted original',
    );
    expect(() => exportDesktopVideoManuscript(db, folder, selected, 'original')).toThrow(
      'restricted original',
    );
  } finally {
    source.close();
  }
});

it('never lists, restores or overwrites a video selection as a daily backup', () => {
  const { source, folder, destination, selected } = fixture();
  const backupDir = join(folder, '..', 'backups');
  const group = join(backupDir, 'format-' + DESKTOP_PROJECT_USER_VERSION);
  mkdirSync(group, { recursive: true });
  const day = '2026-12-23';
  const file = join(group, day + '.jym');
  try {
    const bytes = exportDesktopVideoManuscript(source.db, folder, selected, 'original');
    writeFileSync(file, bytes);
    expect(isCurrentDesktopBackup(bytes)).toBe(false);
    expect(listDailyBackupDays(backupDir)).toEqual([]);
    for (const args of [{}, { expectedProjectId: 'p' }])
      expect(() => restoreDailyBackup({ day, backupDir, destination, ...args })).toThrow();
    expect(existsSync(destination)).toBe(false);
    expect(() =>
      saveDailyProjectBackup({ db: source.db, folder, backupDir, now: new Date(2026, 11, 23, 12) }),
    ).toThrow();
    expect(readFileSync(file)).toEqual(Buffer.from(bytes));
    const files = unzipSync(bytes);
    const key = 'META-INF/manifest.json';
    const manifest = JSON.parse(strFromU8(files[key]!)) as Record<string, unknown>;
    for (const manuscripts of [null, undefined, [], [selected, selected], ['other'], [false]]) {
      const bad = zipSync({
        ...files,
        [key]: strToU8(JSON.stringify({ ...manifest, manuscripts })),
      });
      expect(isCurrentDesktopBackup(bad)).toBe(false);
      expect(() => importDesktopJym(destination, bad)).toThrow('selection is invalid');
      expect(existsSync(destination)).toBe(false);
    }
  } finally {
    source.close();
  }
});
