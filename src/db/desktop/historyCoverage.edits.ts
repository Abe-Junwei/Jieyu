import { randomUUID } from 'node:crypto';
import type { MetadataSnapshot } from './metadataSnapshot';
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
  'manuscripts.metadata.update|title|desktop:call': (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      id = f.a.scope.slice(11);
    const get = () => f.call<MetadataSnapshot>('manuscripts.metadata.get', { id });
    const { revision, objectLanguages, workingLanguages, lifecycleGeneration } = get();
    const input = {
      id,
      expectedRevision: revision,
      expectedGeneration: lifecycleGeneration,
      operationId: 'rename',
      patch: {
        title: 'Renamed',
        description: ' Field notes ',
        objectLanguages,
        workingLanguages,
        newLanguages: [],
      },
    };
    const read = () => ({
      title: get().title,
      description: get().description,
      objectLanguages: get().objectLanguages,
      workingLanguages: get().workingLanguages,
    });
    expect(read().title).toEqual({ und: 'A' });
    const test = edit(f, 'metadata', input, read, {
      title: { und: input.patch.title },
      description: input.patch.description,
      objectLanguages,
      workingLanguages,
    });
    const result = verify(test.effect);
    const saved = test.capture();
    expect(f.call('manuscripts.metadata.update', input)).toEqual(result);
    expect(test.capture()).toEqual(saved);
    expect(() => f.call('manuscripts.metadata.update', { ...input, operationId: 'stale' })).toThrow(
      'revision conflict',
    );
    expect(test.capture().histories).toEqual(saved.histories);
    test.replay(endpoint);
  },
  'project.metadata.update|dialect|desktop:call': (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      id = f.projectScope.slice(8);
    const get = () => f.call<MetadataSnapshot>('project.metadata.get', { id });
    const { title, revision, objectLanguages, workingLanguages } = get();
    const member = objectLanguages[0]!;
    const patch = (dialect: string) => ({
      title: title.und,
      objectLanguages: [{ ...member, dialects: [dialect] }],
      workingLanguages,
      newLanguages: [],
    });
    f.call('project.metadata.update', {
      id,
      operationId: 'seed',
      expectedRevision: revision,
      patch: patch('North'),
    });
    const layers = [f.a.unit.layerId, f.b.unit.layerId];
    const layer = (id: string) =>
      f.call<{ baseline: unknown; metadata: { dialect: string } }>('layers.metadata.get', { id });
    for (const id of layers)
      f.call('layers.metadata.update', {
        id,
        operationId: 'bind-' + id,
        baseline: layer(id).baseline,
        patch: { dialect: 'North', varietyRole: 'object' },
      });
    const renames = [
      {
        role: 'object',
        languageId: member.languageId,
        field: 'dialect',
        from: 'North',
        to: 'Northern',
      },
    ];
    const next = patch('Northern');
    const { basis } = f.call<{ basis: string }>('metadata.varietyUses', {
      objectLanguages: next.objectLanguages,
      workingLanguages,
      renames,
    });
    const input = {
      id,
      operationId: 'rename',
      expectedRevision: get().revision,
      patch: {
        ...next,
        title: 'Updated',
        description: ' Project notes ',
        varietyBasis: basis,
        varietyRenames: renames,
      },
    };
    const read = () => ({
      title: get().title,
      description: get().description,
      objectLanguages: get().objectLanguages,
      dialects: layers.map((id) => layer(id).metadata.dialect),
    });
    const capture = () => captureCoverage(f.db, read(), f.snapshot().histories);
    const before = capture(),
      scopes = [f.projectScope, f.a.scope, f.b.scope];
    const value = {
      title: { und: input.patch.title },
      description: input.patch.description,
      objectLanguages: next.objectLanguages,
      dialects: ['Northern', 'Northern'],
    };
    const result = verify({
      input,
      sessionId: f.sessionId,
      db: f.db,
      capture,
      expected: { kind: 'metadata', value, operationId: input.operationId, scopes },
    });
    const after = capture();
    expect(f.call('project.metadata.update', input)).toEqual(result);
    expect(capture()).toEqual(after);
    expect(() => f.call('project.metadata.update', { ...input, operationId: 'stale' })).toThrow(
      'revision conflict',
    );
    const reopen = (expected: ReturnType<typeof read>) => {
      f.reopen();
      expect(read()).toEqual(expected);
    };
    if (endpoint === 'edit') return reopen(value);
    f.call('history.undo', f.request(f.a.scope, 'undo', 'undo'));
    expect(read()).toEqual(before.value);
    if (endpoint === 'undo') return reopen(before.value);
    f.call('history.redo', f.request(f.b.scope, 'redo', 'redo'));
    expect(read()).toEqual(value);
    if (endpoint === 'redo') return reopen(value);
    const scopeId = f.a.scope,
      frameId = f.state(scopeId).undo.at(-1)!.frameId;
    const jump = (target: string) =>
      f.call('history.jump', {
        scopeId,
        operationId: randomUUID(),
        target: { kind: 'after', frameId: target },
        epoch: f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', { scopeId })
          .epoch,
        revisions: Object.fromEntries(scopes.map((scope) => [scope, f.state(scope).revision])),
      });
    const back = before.histories[scopeId]!.undo.at(-1)!.frameId;
    for (const m of [f.c, f.b])
      f.call('units.setSkipProcessing', { unitId: m.unit.id, skip: true, operationId: m.scope });
    const blocked = capture();
    expect(jump(back)).toMatchObject({ status: 'blocked', frameId });
    expect(capture().histories).toEqual(blocked.histories);
    expect(read()).toEqual(value);
    f.call('history.undo', f.request(f.b.scope, 'undo', 'undo-b'));
    expect(jump(back)).toMatchObject({ moved: 1 });
    expect(read()).toEqual(before.value);
    expect(jump(frameId)).toMatchObject({ moved: 1 });
    expect(read()).toEqual(value);
    expect(jump(back)).toMatchObject({ moved: 1 });
    f.call('units.setSkipProcessing', f.input);
    for (const scope of scopes)
      expect(f.state(scope).redo.map((item) => item.frameId)).not.toContain(frameId);
    expect(f.state(f.c.scope)).toEqual(blocked.histories[f.c.scope]);
    reopen(before.value);
  },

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
