import { expect } from 'vitest';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import { fixture, linkSharedAsset } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import { edit } from './historyCoverage.edit';
import type { BatchRead, BatchKind } from './fieldworkBatchTypes';
function setup(kind: BatchKind, capture = false) {
  const f = fixture();
  const projectId = f.projectScope.slice(8);
  const ids =
    kind === 'asset'
      ? [
          linkSharedAsset(f).assetId,
          (
            f.db
              .prepare('SELECT asset_id id FROM manuscripts WHERE id=?')
              .get(f.a.scope.slice(11)) as { id: string }
          ).id,
        ]
      : [f.a.scope.slice(11), f.b.scope.slice(11)];
  const selection = { kind, ids, projectId };
  const read = () => f.call<BatchRead>('fieldwork.read', selection).targets;
  const { id: personId } = f.call<{ id: string }>('speakers.create', {
    name: 'Private',
    operationId: 'person',
  });
  const targets = read().map(({ id, expectedRevision, expectedGeneration }) => ({
    id,
    expectedRevision,
    expectedGeneration,
  }));
  const params = {
    targets,
    kind,
    projectId,
    patch: { people: { action: 'add', values: [{ personId, roles: ['speaker'] }] } },
    termRevisions: { speaker: 0 },
  };
  const scopes = [f.projectScope, f.a.scope, f.b.scope];
  if (kind === 'asset') scopes.push(f.c.scope);
  if (capture) {
    const languageId = 'synthetic-fixture-language';
    const patch = {
      languages: { action: 'add', values: [languageId] },
      locationText: { action: 'set', value: 'Site' },
      capturePeriod: {
        startDate: { action: 'set', value: { value: '2026-06', precision: 'month' } },
      },
    };
    const before = read();
    expect(() =>
      f.call('fieldwork.batch', {
        projectId,
        kind,
        targets,
        operationId: 'invalid-range',
        termRevisions: {},
        patch: {
          capturePeriod: {
            ...patch.capturePeriod,
            range: true,
            endDate: { action: 'set', value: { value: '2026-02-30', precision: 'day' } },
          },
        },
      }),
    ).toThrow(/patch\.capturePeriod\.endDate/);
    expect(read()).toEqual(before);
    const expected = {
      languages: [{ languageId, orthographyId: null }],
      location: 'Site',
      date: '2026-06',
    };
    const c = edit(
      f,
      { projectId, kind, targets, patch, termRevisions: {} },
      () =>
        read().map((t) => ({
          languages: t.languages,
          location: t.capture?.locationText,
          date: t.capture?.capturePeriod?.start.date?.value,
        })),
      [expected, expected],
      scopes,
      'fieldworkBatch',
    );
    return { f, c };
  }
  const c = edit(
    f,
    params,
    () => read().map((t) => t.relations.people),
    [params.patch.people.values, params.patch.people.values],
    scopes,
    'fieldworkBatch',
  );
  return { f, c };
}
export const coverageScenarios = {
  'fieldwork.read|selection|desktop:call': (verify) => {
    const f = fixture();
    const input = {
      projectId: f.projectScope.slice(8),
      kind: 'manuscript',
      ids: [f.a.scope.slice(11), f.b.scope.slice(11)],
    };
    expect(verify(readEffect(f, input))).toEqual(f.call('fieldwork.read', input));
  },
  'fieldwork.batch|capture|desktop:call': (verify) => {
    const { f, c } = setup('asset', true);
    const result = verify<unknown>(c.effect);
    c.check(() => expect(f.call('fieldwork.batch', c.effect.input)).toEqual(result));
  },
  'fieldwork.batch|asset|desktop:call': (verify) => {
    const { f, c } = setup('asset');
    const result = verify<unknown>(c.effect);
    c.check(() => expect(f.call('fieldwork.batch', c.effect.input)).toEqual(result));
  },
  'fieldwork.batch|manuscript|desktop:call': (verify) => {
    const { f, c } = setup('manuscript');
    const result = verify<unknown>(c.effect);
    c.check(() => expect(f.call('fieldwork.batch', c.effect.input)).toEqual(result));
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void | Promise<void>>;
