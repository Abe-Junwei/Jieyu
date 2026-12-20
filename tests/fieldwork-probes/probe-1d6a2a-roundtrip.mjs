import { capture } from './probe-1d6a2a-capture.mjs';
import { it, expect, afterEach } from 'vitest';
import { mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { openProject } from '../src/db/desktop/openProject';
import { assertProjectBusinessIntegrity } from '../src/db/desktop/projectIntegrity';
import {
  exportDesktopJyt,
  exportDesktopJym,
  exportDesktopManuscriptJyt,
  exportDesktopVideoManuscript,
  importDesktopJyt,
  importDesktopJym,
} from '../src/db/desktop/projectExchange';
import {
  resetHistory,
  historyState,
  historyBook,
  rememberHistoryFrame,
  withHistoryTransaction,
  historyHoldsIds,
} from '../src/db/desktop/sessionHistory';
import { replaySessionHistory } from '../src/db/desktop/historyCommands';

let root, source;
const period = capture({
  start: { date: { value: '2000-02-29', precision: 'day' }, time: '13' },
  end: null,
  estimated: true,
  timeZone: 'Asia/Shanghai',
}).raw;
afterEach(() => {
  source?.close();
  resetHistory();
  if (root) rmSync(root, { recursive: true, force: true });
});
function setup() {
  root = mkdtempSync(join(tmpdir(), 'jy-a2a-combined-'));
  source = openProject(join(root, 'src'));
  const db = source.db;
  const video = join(root, 'src', 'test.mp4');
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=size=32x32:rate=5:duration=1',
    '-c:v',
    'mpeg4',
    video,
  ]);
  const hash = createHash('sha256').update(readFileSync(video)).digest('hex');
  const t = '2026-12-13T00:00:00.000Z';
  db.exec(`BEGIN;
 INSERT INTO project(id,title_json,description,created_at,updated_at) VALUES('p','{"und":"project"}','desc','${t}','${t}');
 INSERT INTO languages(id,parent_id,name_json,iso6393,source_type,created_at,updated_at) VALUES
 ('a',NULL,'{"und":"ancestor"}','abc','user-custom','${t}','${t}'),
 ('b','a','{"und":"child"}','abc','user-custom','${t}','${t}'),
 ('other',NULL,'{"und":"unused"}',NULL,'user-custom','${t}','${t}');
 INSERT INTO project_languages VALUES('p','working','a',NULL,0),('p','object','b',NULL,0),('p','object','other',NULL,1);
 INSERT INTO orthographies(id,language_id,name_json,created_at,updated_at) VALUES('scheme','b','{"und":"scheme"}','${t}','${t}'),('hidden','other','{"und":"excluded"}','${t}','${t}');
 UPDATE project_languages SET orthography_id='scheme' WHERE language_id='b';
 INSERT INTO media(id,relpath,sha256,filename,duration,created_at) VALUES('m','test.mp4','${hash}','test.mp4',1,'${t}');
 INSERT INTO project_assets(id,media_id,display_name,media_qualification_status,sharing_allowed,created_at,updated_at) VALUES('x','m','video','ready-video-only',1,'${t}','${t}');
 INSERT INTO fieldwork_asset_languages VALUES('x','b',NULL);
 INSERT INTO manuscripts(id,title_json,asset_id,description,created_at,updated_at) VALUES('doc','{"und":"doc"}','x','notes','${t}','${t}');
 INSERT INTO manuscript_languages VALUES('doc','object','b',NULL,0),('doc','working','a',NULL,0);
 INSERT INTO fieldwork_metadata(id,asset_id,location_text,capture_period_json) VALUES('site','x','place','${period}');
 INSERT INTO fieldwork_metadata(id,manuscript_id,latitude,longitude) VALUES('point','doc',29,100);
 UPDATE manuscripts SET metadata_revision=9007199254740991 WHERE id='doc';
 INSERT INTO speakers(id,name,pseudonym,created_at,updated_at) VALUES('s','synthetic','alias','${t}','${t}');
 INSERT INTO layers(id,manuscript_id,key,name_json,tier_type,content_type,language_id,sort_order,created_at,updated_at)
 VALUES('l','doc','tx','{"und":"tx"}','time-aligned','transcription','b',0,'${t}','${t}');
 INSERT INTO layer_languages VALUES('l','b',NULL,0),('l','a',NULL,1);
 INSERT INTO speakers(id,name,created_at,updated_at) VALUES('unused','unused person','${t}','${t}');
 INSERT INTO units(id,layer_id,speaker_id,start_ms,end_ms,sort_order,created_at,updated_at) VALUES('u','l','s',0,800,0,'${t}','${t}');
 INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES('text','u','l','transcription','ab','${t}');
 INSERT INTO unit_text_language_ranges VALUES('r','text','l',0,1,'pending',NULL,'boundary');
 INSERT INTO unit_text_language_evidence VALUES('e','r','l','a',NULL,1,'ab',0,1);
 INSERT INTO custom_field_definitions(id,target_type,name_json,field_type,sort_order,created_at,updated_at) VALUES('def','speaker','{"und":"code"}','text',0,'${t}','${t}');
 INSERT INTO custom_field_definitions(id,target_type,name_json,field_type,sort_order,created_at,updated_at) VALUES('orth','orthography','{"und":"orth"}','text',1,'${t}','${t}');
 INSERT INTO custom_field_values VALUES('orth','orthography','scheme','"included"','${t}'),('orth','orthography','hidden','"excluded"','${t}');
 INSERT INTO custom_field_values VALUES('def','speaker','s','"example"','${t}');
 COMMIT;`);
  assertProjectBusinessIntegrity(db);
  return db;
}
it('candidate archives and failure cleanup', { timeout: 120_000 }, () => {
  const db = setup(),
    dir = join(root, 'src');
  console.log('driver', db.prepare('select sqlite_version()').pluck().get());
  if (process.env.JIEYU_PROBE_CONTROL === 'revision') {
    expect(() => importDesktopJyt(join(root, 'control'), exportDesktopJyt(db))).toThrow(
      /metadata_revision/,
    );
    return;
  }
  if (process.env.JIEYU_PROBE_CONTROL === 'video') {
    const rows = JSON.parse(
      strFromU8(
        unzipSync(exportDesktopVideoManuscript(db, dir, 'doc', 'annotations'))['data/project.json'],
      ),
    ).tables;
    expect(rows.unit_text_language_ranges).toMatchObject([{ id: 'r', text_id: 'text' }]);
    expect(rows.unit_text_language_evidence).toMatchObject([
      { id: 'e', range_id: 'r', source_body: 'ab' },
    ]);
    expect(rows.fieldwork_metadata).toEqual([]);
    expect(rows.fieldwork_asset_languages).toEqual([]);
    return;
  }
  const cases = [
    ['all', 'jyt', exportDesktopJyt(db)],
    ['backup', 'jym', exportDesktopJym(db, dir, 'backup')],
    ['single', 'jyt', exportDesktopManuscriptJyt(db, ['doc'])],
    ['annotations', 'jyt', exportDesktopVideoManuscript(db, dir, 'doc', 'annotations')],
    ['original', 'jym', exportDesktopVideoManuscript(db, dir, 'doc', 'original')],
  ];
  for (const [name, kind, bytes] of cases) {
    const target = join(root, name);
    const media = kind === 'jym';
    const open = media ? importDesktopJym : importDesktopJyt;
    const files = unzipSync(bytes);
    expect(Boolean(files['media/m'])).toBe(media);
    open(target, bytes);
    const saved = openProject(target);
    try {
      const read = (q) => saved.db.prepare(q).pluck().get();
      assertProjectBusinessIntegrity(saved.db);
      expect(read('SELECT count(*) FROM languages')).toBe(['all', 'backup'].includes(name) ? 3 : 2);
      expect(read('SELECT location_text FROM fieldwork_metadata WHERE asset_id IS NOT NULL')).toBe(
        'place',
      );
      expect(
        read('SELECT capture_period_json FROM fieldwork_metadata WHERE asset_id IS NOT NULL'),
      ).toBe(period);
      expect(read('SELECT latitude FROM fieldwork_metadata WHERE manuscript_id IS NOT NULL')).toBe(
        29,
      );
      expect(read('SELECT metadata_revision FROM manuscripts')).toBe(Number.MAX_SAFE_INTEGER);
      expect(read('SELECT metadata_revision FROM project_assets')).toBe(1);
      expect(read('SELECT language_id FROM fieldwork_asset_languages')).toBe('b');
      expect(read('SELECT source_body FROM unit_text_language_evidence')).toBe('ab');
      const videoShare = name === 'annotations' || name === 'original';
      if (videoShare) {
        expect(read("SELECT count(*) FROM speakers WHERE id='s' OR pseudonym IS NOT NULL")).toBe(0);
        expect(
          read(
            "SELECT name FROM speakers JOIN units ON units.speaker_id=speakers.id WHERE units.id='u'",
          ),
        ).toBe('S1');
      } else expect(read("SELECT pseudonym FROM speakers WHERE id='s'")).toBe('alias');
      const full = ['all', 'backup'].includes(name);
      expect(read("SELECT count(*) FROM speakers WHERE id='unused'")).toBe(full ? 1 : 0);
      expect(read("SELECT value_json FROM custom_field_values WHERE target_id='scheme'")).toBe(
        '"included"',
      );
      expect(read("SELECT count(*) FROM custom_field_values WHERE target_id='hidden'")).toBe(
        full ? 1 : 0,
      );
      expect(read("SELECT value_json FROM custom_field_values WHERE target_id='s'")).toBe(
        videoShare ? undefined : '"example"',
      );
      expect(existsSync(join(target, 'test.mp4'))).toBe(media);
      if (media)
        expect(readFileSync(join(target, 'test.mp4'))).toEqual(readFileSync(join(dir, 'test.mp4')));
    } finally {
      saved.close();
    }
    expect(() => open(target, bytes)).toThrow(/not empty/);
    const modified = unzipSync(bytes);
    const data = JSON.parse(strFromU8(modified['data/project.json']));
    data.tables.fieldwork_metadata[0].capture_period_json = ' ' + period;
    modified['data/project.json'] = strToU8(JSON.stringify(data));
    expect(() => open(target + '-invalid', zipSync(modified))).toThrow();
    expect(existsSync(join(target + '-invalid', 'project.sqlite'))).toBe(false);
    if (media) {
      const key = 'data/project.json',
        payload = JSON.parse(strFromU8(files[key]));
      payload.tables.languages.find((l) => l.id === 'a').parent_id = 'b';
      files[key] = strToU8(JSON.stringify(payload));
      const bad = target + '-bad';
      expect(() => open(bad, zipSync(files))).toThrow(/cycle/);
      for (const path of ['test.mp4', 'project.sqlite'])
        expect(existsSync(join(bad, path))).toBe(false);
    }
  }
});
it('candidate parent move via real replay command, held IDs and receipt rollback', () => {
  const db = setup(),
    scopeId = 'project/p',
    sid = 'probe';
  const state = () => historyState(sid, scopeId);
  const parent = () => db.prepare("SELECT parent_id FROM languages WHERE id='b'").pluck().get();
  withHistoryTransaction(db, () => {
    db.exec("UPDATE languages SET parent_id=NULL,catalog_revision=1 WHERE id='b'");
    rememberHistoryFrame(
      sid,
      { kind: 'probeNode', undo: { id: 'b', before: 'a', after: null, revision: 1 } },
      [scopeId],
    );
  });
  const request = (dir, operationId) => ({
    operationId,
    scopeId,
    frameId: state()[dir].at(-1).frameId,
    revisions: { [scopeId]: state().revision },
  });
  const run = (dir, req) =>
    withHistoryTransaction(db, () => replaySessionHistory(db, sid, req, dir));
  const undo = request('undo', 'u1');
  expect(historyHoldsIds(sid, scopeId, new Set(['a']))).toBe(true);
  expect(historyHoldsIds(sid, scopeId, new Set(['other']))).toBe(false);
  db.exec(
    "CREATE TRIGGER fail_receipt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt failure'); END;",
  );
  const original = state();
  expect(() => run('undo', undo)).toThrow(/receipt failure/);
  expect(parent()).toBeNull();
  expect(state()).toEqual(original);
  db.exec('DROP TRIGGER fail_receipt');
  run('undo', undo);
  expect(parent()).toBe('a');
  const after = state();
  run('undo', undo);
  expect(state()).toEqual(after);
  expect(historyHoldsIds(sid, scopeId, new Set(['a']))).toBe(true);
  run('redo', request('redo', 'r1'));
  expect(parent()).toBeNull();
  // A replay advances the node revision. Rebase only the next matching edge, not a stale writer.
  withHistoryTransaction(db, () => {
    db.exec(
      "UPDATE languages SET parent_id='other',catalog_revision=4 WHERE id='b' AND catalog_revision=3",
    );
    rememberHistoryFrame(
      sid,
      { kind: 'probeNode', undo: { id: 'b', before: null, after: 'other', revision: 4 } },
      [scopeId],
    );
  });
  const chain = (dir, id) =>
    withHistoryTransaction(db, () => {
      const frame = historyBook(sid, scopeId)[dir].at(-1);
      const prior = frame.edit.undo.revision;
      replaySessionHistory(db, sid, request(dir, id), dir);
      const next = historyBook(sid, scopeId)[dir].at(-1)?.edit.undo;
      if (
        next?.id === frame.edit.undo.id &&
        next.revision === prior - 1 &&
        (dir === 'undo' ? next.after : next.before) === parent()
      )
        next.revision = prior + 1;
    });
  chain('undo', 'undo-second');
  expect(parent()).toBeNull();
  chain('undo', 'undo-first');
  expect(parent()).toBe('a');
  chain('redo', 'redo-first');
  expect(parent()).toBeNull();
  chain('redo', 'redo-second');
  expect(parent()).toBe('other');
  chain('undo', 'return');
  db.exec("UPDATE languages SET catalog_revision=catalog_revision+1 WHERE id='b'");
  const before = state();
  expect(() => run('undo', request('undo', 'u2'))).toThrow();
  expect(state()).toEqual(before);
  expect(parent()).toBeNull();
  expect(
    db.prepare("SELECT COUNT(*) FROM edit_receipts WHERE operation_id='u2'").pluck().get(),
  ).toBe(0);
  resetHistory();
  expect(historyHoldsIds(sid, scopeId, new Set(['a']))).toBe(false);
});
