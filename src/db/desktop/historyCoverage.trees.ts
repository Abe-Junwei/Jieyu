import { expect } from 'vitest';
import { pair } from './historyCoverage.previews';
import { change } from './historyCoverage.layers';
import { list } from './historyCoverage.times';
import { fixture } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import { withEditReceipt } from './editReceipts';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import type { Unit } from './units';

function spelling(many: boolean) {
  const { f, left, right } = pair();
  const textLayerId = f.call<{ id: string }>('layers.create', {
    manuscriptId: f.a.scope.slice(11),
    key: 'spell',
    name: { und: 'Spell' },
    tierType: 'symbolic-association',
    contentType: 'transcription',
    hosts: [{ hostLayerId: left.layerId }],
  }).id;
  const unitIds = [left.id, right.id];
  for (const unitId of unitIds) f.call('units.updateText', { unitId, textLayerId, text: 'ka' });
  const target = many ? { unitIds, textLayerId } : { unitId: left.id, textLayerId };
  const { fingerprint } = f.call<{ fingerprint: string }>(
    many ? 'units.deleteManyPreview' : 'units.deletePreview',
    target,
  );
  const read = () =>
    f.call<Unit[]>('units.list', { layerId: textLayerId }).map((u) => [u.id, u.text]);
  const c = change(
    f,
    { ...target, fingerprint },
    read,
    [
      [left.id, ''],
      [right.id, many ? '' : 'ka'],
    ],
    'clearText',
  );
  return { f, c, unitIds };
}
export const coverageScenarios = {
  'units.split|direct|desktop:call': (verify) => {
    const f = fixture();
    const unitId = f.a.unit.id;
    const field = f.call<{ id: string }>('customFields.createDefinition', {
      targetType: 'unit',
      name: { und: 'Label' },
      fieldType: 'text',
      required: true,
    });
    f.call('customFields.setValue', {
      definitionId: field.id,
      targetType: 'unit',
      targetId: unitId,
      expectedRevision: 1,
      value: 'retained',
    });
    const args = { unitId, time: 500 };
    const { baseline } = f.call<{ baseline: string }>('units.splitPreview', args);
    const input = { ...args, baseline, rightFieldValues: { [unitId]: { [field.id]: 'new' } } };
    const read = () =>
      list(f).map((u) => [
        u.startMs,
        u.endMs,
        u.text,
        (
          f.db
            .prepare(
              "SELECT value_json FROM custom_field_values WHERE target_type='unit' AND target_id=? AND definition_id=?",
            )
            .get(u.id, field.id) as { value_json: string } | undefined
        )?.value_json,
      ]);
    const c = change(
      f,
      input,
      read,
      [
        [0, 500, 'A', JSON.stringify('retained')],
        [500, 1000, '', JSON.stringify('new')],
      ],
      'split',
    );
    const result = verify(c.effect) as { left: Unit; right: Unit };
    expect(result.left.text).toBe('A');
    expect(result.right.text).toBe('');
    c.replay(() => f.call('units.split', c.effect.input));
    expect(list(f).map((u) => u.id)).toEqual([result.left.id, result.right.id]);
  },
  'units.split|cut|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    const input = { unitId, time: 500, textLayerId: f.a.unit.layerId, cutIndex: 0, rawInput: 'A' };
    const read = () => list(f).map((u) => [u.startMs, u.endMs, u.text]);
    const c = change(
      f,
      input,
      read,
      [
        [0, 500, ''],
        [500, 1000, 'A'],
      ],
      'split',
    );
    const result = verify(c.effect) as { left: Unit; right: Unit };
    expect(new Set([unitId, result.left.id, result.right.id]).size).toBe(3);
    c.replay(() => f.call('units.split', c.effect.input));
    expect(list(f).map((u) => u.id)).toEqual([result.left.id, result.right.id]);
    expect(
      f.db
        .prepare(
          "SELECT new_id FROM unit_span_maps WHERE kind='split' AND old_id=? ORDER BY new_id",
        )
        .all(unitId),
    ).toEqual([result.left.id, result.right.id].sort().map((new_id) => ({ new_id })));
  },
  'units.merge|pair|desktop:call': (verify) => {
    const { f, left, right } = pair(),
      params = { keepId: left.id, removeId: right.id };
    const { baseline } = f.call<{ baseline: string }>('units.mergePreview', params);
    const read = () => list(f).map((u) => [u.startMs, u.endMs, u.text]);
    const c = change(
      f,
      { ...params, baseline, separator: ' ' },
      read,
      [[0, 1800, 'A right']],
      'merge',
    );
    const merged = verify(c.effect) as Unit;
    expect([left.id, right.id]).not.toContain(merged.id);
    c.replay(() => f.call('units.merge', c.effect.input));
    expect(f.call('units.get', { id: right.id })).toBeNull();
    expect(list(f)[0]!.id).toBe(merged.id);
    expect(
      f.db
        .prepare(
          "SELECT old_id FROM unit_span_maps WHERE kind='merge' AND new_id=? ORDER BY old_id",
        )
        .all(merged.id),
    ).toEqual([left.id, right.id].sort().map((old_id) => ({ old_id })));
  },
  'units.delete|tree|desktop:call': (verify) => {
    const { f, left, right } = pair();
    const c = change(
      f,
      { unitId: left.id },
      () => list(f).map((u) => [u.id, u.textId, u.text]),
      [[right.id, right.textId, 'right']],
      'delete',
    );
    expect(verify(c.effect)).toEqual({ id: left.id });
    c.replay(() => f.call('units.delete', c.effect.input));
  },
  'units.deleteMany|trees|desktop:call': (verify) => {
    const { f, left, right } = pair(),
      unitIds = [left.id, right.id];
    const c = change(
      f,
      { unitIds },
      () => list(f).map((u) => [u.id, u.textId, u.text]),
      [],
      'deleteMany',
    );
    expect(verify(c.effect)).toEqual({ ids: unitIds });
    c.replay(() => f.call('units.deleteMany', c.effect.input));
  },
  'units.delete|spelling|desktop:call': (verify) => {
    const { f, c, unitIds } = spelling(false);
    expect(verify(c.effect)).toEqual({ id: unitIds[0] });
    c.replay(() => f.call('units.delete', c.effect.input));
    expect(list(f).map((u) => u.text)).toEqual(['A', 'right']);
  },
  'units.deleteMany|spelling|desktop:call': (verify) => {
    const { f, c, unitIds } = spelling(true);
    expect(verify(c.effect)).toEqual({ ids: unitIds });
    c.replay(() => f.call('units.deleteMany', c.effect.input));
    expect(list(f).map((u) => u.text)).toEqual(['A', 'right']);
  },
  'units.reorder|receipt|desktop:call': (verify) => {
    const { f, left, right } = pair(),
      operationId = 'legacy-order',
      payload = { unitIds: [left.id], afterId: right.id };
    const result = withEditReceipt(
      f.db,
      { operationId, kind: 'reorder', payload, manuscriptId: () => f.a.scope.slice(11) },
      () => [right, left],
    );
    const before = f.snapshot();
    expect(verify(readEffect(f, { ...payload, operationId }))).toEqual(result);
    expect(() => f.call('units.reorder', { ...payload, operationId: 'new-order' })).toThrow(
      'paragraph reordering has been removed',
    );
    expect(f.snapshot()).toEqual(before);
    expect(list(f).map((u) => u.id)).toEqual([left.id, right.id]);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
