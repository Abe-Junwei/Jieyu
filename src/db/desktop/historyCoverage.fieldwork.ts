import { expect } from 'vitest';
import type { VerifyCoverageEffect } from './historyCoverage.cases';
import { fixture, linkSharedAsset } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import { edit } from './historyCoverage.edit';
import type { BatchRead, BatchKind } from './fieldworkBatchTypes';
function setup(kind: BatchKind) {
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
  'fieldwork.batch|asset|desktop:call': (verify) => {
    const { f, c } = setup('asset');
    const result = verify(c.effect);
    c.check(() => expect(f.call('fieldwork.batch', c.effect.input)).toEqual(result));
  },
  'fieldwork.batch|manuscript|desktop:call': (verify) => {
    const { f, c } = setup('manuscript');
    const result = verify(c.effect);
    c.check(() => expect(f.call('fieldwork.batch', c.effect.input)).toEqual(result));
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void | Promise<void>>;
