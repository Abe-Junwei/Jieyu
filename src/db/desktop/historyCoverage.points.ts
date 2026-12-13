import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import { change } from './historyCoverage.layers';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import type { Point } from './points';

function point(seed = true) {
  const f = fixture(),
    manuscriptId = f.a.scope.slice(11);
  const layerId = f.call<{ id: string }>('layers.create', {
    manuscriptId,
    key: 'pt',
    name: { und: 'Event' },
    tierType: 'time-aligned',
    contentType: 'point',
  }).id;
  const input = { id: 'event', layerId, label: 'clap', timeMs: 400 };
  if (seed) f.call('points.create', input);
  const read = () =>
    f
      .call<Point[]>('points.list', { manuscriptId })
      .map(({ id, layerId, label, timeMs }) => ({ id, layerId, label, timeMs }));
  return { f, input, read, manuscriptId };
}
export const coverageScenarios = {
  'points.get|identity|desktop:call': (verify) => {
    const { f, input, manuscriptId } = point();
    expect(verify(readEffect(f, { id: input.id }))).toMatchObject({ ...input, manuscriptId });
    expect(f.call('points.get', { id: 'missing' })).toBeNull();
  },
  'points.list|order|desktop:call': (verify) => {
    const { f, input } = point();
    const first = { ...input, id: 'earlier', timeMs: 100 };
    f.call('points.create', first);
    expect(verify(readEffect(f, { layerId: input.layerId }))).toMatchObject([first, input]);
    expect(f.call('points.list', { manuscriptId: f.b.scope.slice(11) })).toEqual([]);
  },
  'points.create|event|desktop:call': (verify) => {
    const { f, input, read } = point(false);
    const c = change(f, input, read, [input], 'pointCreate');
    expect(verify(c.effect)).toMatchObject(input);
    c.replay(() => f.call('points.create', c.effect.input));
  },
  'points.updateLabel|label|desktop:call': (verify) => {
    const { f, input, read } = point(),
      patch = { id: input.id, label: 'door' };
    const c = change(f, patch, read, [{ ...input, ...patch }], 'pointLabel');
    expect(verify(c.effect)).toMatchObject({ ...input, ...patch });
    c.replay(() => f.call('points.updateLabel', c.effect.input));
  },
  'points.move|time|desktop:call': (verify) => {
    const { f, input, read } = point(),
      patch = { id: input.id, timeMs: 1300 };
    const c = change(f, patch, read, [{ ...input, ...patch }], 'pointMove');
    expect(verify(c.effect)).toMatchObject({ ...input, ...patch });
    c.replay(() => f.call('points.move', c.effect.input));
  },
  'points.delete|event|desktop:call': (verify) => {
    const { f, input, read } = point(),
      params = { id: input.id };
    const c = change(f, params, read, [], 'pointDelete');
    expect(verify(c.effect)).toEqual(params);
    c.replay(() => f.call('points.delete', c.effect.input));
    expect(f.call('points.get', params)).toBeNull();
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
