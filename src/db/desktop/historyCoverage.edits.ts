import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import { ensureProjectLanguage } from './catalog';
import type { Unit } from './units';
import type { TextLanguageState } from './textLanguageWrite';
import type { readHistorySummary } from './historyJump';

type Endpoint = 'edit' | 'undo' | 'redo' | 'jump';
function edit<T>(
  f: ReturnType<typeof fixture>,
  kind: string,
  input: { operationId: string },
  read: () => T,
  value: T,
) {
  const capture = () => captureCoverage(f.db, read(), f.snapshot().histories);
  const scopeId = f.a.scope;
  const before = capture();
  const effect = {
    db: f.db,
    sessionId: f.sessionId,
    input,
    capture,
    expected: { value, kind, operationId: input.operationId, scopes: [scopeId] },
  };
  function replay(endpoint: Endpoint) {
    function reopen(expected: T) {
      f.reopen();
      expect(read()).toEqual(expected);
    }
    if (endpoint === 'edit') return reopen(value);
    const frame = f.state(scopeId).undo.at(-1)!;
    const check = (expected: T) => {
      expect(read()).toEqual(expected);
      for (const scope of [f.b.scope, f.c.scope, f.projectScope])
        expect(f.state(scope)).toEqual(before.histories[scope]);
    };
    f.call('history.undo', f.request(scopeId, 'undo', 'undo'));
    check(before.value);
    expect(f.state(scopeId).redo.at(-1)).toEqual(frame);
    if (endpoint === 'undo') return reopen(before.value);
    f.call('history.redo', f.request(scopeId, 'redo', 'redo'));
    check(value);
    if (endpoint === 'redo') return reopen(value);
    const jump = (frameId: string) => {
      const current = f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', {
        scopeId,
      });
      expect(current.current).toBe(f.state(scopeId).undo.at(-1)!.frameId);
      f.call('history.jump', {
        scopeId,
        epoch: current.epoch,
        revisions: current.revisions,
        target: { kind: 'after', frameId },
        operationId: 'jump-' + frameId,
      });
    };
    jump(before.histories[scopeId]!.undo.at(-1)!.frameId);
    check(before.value);
    jump(frame.frameId);
    check(value);
    reopen(value);
  }
  return { effect, replay, capture };
}

export const coverageScenarios = {
  'units.setCertainty|manual|desktop:call': (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      { id, layerId } = f.a.unit;
    const input = {
      operationId: 'manual',
      unitIds: [id],
      textLayerId: layerId,
      value: 'uncertain',
    };
    const read = () => f.call<Unit>('units.get', { id }).selfCertainty;
    expect(read()).toBeNull();
    const test = edit(f, 'certainty', input, read, 'uncertain');
    const result = verify(test.effect);
    const saved = test.capture();
    expect(f.call('units.setCertainty', input)).toEqual(result);
    expect(test.capture()).toEqual(saved);
    expect(() => f.call('units.setCertainty', { ...input, value: 'certain' })).toThrow(
      'operation id conflict',
    );
    test.replay(endpoint);
  },
  'units.setManySkipProcessing|mixed|desktop:call': (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      layerId = f.a.unit.layerId;
    const second = f.call<Unit>('units.create', {
      layerId,
      startMs: 1000,
      endMs: 2000,
      text: 'Second',
    });
    f.call('units.setSkipProcessing', f.input);
    const input = { unitIds: [f.a.unit.id, second.id], skip: true, operationId: 'mixed' };
    const read = () => input.unitIds.map((id) => f.call<Unit>('units.get', { id }).skipProcessing);
    expect(read()).toEqual([true, false]);
    const test = edit(f, 'skip', input, read, [true, true]);
    const result = verify(test.effect);
    const saved = test.capture();
    expect(f.call('units.setManySkipProcessing', input)).toEqual(result);
    expect(test.capture()).toEqual(saved);
    f.call('units.setManySkipProcessing', { ...input, operationId: 'same' });
    expect(test.capture().histories).toEqual(saved.histories);
    test.replay(endpoint);
  },
  'units.record.update|listener|desktop:call': (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      target = { unitId: f.a.unit.id, textLayerId: f.a.unit.layerId };
    const record = () => f.call<{ addressee: string | null }>('units.record.get', target);
    const input = {
      ...target,
      operationId: 'listener',
      baseline: record(),
      patch: { addressee: 'Listener' },
    };
    expect(input.baseline.addressee).toBeNull();
    const test = edit(f, 'unitRecord', input, () => record().addressee, 'Listener');
    const result = verify(test.effect);
    const saved = test.capture();
    expect(f.call('units.record.update', input)).toEqual(result);
    expect(test.capture()).toEqual(saved);
    expect(() => f.call('units.record.update', { ...input, operationId: 'stale' })).toThrow();
    expect(test.capture().histories).toEqual(saved.histories);
    test.replay(endpoint);
  },
  'units.language.mark|range|desktop:call': (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      target = { unitId: f.a.unit.id, textLayerId: f.a.unit.layerId };
    const { id: languageId } = ensureProjectLanguage(f.db, {
      id: 'other',
      name: { und: 'Other' },
      sourceType: 'user-custom',
    });
    f.db
      .prepare('INSERT INTO layer_languages(layer_id,language_id,sort_order) VALUES(?,?,1)')
      .run(target.textLayerId, languageId);
    const state = () => f.call<TextLanguageState>('units.language.get', target);
    const read = () =>
      state().ranges.map(({ start, end, languageId, state }) => ({
        start,
        end,
        languageId,
        state,
      }));
    const input = {
      ...target,
      operationId: 'mark',
      basis: state().basis,
      start: 0,
      end: 1,
      languageId,
    };
    expect(read()).toEqual([]);
    const test = edit(f, 'language', input, read, [
      { start: 0, end: 1, languageId, state: 'confirmed' },
    ]);
    const result = verify(test.effect);
    const saved = test.capture();
    expect(f.call('units.language.mark', input)).toEqual(result);
    expect(test.capture()).toEqual(saved);
    expect(() => f.call('units.language.mark', { ...input, operationId: 'stale' })).toThrow();
    expect(test.capture().histories).toEqual(saved.histories);
    test.replay(endpoint);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
