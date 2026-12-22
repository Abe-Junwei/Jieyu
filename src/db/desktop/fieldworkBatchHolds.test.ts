import { expect, it } from 'vitest';
import type { BatchRead } from './fieldworkBatchTypes';
import { fixture, linkSharedAsset } from './historyCoverage.fixture';
import { setup } from './participantWebmProof.fixture';
import { assetBytesHash, publishManagedBytes } from './projectAssetFiles';
import { assetFileHeld } from './projectAssetReferences';
import {
  assetFileOf,
  registerProjectAsset,
  registerSourceAsset,
  type AssetSnapshot,
} from './projectAssets';
import { sessionHeldFileIds } from './sessionEdit';
import { sessionHeldAssetId } from './sessionHistory';

type Fixture = ReturnType<typeof fixture>;

function source(f: Fixture) {
  const bytes = Buffer.from('source bytes');
  const sha256 = assetBytesHash(bytes);
  const relpath = 'sources/' + sha256 + '.eaf';
  publishManagedBytes(f.folder, relpath, bytes);
  const assetId = registerSourceAsset(
    f.db,
    { relpath, sha256, format: 'eaf' },
    'Source',
    bytes.length,
  )!;
  return f.call<AssetSnapshot>('assets.get', { assetId }).asset;
}

function batch(f: Fixture, ids: string[], kind: 'asset' | 'manuscript' = 'asset') {
  f.db.exec(
    "INSERT INTO participant_terms(id,kind,label,name_key,is_builtin) VALUES ('story-id','genre','Story','story',0)",
  );
  const projectId = f.projectScope.slice('project/'.length);
  const { targets } = f.call<BatchRead>('fieldwork.read', { projectId, kind, ids });
  f.call('fieldwork.batch', {
    projectId,
    kind,
    operationId: 'hold',
    targets: targets.map(({ id, expectedGeneration, expectedRevision }) => ({
      id,
      expectedGeneration,
      expectedRevision,
    })),
    patch: { genres: { action: 'add', values: ['story-id'] } },
    termRevisions: { 'story-id': 0 },
  });
}

it.each(['undo', 'redo'] as const)(
  'holds only typed files across replay and releases a shared batch on %s drop',
  (direction) => {
    const f = fixture();
    const linked = linkSharedAsset(f);
    const attachment = assetFileOf(linked.get().asset);
    const original = source(f);
    const file = assetFileOf(original);
    f.reopen();
    const check = (held: boolean) => {
      for (const id of [original.id, linked.assetId]) expect(sessionHeldAssetId(id)).toBe(held);
      expect(sessionHeldFileIds().has(attachment.id)).toBe(held);
      expect(sessionHeldFileIds().has(file.id)).toBe(false);
      for (const value of [attachment, file]) {
        expect(assetFileHeld(f.db, value)).toBe(held);
        expect(assetFileHeld(f.db, { kind: 'media', id: value.id })).toBe(false);
      }
    };
    check(false);
    batch(f, [original.id, linked.assetId]);
    check(true);
    f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-hold'));
    check(true);
    if (direction === 'undo') {
      f.call('history.redo', f.request(f.b.scope, 'redo', 'redo-hold'));
      check(true);
    }
    const scopeId = f.a.scope;
    const { frameId, revisions } = f.request(scopeId, direction, 'drop');
    const { epoch } = f.call<{ epoch: number }>('history.readSummary', { scopeId });
    expect(f.call('history.drop', { scopeId, frameId, revisions, epoch, direction })).toBe(true);
    check(false);
  },
);

it('holds a recycled asset until the project closes and leaves the batch persisted', async () => {
  const f = fixture();
  const original = source(f);
  const assetId = original.id;
  const alias = registerProjectAsset(f.db, assetFileOf(original), 'Alias');
  batch(f, [assetId]);
  const get = () => f.call<AssetSnapshot>('assets.get', { assetId });
  const input = (operationId: string) => {
    const { metadata_revision, lifecycle_generation } = get().asset;
    return {
      assetId,
      operationId,
      assetExpectedRevision: metadata_revision,
      assetExpectedGeneration: lifecycle_generation,
    };
  };
  const preview = () => f.call('assets.previewPurge', { assetId });
  f.call('assets.delete', input('recycle'));
  expect(preview()).toMatchObject({ blocker: 'held', canPurge: false });
  await expect(f.call('assets.purge', input('purge'))).rejects.toThrow('held');
  f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-recycle'));
  f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-batch'));
  expect(get().relations?.genres).toEqual([]);
  expect(sessionHeldAssetId(assetId)).toBe(true);
  f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-batch'));
  f.call('history.redo', f.request(f.projectScope, 'redo', 'redo-recycle'));
  expect(preview()).toMatchObject({ blocker: 'held', canPurge: false });
  f.reopen();
  expect(sessionHeldAssetId(assetId)).toBe(false);
  expect(preview()).toMatchObject({ canPurge: true });
  expect(get().relations?.genres).toEqual(['story-id']);
  await expect(f.call('assets.purge', input('purge-after-release'))).resolves.toMatchObject({
    state: 'purged',
    fileRemoved: false,
  });
  f.reopen();
  expect(() => get()).toThrow('missing');
  expect(assetFileOf(f.call<AssetSnapshot>('assets.get', { assetId: alias }).asset)).toEqual(
    assetFileOf(original),
  );
});

it('does not treat manuscript IDs as asset holds', () => {
  const f = fixture();
  const id = f.a.scope.slice('manuscript/'.length);
  batch(f, [id], 'manuscript');
  expect(sessionHeldAssetId(id)).toBe(false);
});

it('allows ordered media registration undo behind an undone batch of aliases', async () => {
  const { f, add, prepare, step, verify } = setup();
  const original = add(await prepare());
  const alias = add(await prepare());
  expect(alias.media_id).toBe(original.media_id);
  batch(f, [original.id, alias.id]);
  await step('undo');
  await step('undo');
  expect(assetFileHeld(f.db, assetFileOf(original), original.id)).toBe(true);
  await step('undo');
  await step('redo');
  await step('redo');
  await step('redo');
  verify(original.id);
  verify(alias.id);
  expect(f.call<AssetSnapshot>('assets.get', { assetId: alias.id }).relations?.genres).toEqual([
    'story-id',
  ]);
});
