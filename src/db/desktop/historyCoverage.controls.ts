import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import type { readHistorySummary } from './historyJump';
import type { Unit } from './units';

function control(direction: 'undo' | 'redo', drop = false, text = false) {
  const f = fixture(),
    scopeId = f.a.scope,
    unitId = f.a.unit.id;
  const manuscriptId = scopeId.slice(11);
  if (text) f.call('units.updateText', { unitId, text: 'edited', operationId: 'text' });
  else f.call('units.setSkipProcessing', f.input);
  if (direction === 'redo') f.call('history.undo', f.request(scopeId, 'undo', 'prepare-redo'));
  const request = f.request(scopeId, direction, 'move');
  const read = () => {
    const unit = f.call<Unit>('units.get', { id: unitId });
    return { text: unit.text, skip: unit.skipProcessing };
  };
  const summary = () =>
    f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', { scopeId });
  const capture = () => captureCoverage(f.db, read(), f.snapshot().histories);
  const effect = (input: unknown, count = 1) => ({
    input,
    db: f.db,
    sessionId: f.sessionId,
    capture,
    move: { direction, drop, count },
    expected: {
      scopes: [scopeId],
      value: drop ? read() : { text: 'A', skip: direction === 'redo' },
      kind: 'history',
      operationId: 'move',
    },
  });
  const finish = () => {
    const state = f.state(scopeId);
    const current = summary();
    expect(current.current).toBe(state.undo.at(-1)?.frameId ?? null);
    expect(current.rows.map((r) => r.frameId)).toEqual(
      [...state.undo, ...state.redo.slice().reverse()].map((r) => r.frameId),
    );
    const value = read();
    f.reopen();
    expect(read()).toEqual(value);
  };
  return { f, request, scopeId, manuscriptId, summary, capture, effect, finish };
}

export const coverageScenarios = {
  'history.undo|undo|desktop:call': (verify) => {
    const c = control('undo');
    const input = c.request;
    const before = c.capture();
    expect(() => c.f.call('history.undo', { ...input, frameId: 'wrong' })).toThrow('step is stale');
    expect(c.capture().histories).toEqual(before.histories);
    const result = verify(c.effect(input));
    const saved = c.capture();
    expect(c.f.call('history.undo', input)).toEqual(result);
    expect(c.capture()).toEqual(saved);
    c.finish();
  },
  'history.redo|redo|desktop:call': (verify) => {
    const c = control('redo');
    const input = c.request;
    const before = c.capture();
    expect(() => c.f.call('history.redo', { ...input, frameId: 'wrong' })).toThrow('step is stale');
    expect(c.capture().histories).toEqual(before.histories);
    const result = verify(c.effect(input));
    const saved = c.capture();
    expect(c.f.call('history.redo', input)).toEqual(result);
    expect(c.capture()).toEqual(saved);
    c.finish();
  },
  'units.undo|undo|desktop:call': (verify) => {
    const c = control('undo');
    const input = { manuscriptId: c.manuscriptId, operationId: 'move' };
    const result = verify(c.effect(input));
    const saved = c.capture();
    expect(c.f.call('units.undo', input)).toEqual(result);
    expect(c.capture()).toEqual(saved);
    c.finish();
  },
  'units.redo|redo|desktop:call': (verify) => {
    const c = control('redo');
    const input = { manuscriptId: c.manuscriptId, operationId: 'move' };
    const result = verify(c.effect(input));
    const saved = c.capture();
    expect(c.f.call('units.redo', input)).toEqual(result);
    expect(c.capture()).toEqual(saved);
    c.finish();
  },
  'units.dropUndo|undo|desktop:call': (verify) => {
    const c = control('undo', true);
    const input = { manuscriptId: c.manuscriptId };
    const result = verify(c.effect(input));
    expect(result).toEqual({ dropped: true });
    expect(c.f.call<Unit>('units.get', { id: c.f.a.unit.id }).skipProcessing).toBe(true);
    c.finish();
  },
  'units.dropRedo|redo|desktop:call': (verify) => {
    const c = control('redo', true);
    const input = { manuscriptId: c.manuscriptId };
    const result = verify(c.effect(input));
    expect(result).toEqual({ dropped: true });
    expect(c.f.call<Unit>('units.get', { id: c.f.a.unit.id }).skipProcessing).toBe(false);
    c.finish();
  },
  'units.undoText|undo|desktop:call': (verify) => {
    const c = control('undo', false, true);
    const input = {};
    const result = verify(c.effect(input));
    expect(result).toMatchObject({ text: 'A' });
    expect(() => c.f.call('units.undoText')).toThrow('text undo is empty');
    c.finish();
  },
  'history.drop|undo|desktop:call': (verify) => {
    const c = control('undo', true);
    const input = {
      scopeId: c.scopeId,
      frameId: c.request.frameId,
      revisions: c.request.revisions,
      epoch: c.summary().epoch,
      direction: 'undo',
    };
    const before = c.capture();
    expect(() => c.f.call('history.drop', { ...input, frameId: 'wrong' })).toThrow('step is stale');
    expect(c.capture().histories).toEqual(before.histories);
    const result = verify(c.effect(input));
    expect(result).toEqual(true);
    c.finish();
  },
  'history.jump|multiple|desktop:call': (verify) => {
    const c = control('undo');
    const { f, scopeId } = c;
    const target = f.state(scopeId).undo.at(-2)!.frameId;
    f.call('units.setCertainty', {
      unitIds: [f.a.unit.id],
      textLayerId: f.a.unit.layerId,
      value: 'certain',
      operationId: 'mark',
    });
    const current = c.summary();
    const input = {
      scopeId,
      epoch: current.epoch,
      revisions: current.revisions,
      target: { kind: 'after', frameId: target },
      operationId: 'move',
    };
    const before = c.capture();
    f.db.exec(
      "CREATE TRIGGER reject_second BEFORE UPDATE OF skip_processing ON units BEGIN SELECT RAISE(ABORT,'second step refused'); END;",
    );
    expect(() => f.call('history.jump', input)).toThrow('second step refused');
    expect(c.capture().histories).toEqual(before.histories);
    expect(f.call<Unit>('units.get', { id: f.a.unit.id })).toMatchObject({
      selfCertainty: 'certain',
      skipProcessing: true,
    });
    f.db.exec('DROP TRIGGER reject_second');
    expect(verify(c.effect(input, 2))).toMatchObject({ status: 'committed', moved: 2 });
    expect(f.call<Unit>('units.get', { id: f.a.unit.id }).selfCertainty).toBeNull();
    expect(
      f.call('history.jump', {
        ...input,
        operationId: 'forward',
        target: { kind: 'after', frameId: current.current },
        revisions: c.summary().revisions,
      }),
    ).toMatchObject({ status: 'committed', moved: 2 });
    expect(f.call<Unit>('units.get', { id: f.a.unit.id })).toMatchObject({
      selfCertainty: 'certain',
      skipProcessing: true,
    });
    c.finish();
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
