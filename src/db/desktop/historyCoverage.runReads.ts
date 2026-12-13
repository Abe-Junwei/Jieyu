import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import type { VerifyCoverageEffect } from './historyCoverage.cases';

export function runInput(f: ReturnType<typeof fixture>) {
  return {
    manuscriptId: f.a.scope.slice(11),
    layerId: f.a.unit.layerId,
    modelId: 'test',
    modelVersion: '1',
    manifestSha256: 'a'.repeat(64),
    params: {},
    rangeStartMs: 1000,
    rangeEndMs: 2000,
  };
}
export function start(f: ReturnType<typeof fixture>) {
  return f.call<{ id: string }>('modelRuns.start', runInput(f)).id;
}
export const coverageScenarios = {
  'notes.list|unit|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    const note = f.call('notes.create', {
      anchor: { kind: 'unit', unitId },
      content: { und: 'body' },
    });
    expect(verify(readEffect(f, { unitId }))).toEqual([note]);
    expect(f.call('notes.list', { unitId: f.b.unit.id })).toEqual([]);
  },
  'modelRuns.listAcceptable|finished|desktop:call': (verify) => {
    const f = fixture(),
      runId = start(f);
    f.call('modelRuns.finish', { runId, status: 'ok', chunkCount: 1 });
    expect(verify(readEffect(f, { manuscriptId: f.a.scope.slice(11) }))).toMatchObject([
      { id: runId },
    ]);
    expect(f.call('modelRuns.listAcceptable', { manuscriptId: f.b.scope.slice(11) })).toEqual([]);
  },
  'modelRuns.get|running|desktop:call': (verify) => {
    const f = fixture(),
      runId = start(f);
    expect(verify(readEffect(f, { runId }))).toMatchObject({ id: runId, status: 'running' });
    expect(f.call('modelRuns.get', { runId: 'missing' })).toBeNull();
  },
  'modelRuns.readAcceptance|missing|desktop:call': (verify) => {
    const f = fixture();
    expect(verify(readEffect(f, { operationId: 'missing' }))).toBeNull();
    expect(f.call('modelRuns.readAcceptance', { operationId: 'other' })).toBeNull();
  },
  'conversations.list|project|desktop:call': (verify) => {
    const f = fixture(),
      saved = f.call('conversations.create', { title: 'Example' });
    expect(verify(readEffect(f))).toEqual([saved]);
  },
  'messages.list|conversation|desktop:call': (verify) => {
    const f = fixture(),
      { id: conversationId } = f.call<{ id: string }>('conversations.create', { title: 'Example' });
    const saved = f.call('messages.append', { conversationId, role: 'user', body: 'Hello' });
    expect(verify(readEffect(f, { conversationId }))).toEqual([saved]);
    expect(() => f.call('messages.list', { conversationId: 'missing' })).toThrow(
      'conversation is missing',
    );
  },
  'analysis.readState|unit|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    expect(verify(readEffect(f, { unitId }))).toMatchObject({ unitId, text: 'A', graph: null });
    expect(() => f.call('analysis.readState', { unitId: 'missing' })).toThrow();
  },
  'analysis.listCandidates|empty|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    expect(verify(readEffect(f, { unitId }))).toEqual([]);
    expect(f.call('analysis.listCandidates', { unitId: f.b.unit.id })).toEqual([]);
  },
  'analysis.listWords|tokens|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    const words = f.call('analysis.segmentWords', { unitId });
    expect(verify(readEffect(f, { unitId }))).toEqual(words);
    expect(f.call('analysis.listWords', { unitId: f.b.unit.id })).toEqual([]);
  },
  'analysis.listMorphemes|tokens|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.call<{ id: string }>('units.create', {
        layerId: f.a.unit.layerId,
        startMs: 1000,
        endMs: 1500,
        text: 'ka-ra',
      }).id;
    f.call('analysis.segmentWords', { unitId });
    const morphs = f.call('analysis.segmentMorphemes', { unitId });
    expect(verify(readEffect(f, { unitId }))).toEqual(morphs);
    expect(f.call('analysis.listMorphemes', { unitId: f.b.unit.id })).toEqual([]);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
