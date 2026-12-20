import { it, expect, beforeEach, afterEach } from 'vitest';
import { createDefinition } from '../src/db/desktop/customFields';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { openProject } from '../src/db/desktop/openProject';
import {
  historyState,
  resetHistory,
  withHistoryTransaction,
} from '../src/db/desktop/sessionHistory';
import { replaySessionHistory } from '../src/db/desktop/historyCommands';
import { previewOrthographyBridge } from '../src/utils/orthographyBridges';
import {
  exportDesktopJym,
  exportDesktopManuscriptJyt,
  importDesktopJym,
  importDesktopJyt,
} from '../src/db/desktop/projectExchange';
import { compile, convert, preview, commit } from './probe-1d6a2c-conversion.mjs';
const map = (...pairs) => pairs.map(([from, to]) => ({ from, to }));
const mappings = map(['s', 'S'], ['sh', 'ʃ'], ['a', 'b'], ['b', 'c'], ['é', 'E']);
const request = { source: 'l', choices: [['a', 'br']], key: 'result' };
let root, dir, db, project;
const read = (sql, d = db) => d.prepare(sql).pluck().get();
const state = () => historyState('session', 'manuscript/doc');
const run = (p = preview(db, request), op = 'generate') => commit(db, request, p.ticket, op);
const output = (d = db) =>
  d
    .prepare(
      "SELECT t.body FROM unit_texts t JOIN layers l ON l.id=t.layer_id JOIN units u ON u.id=t.unit_id WHERE l.key='result' ORDER BY u.sort_order",
    )
    .pluck()
    .all();
function replay(direction, operationId) {
  const s = state();
  return withHistoryTransaction(db, () =>
    replaySessionHistory(
      db,
      'session',
      {
        scopeId: s.scopeId,
        revisions: { [s.scopeId]: s.revision },
        frameId: s[direction].at(-1).frameId,
        operationId,
      },
      direction,
    ),
  );
}
beforeEach(() => {
  resetHistory();
  root = mkdtempSync(join(tmpdir(), 'jieyu-a2c-'));
  dir = join(root, 'project');
  project = openProject(dir);
  db = project.db;
  db.exec(`BEGIN;
 INSERT INTO project(id,title_json,created_at,updated_at) VALUES('p','{"und":"project"}','t','t');
 INSERT INTO languages(id,name_json,source_type,created_at,updated_at) VALUES('a','{"und":"a"}','user-custom','t','t'),('b','{"und":"b"}','user-custom','t','t');
 INSERT INTO project_languages VALUES('p','object','a',NULL,0),('p','working','b',NULL,0);
 INSERT INTO manuscripts(id,title_json,created_at,updated_at) VALUES('doc','{"und":"doc"}','t','t');
 INSERT INTO manuscript_languages VALUES('doc','object','a',NULL,0),('doc','working','b',NULL,0);
 INSERT INTO orthographies(id,language_id,name_json,created_at,updated_at) VALUES('old','a','{"und":"old"}','t','t'),('new','a','{"und":"new"}','t','t'),('foreign','b','{"und":"foreign"}','t','t');
 INSERT INTO orthography_bridges(id,source_orthography_id,target_orthography_id,engine,status,rules_json,sample_cases_json,created_at,updated_at) VALUES('br','old','new','table-map','active','${JSON.stringify({ mappings })}','[{"input":"sha","expectedOutput":"ʃb"}]','t','t');
 INSERT INTO speakers(id,name,anonymous_code,created_at,updated_at) VALUES('s','speaker','P1','t','t');
 INSERT INTO layers(id,manuscript_id,key,name_json,tier_type,content_type,language_id,bridge_id,is_default,access_rights,sort_order,created_at,updated_at) VALUES('l','doc','src','{"und":"Source"}','time-aligned','transcription','a','br',1,'restricted',0,'t','t');
 INSERT INTO layer_languages VALUES('l','a','old',0),('l','b','foreign',1);
 INSERT INTO units(id,layer_id,speaker_id,start_ms,end_ms,sort_order,created_at,updated_at) VALUES('u','l','s',0,400,0,'t','t'),('v','l','s',400,800,1,'t','t');
 INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES('t','u','l','transcription','sha𐐀é','t'),('v','v','l','transcription','sh','t');
 INSERT INTO unit_text_language_ranges VALUES('r','t','l',3,5,'confirmed','b',NULL),('q','v','l',1,2,'confirmed','b',NULL);
 COMMIT;`);
});
afterEach(() => {
  project?.close();
  resetHistory();
  rmSync(root, { recursive: true, force: true });
});
it('contrasts legacy array ordering with longest one-pass matching', () => {
  expect(previewOrthographyBridge({ engine: 'table-map', rules: { mappings }, text: 'sha' })).toBe(
    'Shb',
  );
  expect(compile(mappings)('sha').body).toBe('ʃb');
});
it('keeps unmatched decomposed graphemes, refuses conflicting NFC keys and never splits emoji', () => {
  const run = compile([...mappings, ...map(['e\u0301', 'E'], ['👩', 'X'])]);
  expect(run('e\u0301o\u0301👩‍💻')).toEqual({
    body: 'Eo\u0301👩‍💻',
    unmatched: [
      [2, 4],
      [4, 9],
    ],
  });
  expect(() => compile([...mappings, ...map(['e\u0301', 'Z'])])).toThrow('ambiguous');
  expect(() => compile(map(['', 'x']))).toThrow();
  expect(compile(mappings, 'NFC')('o\u0301').body).toBe('ó');
});
it('blocks split input clusters, newly joined output clusters and empty ranges', () => {
  const one = (text, from, to) =>
    convert(
      text,
      [
        {
          id: 'r',
          start: 1,
          end: text.length,
          state: 'confirmed',
          languageId: 'a',
          reason: null,
          evidence: [],
        },
      ],
      'b',
      new Set(['a', 'b']),
      new Map([['a', compile(map([from, to]))]]),
    );
  expect(() => one('e\u0301', 'a', 'x')).toThrow('input boundary');
  expect(() => one('ba', 'a', '\u0301')).toThrow('output boundary');
  expect(() => one('ba', 'a', '')).toThrow('empty range');
});
it('previews without writes, then saves ranges, times, identity and independent bindings', () => {
  const n = read('SELECT total_changes()');
  const p = preview(db, request);
  expect(read('SELECT total_changes()')).toBe(n);
  const result = run(p);
  expect(output()).toEqual(['ʃb𐐀E', 'Sh']);
  expect(
    db
      .prepare('SELECT bridge_id,parent_id,is_default,access_rights FROM layers WHERE id=?')
      .get(result.id),
  ).toEqual({ bridge_id: null, parent_id: null, is_default: 0, access_rights: 'restricted' });
  expect(read("SELECT bridge_id FROM layers WHERE id='l'")).toBe('br');
  expect(
    db
      .prepare('SELECT orthography_id FROM layer_languages WHERE layer_id=? ORDER BY sort_order')
      .pluck()
      .all(result.id),
  ).toEqual(['new', 'foreign']);
  expect(
    db
      .prepare('SELECT start_ms,end_ms,speaker_id FROM units WHERE layer_id=? ORDER BY sort_order')
      .all(result.id),
  ).toEqual([
    { start_ms: 0, end_ms: 400, speaker_id: 's' },
    { start_ms: 400, end_ms: 800, speaker_id: 's' },
  ]);
  expect(
    db
      .prepare(
        'SELECT start_utf16,end_utf16 FROM unit_text_language_ranges WHERE layer_id=? ORDER BY start_utf16',
      )
      .all(result.id),
  ).toEqual([
    { start_utf16: 1, end_utf16: 2 },
    { start_utf16: 2, end_utf16: 4 },
  ]);
  expect(state().undo).toHaveLength(1);
});
function clean() {
  expect(read('SELECT count(*) FROM layers')).toBe(1);
  expect(read('SELECT count(*) FROM units')).toBe(2);
  expect(read('SELECT count(*) FROM edit_receipts')).toBe(0);
  expect(state().undo).toHaveLength(0);
}
it('reports pending evidence and a second invalid segment without leaving a partial layer', () => {
  db.exec(`UPDATE unit_text_language_ranges SET state='pending',language_id=NULL,reason='boundary' WHERE id='r';
 INSERT INTO unit_text_language_evidence(id,range_id,layer_id,language_id,source_range_id,was_explicit,source_body,source_start_utf16,source_end_utf16) VALUES('e','r','l','b','old',1,'xx',0,2);
 UPDATE units SET source_range_review_required=1 WHERE id='v'`);
  const p = preview(db, request);
  expect(p.blocked).toEqual([
    { id: 'u', reason: 'pending' },
    { id: 'v', reason: 'unresolved source' },
  ]);
  expect(() => run(p)).toThrow('blocked');
  clean();
});
it.each([
  ["UPDATE unit_texts SET body='x' WHERE id='v'", 'range'],
  ["UPDATE units SET end_ms=790 WHERE id='v'", 'timing'],
  ['UPDATE orthography_bridges SET revision=1', 'bridge'],
  ['UPDATE orthographies SET normalization_json=\'{"form":"NFD"}\' WHERE id=\'new\'', 'config'],
  ["UPDATE layer_languages SET orthography_id=NULL WHERE language_id='b'", 'binding'],
  ["UPDATE unit_text_language_ranges SET language_id='a' WHERE id='q'", 'language'],
  ["UPDATE units SET speaker_id=NULL WHERE id='v'", 'speaker'],
])('detects preview changes %s (%s)', (sql) => {
  const p = preview(db, request);
  db.exec(sql);
  expect(() => run(p)).toThrow('stale');
  clean();
});
it.each([
  "status='draft'",
  'status=NULL',
  "engine='manual'",
  "engine='icu-rule'",
  "target_orthography_id='foreign'",
  "target_orthography_id='old'",
  "rules_json='{}'",
  'sample_cases_json=\'[{"input":"a","expectedOutput":"bad"}]\'',
])('rejects unfit bridge %s', (patch) => {
  db.exec('UPDATE orthography_bridges SET ' + patch);
  expect(() => run()).toThrow();
  clean();
});
it.each(["units WHEN NEW.layer_id!='l' AND NEW.start_ms=400", 'edit_receipts'])(
  'rolls back after injected failure on %s',
  (where) => {
    db.exec(
      'CREATE TRIGGER fault BEFORE INSERT ON ' + where + " BEGIN SELECT RAISE(ABORT,'fault'); END",
    );
    expect(() => run()).toThrow('fault');
    clean();
  },
);
it('retries a committed request after source changes and redoes the same snapshot without a live bridge', () => {
  const p = preview(db, request);
  const result = run(p);
  const original = db
    .prepare('SELECT * FROM units WHERE layer_id=? ORDER BY sort_order')
    .all(result.id);
  db.exec(
    "UPDATE layers SET bridge_id=NULL WHERE id='l'; DELETE FROM orthography_bridges;UPDATE unit_texts SET body='zz' WHERE id='v'",
  );
  expect(run(p)).toEqual(result);
  expect(() => commit(db, { ...request, key: 'other' }, p.ticket, 'generate')).toThrow(
    'operation id conflict',
  );
  replay('undo', 'undo1');
  expect(output()).toEqual([]);
  expect(state().redo).toHaveLength(1);
  replay('redo', 'redo1');
  expect(output()).toEqual(['ʃb𐐀E', 'Sh']);
  expect(
    db.prepare('SELECT * FROM units WHERE layer_id=? ORDER BY sort_order').all(result.id),
  ).toEqual(original);
  expect(read("SELECT body FROM unit_texts WHERE id='v'")).toBe('zz');
});
it('does not erase later edits or move history when undo is stale', () => {
  const { id } = run();
  db.prepare("UPDATE unit_texts SET body='changed' WHERE layer_id=?").run(id);
  expect(() => replay('undo', 'undo')).toThrow('stale');
  expect(state().undo).toHaveLength(1);
  expect(read('SELECT count(*) FROM edit_receipts')).toBe(1);
  expect(output()).toEqual(['changed', 'changed']);
});
it('restores the original provenance without resurrecting a deleted bridge from single JYT and full JYM', () => {
  const { id } = run();
  db.exec('UPDATE layers SET bridge_id=NULL;DELETE FROM orthography_bridges');
  const before = db.prepare('SELECT conversion_source_json FROM layers WHERE id=?').pluck().get(id);
  for (const mode of ['backup', 'single']) {
    const bytes =
      mode === 'backup'
        ? exportDesktopJym(db, dir, 'backup')
        : exportDesktopManuscriptJyt(db, ['doc']);
    const install = mode === 'backup' ? importDesktopJym : importDesktopJyt;
    const dest = join(root, mode);
    install(dest, bytes);
    const copy = openProject(dest);
    try {
      expect(output(copy.db)).toEqual(['ʃb𐐀E', 'Sh']);
      expect(read('SELECT count(*) FROM orthography_bridges', copy.db)).toBe(0);
      expect(
        copy.db.prepare('SELECT conversion_source_json FROM layers WHERE id=?').pluck().get(id),
      ).toBe(before);
      expect(copy.db.pragma('foreign_key_check')).toEqual([]);
    } finally {
      copy.close();
    }
    const files = unzipSync(bytes),
      data = JSON.parse(strFromU8(files['data/project.json']));
    data.tables.layers.find((l) => l.id === id).conversion_source_json = '{}';
    expect(() =>
      install(
        join(root, mode + '-bad'),
        zipSync({ ...files, 'data/project.json': strToU8(JSON.stringify(data)) }),
      ),
    ).toThrow('invalid source');
  }
});
it('rejects draft input, extra renderer output, a colliding key and empty source', () => {
  expect(() => preview(db, { ...request, body: 'forged' })).toThrow('request');
  expect(() => preview(db, { ...request, key: 'src' })).toThrow('layer key');
  db.exec(
    "INSERT INTO unit_text_drafts(base_text_id,base_form_revision,base_layer_language_basis,base_role,unit_id,layer_id,raw_input,base_body,updated_at) VALUES('v',0,hex(zeroblob(32)),'transcription','v','l','unsaved','sh','t')",
  );
  expect(() => preview(db, request)).toThrow('draft');
  db.exec(
    'DELETE FROM unit_text_drafts; DELETE FROM unit_text_language_ranges;DELETE FROM unit_texts',
  );
  expect(() => run()).toThrow('no selected text');
  clean();
});
it('applies two explicit directions and does not merge neighboring language spans', () => {
  db.exec(`INSERT INTO orthographies(id,language_id,name_json,created_at,updated_at) VALUES('second','b','{"und":"second"}','t','t');
 INSERT INTO orthography_bridges(id,source_orthography_id,target_orthography_id,engine,status,rules_json,created_at,updated_at) VALUES('br2','foreign','second','table-map','active','{"mappings":[{"from":"h","to":"H"},{"from":"𐐀","to":"BBB"}]}','t','t')`);
  const both = { ...request, choices: [...request.choices, ['b', 'br2']] };
  const p = preview(db, both);
  const { id } = commit(db, both, p.ticket, 'both');
  expect(output()).toEqual(['ʃbBBBE', 'SH']);
  expect(
    db
      .prepare(
        'SELECT end_utf16 FROM unit_text_language_ranges WHERE layer_id=? ORDER BY end_utf16',
      )
      .pluck()
      .all(id),
  ).toEqual([2, 5]);
});
it('demonstrates why the ordinary layer change cannot undo generated content', async () => {
  const { captureLayerChange, replayLayerChange } = await import('../src/db/desktop/layerHistory');
  const captured = withHistoryTransaction(db, () => captureLayerChange(db, 'doc', () => run()));
  expect(captured.undo.changes.some((c) => c.table === 'units')).toBe(false);
  expect(() => replayLayerChange(db, captured.undo, false)).toThrow();
  expect(output()).toEqual(['ʃb𐐀E', 'Sh']);
});
it('survives close and reopen with committed receipt, fresh session, and no new generation on retry', () => {
  const p = preview(db, request);
  const result = run(p);
  project.close();
  resetHistory();
  project = openProject(dir);
  db = project.db;
  expect(run(p)).toEqual(result);
  expect(state().undo).toHaveLength(0);
  expect(output()).toEqual(['ʃb𐐀E', 'Sh']);
  expect(read('SELECT count(*) FROM layers')).toBe(2);
});
it('rejects a new dependent layer at undo and preserves the frame and receipt', () => {
  const result = run();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO layers(id,manuscript_id,key,name_json,tier_type,content_type,language_id,parent_id,sort_order,created_at,updated_at)
 VALUES('later','doc','later','{"und":"later"}','symbolic-association','translation','a',?,3,'t','t')`,
    ).run(result.id);
    db.exec("INSERT INTO layer_languages VALUES('later','a',NULL,0)");
  })();
  expect(() => replay('undo', 'stale')).toThrow();
  expect(read('SELECT count(*) FROM edit_receipts')).toBe(1);
  expect(output()).toEqual(['ʃb𐐀E', 'Sh']);
  expect(state().undo).toHaveLength(1);
});

it('refuses a later note that has no physical foreign key', () => {
  const { id } = run();
  db.prepare(
    "INSERT INTO notes(id,anchor_kind,manuscript_id,layer_id,content_json,created_at,updated_at) VALUES('n','layer','doc',?,'{}','t','t')",
  ).run(id);
  expect(() => replay('undo', 'undo-note')).toThrow('stale');
  expect(read('SELECT layer_id FROM notes')).toBe(id);
  expect(state().undo).toHaveLength(1);
});
it('rejects an ambiguous active bridge in an otherwise valid archive', () => {
  const files = unzipSync(exportDesktopJym(db, dir, 'backup'));
  const data = JSON.parse(strFromU8(files['data/project.json']));
  data.tables.orthography_bridges[0].rules_json = JSON.stringify({
    mappings: map(['é', '1'], ['e\u0301', '2']),
  });
  expect(() =>
    importDesktopJym(
      join(root, 'invalid'),
      zipSync({ ...files, 'data/project.json': strToU8(JSON.stringify(data)) }),
    ),
  ).toThrow('ambiguous');
});

it('guards selected status, revisions, no-ops and activation across a backup', async () => {
  const { saveBridge } = await import('./probe-1d6a2c-conversion.mjs');
  const save = (rev, patch) => saveBridge(db, 'br', rev, patch);
  expect(() => save(0, { status: 'draft' })).toThrow('preselected');
  db.exec('UPDATE layers SET bridge_id=NULL');
  expect(save(0, { status: 'draft', rules_json: '{"mappings":[]}' })).toBe(1);
  expect(() => save(0, { status: 'active' })).toThrow('stale');
  expect(() => save(1, { status: 'active' })).toThrow('rules');
  expect(save(1, { status: 'draft' })).toBe(1);
  expect(save(1, { rules_json: '{ "mappings" : [ ] }' })).toBe(1);
  expect(() =>
    save(1, { status: 'active', rules_json: JSON.stringify({ mappings: map(['a', 'A']) }) }),
  ).toThrow('sample');
  expect(save(1, { status: 'active', rules_json: JSON.stringify({ mappings }) })).toBe(2);
  const dest = join(root, 'bridge');
  importDesktopJym(dest, exportDesktopJym(db, dir, 'backup'));
  const copy = openProject(dest);
  try {
    expect(read('SELECT revision FROM orthography_bridges', copy.db)).toBe(2);
    expect(preview(copy.db, request).rows[0].body).toBe('ʃb𐐀E');
  } finally {
    copy.close();
  }
  db.exec('UPDATE orthography_bridges SET revision=9007199254740991');
  expect(() => save(Number.MAX_SAFE_INTEGER, { status: 'deprecated' })).toThrow();
  expect(read('SELECT status FROM orthography_bridges')).toBe('active');
});
it('re-evaluates samples when the target normalization changes', async () => {
  const { checkBridges } = await import('./probe-1d6a2c-conversion.mjs');
  db.prepare('UPDATE orthography_bridges SET sample_cases_json=?').run(
    JSON.stringify([{ input: 'o\u0301', expectedOutput: 'o\u0301' }]),
  );
  const p = preview(db, request);
  expect(() =>
    db.transaction(() => {
      db.exec(
        `UPDATE orthographies SET normalization_json='{"form":"NFC"}', revision=revision+1 WHERE id='new'`,
      );
      checkBridges(db);
    })(),
  ).toThrow('sample');
  expect(preview(db, request).ticket).toBe(p.ticket);
});
it.each([
  ['raw revision', (b) => (b.revision = '1')],
  ['legacy text', (b) => (b.rules_json = JSON.stringify({ mappings, ruleText: 'sh=>bad' }))],
  ['second sample', (b) => (b.sample_input = 'sh')],
  ['hidden reversal', (b) => (b.is_reversible = 1)],
  ['wrong endpoint', (b) => (b.target_orthography_id = 'foreign')],
  ['unknown key', (b) => (b.sample_cases_json = '[{"input":"a","expectedOutput":"b","x":1}]')],
])('rejects a malformed bridge on restore: %s', (name, alter) => {
  const zip = unzipSync(exportDesktopJym(db, dir, 'backup'));
  const payload = JSON.parse(strFromU8(zip['data/project.json']));
  alter(payload.tables.orthography_bridges[0]);
  const dest = join(root, 'bad');
  expect(() =>
    importDesktopJym(
      dest,
      zipSync({ ...zip, 'data/project.json': strToU8(JSON.stringify(payload)) }),
    ),
  ).toThrow();
  expect(existsSync(join(dest, 'project.sqlite'))).toBe(false);
});
it.each(['unit', 'layer'])('rejects missing required %s values before writing', (targetType) => {
  createDefinition(db, {
    targetType,
    name: { und: 'mandatory' },
    fieldType: 'text',
    required: true,
  });
  expect(() => run()).toThrow('required field');
  clean();
});
it.each(['unit', 'layer'])('protects %s custom data added after generation', (targetType) => {
  const { id } = run();
  const field = createDefinition(db, { targetType, name: { und: 'later' }, fieldType: 'text' });
  const target =
    targetType === 'layer'
      ? id
      : db.prepare('SELECT id FROM units WHERE layer_id=?').pluck().get(id);
  db.prepare("INSERT INTO custom_field_values VALUES(?,?,?,?,'t')").run(
    field.id,
    targetType,
    target,
    JSON.stringify('later'),
  );
  expect(() => replay('undo', 'deny')).toThrow('stale');
  expect(read('SELECT COUNT(*) FROM custom_field_values')).toBe(1);
  expect(output()).toHaveLength(2);
});
it.each(['key', 'scheme'])(
  'rejects redo after a conflicting %s without partial creation',
  (what) => {
    run();
    replay('undo', 'undo');
    if (what === 'key') db.exec("UPDATE layers SET key='result' WHERE id='l'");
    else
      db.exec(
        "UPDATE layers SET bridge_id=NULL;DELETE FROM orthography_bridges;DELETE FROM orthographies WHERE id='new'",
      );
    const before = state();
    expect(() => replay('redo', 'redo')).toThrow('stale');
    expect(state()).toEqual(before);
    expect(read('SELECT COUNT(*) FROM layers')).toBe(1);
    expect(read('SELECT COUNT(*) FROM edit_receipts')).toBe(2);
  },
);
it('retains an empty segment, an untimed whitespace segment and overlapping speakers', () => {
  db.exec(`INSERT INTO speakers(id,name,anonymous_code,created_at,updated_at) VALUES('two','second','P2','t','t');
 UPDATE units SET speaker_id='two',start_ms=150 WHERE id='v';
 INSERT INTO units(id,layer_id,start_ms,end_ms,sort_order,created_at,updated_at) VALUES('empty','l',900,1000,2,'t','t'),('blank','l',NULL,NULL,3,'t','t');
 INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES('blank','blank','l','transcription','   ','t')`);
  const { id } = run();
  const rows = db
    .prepare(
      'SELECT u.speaker_id,u.start_ms,u.end_ms,t.body FROM units u LEFT JOIN unit_texts t ON u.id=t.unit_id WHERE u.layer_id=? ORDER BY u.sort_order',
    )
    .raw()
    .all(id);
  expect(rows).toEqual([
    ['s', 0, 400, 'ʃb𐐀E'],
    ['two', 150, 800, 'Sh'],
    [null, 900, 1000, null],
    [null, null, null, '   '],
  ]);
});
function twice() {
  const first = run();
  const second = { ...request, key: 'another' };
  commit(db, second, preview(db, second).ticket, 'second');
  return first.id;
}
it('does not cross a later manual edit when undoing consecutive generations', () => {
  const id = twice();
  db.prepare("UPDATE unit_texts SET body='manual' WHERE layer_id=?").run(id);
  replay('undo', 'undo-new');
  expect(() => replay('undo', 'undo-old')).toThrow('stale');
  expect(output()).toEqual(['manual', 'manual']);
  replay('redo', 'redo-new');
  expect(read('SELECT COUNT(*) FROM layers')).toBe(3);
});
if (process.env.JIEYU_A2B_JUMP) {
  const { jumpHistory, HistoryBlockedError } = await import('../src/db/desktop/historyCommands');
  it('reverts the entire 1d-5 jump when the second layer is held, then jumps both ways', () => {
    const id = twice();
    const before = state();
    const jump = (operationId, target = { kind: 'initial' }) =>
      withHistoryTransaction(db, () =>
        jumpHistory(db, 'session', 1, {
          operationId,
          target,
          scopeId: before.scopeId,
          epoch: 1,
          revisions: { [before.scopeId]: state().revision },
        }),
      );
    db.prepare(
      "INSERT INTO notes(id,anchor_kind,manuscript_id,layer_id,content_json,created_at,updated_at) VALUES('later','layer','doc',?,'{}','t','t')",
    ).run(id);
    try {
      jump('blocked');
      throw Error('missing block');
    } catch (e) {
      expect(e).toBeInstanceOf(HistoryBlockedError);
      expect(e.result).toMatchObject({ reason: 'stale', safeSteps: 1 });
    }
    expect(state()).toEqual(before);
    expect(read('SELECT count(*) FROM layers')).toBe(3);
    expect(read('SELECT count(*) FROM edit_receipts')).toBe(2);
    db.exec("DELETE FROM notes WHERE id='later'");
    expect(jump('back').moved).toBe(2);
    expect(read('SELECT count(*) FROM layers')).toBe(1);
    expect(jump('forward', { kind: 'after', frameId: before.undo.at(-1).frameId }).moved).toBe(2);
    expect(read('SELECT count(*) FROM layers')).toBe(3);
    expect(read("SELECT count(*) FROM edit_receipts WHERE kind='historyJump'")).toBe(2);
  });
}
it('measures preview at 1000 and 5000 segments without writing', () => {
  const insert = db.prepare(
    "INSERT INTO units(id,layer_id,start_ms,end_ms,sort_order,created_at,updated_at) VALUES(?,'l',?,?,?,'t','t')",
  );
  const text = db.prepare(
    "INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES(?,?,'l','transcription',?,'t')",
  );
  let i = 2;
  for (const n of [1000, 5000]) {
    db.transaction(() => {
      for (; i < n; i++) {
        const id = 'bulk' + i;
        insert.run(id, i * 500, i * 500 + 400, i);
        text.run(id, id, 'sha é 𐐀 '.repeat(4));
      }
    })();
    const prior = read('SELECT total_changes()');
    const start = performance.now();
    const p = preview(db, request);
    const ms = Math.round(performance.now() - start);
    expect(p.rows).toHaveLength(n);
    expect(p.rows.at(-1).body).toBe('ʃb E 𐐀 '.repeat(4));
    expect(read('SELECT total_changes()')).toBe(prior);
    console.log('preview', n, ms, 'ms', Buffer.byteLength(JSON.stringify(p)), 'bytes');
  }
}, 60000);
it.each(['one', 'many'])(
  'checks incoming %s references in fields owned by other records',
  (cardinality) => {
    const { id } = run();
    const { id: definition } = createDefinition(db, {
      targetType: 'manuscript',
      name: { und: 'Reference' },
      targetTypes: ['layer'],
      fieldType: 'ref',
      cardinality,
    });
    const ref = { targetType: 'layer', targetId: id };
    db.prepare("INSERT INTO custom_field_values VALUES(?,'manuscript','doc',?,'t')").run(
      definition,
      JSON.stringify(cardinality === 'one' ? ref : [ref]),
    );
    expect(() => replay('undo', 'incoming')).toThrow('stale');
    expect(state().undo).toHaveLength(1);
    expect(output()).toHaveLength(2);
  },
);
it.each(['draft', 'recycled'])('keeps later %s state intact', (kind) => {
  const { id } = run();
  if (kind === 'draft')
    db.prepare(
      "INSERT INTO unit_time_drafts SELECT id,'start','x',start_ms,'invalid','t' FROM units WHERE layer_id=? LIMIT 1",
    ).run(id);
  else
    db.prepare(
      "UPDATE layers SET deleted_at='2026-12-13T00:00:00.000Z',retain_until='2026-12-14T00:00:00.000Z' WHERE id=?",
    ).run(id);
  expect(() => replay('undo', 'held')).toThrow('stale');
  expect(state().undo).toHaveLength(1);
  expect(read('SELECT COUNT(*) FROM layers')).toBe(2);
});
it.each(['revision', 'digest', 'hidden'])('rejects malformed nested source %s', (kind) => {
  const { id } = run();
  const zip = unzipSync(exportDesktopJym(db, dir, 'backup'));
  const payload = JSON.parse(strFromU8(zip['data/project.json']));
  const layer = payload.tables.layers.find((l) => l.id === id);
  const source = JSON.parse(layer.conversion_source_json);
  const d = source.directions[0];
  if (kind === 'revision') d.targetRevision = '0';
  if (kind === 'digest') d.rules = 'bad';
  if (kind === 'hidden') d.privateText = 'secret';
  layer.conversion_source_json = JSON.stringify(source);
  expect(() =>
    importDesktopJym(
      join(root, 'bad-source'),
      zipSync({ ...zip, 'data/project.json': strToU8(JSON.stringify(payload)) }),
    ),
  ).toThrow('invalid direction');
});
it('returns the prior receipt after undo without silently regenerating the result', () => {
  const p = preview(db, request),
    created = run(p);
  replay('undo', 'undo');
  const before = state();
  expect(run(p)).toEqual(created);
  expect(state()).toEqual(before);
  expect(output()).toEqual([]);
});
