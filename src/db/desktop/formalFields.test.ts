import { expect, it } from 'vitest';
import { createDefinition, type CustomFieldDefinition } from './customFields';
import type { CustomReferencePage } from './customFieldReferences';
import type { BatchRead } from './fieldworkBatchTypes';
import { formalFields } from './formalFields';
import { InvalidReadScope } from './formalRead';
import { fixture, linkSharedAsset } from './historyCoverage.fixture';
import { closeDesktopSession } from './projectSession';
import { withReadOnlyProject } from './readOnlyProject';

it('matches active desktop selections and stored field values after reopening without private fields', () => {
  const f = fixture();
  const ids = [f.b.scope.slice(11), f.a.scope.slice(11)];
  const targetId = f.a.scope.slice(11);
  const number = createDefinition(f.db, {
    targetType: 'manuscript',
    name: { und: 'Count' },
    fieldType: 'number',
  });
  const text = createDefinition(f.db, {
    targetType: 'manuscript',
    name: { und: 'Memo' },
    fieldType: 'text',
    helpText: { und: 'private-help' },
  });
  createDefinition(f.db, {
    targetType: 'lexeme',
    name: { und: 'private-future' },
    fieldType: 'boolean',
  });
  for (const [def, value] of [
    [number, 42],
    [text, 'private-memo'],
  ] as const) {
    f.call('customFields.setValue', {
      targetType: 'manuscript',
      targetId,
      definitionId: def.id,
      expectedRevision: def.revision,
      value,
    });
  }
  f.reopen();
  const batch = f.call<BatchRead>('fieldwork.read', {
    projectId: f.projectScope.slice(8),
    kind: 'manuscript',
    ids,
  });
  const desktop = f.call<CustomFieldDefinition[]>('customFields.listDefinitions');
  expect(desktop.map((d) => d.id)).toContain(number.id);
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db) => {
    const fields = formalFields(db, 'customFields.listDefinitions', {});
    expect(fields.map((d) => 'id' in d && d.id)).toEqual([number.id, text.id]);
    const rows = formalFields(db, 'fieldwork.read', { kind: 'manuscript', ids: ids.join(',') });
    expect(rows.map((r) => 'id' in r && r.id)).toEqual(batch.targets.map((t) => t.id));
    for (const t of batch.targets) {
      expect(rows).toContainEqual(
        expect.objectContaining({
          id: t.id,
          relations: t.relations,
          revision: t.expectedRevision,
          lifecycleGeneration: t.expectedGeneration,
          fieldValues:
            t.id === targetId
              ? [{ definitionId: number.id, definitionRevision: number.revision, value: 42 }]
              : [],
        }),
      );
    }
    expect(JSON.stringify([fields, rows])).not.toContain('private-');
  });
});
it('projects public dates without coordinates or location and denies protected assets as a whole', () => {
  const f = fixture();
  const { assetId, get } = linkSharedAsset(f);
  const { asset } = get();
  f.call('assets.patch', {
    assetId,
    assetExpectedRevision: asset.metadata_revision,
    assetExpectedGeneration: asset.lifecycle_generation,
    operationId: 'set-location',
    patch: {
      locationText: 'private-site',
      coordinates: { latitude: 31.123, longitude: 104.567 },
      capturePeriod: { startDate: { value: '2024', precision: 'year' } },
    },
  });
  f.reopen();
  const args = { kind: 'asset', ids: assetId };
  const rows = formalFields(f.db, 'fieldwork.read', args);
  expect(rows).toMatchObject([
    {
      id: assetId,
      capture: {
        hasCoordinates: true,
        hasLocationText: true,
        capturePeriod: { start: { date: { value: '2024' } } },
      },
    },
  ]);
  expect(JSON.stringify(rows)).not.toMatch(/private-site|31\.123|104\.567/);
  f.db
    .prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')")
    .run(assetId);
  expect(() => formalFields(f.db, 'fieldwork.read', args)).toThrow(InvalidReadScope);
});
it('follows the complete desktop reference search, excluding protected and future sources', () => {
  const f = fixture();
  const def = createDefinition(f.db, {
    targetType: 'manuscript',
    name: { und: 'Who' },
    fieldType: 'ref',
    targetTypes: ['speaker', 'message', 'lexeme'],
    cardinality: 'one',
  });
  for (let i = 0; i < 52; i++)
    f.call('speakers.create', { operationId: 'speaker-' + i, name: 'Synthetic ' + i });
  const params = { definitionId: def.id, query: 'Synthetic' };
  const page = (offset: number) =>
    f.call<CustomReferencePage>('customFields.searchReferences', { ...params, offset });
  const first = page(0);
  expect(first.next).toBe(50);
  const expected = [...first.entries, ...page(50).entries].map((row) => ({
    ...row,
    definitionRevision: def.revision,
  }));
  const results = formalFields(f.db, 'customFields.searchReferences', params);
  expect(results).toEqual(expected);
  expect(results).toHaveLength(52);
  const hidden = createDefinition(f.db, {
    targetType: 'manuscript',
    name: { und: 'Hidden' },
    fieldType: 'ref',
    targetTypes: ['message'],
    cardinality: 'one',
  });
  expect(() =>
    formalFields(f.db, 'customFields.searchReferences', { definitionId: hidden.id }),
  ).toThrow(InvalidReadScope);
});
it('fails closed for unknown fields, invalid selections and missing or retired targets', () => {
  const f = fixture();
  const id = f.a.scope.slice(11);
  const reject = (args: Record<string, string>) =>
    expect(() => formalFields(f.db, 'fieldwork.read', args)).toThrow(InvalidReadScope);
  reject({ kind: 'asset', ids: id });
  reject({ kind: 'manuscript', ids: id + ',missing' });
  reject({ kind: 'manuscript', ids: id + ', ' });
  reject({ kind: 'manuscript', ids: id, table: 'messages' });
  reject({ kind: 'message', ids: id });
  f.db
    .prepare("UPDATE manuscripts SET deleted_at='2026-01-01',retain_until='2026-02-01' WHERE id=?")
    .run(id);
  reject({ kind: 'manuscript', ids: id });
  expect(() =>
    formalFields(f.db, 'customFields.searchReferences', { definitionId: 'missing' }),
  ).toThrow(InvalidReadScope);
  expect(() => formalFields(f.db, 'customFields.listDefinitions', { host: 'all' })).toThrow(
    InvalidReadScope,
  );
});

it('omits a stored reference when its manuscript is no longer active', () => {
  const f = fixture();
  const targetId = f.a.scope.slice(11);
  const ref = { targetType: 'manuscript', targetId: f.b.scope.slice(11) };
  const definition = createDefinition(f.db, {
    targetType: 'manuscript',
    fieldType: 'ref',
    name: { und: 'Reference' },
    cardinality: 'one',
    targetTypes: ['manuscript'],
  });
  f.call('customFields.setValue', {
    targetType: 'manuscript',
    targetId,
    definitionId: definition.id,
    expectedRevision: definition.revision,
    value: ref,
  });
  const read = () => formalFields(f.db, 'fieldwork.read', { kind: 'manuscript', ids: targetId });
  expect(read()).toMatchObject([{ fieldValues: [{ value: ref }] }]);
  f.db
    .prepare("UPDATE manuscripts SET deleted_at='2026-01-01',retain_until='2026-02-01' WHERE id=?")
    .run(ref.targetId);
  expect(read()).toMatchObject([{ fieldValues: [] }]);
});
