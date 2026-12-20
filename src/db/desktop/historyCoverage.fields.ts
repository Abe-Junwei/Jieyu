import type { HistoryScope } from './sessionHistory';
import type { CustomFieldMigrationPreview } from './customFieldMigration';
import { captureCoverage } from './historyCoverage.cases';
import { requireDefinition } from './customFields';
import { change } from './historyCoverage.layers';
import { readStoredFieldValue } from './customFields';
import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import type { CustomFieldDefinition } from './customFields';
import type { CustomReferencePage } from './customFieldReferences';
import { createSpeaker } from './speakers';

function field(targetType = 'unit', required = false) {
  const f = fixture();
  const definition = f.call<CustomFieldDefinition>('customFields.createDefinition', {
    targetType,
    name: { und: 'Code' },
    fieldType: 'text',
    required,
  });
  const unitId = f.a.unit.id,
    definitionId = definition.id,
    params = { definitionId, unitId },
    host = { targetType, targetId: f.a.scope.slice(11) };
  return { f, definition, definitionId, params, host };
}
function populated() {
  const ctx = field(),
    { f, params, definition } = ctx;
  for (const unit of [f.a.unit, f.b.unit])
    f.call('customFields.setUnitValue', {
      ...params,
      unitId: unit.id,
      value: 'A',
      expectedRevision: definition.revision,
    });
  const locations = [f.a.unit.id, f.b.unit.id]
    .sort()
    .map((targetId) => ({ targetType: 'unit', targetId }));
  return { ...ctx, locations };
}
const raw = { targetType: 'unit', name: { und: 'Example' }, fieldType: 'text' };
function option() {
  const f = fixture();
  const d = f.call<CustomFieldDefinition>('customFields.createDefinition', {
    ...raw,
    fieldType: 'select',
    options: [{ label: { und: 'One' } }],
  });
  return { f, d };
}
function definitionEdit<T>(
  f: ReturnType<typeof fixture>,
  params: object,
  read: () => T,
  value: T,
  scopes: HistoryScope[] = [f.projectScope],
) {
  const before = read(),
    operationId = 'field-definition',
    input = { ...params, operationId },
    capture = () => captureCoverage(f.db, read(), f.histories());
  expect(before).not.toEqual(value);
  return {
    effect: {
      input,
      capture,
      db: f.db,
      sessionId: f.sessionId,
      expected: { value, scopes, kind: 'fieldDefinition', operationId },
    },
    check(retry: () => unknown) {
      const saved = capture();
      retry();
      expect(capture()).toEqual(saved);
      f.call('history.undo', f.request(scopes.at(-1)!, 'undo', 'undo-definition'));
      expect(read()).toEqual(before);
      f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-definition'));
      expect(read()).toEqual(value);
      f.reopen();
      expect(read()).toEqual(value);
    },
  };
}
export const coverageScenarios = {
  'customFields.purgeDefinition|confirmed|desktop:call': (verify) => {
    const f = fixture(),
      create = { ...raw, operationId: 'create-private' };
    const { id: definitionId, revision } = f.call<CustomFieldDefinition>(
      'customFields.createDefinition',
      create,
    );
    const input = {
      definitionId,
      unitId: f.a.unit.id,
      value: 'private fact',
      expectedRevision: revision,
      operationId: 'private-value',
    };
    f.call('customFields.setUnitValue', input);
    f.call('customFields.setUnitValue', {
      ...input,
      unitId: f.b.unit.id,
      operationId: 'private-b',
    });
    f.call('history.undo', f.request(f.b.scope, 'undo', 'undo-b-value'));
    f.call('customFields.updateDefinition', {
      id: definitionId,
      expectedRevision: revision,
      name: { und: 'Changed' },
      operationId: 'private-name',
    });
    f.call('units.setSkipProcessing', {
      unitId: f.c.unit.id,
      skip: true,
      operationId: 'independent-field',
    });
    f.call('history.undo', f.request(f.c.scope, 'undo', 'independent-field-undo'));
    const preview = f.call<{ previewFingerprint: string }>('customFields.previewPurge', {
      definitionId,
    });
    const request = {
      definitionId,
      expectedRevision: revision,
      previewFingerprint: preview.previewFingerprint,
    };
    const before = f.histories();
    expect(() =>
      f.call('customFields.purgeDefinition', { ...request, previewFingerprint: 'stale' }),
    ).toThrow();
    expect(f.histories()).toEqual(before);
    const remaining = f.histories(),
      operations = new Set(['create-private', 'private-value', 'private-b', 'private-name']);
    for (const state of Object.values(remaining)) {
      const size = state.undo.length + state.redo.length;
      for (const stack of ['undo', 'redo'] as const)
        state[stack] = state[stack].filter(
          (frame) => !frame.operationIds.some((key) => operations.has(key)),
        );
      if (state.undo.length + state.redo.length !== size) state.revision++;
    }
    const capture = () =>
      captureCoverage(
        f.db,
        f.call<CustomFieldDefinition[]>('customFields.listDefinitions').length,
        f.histories(),
      );
    expect(
      verify({
        db: f.db,
        sessionId: f.sessionId,
        input: request,
        capture,
        remaining,
        expected: { ...f.expected, value: 0 },
      }),
    ).toBeUndefined();
    expect(() => f.call('customFields.createDefinition', create)).toThrow('operation id conflict');
    expect(
      f.db.prepare("SELECT 1 FROM edit_receipts WHERE instr(result_json,'private fact')>0").get(),
    ).toBeUndefined();
    expect(readStoredFieldValue(f.db, definitionId, 'unit', input.unitId)).toBeNull();
    f.call('history.redo', f.request(f.c.scope, 'redo', 'redo-c-after-purge'));
    f.reopen();
    expect(f.call('customFields.listDefinitions')).toEqual([]);
  },

  'customFields.createDefinition|new|desktop:call': (verify) => {
    const f = fixture(),
      list = () => f.call<CustomFieldDefinition[]>('customFields.listDefinitions');
    const c = definitionEdit(f, raw, () => list().length, 1);
    const created = verify(c.effect);
    expect(created).toMatchObject(raw);
    c.check(() => f.call('customFields.createDefinition', c.effect.input));
    expect(list()).toEqual([created]);
  },
  'customFields.importDefinition|create|desktop:call': (verify) => {
    const f = fixture(),
      list = () => f.call<CustomFieldDefinition[]>('customFields.listDefinitions');
    const c = definitionEdit(f, { mode: 'create', definition: raw }, () => list().length, 1);
    const created = verify(c.effect);
    expect(created).toMatchObject(raw);
    const before = f.histories();
    expect(f.call('customFields.importDefinition', { mode: 'reuse', definition: raw })).toEqual(
      created,
    );
    expect(f.histories()).toEqual(before);
    c.check(() => f.call('customFields.importDefinition', c.effect.input));
    expect(list()).toEqual([created]);
  },
  'customFields.updateDefinition|rename|desktop:call': (verify) => {
    const { f, definition: d } = field();
    const c = definitionEdit(
      f,
      { id: d.id, expectedRevision: d.revision, name: { und: 'Renamed' } },
      () => requireDefinition(f.db, d.id).name.und,
      'Renamed',
    );
    expect(verify(c.effect)).toMatchObject({ id: d.id, name: { und: 'Renamed' } });
    c.check(() => f.call('customFields.updateDefinition', c.effect.input));
  },
  'customFields.addOption|select|desktop:call': (verify) => {
    const { f, d } = option();
    const c = definitionEdit(
      f,
      { definitionId: d.id, expectedRevision: d.revision, label: { und: 'Two' } },
      () => requireDefinition(f.db, d.id).options.length,
      2,
    );
    const result = verify(c.effect) as CustomFieldDefinition;
    expect(result.options).toHaveLength(2);
    c.check(() => f.call('customFields.addOption', c.effect.input));
    expect(requireDefinition(f.db, d.id).options).toEqual(result.options);
  },
  'customFields.updateOptionLabel|select|desktop:call': (verify) => {
    const { f, d } = option();
    const c = definitionEdit(
      f,
      {
        definitionId: d.id,
        optionId: d.options[0]!.id,
        expectedRevision: d.revision,
        label: { und: 'New' },
      },
      () => requireDefinition(f.db, d.id).options[0]!.label.und,
      'New',
    );
    expect(verify(c.effect)).toMatchObject({
      options: [{ id: d.options[0]!.id, label: { und: 'New' } }],
    });
    c.check(() => f.call('customFields.updateOptionLabel', c.effect.input));
  },
  'customFields.migrateDefinition|twoManuscripts|desktop:call': (verify) => {
    const { f, definitionId, definition, locations } = populated();
    const preview = f.call<CustomFieldMigrationPreview>('customFields.previewMigration', {
      definitionId,
    });
    const conversions = preview.current.map((loc) => ({ ...loc, definitionId, value: 42 }));
    const input = {
      definitionId,
      expectedRevision: definition.revision,
      definition: { fieldType: 'number' },
      conversions,
    };
    const read = () => [
      requireDefinition(f.db, definitionId).fieldType,
      ...locations.map((loc) =>
        readStoredFieldValue(f.db, definitionId, loc.targetType, loc.targetId),
      ),
    ];
    const c = definitionEdit(
      f,
      input,
      read,
      ['number', 42, 42],
      [f.projectScope, f.a.scope, f.b.scope],
    );
    expect(verify(c.effect)).toMatchObject({ fieldType: 'number' });
    c.check(() => f.call('customFields.migrateDefinition', c.effect.input));
    expect(() => f.call('customFields.migrateDefinition', input)).toThrow();
  },

  'customFields.setUnitValue|unit|desktop:call': (verify) => {
    const { f, definition, definitionId, params } = field('unit');
    const key = params;
    const input = { ...key, value: 'value', expectedRevision: definition.revision };
    const c = change(
      f,
      input,
      () => readStoredFieldValue(f.db, definitionId, 'unit', params.unitId),
      'value',
      'fieldValue',
    );
    expect(verify(c.effect)).toMatchObject({ definitionId, value: 'value' });
    c.replay(() => f.call('customFields.setUnitValue', c.effect.input));
  },
  'customFields.removeUnitValue|unit|desktop:call': (verify) => {
    const { f, definition, definitionId, params } = field('unit');
    const key = params;
    const input = { ...key, value: 'value', expectedRevision: definition.revision };
    f.call('customFields.setUnitValue', input);
    const c = change(
      f,
      key,
      () => readStoredFieldValue(f.db, definitionId, 'unit', params.unitId),
      null,
      'fieldValue',
    );
    expect(verify(c.effect)).toBeUndefined();
    c.replay(() => f.call('customFields.removeUnitValue', c.effect.input));
  },
  'customFields.setValue|manuscript|desktop:call': (verify) => {
    const { f, definition, definitionId, host } = field('manuscript');
    const key = { ...host, definitionId };
    const input = { ...key, value: 'value', expectedRevision: definition.revision };
    const c = change(
      f,
      input,
      () => readStoredFieldValue(f.db, definitionId, 'manuscript', host.targetId),
      'value',
      'fieldValue',
    );
    expect(verify(c.effect)).toMatchObject({ definitionId, value: 'value' });
    c.replay(() => f.call('customFields.setValue', c.effect.input));
  },
  'customFields.removeValue|manuscript|desktop:call': (verify) => {
    const { f, definition, definitionId, host } = field('manuscript');
    const key = { ...host, definitionId };
    const input = { ...key, value: 'value', expectedRevision: definition.revision };
    f.call('customFields.setValue', input);
    const c = change(
      f,
      key,
      () => readStoredFieldValue(f.db, definitionId, 'manuscript', host.targetId),
      null,
      'fieldValue',
    );
    expect(verify(c.effect)).toBeUndefined();
    c.replay(() => f.call('customFields.removeValue', c.effect.input));
  },

  'customFields.previewUnitValue|unit|desktop:call': (verify) => {
    const { f, params, definition } = field();
    expect(verify(readEffect(f, { ...params, value: 'A' }))).toEqual({
      ...params,
      revision: definition.revision,
    });
    expect(f.call('customFields.locateValues', { definitionId: definition.id })).toEqual([]);
  },
  'customFields.previewValue|manuscript|desktop:call': (verify) => {
    const { f, host, definitionId, definition } = field('manuscript');
    expect(verify(readEffect(f, { ...host, definitionId, value: 'A' }))).toEqual({
      ...host,
      definitionId,
      revision: definition.revision,
    });
    expect(f.call('customFields.locateValues', { definitionId })).toEqual([]);
  },
  'customFields.missingUnitFields|required|desktop:call': (verify) => {
    const { f, params, definitionId, definition } = field('unit', true);
    expect(verify(readEffect(f, { unitId: params.unitId }))).toContain(definitionId);
    f.call('customFields.setUnitValue', {
      ...params,
      value: 'A',
      expectedRevision: definition.revision,
    });
    expect(f.call('customFields.missingUnitFields', { unitId: params.unitId })).not.toContain(
      definitionId,
    );
  },
  'customFields.missingFields|required|desktop:call': (verify) => {
    const { f, host, definitionId, definition } = field('manuscript', true);
    expect(verify(readEffect(f, host))).toContain(definitionId);
    f.call('customFields.setValue', {
      ...host,
      definitionId,
      value: 'A',
      expectedRevision: definition.revision,
    });
    expect(f.call('customFields.missingFields', host)).not.toContain(definitionId);
  },
  'customFields.listDefinitions|stored|desktop:call': (verify) => {
    const { f, definition, definitionId } = field();
    expect(verify(readEffect(f))).toContainEqual(definition);
    expect(f.call('customFields.locateValues', { definitionId })).toEqual([]);
  },
  'customFields.locateValues|shared|desktop:call': (verify) => {
    const { f, definitionId, locations } = populated();
    expect(verify(readEffect(f, { definitionId }))).toEqual(locations);
    expect(f.call('customFields.listDefinitions')).toHaveLength(1);
  },
  'customFields.previewMigration|shared|desktop:call': (verify) => {
    const { f, definitionId, locations, definition } = populated();
    expect(verify(readEffect(f, { definitionId }))).toMatchObject({
      revision: definition.revision,
      current: locations,
      history: [],
    });
    expect(f.call('customFields.locateValues', { definitionId })).toEqual(locations);
  },
  'customFields.previewPurge|shared|desktop:call': (verify) => {
    const { f, definitionId, locations, definition } = populated();
    expect(verify(readEffect(f, { definitionId }))).toMatchObject({
      definitionId,
      revision: definition.revision,
      current: locations,
      history: [],
      previewFingerprint: expect.any(String),
    });
    expect(f.call('customFields.locateValues', { definitionId })).toEqual(locations);
  },
  'customFields.searchReferences|paged|desktop:call': (verify) => {
    const f = fixture(),
      { id: definitionId } = f.call<CustomFieldDefinition>('customFields.createDefinition', {
        targetType: 'manuscript',
        name: { und: 'Ref' },
        fieldType: 'ref',
        cardinality: 'one',
        targetTypes: ['speaker'],
      });
    const ids = Array.from(
      { length: 53 },
      (_, i) => createSpeaker(f.db, { name: 'Speaker ' + i }).id,
    ).sort();
    const input = { definitionId, query: 'Speaker', offset: 0 };
    const page = verify(readEffect(f, input)) as CustomReferencePage;
    expect(page.next).toBe(50);
    const rest = f.call<CustomReferencePage>('customFields.searchReferences', {
      ...input,
      offset: page.next,
    });
    expect(rest.next).toBeNull();
    expect([...page.entries, ...rest.entries].map((row) => row.ref.targetId)).toEqual(ids);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
