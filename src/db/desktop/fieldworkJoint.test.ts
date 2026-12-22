import { expect, it } from 'vitest';
import type { BatchInput, BatchRead, BatchResult } from './fieldworkBatchTypes';
import { fixture, tempFolder } from './historyCoverage.fixture';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assetBytesHash } from './projectAssetFiles';
import type { MaterialOptions } from './materialTypes';
import type { MetadataSnapshot } from './metadataSnapshot';
import type { AssetSnapshot } from './projectAssets';
import { exportDesktopManuscriptJyt, importDesktopJyt } from './projectExchange';
import { closeDesktopSession, openDesktopSession } from './projectSession';
import { callDesktopSession } from './desktopCall';

it('preserves accepted people through source replacement, shared replay and scoped manuscript restore', () => {
  const f = fixture();
  const id = f.a.scope.slice(11);
  const bytes = Buffer.from('second');
  writeFileSync(join(f.folder, 'second.wav'), bytes);
  const media = f.call<{ id: string }>('media.create', {
    relpath: 'second.wav',
    sha256: assetBytesHash(bytes),
    duration: 2,
  });
  const alternate = f.call<{ id: string }>('manuscripts.create', {
    title: { und: 'Alternate' },
    mediaId: media.id,
  });
  const params = {
    id,
    assetId: f.call<MetadataSnapshot>('manuscripts.metadata.get', { id: alternate.id }).source!
      .assetId,
    intent: 'sameRecordingVersion',
  };
  const ids = [id, f.b.scope.slice(11)];
  const get = (manuscriptId = id) =>
    f.call<MetadataSnapshot>('manuscripts.metadata.get', { id: manuscriptId });
  const options = () => f.call<MaterialOptions>('material.options', { kind: 'manuscript', id });
  const original = options().source!.assetId;
  const asset = (assetId: string) => f.call<AssetSnapshot>('assets.get', { assetId });
  const excluded = f.call<{ id: string }>('speakers.create', {
    name: 'Excluded',
    operationId: 'excluded',
  });
  function seed(assetId: string, label: string) {
    const { id: personId } = f.call<{ id: string }>('speakers.create', {
      operationId: 'new-' + label,
      name: label,
    });
    const { asset: base } = asset(assetId);
    return f.call<AssetSnapshot>('assets.patch', {
      assetId,
      assetExpectedRevision: base.metadata_revision,
      assetExpectedGeneration: base.lifecycle_generation,
      operationId: 'save-' + label,
      patch: {
        material: {
          people: [
            { personId, roles: ['speaker'] },
            ...(assetId === original ? [{ personId: excluded.id, roles: [] }] : []),
          ],
          genres: [],
          keywords: ['term'],
          newPeople: [],
          newTerms: [{ draftId: 'term', kind: 'keyword', label }],
          termRevisions: { speaker: 0 },
        },
      },
    }).relations!;
  }
  const a = seed(original, 'First recording');
  const b = seed(params.assetId, 'Second recording');
  const accepted = options().source!.people.find((p) => p.roles.includes('speaker'))!;
  expect(a.people).toContainEqual(accepted);
  const { baseline } = f.call<{ baseline: string }>('manuscripts.attachMediaPreview', params);
  f.call('manuscripts.attachMedia', {
    ...params,
    baseline,
    confirmed: true,
    operationId: 'replace',
  });
  expect(options().source!.people).toEqual(b.people);
  const current = get();
  const dual = { personId: accepted.personId, roles: [...accepted.roles, 'translator'] };
  f.call('manuscripts.metadata.update', {
    id,
    operationId: 'carry',
    expectedRevision: current.revision,
    expectedGeneration: current.lifecycleGeneration,
    patch: {
      title: 'Selected',
      objectLanguages: current.objectLanguages,
      workingLanguages: current.workingLanguages,
      newLanguages: [],
      material: {
        people: [dual],
        genres: ['genre'],
        keywords: [],
        newPeople: [],
        newTerms: [{ draftId: 'genre', kind: 'genre', label: 'Narrative' }],
        termRevisions: { speaker: 0, translator: 0 },
      },
    },
  });
  expect(get().relations!.people).toEqual([dual]);
  expect(get().relations!.keywords).toEqual([]);
  const selection = { kind: 'manuscript' as const, projectId: f.projectScope.slice(8), ids };
  const read = () => f.call<BatchRead>('fieldwork.read', selection).targets;
  const before = read();
  const other = f.call<{ id: string }>('speakers.create', { name: 'Third', operationId: 'third' });
  const add = { personId: other.id, roles: [] };
  const input: BatchInput = {
    operationId: 'group',
    kind: selection.kind,
    projectId: selection.projectId,
    targets: before.map(({ id, expectedGeneration, expectedRevision }) => ({
      id,
      expectedRevision,
      expectedGeneration,
    })),
    termRevisions: {},
    patch: { people: { action: 'add', values: [add] } },
  };
  const prior = f.histories();
  const stale = input.targets[1]!;
  expect(() =>
    f.call('fieldwork.batch', {
      ...input,
      operationId: 'stale',
      targets: [input.targets[0]!, { ...stale, expectedRevision: stale.expectedRevision + 1 }],
    }),
  ).toThrow(/STALE_REVISION/);
  expect(read()).toEqual(before);
  expect(f.histories()).toEqual(prior);
  const result = f.call<BatchResult>('fieldwork.batch', input);
  expect(result.changedCount).toBe(2);
  expect(get().relations!.people).toEqual(expect.arrayContaining([dual, add]));
  expect(get(ids[1]).relations!.people).toEqual([add]);
  const confirmed = read().map((row) => row.relations);
  f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-group'));
  expect(read().map((row) => row.relations)).toEqual(before.map((row) => row.relations));
  f.call('history.redo', f.request(f.b.scope, 'redo', 'redo-group'));
  expect(read().map((row) => row.relations)).toEqual(confirmed);
  expect(asset(original).relations).toEqual(a);
  expect(asset(params.assetId).relations).toEqual(b);
  f.reopen();
  expect(read().map((row) => row.relations)).toEqual(confirmed);
  const expected = get().relations;
  const folder = tempFolder('joint-restore-');
  importDesktopJyt(folder, exportDesktopManuscriptJyt(f.db, [id]));
  const open = () => openDesktopSession(folder, [folder]).sessionId;
  closeDesktopSession(open());
  const session = open();
  try {
    const readBack = (method: string, args: unknown) => callDesktopSession(session, method, args);
    expect(readBack('manuscripts.metadata.get', { id })).toMatchObject({ relations: expected });
    expect(() => readBack('manuscripts.metadata.get', { id: ids[1] })).toThrow();
    expect(() => readBack('participants.detail', { id: excluded.id })).toThrow();
    expect(readBack('participants.detail', { id: accepted.personId })).toBeTruthy();
    const catalog = readBack('material.options', { kind: 'manuscript', id }) as MaterialOptions;
    expect(catalog.terms.map((term) => term.id)).not.toContain(a.keywords[0]);
    expect(catalog.terms.map((term) => term.id)).toContain(expected!.genres[0]);
  } finally {
    closeDesktopSession(session);
  }
});
