import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import type { Unit } from './units';

function preserve<T>(f: ReturnType<typeof fixture>, input: unknown, read: () => T, value: T) {
  const scopeId = f.a.scope;
  f.call('units.setCertainty', {
    unitIds: [f.a.unit.id],
    textLayerId: f.a.unit.layerId,
    value: 'certain',
    operationId: 'prior',
  });
  f.call('units.setCertainty', {
    unitIds: [f.a.unit.id],
    textLayerId: f.a.unit.layerId,
    value: 'uncertain',
    operationId: 'later',
  });
  f.call('history.undo', f.request(scopeId, 'undo', 'seed-redo'));
  const capture = () => captureCoverage(f.db, read(), f.snapshot().histories);
  const effect = {
    sessionId: f.sessionId,
    db: f.db,
    capture,
    input,
    expected: { value, scopes: [], kind: 'preserve', operationId: '' },
  };
  function replay() {
    for (const [direction, certainty] of [
      ['redo', 'uncertain'],
      ['undo', 'certain'],
      ['undo', null],
      ['redo', 'certain'],
    ] as const) {
      f.call(
        'history.' + direction,
        f.request(scopeId, direction, 'replay-' + certainty + '-' + direction),
      );
      expect(f.call<Unit>('units.get', { id: f.a.unit.id }).selfCertainty).toBe(certainty);
      expect(read()).toEqual(value);
    }
    f.reopen();
    expect(read()).toEqual(value);
  }
  return { effect, replay };
}

export const coverageScenarios = {
  'units.discardTextDraft|discard|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    const target = { unitId };
    const basis = f.call<object>('units.prepareTextEdit', target);
    f.call('units.putTextDraft', { unitId, ...basis, rawInput: 'unsaved' });
    const read = () => f.call('units.readTextDraft', target);
    const test = preserve(f, target, read, null);
    expect(read()).toMatchObject({ rawInput: 'unsaved' });
    expect(verify(test.effect)).toBeNull();
    const cleared = test.effect.capture();
    expect(f.call('units.discardTextDraft', target)).toBeNull();
    expect(test.effect.capture()).toEqual(cleared);
    test.replay();
    expect(f.call<Unit>('units.get', { id: unitId }).text).toBe('A');
  },
  'units.discardTimeDraft|edge|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    const input = { unitId, edge: 'end' };
    f.call('units.putTimeDraft', { unitId, edge: 'start', baseMs: 0, rawInput: '0.', issue: null });
    f.call('units.putTimeDraft', { ...input, baseMs: 999, rawInput: '1.', issue: null });
    const read = () =>
      f
        .call<{ edge: string; rawInput: string }[]>('units.readTimeDraft', { unitId })
        .map(({ edge, rawInput }) => ({ edge, rawInput }));
    const test = preserve(f, input, read, [{ edge: 'start', rawInput: '0.' }]);
    expect(read()).toContainEqual({ edge: 'end', rawInput: '1.' });
    expect(verify(test.effect)).toBeNull();
    const cleared = test.effect.capture();
    expect(f.call('units.discardTimeDraft', input)).toBeNull();
    expect(test.effect.capture()).toEqual(cleared);
    test.replay();
    expect(f.call<Unit>('units.get', { id: unitId })).toMatchObject({ startMs: 0, endMs: 1000 });
  },

  'units.prepareTextEdit|empty|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    const { id: textLayerId } = f.call<{ id: string }>('layers.create', {
      manuscriptId: f.a.scope.slice(11),
      key: 'tr',
      name: { und: 'Translation' },
      tierType: 'symbolic-association',
      contentType: 'translation',
      hosts: [{ hostLayerId: f.a.unit.layerId }],
    });
    const input = { unitId, textLayerId };
    const read = () =>
      f.db
        .prepare('SELECT body FROM unit_texts WHERE unit_id=? AND layer_id=?')
        .get(unitId, textLayerId);
    expect(read()).toBeUndefined();
    const test = preserve(f, input, read, { body: '' });
    const basis = verify(test.effect);
    expect(basis).toMatchObject({ baseBody: '', baseTextId: expect.any(String) });
    test.replay();
    expect(f.call('units.prepareTextEdit', input)).toEqual(basis);
  },
  'units.putTextDraft|pending|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    const target = { unitId };
    const input = {
      unitId,
      ...f.call<object>('units.prepareTextEdit', target),
      rawInput: 'typing',
    };
    const read = () => f.call<{ rawInput: string } | null>('units.readTextDraft', target)?.rawInput;
    expect(read()).toBeUndefined();
    const test = preserve(f, input, read, 'typing');
    expect(verify(test.effect)).toMatchObject({ rawInput: 'typing', baseBody: 'A' });
    test.replay();
    expect(f.call<Unit>('units.get', { id: unitId }).text).toBe('A');
  },
  'units.putTimeDraft|pending|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    const input = { unitId, edge: 'end', baseMs: 1000, rawInput: '1.', issue: null };
    const read = () =>
      f.call<{ rawInput: string }[]>('units.readTimeDraft', { unitId }).map((row) => row.rawInput);
    expect(read()).toEqual([]);
    const test = preserve(f, input, read, ['1.']);
    expect(verify(test.effect)).toMatchObject({ ...input, conflict: false });
    test.replay();
    expect(f.call<Unit>('units.get', { id: unitId }).endMs).toBe(1000);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
