import { expect, it } from 'vitest';
import type { BatchKind, BatchRead, BatchResult } from './fieldworkBatchTypes';
import { linkSharedAsset } from './historyCoverage.fixture';
import { setup } from './participantWebmProof.fixture';

it('leaves an unselected WebM and third manuscript intact through batch edits, replay and reopen', async () => {
  const { f, prepare, add, verify } = setup(true);
  const projectId = f.projectScope.slice(8);
  const video = add(await prepare());
  const shared = linkSharedAsset(f).assetId;
  const audio = (
    f.db.prepare('SELECT asset_id id FROM manuscripts WHERE id=?').get(f.a.scope.slice(11)) as {
      id: string;
    }
  ).id;
  const { id: personId } = f.call<{ id: string }>('speakers.create', {
    name: 'River',
    operationId: 'river',
  });
  const read = (kind: BatchKind, ids: string[]) =>
    f.call<BatchRead>('fieldwork.read', { projectId, kind, ids }).targets;
  const controls = () => [read('asset', [video.id]), read('manuscript', [f.c.scope.slice(11)])];
  const before = controls();
  const targets = {
    manuscript: [f.a.scope.slice(11), f.b.scope.slice(11)],
    asset: [shared, audio],
  };
  for (const kind of ['manuscript', 'asset'] as const) {
    const selected = () => read(kind, targets[kind]).map((row) => row.relations.people);
    const people = [{ personId, roles: [] }];
    const result = f.call<BatchResult>('fieldwork.batch', {
      projectId,
      kind,
      operationId: 'batch-' + kind,
      targets: read(kind, targets[kind]).map(({ id, expectedRevision, expectedGeneration }) => ({
        id,
        expectedRevision,
        expectedGeneration,
      })),
      patch: { people: { action: 'add', values: people } },
      termRevisions: {},
    });
    expect(result.changedCount).toBe(2);
    expect(selected()).toEqual([people, people]);
    expect(controls()).toEqual(before);
    f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-' + kind));
    expect(selected()).toEqual([[], []]);
    expect(controls()).toEqual(before);
    f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-' + kind));
    expect(selected()).toEqual([people, people]);
    expect(controls()).toEqual(before);
  }
  f.reopen();
  expect(controls()).toEqual(before);
  verify(video.id);
  for (const kind of ['manuscript', 'asset'] as const)
    expect(
      read(kind, targets[kind]).map((row) => row.relations.people.map((p) => p.personId)),
    ).toEqual([[personId], [personId]]);
});
