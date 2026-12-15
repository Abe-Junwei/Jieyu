import { readAssetCapture } from './assetCapture';
import {
  exportDesktopJym,
  exportDesktopManuscriptJyt,
  importDesktopJym,
  importDesktopJyt,
} from './projectExchange';
import { openProject } from './openProject';
import { createDesktopClient } from './client';
import type { historyState } from './sessionHistory';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import { callDesktopFixture as callDesktopSession } from '../../test/desktopLayerFixture';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import type { AssetSnapshot } from './projectAssets';
const roots: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  resetDesktopSessions();
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});
function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-asset-operations-'));
  roots.push(dir);
  const { sessionId } = openDesktopSession(dir, [dir]);
  const call = <T = unknown>(method: string, input: unknown = {}) =>
    callDesktopSession(sessionId, method, input) as T;
  const db = requireDesktopSession(sessionId).db;
  declareFixtureRoles(db);
  call('lexicon.saveEntry', { id: 'entry', entry: { headword: 'entry', senses: [] } });
  const manuscripts = ['first', 'second'].map((name) =>
    call<{ id: string }>('manuscripts.create', { title: { und: name } }),
  );
  const layer = call<{ id: string }>('layers.create', {
    manuscriptId: manuscripts[1]!.id,
    key: 'text',
    name: { und: 'Text' },
    tierType: 'symbolic-association',
    contentType: 'transcription',
  });
  const unit = call<{ id: string }>('units.create', { layerId: layer.id, text: 'unit' });
  declareFixtureRoles(db);
  call('attachments.publish', {
    lexemeId: 'entry',
    displayName: 'Original',
    kind: 'document',
    mimeType: 'text/plain',
    bytes: Buffer.from('original'),
    operationId: 'import',
  });
  const asset = db.prepare('SELECT id FROM project_assets').get() as { id: string };
  const project = db.prepare('SELECT id FROM project').get() as { id: string };
  const get = () => call<AssetSnapshot>('assets.get', { assetId: asset.id });
  const input = () => ({
    assetId: asset.id,
    assetExpectedRevision: get().asset.metadata_revision,
    operationId: randomUUID(),
  });
  const scope = `project/${project.id}` as const;
  const state = (scopeId: string = scope) =>
    call<ReturnType<typeof historyState>>('history.state', { scopeId });
  const request = (direction: 'undo' | 'redo', scopeId = scope) => {
    const frame = state(scopeId)[direction].at(-1)!;
    return {
      scopeId,
      frameId: frame.frameId,
      revisions: Object.fromEntries(frame.scopeIds.map((id) => [id, state(id).revision])),
      operationId: randomUUID(),
    };
  };
  const link = (kind: 'project' | 'manuscript' | 'unit' | 'lexeme', id: string) =>
    call<AssetSnapshot>('assets.link', { ...input(), target: { kind, id } });
  const linkInput = (id: string) => {
    const current = get(),
      row = current.links.find((link) => link.id === id)!;
    return { ...input(), linkId: id, linkExpectedRevision: row.revision };
  };
  return {
    dir,
    sessionId,
    db,
    call,
    get,
    input,
    patchInput: () => ({ ...input(), assetExpectedGeneration: get().asset.lifecycle_generation }),
    manuscripts,
    unit,
    layer,
    project,
    scope,
    state,
    request,
    link,
    linkInput,
  };
}
it('patches only editable information and reads it back after reopen', () => {
  const f = fixture();
  f.call('assets.patch', {
    assetId: (f.db.prepare('SELECT id FROM project_assets').get() as { id: string }).id,
    assetExpectedRevision: 1,
    operationId: 'patch',
    assetExpectedGeneration: f.get().asset.lifecycle_generation,
    patch: { displayName: 'New name', sourceText: 'Source', licenseText: '   ' },
  });
  expect(f.get().asset).toMatchObject({
    display_name: 'New name',
    source_text: 'Source',
    license_text: null,
    metadata_revision: 2,
  });
  f.call('reopen');
  expect(f.get().asset.display_name).toBe('New name');
});

it('keeps manuscript attachments and dictionary compatibility, patches dictionary notes and retains a zero-link asset after reopen', () => {
  const f = fixture();
  f.link('manuscript', f.manuscripts[0]!.id);
  f.link('manuscript', f.manuscripts[1]!.id);
  let current = f.get();
  expect(current.links).toHaveLength(3);
  const row = current.links.find((link) => link.lexeme_id === 'entry')!;
  current = f.call<AssetSnapshot>('assets.linkPatch', {
    ...f.linkInput(row.id),
    patch: { purposeNote: 'Context', additionalRestriction: 'Ask before sharing' },
  });
  expect(current.links.find((link) => link.id === row.id)).toMatchObject({
    purpose_note: 'Context',
    additional_restriction: 'Ask before sharing',
    revision: 1,
  });
  for (const link of current.links) f.call('assets.unlink', f.linkInput(link.id));
  expect(f.get().links).toEqual([]);
  expect(f.call<AssetSnapshot['asset'][]>('assets.list', {}).map((asset) => asset.id)).toContain(
    current.asset.id,
  );
  f.call('reopen');
  expect(f.get().links).toEqual([]);
});

it('uses one stable frame across every affected manuscript and rejects undo across a later manuscript edit', () => {
  const f = fixture();
  f.link('manuscript', f.manuscripts[0]!.id);
  f.link('manuscript', f.manuscripts[1]!.id);
  const patched = f.call<AssetSnapshot>('assets.patch', {
    ...f.patchInput(),
    patch: { displayName: 'Shared' },
  });
  const frame = f.state().undo.at(-1)!;
  expect([...frame.scopeIds].sort()).toEqual(
    [f.scope, ...f.manuscripts.map((item) => `manuscript/${item.id}`)].sort(),
  );
  f.call('history.undo', f.request('undo'));
  expect(f.get().asset.display_name).toBe('Original');
  expect(f.get().asset.metadata_revision).toBeGreaterThan(patched.asset.metadata_revision);
  expect(f.state().redo.at(-1)!.frameId).toBe(frame.frameId);
  f.call('history.redo', f.request('redo'));
  expect(f.get().asset.display_name).toBe('Shared');
  f.call('units.updateText', {
    unitId: f.unit.id,
    text: 'Later manuscript edit',
    operationId: 'later',
  });
  expect(() => f.call('history.undo', f.request('undo'))).toThrow('history revision is stale');
  expect(f.get().asset.display_name).toBe('Shared');
});

it('keeps base restrictions when an additional restriction is cleared, including undo and redo', () => {
  const f = fixture();
  f.call('assets.patch', {
    ...f.patchInput(),
    patch: { accessText: 'Project only', licenseText: 'Ask permission' },
  });
  let link = f.get().links.find((row) => row.lexeme_id !== null)!;
  f.call('assets.linkPatch', {
    ...f.linkInput(link.id),
    patch: { additionalRestriction: 'Anonymize first' },
  });
  f.call('assets.linkPatch', { ...f.linkInput(link.id), patch: { additionalRestriction: '  ' } });
  expect(f.get().asset.access_text).toBe('Project only');
  expect(f.get().links.find((row) => row.id === link.id)!.additional_restriction).toBe(null);
  f.call('history.undo', f.request('undo'));
  expect(f.get().links.find((row) => row.id === link.id)!.additional_restriction).toBe(
    'Anonymize first',
  );
  f.call('history.redo', f.request('redo'));
  expect(f.get().asset.license_text).toBe('Ask permission');
});

it('rejects stale parent/link revisions, duplicate targets, cross-asset links and unavailable targets without mutation', () => {
  const f = fixture(),
    initial = f.get();
  expect(() =>
    f.call('assets.patch', {
      ...f.patchInput(),
      assetExpectedRevision: 0,
      patch: { description: 'stale' },
    }),
  ).toThrow('asset revision conflict');
  expect(() => f.link('lexeme', 'entry')).toThrow('already linked');
  for (const kind of ['manuscript', 'lexeme'] as const)
    expect(() => f.link(kind, 'foreign-project-id')).toThrow('target is missing');
  const row = initial.links[0]!;
  expect(() =>
    f.call('assets.linkPatch', {
      ...f.linkInput(row.id),
      linkExpectedRevision: 100,
      patch: { purposeNote: 'stale' },
    }),
  ).toThrow('link revision conflict');
  expect(() =>
    f.call('assets.unlink', { ...f.input(), linkId: 'unrelated-link', linkExpectedRevision: 0 }),
  ).toThrow('link is missing');
  f.db
    .prepare('UPDATE layers SET deleted_at=?,retain_until=? WHERE id=?')
    .run('2020-01-01', '2020-04-01', f.layer.id);
  expect(() => f.link('unit', f.unit.id)).toThrow('kind is invalid');
  f.db
    .prepare('UPDATE manuscripts SET deleted_at=?,retain_until=? WHERE id=?')
    .run('2020-01-01', '2020-04-01', f.manuscripts[0]!.id);
  expect(() => f.link('manuscript', f.manuscripts[0]!.id)).toThrow('target is missing');
  expect(f.get()).toEqual(initial);
});

it('restores the same link ID with higher versions and rejects an ABA request', () => {
  const f = fixture();
  const row = f.get().links.find((link) => link.lexeme_id !== null)!,
    old = f.linkInput(row.id);
  f.call('assets.unlink', old);
  f.call('history.undo', f.request('undo'));
  expect(f.get().links.find((link) => link.id === row.id)!.revision).toBeGreaterThan(
    old.linkExpectedRevision,
  );
  expect(() => f.call('assets.unlink', { ...old, operationId: randomUUID() })).toThrow(
    'asset revision conflict',
  );
  f.call('assets.unlink', old);
  expect(f.get().links.find((link) => link.id === row.id)).toBeDefined();
});

it('records a no-op receipt without advancing versions or adding history', () => {
  const f = fixture(),
    before = f.get(),
    book = f.state(),
    input = { ...f.patchInput(), patch: { displayName: 'Original', description: '  ' } };
  expect(f.call('assets.patch', input)).toEqual(before);
  expect(f.state()).toEqual(book);
  expect(f.call('assets.patch', input)).toEqual(before);
});

it('rolls back a failed receipt with all shared books and resolves a lost response through the client', async () => {
  const f = fixture();
  const before = f.get(),
    book = f.state();
  f.db.exec(
    "CREATE TEMP TRIGGER abort_asset_write BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'injected'); END",
  );
  expect(() =>
    f.call('assets.patch', { ...f.patchInput(), patch: { displayName: 'Failed' } }),
  ).toThrow('injected');
  expect(f.get()).toEqual(before);
  expect(f.state()).toEqual(book);
  f.db.exec('DROP TRIGGER abort_asset_write');
  let lose = true;
  const client = createDesktopClient({
    desktopCall: async (sessionId, method, args) => {
      const result = callDesktopSession(sessionId, method, args);
      if (lose && (method === 'assets.linkPatch' || method === 'assets.unlink')) {
        lose = false;
        throw new Error('lost reply');
      }
      return result;
    },
  });
  const row = f.get().links.find((link) => link.lexeme_id === 'entry')!;
  const { operationId, ...input } = f.linkInput(row.id);
  const changed = await client.patchProjectAssetLink(
    f.sessionId,
    { ...input, patch: { purposeNote: 'Recovered' } },
    operationId,
  );
  expect(changed.links.find((link) => link.id === row.id)!.purpose_note).toBe('Recovered');
  expect(f.get().asset.metadata_revision).toBe(before.asset.metadata_revision + 1);
  lose = true;
  const { operationId: unlinkId, ...unlink } = f.linkInput(row.id);
  await client.unlinkProjectAsset(f.sessionId, unlink, unlinkId);
  expect(f.get().links.find((link) => link.id === row.id)).toBeUndefined();
  expect(() =>
    f.call('assets.linkPatch', { ...input, operationId, patch: { purposeNote: 'Different' } }),
  ).toThrow('operation id conflict');
});

it.each([
  { patch: { fileId: 'change' } },
  { patch: { displayName: '  ' } },
  { patch: { description: 3 } },
  { patch: {} },
  { patch: { displayName: 'valid' }, assetExpectedRevision: 1.1 },
  { patch: { displayName: 'valid' }, assetExpectedRevision: -1 },
])('rejects invalid patch payloads at the public boundary: %j', (invalid) => {
  const f = fixture(),
    before = f.get();
  expect(() => f.call('assets.patch', { ...f.patchInput(), ...invalid })).toThrow();
  expect(f.get()).toEqual(before);
});

it('preserves information and selected association closure through full and manuscript exchange', () => {
  const f = fixture();
  f.link('manuscript', f.manuscripts[0]!.id);
  f.link('manuscript', f.manuscripts[1]!.id);
  f.call('assets.patch', {
    ...f.patchInput(),
    patch: {
      displayName: '独立资料',
      locationText: ' 河谷 ',
      capturePeriod: { startTime: '09' },
      description: 'Context',
      sourceText: 'Synthetic source',
      licenseText: 'Ask first',
      accessText: 'Project only',
    },
  });
  f.db
    .prepare('UPDATE project_assets SET metadata_revision=? WHERE id=?')
    .run(Number.MAX_SAFE_INTEGER, f.get().asset.id);
  const current = f.get();
  // A recycled record can share the same bytes without sharing capture metadata.
  f.db.exec(`INSERT INTO project_assets(id,file_id,display_name,created_at,updated_at)
    SELECT 'other',file_id,'Other',created_at,updated_at FROM project_assets;
    INSERT INTO fieldwork_metadata(id,asset_id,location_text) VALUES('other-row','other','Private');
    `);
  const recycled = f.call<AssetSnapshot>('assets.delete', {
    assetId: 'other',
    assetExpectedRevision: 1,
    assetExpectedGeneration: 0,
    operationId: randomUUID(),
  });
  expect(() =>
    f.db
      .prepare("UPDATE fieldwork_metadata SET location_text='Overflow' WHERE asset_id=?")
      .run(current.asset.id),
  ).toThrow();
  expect(f.get()).toEqual(current);
  const full = mkdtempSync(join(tmpdir(), 'jieyu-assets-full-'));
  roots.push(full);
  importDesktopJym(full, exportDesktopJym(f.db, f.dir));
  const restored = openProject(full);
  expect(readAssetCapture(restored.db, 'other')?.locationText).toBe('Private');
  expect(
    restored.db
      .prepare("SELECT metadata_revision,deleted_at FROM project_assets WHERE id='other'")
      .get(),
  ).toEqual({
    metadata_revision: recycled.asset.metadata_revision,
    deleted_at: recycled.asset.deleted_at,
  });
  expect(readAssetCapture(restored.db, current.asset.id)).toEqual(current.capture);
  expect(
    restored.db.prepare('SELECT * FROM project_assets WHERE id=?').get(current.asset.id),
  ).toEqual(current.asset);
  expect(
    restored.db
      .prepare('SELECT * FROM project_asset_links WHERE asset_id=? ORDER BY id')
      .all(current.asset.id),
  ).toEqual(current.links);
  restored.close();
  const subset = mkdtempSync(join(tmpdir(), 'jieyu-assets-subset-'));
  roots.push(subset);
  importDesktopJyt(subset, exportDesktopManuscriptJyt(f.db, [f.manuscripts[0]!.id]));
  const selected = openProject(subset);
  expect(readAssetCapture(selected.db, 'other')).toBeNull();
  expect(readAssetCapture(selected.db, current.asset.id)).toEqual(current.capture);
  expect(
    selected.db
      .prepare('SELECT metadata_revision FROM project_assets WHERE id=?')
      .get(current.asset.id),
  ).toEqual({ metadata_revision: Number.MAX_SAFE_INTEGER });
  expect(selected.db.prepare('SELECT display_name,license_text FROM project_assets').get()).toEqual(
    { display_name: '独立资料', license_text: 'Ask first' },
  );
  expect(selected.db.prepare('SELECT COUNT(*) AS n FROM project_asset_links').get()).toEqual({
    n: 2,
  });
  selected.close();
});

it('rejects new links to resource lexemes and link restoration after a target becomes unavailable', () => {
  const f = fixture(),
    now = new Date().toISOString();
  f.db
    .prepare(
      "INSERT INTO lexemes(id,kind,resource_json,created_at,updated_at) VALUES ('resource','resource','{}',?,?)",
    )
    .run(now, now);
  expect(() => f.link('lexeme', 'resource')).toThrow('target is missing');
  f.link('manuscript', f.manuscripts[1]!.id);
  const row = f.get().links.find((link) => link.manuscript_id === f.manuscripts[1]!.id)!;
  f.call('assets.unlink', f.linkInput(row.id));
  f.db
    .prepare('UPDATE manuscripts SET deleted_at=?,retain_until=? WHERE id=?')
    .run('2020-01-01', '2020-04-01', f.manuscripts[1]!.id);
  const before = f.get(),
    history = f.state();
  expect(() => f.call('history.undo', f.request('undo'))).toThrow('target is missing');
  expect(f.get()).toEqual(before);
  expect(f.state()).toEqual(history);
});

it('refuses editing deleted records and lists them only when explicitly requested', () => {
  const f = fixture();
  for (const link of f.get().links) f.call('assets.unlink', f.linkInput(link.id));
  f.db
    .prepare(
      "UPDATE project_assets SET deleted_at='2020-01-01T00:00:00.000Z',retain_until='2020-03-31T00:00:00.000Z'",
    )
    .run();
  expect(f.call('assets.list', {})).toEqual([]);
  expect(
    f.call<AssetSnapshot['asset'][]>('assets.list', { deleted: true, query: 'Orig' }),
  ).toHaveLength(1);
  expect(() =>
    f.call('assets.patch', { ...f.patchInput(), patch: { description: 'Not allowed' } }),
  ).toThrow('asset is deleted');
});

it('can undo an information edit while preserving an already retained manuscript association', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-05T00:00:00.000Z'));
  const f = fixture();
  f.link('manuscript', f.manuscripts[0]!.id);
  f.db
    .prepare('UPDATE manuscripts SET deleted_at=?,retain_until=? WHERE id=?')
    .run('2020-01-01', '2020-04-01', f.manuscripts[0]!.id);
  const linksBefore = f.get().links;
  vi.advanceTimersByTime(2000);
  f.call('assets.patch', { ...f.patchInput(), patch: { displayName: 'Retained association' } });
  f.call('history.undo', f.request('undo'));
  expect(f.get().asset.display_name).toBe('Original');
  expect(f.get().links).toEqual(linksBefore);
  expect(f.get().links.some((row) => row.manuscript_id === f.manuscripts[0]!.id)).toBe(true);
});

it('searches four asset target types read-only and paginates without creating field definitions', () => {
  const f = fixture();
  for (let index = 0; index < 54; index++)
    f.call('lexicon.saveEntry', {
      id: `choice-${String(index).padStart(2, '0')}`,
      entry: { headword: `Candidate ${index}`, senses: [] },
    });
  const changes = () => (f.db.prepare('SELECT total_changes() AS n').get() as { n: number }).n;
  const before = changes();
  f.db.exec('PRAGMA query_only=ON');
  try {
    for (const kind of ['project', 'manuscript', 'unit', 'lexeme']) {
      const page = f.call<{ entries: { target: { kind: string }; available: boolean }[] }>(
        'assets.targets',
        { kind, query: '', offset: 0 },
      );
      expect(page.entries.length).toBeGreaterThan(0);
      expect(page.entries.every((entry) => entry.target.kind === kind && entry.available)).toBe(
        true,
      );
    }
    const first = f.call<{ entries: { target: { id: string } }[]; next: number }>(
      'assets.targets',
      { kind: 'lexeme', query: 'Candidate', offset: 0 },
    );
    const second = f.call<{ entries: { target: { id: string } }[]; next: null }>('assets.targets', {
      kind: 'lexeme',
      query: 'Candidate',
      offset: first.next,
    });
    expect(first.entries).toHaveLength(50);
    expect(first.next).toBe(50);
    expect(second.entries).toHaveLength(4);
    expect(second.next).toBeNull();
    expect(
      new Set([...first.entries, ...second.entries].map((entry) => entry.target.id)).size,
    ).toBe(54);
    expect(changes()).toBe(before);
    expect(f.db.prepare('SELECT count(*) AS n FROM custom_field_definitions').get()).toEqual({
      n: 0,
    });
    for (const bad of [
      { kind: 'speaker', query: '', offset: 0 },
      { kind: 'unit', query: '', offset: -1 },
      { kind: 'unit', query: '', offset: 0, sql: 'anything' },
    ])
      expect(() => f.call('assets.targets', bad)).toThrow();
  } finally {
    f.db.exec('PRAGMA query_only=OFF');
  }
});
it('resolves named association locations, marks retained targets and reads unlink-to-zero back after reopen', () => {
  const f = fixture();
  f.link('manuscript', f.manuscripts[0]!.id);
  f.link('manuscript', f.manuscripts[1]!.id);
  const uses = () =>
    f.call<ReturnType<typeof import('./projectAssetAssociations').readAssetUses>>('assets.uses', {
      assetId: f.get().asset.id,
    });
  expect(uses().entries).toHaveLength(3);
  expect(
    uses().entries.find((entry) => entry.location?.target.id === f.manuscripts[1]!.id)?.location,
  ).toMatchObject({
    label: { und: 'second' },
    context: {},
    manuscriptId: f.manuscripts[1]!.id,
    layerId: null,
    available: true,
  });
  f.db
    .prepare('UPDATE manuscripts SET deleted_at=?,retain_until=? WHERE id=?')
    .run('2026-12-05T00:00:00.000Z', '2027-03-05T00:00:00.000Z', f.manuscripts[1]!.id);
  expect(
    uses().entries.find((entry) => entry.location?.target.id === f.manuscripts[1]!.id)?.location,
  ).toMatchObject({ label: { und: 'second' }, available: false });
  const matches = f.call<{ entries: { target: { id: string } }[] }>('assets.targets', {
    kind: 'manuscript',
    query: '',
    offset: 0,
  });
  expect(matches.entries.some((entry) => entry.target.id === f.manuscripts[1]!.id)).toBe(false);
  for (const link of f.get().links) f.call('assets.unlink', f.linkInput(link.id));
  f.call('reopen');
  expect(uses().entries).toEqual([]);
  expect(f.get().asset.display_name).toBe('Original');
  expect(JSON.stringify(uses())).not.toContain('relpath');
});

it('undoes an unlink of an already retained manuscript and reads the relationship after reopen', () => {
  const f = fixture();
  const manuscript = f.manuscripts[0]!;
  const linked = f.link('manuscript', manuscript.id);
  const original = linked.links.find((link) => link.manuscript_id === manuscript.id)!;
  f.call('manuscripts.delete', { id: manuscript.id, operationId: randomUUID() });
  f.call('assets.unlink', f.linkInput(original.id));
  expect(f.get().links.some((link) => link.id === original.id)).toBe(false);
  f.call('history.undo', f.request('undo'));
  f.call('history.redo', f.request('redo'));
  expect(f.get().links.some((link) => link.id === original.id)).toBe(false);
  f.call('history.undo', f.request('undo'));
  f.call('reopen');
  expect(f.get().links.find((link) => link.id === original.id)).toMatchObject({
    manuscript_id: manuscript.id,
    additional_restriction: original.additional_restriction,
  });
});

it('rejects an attachment whose existing managed bytes were found corrupt, without writing a relationship', async () => {
  const f = fixture();
  const { assetContentFile, inspectAssetContent } = await import('./projectAssetContent');
  const { writeFileSync } = await import('node:fs');
  const descriptor = assetContentFile(f.db, f.get().asset.id);
  writeFileSync(join(f.dir, descriptor.relpath), 'modified');
  expect(await inspectAssetContent(f.db, f.dir, f.get().asset.id, () => true)).toMatchObject({
    status: 'corrupt',
  });
  const assetId = f.get().asset.id;
  const before = f.get().links;
  expect(() => f.link('manuscript', f.manuscripts[0]!.id)).toThrow('corrupt');
  expect(f.get().links).toEqual(before);
  resetDesktopSessions();
  const reopened = openDesktopSession(f.dir, [f.dir]);
  expect(callDesktopSession(reopened.sessionId, 'assets.get', { assetId })).toMatchObject({
    links: before,
  });
});

it('checks every asset digest when two file descriptors resolve to the same physical original', async () => {
  const f = fixture();
  const { assetContentFile, withVerifiedAssetContents } = await import('./projectAssetContent');
  const descriptor = assetContentFile(f.db, f.get().asset.id);
  const media = f.call<{ id: string }>('media.create', {
    relpath: descriptor.relpath,
    sha256: '0'.repeat(64),
    duration: 1,
  });
  const alias = f.db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(media.id) as {
    id: string;
  };
  const before = f.get().links;
  await expect(
    withVerifiedAssetContents(
      f.db,
      f.dir,
      [f.get().asset.id, alias.id],
      () => true,
      () => f.link('manuscript', f.manuscripts[0]!.id),
    ),
  ).rejects.toThrow('corrupt');
  expect(f.get().links).toEqual(before);
});

it('moves a shared rename once across all three scopes and recovers its lost jump response', async () => {
  const f = fixture();
  for (const manuscript of f.manuscripts) f.link('manuscript', manuscript.id);
  const previous = f.state().undo.at(-1)!.frameId;
  f.call('assets.patch', { ...f.patchInput(), patch: { displayName: 'Shared' } });
  const shared = f.state().undo.at(-1)!;
  f.call('units.updateText', { unitId: f.unit.id, text: 'Later', operationId: 'later' });
  const client = createDesktopClient({
    desktopCall: async (sessionId, method, args) => {
      const result = callDesktopSession(sessionId, method, args);
      if (method === 'history.jump' && (args as { operationId: string }).operationId === 'lost')
        throw new Error('lost response');
      return result;
    },
  });
  const jump = async (frameId: string, operationId: string) => {
    const { scopeId, epoch, revisions } = await client.readHistorySummary(f.sessionId, f.scope);
    return client.jumpHistory(
      f.sessionId,
      { scopeId, epoch, revisions, target: { kind: 'after', frameId } },
      operationId,
    );
  };
  const second = 'manuscript/' + f.manuscripts[1]!.id;
  expect(await jump(previous, 'blocked')).toMatchObject({
    status: 'blocked',
    reason: 'shared',
    scopeId: second,
    safeSteps: 0,
  });
  expect(f.get().asset.display_name).toBe('Shared');
  f.call('history.undo', {
    scopeId: second,
    frameId: f.state(second).undo.at(-1)!.frameId,
    revisions: { [second]: f.state(second).revision },
    operationId: 'undo-text',
  });
  expect(await jump(previous, 'lost')).toMatchObject({ status: 'committed', moved: 1 });
  expect(f.get().asset.display_name).toBe('Original');
  expect(shared.scopeIds).toHaveLength(3);
  for (const scope of shared.scopeIds)
    expect(f.state(scope).redo.at(-1)?.frameId).toBe(shared.frameId);
  expect(await jump(shared.frameId, 'forward')).toMatchObject({ status: 'committed', moved: 1 });
  for (const scope of shared.scopeIds)
    expect(f.state(scope).undo.at(-1)?.frameId).toBe(shared.frameId);
  f.call('reopen');
  expect(f.get().asset.display_name).toBe('Shared');
});

it('keeps capture identity across history, reads partial times and rejects stale or invalid changes atomically', () => {
  const f = fixture();
  const patch = (value: unknown) =>
    f.call<AssetSnapshot>('assets.patch', { ...f.patchInput(), patch: value });
  const empty = f.get();
  expect(
    patch({ capturePeriod: { range: false }, coordinates: null, locationText: '   ' }),
  ).toEqual(empty);
  const first = {
    ...f.patchInput(),
    patch: {
      capturePeriod: {
        startDate: { precision: 'month', value: '1985-06' },
        startTime: '09',
        timeZone: '+08:00',
        estimated: true,
      },
      coordinates: { latitude: 0, longitude: 0 },
      locationText: ' 河边 ',
    },
  };
  const saved = f.call<AssetSnapshot>('assets.patch', first);
  expect(saved.capture).toMatchObject({
    capturePeriod: { start: { date: { value: '1985-06', precision: 'month' }, time: '09' } },
    coordinates: { latitude: 0, longitude: 0 },
  });
  expect(saved.asset.metadata_revision).toBeGreaterThan(empty.asset.metadata_revision);
  f.call('history.undo', f.request('undo'));
  expect(f.get().capture).toBeNull();
  f.call('history.redo', f.request('redo'));
  expect(f.get().capture).toEqual(saved.capture);
  const later = patch({ capturePeriod: { startTime: '09:30', range: true, endTime: '10' } });
  expect(later.capture?.capturePeriod).toMatchObject({
    timeZone: '+08:00',
    estimated: true,
    start: { time: '09:30' },
    end: { time: '10' },
  });
  expect(f.call('assets.patch', first)).toEqual(saved);
  for (const bad of [
    { coordinates: { latitude: 1 } },
    { coordinates: { latitude: 91, longitude: 0 } },
    { capturePeriod: { range: false } },
    { capturePeriod: { timeZone: 'Unknown/Bad' } },
    { capturePeriod: { endDate: { value: '1984', precision: 'year' } } },
  ]) {
    expect(() => patch({ displayName: 'Reject', ...bad })).toThrow();
    expect(f.get()).toEqual(later);
  }
  const stale = f.patchInput();
  f.db
    .prepare("UPDATE fieldwork_metadata SET location_text='Elsewhere' WHERE asset_id=?")
    .run(stale.assetId);
  expect(() => f.call('assets.patch', { ...stale, patch: { description: 'Stale' } })).toThrow(
    'revision conflict',
  );
  expect(() => f.call('history.undo', f.request('undo'))).toThrow();
  f.call('reopen');
  expect(f.get().capture?.locationText).toBe('Elsewhere');
});
it('persists project language bindings with the asset and replays the change as one action', () => {
  const f = fixture();
  const { languageId } = f.db
    .prepare('SELECT language_id AS languageId FROM project_languages LIMIT 1')
    .get() as { languageId: string };
  const scheme = f.call<{ id: string }>('orthographies.create', {
    name: { und: 'Local' },
    languageId,
    sourceType: 'user-custom',
    scriptTag: 'Latn',
  });
  const languages = [{ languageId, orthographyId: scheme.id }];
  const assetId = f.get().asset.id;
  expect(() =>
    f.call('assets.patch', {
      ...f.patchInput(),
      patch: { languages: [...languages, ...languages] },
    }),
  ).toThrow();
  f.call('assets.patch', { ...f.patchInput(), patch: { languages, description: 'Updated' } });
  expect(f.get().languages).toEqual(languages);
  f.call('history.undo', f.request('undo'));
  expect(f.get().languages).toEqual([]);
  f.call('history.redo', f.request('redo'));
  resetDesktopSessions();
  const reopened = openDesktopSession(f.dir, [f.dir]);
  expect(callDesktopSession(reopened.sessionId, 'assets.get', { assetId })).toMatchObject({
    languages,
    asset: { description: 'Updated' },
  });
});
it('rejects an orthography on audio and rolls back the information patch', () => {
  const f = fixture();
  const { languageId } = f.db
    .prepare('SELECT language_id AS languageId FROM project_languages LIMIT 1')
    .get() as { languageId: string };
  const scheme = f.call<{ id: string }>('orthographies.create', {
    name: { und: 'A' },
    languageId,
    sourceType: 'user-custom',
    scriptTag: 'Latn',
  });
  f.db
    .prepare("UPDATE attachment_files SET kind='audio',mime_type='audio/wav' WHERE id=?")
    .run(f.get().asset.file_id);
  const before = f.get();
  expect(() =>
    f.call('assets.patch', {
      ...f.patchInput(),
      patch: { description: 'failed', languages: [{ languageId, orthographyId: scheme.id }] },
    }),
  ).toThrow('audio');
  expect(f.get()).toEqual(before);
  const languages = [{ languageId, orthographyId: null }];
  f.call('assets.patch', { ...f.patchInput(), patch: { languages } });
  expect(f.get().languages).toEqual(languages);
});

it('rolls back a cross-language scheme and restores both asset rows and history before a valid change', () => {
  const f = fixture();
  const current = f.call<import('./metadataSnapshot').MetadataSnapshot>('project.metadata.get', {
    id: f.project.id,
  });
  const original = current.objectLanguages[0]!;
  const second = { languageId: 'second-language', orthographyId: null };
  f.call('project.metadata.update', {
    id: f.project.id,
    expectedRevision: current.revision,
    operationId: 'add-second',
    patch: {
      objectLanguages: [original, second],
      workingLanguages: current.workingLanguages,
      newLanguages: [
        {
          draftId: second.languageId,
          definition: { name: { und: 'Second' }, sourceType: 'user-custom' },
        },
      ],
    },
  });
  const scheme = f.call<{ id: string }>('orthographies.create', {
    name: { und: 'Primary' },
    languageId: original.languageId,
    sourceType: 'user-custom',
    scriptTag: 'Latn',
  });
  const first = { languageId: original.languageId, orthographyId: scheme.id };
  const patch = (rows: NonNullable<AssetSnapshot['languages']>, description: string) =>
    f.call('assets.patch', { ...f.patchInput(), patch: { languages: rows, description } });
  patch([first, second], 'Before');
  const before = f.get(),
    history = f.state();
  expect(() =>
    patch([original, { ...second, orthographyId: scheme.id }], 'Must roll back'),
  ).toThrow();
  expect(f.get()).toEqual(before);
  expect(f.state()).toEqual(history);
  patch([first], 'After');
  expect(f.get().languages).toEqual([first]);
  f.call('history.undo', f.request('undo'));
  expect(f.get().languages).toEqual(before.languages);
  f.call('history.redo', f.request('redo'));
  resetDesktopSessions();
  const reopened = openDesktopSession(f.dir, [f.dir]);
  expect(
    callDesktopSession(reopened.sessionId, 'assets.get', { assetId: before.asset.id }),
  ).toMatchObject({ languages: [first], asset: { description: 'After' } });
});
