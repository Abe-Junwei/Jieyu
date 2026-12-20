// Characterization of dba107f86, not acceptance criteria for future sharing.
import { it, expect, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync, strFromU8 } from 'fflate';
import { openConfiguredFixture as open } from '../src/test/desktopConfiguredFixture';
import { openProject } from '../src/db/desktop/openProject';
import { desktopOperations } from '../src/db/desktop/operationContract';
import { grantExchangePath } from '../src/desktop/exchangePathGrant';
import { desktopExchangeHandlers } from '../src/db/desktop/exchangeCommands';
import {
  readTextLanguageState,
  writeTextLanguageRanges,
} from '../src/db/desktop/textLanguageWrite';
import {
  openDesktopManuscriptPackage,
  isCurrentDesktopBackup,
} from '../src/db/desktop/projectExchange';
import { saveDailyProjectBackup, restoreDailyBackup } from '../src/db/desktop/dailyBackup';
let root, folder, source, manuscriptId, projectId;
const sessionId = 'isolated';
const media = 'synthetic restricted recording';
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'jieyu-exchange-control-'));
  folder = join(root, 'project');
  source = open(folder);
  const { db } = source;
  projectId = db.prepare('SELECT id FROM project').pluck().get();
  writeFileSync(join(folder, 'local-name.wav'), media);
  db.prepare(
    "INSERT INTO media(id,relpath,filename,sha256,duration,created_at) VALUES('m','local-name.wav','local-name.wav',?,3,'t')",
  ).run(createHash('sha256').update(media).digest('hex'));
  manuscriptId = source.manuscripts.create({ title: { und: 'selected' }, mediaId: 'm' }).id;
  source.manuscripts.create({ title: { und: 'unselected' }, mediaId: null });
  const layer = source.layers.create({
    manuscriptId,
    key: 'tx',
    name: { und: 'transcript' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  const unit = source.units.create({ layerId: layer.id, startMs: 100, endMs: 250, text: 'public' });
  const { basis, defaultId } = readTextLanguageState(db, unit.id);
  writeTextLanguageRanges(db, basis.baseTextId, layer.id, [
    {
      id: 'pending',
      start: 0,
      end: 2,
      state: 'pending',
      languageId: null,
      reason: 'boundary',
      evidence: [
        {
          id: 'e',
          languageId: defaultId,
          sourceRangeId: 'old',
          wasExplicit: true,
          sourceBody: 'removed-secret',
          sourceStartUtf16: 0,
          sourceEndUtf16: 2,
        },
      ],
    },
  ]);
  db.exec(`INSERT INTO speakers(id,name,address,access_rights,created_at,updated_at) VALUES
 ('s','selected person','private-address','confidential','t','t'),('other','unused-person',NULL,NULL,'t','t')`);
  db.prepare("UPDATE units SET speaker_id='s' WHERE id=?").run(unit.id);
  db.prepare(
    "INSERT INTO edit_receipts(operation_id,manuscript_id,kind,digest,result_json,committed_at,project_id) VALUES('op',?,'test',hex(zeroblob(32)),?,'t',?)",
  ).run(manuscriptId, JSON.stringify({ value: 'receipt-secret' }), projectId);
});
afterEach(() => {
  source?.close();
  if (root) rmSync(root, { recursive: true, force: true });
});
function save(method, ext) {
  const file = join(root, method + '.' + ext);
  const grantId = grantExchangePath(sessionId, file, 'export');
  const op = 'exchange.' + method;
  const input = method === 'exportManuscript' ? { grantId, manuscriptId } : { grantId };
  expect(() => desktopOperations[op].check({ ...input, purpose: 'backup' })).toThrow();
  const checked = desktopOperations[op].check(input);
  const run = (id) =>
    desktopExchangeHandlers[op].run({ db: source.db, folder, sessionId: id }, checked);
  expect(() => run('other-session')).toThrow('not granted');
  expect(existsSync(file)).toBe(false);
  run(sessionId);
  expect(() => run(sessionId)).toThrow('not granted');
  return file;
}
function inspect(dest, withBytes) {
  const restored = openProject(dest);
  try {
    const read = (sql) => restored.db.prepare(sql).pluck().get();
    expect(read("SELECT address FROM speakers WHERE id='s'")).toBe('private-address');
    expect(read("SELECT name FROM speakers WHERE id='other'")).toBe('unused-person');
    expect(read("SELECT result_json FROM edit_receipts WHERE operation_id='op'")).toContain(
      'receipt-secret',
    );
    expect(read("SELECT source_body FROM unit_text_language_evidence WHERE id='e'")).toBe(
      'removed-secret',
    );
    expect(read("SELECT body FROM unit_texts WHERE body='public'")).toBe('public');
    expect(read("SELECT relpath FROM media WHERE id='m'")).toBe('local-name.wav');
    const audio = join(dest, 'local-name.wav');
    expect(existsSync(audio)).toBe(withBytes);
    if (withBytes) expect(readFileSync(audio, 'utf8')).toBe(media);
  } finally {
    restored.close();
  }
}
it.each([
  ['exportManuscript', 'jyt'],
  ['exportJyt', 'jyt'],
  ['exportJym', 'jym'],
])('%s preserves metadata independently of audio inclusion', (method, ext) => {
  const file = save(method, ext);
  const zip = unzipSync(readFileSync(file));
  const raw = strFromU8(zip['data/project.json']);
  for (const marker of [
    'private-address',
    'unused-person',
    'removed-secret',
    'receipt-secret',
    'local-name.wav',
  ])
    expect(raw).toContain(marker);
  expect(JSON.parse(raw).tables.manuscripts).toHaveLength(method === 'exportManuscript' ? 1 : 2);
  expect(Object.keys(zip).filter((k) => k.startsWith('media/'))).toHaveLength(
    ext === 'jym' ? 1 : 0,
  );
  const dest = join(root, 'opened');
  openDesktopManuscriptPackage(dest, file);
  inspect(dest, ext === 'jym');
});
it('distinguishes package format checks from backup provenance', () => {
  const ordinary = readFileSync(save('exportJym', 'jym'));
  expect(isCurrentDesktopBackup(ordinary, projectId)).toBe(true);
  expect(isCurrentDesktopBackup(ordinary, 'different')).toBe(false);
  const backupDir = join(root, 'backups');
  const daily = saveDailyProjectBackup({
    folder,
    db: source.db,
    backupDir,
    now: new Date(2026, 11, 13, 12),
  });
  const copy = join(root, 'copy');
  openDesktopManuscriptPackage(copy, daily);
  inspect(copy, true);
  const destination = join(root, 'restored');
  restoreDailyBackup({ backupDir, day: '2026-12-13', destination, expectedProjectId: projectId });
  inspect(destination, true);
});
it('rejects a renamed JYT without installing or overwriting the source', () => {
  const bytes = readFileSync(save('exportJyt', 'jyt'));
  const wrong = join(root, 'wrong.jym'),
    dest = join(root, 'invalid');
  writeFileSync(wrong, bytes);
  expect(() => openDesktopManuscriptPackage(dest, wrong)).toThrow();
  expect(existsSync(join(dest, 'project.sqlite'))).toBe(false);
  expect(readFileSync(wrong).equals(bytes)).toBe(true);
});
it('leaves an occupied destination intact and rejects a different project at restore', () => {
  const file = save('exportJym', 'jym');
  const original = readFileSync(file);
  expect(() => openDesktopManuscriptPackage(root, file)).toThrow('not empty');
  expect(readFileSync(file).equals(original)).toBe(true);
  expect(existsSync(join(root, 'project.sqlite'))).toBe(false);
  const backupDir = join(root, 'backups'),
    destination = join(root, 'wrong-project');
  saveDailyProjectBackup({ folder, db: source.db, backupDir, now: new Date(2026, 11, 13, 12) });
  expect(() =>
    restoreDailyBackup({ backupDir, day: '2026-12-13', destination, expectedProjectId: 'another' }),
  ).toThrow('identity changed');
  expect(existsSync(destination)).toBe(false);
});
