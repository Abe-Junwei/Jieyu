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
export const coverageScenarios = {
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
