import { expect } from 'vitest';
import { fixture, linkSharedAsset } from './historyCoverage.fixture';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import { ensureProjectLanguage } from './catalog';
import * as history from './sessionHistory';
import type { readHistorySummary } from './historyJump';
import type { MetadataSnapshot } from './metadataSnapshot';
import type { UnitTextBasis } from './unitTextIdentity';
import type { Unit } from './units';

export function readEffect(f: ReturnType<typeof fixture>, input: unknown = {}) {
  return {
    db: f.db,
    sessionId: f.sessionId,
    input,
    capture: f.snapshot,
    expected: { ...f.expected, value: false },
  };
}

const languageId = 'synthetic-fixture-language';
const roles = {
  objectLanguages: [{ languageId, orthographyId: null }],
  workingLanguages: [{ languageId, orthographyId: null }],
};

export const coverageScenarios = {
  'metadata.languageUses|layer|desktop:call': (verify) => {
    const f = fixture();
    const replacement = ensureProjectLanguage(f.db, {
      id: 'replacement',
      name: { und: 'Replacement' },
      sourceType: 'user-custom',
    });
    const input = {
      kind: 'manuscript',
      id: f.a.scope.slice(11),
      objectLanguages: [{ languageId: replacement.id, orthographyId: null }],
      workingLanguages: roles.workingLanguages,
    };
    expect(verify(readEffect(f, input))).toEqual([
      { role: 'object', languageId, manuscriptTitle: { und: 'A' }, layerName: { und: 'Text' } },
    ]);
    expect(
      f.call('metadata.languageUses', {
        ...input,
        objectLanguages: roles.objectLanguages,
        workingLanguages: input.objectLanguages,
      }),
    ).toEqual([]);
    expect(
      f.call('metadata.languageUses', { ...input, kind: 'project', id: f.projectScope.slice(8) }),
    ).toMatchObject([{ role: 'object', languageId, layerName: null }]);
  },
  'metadata.varietyUses|rename|desktop:call': (verify) => {
    const f = fixture();
    const id = f.a.unit.layerId;
    const input = {
      ...roles,
      objectLanguages: [{ languageId, orthographyId: null, dialects: ['Northern'] }],
      renames: [{ role: 'object', languageId, field: 'dialect', from: 'North', to: 'Northern' }],
    };
    const empty = f.call<{ basis: string; uses: unknown[] }>('metadata.varietyUses', input);
    expect(empty.uses).toEqual([]);
    const projectId = f.projectScope.slice(8);
    const current = f.call<MetadataSnapshot>('project.metadata.get', { id: projectId });
    f.call('project.metadata.update', {
      id: projectId,
      expectedRevision: current.revision,
      operationId: 'add-north',
      patch: {
        title: current.title.und,
        ...roles,
        objectLanguages: [{ languageId, orthographyId: null, dialects: ['North'] }],
        newLanguages: [],
      },
    });
    const { baseline } = f.call<{ baseline: unknown }>('layers.metadata.get', { id });
    f.call('layers.metadata.update', {
      id,
      baseline,
      operationId: 'bind',
      patch: { dialect: 'North', varietyRole: 'object' },
    });
    const impact = verify(readEffect(f, input)) as { basis: string; uses: unknown[] };
    expect(impact.uses).toMatchObject([{ id, name: 'North', replacement: 'Northern' }]);
    expect(impact.basis).not.toBe(empty.basis);
    expect(f.call('metadata.varietyUses', input)).toEqual(impact);
  },
  'project.metadata.get|fields|desktop:call': (verify) => {
    const f = fixture(),
      id = f.projectScope.slice(8);
    const field = f.call<{ id: string; revision: number }>('customFields.createDefinition', {
      targetType: 'project',
      name: { und: 'Location' },
      fieldType: 'text',
    });
    f.call('customFields.setValue', {
      targetType: 'project',
      targetId: id,
      definitionId: field.id,
      expectedRevision: field.revision,
      value: 'Site',
    });
    expect(verify(readEffect(f, { id }))).toMatchObject({
      kind: 'project',
      id,
      title: { und: 'Existing project edit' },
      ...roles,
      fieldValues: { [field.id]: 'Site' },
      definitionRevisions: { [field.id]: field.revision },
    });
  },
  'manuscripts.metadata.get|switch|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.scope.slice(11);
    const first = verify(readEffect(f, { id }));
    expect(first).toMatchObject({
      kind: 'manuscript',
      id,
      title: { und: 'A' },
      ...roles,
      fieldValues: {},
    });
    expect(f.call('manuscripts.metadata.get', { id: f.b.scope.slice(11) })).toMatchObject({
      title: { und: 'B' },
    });
    expect(f.call('manuscripts.metadata.get', { id })).toEqual(first);
  },
  'project.get|identity|desktop:call': (verify) => {
    const f = fixture();
    const identity = verify(readEffect(f));
    expect(identity).toMatchObject({
      id: f.projectScope.slice(8),
      title: { und: 'Existing project edit' },
    });
    f.reopen();
    expect(f.call('project.get')).toEqual(identity);
  },
  'project.location|folder|desktop:call': (verify) => {
    const f = fixture();
    expect(verify(readEffect(f))).toBe(f.folder);
    f.reopen();
    expect(f.call('project.location')).toBe(f.folder);
  },
  'project.overview|manuscripts|desktop:call': (verify) => {
    const f = fixture();
    const result = verify(readEffect(f)) as import('./projectOverview').ProjectOverview;
    expect(result.project).toMatchObject({
      id: f.projectScope.slice(8),
      title: { und: 'Existing project edit' },
      languages: { object: [{ languageId }], working: [{ languageId }] },
    });
    expect(result.manuscripts.map((m) => m.id).sort()).toEqual(
      [f.a, f.b, f.c].map((m) => m.scope.slice(11)).sort(),
    );
    expect(f.call('project.overview')).toEqual(result);
  },
  'history.state|shared|desktop:call': (verify) => {
    const f = fixture();
    linkSharedAsset(f);
    const frame = f.state(f.projectScope).undo.at(-1)!;
    expect(frame.scopeIds.slice().sort()).toEqual([f.projectScope, f.a.scope, f.b.scope].sort());
    const state = verify(readEffect(f, { scopeId: f.a.scope })) as ReturnType<
      typeof history.historyState
    >;
    expect(state.undo.at(-1)).toEqual(frame);
    expect(f.state(f.b.scope).undo.at(-1)).toEqual(frame);
    f.reopen();
    expect(f.call('history.state', { scopeId: f.a.scope })).toEqual({
      scopeId: f.a.scope,
      revision: 0,
      undo: [],
      redo: [],
    });
    expect(history.readCommittedHistory().books.get(f.sessionId)?.size ?? 0).toBe(0);
  },
  'history.readSummary|shared|desktop:call': (verify) => {
    const f = fixture();
    linkSharedAsset(f);
    const frame = f.state(f.projectScope).undo.at(-1)!;
    const result = verify(readEffect(f, { scopeId: f.projectScope })) as ReturnType<
      typeof readHistorySummary
    >;
    expect(result.current).toBe(frame.frameId);
    expect(result.rows.at(-1)).toMatchObject({ frameId: frame.frameId, scopeIds: frame.scopeIds });
    expect(result.revisions).toEqual(
      Object.fromEntries(
        [f.projectScope, f.a.scope, f.b.scope].map((scope) => [scope, f.state(scope).revision]),
      ),
    );
    f.reopen();
    expect(f.call('history.readSummary', { scopeId: f.projectScope })).toMatchObject({
      rows: [],
      current: null,
      revisions: { [f.projectScope]: 0 },
    });
    expect(history.readCommittedHistory().books.get(f.sessionId)?.size ?? 0).toBe(0);
  },
  'units.list|layer|desktop:call': (verify) => {
    const f = fixture();
    expect(verify(readEffect(f, { layerId: f.a.unit.layerId }))).toMatchObject([
      { id: f.a.unit.id, text: 'A' },
    ]);
    expect(f.call('units.list', { layerId: 'absent' })).toEqual([]);
  },
  'units.record.get|addressee|desktop:call': (verify) => {
    const f = fixture(),
      target = { unitId: f.a.unit.id, textLayerId: f.a.unit.layerId };
    const baseline = f.call('units.record.get', target);
    expect(baseline).toMatchObject({ addressee: null });
    f.call('units.record.update', {
      ...target,
      baseline,
      patch: { addressee: 'Listener' },
      operationId: 'listener',
    });
    expect(verify(readEffect(f, target))).toMatchObject({
      textId: f.a.unit.textId,
      addressee: 'Listener',
    });
  },
  'units.language.get|ranges|desktop:call': (verify) => {
    const f = fixture(),
      target = { unitId: f.a.unit.id, textLayerId: f.a.unit.layerId };
    const basis = f.call('units.prepareTextEdit', target);
    expect(verify(readEffect(f, target))).toEqual({ basis, defaultId: languageId, ranges: [] });
    expect(() => f.call('units.language.get', { ...target, unitId: 'absent' })).toThrow();
  },
  'units.readTextDraft|draft|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    expect(f.call('units.readTextDraft', { unitId })).toBeNull();
    const basis = f.call<UnitTextBasis>('units.prepareTextEdit', { unitId });
    f.call('units.putTextDraft', { unitId, ...basis, rawInput: 'unfinished' });
    f.reopen();
    expect(verify(readEffect(f, { unitId }))).toMatchObject({
      unitId,
      baseBody: 'A',
      rawInput: 'unfinished',
    });
  },
  'units.readTimeDraft|draft|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    expect(f.call('units.readTimeDraft', { unitId })).toEqual([]);
    const draft = { unitId, edge: 'end', baseMs: 1000, rawInput: '00:00:01.', issue: null };
    f.call('units.putTimeDraft', draft);
    f.reopen();
    expect(verify(readEffect(f, { unitId }))).toMatchObject([{ ...draft, currentMs: 1000 }]);
  },
  'units.inspectTextSave|receipt|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    const input = {
      unitId,
      text: 'Saved',
      operationId: 'save',
      draftBasis: f.call('units.prepareTextEdit', { unitId }),
    };
    expect(f.call('units.inspectTextSave', input)).toBe('not-submitted');
    f.call('units.updateText', input);
    f.reopen();
    expect(verify(readEffect(f, input))).toBe('committed');
    expect(f.call('units.inspectTextSave', { ...input, text: 'Different' })).toBe('conflict');
  },
  'units.inspectEdit|receipt|desktop:call': (verify) => {
    const f = fixture();
    const payload = { ...f.input, skip: false };
    const input = { operationId: payload.operationId, kind: 'skip', payload };
    expect(f.call('units.inspectEdit', input)).toEqual({ status: 'not-submitted' });
    f.call('units.setSkipProcessing', payload);
    expect(verify(readEffect(f, input))).toMatchObject({
      status: 'committed',
      result: { id: payload.unitId, skipProcessing: false },
    });
    expect(f.call('units.inspectEdit', { ...input, payload: f.input })).toEqual({
      status: 'conflict',
    });
  },
  'units.previewViewEdit|restricted|desktop:call': (verify) => {
    const f = fixture(),
      scope = { kind: 'units', manuscriptId: f.a.scope.slice(11), unitIds: [f.a.unit.id] };
    const input = { method: 'units.setSkipProcessing', input: f.input, scope };
    const preview = verify(readEffect(f, input));
    expect(preview).toMatchObject({
      viewScope: scope,
      expectedAffectedUnitIds: scope.unitIds,
      viewBasis: expect.any(String),
    });
    expect(f.call('units.previewViewEdit', input)).toEqual(preview);
    const hidden = f.call<Unit>('units.create', {
      layerId: f.a.unit.layerId,
      startMs: 1000,
      endMs: 2000,
      text: 'Hidden',
    });
    const edit = { ...f.input, unitId: hidden.id };
    const guard = f.call<Record<string, unknown>>('units.previewViewEdit', {
      ...input,
      input: edit,
    });
    const before = f.snapshot();
    expect(() => f.call('units.setSkipProcessing', { ...edit, ...guard })).toThrow(
      'view excludes hidden unit',
    );
    expect(f.snapshot().histories).toEqual(before.histories);
    expect(f.call<Unit>('units.get', { id: hidden.id }).skipProcessing).toBe(false);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
