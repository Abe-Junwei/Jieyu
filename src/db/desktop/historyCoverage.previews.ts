import { expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import type { Unit } from './units';

export function pair() {
  const f = fixture(),
    left = f.a.unit;
  const right = f.call<Unit>('units.create', {
    layerId: left.layerId,
    startMs: 1000,
    endMs: 1800,
    text: 'right',
  });
  return { f, left, right };
}
export const coverageScenarios = {
  'units.splitPreview|body|desktop:call': (verify) => {
    const f = fixture(),
      { id: unitId, layerId } = f.a.unit;
    expect(verify(readEffect(f, { unitId, time: 500 }))).toMatchObject({
      baseline: expect.any(String),
      layers: [{ layerId, body: 'A' }],
    });
    expect(f.call('units.get', { id: unitId })).toMatchObject({ text: 'A', endMs: 1000 });
    const field = f.call<{ id: string }>('customFields.createDefinition', {
      targetType: 'unit',
      name: { und: 'Required' },
      fieldType: 'boolean',
      required: true,
      defaultValue: false,
    });
    const preview = f.call('units.splitPreview', { unitId, time: 500 });
    expect(preview).toMatchObject({ missingRightFields: [] });
    expect(
      f.db.prepare('SELECT 1 FROM custom_field_values WHERE definition_id=?').get(field.id),
    ).toBeUndefined();
  },
  'units.mergePreview|adjacent|desktop:call': (verify) => {
    const { f, left, right } = pair(),
      input = { keepId: left.id, removeId: right.id };
    expect(verify(readEffect(f, input))).toMatchObject({
      ...input,
      gapMs: 0,
      noteCount: 0,
      baseline: expect.any(String),
    });
    expect(() => f.call('units.mergePreview', { ...input, removeId: f.b.unit.id })).toThrow();
  },
  'units.previewFrameEdges|inside|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    expect(verify(readEffect(f, { unitId, time: 500 }))).toEqual({ start: true, end: true });
    expect(f.call('units.previewFrameEdges', { unitId, time: 3000 })).toEqual({
      start: false,
      end: false,
    });
  },
  'units.untimedInsertPreview|after|desktop:call': (verify) => {
    const { f, left } = pair();
    expect(verify(readEffect(f, { layerId: left.layerId, afterIds: [left.id] }))).toMatchObject({
      afterId: left.id,
      manuscriptId: f.a.scope.slice(11),
      baseline: expect.any(String),
    });
    expect(() =>
      f.call('units.untimedInsertPreview', { layerId: left.layerId, afterIds: [f.b.unit.id] }),
    ).toThrow('insertion targets differ');
  },
  'units.clearAlignmentPreview|timed|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    expect(verify(readEffect(f, { unitId }))).toMatchObject({
      baseline: expect.any(String),
      rows: [{ id: unitId, startMs: 0, endMs: 1000 }],
    });
    expect(f.call('units.get', { id: unitId })).toMatchObject({ startMs: 0, endMs: 1000 });
  },
  'units.deletePreview|single|desktop:call': (verify) => {
    const f = fixture(),
      unitId = f.a.unit.id;
    expect(verify(readEffect(f, { unitId }))).toMatchObject({
      linkedTexts: 0,
      tokens: 0,
      notes: 0,
      drafts: 0,
    });
    expect(f.call('units.get', { id: unitId })).toMatchObject({ text: 'A' });
  },
  'units.deleteManyPreview|selection|desktop:call': (verify) => {
    const { f, left, right } = pair();
    expect(verify(readEffect(f, { unitIds: [left.id, right.id] }))).toMatchObject({
      linkedTexts: 0,
      notes: 0,
      drafts: 0,
    });
    expect(f.call('units.list', { layerId: left.layerId })).toMatchObject([
      { id: left.id },
      { id: right.id },
    ]);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;
