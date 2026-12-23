/** Configured project and manuscript read/write contracts on the current format. */
import { DESKTOP_PROJECT_USER_VERSION } from './schema';
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { callDesktopSession } from './desktopCall';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import { createOrthography, ensureProjectLanguage } from './catalog';
import { getLayer } from './layers';
import { setLayerStyle } from './layerStructure';
import { inspectEditReceipt, withEditReceipt } from './editReceipts';
import { deleteManuscript } from './manuscripts';
import { purgeManuscript } from './manuscriptPurge';
import { listDailyBackupDays, restoreDailyBackup, saveDailyProjectBackup } from './dailyBackup';
import { openProject } from './openProject';
import { readStoredUnit } from './units';

const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function directory() {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-format37-adapter-'));
  roots.push(root);
  return root;
}
function fresh() {
  const folder = directory();
  const { sessionId } = openDesktopSession(folder, [folder]);
  const { db } = requireDesktopSession(sessionId);
  for (const id of ['a', 'b'])
    ensureProjectLanguage(db, { id, sourceType: 'user-custom', name: { und: id } });
  const oa = createOrthography(db, {
    languageId: 'a',
    name: { und: 'A' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  }).id;
  const oa2 = createOrthography(db, {
    languageId: 'a',
    name: { und: 'A2' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  }).id;
  const ob = createOrthography(db, {
    languageId: 'b',
    name: { und: 'B' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  }).id;
  db.exec(`INSERT INTO project_languages (project_id,role,language_id,sort_order) SELECT id,'object','a',0 FROM project;
    INSERT INTO project_languages (project_id,role,language_id,sort_order) SELECT id,'object','b',1 FROM project;
    INSERT INTO project_languages (project_id,role,language_id,sort_order) SELECT id,'working','b',0 FROM project;`);
  const manuscript = callDesktopSession(sessionId, 'manuscripts.create', {
    title: { und: 'Clip' },
  }) as { id: string };
  db.prepare(
    "INSERT INTO manuscript_languages VALUES (?,'object','a',NULL,0),(?,'object','b',NULL,1),(?,'working','b',NULL,0)",
  ).run(manuscript.id, manuscript.id, manuscript.id);
  const input = {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
    languageId: 'a',
    languages: [
      { languageId: 'a', orthographyId: oa },
      { languageId: 'b', orthographyId: ob },
    ],
  };
  const layer = callDesktopSession(sessionId, 'layers.create', input) as { id: string };
  return { folder, sessionId, db, manuscript, input, layer, oa, oa2, ob };
}
const style = {
  displayFont: null,
  displayFontSize: null,
  displayBold: false,
  displayItalic: false,
};

it('projects the default orthography from the member row, edits only that member and reads it after reopening', () => {
  const item = fresh();
  expect(getLayer(item.db, item.layer.id)?.orthographyId).toBe(item.oa);
  setLayerStyle(item.db, { ...style, id: item.layer.id, orthographyId: item.oa2 });
  expect(
    item.db
      .prepare('SELECT language_id,orthography_id FROM layer_languages ORDER BY sort_order')
      .all(),
  ).toEqual([
    { language_id: 'a', orthography_id: item.oa2 },
    { language_id: 'b', orthography_id: item.ob },
  ]);
  resetDesktopSessions();
  const reopened = openDesktopSession(item.folder, [item.folder]);
  const db = requireDesktopSession(reopened.sessionId).db;
  expect(
    callDesktopSession(reopened.sessionId, 'layers.list', { manuscriptId: item.manuscript.id }),
  ).toEqual([
    expect.objectContaining({ id: item.layer.id, languageId: 'a', orthographyId: item.oa2 }),
  ]);
  setLayerStyle(db, { ...style, id: item.layer.id, orthographyId: null, reset: true });
  expect(getLayer(db, item.layer.id)?.orthographyId).toBeNull();
  expect(
    db.prepare('SELECT orthography_id FROM layer_languages WHERE language_id=?').get('b'),
  ).toEqual({ orthography_id: item.ob });
});

it('refuses duplicate members, missing defaults and mismatched orthographies without keeping a partial layer', () => {
  const item = fresh();
  const variants = [
    { languages: [{ languageId: 'b' }] },
    { languages: [{ languageId: 'a' }, { languageId: 'a' }] },
    { languages: [{ languageId: 'a', orthographyId: item.ob }] },
    { languageId: null, languages: [] },
    { languages: 'a' },
    { languages: [{ languageId: 'a', extra: true }] },
  ];
  for (const patch of variants)
    expect(() =>
      callDesktopSession(item.sessionId, 'layers.create', { ...item.input, ...patch, key: 'bad' }),
    ).toThrow();
  expect(item.db.prepare('SELECT id FROM layers').all()).toEqual([{ id: item.layer.id }]);
  expect(item.db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  item.db
    .prepare(
      'INSERT INTO media (id,relpath,sha256,filename,duration,created_at) VALUES (?,?,?,?,?,?)',
    )
    .run('point-media', 'point.wav', 'aa', 'point.wav', 1, 't');
  item.db
    .prepare(
      `INSERT INTO project_assets (id,media_id,media_qualification_status,display_name,created_at,updated_at)
       VALUES ('point-asset','point-media','ready','Point','t','t')`,
    )
    .run();
  item.db
    .prepare('UPDATE manuscripts SET asset_id=? WHERE id=?')
    .run('point-asset', item.manuscript.id);
  const point = callDesktopSession(item.sessionId, 'layers.create', {
    ...item.input,
    key: 'point',
    contentType: 'point',
    languageId: null,
    languages: [],
  }) as { id: string };
  setLayerStyle(item.db, { ...style, id: point.id, orthographyId: null, reset: true });
  expect(getLayer(item.db, point.id)).toMatchObject({ languageId: null, orthographyId: null });
  expect(item.db.prepare('SELECT * FROM layer_languages WHERE layer_id=?').all(point.id)).toEqual(
    [],
  );
});

it('writes project-bound receipts through registered editing, replays them after reopening and detects cross-project copies', () => {
  const item = fresh();
  const input = {
    layerId: item.layer.id,
    startMs: 0,
    endMs: 1000,
    text: 'body',
    operationId: 'stable-create',
  };
  const created = callDesktopSession(item.sessionId, 'units.create', input);
  expect(item.db.prepare('SELECT project_id,manuscript_id FROM edit_receipts').get()).toEqual({
    project_id: (item.db.prepare('SELECT id FROM project').get() as { id: string }).id,
    manuscript_id: item.manuscript.id,
  });
  resetDesktopSessions();
  const again = openDesktopSession(item.folder, [item.folder]);
  expect(callDesktopSession(again.sessionId, 'units.create', input)).toEqual(created);
  const db = requireDesktopSession(again.sessionId).db;
  expect(db.prepare('SELECT COUNT(*) AS n FROM units').get()).toEqual({ n: 1 });
  db.prepare('INSERT INTO project (id,title_json,created_at,updated_at) VALUES (?,?,?,?)').run(
    'other-project',
    '{"und":"Other"}',
    't',
    't',
  );
  db.prepare('UPDATE edit_receipts SET project_id=?').run('other-project');
  db.prepare('UPDATE project_languages SET project_id=?').run('other-project');
  db.prepare('DELETE FROM project WHERE id<>?').run('other-project');
  expect(() => callDesktopSession(again.sessionId, 'units.create', input)).toThrow(
    'operation id conflict',
  );
});

it('accepts null manuscript scope, preserves receipt identity and rolls back a failed receipt with its data', () => {
  const { db } = fresh();
  const receipt = {
    operationId: 'project-scope',
    kind: 'createText' as const,
    payload: { title: 'updated' },
    manuscriptId: () => null,
  };
  const result = withEditReceipt(db, receipt, () => {
    db.prepare('UPDATE project SET metadata_revision=metadata_revision+1').run();
    return { updated: true };
  });
  expect(inspectEditReceipt(db, receipt)).toEqual({ status: 'committed', result });
  expect(
    withEditReceipt(db, receipt, () => {
      throw new Error('must not execute');
    }),
  ).toEqual(result);
  expect(db.prepare('SELECT metadata_revision FROM project').get()).toEqual({
    metadata_revision: 1,
  });
  expect(() =>
    withEditReceipt(
      db,
      { ...receipt, operationId: 'bad-scope', manuscriptId: () => 'missing' },
      () => {
        db.prepare('UPDATE project SET metadata_revision=metadata_revision+1').run();
        return { updated: true };
      },
    ),
  ).toThrow('receipt manuscript is missing');
  expect(db.prepare('SELECT metadata_revision FROM project').get()).toEqual({
    metadata_revision: 1,
  });
  db.exec(
    "CREATE TRIGGER reject_receipt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt failed'); END;",
  );
  expect(() =>
    withEditReceipt(db, { ...receipt, operationId: 'failed' }, () => {
      db.prepare('UPDATE project SET metadata_revision=metadata_revision+1').run();
      return { updated: true };
    }),
  ).toThrow('receipt failed');
  expect(db.prepare('SELECT metadata_revision FROM project').get()).toEqual({
    metadata_revision: 1,
  });
  expect(inspectEditReceipt(db, { ...receipt, operationId: 'failed' })).toEqual({
    status: 'not-submitted',
  });
});

it('purges all language members together with their manuscript while keeping the catalog', () => {
  const item = fresh();
  const other = callDesktopSession(item.sessionId, 'manuscripts.create', {
    title: { und: 'Other' },
  }) as { id: string };
  item.db
    .prepare(
      "INSERT INTO manuscript_languages VALUES (?,'object','a',NULL,0),(?,'object','b',NULL,1),(?,'working','b',NULL,0)",
    )
    .run(other.id, other.id, other.id);
  const otherLayer = callDesktopSession(item.sessionId, 'layers.create', {
    ...item.input,
    manuscriptId: other.id,
  }) as { id: string };
  deleteManuscript(item.db, item.manuscript.id);
  item.db
    .prepare('UPDATE manuscripts SET retain_until=?,reminder_shown_at=? WHERE id=?')
    .run('2000-01-01', '2000-01-01', item.manuscript.id);
  purgeManuscript(item.db, item.manuscript.id);
  expect(item.db.prepare('SELECT layer_id FROM layer_languages').all()).toEqual([
    { layer_id: otherLayer.id },
    { layer_id: otherLayer.id },
  ]);
  expect(item.db.prepare('SELECT manuscript_id FROM manuscript_languages').all()).toEqual([
    { manuscript_id: other.id },
    { manuscript_id: other.id },
    { manuscript_id: other.id },
  ]);
  expect(item.db.prepare('SELECT COUNT(*) AS n FROM project_languages').get()).toEqual({ n: 3 });
  expect(item.db.prepare('SELECT COUNT(*) AS n FROM languages').get()).toEqual({ n: 2 });
  expect(item.db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

it('keeps three current-format backups, restores the multilingual project and preserves other-format files', () => {
  const item = fresh();
  const created = callDesktopSession(item.sessionId, 'units.create', {
    layerId: item.layer.id,
    startMs: 0,
    endMs: 1000,
    text: 'backed-up body',
    operationId: 'backed-up-edit',
  }) as { id: string };
  const receipt = item.db
    .prepare('SELECT project_id,manuscript_id,result_json FROM edit_receipts')
    .get();
  // A role stays only on the most specific node of each path (ADR-0204).
  item.db.exec(`UPDATE languages SET parent_id='a',family='Field family' WHERE id='b';
    DELETE FROM project_languages WHERE role='object' AND language_id='a';`);
  const backupDir = directory();
  const originals = [
    join(backupDir, '2026-12-04.jym'),
    join(backupDir, 'format-36', '2026-12-04.jym'),
    join(backupDir, 'format-37', '2026-12-04.jym'),
    join(backupDir, 'format-38', '2026-12-04.jym'),
    join(backupDir, `format-${DESKTOP_PROJECT_USER_VERSION - 1}`, '2026-12-04.jym'),
  ];
  mkdirSync(join(backupDir, 'format-36'));
  mkdirSync(join(backupDir, 'format-37'));
  mkdirSync(join(backupDir, 'format-38'));
  mkdirSync(join(backupDir, `format-${DESKTOP_PROJECT_USER_VERSION - 1}`));
  for (const file of originals) writeFileSync(file, 'preserve original');
  let saved = '';
  for (let day = 1; day <= 4; day++)
    saved = saveDailyProjectBackup({
      db: item.db,
      folder: item.folder,
      backupDir,
      now: new Date(2026, 11, day, 12),
    });
  expect(saved).toBe(
    join(realpathSync(backupDir), `format-${DESKTOP_PROJECT_USER_VERSION}`, '2026-12-04.jym'),
  );
  expect(readdirSync(join(backupDir, `format-${DESKTOP_PROJECT_USER_VERSION}`))).toEqual([
    '2026-12-02.jym',
    '2026-12-03.jym',
    '2026-12-04.jym',
  ]);
  expect(listDailyBackupDays(backupDir)).toEqual(['2026-12-04', '2026-12-03', '2026-12-02']);
  for (const file of originals) expect(readFileSync(file, 'utf8')).toBe('preserve original');
  const destination = directory();
  restoreDailyBackup({ backupDir, day: '2026-12-04', destination });
  const restored = openProject(destination);
  try {
    expect(getLayer(restored.db, item.layer.id)?.orthographyId).toBe(item.oa);
    expect(
      restored.db.prepare("SELECT parent_id,family FROM languages WHERE id='b'").get(),
    ).toEqual({ parent_id: 'a', family: 'Field family' });
    expect(readStoredUnit(restored.db, created.id)?.text).toBe('backed-up body');
    expect(
      restored.db.prepare('SELECT project_id,manuscript_id,result_json FROM edit_receipts').get(),
    ).toEqual(receipt);
    expect(
      restored.db.prepare('SELECT language_id FROM layer_languages ORDER BY sort_order').all(),
    ).toEqual([{ language_id: 'a' }, { language_id: 'b' }]);
  } finally {
    restored.close();
  }
});

it('does not overwrite or prune an unknown package placed inside the current-format group', () => {
  const item = fresh();
  const backupDir = directory();
  const saved = saveDailyProjectBackup({
    db: item.db,
    folder: item.folder,
    backupDir,
    now: new Date(2026, 11, 1, 12),
  });
  const files = unzipSync(readFileSync(saved));
  for (const file of ['META-INF/manifest.json', 'data/project.json']) {
    const data = JSON.parse(strFromU8(files[file]!)) as { userVersion: number };
    data.userVersion = DESKTOP_PROJECT_USER_VERSION + 1;
    files[file] = strToU8(JSON.stringify(data));
  }
  const unknown = zipSync(files);
  writeFileSync(saved, unknown);
  expect(() =>
    saveDailyProjectBackup({
      db: item.db,
      folder: item.folder,
      backupDir,
      now: new Date(2026, 11, 1, 12),
    }),
  ).toThrow('backup file format is incompatible');
  for (let day = 2; day <= 5; day++)
    saveDailyProjectBackup({
      db: item.db,
      folder: item.folder,
      backupDir,
      now: new Date(2026, 11, day, 12),
    });
  expect(readFileSync(saved)).toEqual(Buffer.from(unknown));
  expect(listDailyBackupDays(backupDir)).toEqual(['2026-12-05', '2026-12-04', '2026-12-03']);
  const destination = directory();
  expect(() => restoreDailyBackup({ backupDir, day: '2026-12-01', destination })).toThrow(
    'version is unsupported',
  );
  expect(readdirSync(destination)).toEqual([]);
  expect(readFileSync(saved)).toEqual(Buffer.from(unknown));
});

it('refuses a format-group symlink instead of writing into another format directory', () => {
  const item = fresh();
  const backupDir = directory();
  const older = join(backupDir, 'format-36');
  mkdirSync(older);
  writeFileSync(join(older, '2026-12-04.jym'), 'keep');
  symlinkSync(
    older,
    join(backupDir, `format-${DESKTOP_PROJECT_USER_VERSION}`),
    process.platform === 'win32' ? 'junction' : 'dir',
  );
  expect(() => saveDailyProjectBackup({ db: item.db, folder: item.folder, backupDir })).toThrow(
    'backup format directory is invalid',
  );
  expect(readFileSync(join(older, '2026-12-04.jym'), 'utf8')).toBe('keep');
});
