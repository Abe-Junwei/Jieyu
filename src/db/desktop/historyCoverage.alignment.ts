import { expect, vi, afterEach } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { replacement } from './historyCoverage.manuscripts';
import { readEffect } from './historyCoverage.queries';
import { change } from './historyCoverage.layers';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import type { Unit } from './units';

afterEach(() => vi.unstubAllEnvs());
function setup() {
  vi.stubEnv('VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED', '1');
  const f = fixture(),
    {
      params: { id: manuscriptId, assetId },
      media,
    } = replacement(f);
  const input = { manuscriptId, assetId, expectedLifecycle: 0 };
  const read = () =>
    f.call<{ id: string; offsetMs: number } | null>('manuscripts.readSourceAlignment', {
      manuscriptId,
    });
  const unit = () => f.call<Unit>('units.get', { id: f.a.unit.id });
  return { f, input, read, unit, media };
}
function pending() {
  const ctx = setup(),
    { f, input } = ctx;
  const { id } = f.call<{ id: string }>('manuscripts.beginSourceAlignment', {
    ...input,
    operationId: 'start',
  });
  const params = { manuscriptId: input.manuscriptId, alignmentId: id, expectedRevision: 0 };
  return { ...ctx, params };
}
export const coverageScenarios = {
  'manuscripts.readSourceAlignment|pending|desktop:call': (verify) => {
    const { f, params, input } = pending();
    expect(verify(readEffect(f, { manuscriptId: params.manuscriptId }))).toMatchObject({
      id: params.alignmentId,
      targetAssetId: input.assetId,
    });
    expect(f.call('manuscripts.list')).toHaveLength(3);
  },
  'manuscripts.previewSourceAlignmentCompletion|pending|desktop:call': (verify) => {
    const { f, params } = pending();
    expect(verify(readEffect(f, params))).toMatchObject({ previewDigest: expect.any(String) });
    expect(
      f.call('manuscripts.readSourceAlignment', { manuscriptId: params.manuscriptId }),
    ).toMatchObject({ id: params.alignmentId });
  },
  'manuscripts.cancelSourceAlignment|pending|desktop:call': (verify) => {
    const { f, params, read } = pending();
    const c = change(f, params, () => read()?.id ?? null, null, 'sourceAlignment');
    expect(
      verify({ ...c.effect, move: { direction: 'undo', count: 1, drop: true } }),
    ).toMatchObject({ mediaId: f.media.id });
    const before = f.histories();
    f.call('manuscripts.cancelSourceAlignment', c.effect.input);
    expect(f.histories()).toEqual(before);
    f.reopen();
    expect(read()).toBeNull();
  },
  'manuscripts.beginSourceAlignment|timed|desktop:call': (verify) => {
    const { f, input, read } = setup();
    const c = change(f, input, () => read() !== null, true, 'sourceAlignment');
    expect(verify(c.effect)).toMatchObject({ targetAssetId: input.assetId });
    const saved = c.effect.capture();
    f.call('manuscripts.beginSourceAlignment', c.effect.input);
    expect(c.effect.capture()).toEqual(saved);
    f.reopen();
    expect(read()).toMatchObject({ targetAssetId: input.assetId });
  },
  'manuscripts.saveSourceAlignment|offset|desktop:call': (verify) => {
    const { f, params, read } = pending();
    f.call('units.updateText', { unitId: f.a.unit.id, text: 'during' });
    const c = change(
      f,
      { ...params, offsetMs: 100 },
      () => read()?.offsetMs,
      100,
      'sourceAlignment',
    );
    expect(verify(c.effect)).toMatchObject({ offsetMs: 100, revision: 1 });
    const saved = c.effect.capture();
    f.call('manuscripts.saveSourceAlignment', c.effect.input);
    expect(c.effect.capture()).toEqual(saved);
    f.reopen();
    expect(read()?.offsetMs).toBe(100);
  },
  'manuscripts.completeSourceAlignment|offset|desktop:call': (verify) => {
    const { f, params, unit } = pending();
    f.call('manuscripts.saveSourceAlignment', { ...params, offsetMs: 100, operationId: 'offset' });
    f.call('units.updateText', { unitId: f.a.unit.id, text: 'during' });
    const c = change(
      f,
      { ...params, expectedRevision: 1 },
      () => unit().endMs,
      1100,
      'sourceAlignmentComplete',
    );
    expect(verify(c.effect)).toMatchObject({ id: params.manuscriptId });
    c.replay(() => f.call('manuscripts.completeSourceAlignment', c.effect.input));
    expect(unit().text).toBe('during');
  },
  'units.clearSourceRangeReview|clipped|desktop:call': (verify) => {
    const { f, params, unit } = pending();
    f.call('manuscripts.saveSourceAlignment', { ...params, offsetMs: -100, operationId: 'offset' });
    const input = { ...params, expectedRevision: 1 };
    const { previewDigest } = f.call<{ previewDigest: string }>(
      'manuscripts.previewSourceAlignmentCompletion',
      input,
    );
    f.call('manuscripts.completeSourceAlignment', {
      ...input,
      confirmedDigest: previewDigest,
      backup: { state: 'not-required' },
      operationId: 'clip',
    });
    const c = change(
      f,
      { unitId: f.a.unit.id },
      () => unit().sourceRangeReviewRequired,
      false,
      'sourceRangeReviewClear',
    );
    expect(verify(c.effect)).toMatchObject({ cleared: true });
    c.replay(() => f.call('units.clearSourceRangeReview', c.effect.input));
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
