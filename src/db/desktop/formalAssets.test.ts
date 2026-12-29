import { expect, it } from 'vitest';
import { fixture, linkSharedAsset } from './historyCoverage.fixture';
import { formalAssets } from './formalAssets';
import { InvalidReadScope } from './formalRead';
import { closeDesktopSession } from './projectSession';
import { withReadOnlyProject } from './readOnlyProject';
import type { AssetCatalogItem } from './projectAssetContent';
import type { AssetUseView, AssetTargetView } from './projectAssetAssociations';
import type { ProjectAssetRow } from './projectAssets';

it('reopens a shared attachment and returns desktop records without private file or lexicon fields', () => {
  const f = fixture();
  const { assetId, get } = linkSharedAsset(f);
  const manuscriptId = f.a.scope.slice(11);
  f.reopen();
  const { asset } = get();
  const query = 'Coverage attachment';
  const catalog = f.call<AssetCatalogItem[]>('assets.catalog', { query });
  const links = f.call<{ entries: { link: { id: string } }[] }>('assets.manuscriptAttachments', {
    manuscriptId,
  });
  const uses = f
    .call<{ entries: AssetUseView[] }>('assets.uses', { assetId })
    .entries.filter((row) => row.location?.target.kind === 'manuscript');
  const targets = f.call<{ entries: AssetTargetView[] }>('assets.targets', {
    kind: 'manuscript',
    query: '',
    offset: 0,
  });
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db) => {
    const all = formalAssets(db, 'assets.catalog', { query, kind: 'document' }, f.folder);
    expect(all).toMatchObject(
      catalog.map(({ asset, content }) => ({
        id: asset.id,
        displayName: asset.display_name,
        status: content.status,
      })),
    );
    expect(formalAssets(db, 'assets.catalog', { query, kind: 'video' }, f.folder)).toEqual([]);
    const details = formalAssets(db, 'assets.get', { assetId }, f.folder);
    expect(details).toMatchObject([
      { id: assetId, displayName: asset.display_name, revision: asset.metadata_revision },
    ]);
    const attached = formalAssets(db, 'assets.manuscriptAttachments', { manuscriptId }, f.folder);
    expect(attached).toMatchObject(
      links.entries.map(({ link }) => ({ linkId: link.id, manuscriptId, asset: all[0] })),
    );
    const references = formalAssets(db, 'assets.uses', { assetId }, f.folder);
    expect(references).toHaveLength(2);
    expect(references).toMatchObject(
      uses.map(({ id, origin, location }) => ({ id, origin, location: location?.target })),
    );
    const candidates = formalAssets(db, 'assets.targets', { kind: 'manuscript' }, f.folder);
    expect(candidates).toMatchObject(targets.entries.map(({ target }) => target));
    expect(JSON.stringify([all, details, attached, references, candidates])).not.toMatch(
      /coverage-entry|sha256|filename|relpath|coverage bytes|capture|file_id/,
    );
  });
});

function alias(f: ReturnType<typeof fixture>) {
  const original = linkSharedAsset(f).assetId;
  f.db
    .prepare(
      `INSERT INTO project_assets(id,file_id,display_name,created_at,updated_at)
  SELECT 'alias',file_id,'Coverage attachment alias',created_at,updated_at FROM project_assets WHERE id=?`,
    )
    .run(original);
  return original;
}
it('omits sensitive assets even under a second alias and rejects out-of-scope queries', () => {
  const f = fixture();
  const assetId = alias(f);
  const db = f.db;
  const manuscriptId = f.a.scope.slice(11);
  db.prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')").run(assetId);
  expect(formalAssets(db, 'assets.catalog', { query: 'Coverage attachment' }, f.folder)).toEqual(
    [],
  );
  expect(formalAssets(db, 'assets.manuscriptAttachments', { manuscriptId }, f.folder)).toEqual([]);
  const reject = (command: string, args: Record<string, string>) => {
    expect(() => formalAssets(db, command, args, f.folder)).toThrow(InvalidReadScope);
  };
  reject('assets.get', { assetId });
  reject('assets.get', { assetId: 'alias' });
  reject('assets.uses', { assetId });
  reject('assets.targets', { kind: 'lexeme' });
  reject('assets.manuscriptAttachments', { manuscriptId: 'absent' });
  reject('assets.catalog', { deleted: 'true' });
  reject('assets.catalog', { kind: 'unknown' });
  reject('assets.reminders', { assetId });
  reject('assets.get', { assetId: 'missing' });
  reject('assets.inspect', { assetId });
});
it('lists due reminder IDs without exposing recycled content or acknowledging the reminder', () => {
  const f = fixture();
  alias(f);
  const assetId = 'alias';
  f.db
    .prepare(
      "UPDATE project_assets SET deleted_at='2020-01-01T00:00:00.000Z',retain_until='2020-01-08T00:00:00.000Z' WHERE id=?",
    )
    .run(assetId);
  const desktop = f.call<ProjectAssetRow[]>('assets.reminders');
  const reminders = formalAssets(f.db, 'assets.reminders', {}, f.folder);
  expect(reminders).toEqual([
    {
      id: assetId,
      retainUntil: '2020-01-08T00:00:00.000Z',
      reminderShownAt: null,
      revision: desktop[0]!.metadata_revision,
      generation: desktop[0]!.lifecycle_generation,
    },
  ]);
  expect(f.call('assets.reminders')).toEqual(desktop);
  expect(() => formalAssets(f.db, 'assets.get', { assetId }, f.folder)).toThrow(InvalidReadScope);
  f.db
    .prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')")
    .run(assetId);
  expect(formalAssets(f.db, 'assets.reminders', {}, f.folder)).toEqual([]);
});
