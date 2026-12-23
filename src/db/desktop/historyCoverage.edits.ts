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
  'project.metadata.update|detach|desktop:call': (verify, endpoint: Endpoint = 'redo') => {
    const f = fixture();
    const id = f.projectScope.slice(8),
      manuscriptId = f.a.scope.slice(11),
      layerId = f.a.unit.layerId;
    const project = () => f.call<MetadataSnapshot>('project.metadata.get', { id });
    const manuscript = () =>
      f.call<MetadataSnapshot>('manuscripts.metadata.get', { id: manuscriptId });
    const layer = () =>
      f.call<import('./layerMetadata').LayerMetadataView>('layers.metadata.get', { id: layerId });
    const { objectLanguages, workingLanguages, revision } = project();
    const languageId = 'dialect';
    const members = [...objectLanguages, { languageId, orthographyId: null }];
    f.call('project.metadata.update', {
      id,
      operationId: 'add-language',
      expectedRevision: revision,
      patch: {
        objectLanguages: members,
        workingLanguages,
        newLanguages: [
          {
            draftId: languageId,
            definition: { name: { und: 'Dialect' }, sourceType: 'user-custom' },
          },
        ],
      },
    });
    f.call('manuscripts.metadata.update', {
      id: manuscriptId,
      expectedRevision: manuscript().revision,
      expectedGeneration: manuscript().lifecycleGeneration,
      operationId: 'include-language',
      patch: { objectLanguages: members, workingLanguages, newLanguages: [] },
    });
    f.call('layers.metadata.update', {
      id: layerId,
      baseline: layer().baseline,
      operationId: 'add-member',
      patch: { languages: members },
    });
    const preview = f.call<import('./languageRemoval').LanguageRemoval[]>(
      'metadata.languageRemoval',
      { ids: [languageId] },
    )[0]!;
    expect(preview.uses.map((use) => use.kind)).toEqual(['manuscript', 'layer']);
    const input = {
      id,
      operationId: 'detach-language',
      expectedRevision: project().revision,
      patch: {
        objectLanguages,
        workingLanguages,
        newLanguages: [],
        removeLanguages: [{ id: languageId, expectedRevision: 0, confirmation: preview.token }],
      },
    };
    const read = () => ({
      present: f.call('catalog.getLanguage', { id: languageId }) !== null,
      project: project().objectLanguages,
      manuscript: manuscript().objectLanguages,
      layer: layer().members,
      text: f.call<Unit>('units.get', { id: f.a.unit.id }).text,
    });
    const capture = () => captureCoverage(f.db, read(), f.histories());
    const before = read();
    expect(before).toEqual({
      present: true,
      project: members,
      manuscript: members,
      layer: members,
      text: 'A',
    });
    const value = {
      present: false,
      project: objectLanguages,
      manuscript: objectLanguages,
      layer: objectLanguages,
      text: 'A',
    };
    const result = verify({
      input,
      db: f.db,
      sessionId: f.sessionId,
      capture,
      expected: {
        value,
        kind: 'metadata',
        operationId: input.operationId,
        scopes: [f.projectScope, f.a.scope],
      },
    });
    const after = capture();
    expect(f.call('project.metadata.update', input)).toEqual(result);
    expect(capture()).toEqual(after);
    if (endpoint !== 'edit') {
      f.call('history.undo', f.request(f.projectScope, 'undo', 'restore'));
      expect(read()).toEqual(before);
      if (endpoint !== 'undo') {
        f.call('history.redo', f.request(f.a.scope, 'redo', 'detach-again'));
        expect(read()).toEqual(value);
      }
    }
    f.reopen();
    expect(read()).toEqual(endpoint === 'undo' ? before : value);
  },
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
  'project.metadata.update|membership|desktop:call': (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      id = f.projectScope.slice(8);
    const get = () => f.call<MetadataSnapshot>('project.metadata.get', { id });
    const { objectLanguages, workingLanguages, revision } = get();
    const member = f.call<{ id: string }>('catalog.ensureProjectDefinition', {
      id: 'north',
      name: { und: 'North' },
      sourceType: 'user-custom',
    });
    const retired = f.call<{ id: string }>('catalog.ensureProjectDefinition', {
      id: 'retired',
      name: { und: 'Retired' },
      sourceType: 'user-custom',
    });
    const language = (id: string) =>
      f.call<import('./catalog').ProjectLanguage | null>('catalog.getLanguage', { id });
    const next = {
      objectLanguages: [...objectLanguages, { languageId: member.id, orthographyId: null }],
      workingLanguages,
      newLanguages: [],
    };
    const seeded = {
      languageId: objectLanguages[0]!.languageId,
      mode: 'path' as const,
      customValue: null,
    };
    f.call('project.metadata.update', {
      id,
      operationId: 'seed',
      expectedRevision: revision,
      patch: {
        ...next,
        objectLanguages,
        title: 'Seed',
        languageDisplays: [seeded],
      },
    });
    const languageDisplays = [
      { languageId: member.id, mode: 'custom' as const, customValue: 'Northern speech' },
    ];
    const input = {
      id,
      operationId: 'rename',
      expectedRevision: get().revision,
      patch: {
        ...next,
        languageProfile: {
          id: member.id,
          expectedRevision: language(member.id)!.revision,
          change: { action: 'profile', fields: { family: 'Family' } },
        },
        removeLanguages: [{ id: retired.id, expectedRevision: language(retired.id)!.revision }],
        title: 'Updated',
        description: ' Project notes ',
        languageDisplays,
      },
    };
    const read = () => ({
      languageDisplays: get().languageDisplays,
      family: language(member.id)?.profile?.fields.family,
      retired: language(retired.id)?.id ?? null,
      title: get().title,
      description: get().description,
      objectLanguages: get().objectLanguages,
    });
    const capture = () => captureCoverage(f.db, read(), f.snapshot().histories);
    const before = capture(),
      scopes = [f.projectScope];
    const value = {
      languageDisplays: [...languageDisplays, seeded].sort((a, b) =>
        a.languageId < b.languageId ? -1 : 1,
      ),
      family: 'Family',
      retired: null,
      title: { und: input.patch.title },
      description: input.patch.description,
      objectLanguages: next.objectLanguages,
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
    f.call('history.undo', f.request(f.projectScope, 'undo', 'undo'));
    expect(read()).toEqual(before.value);
    if (endpoint === 'undo') return reopen(before.value);
    f.call('history.redo', f.request(f.projectScope, 'redo', 'redo'));
    expect(read()).toEqual(value);
    if (endpoint === 'redo') return reopen(value);
    const scopeId = f.projectScope,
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
    f.db.exec('UPDATE project SET metadata_revision=metadata_revision+1');
    const blocked = capture();
    expect(jump(back)).toMatchObject({ status: 'blocked', frameId });
    expect(capture().histories).toEqual(blocked.histories);
    expect(read()).toEqual(value);
    f.db.exec('UPDATE project SET metadata_revision=metadata_revision-1');
    expect(jump(back)).toMatchObject({ moved: 1 });
    expect(read()).toEqual(before.value);
    expect(jump(frameId)).toMatchObject({ moved: 1 });
    expect(read()).toEqual(value);
    expect(jump(back)).toMatchObject({ moved: 1 });
    f.call('catalog.updateLanguage', {
      id: member.id,
      locale: 'und',
      value: 'Northern',
      operationId: 'rename-node',
    });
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
  'units.record.update|grammar|desktop:call': (verify, endpoint: Endpoint = 'jump') => {
    const f = fixture(),
      target = { unitId: f.a.unit.id, textLayerId: f.a.unit.layerId };
    const record = () => f.call<{ ungrammatical: boolean }>('units.record.get', target);
    const input = {
      ...target,
      operationId: 'listener',
      baseline: record(),
      patch: { ungrammatical: true },
    };
    expect(input.baseline.ungrammatical).toBe(false);
    const test = edit(f, 'unitRecord', input, () => record().ungrammatical, true);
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
