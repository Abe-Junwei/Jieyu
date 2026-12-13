import { edit } from './historyCoverage.edit';
import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { runInput, start } from './historyCoverage.runReads';
import { captureCoverage, type VerifyCoverageEffect } from './historyCoverage.cases';
import type { AnalysisReadState } from './analysisRestore';
import type { ModelRun } from './modelRuns';

type Fixture = ReturnType<typeof fixture>;
export const preview = (runId: string) => ({
  runId,
  candidates: [{ chunkIndex: 0, segmentIndex: 0, mediaStart: 1, mediaEnd: 2 }],
});
export const finish = (runId: string) => ({ runId, status: 'ok', chunkCount: 1 });
function retained(f: Fixture, input: object, read: () => boolean) {
  const unitId = f.a.unit.id;
  const state = () => f.call('analysis.readState', { unitId });
  const original = state();
  expect(read()).toBe(false);
  return {
    effect: {
      db: f.db,
      sessionId: f.sessionId,
      input,
      capture: () => captureCoverage(f.db, read(), f.histories()),
      expected: f.expected,
    },
    check() {
      expect(state()).toEqual(original);
      f.call('history.redo', f.request(f.b.scope, 'redo', 'redo-b'));
      f.call('history.undo', f.request(f.b.scope, 'undo', 'undo-b'));
      expect(read()).toBe(true);
      expect(state()).toEqual(original);
    },
  };
}
export function suggestion(f: Fixture, unitId: string) {
  const { manuscriptGeneration, analysisGeneration, graphFingerprint, definitionRevisions, graph } =
    f.call<AnalysisReadState>('analysis.readState', { unitId });
  return {
    unitId,
    graph,
    definitionRevisions,
    expected: { manuscriptGeneration, analysisGeneration, graphFingerprint },
  };
}
export const coverageScenarios = {
  'modelRuns.accept|new-unit|desktop:call': (verify) => {
    const f = fixture(),
      runId = start(f);
    const { candidates } = f.call<{ candidates: { targetFingerprint: string }[] }>(
      'modelRuns.preview',
      preview(runId),
    );
    f.call('modelRuns.finish', finish(runId));
    const read = () => {
      const { acceptedCount, pendingCount } = f.call<ModelRun>('modelRuns.get', { runId });
      const acceptance = f.call<{ text: string } | null>('modelRuns.readAcceptance', {
        operationId: 'edit',
      });
      return [
        acceptedCount,
        pendingCount,
        acceptance?.text ?? null,
        f.call<unknown[]>('units.list', { layerId: f.a.unit.layerId }).length,
      ];
    };
    const c = edit(
      f,
      {
        runId,
        ...preview(runId).candidates[0],
        targetFingerprint: candidates[0]!.targetFingerprint,
        text: 'new',
      },
      read,
      [1, 0, 'new', 2],
      [f.a.scope],
      'create',
    );
    expect(verify(c.effect)).toMatchObject({ runId, text: 'new' });
    c.check(() => f.call('modelRuns.accept', c.effect.input));
  },

  'modelRuns.start|running|desktop:call': (verify) => {
    const f = fixture();
    const c = retained(
      f,
      runInput(f),
      () => f.db.prepare("SELECT id FROM model_runs WHERE status='running'").get() !== undefined,
    );
    expect(verify(c.effect)).toMatchObject({ status: 'running' });
    expect(f.call('modelRuns.listAcceptable', { manuscriptId: f.a.scope.slice(11) })).toEqual([]);
    c.check();
  },
  'modelRuns.finish|task|desktop:call': (verify) => {
    const f = fixture(),
      runId = start(f);

    const c = retained(
      f,
      finish(runId),
      () => f.call<ModelRun>('modelRuns.get', { runId }).status === 'ok',
    );
    expect(verify(c.effect)).toMatchObject({ status: 'ok' });
    c.check();
  },
  'modelRuns.preview|task|desktop:call': (verify) => {
    const f = fixture(),
      runId = start(f);

    const c = retained(
      f,
      preview(runId),
      () => f.call<ModelRun>('modelRuns.get', { runId }).pendingCount === 1,
    );
    expect(verify(c.effect)).toMatchObject({ pendingCount: 1 });
    c.check();
  },
  'modelRuns.abandon|task|desktop:call': (verify) => {
    const f = fixture(),
      runId = start(f);
    f.call('modelRuns.preview', preview(runId));
    f.call('modelRuns.finish', finish(runId));
    const c = retained(
      f,
      { runId },
      () => f.call<ModelRun>('modelRuns.get', { runId }).abandonedCount === 1,
    );
    expect(verify(c.effect)).toMatchObject({ pendingCount: 0, abandonedCount: 1 });
    c.check();
  },
  'modelRuns.interrupt|task|desktop:call': (verify) => {
    const f = fixture(),
      runId = start(f);
    f.call('modelRuns.preview', preview(runId));
    const c = retained(
      f,
      {},
      () => f.call<ModelRun>('modelRuns.get', { runId }).status === 'interrupted',
    );
    expect(verify(c.effect)).toMatchObject([
      { id: runId, status: 'interrupted', pendingCount: 0, abandonedCount: 1 },
    ]);
    expect(() => f.call('modelRuns.finish', finish(runId))).toThrow('not running');
    expect(() => f.call('modelRuns.preview', preview(runId))).toThrow('not open');
    c.check();
  },
  'modelRuns.stopManuscript|task|desktop:call': (verify) => {
    const f = fixture(),
      runId = start(f);
    f.call('modelRuns.preview', preview(runId));
    const c = retained(
      f,
      { id: f.a.scope.slice(11) },
      () => f.call<ModelRun>('modelRuns.get', { runId }).status === 'interrupted',
    );
    expect(verify(c.effect)).toMatchObject([
      { id: runId, status: 'interrupted', pendingCount: 0, abandonedCount: 1 },
    ]);
    expect(() => f.call('modelRuns.finish', finish(runId))).toThrow('not running');
    expect(() => f.call('modelRuns.preview', preview(runId))).toThrow('not open');
    c.check();
  },
  'modelRuns.stopRecording|task|desktop:call': (verify) => {
    const f = fixture(),
      runId = start(f);
    f.call('modelRuns.preview', preview(runId));
    const c = retained(
      f,
      { id: f.media.id },
      () => f.call<ModelRun>('modelRuns.get', { runId }).status === 'interrupted',
    );
    expect(verify(c.effect)).toMatchObject([
      { id: runId, status: 'interrupted', pendingCount: 0, abandonedCount: 1 },
    ]);
    expect(() => f.call('modelRuns.finish', finish(runId))).toThrow('not running');
    expect(() => f.call('modelRuns.preview', preview(runId))).toThrow('not open');
    c.check();
  },
  'analysis.submit|suggestion|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    f.call('analysis.segmentWords', { unitId });
    const input = suggestion(f, unitId);
    const read = () =>
      f
        .call<{ status: string }[]>('analysis.listCandidates', { unitId })
        .some((row) => row.status === 'pending');
    const c = retained(f, input, read);
    expect(verify(c.effect)).toMatchObject({ unitId, status: 'pending' });
    c.check();
    f.reopen();
    expect(read()).toBe(true);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
