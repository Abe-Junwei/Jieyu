import { searchReferenceCandidates } from './customFieldReferences';
import { getMedia, listActiveMedia } from './media';
import type { MetadataSnapshot } from './metadataSnapshot';
import { desktopMediaPlayUrl } from './mediaUrl';
import {
  bindDesktopMediaSession,
  resetDesktopMediaGrants,
} from '../../desktop/skeleton/desktopMediaGrant';
import { readProjectOverview } from './projectOverview';
import * as assetFiles from './projectAssetFiles';
import { prepareAssetCandidate } from './projectAssetCandidates';
import { callDesktopSessionWithVerifiedFiles } from './desktopCall';
import { saveDailyProjectBackup, restoreDailyBackup } from './dailyBackup';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { callDesktopFixture as call } from '../../test/desktopLayerFixture';
import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import {
  desktopSessionEpoch,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import { getManuscript, type Manuscript } from './manuscripts';
import { getProjectAsset, registerProjectAsset } from './projectAssets';
import { readAssetUses } from './projectAssetAssociations';
import { createConfiguredManuscript } from './projectCreation';
import {
  exportDesktopJym,
  exportDesktopManuscriptJyt,
  importDesktopJym,
  importDesktopJyt,
} from './projectExchange';
import { openProject } from './openProject';
const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  resetDesktopMediaGrants();
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const directory = () => {
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-source-'));
  roots.push(dir);
  return dir;
};
function fixture() {
  const folder = directory();
  const { sessionId } = openDesktopSession(folder, [folder]);
  const db = requireDesktopSession(sessionId).db;
  const source = (name: string, bytes: string) => {
    writeFileSync(join(folder, name), bytes);
    const media = call(sessionId, 'media.create', {
      relpath: name,
      filename: name,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      duration: 5,
    }) as { id: string };
    const asset = (
      db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(media.id) as { id: string }
    ).id;
    return { mediaId: media.id, assetId: asset };
  };
  const a = source('first.wav', 'first');
  const second = registerProjectAsset(
    db,
    { kind: 'media', id: a.mediaId },
    'Same bytes, independent record',
  );
  db.prepare("UPDATE project_assets SET media_qualification_status='ready' WHERE id=?").run(second);
  const b = source('different.wav', 'different');
  const make = (assetId: string | null) =>
    call(sessionId, 'manuscripts.create', {
      title: { und: 'Synthetic source' },
      assetId,
    }) as Manuscript;
  const attach = (id: string, assetId: string) => {
    const preview = call(sessionId, 'manuscripts.attachMediaPreview', { id, assetId }) as {
      baseline: string;
    };
    return call(sessionId, 'manuscripts.attachMedia', {
      id,
      assetId,
      baseline: preview.baseline,
    }) as Manuscript;
  };
  return { folder, db, sessionId, a, b, second, make, attach };
}
it('reads the selected current filename per manuscript and protects media aliases after reopening', () => {
  const f = fixture();
  const first = f.make(f.a.assetId);
  const second = f.make(f.second);
  const revision = readProjectOverview(f.db, f.folder).revision;
  const patch = (assetId: string, displayName: string) => {
    const { asset } = getProjectAsset(f.db, assetId);
    call(f.sessionId, 'assets.patch', {
      assetId,
      assetExpectedGeneration: asset.lifecycle_generation,
      assetExpectedRevision: asset.metadata_revision,
      operationId: randomUUID(),
      patch: { displayName },
    });
  };
  bindDesktopMediaSession(f.sessionId);
  const playback = () => desktopMediaPlayUrl(f.sessionId, f.a.mediaId, true, first.id);
  const originalUrl = playback();
  patch(f.a.assetId, 'a.wav');
  patch(f.second, 'b.wav');
  expect(playback()).toEqual(originalUrl);
  resetDesktopSessions();
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  const db = requireDesktopSession(sessionId).db;
  const read = () => readProjectOverview(db, f.folder);
  const overview = read();
  expect(overview.revision).not.toBe(revision);
  expect(overview.recordings.count).toBe(2);
  expect(overview.manuscripts.find((row) => row.id === first.id)?.recording?.filename).toBe(
    'a.wav',
  );
  expect(overview.manuscripts.find((row) => row.id === second.id)?.recording?.filename).toBe(
    'b.wav',
  );
  const source = (id: string) =>
    (call(sessionId, 'manuscripts.metadata.get', { id }) as MetadataSnapshot).source;
  expect(source(first.id)).toEqual({ assetId: f.a.assetId, displayName: 'a.wav' });
  expect(source(second.id)).toEqual({ assetId: f.second, displayName: 'b.wav' });
  const media = () => listActiveMedia(db).find((row) => row.id === f.a.mediaId);
  const search = (query: string) =>
    searchReferenceCandidates(db, ['media'], { query, offset: 0 }).entries;
  expect(media()?.filename).toBe('a.wav · b.wav');
  expect(getMedia(db, f.a.mediaId)).toEqual(media());
  expect(search('b.wav')).toMatchObject([
    { ref: { targetId: f.a.mediaId }, label: { und: 'b.wav' } },
  ]);
  expect(search('first.wav')).toEqual([]);
  const alias = (name: string) =>
    registerProjectAsset(db, { kind: 'media', id: f.a.mediaId }, name);
  alias('c.wav');
  const fourth = alias('d.wav');
  expect(media()?.filename).toBe('a.wav · b.wav · c.wav');
  expect(search('D.wav')).toMatchObject([
    { ref: { targetId: f.a.mediaId }, label: { und: 'd.wav' } },
  ]);
  db.prepare("UPDATE project_assets SET media_qualification_status='unavailable' WHERE id=?").run(
    fourth,
  );
  expect(search('D.wav')).toEqual([]);
  db.prepare(
    "UPDATE project_assets SET media_qualification_status='ready', deleted_at=created_at, retain_until=created_at WHERE id=?",
  ).run(fourth);
  expect(search('D.wav')).toEqual([]);
  db.prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')").run(f.second);
  expect(media()?.filename).toBe('');
  expect(search('b.wav')).toEqual([]);
  expect(search('a.wav')).toEqual([]);
  expect(read().manuscripts.map((m) => m.recording?.filename)).toEqual([null, null]);
  expect(source(first.id)).toBeNull();
  expect(source(second.id)).toBeNull();
  expect(getManuscript(db, first.id)?.assetId).toBe(f.a.assetId);
  expect(getManuscript(db, second.id)?.assetId).toBe(f.second);
});

it('keeps two selected asset identities through creation receipts, process-equivalent reopen, selected and full packages', () => {
  const f = fixture();
  const first = f.make(f.a.assetId),
    second = f.make(f.second);
  declareFixtureRoles(f.db);
  const metadata = call(f.sessionId, 'manuscripts.metadata.get', { id: first.id }) as {
    objectLanguages: { languageId: string }[];
    workingLanguages: { languageId: string }[];
  };
  // Only the actual configured fields cross the operation contract.
  const { objectLanguages, workingLanguages } = metadata;
  const input = {
    encodingVersion: 1,
    operationId: 'source-create',
    title: { und: 'Configured source' },
    mode: 'recording',
    assetId: f.second,
    layerName: { und: 'Original' },
    defaultLanguageId: objectLanguages[0]!.languageId,
    objectLanguages,
    workingLanguages,
    fieldValues: {},
    layerFieldValues: {},
  };
  const configured = createConfiguredManuscript(f.db, input, undefined, f.folder);
  expect(createConfiguredManuscript(f.db, input, undefined, f.folder)).toEqual(configured);
  expect(f.db.prepare('SELECT count(*) AS n FROM model_runs').get()).toEqual({ n: 0 });
  expect(
    readAssetUses(f.db, f.a.assetId)
      .entries.filter((x) => x.origin === 'recording')
      .map((x) => x.id),
  ).toEqual([first.id]);
  expect(
    readAssetUses(f.db, f.second)
      .entries.filter((x) => x.origin === 'recording')
      .map((x) => x.id)
      .sort(),
  ).toEqual([second.id, configured.manuscript.id].sort());
  for (const [bytes, restore] of [
    [exportDesktopJym(f.db, f.folder), importDesktopJym],
    [exportDesktopManuscriptJyt(f.db, [second.id]), importDesktopJyt],
  ] as const) {
    const folder = directory();
    restore(folder, bytes);
    const opened = openProject(folder);
    expect(getManuscript(opened.db, second.id)).toMatchObject({
      assetId: f.second,
      mediaId: f.a.mediaId,
    });
    opened.close();
  }
  const backupDir = directory();
  saveDailyProjectBackup({
    db: f.db,
    folder: f.folder,
    backupDir,
    now: new Date('2026-12-06T12:00:00'),
  });
  const backupDestination = directory();
  restoreDailyBackup({ backupDir, day: '2026-12-06', destination: backupDestination });
  const restored = openProject(backupDestination);
  expect(getManuscript(restored.db, second.id)).toMatchObject({
    assetId: f.second,
    mediaId: f.a.mediaId,
  });
  restored.close();
  const folder = f.folder;
  resetDesktopSessions();
  const reopened = openDesktopSession(folder, [folder]);
  const db = requireDesktopSession(reopened.sessionId).db;
  expect(getManuscript(db, first.id)).toMatchObject({ assetId: f.a.assetId, mediaId: f.a.mediaId });
  expect(getManuscript(db, second.id)).toMatchObject({ assetId: f.second, mediaId: f.a.mediaId });
  expect(
    db
      .prepare('PRAGMA table_info(manuscripts)')
      .all()
      .map((x) => (x as { name: string }).name),
  ).toContain('asset_id');
  expect(
    db
      .prepare('PRAGMA table_info(manuscripts)')
      .all()
      .map((x) => (x as { name: string }).name),
  ).not.toContain('media_id');
}, 15_000);
it('rechecks source qualification, lifecycle and actual bytes on submit; ambiguous media cannot select a record', () => {
  const f = fixture();
  expect(() =>
    call(f.sessionId, 'manuscripts.create', { title: { und: 'Ambiguous' }, mediaId: f.a.mediaId }),
  ).toThrow('ambiguous');
  expect(() => f.make('missing')).toThrow('unavailable');
  f.db
    .prepare("UPDATE project_assets SET media_qualification_status='unavailable' WHERE id=?")
    .run(f.b.assetId);
  expect(() => f.make(f.b.assetId)).toThrow('unavailable');
  f.db
    .prepare(
      "UPDATE project_assets SET media_qualification_status='ready',deleted_at=?,retain_until=? WHERE id=?",
    )
    .run('2026-12-01T00:00:00.000Z', '2026-12-31T00:00:00.000Z', f.b.assetId);
  expect(() => f.make(f.b.assetId)).toThrow('unavailable');
  const draft = f.make(null);
  const layer = call(f.sessionId, 'layers.create', {
    manuscriptId: draft.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const paragraph = call(f.sessionId, 'units.create', {
    layerId: layer.id,
    startMs: null,
    endMs: null,
    text: 'preserved body',
  }) as { id: string };
  const before = call(f.sessionId, 'units.get', { id: paragraph.id });
  const preview = call(f.sessionId, 'manuscripts.attachMediaPreview', {
    id: draft.id,
    assetId: f.a.assetId,
  }) as { baseline: string };
  expect(call(f.sessionId, 'units.get', { id: paragraph.id })).toEqual(before);
  // A preview (or cancellation) never writes a source.
  expect(getManuscript(f.db, draft.id)?.assetId).toBeNull();
  writeFileSync(join(f.folder, 'first.wav'), 'changed');
  expect(() =>
    call(f.sessionId, 'manuscripts.attachMedia', {
      id: draft.id,
      assetId: f.a.assetId,
      baseline: preview.baseline,
    }),
  ).toThrow('corrupt');
  expect(getManuscript(f.db, draft.id)?.assetId).toBeNull();
  expect(call(f.sessionId, 'units.get', { id: paragraph.id })).toEqual(before);
});
it('locks recoverable times but allows untimed text and byte-identical record switches, with identity undo/redo', () => {
  const f = fixture();
  const manuscript = f.make(f.a.assetId);
  const layer = call(f.sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const unit = call(f.sessionId, 'units.create', {
    layerId: layer.id,
    startMs: null,
    endMs: null,
    text: 'untimed',
  }) as { id: string };
  f.attach(manuscript.id, f.b.assetId);
  f.attach(manuscript.id, f.a.assetId);
  call(f.sessionId, 'units.assignTime', { unitId: unit.id, startMs: 100, endMs: 200 });
  const preview = call(f.sessionId, 'units.clearAlignmentPreview', { unitId: unit.id }) as {
    baseline: string;
  };
  call(f.sessionId, 'units.clearAlignment', { unitId: unit.id, baseline: preview.baseline });
  expect(() => f.attach(manuscript.id, f.b.assetId)).toThrow('locked');
  f.attach(manuscript.id, f.second);
  expect(getManuscript(f.db, manuscript.id)?.assetId).toBe(f.second);
  call(f.sessionId, 'units.undo', { manuscriptId: manuscript.id });
  expect(getManuscript(f.db, manuscript.id)?.assetId).toBe(f.a.assetId);
  call(f.sessionId, 'units.redo', { manuscriptId: manuscript.id });
  expect(getManuscript(f.db, manuscript.id)?.assetId).toBe(f.second);
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  // Memory-only time restoration has gone; persisted unit still has null times.
  const result = call(reopened.sessionId, 'manuscripts.attachMediaPreview', {
    id: manuscript.id,
    assetId: f.b.assetId,
  });
  expect(result).toMatchObject({ assetId: f.b.assetId });
});

it('keeps the source lock for recoverable soft-deleted layers after reopening', () => {
  const f = fixture();
  const manuscript = f.make(f.a.assetId);
  const layer = call(f.sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  call(f.sessionId, 'units.create', {
    layerId: layer.id,
    startMs: 100,
    endMs: 200,
    text: 'recoverable',
  });
  f.db
    .prepare(
      "UPDATE layers SET deleted_at='2026-12-06T00:00:00.000Z',retain_until='2027-03-06T00:00:00.000Z' WHERE id=?",
    )
    .run(layer.id);
  expect(() => f.attach(manuscript.id, f.b.assetId)).toThrow('locked');
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(
    call(reopened.sessionId, 'manuscripts.attachMediaPreview', {
      id: manuscript.id,
      assetId: f.b.assetId,
    }),
  ).toMatchObject({ requiresAlignment: true, times: { locked: true, deleted: true } });
});

function versionFixture(duration = 5.5) {
  const f = fixture();
  f.db.prepare('UPDATE media SET duration=? WHERE id=?').run(duration, f.b.mediaId);
  const manuscript = f.make(f.a.assetId);
  const layer = call(f.sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const unit = call(f.sessionId, 'units.create', {
    layerId: layer.id,
    startMs: 100,
    endMs: 5000,
    text: 'retained annotation',
  }) as { id: string };
  const preview = () =>
    call(f.sessionId, 'manuscripts.attachMediaPreview', {
      id: manuscript.id,
      assetId: f.b.assetId,
      intent: 'sameRecordingVersion',
    }) as { baseline: string; recoverableOutside: boolean };
  const submit = (baseline: string, extra = {}) =>
    call(f.sessionId, 'manuscripts.attachMedia', {
      id: manuscript.id,
      assetId: f.b.assetId,
      intent: 'sameRecordingVersion',
      confirmed: true,
      baseline,
      ...extra,
    });
  return { ...f, manuscript, layer, unit, preview, submit };
}
it.each([5, 5.001, 4.999, 4.99, 20])(
  'uses annotation bounds rather than a duration-difference threshold for %s seconds',
  (duration) => {
    const f = versionFixture(duration),
      p = f.preview();
    if (duration < 5) {
      expect(p.recoverableOutside).toBe(true);
      expect(() => f.submit(p.baseline)).toThrow('times');
    } else {
      f.submit(p.baseline);
      expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.b.assetId);
    }
  },
);
it('requires explicit version intent and affirmation, then restores source identity and uses on undo, redo and reopen', () => {
  const f = versionFixture();
  expect(() => f.attach(f.manuscript.id, f.b.assetId)).toThrow('locked');
  const p = f.preview();
  expect(() => f.submit(p.baseline, { confirmed: false })).toThrow('confirmation');
  f.submit(p.baseline, { operationId: 'version-once' });
  f.submit(p.baseline, { operationId: 'version-once' });
  expect(
    readAssetUses(f.db, f.a.assetId).entries.filter((x) => x.origin === 'recording'),
  ).toHaveLength(0);
  expect(
    readAssetUses(f.db, f.b.assetId)
      .entries.filter((x) => x.origin === 'recording')
      .map((x) => x.id),
  ).toEqual([f.manuscript.id]);
  call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.a.assetId);
  call(f.sessionId, 'units.redo', { manuscriptId: f.manuscript.id });
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.b.assetId);
  expect(call(f.sessionId, 'units.get', { id: f.unit.id })).toMatchObject({
    startMs: 100,
    endMs: 5000,
    text: 'retained annotation',
  });
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(
    getManuscript(requireDesktopSession(reopened.sessionId).db, f.manuscript.id),
  ).toMatchObject({ assetId: f.b.assetId, mediaId: f.b.mediaId });
  expect(call(reopened.sessionId, 'units.get', { id: f.unit.id })).toMatchObject({
    startMs: 100,
    endMs: 5000,
    text: 'retained annotation',
  });
}, 15_000);
it('rejects stale version previews, changed file bytes, detached timed bypass and recoverable history beyond a shorter ending', () => {
  const f = versionFixture(4.6);
  const clear = call(f.sessionId, 'units.clearAlignmentPreview', { unitId: f.unit.id }) as {
    baseline: string;
  };
  call(f.sessionId, 'units.clearAlignment', { unitId: f.unit.id, baseline: clear.baseline });
  expect(f.preview().recoverableOutside).toBe(true);
  expect(() => f.submit(f.preview().baseline)).toThrow('times');
  f.db.prepare('UPDATE media SET duration=5.4 WHERE id=?').run(f.b.mediaId);
  const p = f.preview();
  f.db
    .prepare('UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=?')
    .run(f.a.assetId);
  expect(() => f.submit(p.baseline)).toThrow('stale');
  const valid = f.preview();
  writeFileSync(join(f.folder, 'different.wav'), 'corrupt');
  expect(() => f.submit(valid.baseline)).toThrow('corrupt');
  const detached = call(f.sessionId, 'manuscripts.detachMediaPreview', { id: f.manuscript.id }) as {
    baseline: string;
  };
  call(f.sessionId, 'manuscripts.detachMedia', {
    id: f.manuscript.id,
    baseline: detached.baseline,
  });
  writeFileSync(join(f.folder, 'different.wav'), 'different');
  expect(() => f.attach(f.manuscript.id, f.b.assetId)).toThrow('locked');
});

it('keeps a version history step after failed byte verification and replays it after the original file is restored', () => {
  const f = versionFixture();
  f.submit(f.preview().baseline);
  writeFileSync(join(f.folder, 'first.wav'), 'modified original');
  expect(() => call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id })).toThrow(
    'corrupt',
  );
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.b.assetId);
  writeFileSync(join(f.folder, 'first.wav'), 'first');
  call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.a.assetId);
  call(f.sessionId, 'units.redo', { manuscriptId: f.manuscript.id });
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.b.assetId);
});

it('verifies an unknown version result using the same receipt, without a second source change or history step', async () => {
  const f = versionFixture();
  const { createDesktopClient } = await import('./client');
  let lost = true;
  const client = createDesktopClient({
    desktopCall: async (session, method, args) => {
      if (lost && method === 'units.inspectEdit') throw new Error('inspection offline');
      const value = call(session, method, args);
      if (lost && method === 'manuscripts.attachMedia')
        throw new Error('response lost after commit');
      return value;
    },
  });
  const payload = {
    id: f.manuscript.id,
    assetId: f.b.assetId,
    baseline: f.preview().baseline,
    intent: 'sameRecordingVersion' as const,
    confirmed: true,
  };
  await expect(
    client.attachManuscriptMedia(f.sessionId, payload, 'version-unknown'),
  ).rejects.toThrow('edit outcome is unknown');
  const saved = getManuscript(f.db, f.manuscript.id)!;
  expect(saved.assetId).toBe(f.b.assetId);
  lost = false;
  await expect(
    client.attachManuscriptMedia(f.sessionId, payload, 'version-unknown'),
  ).resolves.toMatchObject({
    assetId: saved.assetId,
    mediaId: saved.mediaId,
    lifecycleGeneration: saved.lifecycleGeneration,
  });
  expect(getManuscript(f.db, f.manuscript.id)).toEqual(saved);
  call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.a.assetId);
});

it('keeps shared source identities and attachments through version history, process reopen, selected exchange and full backup recovery', () => {
  const f = versionFixture();
  const other = f.make(f.a.assetId);
  const independent = f.make(f.second);
  declareFixtureRoles(f.db);
  let asset = getProjectAsset(f.db, f.a.assetId);
  for (const manuscriptId of [f.manuscript.id, other.id]) {
    asset = call(f.sessionId, 'assets.link', {
      assetId: asset.asset.id,
      assetExpectedRevision: asset.asset.metadata_revision,
      operationId: `attachment-${manuscriptId}`,
      target: { kind: 'manuscript', id: manuscriptId },
      information: {},
    }) as typeof asset;
  }
  const links = asset.links;
  const uses = (db: typeof f.db, assetId: string, origin: 'recording' | 'link') =>
    readAssetUses(db, assetId)
      .entries.filter((entry) => entry.origin === origin)
      .map((entry) => entry.location?.manuscriptId)
      .sort();
  const check = (db: typeof f.db, replaced: boolean) => {
    expect(getManuscript(db, f.manuscript.id)?.assetId).toBe(replaced ? f.b.assetId : f.a.assetId);
    expect(getManuscript(db, other.id)?.assetId).toBe(f.a.assetId);
    expect(getManuscript(db, independent.id)?.assetId).toBe(f.second);
    expect(getManuscript(db, independent.id)?.mediaId).toBe(f.a.mediaId);
    expect(
      db
        .prepare('SELECT body FROM unit_texts WHERE unit_id=? AND layer_id=?')
        .get(f.unit.id, f.layer.id),
    ).toEqual({ body: 'retained annotation' });
    expect(uses(db, f.a.assetId, 'recording')).toEqual(
      (replaced ? [other.id] : [f.manuscript.id, other.id]).sort(),
    );
    expect(uses(db, f.b.assetId, 'recording')).toEqual(replaced ? [f.manuscript.id] : []);
    expect(uses(db, f.second, 'recording')).toEqual([independent.id]);
    expect(getProjectAsset(db, f.a.assetId).links).toEqual(links);
    expect(uses(db, f.a.assetId, 'link')).toEqual([f.manuscript.id, other.id].sort());
    expect(getProjectAsset(db, f.a.assetId).asset.deleted_at).toBeNull();
    expect(db.prepare('SELECT start_ms,end_ms FROM units WHERE id=?').get(f.unit.id)).toEqual({
      start_ms: 100,
      end_ms: 5000,
    });
  };
  f.submit(f.preview().baseline);
  check(f.db, true);
  for (const assetId of [f.a.assetId, f.second, f.b.assetId]) {
    expect(call(f.sessionId, 'assets.previewDelete', { assetId })).toMatchObject({
      canDelete: false,
    });
    const current = getProjectAsset(f.db, assetId).asset;
    expect(() =>
      call(f.sessionId, 'assets.delete', {
        assetId,
        assetExpectedRevision: current.metadata_revision,
        assetExpectedGeneration: current.lifecycle_generation,
        operationId: `blocked-${assetId}`,
      }),
    ).toThrow();
  }
  call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
  check(f.db, false);
  call(f.sessionId, 'units.redo', { manuscriptId: f.manuscript.id });
  check(f.db, true);
  const backupDir = directory();
  saveDailyProjectBackup({
    db: f.db,
    folder: f.folder,
    backupDir,
    now: new Date('2026-12-06T12:00:00.000Z'),
  });
  for (const kind of ['package', 'daily'] as const) {
    const destination = directory();
    if (kind === 'package') importDesktopJym(destination, exportDesktopJym(f.db, f.folder));
    else restoreDailyBackup({ backupDir, day: '2026-12-06', destination });
    const restored = openProject(destination);
    try {
      check(restored.db, true);
      for (const [id, expected] of [
        [f.a.mediaId, 'first'],
        [f.b.mediaId, 'different'],
      ] as const) {
        const row = restored.db.prepare('SELECT relpath FROM media WHERE id=?').get(id) as {
          relpath: string;
        };
        expect(readFileSync(join(destination, row.relpath), 'utf8')).toBe(expected);
      }
    } finally {
      restored.close();
    }
  }
  const destination = directory();
  importDesktopJyt(destination, exportDesktopManuscriptJyt(f.db, [f.manuscript.id]));
  const selected = openProject(destination);
  try {
    expect(getManuscript(selected.db, f.manuscript.id)?.assetId).toBe(f.b.assetId);
    expect(getManuscript(selected.db, other.id)).toBeNull();
    expect(getManuscript(selected.db, independent.id)).toBeNull();
    expect(getProjectAsset(selected.db, f.a.assetId).links).toEqual(
      links.filter((link) => link.manuscript_id === f.manuscript.id),
    );
    expect(uses(selected.db, f.a.assetId, 'recording')).toEqual([]);
    expect(uses(selected.db, f.b.assetId, 'recording')).toEqual([f.manuscript.id]);
    expect(
      selected.db.prepare('SELECT id FROM project_assets WHERE id=?').get(f.second),
    ).toBeUndefined();
  } finally {
    selected.close();
  }
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  check(requireDesktopSession(reopened.sessionId).db, true);
  expect(readFileSync(join(f.folder, 'first.wav'), 'utf8')).toBe('first');
  expect(readFileSync(join(f.folder, 'different.wav'), 'utf8')).toBe('different');
});

it('rejects a shorter version after moving then resizing a reopened segment with a recoverable later endpoint', () => {
  const f = versionFixture(4.6);
  f.db.prepare('UPDATE units SET start_ms=4000 WHERE id=?').run(f.unit.id);
  resetDesktopSessions();
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  call(sessionId, 'units.moveUnit', { unitId: f.unit.id, delta: -4000 });
  call(sessionId, 'units.moveEdge', { unitId: f.unit.id, edge: 'end', time: 500 });
  const preview = call(sessionId, 'manuscripts.attachMediaPreview', {
    id: f.manuscript.id,
    assetId: f.b.assetId,
    intent: 'sameRecordingVersion',
  }) as { baseline: string; times: { maxMs: number }; recoverableOutside: boolean };
  expect(preview.times.maxMs).toBe(5000);
  expect(preview.recoverableOutside).toBe(true);
  expect(() =>
    call(sessionId, 'manuscripts.attachMedia', {
      id: f.manuscript.id,
      assetId: f.b.assetId,
      intent: 'sameRecordingVersion',
      confirmed: true,
      baseline: preview.baseline,
    }),
  ).toThrow('times');
  expect(getManuscript(requireDesktopSession(sessionId).db, f.manuscript.id)?.assetId).toBe(
    f.a.assetId,
  );
  call(sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
  call(sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
  expect(call(sessionId, 'units.get', { id: f.unit.id })).toMatchObject({
    startMs: 4000,
    endMs: 5000,
  });
});

it('retains a source asset identity held by version undo even when another asset shares its bytes', async () => {
  const f = versionFixture();
  f.submit(f.preview().baseline);
  let asset = getProjectAsset(f.db, f.a.assetId).asset;
  const lifecycle = () => ({
    assetId: asset.id,
    assetExpectedRevision: asset.metadata_revision,
    assetExpectedGeneration: asset.lifecycle_generation,
    operationId: crypto.randomUUID(),
  });
  asset = (call(f.sessionId, 'assets.delete', lifecycle()) as ReturnType<typeof getProjectAsset>)
    .asset;
  expect(call(f.sessionId, 'assets.previewPurge', { assetId: asset.id })).toMatchObject({
    canPurge: false,
    blocker: 'held',
  });
  await expect(
    Promise.resolve().then(() => call(f.sessionId, 'assets.purge', lifecycle())),
  ).rejects.toThrow('held');
  asset = (call(f.sessionId, 'assets.restore', lifecycle()) as ReturnType<typeof getProjectAsset>)
    .asset;
  call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.a.assetId);
  call(f.sessionId, 'units.redo', { manuscriptId: f.manuscript.id });
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.b.assetId);
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(
    getManuscript(requireDesktopSession(reopened.sessionId).db, f.manuscript.id)?.assetId,
  ).toBe(f.b.assetId);
  const currentAsset = getProjectAsset(
    requireDesktopSession(reopened.sessionId).db,
    f.a.assetId,
  ).asset;
  const deleted = call(reopened.sessionId, 'assets.delete', {
    assetId: currentAsset.id,
    assetExpectedRevision: currentAsset.metadata_revision,
    assetExpectedGeneration: currentAsset.lifecycle_generation,
    operationId: crypto.randomUUID(),
  }) as ReturnType<typeof getProjectAsset>;
  expect(
    call(reopened.sessionId, 'assets.previewPurge', { assetId: currentAsset.id }),
  ).toMatchObject({ canPurge: true, removesFile: false });
  expect(
    await call(reopened.sessionId, 'assets.purge', {
      assetId: deleted.asset.id,
      assetExpectedRevision: deleted.asset.metadata_revision,
      assetExpectedGeneration: deleted.asset.lifecycle_generation,
      operationId: crypto.randomUUID(),
    }),
  ).toMatchObject({ state: 'purged', fileRemoved: false });
  expect(readFileSync(join(f.folder, 'first.wav'), 'utf8')).toBe('first');
});

it('yields to the event loop and verifies one physical original only once for an candidate source preview', async () => {
  const f = fixture(),
    manuscript = f.make(f.a.assetId);
  const digest = vi.spyOn(assetFiles, 'hashAssetFile');
  let ticked = false;
  const tick = new Promise<void>((resolve) =>
    setImmediate(() => {
      ticked = true;
      resolve();
    }),
  );
  try {
    const result = await callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      'manuscripts.attachMediaPreview',
      { id: manuscript.id, assetId: f.b.assetId },
    );
    expect(result).toMatchObject({ assetId: f.b.assetId });
    expect(ticked).toBe(true);
    expect(digest).toHaveBeenCalledTimes(1);
  } finally {
    await tick;
    digest.mockRestore();
  }
});

it('rejects bytes changed during asynchronous verification, releases the lease and writes no source', async () => {
  const f = fixture(),
    manuscript = f.make(null);
  const original = assetFiles.hashAssetFile;
  const hash = vi.spyOn(assetFiles, 'hashAssetFile').mockImplementationOnce(async (file) => {
    const value = await original(file);
    writeFileSync(file, 'modified during verification');
    return value;
  });
  try {
    await expect(
      callDesktopSessionWithVerifiedFiles(f.sessionId, 'manuscripts.attachMediaPreview', {
        id: manuscript.id,
        assetId: f.b.assetId,
      }),
    ).rejects.toThrow('corrupt');
    expect(getManuscript(f.db, manuscript.id)?.assetId).toBeNull();
    const { assetFilePinned } = await import('./projectAssetReferences');
    expect(assetFilePinned(f.db, { kind: 'media', id: f.b.mediaId })).toBe(false);
  } finally {
    hash.mockRestore();
  }
});

it('does not cache a verified original across separate source operations', async () => {
  const f = fixture(),
    manuscript = f.make(null);
  const input = { id: manuscript.id, assetId: f.b.assetId };
  const preview = (await callDesktopSessionWithVerifiedFiles(
    f.sessionId,
    'manuscripts.attachMediaPreview',
    input,
  )) as { baseline: string };
  writeFileSync(join(f.folder, 'different.wav'), 'changed after preview');
  await expect(
    callDesktopSessionWithVerifiedFiles(f.sessionId, 'manuscripts.attachMedia', {
      ...input,
      baseline: preview.baseline,
    }),
  ).rejects.toThrow('corrupt');
  expect(getManuscript(f.db, manuscript.id)?.assetId).toBeNull();
});

it('keeps candidate preview event-loop stalls below 200ms for a 512 MiB original', async () => {
  const f = fixture();
  const { openSync, writeSync, closeSync } = await import('node:fs');
  const chunk = Buffer.alloc(1024 * 1024, 23),
    hasher = createHash('sha256');
  const fd = openSync(join(f.folder, 'first.wav'), 'w');
  try {
    for (let n = 0; n < 512; n++) {
      writeSync(fd, chunk);
      hasher.update(chunk);
    }
  } finally {
    closeSync(fd);
  }
  f.db.prepare('UPDATE media SET sha256=? WHERE id=?').run(hasher.digest('hex'), f.a.mediaId);
  const manuscript = f.make(null);
  let last = performance.now(),
    maxGap = 0;
  const tick = setInterval(() => {
    const now = performance.now();
    maxGap = Math.max(maxGap, now - last);
    last = now;
  }, 5);
  try {
    await new Promise((resolve) => setTimeout(resolve, 20));
    const start = performance.now();
    await callDesktopSessionWithVerifiedFiles(f.sessionId, 'manuscripts.attachMediaPreview', {
      id: manuscript.id,
      assetId: f.a.assetId,
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    process.stdout.write(
      `512 MiB source preview ${JSON.stringify({ totalMs: Math.round(performance.now() - start), maxEventLoopGapMs: Math.round(maxGap) })}\n`,
    );
    expect(maxGap).toBeLessThan(200);
  } finally {
    clearInterval(tick);
  }
}, 20000);

it('does not write through an expired session after asynchronous source verification', async () => {
  const f = fixture(),
    manuscript = f.make(null);
  const original = assetFiles.hashAssetFile;
  const hash = vi.spyOn(assetFiles, 'hashAssetFile').mockImplementationOnce(async (file) => {
    const value = await original(file);
    resetDesktopSessions();
    return value;
  });
  try {
    await expect(
      callDesktopSessionWithVerifiedFiles(f.sessionId, 'manuscripts.attachMediaPreview', {
        id: manuscript.id,
        assetId: f.b.assetId,
      }),
    ).rejects.toThrow('session expired');
    const reopened = openDesktopSession(f.folder, [f.folder]);
    expect(
      getManuscript(requireDesktopSession(reopened.sessionId).db, manuscript.id)?.assetId,
    ).toBeNull();
  } finally {
    hash.mockRestore();
  }
});

it('returns an already committed source receipt without requiring the original bytes again', async () => {
  const f = fixture(),
    manuscript = f.make(null);
  const preview = (await callDesktopSessionWithVerifiedFiles(
    f.sessionId,
    'manuscripts.attachMediaPreview',
    { id: manuscript.id, assetId: f.a.assetId },
  )) as { baseline: string };
  const input = {
    id: manuscript.id,
    assetId: f.a.assetId,
    baseline: preview.baseline,
    operationId: crypto.randomUUID(),
  };
  const result = await callDesktopSessionWithVerifiedFiles(
    f.sessionId,
    'manuscripts.attachMedia',
    input,
  );
  writeFileSync(join(f.folder, 'first.wav'), 'damaged after commit');
  expect(
    await callDesktopSessionWithVerifiedFiles(f.sessionId, 'manuscripts.attachMedia', input),
  ).toEqual(result);
});

for (const state of ['missing', 'corrupt'] as const) {
  it(`reconnects a ${state} timed source through assets.reconnect without changing its identity or annotations after reopen`, async () => {
    const f = versionFixture();
    const snapshot = getManuscript(f.db, f.manuscript.id);
    const times = call(f.sessionId, 'units.get', { id: f.unit.id });
    const scope = {
      sessionId: f.sessionId,
      epoch: desktopSessionEpoch(),
      ownerId: 0,
      folder: f.folder,
    };
    const copy = join(f.folder, 'backup.wav');
    writeFileSync(copy, readFileSync(join(f.folder, 'first.wav')));
    const candidateId = await prepareAssetCandidate(scope, copy, () => true);
    if (state === 'missing') rmSync(join(f.folder, 'first.wav'));
    else writeFileSync(join(f.folder, 'first.wav'), 'damaged');
    await expect(
      callDesktopSessionWithVerifiedFiles(f.sessionId, 'manuscripts.attachMediaPreview', {
        id: f.manuscript.id,
        assetId: f.a.assetId,
      }),
    ).resolves.toMatchObject({ source: { assetId: f.a.assetId }, times: { locked: true } });
    await expect(
      callDesktopSessionWithVerifiedFiles(f.sessionId, 'assets.inspect', { assetId: f.a.assetId }),
    ).resolves.toMatchObject({ status: state });
    await expect(
      callDesktopSessionWithVerifiedFiles(f.sessionId, 'assets.reconnect', {
        assetId: f.a.assetId,
        assetExpectedRevision: getProjectAsset(f.db, f.a.assetId).asset.metadata_revision,
        candidateId,
        operationId: `reconnect-${state}`,
      }),
    ).resolves.toEqual({ assetId: f.a.assetId, status: 'ready' });
    expect(readFileSync(join(f.folder, 'first.wav'), 'utf8')).toBe('first');
    expect(getManuscript(f.db, f.manuscript.id)).toEqual(snapshot);
    expect(call(f.sessionId, 'units.get', { id: f.unit.id })).toEqual(times);
    resetDesktopSessions();
    const reopened = openDesktopSession(f.folder, [f.folder]);
    expect(getManuscript(requireDesktopSession(reopened.sessionId).db, f.manuscript.id)).toEqual(
      snapshot,
    );
    expect(call(reopened.sessionId, 'units.get', { id: f.unit.id })).toEqual(times);
    await expect(
      callDesktopSessionWithVerifiedFiles(reopened.sessionId, 'assets.inspect', {
        assetId: f.a.assetId,
      }),
    ).resolves.toMatchObject({ status: 'ready' });
    await expect(
      callDesktopSessionWithVerifiedFiles(reopened.sessionId, 'manuscripts.attachMediaPreview', {
        id: f.manuscript.id,
        assetId: f.a.assetId,
      }),
    ).resolves.toMatchObject({ times: { locked: true }, source: { assetId: f.a.assetId } });
  });
}

it('allows a much shorter version only when every recoverable annotation still fits', () => {
  const f = fixture();
  const manuscript = f.make(f.a.assetId);
  const layer = call(f.sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  call(f.sessionId, 'units.create', {
    layerId: layer.id,
    startMs: 0,
    endMs: 1000,
    text: 'preserved',
  });
  f.db.prepare('UPDATE media SET duration=1 WHERE id=?').run(f.b.mediaId);
  const preview = call(f.sessionId, 'manuscripts.attachMediaPreview', {
    id: manuscript.id,
    assetId: f.b.assetId,
    intent: 'sameRecordingVersion',
  }) as { baseline: string; differenceSeconds: number; recoverableOutside: boolean };
  expect(preview).toMatchObject({ differenceSeconds: -4, recoverableOutside: false });
  call(f.sessionId, 'manuscripts.attachMedia', {
    id: manuscript.id,
    assetId: f.b.assetId,
    intent: 'sameRecordingVersion',
    confirmed: true,
    baseline: preview.baseline,
  });
  expect(getManuscript(f.db, manuscript.id)?.assetId).toBe(f.b.assetId);
});

it('verifies intermediate sources before a jump and rechecks the writer epoch after probing', async () => {
  const f = fixture();
  const { id } = f.make(f.a.assetId);
  const created = call(f.sessionId, 'history.readSummary', { scopeId: 'manuscript/' + id }) as {
    current: string;
  };
  f.attach(id, f.b.assetId);
  f.attach(id, f.second);
  const scopeId = 'manuscript/' + id;
  const read = () =>
    call(f.sessionId, 'history.readSummary', { scopeId }) as {
      epoch: number;
      revisions: Record<string, number>;
      current: string;
    };
  const initial = read();
  const jump = (
    input: typeof initial,
    target: unknown,
    operationId: string,
    probe = async (_file: string) => 5,
  ) =>
    callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      'history.jump',
      { scopeId, epoch: input.epoch, revisions: input.revisions, target, operationId },
      undefined,
      0,
      () => true,
      probe,
    );
  const start = { kind: 'after', frameId: created.current };
  rmSync(join(f.folder, 'different.wav'));
  await expect(jump(initial, start, 'missing')).rejects.toThrow();
  expect(read()).toEqual(initial);
  expect(getManuscript(f.db, id)?.assetId).toBe(f.second);
  writeFileSync(join(f.folder, 'different.wav'), 'different');
  const seen: string[] = [];
  expect(
    await jump(initial, start, 'back', async (file) => {
      seen.push(file);
      return 5;
    }),
  ).toMatchObject({ moved: 2 });
  expect(seen.map((file) => basename(file))).toEqual(['different.wav', 'first.wav']);
  expect(getManuscript(f.db, id)?.assetId).toBe(f.a.assetId);
  const after = { kind: 'after', frameId: initial.current };
  await expect(
    jump(read(), after, 'expired', async () => {
      call(f.sessionId, 'reopen', {});
      return 5;
    }),
  ).rejects.toThrow('session expired');
  expect(getManuscript(requireDesktopSession(f.sessionId).db, id)?.assetId).toBe(f.a.assetId);
  expect(await jump(read(), after, 'forward')).toMatchObject({ moved: 2 });
  expect(getManuscript(requireDesktopSession(f.sessionId).db, id)?.assetId).toBe(f.second);
  expect(await jump(read(), { kind: 'initial' }, 'undo-including-create')).toMatchObject({
    moved: 3,
  });
  expect(getManuscript(requireDesktopSession(f.sessionId).db, id)?.deletedAt).not.toBeNull();
  expect(await jump(read(), after, 'redo-including-create')).toMatchObject({ moved: 3 });
  expect(getManuscript(requireDesktopSession(f.sessionId).db, id)).toMatchObject({
    assetId: f.second,
    deletedAt: null,
  });
});

it('restores a verified silent source without requiring audio and still checks file integrity', async () => {
  const f = fixture();
  f.db
    .prepare("UPDATE project_assets SET media_qualification_status='ready-video-only' WHERE id=?")
    .run(f.a.assetId);
  const { id } = f.make(f.a.assetId);
  const scopeId = 'manuscript/' + id;
  f.attach(id, f.b.assetId);
  const replay = (direction: 'undo' | 'redo') => {
    const state = call(f.sessionId, 'history.state', { scopeId }) as {
      revision: number;
      undo: { frameId: string }[];
      redo: { frameId: string }[];
    };
    return callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      'history.' + direction,
      {
        scopeId,
        frameId: state[direction].at(-1)!.frameId,
        revisions: { [scopeId]: state.revision },
        operationId: randomUUID(),
      },
      undefined,
      0,
      () => true,
      async (file) => {
        if (basename(file) === 'first.wav') throw Error('no audio');
        return 5;
      },
    );
  };
  writeFileSync(join(f.folder, 'first.wav'), 'corrupt');
  await expect(replay('undo')).rejects.toThrow();
  expect(getManuscript(f.db, id)?.assetId).toBe(f.b.assetId);
  writeFileSync(join(f.folder, 'first.wav'), 'first');
  await replay('undo');
  expect(getManuscript(f.db, id)).toMatchObject({ assetId: f.a.assetId, videoOnly: true });
  await replay('redo');
  expect(getManuscript(f.db, id)?.assetId).toBe(f.b.assetId);
  await replay('undo');
  call(f.sessionId, 'reopen', {});
  expect(getManuscript(requireDesktopSession(f.sessionId).db, id)).toMatchObject({
    assetId: f.a.assetId,
    videoOnly: true,
  });
});
