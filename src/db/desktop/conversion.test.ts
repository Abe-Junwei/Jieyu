import { it, expect } from 'vitest';
import { conversionFixture } from './historyCoverage.conversion';
import { assertProjectBusinessIntegrity } from './projectIntegrity';
import type { ConversionResult } from '../../types/orthographyConversion';

function setup() {
  const x = conversionFixture(),
    { f, input } = x;
  const second = f.call<{ id: string }>('units.create', {
    layerId: input.inputLayerId,
    startMs: 1000,
    endMs: 1850,
    text: 'A2',
  });
  f.db
    .prepare(
      "INSERT INTO unit_text_language_ranges(id,text_id,layer_id,start_utf16,end_utf16,state,language_id) SELECT 'original-range',id,layer_id,0,1,'confirmed',? FROM unit_texts WHERE unit_id=? AND layer_id=?",
    )
    .run(input.targets[0]!.languageId, second.id, input.inputLayerId);
  const send = (params: object) => f.call<ConversionResult>('layers.convert', params);
  const step = (dir: 'undo' | 'redo', op = dir as string) =>
    f.call('history.' + dir, f.request(f.a.scope, dir, op));
  const units = () => f.db.prepare('SELECT * FROM units ORDER BY id').all();
  const state = () => [
    f.histories(),
    ...[
      'layers',
      'unit_texts',
      'unit_text_language_ranges',
      'unit_text_language_evidence',
      'layer_links',
      'layer_languages',
      'custom_field_values',
      'edit_receipts',
    ].map((t) => f.db.prepare('SELECT * FROM ' + t + ' ORDER BY rowid').all()),
  ];
  return { ...x, send, step, units, state, second };
}
it('rolls back a last spelling failure and refuses stale dependencies without history or receipts', () => {
  const { f, send, commit, state, second } = setup();
  const args = commit('late');
  f.db.exec(
    `CREATE TEMP TRIGGER fail_last BEFORE INSERT ON unit_texts WHEN NEW.unit_id='${second.id}' BEGIN SELECT RAISE(ABORT,'last spelling'); END;`,
  );
  const before = state();
  expect(() => send(args)).toThrow('last spelling');
  expect(state()).toEqual(before);
  f.db.exec('DROP TRIGGER fail_last');
  f.db.prepare("UPDATE unit_texts SET body='Another' WHERE unit_id=?").run(second.id);
  const changed = state();
  expect(() => send(args)).toThrow('stale');
  expect(state()).toEqual(changed);
});
it('reuses a receipt after lost response, rejects different intent and never revives undone output', () => {
  const { f, commit, send, step, input, preview, state, units, second, bridgeId } = setup();
  const original = units(),
    args = commit('lost');
  const result = send(args);
  const saved = state();
  expect(send(args)).toEqual(result);
  expect(() => send({ ...args, name: 'Other' })).toThrow('conflict');
  expect(state()).toEqual(saved);
  expect(units()).toEqual(original);
  expect(preview().blocked).toBe('name');
  expect(preview({ ...input, name: 'Alternative' }).blocked).toBeNull();
  expect(f.db.prepare('SELECT bridge_id FROM layers WHERE id=?').get(input.inputLayerId)).toEqual({
    bridge_id: bridgeId,
  });
  const read = () =>
    f.db
      .prepare('SELECT id,body FROM unit_texts WHERE unit_id=? AND layer_id=?')
      .get(second.id, result.layerId);
  const row = read();
  expect(row).toMatchObject({ body: 'Aʃ2' });
  expect(
    f.db
      .prepare('SELECT end_utf16 FROM unit_text_language_ranges WHERE layer_id=?')
      .get(result.layerId),
  ).toEqual({ end_utf16: 2 });
  step('undo');
  expect(read()).toBeUndefined();
  expect(send(args)).toEqual({ ...result, undone: true });
  expect(read()).toBeUndefined();
  step('redo');
  expect(read()).toEqual(row);
  f.reopen();
  expect(read()).toEqual(row);
  expect(send(args)).toEqual(result);
  expect(units()).toEqual(original);
  assertProjectBusinessIntegrity(f.db);
});
it('binds B→C directly to the original host, preserves B, and protects subsequent spelling edits', () => {
  const { f, input, send, commit, scheme, bridge, targetId, step, state, units } = setup();
  const original = units();
  const b = send(commit('first')).layerId;
  const target = scheme('Gamma');
  bridge('ʃ', 'sh', targetId, target);
  const c = send(
    commit('second', {
      ...input,
      inputLayerId: b,
      targets: [{ ...input.targets[0]!, targetId: target }],
    }),
  ).layerId;
  const read = (id: string) => f.call('units.list', { layerId: id });
  expect(read(c)).toMatchObject([{ text: 'Ash' }, { text: 'Ash2' }]);
  expect(read(b)).toMatchObject([{ text: 'Aʃ' }, { text: 'Aʃ2' }]);
  expect(f.db.prepare('SELECT host_layer_id FROM layer_links WHERE layer_id=?').all(c)).toEqual([
    { host_layer_id: input.inputLayerId },
  ]);
  expect(units()).toEqual(original);
  f.db.prepare("UPDATE unit_texts SET body='edited' WHERE layer_id=?").run(c);
  const changed = state();
  expect(() => step('undo')).toThrow();
  expect(state()).toEqual(changed);
  f.reopen();
  expect(read(c)).toMatchObject([{ text: 'edited' }, { text: 'edited' }]);
  expect(f.call('layers.conversionOptions', { inputLayerId: c })).toMatchObject({
    source: { inputLayerId: b },
    sourceInputName: { und: input.name },
  });
});
it('requires only layer fields, accepts explicit zero and false and rechecks definition revisions', () => {
  const { f, input, preview, send, commit, step } = setup();
  function field(fieldType: string, targetType = 'layer') {
    return f.call<{ id: string }>('customFields.createDefinition', {
      name: { und: fieldType },
      targetType,
      fieldType,
      required: true,
    }).id;
  }
  const a = field('number'),
    b = field('boolean');
  field('text', 'unit');
  expect(preview().invalidFields.sort()).toEqual([a, b].sort());
  const draft = { ...input, fieldValues: { [a]: 0, [b]: false } };
  const args = commit('fields', draft);
  f.db.prepare('UPDATE custom_field_definitions SET revision=revision+1 WHERE id=?').run(a);
  expect(() => send(args)).toThrow('stale');
  const { layerId } = send(commit('again', draft));
  const read = () =>
    f.db
      .prepare('SELECT value_json FROM custom_field_values WHERE target_id=? ORDER BY value_json')
      .all(layerId);
  const expected = [{ value_json: '0' }, { value_json: 'false' }];
  expect(read()).toEqual(expected);
  step('undo');
  expect(read()).toEqual([]);
  step('redo');
  f.reopen();
  expect(read()).toEqual(expected);
});
it('keeps the undone state when a new layer requirement intervenes before redo', () => {
  const { f, send, commit, step, state } = setup();
  send(commit('field-guard'));
  step('undo');
  f.call('customFields.createDefinition', {
    name: { und: 'Attribution' },
    targetType: 'layer',
    fieldType: 'text',
    required: true,
  });
  const before = state();
  expect(() => step('redo')).toThrow();
  expect(state()).toEqual(before);
  f.reopen();
  assertProjectBusinessIntegrity(f.db);
});
it('refuses an audio host even after all generated text has been cleared', () => {
  const { f, input, send, commit, state } = setup();
  const { layerId } = send(commit('host-guard'));
  const { id } = f.call<{ id: string }>('layers.create', {
    manuscriptId: input.manuscriptId,
    key: 'audio-host',
    tierType: 'time-aligned',
    contentType: 'transcription',
    name: { und: 'Audio' },
  });
  f.db.prepare("UPDATE layers SET modality='audio' WHERE id=?").run(id);
  f.db.prepare('DELETE FROM unit_text_language_ranges WHERE layer_id=?').run(layerId);
  f.db.prepare("UPDATE unit_texts SET body='' WHERE layer_id=?").run(layerId);
  const before = state();
  expect(() =>
    f.call('layers.setHosts', {
      layerId,
      hostLayerIds: [id],
      preferredHostLayerId: id,
      linkType: 'direct',
    }),
  ).toThrow('host is not');
  expect(state()).toEqual(before);
  f.reopen();
  assertProjectBusinessIntegrity(f.db);
});
it('locates a later draft and rejects the entire operation', () => {
  const { f, input, send, commit, state } = setup();
  let id = '';
  for (let i = 0; i < 19; i++) {
    id = f.call<{ id: string }>('units.create', {
      layerId: input.inputLayerId,
      text: 'A',
      startMs: 1900 + i * 5,
      endMs: 1905 + i * 5,
    }).id;
  }
  f.db
    .prepare(
      "INSERT INTO unit_time_drafts(unit_id,edge,raw_input,base_ms,updated_at) VALUES(?,'start','?',1990,CURRENT_TIMESTAMP)",
    )
    .run(id);
  const before = state();
  expect(
    f.call('layers.previewConversion', { ...input, page: 0, locateBlocked: true }),
  ).toMatchObject({
    blocked: 'source',
    page: 1,
    firstBlocked: { index: 20, unitId: id },
    rows: [{ unitId: id, blocked: 'source' }],
  });
  expect(() => send(commit('blocked'))).toThrow();
  expect(state()).toEqual(before);
});

it('returns the source orthography even when no active direction remains', () => {
  const { f, input, bridgeId } = conversionFixture();
  f.db.prepare('UPDATE layers SET bridge_id=NULL WHERE id=?').run(input.inputLayerId);
  f.db.prepare("UPDATE orthography_bridges SET status='draft' WHERE id=?").run(bridgeId);
  expect(f.call('layers.conversionOptions', { inputLayerId: input.inputLayerId })).toMatchObject({
    members: [{ sourceName: { und: 'Alpha' } }],
    directions: [],
  });
});

it.each(['range', 'evidence'])('blocks undo when an extra %s would cascade away', (kind) => {
  const { f, send, commit, step, state, input } = setup();
  const { layerId } = send(commit('generate'));
  if (kind === 'range') {
    f.db
      .prepare(
        `INSERT INTO unit_text_language_ranges(id,text_id,layer_id,start_utf16,end_utf16,state,language_id)
      SELECT 'late',id,layer_id,0,1,'confirmed',? FROM unit_texts WHERE layer_id=? AND unit_id=?`,
      )
      .run(input.targets[0]!.languageId, layerId, f.a.unit.id);
    assertProjectBusinessIntegrity(f.db);
  } else {
    // Even an unexpected proof attached to a confirmed range must not be discarded.
    f.db
      .prepare(
        `INSERT INTO unit_text_language_evidence(id,range_id,layer_id,language_id,was_explicit,source_body,source_start_utf16,source_end_utf16)
      SELECT 'proof',id,layer_id,language_id,1,'A',0,1 FROM unit_text_language_ranges WHERE layer_id=?`,
      )
      .run(layerId);
  }
  const before = state();
  expect(() => step('undo')).toThrow();
  expect(state()).toEqual(before);
});

it('includes the same-scheme host when naming a reverse conversion', () => {
  const { f, input, send, commit, preview, state, sourceId, targetId, bridge } = setup();
  f.db
    .prepare('UPDATE layers SET name_json=? WHERE id=?')
    .run(JSON.stringify({ und: 'Alpha' }), input.inputLayerId);
  const b = send(commit('first')).layerId;
  bridge('Aʃ', 'A', targetId, sourceId);
  const draft = {
    ...input,
    inputLayerId: b,
    name: 'Alpha',
    targets: [{ ...input.targets[0]!, targetId: sourceId }],
  };
  expect(f.call('layers.conversionOptions', { inputLayerId: b })).toMatchObject({
    directions: [{ existingNames: ['Alpha'] }],
  });
  expect(preview(draft).blocked).toBe('name');
  const before = state();
  expect(() => send(commit('reverse', draft))).toThrow('stale');
  expect(state()).toEqual(before);
  const c = send(commit('reverse', { ...draft, name: 'Alpha 2' })).layerId;
  f.reopen();
  expect(f.call('units.list', { layerId: c })).toMatchObject([{ text: 'A' }, { text: 'A2' }]);
});
