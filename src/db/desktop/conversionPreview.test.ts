import { createLayer } from './layers';
import { it, expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { conversionPlan } from './conversionPreview';
import { previewUnit } from './conversionPreviewText';
import { ruleTable } from '../../utils/orthographyTable';
import type { TextLanguageRange } from './textLanguageRanges';
import { writeTextLanguageRanges } from './textLanguageWrite';

const mappings = [
  { from: 's', to: 'S' },
  { from: 'sh', to: 'ʃ' },
  { from: 'a', to: 'b' },
  { from: 'b', to: 'c' },
  { from: 'é', to: 'E' },
  { from: 'x', to: '' },
  { from: 'y', to: '\u0301' },
];
const confirmed = (start: number, end: number, languageId = 'other'): TextLanguageRange => ({
  id: 'r',
  start,
  end,
  languageId,
  state: 'confirmed',
  reason: null,
  evidence: [],
});
function render(before: string, ranges: TextLanguageRange[] = [], form?: string) {
  return previewUnit(
    { unitId: 'u', textId: 't', draft: 0, review: 0, before },
    ranges,
    new Set(['main', 'other']),
    'main',
    new Map([['main', ruleTable({ mappings }, [], form)]]),
  );
}
it('keeps input offsets and explicit language ranges while converting whole graphemes exactly once', () => {
  expect(render('sha ʃa')).toMatchObject({
    after: 'ʃb ʃb',
    unmatched: [
      { start: 3, end: 4 },
      { start: 4, end: 5 },
    ],
  });
  expect(render('sha', [confirmed(1, 3)])).toMatchObject({
    after: 'Sha',
    matched: [{ start: 0, end: 1 }],
  });
  expect(render('e\u0301sh💡', [confirmed(4, 6)])).toMatchObject({
    after: 'Eʃ💡',
    matched: [
      { start: 0, end: 2 },
      { start: 2, end: 4 },
    ],
    ranges: [{ start: 2, end: 4, languageId: 'other' }],
  });
  expect(render('sha', [confirmed(0, 3, 'main')]).ranges).toEqual([
    { start: 0, end: 2, languageId: 'main' },
  ]);
  expect(render('o\u0308o\u0308', [confirmed(2, 4)], 'NFC').after).toBe('öo\u0308');
  expect(render('o\u0308').after).toBe('o\u0308');
});
it('blocks an empty conversion, split grapheme, or newly joined output boundary', () => {
  expect(render('xz', [confirmed(1, 2)]).blocked).toBe('empty');
  expect(render('e\u0301', [confirmed(1, 2)]).blocked).toBe('pending');
  expect(render('oy', [confirmed(0, 1)]).blocked).toBe('pending');
});
function setup() {
  const f = fixture(),
    { db, a } = f;
  const languageId = 'synthetic-fixture-language';
  const scheme = (name: string) =>
    f.call<{ id: string }>('orthographies.create', {
      languageId,
      name: { und: name },
      scriptTag: 'Latn',
      sourceType: 'user-custom',
    }).id;
  const sourceId = scheme('source'),
    targetId = scheme('target');
  f.call('bridges.create', {
    sourceOrthographyId: sourceId,
    targetOrthographyId: targetId,
    sourceRevision: 0,
    targetRevision: 0,
    status: 'active',
    engine: 'table-map',
    rules: { mappings },
  });
  const inputLayerId = a.unit.layerId;
  db.prepare('UPDATE layer_languages SET orthography_id=? WHERE layer_id=?').run(
    sourceId,
    inputLayerId,
  );
  const { manuscript_id: manuscriptId } = db
    .prepare('SELECT manuscript_id FROM layers WHERE id=?')

    .get(inputLayerId) as { manuscript_id: string };
  const input = {
    manuscriptId,
    inputLayerId,
    name: 'C',
    fieldValues: {},
    targets: [{ languageId, targetId }],
  };
  const text = (s: string) =>
    db.prepare('UPDATE unit_texts SET body=? WHERE unit_id=?').run(s, a.unit.id);
  return { f, db, input, text, read: () => conversionPlan(db, input) };
}
it('selects only one active direction per bound language; checks normalization even with zero matches', () => {
  const { db, input, read, text } = setup();
  expect(read().blocked).toBe('noChange');
  text('');
  expect(read().blocked).toBe('empty');
  text('Ａ');
  db.prepare('UPDATE orthographies SET normalization_json=? WHERE id=?').run(
    '{"form":"NFKC"}',
    input.targets[0]!.targetId,
  );
  expect(read()).toMatchObject({
    blocked: null,
    hits: 0,
    compatibility: true,
    rows: [{ after: 'A' }],
  });
  input.targets.push(input.targets[0]!);
  expect(read().blocked).toBe('direction');
  input.targets.pop();
  db.prepare('UPDATE layer_languages SET orthography_id=NULL WHERE layer_id=?').run(
    input.inputLayerId,
  );
  expect(read().blocked).toBe('direction');
  db.prepare(
    'UPDATE layer_languages SET orthography_id=(SELECT source_orthography_id FROM orthography_bridges) WHERE layer_id=?',
  ).run(input.inputLayerId);
  expect(read().blocked).toBeNull();
  db.prepare("UPDATE orthography_bridges SET status='draft'").run();
  expect(read().blocked).toBe('direction');
});
it('covers every unit, including a pending second unit or unsaved time, with a stable read-only basis', () => {
  const { f, db, input, text, read } = setup();
  text('sha');
  const { id } = f.call<{ id: string }>('units.create', {
    layerId: input.inputLayerId,
    startMs: 1100,
    endMs: 1800,
    text: 'sa',
  });
  const plan = read();
  text('');
  expect(read()).toMatchObject({ blocked: null, rows: [{ after: '' }, { after: 'Sb' }] });
  text('sha');
  expect(plan.rows.map((r) => r.after)).toEqual(['ʃb', 'Sb']);
  expect(read().rows).toEqual(plan.rows);
  db.prepare(
    "INSERT INTO unit_time_drafts(unit_id,edge,raw_input,base_ms,updated_at) VALUES(?,'start','?',1100,CURRENT_TIMESTAMP)",
  ).run(id);
  expect(read().blocked).toBe('source');
  db.prepare('DELETE FROM unit_time_drafts WHERE unit_id=?').run(id);
  const { id: textId } = db.prepare('SELECT id FROM unit_texts WHERE unit_id=?').get(id) as {
    id: string;
  };
  writeTextLanguageRanges(db, textId, input.inputLayerId, [
    {
      ...confirmed(0, 1),
      languageId: null,
      state: 'pending',
      reason: 'boundary',
      evidence: [
        {
          id: 'e',
          languageId: input.targets[0]!.languageId,
          sourceRangeId: null,
          wasExplicit: false,
          sourceBody: 's',
          sourceStartUtf16: 0,
          sourceEndUtf16: 1,
        },
      ],
    },
  ]);
  expect(read()).toMatchObject({
    blocked: 'pending',
    rows: [{ after: 'ʃb' }, { blocked: 'pending' }],
  });
  expect(read().sourceDigest).not.toBe(plan.sourceDigest);
});
it('reads shared writing B rather than host A, keeps nonselected bindings, and rejects broken hosts', () => {
  const { db, input, f, read } = setup();
  const hostLayerId = input.inputLayerId;
  const { languageId, targetId } = input.targets[0]!;
  const { orthography_id: orthographyId } = db
    .prepare('SELECT orthography_id FROM layer_languages WHERE layer_id=?')

    .get(hostLayerId) as { orthography_id: string };
  db.exec(
    `INSERT INTO languages(id,name_json,source_type,created_at,updated_at) VALUES('other','{}','user-custom','now','now')`,
  );
  for (const role of ['object', 'working'] as const)
    db.prepare(
      'INSERT OR IGNORE INTO project_languages(project_id,language_id,role,sort_order) SELECT id,?,?,1 FROM project',
    ).run('other', role);
  const other = f.call<{ id: string }>('orthographies.create', {
    languageId: 'other',
    name: { und: 'other' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  }).id;
  const layer = {
    manuscriptId: input.manuscriptId,
    name: { und: 'B' },
    contentType: 'transcription',
    languageId,
  };
  input.inputLayerId = createLayer(db, {
    ...layer,
    key: 'B',
    tierType: 'symbolic-association',
    languages: [
      { languageId, orthographyId },
      { languageId: 'other', orthographyId: other },
    ],
    hosts: [{ hostLayerId }],
  }).id;
  db.prepare(
    "INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES('shared',?,?,'transcription','shasha','now')",
  ).run(f.a.unit.id, input.inputLayerId);
  writeTextLanguageRanges(db, 'shared', input.inputLayerId, [confirmed(3, 6)]);
  expect(read()).toMatchObject({
    blocked: null,
    hostLayerId,
    bindings: [
      { languageId, orthographyId: targetId },
      { languageId: 'other', orthographyId: other },
    ],
    rows: [
      {
        unitId: f.a.unit.id,
        before: 'shasha',
        after: 'ʃbsha',
        ranges: [{ start: 2, end: 5, languageId: 'other' }],
      },
    ],
  });
  const second = createLayer(db, { ...layer, key: 'D', tierType: 'time-aligned' }).id;
  db.prepare("INSERT INTO layer_links VALUES('extra',?,?,?,'free',0,1,'now')").run(
    input.manuscriptId,
    input.inputLayerId,
    second,
  );
  expect(read().blocked).toBe('source');
  db.prepare('DELETE FROM layer_links WHERE layer_id=? AND host_layer_id=?').run(
    input.inputLayerId,
    hostLayerId,
  );
  expect(read().blocked).toBe('source');
  db.prepare("DELETE FROM layer_links WHERE id='extra'").run();
  expect(read().blocked).toBe('source');
});

it('reads the four panel examples identically after generation, redo and project reopen', () => {
  const { f, db, input, text } = setup();
  db.exec(
    "INSERT INTO languages(id,name_json,source_type,created_at,updated_at) VALUES('other','{}','user-custom','now','now')",
  );
  for (const role of ['object', 'working'] as const)
    db.prepare(
      'INSERT OR IGNORE INTO project_languages(project_id,language_id,role,sort_order) SELECT id,?,?,1 FROM project',
    ).run('other', role);
  const other = f.call<{ id: string }>('orthographies.create', {
    languageId: 'other',
    name: { und: 'Retained' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  }).id;
  db.prepare(
    "INSERT INTO layer_languages(layer_id,language_id,orthography_id,sort_order) VALUES(?,'other',?,1)",
  ).run(input.inputLayerId, other);
  text('sha');
  for (const [index, value] of ['sha', 'sha ʃa', 'e\u0301'].entries()) {
    const { id } = f.call<{ id: string }>('units.create', {
      layerId: input.inputLayerId,
      text: value,
      startMs: 1000 + 200 * index,
      endMs: 1200 + 200 * index,
    });
    if (index === 0)
      db.prepare(
        "INSERT INTO unit_text_language_ranges(id,text_id,layer_id,start_utf16,end_utf16,state,language_id) SELECT 'other-range',id,layer_id,1,3,'confirmed','other' FROM unit_texts WHERE unit_id=?",
      ).run(id);
  }
  const expected = ['ʃb', 'Sha', 'ʃb ʃb', 'E'];
  const preview = f.call<{ baseline: string; rows: { after: string }[] }>(
    'layers.previewConversion',
    { ...input, page: 0 },
  );
  expect(preview.rows.map((r) => r.after)).toEqual(expected);
  const { layerId } = f.call<{ layerId: string }>('layers.convert', {
    ...input,
    operationId: 'examples',
    baseline: preview.baseline,
  });
  const read = () => f.call<{ text: string }[]>('units.list', { layerId }).map((r) => r.text);
  expect(read()).toEqual(expected);
  for (const dir of ['undo', 'redo'] as const)
    f.call('history.' + dir, f.request(f.a.scope, dir, dir));
  expect(read()).toEqual(expected);
  f.reopen();
  expect(read()).toEqual(expected);
  expect(f.call('layers.listLanguageMembers', { id: layerId })).toMatchObject([
    { orthographyId: input.targets[0]!.targetId },
    { languageId: 'other', orthographyId: other },
  ]);
});
