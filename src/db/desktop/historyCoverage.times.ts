import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { pair } from './historyCoverage.previews';
import { change } from './historyCoverage.layers';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import type { Unit } from './units';

type Fixture = ReturnType<typeof fixture>;
export const list = (f: Fixture) => f.call<Unit[]>('units.list', { layerId: f.a.unit.layerId });
function times(f: Fixture) {
  return list(f).map(({ startMs, endMs, text }) => [startMs, endMs, text]);
}
const original = [0, 1000, 'A'];
function clear(f: Fixture) {
  const unitId = f.a.unit.id;
  const { baseline } = f.call<{ baseline: string }>('units.clearAlignmentPreview', { unitId });
  return { unitId, baseline };
}
export const coverageScenarios = {
  'units.updateBoundary|legacy|desktop:call': (verify) => {
    const { f, left, right } = pair();
    const input = { leftId: left.id, rightId: right.id, time: 900 };
    const capture = () => captureCoverage(f.db, times(f), f.histories());
    const value = [
      [0, 900, 'A'],
      [900, 1800, 'right'],
    ];
    const before = capture();
    expect(
      verify({
        db: f.db,
        sessionId: f.sessionId,
        input,
        capture,
        expected: { value, scopes: [f.a.scope], kind: 'boundary', operationId: '' },
      }),
    ).toMatchObject({ left: { id: left.id, endMs: 900 }, right: { id: right.id, startMs: 900 } });
    const saved = capture();
    f.call('units.updateBoundary', input);
    expect(capture()).toEqual(saved);
    f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-old'));
    expect(times(f)).toEqual(before.value);
    f.call('history.redo', f.request(f.a.scope, 'redo', 'redo-old'));
    f.reopen();
    expect(times(f)).toEqual(value);
  },

  'units.create|timed|desktop:call': (verify) => {
    const f = fixture(),
      input = { layerId: f.a.unit.layerId, startMs: 1200, endMs: 1900, text: 'new' };
    const c = change(f, input, () => times(f), [original, [1200, 1900, 'new']], 'create');
    const result = verify(c.effect) as Unit;
    expect(result).toMatchObject(input);
    c.replay(() => f.call('units.create', c.effect.input));
    expect(list(f)[1]!.id).toBe(result.id);
  },
  'units.autoSegment|gaps|desktop:call': (verify) => {
    const f = fixture(),
      layerId = f.a.unit.layerId,
      manuscriptId = f.a.scope.slice(11);
    const input = {
      layerId,
      manuscriptId,
      mediaId: f.media.id,
      durationMs: 2000,
      engine: 'silero',
      candidates: [
        { startMs: 500, endMs: 1400 },
        { startMs: 1500, endMs: 2000 },
      ],
    };
    const c = change(
      f,
      input,
      () => times(f),
      [original, [1000, 1400, ''], [1500, 2000, '']],
      'autoSegment',
    );
    const created = verify(c.effect) as Unit[];
    expect(created).toHaveLength(2);
    c.replay(() => f.call('units.autoSegment', c.effect.input));
    expect(list(f).map((u) => u.id)).toEqual([f.a.unit.id, ...created.map((u) => u.id)]);
  },
  'units.moveEdge|end|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    const c = change(
      f,
      { unitId, edge: 'end', time: 1200 },
      () => times(f),
      [[0, 1200, 'A']],
      'edge',
    );
    expect(verify(c.effect)).toMatchObject({ id: unitId, endMs: 1200 });
    c.replay(() => f.call('units.moveEdge', c.effect.input));
  },
  'units.createUntimed|batch|desktop:call': (verify) => {
    const f = fixture(),
      target = { layerId: f.a.unit.layerId, afterIds: [f.a.unit.id] };
    const { baseline } = f.call<{ baseline: string }>('units.untimedInsertPreview', target);
    const c = change(
      f,
      { ...target, baseline, texts: ['one', 'two'] },
      () => times(f),
      [original, [null, null, 'one'], [null, null, 'two']],
      'createUntimed',
    );
    const created = verify(c.effect) as Unit[];
    expect(created).toHaveLength(2);
    c.replay(() => f.call('units.createUntimed', c.effect.input));
    expect(
      list(f)
        .slice(1)
        .map((u) => u.id),
    ).toEqual(created.map((u) => u.id));
  },
  'units.clearAlignment|timed|desktop:call': (verify) => {
    const f = fixture();
    const c = change(f, clear(f), () => times(f), [[null, null, 'A']], 'clearAlignment');
    expect(verify(c.effect)).toMatchObject([{ id: f.a.unit.id, startMs: null, endMs: null }]);
    c.replay(() => f.call('units.clearAlignment', c.effect.input));
  },
  'units.assignTime|untimed|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    f.call('units.clearAlignment', clear(f));
    const c = change(
      f,
      { unitId, startMs: 100, endMs: 1400 },
      () => times(f),
      [[100, 1400, 'A']],
      'assignTime',
    );
    expect(verify(c.effect)).toMatchObject({ id: unitId, startMs: 100, endMs: 1400 });
    c.replay(() => f.call('units.assignTime', c.effect.input));
  },
  'units.saveAndNext|enter|desktop:call': (verify) => {
    const f = fixture(),
      target = { unitId: f.a.unit.id, textLayerId: f.a.unit.layerId };
    f.call('units.clearAlignment', clear(f));
    const basis = f.call('units.prepareTextEdit', target);
    const c = change(
      f,
      { ...target, basis, text: 'changed', baseBody: 'A' },
      () => times(f),
      [
        [null, null, 'changed'],
        [null, null, ''],
      ],
      'saveAndNext',
    );
    const created = verify(c.effect) as Unit[];
    expect(created).toHaveLength(1);
    c.replay(() => f.call('units.saveAndNext', c.effect.input));
    expect(list(f)[1]!.id).toBe(created[0]!.id);
  },
  'units.moveSharedBoundary|touching|desktop:call': (verify) => {
    const { f, left, right } = pair();
    const c = change(
      f,
      { leftId: left.id, rightId: right.id, time: 900 },
      () => times(f),
      [
        [0, 900, 'A'],
        [900, 1800, 'right'],
      ],
      'boundary',
    );
    expect(verify(c.effect)).toMatchObject({
      left: { id: left.id, endMs: 900 },
      right: { id: right.id, startMs: 900 },
    });
    c.replay(() => f.call('units.moveSharedBoundary', c.effect.input));
  },
  'units.moveUnit|span|desktop:call': (verify) => {
    const f = fixture();
    const c = change(
      f,
      { unitId: f.a.unit.id, delta: 300 },
      () => times(f),
      [[300, 1300, 'A']],
      'span',
    );
    expect(verify(c.effect)).toMatchObject({ id: f.a.unit.id, startMs: 300, endMs: 1300 });
    c.replay(() => f.call('units.moveUnit', c.effect.input));
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
