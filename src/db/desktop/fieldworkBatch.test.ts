import type { HistoryScope } from './sessionHistory';
import { expect, it } from 'vitest';
import { fixture, linkSharedAsset } from './historyCoverage.fixture';
import type { BatchRead, BatchResult, BatchKind, BatchInput } from './fieldworkBatchTypes';
import type { readHistorySummary } from './historyJump';
import type { MetadataSnapshot } from './metadataSnapshot';
function setup() {
  const f = fixture();
  const projectId = f.projectScope.slice(8);
  const ids = [f.a.scope.slice(11), f.b.scope.slice(11)].sort();
  f.db.exec(
    `INSERT INTO participant_terms(id,kind,label,name_key,is_builtin) VALUES ('g','genre','Genre','genre',0),('k','keyword','Private tag','private tag',0)`,
  );
  const read = (selected = ids, kind: BatchKind = 'manuscript') =>
    f.call<BatchRead>('fieldwork.read', { projectId, kind, ids: selected }).targets;
  const request = (
    operationId: string,
    selected = ids,
    kind: BatchKind = 'manuscript',
  ): BatchInput => ({
    projectId,
    kind,
    operationId,
    targets: read(selected, kind).map(({ id, expectedRevision, expectedGeneration }) => ({
      id,
      expectedRevision,
      expectedGeneration,
    })),
    patch: { genres: { action: 'add', values: ['g'] } },
    termRevisions: { g: 0 },
  });
  const save = (input: BatchInput) => f.call<BatchResult>('fieldwork.batch', input);
  const step = (direction: 'undo' | 'redo', op: string, scope: HistoryScope = f.projectScope) =>
    f.call('history.' + direction, f.request(scope, direction, op));
  return { f, read, request, save, step, ids };
}
it('checks even unchanged targets, records only changes and reuses the original receipt after reopening', () => {
  const { f, read, request, save, ids } = setup();
  save(request('first', [ids[0]!]));
  const first = read()[0];
  const input = request('partial');
  const result = save(input);
  expect(result).toMatchObject({ selectedCount: 2, changedCount: 1, changed: [{ id: ids[1] }] });
  expect(read()[0]).toEqual(first);
  const saved = read(),
    history = f.histories();
  expect(save(request('noop'))).toMatchObject({ changed: [], frameId: null });
  expect(save({ ...input, targets: [...input.targets].reverse() })).toEqual(result);
  expect(() => save({ ...input, patch: {}, termRevisions: {} })).toThrow(/operation id conflict/);
  expect(() => save({ ...input, operationId: 'stale' })).toThrow(/STALE_REVISION/);
  expect(f.histories()).toEqual(history);
  expect(read()).toEqual(saved);
  f.reopen();
  expect(read()).toEqual(saved);
  expect(save(input)).toEqual(result);
  expect(
    f.call('units.inspectEdit', {
      operationId: input.operationId,
      kind: 'fieldworkBatch',
      payload: input,
    }),
  ).toEqual({ status: 'committed', result });
  expect(f.state(f.projectScope).undo).toEqual([]);
});
it('validates references, generations and term kinds before writing, merges roles without rewriting unchanged relations', () => {
  const { f, read, save, request } = setup();
  const input = request('roster');
  const { id: personId } = f.call<{ id: string }>('speakers.create', {
    name: 'Private speaker',
    operationId: 'create',
  });
  const prior = f.histories();
  expect(() => save({ ...input, termRevisions: { g: 1 } })).toThrow(/TERM_CONFLICT/);
  expect(() => save({ ...input, patch: { keywords: input.patch.genres! } })).toThrow(
    /TERM_CONFLICT/,
  );
  expect(() =>
    save({
      ...input,
      patch: { people: { action: 'add', values: [{ personId: 'missing', roles: [] }] } },
      termRevisions: {},
    }),
  ).toThrow(/MISSING_PERSON/);
  const second = input.targets[1]!;
  expect(() =>
    save({ ...input, targets: [input.targets[0]!, { ...second, id: 'missing-target' }] }),
  ).toThrow(/MISSING_TARGET.*missing-target/);
  expect(() => save({ ...input, projectId: 'another-project' })).toThrow(/PROJECT_MISMATCH/);
  expect(() =>
    save({
      ...input,
      targets: [
        input.targets[0]!,
        { ...second, expectedGeneration: second.expectedGeneration + 1 },
      ],
    }),
  ).toThrow(second.id);
  expect(f.histories()).toEqual(prior);
  save({
    ...input,
    patch: {
      ...input.patch,
      people: { action: 'add', values: [{ personId, roles: ['speaker'] }] },
    },
    termRevisions: { g: 0, speaker: 0 },
  });
  f.db.exec(
    "CREATE TEMP TRIGGER keep_members BEFORE DELETE ON manuscript_people BEGIN SELECT RAISE(ABORT,'unexpected removal'); END",
  );
  const result = save({
    ...request('roles'),
    patch: {
      people: { action: 'add', values: [{ personId, roles: ['translator'] }] },
      keywords: { action: 'replace', values: ['k'] },
    },
    termRevisions: { translator: 0, k: 0 },
  });
  for (const row of read())
    expect(row.relations).toEqual({
      people: [{ personId, roles: ['speaker', 'translator'] }],
      genres: ['g'],
      keywords: ['k'],
    });
  expect(JSON.stringify([result, f.histories()])).not.toContain('Private');
});
it('rolls back all targets, candidate histories and receipts on final write and replay failure', () => {
  const { f, read, request, save, ids, step } = setup();
  const input = request('failed');
  const before = read(),
    prior = f.histories();
  const fail = () =>
    f.db.exec(
      `CREATE TEMP TRIGGER last_target BEFORE UPDATE OF metadata_revision ON manuscripts WHEN NEW.id='${ids[1]}' BEGIN SELECT RAISE(IGNORE); END`,
    );
  fail();
  expect(() => save(input)).toThrow();
  expect(read()).toEqual(before);
  expect(f.histories()).toEqual(prior);
  expect(
    f.db.prepare("SELECT 1 FROM edit_receipts WHERE operation_id='failed'").get(),
  ).toBeUndefined();
  f.db.exec('DROP TRIGGER last_target');
  save(input);
  const saved = read(),
    history = f.histories();
  fail();
  expect(() => step('undo', 'blocked')).toThrow();
  expect(read()).toEqual(saved);
  expect(f.histories()).toEqual(history);
  f.db.exec('DROP TRIGGER last_target');
  step('undo', 'retry');
  expect(read().every((row) => row.relations.genres.length === 0)).toBe(true);
});
it('does not touch linked manuscripts and retargets after a restored attachment link', () => {
  const { f, request, save, step } = setup();
  const { assetId, get } = linkSharedAsset(f);
  f.db.exec(
    "CREATE TEMP TRIGGER no_manuscript BEFORE UPDATE ON manuscripts BEGIN SELECT RAISE(ABORT,'not selected'); END",
  );
  save(request('batch', [assetId], 'asset'));
  step('undo', 'u1', f.b.scope);
  step('redo', 'r1', f.a.scope);
  f.db.exec('DROP TRIGGER no_manuscript');
  const { asset, links } = get();
  const removed = links.find((link) => link.manuscript_id === f.a.scope.slice(11))!;
  f.call('assets.unlink', {
    operationId: 'unlink',
    assetId,
    assetExpectedRevision: asset.metadata_revision,
    linkId: removed.id,
    linkExpectedRevision: removed.revision,
  });
  step('undo', 'restore');
  step('undo', 'u2');
  expect(get().relations?.genres).toEqual([]);
  step('redo', 'r2');
  step('redo', 'unlink-again');
  expect(get().links.map((link) => link.id)).toEqual(
    links.filter((link) => link.id !== removed.id).map((link) => link.id),
  );
});
it('blocks a newer manuscript edit, then allows undo after lifecycle and metadata replay', () => {
  const { f, request, read, save, step } = setup();
  const id = f.a.scope.slice(11);
  save(request('batch'));
  const {
    revision: expectedRevision,
    lifecycleGeneration: expectedGeneration,
    objectLanguages,
    workingLanguages,
  } = f.call<MetadataSnapshot>('manuscripts.metadata.get', { id });
  f.call('manuscripts.metadata.update', {
    id,
    operationId: 'single',
    expectedRevision,
    expectedGeneration,
    patch: { title: 'Changed', objectLanguages, workingLanguages, newLanguages: [] },
  });
  const snapshot = read();
  expect(() => step('undo', 'denied')).toThrow();
  expect(read()).toEqual(snapshot);
  step('undo', 'single-back', f.a.scope);
  f.call('manuscripts.delete', { id });
  step('undo', 'restore', f.a.scope);
  step('undo', 'back', f.b.scope);
  expect(read().every((row) => row.relations.genres.length === 0)).toBe(true);
});
it('retargets overlapping batches across non-adjacent jumps and rejects later out-of-band revision changes', () => {
  const { f, request, read, save, step, ids } = setup();
  const scopeId = f.projectScope;
  const start = f.state(scopeId).undo.at(-1)!.frameId;
  save(request('batch'));
  const last = save({
    ...request('keywords', [ids[0]!]),
    patch: { keywords: { action: 'add', values: ['k'] } },
    termRevisions: { k: 0 },
  });
  function jump(frameId: string, operationId: string) {
    const { epoch, revisions } = f.call<ReturnType<typeof readHistorySummary>>(
      'history.readSummary',
      { scopeId },
    );
    return f.call('history.jump', {
      scopeId,
      epoch,
      revisions,
      target: { kind: 'after', frameId },
      operationId,
    });
  }
  expect(jump(start, 'back')).toMatchObject({ moved: 2 });
  expect(read().every((row) => row.relations.genres.length === 0)).toBe(true);
  expect(jump(last.frameId!, 'forward')).toMatchObject({ moved: 2 });
  expect(read()[0]!.relations.keywords).toEqual(['k']);
  f.db
    .prepare('UPDATE manuscripts SET metadata_revision=metadata_revision+1 WHERE id=?')
    .run(ids[0]);
  expect(() => step('undo', 'stale')).toThrow();
});
