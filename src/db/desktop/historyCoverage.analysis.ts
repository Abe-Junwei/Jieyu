import { importedGloss } from './__tests__/historyFixtures';
import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { edit } from './historyCoverage.edit';
import { suggestion } from './historyCoverage.runs';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import type { UnitWord } from './analysisRestore';
function graph(text = 'ka-ra') {
  const f = fixture(),
    unitId = f.call<{ id: string }>('units.create', {
      layerId: f.a.unit.layerId,
      startMs: 1000,
      endMs: 1500,
      text,
    }).id;
  const words = () => f.call<UnitWord[]>('analysis.listWords', { unitId });
  const segment = () => f.call<UnitWord[]>('analysis.segmentWords', { unitId })[0]!.id;
  const state = () => suggestion(f, unitId);
  const candidates = () =>
    f.call<{ id: string; status: string }[]>('analysis.listCandidates', { unitId });
  const split = (nodeId: string) => ({
    unitId,
    nodeId,
    expected: state().expected,
    into: [token('first', 0), token('second', 1)],
  });
  return { f, unitId, words, segment, state, candidates, split };
}
function token(id: string, index: number) {
  const createdAt = '2026-10-01T00:00:00.000Z';
  return {
    id,
    type: 'token',
    label: id,
    domain: {
      form: { default: id },
      index,
      createdAt,
      updatedAt: createdAt,
      provenance: { actorType: 'human', method: 'manual', createdAt },
    },
  };
}
export const coverageScenarios = {
  'analysis.segmentWords|graph|desktop:call': (verify) => {
    const { f, unitId, words } = graph();

    const c = edit(
      f,
      { unitId },
      () => words().map((w) => w.form),
      ['ka-ra'],
      [f.a.scope],
      'analysis',
    );
    expect(verify(c.effect)).toBeDefined();
    c.check(() => f.call('analysis.segmentWords', c.effect.input));
  },
  'analysis.segmentMorphemes|graph|desktop:call': (verify) => {
    const { f, unitId, segment } = graph();
    segment();
    const c = edit(
      f,
      { unitId },
      () => f.call<{ form: string }[]>('analysis.listMorphemes', { unitId }).map((m) => m.form),
      ['ka', 'ra'],
      [f.a.scope],
      'analysis',
    );
    expect(verify(c.effect)).toBeDefined();
    c.check(() => f.call('analysis.segmentMorphemes', c.effect.input));
  },
  'analysis.apply|graph|desktop:call': (verify) => {
    const { f, unitId, words, segment, state } = graph();
    const nodeId = segment();
    const c = edit(
      f,
      {
        unitId,
        expected: state().expected,
        changes: [{ action: 'node.setField', nodeId, field: 'pos', value: 'v' }],
      },
      () => words()[0]?.pos,
      'v',
      [f.a.scope],
      'analysis',
    );
    expect(verify(c.effect)).toBeDefined();
    c.check(() => f.call('analysis.apply', c.effect.input));
  },
  'analysis.import|graph|desktop:call': (verify) => {
    const { f, unitId, words, segment, state } = graph();
    const id = segment();
    const c = edit(
      f,
      { unitId, expected: state().expected, nodes: [{ id, domain: { gloss: { zh: importedGloss } } }] },
      () => words()[0]?.gloss.zh,
      importedGloss,
      [f.a.scope],
      'analysis',
    );
    expect(verify(c.effect)).toBeDefined();
    c.check(() => f.call('analysis.import', c.effect.input));
  },
  'analysis.split|graph|desktop:call': (verify) => {
    const { f, unitId, words, segment, split, candidates } = graph();
    const id = segment();
    f.call('notes.create', {
      anchor: { kind: 'token', unitId, tokenId: id },
      content: { und: 'word note' },
    });
    f.call('lexicon.createLinkedEntry', { targetId: id, headword: 'Word', translation: 'First' });
    const read = () => [
      words().length,
      candidates().length,
      f
        .call<{ headword: string }[]>('lexicon.listTokenLinks', { unitId })
        .map((row) => row.headword),
      f.call<{ attachment: string }[]>('notes.list', { unitId }).map((row) => row.attachment),
    ];
    expect(read()).toEqual([1, 0, ['Word'], ['active']]);
    const c = edit(f, split(id), read, [2, 1, [], ['detached']], [f.a.scope], 'analysis');
    expect(verify(c.effect)).toBeDefined();
    c.check(() => f.call('analysis.split', c.effect.input));
  },
  'analysis.merge|graph|desktop:call': (verify) => {
    const { f, unitId, words, segment, split, state, candidates } = graph();
    f.call('analysis.split', split(segment()));
    const c = edit(
      f,
      {
        unitId,
        nodeIds: ['first', 'second'],
        into: token('merged', 0),
        expected: state().expected,
      },
      () => [words()[0]?.id, candidates().length],
      ['merged', 2],
      [f.a.scope],
      'analysis',
    );
    expect(verify(c.effect)).toBeDefined();
    c.check(() => f.call('analysis.merge', c.effect.input));
  },
  'analysis.restore|graph|desktop:call': (verify) => {
    const { f, words, segment, split, state, candidates } = graph();
    const id = segment();
    f.call('analysis.split', split(id));
    const c = edit(
      f,
      { candidateId: candidates()[0]!.id, expected: state().expected },
      () => [words()[0]?.id, candidates().length],
      [id, 2],
      [f.a.scope],
      'analysis',
    );
    expect(verify(c.effect)).toBeDefined();
    c.check(() => f.call('analysis.restore', c.effect.input));
  },
  'analysis.accept|graph|desktop:call': (verify) => {
    const { f, segment, state, candidates, words } = graph();
    segment();
    const input = state();
    const node = input.graph!.nodes[0]!;
    const { id: candidateId } = f.call<{ id: string }>('analysis.submit', {
      ...input,
      graph: { ...input.graph, nodes: [{ ...node, domain: { ...node.domain, pos: 'v' } }] },
    });
    const c = edit(
      f,
      { candidateId, expected: state().expected },
      () => [words()[0]?.pos, candidates()[0]?.status],
      ['v', 'accepted'],
      [f.a.scope],
      'analysis',
    );
    expect(verify(c.effect)).toBeDefined();
    c.check(() => f.call('analysis.accept', c.effect.input));
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
