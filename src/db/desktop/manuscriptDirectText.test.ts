// @vitest-environment node
import { afterEach, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, tempFolder, linkSharedAsset } from './historyCoverage.fixture';
import { manuscriptScope } from './sessionHistory';
import { exportDesktopJym, importDesktopJym } from './projectExchange';
import { openDesktopSession, requireDesktopSession, closeDesktopSession } from './projectSession';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import type { AssetSnapshot } from './projectAssets';

afterEach(() => vi.unstubAllEnvs());
type Db = ReturnType<typeof fixture>['db'];
function status(db: Db, id: string) {
  return db
    .prepare(
      'SELECT direct_text AS direct,cloud_processing AS cloud,asset_id AS source,metadata_revision AS revision FROM manuscripts WHERE id=?',
    )
    .get(id);
}
const permitted = { direct: 1, cloud: 'allow', source: null };
const cleared = { direct: 0, cloud: 'unknown' };
function rename(f: ReturnType<typeof fixture>, id: string) {
  const metadata = f.call<import('./metadataSnapshot').MetadataSnapshot>(
    'manuscripts.metadata.get',
    { id },
  );
  f.call('manuscripts.metadata.update', {
    id,
    operationId: 'rename',
    expectedRevision: metadata.revision,
    expectedGeneration: metadata.lifecycleGeneration,
    patch: {
      title: 'Before binding',
      objectLanguages: metadata.objectLanguages,
      workingLanguages: metadata.workingLanguages,
      newLanguages: [],
    },
  });
}
function setup(configured = false) {
  const f = fixture();
  const roles = [{ languageId: 'synthetic-fixture-language', orthographyId: null }];
  const input = { title: { und: 'Direct' }, operationId: 'direct' };
  const id = configured
    ? f.call<{ manuscript: { id: string } }>('manuscripts.createConfigured', {
        ...input,
        mode: 'text',
        assetId: null,
        objectLanguages: roles,
        workingLanguages: roles,
        newLanguages: [],
        fieldValues: {},
      }).manuscript.id
    : f.call<{ id: string }>('manuscripts.createText', input).id;
  const assetId = (
    f.db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(f.media.id) as { id: string }
  ).id;
  const read = () => status(f.db, id);
  expect(read()).toMatchObject({ direct: 1, cloud: 'unknown', source: null });
  // A valid explicit grant, as in a full backup. There is no permission editor yet.
  f.db.prepare("UPDATE manuscripts SET cloud_processing='allow' WHERE id=?").run(id);
  const scope = manuscriptScope(id);
  const step = (side: 'undo' | 'redo', operationId: string) =>
    f.call('history.' + side, f.request(scope, side, operationId));
  const preview = () =>
    f.call<{ baseline: string }>('manuscripts.attachMediaPreview', { id, assetId }).baseline;
  const attach = (baseline = preview()) =>
    f.call('manuscripts.attachMedia', { id, assetId, baseline, operationId: 'bind' });
  const asset = () => f.call<AssetSnapshot>('assets.get', { assetId });
  const link = (targetAsset = assetId) =>
    f.call('assets.link', {
      assetId: targetAsset,
      assetExpectedRevision: f.call<AssetSnapshot>('assets.get', { assetId: targetAsset }).asset
        .metadata_revision,
      target: { kind: 'manuscript', id },
      operationId: 'link',
    });
  const unlink = () => {
    const l = asset().links.find((l) => l.manuscript_id === id)!;
    f.call('assets.unlink', {
      assetId,
      assetExpectedRevision: asset().asset.metadata_revision,
      linkId: l.id,
      linkExpectedRevision: l.revision,
      operationId: 'unlink',
    });
  };
  return { f, id, assetId, read, step, preview, attach, scope, asset, link, unlink };
}

it('installs a full JYM, binds the restored text and never regrants on ordinary detach', () => {
  const { f, id, assetId } = setup(true);
  const folder = tempFolder('direct-restore-');
  importDesktopJym(folder, exportDesktopJym(f.db, f.folder, 'backup'));
  const opened = () => openDesktopSession(folder, [folder]).sessionId;
  let session = opened();
  const read = () => status(requireDesktopSession(session).db, id);
  expect(read()).toMatchObject(permitted);
  const { baseline } = callDesktopFixture(session, 'manuscripts.attachMediaPreview', {
    id,
    assetId,
  }) as { baseline: string };
  callDesktopFixture(session, 'manuscripts.attachMedia', {
    id,
    assetId,
    baseline,
    operationId: 'attach',
  });
  expect(read()).toMatchObject({ ...cleared, source: assetId });
  closeDesktopSession(session);
  session = opened();
  expect(read()).toMatchObject({ ...cleared, source: assetId });
  const detach = callDesktopFixture(session, 'manuscripts.detachMediaPreview', { id }) as {
    baseline: string;
  };
  callDesktopFixture(session, 'manuscripts.detachMedia', {
    id,
    baseline: detach.baseline,
    operationId: 'detach',
  });
  closeDesktopSession(session);
  session = opened();
  expect(read()).toMatchObject({ ...cleared, source: null });
});

it('invalidates a changed permission preview, checks the recorded revision and replays binding', () => {
  const { f, id, assetId, read, step, preview, attach, scope } = setup();
  const ticket = preview();
  f.db.prepare("UPDATE manuscripts SET cloud_processing='deny' WHERE id=?").run(id);
  expect(() => attach(ticket)).toThrow(/stale/);
  expect(read()).toMatchObject({ direct: 1, cloud: 'deny' });
  attach();
  expect(read()).toMatchObject({ ...cleared, source: assetId, revision: 1 });
  step('undo', 'back');
  expect(read()).toMatchObject({ direct: 1, cloud: 'deny', revision: 2 });
  step('redo', 'forward');
  expect(read()).toMatchObject({ ...cleared, source: assetId, revision: 3 });
  const history = f.state(scope);
  f.db.prepare('UPDATE manuscripts SET metadata_revision=metadata_revision+1 WHERE id=?').run(id);
  expect(() => step('undo', 'stale')).toThrow(/stale/);
  expect(f.state(scope)).toEqual(history);
  expect(
    f.db.prepare("SELECT 1 FROM edit_receipts WHERE operation_id='stale'").get(),
  ).toBeUndefined();
  f.reopen();
  expect(read()).toMatchObject({ ...cleared, source: assetId });
});

it('links a material and revokes the grant in the same reversible step', () => {
  const { f, id, assetId, read, step } = setup();
  const asset = () => f.call<AssetSnapshot>('assets.get', { assetId });
  f.call('assets.link', {
    assetId,
    assetExpectedRevision: asset().asset.metadata_revision,
    target: { kind: 'manuscript', id },
    operationId: 'link',
  });
  expect(read()).toMatchObject(cleared);
  step('undo', 'undo-link');
  expect(read()).toMatchObject(permitted);
  step('redo', 'redo-link');
  expect(read()).toMatchObject(cleared);
  const link = asset().links.find((l) => l.manuscript_id === id)!;
  f.call('assets.unlink', {
    assetId,
    assetExpectedRevision: asset().asset.metadata_revision,
    linkId: link.id,
    linkExpectedRevision: link.revision,
    operationId: 'unlink',
  });
  f.reopen();
  expect(read()).toMatchObject({ ...cleared, source: null });
});

it.each(['cancel', 'complete', 'restart', 'stale'])(
  'loses eligibility during source alignment and handles %s',
  (kind) => {
    vi.stubEnv('VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED', '1');
    const { f, id, assetId, read, step } = setup(true);
    const layer = f.call<{ id: string }>('layers.create', {
      manuscriptId: id,
      key: 'tx',
      name: { und: 'Text' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    f.call('units.create', { layerId: layer.id, startMs: 100, endMs: 200, text: 'sample' });
    const { id: alignmentId } = f.call<{ id: string }>('manuscripts.beginSourceAlignment', {
      manuscriptId: id,
      assetId,
      expectedLifecycle: 0,
      operationId: 'begin',
    });
    expect(read()).toMatchObject({ ...cleared, source: assetId });
    const args = { manuscriptId: id, alignmentId };
    f.call('manuscripts.saveSourceAlignment', {
      ...args,
      offsetMs: 1,
      expectedRevision: 0,
      operationId: 'save',
    });
    if (kind === 'restart') f.reopen();
    const finish = kind === 'cancel' ? 'cancel' : 'complete';
    f.call('manuscripts.' + finish + 'SourceAlignment', {
      ...args,
      expectedRevision: 1,
      operationId: 'finish',
    });
    if (kind === 'stale') {
      f.db
        .prepare('UPDATE manuscripts SET metadata_revision=metadata_revision+1 WHERE id=?')
        .run(id);
      rename(f, id);
      step('undo', 'undo-rename');
      expect(() => step('undo', 'undo-complete')).toThrow(/stale/);
    } else if (kind !== 'cancel') {
      step('undo', 'undo-complete');
      expect(read()).toMatchObject(kind === 'restart' ? { ...cleared, source: null } : permitted);
      step('redo', 'redo-complete');
    }
    f.reopen();
    expect(read()).toMatchObject({ ...cleared, source: kind === 'cancel' ? null : assetId });
  },
);

it('preserves the grant through a verified attach, detach and metadata history chain', () => {
  const { f, id, attach, read, step } = setup(true);
  rename(f, id);
  attach();
  const { baseline } = f.call<{ baseline: string }>('manuscripts.detachMediaPreview', { id });
  f.call('manuscripts.detachMedia', { id, baseline, operationId: 'detach' });
  expect(read()).toMatchObject(cleared);
  step('undo', 'undo-detach');
  step('undo', 'undo-attach');
  expect(read()).toMatchObject(permitted);
  step('undo', 'undo-rename');
  step('redo', 'redo-rename');
  step('redo', 'redo-attach');
  step('redo', 'redo-detach');
  f.reopen();
  expect(read()).toMatchObject({ ...cleared, source: null });
});

it.each(['asset', 'lifecycle', 'link'])(
  'does not restore a grant after a conflicting %s change',
  (kind) => {
    const { f, id, assetId, attach, read, step, scope } = setup();
    attach();
    const history = f.state(scope);
    if (kind === 'asset')
      f.db
        .prepare('UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=?')
        .run(assetId);
    if (kind === 'lifecycle')
      f.db
        .prepare('UPDATE manuscripts SET lifecycle_generation=lifecycle_generation+1 WHERE id=?')
        .run(id);
    if (kind === 'link')
      f.db
        .prepare(
          "INSERT INTO project_asset_links(id,asset_id,manuscript_id,created_at,updated_at) VALUES('late',?,?,?,?)",
        )
        .run(assetId, id, 'now', 'now');
    expect(() => step('undo', 'late')).toThrow(/stale/);
    expect(f.state(scope)).toEqual(history);
    expect(read()).toMatchObject({ ...cleared, source: assetId });
  },
);

it.each([
  'attach-rename',
  'link-rename',
  'attach-detach',
  'link-unlink',
  'attach-link',
  'link-delete',
  'attach-delete',
  'attach-patch',
  'link-patch',
])('rebases only an adjacent, verified %s transition', (caseName) => {
  for (const conflict of [false, true]) {
    const { f, id, assetId, read, step, attach, scope, asset, link, unlink } = setup(true);
    const [first, second] = caseName.split('-');
    if (first === 'attach') attach();
    else link();
    if (conflict) {
      if (second === 'rename')
        f.db
          .prepare('UPDATE manuscripts SET metadata_revision=metadata_revision+1 WHERE id=?')
          .run(id);
      else if (second === 'detach' || second === 'delete')
        f.db
          .prepare('UPDATE manuscripts SET lifecycle_generation=lifecycle_generation+1 WHERE id=?')
          .run(id);
      else
        f.db
          .prepare('UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=?')
          .run(assetId);
    }
    switch (second) {
      case 'rename':
        rename(f, id);
        break;
      case 'detach': {
        const { baseline } = f.call<{ baseline: string }>('manuscripts.detachMediaPreview', { id });
        f.call('manuscripts.detachMedia', { id, baseline, operationId: 'detach' });
        break;
      }
      case 'link':
        link();
        break;
      case 'unlink':
        unlink();
        break;
      case 'delete':
        f.call('manuscripts.delete', { id, operationId: 'delete' });
        break;
      case 'patch':
        f.call('assets.patch', {
          assetId,
          operationId: 'rename-asset',
          assetExpectedGeneration: asset().asset.lifecycle_generation,
          assetExpectedRevision: asset().asset.metadata_revision,
          patch: { displayName: 'Changed' },
        });
        break;
    }
    if (second === 'patch')
      f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-second'));
    else step('undo', 'undo-second');
    const before = f.state(scope);
    if (conflict) {
      expect(() => step('undo', 'undo-first')).toThrow(/stale/);
      expect(f.state(scope)).toEqual(before);
    } else step('undo', 'undo-first');
    f.reopen();
    expect(read()).toMatchObject(conflict ? cleared : permitted);
  }
});

it('blocks redo after the previously bound asset revision changes', () => {
  const { f, assetId, attach, step, read } = setup();
  attach();
  step('undo', 'back');
  f.db
    .prepare('UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=?')
    .run(assetId);
  expect(() => step('redo', 'stale')).toThrow(/stale/);
  f.reopen();
  expect(read()).toMatchObject(permitted);
});

it('does not regrant after replacing an attachment with another digest', () => {
  const { f, link, step, read } = setup(true);
  const { assetId } = linkSharedAsset(f);
  link(assetId);
  const bytes = Buffer.from('Coverage bytez');
  const digest = createHash('sha256').update(bytes).digest('hex');
  const relpath = 'attachments/objects/' + digest;
  writeFileSync(join(f.folder, relpath), bytes);
  f.db
    .prepare(
      'UPDATE attachment_files SET sha256=?,relpath=? WHERE id=(SELECT file_id FROM project_assets WHERE id=?)',
    )
    .run(digest, relpath, assetId);
  expect(() => step('undo', 'undo-link')).toThrow(/stale/);
  f.reopen();
  expect(read()).toMatchObject(cleared);
});

it.each(['link', 'undo', 'redo'] as const)(
  'rejects a lost asset revision on %s and accepts the same operation after rollback',
  (direction) => {
    const { f, link, read, step, asset } = setup(true);
    if (direction !== 'link') link();
    if (direction === 'redo') step('undo', 'prepare-redo');
    const before = { asset: asset(), permission: read(), history: f.histories() };
    const perform = () => (direction === 'link' ? link() : step(direction, 'lost-revision'));
    f.db.exec(
      'CREATE TEMP TRIGGER lost_revision BEFORE UPDATE OF metadata_revision ON project_assets BEGIN SELECT RAISE(IGNORE); END',
    );
    expect(perform).toThrow('asset revision readback failed');
    expect({ asset: asset(), permission: read(), history: f.histories() }).toEqual(before);
    f.db.exec('DROP TRIGGER lost_revision');
    perform();
    f.reopen();
    expect(asset().asset.metadata_revision).toBe(before.asset.asset.metadata_revision + 1);
    expect(asset().links).toHaveLength(
      direction === 'undo' ? before.asset.links.length - 1 : before.asset.links.length + 1,
    );
    expect(read()).toMatchObject(direction === 'undo' ? permitted : cleared);
  },
);

it.each(['INSERT', 'DELETE'])(
  'rejects a lost link %s before committing the permission or receipt',
  (verb) => {
    const { f, link, unlink, asset, read } = setup(true);
    if (verb === 'DELETE') link();
    const perform = verb === 'DELETE' ? unlink : link;
    const before = { asset: asset(), permission: read(), history: f.histories() };
    f.db.exec(
      'CREATE TEMP TRIGGER skipped BEFORE ' +
        verb +
        ' ON project_asset_links BEGIN SELECT RAISE(IGNORE); END',
    );
    expect(perform).toThrow('readback failed');
    expect({ asset: asset(), permission: read(), history: f.histories() }).toEqual(before);
    f.db.exec('DROP TRIGGER skipped');
    perform();
    f.reopen();
    expect(asset().links).toHaveLength(before.asset.links.length + (verb === 'DELETE' ? -1 : 1));
    expect(read()).toMatchObject(cleared);
  },
);
