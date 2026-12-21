import { expect, it } from 'vitest';
import { conversionFixture } from './historyCoverage.conversion';
import type { Unit } from './units';
import { assertProjectBusinessIntegrity } from './projectIntegrity';

function setup() {
  const { f, input, commit } = conversionFixture();
  const a = input.inputLayerId,
    id = f.a.unit.id;
  const person = (name: string) =>
    f.call<{ id: string }>('speakers.create', { operationId: name, name }).id;
  const speakerId = person('Speaker'),
    recipientIds = [person('Recipient')];
  f.call('speakers.assign', { unitIds: [id], speakerId });
  f.call('speakers.assign', { unitIds: [id], audience: null, recipientIds });
  const stats = () =>
    f.db
      .prepare(
        'SELECT count(*) AS segments,sum(end_ms-start_ms) AS duration FROM units WHERE speaker_id=?',
      )
      .get(speakerId);
  const original = stats();
  const b = f.call<{ layerId: string }>('layers.convert', commit('generate')).layerId;
  expect(original).toEqual({ segments: 1, duration: 1000 });
  expect(stats()).toEqual(original);
  const list = (layerId: string) => f.call<Unit[]>('units.list', { layerId });
  const check = (main: string[], alternate: string[]) => {
    expect(list(a).map((u) => u.text)).toEqual(main);
    expect(list(b).map((u) => u.text)).toEqual(alternate);
    const shared = (layer: string) =>
      list(layer).map(({ id, startMs, endMs, speakerId, recipientIds }) => ({
        id,
        startMs,
        endMs,
        speakerId,
        recipientIds,
      }));
    expect(shared(b)).toEqual(shared(a));
    assertProjectBusinessIntegrity(f.db);
  };
  const write = (textLayerId: string, text: string) =>
    f.call('units.updateText', { unitId: id, textLayerId, text });
  let n = 0;
  const move = (direction: 'undo' | 'redo') =>
    f.call('history.' + direction, f.request(f.a.scope, direction, 'step-' + ++n));
  return { f, a, b, id, check, write, move, list, stats, speakerId, recipientIds };
}

it('creates shared segments from either spelling with one body and one speaker timeline', () => {
  const { f, a, b, id, check, write, list, move, speakerId, recipientIds } = setup();
  const newId = f.call<Unit>('units.create', {
    layerId: a,
    textLayerId: b,
    startMs: 1000,
    endMs: 1500,
    text: 'IPA',
  }).id;
  check(['A', ''], ['Aʃ', 'IPA']);
  move('undo');
  check(['A'], ['Aʃ']);
  move('redo');
  f.call('units.updateBoundary', { leftId: id, rightId: newId, time: 900 });
  f.call('speakers.assign', { unitIds: [newId], speakerId });
  f.call('speakers.assign', { unitIds: [newId], recipientIds, audience: null });
  expect(list(b)[1]).toMatchObject({ id: newId, startMs: 900, speakerId, recipientIds });
  f.call('units.create', { layerId: a, startMs: 1500, endMs: 1900, text: 'new' });
  write(a, 'Corrected');
  check(['Corrected', '', 'new'], ['Aʃ', 'IPA', '']);
  write(b, 'Phonetic');
  f.reopen();
  check(['Corrected', '', 'new'], ['Phonetic', 'IPA', '']);
});

it('distinguishes clearing a spelling from deleting its unit through undo, redo and reopen', () => {
  const { f, b, id, check, move } = setup();
  const target = { unitId: id, textLayerId: b };
  const { fingerprint } = f.call<{ fingerprint: string }>('units.deletePreview', target);
  f.call('units.delete', { ...target, fingerprint });
  check(['A'], ['']);
  move('undo');
  check(['A'], ['Aʃ']);
  move('redo');
  check(['A'], ['']);
  move('undo');
  f.call('units.delete', { unitId: id });
  check([], []);
  move('undo');
  check(['A'], ['Aʃ']);
  move('redo');
  f.reopen();
  check([], []);
});

it('uses independent UTF-16 cut offsets, preserves ranges, people and whitespace across split and merge', () => {
  const { f, a, b, id, check, move, write, stats, list, speakerId, recipientIds } = setup();
  write(a, 'A end');
  write(b, 'Ae\u0301 ʃ');
  f.db
    .prepare(
      "INSERT INTO unit_text_language_ranges(id,text_id,layer_id,start_utf16,end_utf16,state,language_id) SELECT 'marked',id,layer_id,1,3,'confirmed','synthetic-fixture-language' FROM unit_texts WHERE unit_id=? AND layer_id=?",
    )
    .run(id, b);
  const ranges = () =>
    f.db
      .prepare(
        'SELECT start_utf16,end_utf16,state FROM unit_text_language_ranges WHERE layer_id=? ORDER BY start_utf16',
      )
      .all(b);
  const { baseline } = f.call<{ baseline: string }>('units.splitPreview', { unitId: id });
  const params = { unitId: id, time: 500, recipientSide: 'both', baseline };
  expect(() => f.call('units.split', params)).toThrow('shared split');
  const { left, right } = f.call<{ left: Unit; right: Unit }>('units.split', {
    ...params,
    formalCuts: [
      { layerId: a, cutIndex: 1 },
      { layerId: b, cutIndex: 3 },
    ],
  });
  const halves = () => {
    check(['A', ' end'], ['Ae\u0301', ' ʃ']);
    expect(stats()).toEqual({ segments: 2, duration: 1000 });
    for (const row of list(b)) expect(row).toMatchObject({ speakerId, recipientIds });
    expect(ranges()).toEqual([{ start_utf16: 1, end_utf16: 3, state: 'confirmed' }]);
  };
  halves();
  move('undo');
  check(['A end'], ['Ae\u0301 ʃ']);
  move('redo');
  halves();
  const pair = { keepId: left.id, removeId: right.id };
  const preview = f.call<{ baseline: string }>('units.mergePreview', pair);
  f.call('units.merge', { ...pair, baseline: preview.baseline, separator: ' ' });
  check(['A  end'], ['Ae\u0301  ʃ']);
  move('undo');
  halves();
  move('redo');
  f.reopen();
  check(['A  end'], ['Ae\u0301  ʃ']);
  expect(stats()).toEqual({ segments: 1, duration: 1000 });
  expect(ranges()).toEqual([
    { start_utf16: 1, end_utf16: 3, state: 'confirmed' },
    { start_utf16: 3, end_utf16: 4, state: 'pending' },
  ]);
});

it('leaves an uncut spelling on the left and retains its draft for review across reopen', () => {
  const { f, a, b, id, check, list } = setup();
  const preview = () => f.call<{ baseline: string }>('units.splitPreview', { unitId: id }).baseline;
  const params = {
    unitId: id,
    time: 500,
    recipientSide: 'both',
    baseline: preview(),
    formalCuts: [{ layerId: a, cutIndex: 0 }],
  };
  f.call('units.putTextDraft', { unitId: id, textLayerId: b, rawInput: 'Aʃa', baseBody: 'Aʃ' });
  expect(() => f.call('units.split', params)).toThrow('base changed');
  f.call('units.split', { ...params, baseline: preview() });
  f.reopen();
  check(['', 'A'], ['Aʃ', '']);
  expect(list(b)[0]?.draftText).toBe('Aʃa');
});

it('does not redo shared deletion over a later spelling correction', () => {
  const { f, b, id, check, move } = setup();
  f.call('units.delete', { unitId: id });
  move('undo');
  f.db.prepare("UPDATE unit_texts SET body='changed' WHERE unit_id=? AND layer_id=?").run(id, b);
  const before = f.histories();
  expect(() => move('redo')).toThrow('stale');
  expect(f.histories()).toEqual(before);
  f.reopen();
  check(['A'], ['changed']);
});

function draftFixture() {
  const context = setup();
  const { f, b, id } = context;
  const target = { unitId: id, textLayerId: b };
  const put = {
    text: () => f.call('units.putTextDraft', { ...target, rawInput: 'draft', baseBody: 'Aʃ' }),
    time: () =>
      f.call('units.putTimeDraft', {
        unitId: id,
        edge: 'end',
        rawInput: '1.',
        baseMs: 1000,
        issue: null,
      }),
  };
  const read = {
    text: () =>
      expect(f.call('units.readTextDraft', target)).toMatchObject({
        rawInput: 'draft',
        baseBody: 'Aʃ',
      }),
    time: () =>
      expect(f.call('units.readTimeDraft', { unitId: id })).toMatchObject([
        { rawInput: '1.', baseMs: 1000 },
      ]),
  };
  return { ...context, put, read };
}

it.each([false, true])(
  'restores both drafts across deletion and replay (multiple=%s)',
  (multiple) => {
    const { f, a, id, put, read, move } = draftFixture();
    put.text();
    put.time();
    if (multiple) {
      const second = f.call<Unit>('units.create', {
        layerId: a,
        startMs: 1000,
        endMs: 1500,
        text: 'x',
      });
      f.call('units.deleteMany', { unitIds: [id, second.id] });
    } else f.call('units.delete', { unitId: id });
    move('undo');
    read.text();
    read.time();
    move('redo');
    move('undo');
    f.reopen();
    read.text();
    read.time();
  },
);

it.each(['text', 'time'] as const)('protects a later %s draft from deletion replay', (kind) => {
  const { f, id, put, read, move } = draftFixture();
  f.call('units.delete', { unitId: id });
  move('undo');
  put[kind]();
  const before = f.histories();
  expect(() => move('redo')).toThrow('stale');
  expect(f.histories()).toEqual(before);
  f.reopen();
  read[kind]();
});

it('keeps every spelling, draft and marked range on the left while inheriting people on both sides', () => {
  const { f, a, b, id, check, list, move, speakerId, recipientIds } = setup();
  f.db
    .prepare(
      "INSERT INTO unit_text_language_ranges(id,text_id,layer_id,start_utf16,end_utf16,state,language_id) SELECT 'kept',id,layer_id,0,2,'confirmed','synthetic-fixture-language' FROM unit_texts WHERE unit_id=? AND layer_id=?",
    )
    .run(id, b);
  const target = { unitId: id, textLayerId: b };
  f.call('units.record.update', {
    ...target,
    operationId: 'r',
    baseline: f.call('units.record.get', target),
    patch: { actualForm: 'new', ungrammatical: 'suspect', targetForm: 'target' },
  });
  f.call('units.putTextDraft', { ...target, rawInput: 'editing', baseBody: 'Aʃ' });
  const args = { unitId: id, time: 500 };
  const { baseline } = f.call<{ baseline: string }>('units.splitPreview', args);
  const { left, right } = f.call<{ left: Unit; right: Unit }>('units.split', { ...args, baseline });
  const verify = () => {
    check(['A', ''], ['Aʃ', '']);
    for (const row of list(a)) expect(row).toMatchObject({ speakerId, recipientIds });
    expect(
      f.db.prepare('SELECT unit_id,raw_input FROM unit_text_drafts WHERE layer_id=?').get(b),
    ).toEqual({ unit_id: left.id, raw_input: 'editing' });
    expect(
      f.db
        .prepare(
          "SELECT unit_id FROM unit_texts WHERE id=(SELECT text_id FROM unit_text_language_ranges WHERE id='kept')",
        )
        .get(),
    ).toEqual({ unit_id: left.id });
    const record = (unitId: string) => f.call('units.record.get', { unitId, textLayerId: b });
    expect(record(left.id)).toMatchObject({
      actualForm: 'new',
      targetForm: 'target',
      ungrammatical: 'suspect',
    });
    expect(record(right.id)).toMatchObject({
      actualForm: null,
      targetForm: null,
      ungrammatical: false,
    });
  };
  verify();
  move('undo');
  check(['A'], ['Aʃ']);
  move('redo');
  verify();
  f.reopen();
  verify();
});
