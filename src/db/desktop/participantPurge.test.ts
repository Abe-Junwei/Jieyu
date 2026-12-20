import { randomUUID } from 'node:crypto';
import { renameSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { callDesktopSession } from './desktopCall';
import { fixture } from './historyCoverage.fixture';
import type { ParticipantDetail } from './participantTypes';
import { exportDesktopVideoManuscript } from './projectExchange';
import { publishManagedBytes } from './projectAssetFiles';
import type { AssetSnapshot } from './projectAssets';

function setup(kind: 'media' | 'source' | 'attachment' = 'media') {
  const f = fixture();
  const detail = (id: string | null) => f.call<ParticipantDetail>('participants.detail', { id });
  const { id: original, sha256 } = detail(null).assets[0]!;
  const timestamp = new Date().toISOString();
  const copy = (store: 'source' | 'attachment', register = true) => {
    const source = store === 'source';
    const relpath = source ? `sources/${sha256}.wav` : `attachments/objects/${sha256}`;
    publishManagedBytes(f.folder, relpath, Buffer.alloc(0));
    if (source)
      f.db
        .prepare(
          "INSERT INTO project_source_files VALUES ('source',?,'wav',?,0,'audio/wav','ready',?)",
        )
        .run(sha256, relpath, timestamp);
    else
      f.db
        .prepare(
          "INSERT INTO attachment_files VALUES ('attachment',?,?,0,'audio','audio/wav','ready',?)",
        )
        .run(sha256, relpath, timestamp);
    if (register)
      f.db
        .prepare(
          `INSERT INTO project_assets(id,${source ? 'source_file_id' : 'file_id'},display_name,created_at,updated_at) VALUES(?,?,?, ?,?)`,
        )
        .run(store, store, store, timestamp, timestamp);
  };
  if (kind === 'media')
    f.db
      .prepare(
        "INSERT INTO project_assets(id,media_id,display_name,created_at,updated_at) VALUES('media',?,'Alias',?,?)",
      )
      .run(f.media.id, timestamp, timestamp);
  else copy(kind);
  const assetId = kind;
  const edit = () => {
    const { asset } = f.call<AssetSnapshot>('assets.get', { assetId });
    return {
      assetId,
      operationId: randomUUID(),
      assetExpectedRevision: asset.metadata_revision,
      assetExpectedGeneration: asset.lifecycle_generation,
    };
  };
  const save = (id: string | null) => {
    const { basis, data } = detail(id);
    return f.call<{ id: string }>('participants.save', {
      id,
      action: 'save',
      basis,
      operationId: randomUUID(),
      data: {
        ...data,
        evidence: id === null ? [{ assetId, sha256, startMs: null, endMs: null }] : [],
      },
    }).id;
  };
  const share = () =>
    exportDesktopVideoManuscript(f.db, f.folder, f.a.scope.slice(11), 'annotations');
  const categories = (id: string) =>
    f.db
      .prepare('SELECT category FROM asset_sensitivity WHERE asset_id=? ORDER BY category')
      .all(id);
  const preview = () => f.call('assets.previewPurge', { assetId });
  const purge = () =>
    callDesktopSession(f.sessionId, 'assets.purge', edit(), async (path) => {
      renameSync(path, join(f.folder, 'synthetic-trash'));
      return 'moved';
    });
  expect(share()).toBeInstanceOf(Uint8Array);
  const usage = () =>
    f.call<ReturnType<typeof import('./projectAssetAssociations').readAssetUses>>('assets.uses', {
      assetId: original,
    });
  const checkAlias = (linkedElsewhere: boolean) => {
    const other = usage();
    expect(other.total).toBe(other.entries.length);
    expect(other.sensitivity).toMatchObject({ consentPeople: 0, linkedElsewhere });
    const catalog = f.call<import('./projectAssetContent').AssetCatalogItem[]>('assets.catalog');
    expect(catalog.find((a) => a.asset.id === original)?.sensitivity).toEqual(other.sensitivity);
    expect(catalog.find((a) => a.asset.id === assetId)?.sensitivity).toMatchObject({
      consentPeople: linkedElsewhere ? 1 : 0,
      linkedElsewhere: false,
    });
  };
  const id = save(null);
  checkAlias(true);
  expect(f.call('assets.previewDelete', { assetId })).toMatchObject({
    canDelete: false,
    usage: { consentAssetIds: [assetId] },
  });
  expect(() => f.call('assets.delete', edit())).toThrow('still referenced');
  save(id);
  checkAlias(false);
  f.call('history.undo', f.request(f.projectScope, 'undo', randomUUID()));
  checkAlias(true);
  f.call('history.redo', f.request(f.projectScope, 'redo', randomUUID()));
  checkAlias(false);
  expect(f.call('assets.previewDelete', { assetId })).toMatchObject({ canDelete: true });
  f.call('assets.delete', edit());
  expect(preview()).toMatchObject({ canPurge: false, blocker: 'held' });
  f.reopen();
  expect(share).toThrow('restricted original');
  return { f, original, assetId, share, preview, purge, categories, copy };
}

it.each(['media', 'attachment', 'source'] as const)(
  'retains consent on a surviving original after purging its %s copy',
  async (kind) => {
    const { f, original, assetId, share, preview, purge, categories } = setup(kind);
    expect(preview()).toMatchObject({ canPurge: true, removesFile: kind !== 'media' });
    expect(await purge()).toEqual({ assetId, state: 'purged', fileRemoved: kind !== 'media' });
    expect(share).toThrow('restricted original');
    expect(categories(original)).toEqual([{ category: 'consent' }]);
    f.reopen();
    expect(share).toThrow('restricted original');
    expect(categories(original)).toEqual([{ category: 'consent' }]);
  },
);

it('copies all sensitive labels without overwriting independent labels or ignoring a recycled copy', async () => {
  const { f, original, assetId, purge, categories, copy } = setup();
  copy('attachment');
  copy('source');
  f.db
    .prepare(
      "INSERT INTO asset_sensitivity VALUES(?,'identity'),(?,'confidential-agreement'),('attachment','identity')",
    )
    .run(assetId, original);
  f.db
    .prepare("UPDATE project_assets SET deleted_at=?,retain_until=? WHERE id='source'")
    .run('2025-01-01T00:00:00.000Z', '2025-02-01T00:00:00.000Z');
  expect(await purge()).toMatchObject({ state: 'purged' });
  const expected = [{ category: 'consent' }, { category: 'identity' }];
  expect(categories('attachment')).toEqual(expected);
  expect(categories('source')).toEqual(expected);
  expect(categories(original)).toEqual([{ category: 'confidential-agreement' }, ...expected]);
});

it('blocks purge if a matching file has no record to carry the sensitive labels', async () => {
  const { preview, copy, purge, share } = setup('source');
  copy('attachment', false);
  expect(preview()).toMatchObject({ canPurge: false });
  await expect(purge()).rejects.toThrow('asset purge blocked');
  expect(share).toThrow('restricted original');
});

it('rolls back alias deletion and receipt on a lost sensitivity write', async () => {
  const { f, original, assetId, purge, share, categories } = setup();
  f.db.exec(
    'CREATE TEMP TRIGGER ignore_sensitivity BEFORE INSERT ON asset_sensitivity BEGIN SELECT RAISE(IGNORE); END',
  );
  await expect(purge()).rejects.toThrow();
  expect(categories(assetId)).toEqual([{ category: 'consent' }]);
  expect(categories(original)).toEqual([]);
  expect(share).toThrow('restricted original');
  expect(
    f.db.prepare("SELECT 1 FROM edit_receipts WHERE kind='assets.purge'").get(),
  ).toBeUndefined();
});

it('defers removal while undo could still withdraw the surviving consent marker', async () => {
  const { f, original, preview, purge, share } = setup();
  const { data, basis, assets } = f.call<ParticipantDetail>('participants.detail', { id: null });
  const { sha256 } = assets.find((a) => a.id === original)!;
  const evidence = [{ assetId: original, sha256, startMs: null, endMs: null }];
  f.call('participants.save', {
    id: null,
    basis,
    action: 'save',
    operationId: randomUUID(),
    data: { ...data, evidence },
  });
  expect(preview()).toMatchObject({ canPurge: false, blocker: 'held' });
  await expect(purge()).rejects.toThrow('asset purge blocked');
  f.reopen();
  expect(await purge()).toMatchObject({ state: 'purged', fileRemoved: false });
  expect(share).toThrow('restricted original');
});

it.each([false, true])(
  'protects a matching media registration across undo and redo (undone: %s)',
  async (undone) => {
    const { f, preview, purge, categories, share } = setup('source');
    publishManagedBytes(f.folder, 'duplicate.wav', Buffer.alloc(0));
    const media = f.call<{ id: string }>('media.create', {
      relpath: 'duplicate.wav',
      sha256: (
        f.db.prepare('SELECT sha256 FROM media WHERE id=?').get(f.media.id) as { sha256: string }
      ).sha256,
      duration: 2,
    });
    const { id } = f.db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(media.id) as {
      id: string;
    };
    const step = (direction: 'undo' | 'redo') =>
      f.call('history.' + direction, f.request(f.projectScope, direction, randomUUID()));
    if (undone) step('undo');
    expect(preview()).toMatchObject({ canPurge: false, blocker: 'held' });
    await expect(purge()).rejects.toThrow('asset purge blocked');
    if (undone) step('redo');
    f.reopen();
    expect(await purge()).toMatchObject({ state: 'purged' });
    f.reopen();
    expect(categories(id)).toContainEqual({ category: 'consent' });
    expect(share).toThrow('restricted original');
  },
);
