import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import type { AssetSnapshot } from './projectAssets';
import type { UnitAssetUse } from './projectAssetAllocation';
import type { historyState } from './sessionHistory';
const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  roots.splice(0).forEach((root) => rmSync(root, { recursive: true, force: true }));
});
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-asset-allocation-'));
  roots.push(root);
  const { sessionId } = openDesktopSession(root, [root]);
  const db = requireDesktopSession(sessionId).db;
  const call = <T>(method: string, input: unknown = {}) =>
    callDesktopFixture(sessionId, method, input) as T;
  const manuscript = call<{ id: string }>('manuscripts.create', { title: { und: 'Synthetic' } });
  const layer = call<{ id: string }>('layers.create', {
    manuscriptId: manuscript.id,
    key: 'text',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  const create = (text: string) =>
    call<{ id: string }>('units.create', { layerId: layer.id, text });
  const unit = create('abcd');
  call('lexicon.saveEntry', { id: 'entry', entry: { headword: 'entry', senses: [] } });
  call('attachments.publish', {
    lexemeId: 'entry',
    displayName: 'Asset',
    kind: 'document',
    mimeType: 'text/plain',
    bytes: Buffer.from('synthetic'),
    operationId: crypto.randomUUID(),
  });
  const asset = call<AssetSnapshot['asset'][]>('assets.list')[0]!;
  const get = () => call<AssetSnapshot>('assets.get', { assetId: asset.id });
  const link = (id: string, note: string) =>
    call('assets.link', {
      assetId: asset.id,
      assetExpectedRevision: get().asset.metadata_revision,
      target: { kind: 'unit', id },
      information: { purposeNote: note, additionalRestriction: 'Ask first' },
      operationId: crypto.randomUUID(),
    });
  link(unit.id, 'Original note');
  const scope = `manuscript/${manuscript.id}`;
  const history = (direction: 'undo' | 'redo') => {
    const state = (scopeId: string) =>
      call<ReturnType<typeof historyState>>('history.state', { scopeId });
    const frame = state(scope)[direction].at(-1)!;
    return call(`history.${direction}`, {
      scopeId: scope,
      frameId: frame.frameId,
      revisions: Object.fromEntries(frame.scopeIds.map((id) => [id, state(id).revision])),
      operationId: crypto.randomUUID(),
    });
  };
  return { db, call, get, link, unit, create, layer, manuscript, history };
}
it.each(['left', 'right', 'both'] as const)(
  'splits with explicit %s allocation in one shared undo/redo frame and reads back after reopen',
  (choice) => {
    const f = fixture();
    const preview = f.call<{ baseline: string; assetUses: UnitAssetUse[] }>('units.splitPreview', {
      unitId: f.unit.id,
    });
    const plan = preview.assetUses.map((use) => ({
      linkId: use.linkId,
      assetExpectedRevision: use.assetExpectedRevision,
      linkExpectedRevision: use.linkExpectedRevision,
      choice,
    }));
    expect(() => f.call('units.split', { unitId: f.unit.id, cutIndex: 2 })).toThrow('allocation');
    const split = f.call<{ left: { id: string }; right: { id: string } }>('units.split', {
      unitId: f.unit.id,
      cutIndex: 2,
      assetAllocations: plan,
      operationId: crypto.randomUUID(),
    });
    const after = f.get();
    const ids = after.links
      .filter((link) => link.unit_id !== null)
      .map((link) => link.unit_id)
      .sort();
    expect(ids).toEqual(
      (choice === 'both'
        ? [split.left.id, split.right.id]
        : [choice === 'left' ? split.left.id : split.right.id]
      ).sort(),
    );
    f.history('undo');
    expect(
      f
        .get()
        .links.filter((link) => link.unit_id !== null)
        .map((link) => link.unit_id),
    ).toEqual([f.unit.id]);
    f.history('redo');
    expect(f.get().links.map(({ id, created_at }) => ({ id, created_at }))).toEqual(
      after.links.map(({ id, created_at }) => ({ id, created_at })),
    );
    expect(f.get().asset.metadata_revision).toBeGreaterThan(after.asset.metadata_revision);
    f.call('reopen');
    expect(
      f
        .get()
        .links.filter((link) => link.unit_id !== null)
        .map((link) => link.unit_id)
        .sort(),
    ).toEqual(ids);
  },
);
it('merges duplicate associations with explicitly reconciled notes and restores both original notes on undo', () => {
  const f = fixture();
  const other = f.create('efgh');
  f.link(other.id, 'Other note');
  const preview = f.call<{ baseline: string; assetUses: UnitAssetUse[] }>('units.mergePreview', {
    keepId: f.unit.id,
    removeId: other.id,
  });
  const input = {
    keepId: f.unit.id,
    removeId: other.id,
    baseline: preview.baseline,
    assetAllocations: preview.assetUses.map((use) => ({
      linkId: use.linkId,
      assetExpectedRevision: use.assetExpectedRevision,
      linkExpectedRevision: use.linkExpectedRevision,
      choice: 'merged',
      information: { purposeNote: 'Combined note', additionalRestriction: 'Ask first' },
    })),
    operationId: crypto.randomUUID(),
  };
  const merged = f.call<{ id: string }>('units.merge', input);
  expect(f.get().links.filter((link) => link.unit_id !== null)).toMatchObject([
    { unit_id: merged.id, purpose_note: 'Combined note', additional_restriction: 'Ask first' },
  ]);
  f.history('undo');
  expect(
    f
      .get()
      .links.filter((link) => link.unit_id !== null)
      .map((link) => link.purpose_note)
      .sort(),
  ).toEqual(['Original note', 'Other note'].sort());
  f.history('redo');
  expect(f.get().links.filter((link) => link.unit_id !== null)).toHaveLength(1);
});
it('rolls structural units and associations back together when receipt commit fails and rejects stale allocations', () => {
  const f = fixture();
  const before = f.get();
  const use = f.call<{ assetUses: UnitAssetUse[] }>('units.splitPreview', { unitId: f.unit.id })
    .assetUses[0]!;
  const input = {
    unitId: f.unit.id,
    cutIndex: 2,
    operationId: crypto.randomUUID(),
    assetAllocations: [
      {
        linkId: use.linkId,
        assetExpectedRevision: use.assetExpectedRevision,
        linkExpectedRevision: use.linkExpectedRevision,
        choice: 'both',
      },
    ],
  };
  f.db.exec(
    "CREATE TEMP TRIGGER fail_split_receipt BEFORE INSERT ON edit_receipts WHEN NEW.kind='split' BEGIN SELECT RAISE(ABORT,'receipt failed'); END",
  );
  expect(() => f.call('units.split', input)).toThrow('receipt failed');
  expect(f.get()).toEqual(before);
  expect(f.db.prepare('SELECT 1 FROM units WHERE id=?').get(f.unit.id)).toBeDefined();
  f.db.exec('DROP TRIGGER fail_split_receipt');
  f.call('assets.patch', {
    assetId: before.asset.id,
    assetExpectedRevision: before.asset.metadata_revision,
    patch: { displayName: 'Changed' },
    operationId: crypto.randomUUID(),
  });
  expect(() => f.call('units.split', input)).toThrow('stale');
  expect(f.get().links).toEqual(before.links);
});

it('retargets shared asset history after structural replay without losing original associations', () => {
  const f = fixture();
  const use = f.call<{ assetUses: UnitAssetUse[] }>('units.splitPreview', { unitId: f.unit.id })
    .assetUses[0]!;
  f.call('units.split', {
    unitId: f.unit.id,
    cutIndex: 2,
    assetAllocations: [
      {
        linkId: use.linkId,
        assetExpectedRevision: use.assetExpectedRevision,
        linkExpectedRevision: use.linkExpectedRevision,
        choice: 'both',
      },
    ],
    operationId: crypto.randomUUID(),
  });
  f.history('undo'); // Restore the original unit and association.
  f.history('undo'); // Undo the preceding association creation in the same shared book.
  expect(f.get().links.filter((link) => link.unit_id !== null)).toHaveLength(0);
  f.history('redo');
  f.history('redo');
  expect(f.get().links.filter((link) => link.unit_id !== null)).toHaveLength(2);
});

it.each(['same', 'different'] as const)(
  'preserves a surviving child association to the %s asset through merge and shared undo/redo',
  (kind) => {
    const f = fixture();
    const other = f.create('efgh');
    const layer = f.call<{ id: string }>('layers.create', {
      manuscriptId: f.manuscript.id,
      key: 'child',
      name: { und: 'Child' },
      tierType: 'symbolic-subdivision',
      contentType: 'transcription',
      hosts: [{ hostLayerId: f.layer.id }],
    });
    const child = f.call<{ id: string }>('units.create', {
      layerId: layer.id,
      parentUnitId: f.unit.id,
      text: 'child',
    });
    let childAsset = f.get().asset;
    if (kind === 'different') {
      f.call('lexicon.saveEntry', { id: 'child-entry', entry: { headword: 'child', senses: [] } });
      f.call('attachments.publish', {
        lexemeId: 'child-entry',
        displayName: 'Child asset',
        kind: 'document',
        mimeType: 'text/plain',
        bytes: Buffer.from('different child content'),
        operationId: crypto.randomUUID(),
      });
      childAsset = f.call<AssetSnapshot['asset'][]>('assets.list', { query: 'Child asset' })[0]!;
    }
    f.call('assets.link', {
      assetId: childAsset.id,
      assetExpectedRevision: childAsset.metadata_revision,
      target: { kind: 'unit', id: child.id },
      information: {
        purposeNote: 'Child-specific note',
        additionalRestriction: 'Child-only restriction',
      },
      operationId: crypto.randomUUID(),
    });
    const getChildLink = () =>
      f
        .call<AssetSnapshot>('assets.get', { assetId: childAsset.id })
        .links.find((link) => link.unit_id === child.id)!;
    const original = getChildLink();
    const preview = f.call<{ assetUses: UnitAssetUse[] }>('units.mergePreview', {
      keepId: f.unit.id,
      removeId: other.id,
    });
    expect(preview.assetUses.map((use) => use.unitId)).toEqual([f.unit.id]);
    const merged = f.call<{ id: string }>('units.merge', {
      keepId: f.unit.id,
      removeId: other.id,
      assetAllocations: preview.assetUses.map((use) => ({
        linkId: use.linkId,
        assetExpectedRevision: use.assetExpectedRevision,
        linkExpectedRevision: use.linkExpectedRevision,
        choice: 'merged',
        information: { purposeNote: 'Merged root note', additionalRestriction: null },
      })),
      operationId: crypto.randomUUID(),
    });
    expect(getChildLink()).toEqual(original);
    expect(f.db.prepare('SELECT parent_unit_id FROM units WHERE id=?').get(child.id)).toEqual({
      parent_unit_id: merged.id,
    });
    f.history('undo');
    expect(getChildLink()).toEqual(original);
    expect(f.db.prepare('SELECT parent_unit_id FROM units WHERE id=?').get(child.id)).toEqual({
      parent_unit_id: f.unit.id,
    });
    f.history('redo');
    expect(getChildLink()).toEqual(original);
  },
);

it('replays a split with an unchanged child association and reads it back after reopen', () => {
  const f = fixture();
  const layer = f.call<{ id: string }>('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'child',
    name: { und: 'Child' },
    tierType: 'symbolic-subdivision',
    contentType: 'transcription',
    hosts: [{ hostLayerId: f.layer.id }],
  });
  const child = f.call<{ id: string }>('units.create', {
    layerId: layer.id,
    parentUnitId: f.unit.id,
    text: 'child',
  });
  const rootLink = f.get().links.find((link) => link.unit_id === f.unit.id)!;
  f.call('assets.unlink', {
    assetId: rootLink.asset_id,
    linkId: rootLink.id,
    assetExpectedRevision: f.get().asset.metadata_revision,
    linkExpectedRevision: rootLink.revision,
    operationId: crypto.randomUUID(),
  });
  f.link(child.id, 'Child note');
  const original = f.get().links.find((link) => link.unit_id === child.id)!;
  const preview = f.call<{ baseline: string; assetUses: UnitAssetUse[] }>('units.splitPreview', {
    unitId: f.unit.id,
  });
  const split = f.call<{ right: { id: string } }>('units.split', {
    unitId: f.unit.id,
    baseline: preview.baseline,
    childSplitIndex: 0,
    cutIndex: 2,
    assetAllocations: preview.assetUses.map((use) => ({
      linkId: use.linkId,
      assetExpectedRevision: use.assetExpectedRevision,
      linkExpectedRevision: use.linkExpectedRevision,
      choice: 'both',
    })),
    operationId: crypto.randomUUID(),
  });
  f.history('undo');
  f.history('redo');
  expect(preview.assetUses).toEqual([]);
  f.call('reopen');
  expect(f.call('units.get', { id: child.id })).toMatchObject({ parentUnitId: split.right.id });
  expect(f.get().links.filter((link) => link.unit_id !== null)).toEqual([original]);
});

it('offers allocations only to timed descendants that cross the cut', () => {
  const f = fixture();
  const root = f.call<{ id: string }>('units.create', {
    layerId: f.layer.id,
    startMs: 0,
    endMs: 3000,
    text: 'abcd',
  });
  const layer = f.call<{ id: string }>('layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'timed-child',
    name: { und: 'Timed child' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    hosts: [{ hostLayerId: f.layer.id }],
  });
  const child = (startMs: number, endMs: number) =>
    f.call<{ id: string }>('units.create', {
      parentUnitId: root.id,
      layerId: layer.id,
      startMs,
      endMs,
      text: 'child',
    }).id;
  const retained = child(0, 1000);
  const crossing = child(1000, 3000);
  f.link(retained, 'Retained');
  f.link(crossing, 'Crossing');
  const preview = f.call<{ assetUses: UnitAssetUse[] }>('units.splitPreview', {
    unitId: root.id,
    time: 1500,
  });
  expect(preview.assetUses.map((use) => use.unitId)).toEqual([crossing]);
  const before = f.get().links.find((link) => link.unit_id === retained);
  const split = f.call<{ left: { id: string } }>('units.split', {
    unitId: root.id,
    time: 1500,
    cutIndex: 2,
    assetAllocations: preview.assetUses.map((use) => ({
      linkId: use.linkId,
      assetExpectedRevision: use.assetExpectedRevision,
      linkExpectedRevision: use.linkExpectedRevision,
      choice: 'both',
    })),
    operationId: crypto.randomUUID(),
  });
  f.history('undo');
  f.history('redo');
  f.call('reopen');
  expect(f.call('units.get', { id: retained })).toMatchObject({ parentUnitId: split.left.id });
  expect(f.get().links.find((link) => link.unit_id === retained)).toEqual(before);
  expect(f.get().links.filter((link) => link.purpose_note === 'Crossing')).toHaveLength(2);
});
