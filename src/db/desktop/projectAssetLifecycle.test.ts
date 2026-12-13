import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { publishManagedBytes, assetBytesHash } from './projectAssetFiles';
import { createMedia } from './media';
import { registerSourceAsset } from './projectAssets';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { callDesktopSession } from './desktopCall';
import {
  openDesktopSession,
  desktopSessionEpoch,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import { prepareAssetCandidate } from './projectAssetCandidates';
import type { AssetSnapshot } from './projectAssets';
import type { AssetLifecycleEdit, previewAssetDeletion } from './projectAssetLifecycle';
import type { historyState } from './sessionHistory';
import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import { exportDesktopJym, importDesktopJym } from './projectExchange';
import { openProject } from './openProject';
import { createDesktopClient } from './client';
import { getProjectIdentity } from './projectIdentity';
import { readProjectCenter, restoreProjectCenterItem } from './projectCenterAccess';
const roots: string[] = [];
const start = '2026-01-01T00:00:00.000Z';
const day = (n: number) => new Date(Date.parse(start) + n * 86400000).toISOString();
afterEach(() => {
  resetDesktopSessions();
  vi.useRealTimers();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
async function fixture() {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(start);
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-lifecycle-'));
  roots.push(folder);
  const { sessionId } = openDesktopSession(folder, [folder]),
    db = requireDesktopSession(sessionId).db;
  callDesktopFixture(sessionId, 'lexicon.saveEntry', {
    id: 'compat-target',
    entry: { headword: 'Compatibility', senses: [] },
  });
  const source = join(folder, 'note.txt');
  writeFileSync(source, 'original');
  const candidateId = await prepareAssetCandidate(
    { sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder },
    source,
    () => true,
  );
  const call = <T = unknown>(method: string, input: unknown = {}) =>
    callDesktopSession(sessionId, method, input) as T;
  const saved = call<AssetSnapshot>('assets.import', {
    candidateId,
    operationId: randomUUID(),
    choice: {
      kind: 'new',
      information: { displayName: 'Original', sourceText: 'Origin', licenseText: 'Ask first' },
    },
  });
  const get = () => call<AssetSnapshot>('assets.get', { assetId: saved.asset.id });
  const input = (): AssetLifecycleEdit => ({
    assetId: saved.asset.id,
    assetExpectedRevision: get().asset.metadata_revision,
    assetExpectedGeneration: get().asset.lifecycle_generation,
    operationId: randomUUID(),
  });
  const project = db.prepare('SELECT id FROM project').get() as { id: string },
    scopeId = `project/${project.id}`;
  const state = () => call<ReturnType<typeof historyState>>('history.state', { scopeId });
  const request = (direction: 'undo' | 'redo') => {
    const frame = state()[direction].at(-1)!;
    return {
      scopeId,
      frameId: frame.frameId,
      revisions: { [scopeId]: state().revision },
      operationId: randomUUID(),
    };
  };
  return { folder, source, sessionId, db, saved, call, get, input, project, state, request };
}
it('soft deletes without touching bytes or information time, retains the record and restores after reopen', async () => {
  const f = await fixture(),
    initial = f.get();
  const deleted = f.call<AssetSnapshot>('assets.delete', f.input());
  expect(deleted.asset).toMatchObject({
    deleted_at: start,
    retain_until: day(30),
    reminder_shown_at: null,
    metadata_revision: 1,
    lifecycle_generation: 1,
    updated_at: initial.asset.updated_at,
  });
  expect(f.call('assets.list', {})).toEqual([]);
  expect(f.call('assets.list', { deleted: true })).toEqual([deleted.asset]);
  expect(readFileSync(f.source, 'utf8')).toBe('original');
  f.call('reopen');
  expect(f.get()).toEqual(deleted);
  vi.setSystemTime(day(1));
  const restored = f.call<AssetSnapshot>('assets.restore', f.input());
  expect(restored.asset).toMatchObject({
    deleted_at: null,
    retain_until: null,
    reminder_shown_at: null,
    metadata_revision: 2,
    lifecycle_generation: 2,
    updated_at: initial.asset.updated_at,
  });
  expect(restored.asset.source_text).toBe('Origin');
  expect(restored.asset.license_text).toBe('Ask first');
});
it('rechecks references added after a successful deletion preview and rejects stale versions or generations', async () => {
  const f = await fixture();
  expect(
    f.call<ReturnType<typeof previewAssetDeletion>>('assets.previewDelete', {
      assetId: f.saved.asset.id,
    }).canDelete,
  ).toBe(true);
  const old = f.input();
  f.call('assets.link', {
    assetId: old.assetId,
    assetExpectedRevision: old.assetExpectedRevision,
    operationId: randomUUID(),
    target: { kind: 'lexeme', id: 'compat-target' },
  });
  expect(() => f.call('assets.delete', old)).toThrow('revision conflict');
  expect(() => f.call('assets.delete', f.input())).toThrow('referenced');
  const preview = f.call<ReturnType<typeof previewAssetDeletion>>('assets.previewDelete', {
    assetId: old.assetId,
  });
  expect(preview.usage.links).toHaveLength(1);
  expect(preview.canDelete).toBe(false);
});
it('requires lifecycle generation independently of metadata revision and keeps deleted information read-only', async () => {
  const f = await fixture();
  expect(() => f.call('assets.delete', { ...f.input(), assetExpectedGeneration: 99 })).toThrow(
    'lifecycle',
  );
  f.call('assets.delete', f.input());
  expect(() =>
    f.call('assets.patch', {
      assetId: f.saved.asset.id,
      assetExpectedRevision: f.get().asset.metadata_revision,
      assetExpectedGeneration: f.get().asset.lifecycle_generation,
      operationId: randomUUID(),
      patch: { displayName: 'Forbidden' },
    }),
  ).toThrow('deleted');
  expect(() => f.call('assets.delete', f.input())).toThrow('deleted');
});
it('undoes and redoes lifecycle changes with stable frames, monotonic versions and fresh retention cycles', async () => {
  const f = await fixture();
  f.call('assets.delete', f.input());
  const frame = f.state().undo.at(-1)!.frameId;
  vi.setSystemTime(day(2));
  f.call('history.undo', f.request('undo'));
  expect(f.get().asset).toMatchObject({
    deleted_at: null,
    lifecycle_generation: 2,
    metadata_revision: 2,
  });
  vi.setSystemTime(day(4));
  f.call('history.redo', f.request('redo'));
  expect(f.get().asset).toMatchObject({
    deleted_at: day(4),
    retain_until: day(34),
    lifecycle_generation: 3,
    metadata_revision: 3,
  });
  expect(f.state().undo.at(-1)?.frameId).toBe(frame);
  vi.setSystemTime(day(5));
  f.call('assets.restore', f.input());
  vi.setSystemTime(day(6));
  f.call('history.undo', f.request('undo'));
  expect(f.get().asset).toMatchObject({
    deleted_at: day(6),
    retain_until: day(36),
    lifecycle_generation: 5,
  });
  f.call('history.undo', f.request('undo'));
  expect(f.get().asset.deleted_at).toBeNull();
  f.call('history.undo', f.request('undo'));
  expect(() => f.get()).toThrow('missing');
  f.call('history.redo', f.request('redo'));
  expect(f.get().asset.lifecycle_generation).toBeGreaterThanOrEqual(6);
});
it('does not stamp reminders during listing, acknowledges only actual due display and never pushes the first date', async () => {
  const f = await fixture();
  f.call('assets.delete', f.input());
  vi.setSystemTime(day(22));
  expect(f.call('assets.reminders')).toEqual([]);
  expect(() => f.call('assets.reminder', f.input())).toThrow('not due');
  vi.setSystemTime(day(23));
  expect(f.call<unknown[]>('assets.reminders')).toHaveLength(1);
  expect(f.get().asset.reminder_shown_at).toBeNull();
  const before = f.state().undo.length,
    request = f.input();
  const first = f.call<AssetSnapshot>('assets.reminder', request);
  expect(first.asset.reminder_shown_at).toBe(day(23));
  expect(f.state().undo).toHaveLength(before);
  expect(f.call('assets.reminder', request)).toEqual(first);
  vi.setSystemTime(day(30));
  expect(f.call<AssetSnapshot>('assets.reminder', f.input()).asset.reminder_shown_at).toBe(day(23));
  expect(
    f.call<ReturnType<typeof previewAssetDeletion>>('assets.previewDelete', {
      assetId: f.saved.asset.id,
    }).purgeAfter,
  ).toBe(day(30));
});
it('keeps the original cleanup date after a late reminder and clears the reminder for the next cycle', async () => {
  const f = await fixture();
  f.call('assets.delete', f.input());
  vi.setSystemTime(day(100));
  f.call('assets.reminder', f.input());
  expect(
    f.call<ReturnType<typeof previewAssetDeletion>>('assets.previewDelete', {
      assetId: f.saved.asset.id,
    }).purgeAfter,
  ).toBe(day(30));
  f.call('assets.restore', f.input());
  vi.setSystemTime(day(101));
  f.call('assets.delete', f.input());
  expect(f.get().asset).toMatchObject({
    deleted_at: day(101),
    retain_until: day(131),
    reminder_shown_at: null,
    lifecycle_generation: 3,
  });
});
it('fences old history after a non-undoable actual reminder rather than silently erasing it', async () => {
  const f = await fixture();
  f.call('assets.delete', f.input());
  vi.setSystemTime(day(30));
  f.call('assets.reminder', f.input());
  expect(() => f.call('history.undo', f.request('undo'))).toThrow();
  expect(f.get().asset.reminder_shown_at).toBe(day(30));
});
it('rejects restore and lifecycle undo while physical cleanup is unknown without changing history', async () => {
  const f = await fixture();
  f.call('assets.delete', f.input());
  const before = f.state();
  f.db
    .prepare("UPDATE attachment_files SET state='cleanup_unknown' WHERE id=?")
    .run(f.saved.asset.file_id);
  expect(() => f.call('assets.restore', f.input())).toThrow('unresolved');
  expect(() => f.call('history.undo', f.request('undo'))).toThrow('unresolved');
  expect(f.state()).toEqual(before);
});
it('rolls back lifecycle, receipt and history together when the receipt write fails', async () => {
  const f = await fixture(),
    before = f.state(),
    old = f.get(),
    input = f.input();
  f.db.exec(
    "CREATE TEMP TRIGGER fail_lifecycle BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt failed'); END",
  );
  expect(() => f.call('assets.delete', input)).toThrow('receipt failed');
  expect(f.get()).toEqual(old);
  expect(f.state()).toEqual(before);
  f.db.exec('DROP TRIGGER fail_lifecycle');
  expect(f.call<AssetSnapshot>('assets.delete', input).asset.deleted_at).toBe(start);
});
it('returns original receipts across reopen and recovers lost replies through the client', async () => {
  const f = await fixture();
  let lost = true;
  const client = createDesktopClient({
    desktopCall: async (sessionId, method, args) => {
      const result = callDesktopSession(sessionId, method, args);
      if (method === 'assets.delete' && lost) {
        lost = false;
        throw new Error('reply lost');
      }
      return result;
    },
  });
  const { operationId, ...input } = f.input();
  const deleted = await client.deleteProjectAsset(f.sessionId, input, operationId);
  f.call('reopen');
  expect(f.call('assets.delete', { ...input, operationId })).toEqual(deleted);
  expect(() =>
    f.call('assets.delete', { ...input, operationId, assetExpectedGeneration: 10 }),
  ).toThrow('operation id conflict');
});
it('preserves deletion dates and source information through full backup while resetting actual reminder acknowledgement', async () => {
  const f = await fixture();
  declareFixtureRoles(f.db);
  f.call('assets.delete', f.input());
  vi.setSystemTime(day(30));
  f.call('assets.reminder', f.input());
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-lifecycle-restored-'));
  roots.push(folder);
  importDesktopJym(folder, exportDesktopJym(f.db, f.folder));
  const restored = openProject(folder);
  try {
    expect(
      restored.db
        .prepare(
          'SELECT deleted_at,retain_until,reminder_shown_at,source_text FROM project_assets WHERE id=?',
        )
        .get(f.saved.asset.id),
    ).toEqual({
      deleted_at: start,
      retain_until: day(30),
      reminder_shown_at: null,
      source_text: 'Origin',
    });
  } finally {
    restored.close();
  }
});

it('lists oral-recording consumers and blocks both deletion and undo of restore after new usage', async () => {
  const f = await fixture();
  declareFixtureRoles(f.db);
  const manuscript = callDesktopFixture(f.sessionId, 'manuscripts.create', {
    title: { und: 'Host' },
  }) as { id: string };
  const layer = callDesktopFixture(f.sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'text',
    name: { und: 'Text' },
    tierType: 'symbolic-association',
    contentType: 'transcription',
  }) as { id: string };
  callDesktopFixture(f.sessionId, 'units.create', { layerId: layer.id, text: 'Text' });
  const text = f.db.prepare('SELECT id FROM unit_texts LIMIT 1').get() as { id: string };
  f.call('assets.delete', f.input());
  f.call('assets.restore', f.input());
  f.db
    .prepare('INSERT INTO unit_text_audios(id,unit_text_id,file_id,position) VALUES (?,?,?,1)')
    .run('oral-consumer', text.id, f.saved.asset.file_id);
  const preview = f.call<ReturnType<typeof previewAssetDeletion>>('assets.previewDelete', {
    assetId: f.saved.asset.id,
  });
  expect(preview.usage.unitTextAudioIds).toEqual(['oral-consumer']);
  expect(
    f.call<ReturnType<typeof import('./projectAssetAssociations').readAssetUses>>('assets.uses', {
      assetId: f.saved.asset.id,
    }).entries,
  ).toEqual([
    expect.objectContaining({
      origin: 'unitAudio',
      location: expect.objectContaining({
        target: expect.objectContaining({ kind: 'unit' }),
        available: true,
      }),
    }),
  ]);
  expect(preview.canDelete).toBe(false);
  expect(() => f.call('assets.delete', f.input())).toThrow('referenced');
  expect(() => f.call('history.undo', f.request('undo'))).toThrow('stale');
  expect(f.get().asset.deleted_at).toBeNull();
});

it('lists source provenance consumers and blocks deletion of their source asset', async () => {
  const f = await fixture(),
    bytes = Buffer.from('original'),
    digest = assetBytesHash(bytes),
    relpath = `sources/${digest}.eaf`;
  publishManagedBytes(f.folder, relpath, bytes);
  registerSourceAsset(
    f.db,
    { relpath, sha256: digest, format: 'eaf' },
    'Annotation source',
    bytes.length,
  );
  const asset = f.db
    .prepare('SELECT * FROM project_assets WHERE source_file_id IS NOT NULL')
    .get() as AssetSnapshot['asset'];
  f.call('lexicon.saveEntry', { id: 'provenance', entry: { headword: 'Source', senses: [] } });
  f.db
    .prepare('UPDATE lexemes SET provenance_json=? WHERE id=?')
    .run(JSON.stringify({ relpath, sha256: digest }), 'provenance');
  const preview = f.call<ReturnType<typeof previewAssetDeletion>>('assets.previewDelete', {
    assetId: asset.id,
  });
  expect(preview.usage.lexemeIds).toEqual(['provenance']);
  expect(
    f.call<ReturnType<typeof import('./projectAssetAssociations').readAssetUses>>('assets.uses', {
      assetId: asset.id,
    }).entries,
  ).toEqual([
    expect.objectContaining({
      origin: 'lexemeSource',
      location: expect.objectContaining({ label: { und: 'Source' } }),
    }),
  ]);
  expect(preview.canDelete).toBe(false);
  expect(() =>
    f.call('assets.delete', {
      assetId: asset.id,
      assetExpectedRevision: asset.metadata_revision,
      assetExpectedGeneration: asset.lifecycle_generation,
      operationId: randomUUID(),
    }),
  ).toThrow('referenced');
});

it('lists media manuscripts and sources even when no direct asset association exists', async () => {
  const f = await fixture(),
    bytes = Buffer.from('original'),
    digest = assetBytesHash(bytes),
    relpath = `media/${digest}.wav`;
  publishManagedBytes(f.folder, relpath, bytes);
  const media = createMedia(f.db, f.folder, {
    relpath,
    sha256: digest,
    duration: 1,
    filename: 'Original recording',
  });
  declareFixtureRoles(f.db);
  const manuscript = callDesktopFixture(f.sessionId, 'manuscripts.create', {
    title: { und: 'Recording host' },
    mediaId: media.id,
  }) as { id: string };
  f.db
    .prepare(
      'INSERT INTO sources(id,media_id,label,external_id,created_at,updated_at) VALUES (?,?,?,?,?,?)',
    )
    .run('media-source', media.id, 'Host', '', start, start);
  const asset = f.db
    .prepare('SELECT * FROM project_assets WHERE media_id=?')
    .get(media.id) as AssetSnapshot['asset'];
  const preview = f.call<ReturnType<typeof previewAssetDeletion>>('assets.previewDelete', {
    assetId: asset.id,
  });
  expect(preview.usage.links).toEqual([]);
  expect(preview.usage.manuscriptIds).toEqual([manuscript.id]);
  expect(preview.usage.sourceIds).toEqual(['media-source']);
  const uses = f.call<ReturnType<typeof import('./projectAssetAssociations').readAssetUses>>(
    'assets.uses',
    { assetId: asset.id },
  );
  expect(uses.entries.map((entry) => entry.origin)).toEqual(['recording', 'source']);
  expect(uses.entries[0]?.location?.label).toEqual({ und: 'Recording host' });
  expect(uses.entries[1]?.sourceLabel).toBe('Host');
  expect(() =>
    f.call('assets.delete', {
      assetId: asset.id,
      assetExpectedRevision: asset.metadata_revision,
      assetExpectedGeneration: asset.lifecycle_generation,
      operationId: randomUUID(),
    }),
  ).toThrow('referenced');
});

it('keeps exact retention fingerprints so a non-versioned external date change still fences undo', async () => {
  const f = await fixture();
  f.call('assets.delete', f.input());
  f.db
    .prepare('UPDATE project_assets SET deleted_at=?,retain_until=? WHERE id=?')
    .run(day(1), day(91), f.saved.asset.id);
  expect(() => f.call('history.undo', f.request('undo'))).toThrow('stale');
});

it('locates source and oral consumers on their actual text layer while target search keeps the host text', async () => {
  const f = await fixture();
  declareFixtureRoles(f.db);
  const manuscript = callDesktopFixture(f.sessionId, 'manuscripts.create', {
    title: { und: 'Imported host' },
  }) as { id: string };
  const host = callDesktopFixture(f.sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'host',
    name: { und: 'Host' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const unit = callDesktopFixture(f.sessionId, 'units.create', {
    layerId: host.id,
    text: 'Host text',
  }) as { id: string };
  const translation = callDesktopFixture(f.sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'translation',
    name: { und: 'Translation' },
    tierType: 'symbolic-association',
    contentType: 'translation',
    hosts: [{ hostLayerId: host.id }],
  }) as { id: string };
  const bytes = Buffer.from('translation source'),
    digest = assetBytesHash(bytes),
    relpath = `sources/${digest}.eaf`;
  publishManagedBytes(f.folder, relpath, bytes);
  registerSourceAsset(
    f.db,
    { relpath, sha256: digest, format: 'eaf' },
    'Translation source',
    bytes.length,
  );
  f.db
    .prepare(
      'INSERT INTO unit_texts(id,unit_id,layer_id,body,provenance_json,role,updated_at) VALUES (?,?,?,?,?,?,?)',
    )
    .run(
      'aaa-translation',
      unit.id,
      translation.id,
      'Translated text',
      JSON.stringify({ relpath, sha256: digest }),
      'translation',
      start,
    );
  f.db
    .prepare('INSERT INTO unit_text_audios(id,unit_text_id,file_id,position) VALUES (?,?,?,1)')
    .run('translated-audio', 'aaa-translation', f.saved.asset.file_id);
  const source = f.db
    .prepare('SELECT id FROM project_assets WHERE source_file_id IS NOT NULL')
    .get() as { id: string };
  const uses = (assetId: string) =>
    f.call<ReturnType<typeof import('./projectAssetAssociations').readAssetUses>>('assets.uses', {
      assetId,
    });
  for (const assetId of [source.id, f.saved.asset.id])
    expect(uses(assetId).entries[0]?.location).toMatchObject({
      layerId: translation.id,
      label: { und: 'Translated text' },
      available: true,
    });
  expect(
    f.call<{ id: string; text: string }[]>('units.list', { layerId: translation.id }),
  ).toContainEqual(expect.objectContaining({ id: unit.id, text: 'Translated text' }));
  const targets = f.call<
    ReturnType<typeof import('./projectAssetAssociations').searchAssetTargets>
  >('assets.targets', { kind: 'unit', query: 'Host text', offset: 0 });
  expect(targets.entries.find((entry) => entry.target.id === unit.id)?.label).toEqual({
    und: 'Host text',
  });
});
it('lists a deleted asset in the project recycle bin and restores it', async () => {
  const f = await fixture();
  f.call('assets.delete', f.input());
  const identity = getProjectIdentity(f.db)!;
  const entry = {
    projectId: identity.id,
    absolutePath: f.folder,
    displayTitle: identity.title,
    lastOpenedAt: start,
  };
  expect(readProjectCenter(entry).deleted).toContainEqual(
    expect.objectContaining({
      id: f.saved.asset.id,
      kind: 'asset',
      title: { und: 'Original' },
      retainUntil: day(30),
    }),
  );
  expect(restoreProjectCenterItem(entry, 'asset', f.saved.asset.id)).toBe(f.sessionId);
  expect(f.get().asset.deleted_at).toBeNull();
  expect(readProjectCenter(entry).deleted.some((item) => item.id === f.saved.asset.id)).toBe(false);
});

it('requires the asset generation for a fresh patch but replays the original receipt after restoration', async () => {
  const f = await fixture();
  const initial = { ...f.input(), patch: { displayName: 'Before recycle' } };
  const saved = f.call('assets.patch', initial);
  f.call('assets.delete', f.input());
  f.call('assets.restore', f.input());
  const restored = f.get();
  const history = f.state();
  expect(f.call('assets.patch', initial)).toEqual(saved);
  const next = { ...f.input(), patch: { displayName: 'After restore' } };
  for (const assetExpectedGeneration of [
    undefined,
    null,
    -1,
    0.5,
    '2',
    2 ** 53,
    initial.assetExpectedGeneration,
  ]) {
    expect(() => f.call('assets.patch', { ...next, assetExpectedGeneration })).toThrow();
  }
  expect(f.state()).toEqual(history);
  expect(f.get()).toEqual(restored);
  f.call('assets.patch', next);
  expect(f.get().asset.display_name).toBe('After restore');
});
