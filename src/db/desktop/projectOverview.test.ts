import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, expect, it, vi } from 'vitest';
import { createDesktopClient } from './client';
import { callDesktopFixture as callDesktopSession } from '../../test/desktopLayerFixture';
import {
  desktopSessionEpoch,
  openDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from './projectSession';
import type { ProjectOverview } from './projectOverview';
import type { AssetSnapshot } from './projectAssets';
import { prepareAssetCandidate } from './projectAssetCandidates';

const roots: string[] = [];
afterEach(() => {
  vi.restoreAllMocks();
  resetDesktopSessions();
  for (const folder of roots.splice(0)) rmSync(folder, { recursive: true, force: true });
});
function fixture() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-overview-'));
  roots.push(folder);
  const { sessionId } = openDesktopSession(folder, [folder]);
  const client = createDesktopClient({
    desktopCall: async (id, method, input) => callDesktopSession(id, method, input),
  });
  const db = requireDesktopSession(sessionId).db;
  return { folder, db, sessionId, client, read: () => client.getProjectOverview(sessionId) };
}
async function text(f: ReturnType<typeof fixture>, title = 'Synthetic text') {
  const manuscript = await f.client.createTextManuscript(f.sessionId, { und: title });
  const layer = await f.client.createLayer(f.sessionId, {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    contentType: 'transcription',
    tierType: 'time-aligned',
  });
  return { manuscript, layer };
}
async function unit(f: ReturnType<typeof fixture>, layerId: string, body: string) {
  return f.client.createUnit(f.sessionId, { layerId, startMs: null, endMs: null, text: body });
}
function row(overview: ProjectOverview, id: string) {
  const found = overview.manuscripts.find((item) => item.id === id);
  if (!found) throw new Error('missing test manuscript');
  return found;
}

it('reads an empty project without writing or fabricating configured languages and attachment totals', async () => {
  const f = fixture();
  const before = f.db.prepare('SELECT total_changes() AS n').get();
  f.db.exec('PRAGMA query_only=ON');
  try {
    const result = await f.read();
    expect(result.project).toMatchObject({
      languages: { object: [], working: [] },
      metadataRevision: 0,
    });
    expect(result.manuscripts).toEqual([]);
    expect(result.recordings).toMatchObject({ count: 0, durationSeconds: 0 });
    expect(result.progress).toEqual({
      state: 'complete',
      measuredManuscripts: 0,
      totalManuscripts: 0,
      counts: { filled: 0, total: 0, percent: null },
    });
    expect(result.attachmentCount).toBeNull();
    expect(await f.read()).toEqual(result);
    expect(f.db.prepare('SELECT total_changes() AS n').get()).toEqual(before);
  } finally {
    f.db.exec('PRAGMA query_only=OFF');
  }
});

it('tracks attachment membership in the snapshot and shows links whose original is missing', async () => {
  const f = fixture();
  const { manuscript } = await text(f);
  const before = await f.read();
  expect(row(before, manuscript.id).hasAttachments).toBe(false);
  const source = join(f.folder, 'field-notes.txt');
  writeFileSync(source, 'Synthetic field notes');
  const candidateId = await prepareAssetCandidate(
    { sessionId: f.sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder: f.folder },
    source,
    () => true,
  );
  const saved = (await callDesktopSession(f.sessionId, 'assets.import', {
    candidateId,
    operationId: randomUUID(),
    choice: { kind: 'new', information: { displayName: 'Field notes' } },
    association: { target: { kind: 'manuscript', id: manuscript.id }, information: {} },
  })) as AssetSnapshot;
  const linked = await f.read();
  expect(linked.contentCounts?.document).toBe((before.contentCounts?.document ?? 0) + 1);
  expect(linked.revision).not.toBe(before.revision);
  expect(row(linked, manuscript.id).hasAttachments).toBe(true);
  const file = f.db
    .prepare('SELECT relpath FROM attachment_files WHERE id=?')
    .get(saved.asset.file_id) as { relpath: string };
  rmSync(join(f.folder, file.relpath));
  await f.client.reopen(f.sessionId);
  expect(row(await f.read(), manuscript.id).hasAttachments).toBe(true);
  await callDesktopSession(f.sessionId, 'assets.unlink', {
    assetId: saved.asset.id,
    assetExpectedRevision: saved.asset.metadata_revision,
    linkId: saved.links[0]!.id,
    linkExpectedRevision: saved.links[0]!.revision,
    operationId: randomUUID(),
  });
  expect(row(await f.read(), manuscript.id).hasAttachments).toBe(false);
});

it('counts committed Unicode-trimmed text, excludes drafts and sums quantities rather than percentages', async () => {
  const f = fixture();
  const a = await text(f, 'A');
  const b = await text(f, 'B');
  await unit(f, a.layer.id, 'saved');
  const empty = await unit(f, a.layer.id, '\u3000\t\u00a0\ufeff');
  await unit(f, a.layer.id, '');
  await f.client.putTextDraft(f.sessionId, {
    ...(await f.client.prepareTextEdit(f.sessionId, empty.id)),
    unitId: empty.id,
    baseBody: empty.text,
    rawInput: 'draft only',
  });
  await unit(f, b.layer.id, 'one');
  await unit(f, b.layer.id, 'two');
  const result = await f.read();
  expect(row(result, a.manuscript.id)).toMatchObject({
    kind: 'text',
    lastActivityAt: expect.any(String),
    progress: { state: 'known', filled: 1, total: 3, percent: 33 },
  });
  expect(row(result, b.manuscript.id).progress).toMatchObject({
    filled: 2,
    total: 2,
    percent: 100,
  });
  expect(result.progress).toMatchObject({
    state: 'complete',
    counts: { filled: 3, total: 5, percent: 60 },
  });
  await f.client.createManuscript(f.sessionId, { title: { und: 'Legacy unknown' } });
  const partial = await f.read();
  expect(partial.progress).toEqual({
    state: 'partial',
    measuredManuscripts: 2,
    totalManuscripts: 3,
    counts: { filled: 3, total: 5, percent: null },
  });
  expect(partial.manuscripts.find((item) => item.kind === 'unknown')?.progress).toEqual({
    state: 'unknown',
    reason: 'no-transcription-layer',
  });
  expect(partial.revision).not.toBe(result.revision);
});

it('keeps zero segments distinct from zero percent and refuses an ambiguous statistical layer', async () => {
  const f = fixture();
  const a = await text(f);
  expect(row(await f.read(), a.manuscript.id).progress).toMatchObject({
    total: 0,
    filled: 0,
    percent: null,
  });
  await unit(f, a.layer.id, '');
  expect(row(await f.read(), a.manuscript.id).progress).toMatchObject({
    total: 1,
    filled: 0,
    percent: 0,
  });
  await f.client.createLayer(f.sessionId, {
    manuscriptId: a.manuscript.id,
    key: 'other',
    name: { und: 'Another language' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  const result = await f.read();
  expect(row(result, a.manuscript.id).progress).toEqual({
    state: 'unknown',
    reason: 'ambiguous-transcription-layer',
  });
  expect(result.progress).toMatchObject({ state: 'unavailable', counts: null });
  const unhosted = await f.client.createTextManuscript(f.sessionId, { und: 'Unhosted text' });
  await f.client.createLayer(f.sessionId, {
    manuscriptId: unhosted.id,
    key: 'unhosted',
    name: { und: 'Unhosted' },
    tierType: 'symbolic-association',
    contentType: 'transcription',
  });
  expect(row(await f.read(), unhosted.id).progress).toEqual({
    state: 'unknown',
    reason: 'no-valid-host',
  });
});

it('counts a shared-host projection once per unit and ignores audio, subdivision and translation text', async () => {
  const f = fixture();
  const manuscript = await f.client.createTextManuscript(f.sessionId, { und: 'Projected' });
  const host = await f.client.createLayer(f.sessionId, {
    manuscriptId: manuscript.id,
    key: 'host',
    name: { und: 'Recording host' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  f.db.prepare("UPDATE layers SET modality='audio' WHERE id=?").run(host.id);
  const target = await f.client.createLayer(f.sessionId, {
    manuscriptId: manuscript.id,
    key: 'projection',
    name: { und: 'Text projection' },
    parentId: host.id,
    tierType: 'symbolic-association',
    contentType: 'transcription',
    hosts: [{ hostLayerId: host.id, preferred: true }],
  });
  const a = await f.client.createUnit(f.sessionId, {
    layerId: host.id,
    textLayerId: target.id,
    startMs: 0,
    endMs: 1000,
    text: 'saved',
  });
  const b = await f.client.createUnit(f.sessionId, {
    layerId: host.id,
    textLayerId: target.id,
    startMs: 1000,
    endMs: 2000,
    text: '',
  });
  const translation = await f.client.createLayer(f.sessionId, {
    manuscriptId: manuscript.id,
    key: 'translation',
    name: { und: 'Translation' },
    tierType: 'symbolic-association',
    contentType: 'translation',
    hosts: [{ hostLayerId: host.id }],
  });
  await f.client.updateUnitText(f.sessionId, {
    unitId: b.id,
    textLayerId: translation.id,
    text: 'does not fill transcription',
  });
  const words = await f.client.createLayer(f.sessionId, {
    manuscriptId: manuscript.id,
    key: 'words',
    name: { und: 'Words' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    parentId: host.id,
    hosts: [{ hostLayerId: host.id }],
  });
  await f.client.createUnit(f.sessionId, {
    layerId: words.id,
    parentUnitId: a.id,
    startMs: 0,
    endMs: 100,
    text: 'word',
  });
  expect(row(await f.read(), manuscript.id).progress).toEqual({
    state: 'known',
    layerId: target.id,
    filled: 1,
    total: 2,
    percent: 50,
  });
});

it('updates counts after text undo/redo, manuscript recycle/restore, and close/reopen readback', async () => {
  const f = fixture();
  const a = await text(f);
  const u = await unit(f, a.layer.id, 'one');
  await f.client.updateUnitText(f.sessionId, { unitId: u.id, text: '' });
  expect(row(await f.read(), a.manuscript.id).progress).toMatchObject({ filled: 0, total: 1 });
  await f.client.undoStep(f.sessionId, a.manuscript.id);
  expect(row(await f.read(), a.manuscript.id).progress).toMatchObject({ filled: 1, total: 1 });
  await f.client.redoStep(f.sessionId, a.manuscript.id);
  expect(row(await f.read(), a.manuscript.id).progress).toMatchObject({ filled: 0, total: 1 });
  await f.client.deleteManuscript(f.sessionId, a.manuscript.id);
  expect((await f.read()).manuscripts).toEqual([]);
  await f.client.restoreManuscript(f.sessionId, a.manuscript.id);
  const restored = await f.read();
  await f.client.reopen(f.sessionId);
  expect(await f.read()).toEqual(restored);
});

it('refreshes the same read model after split/merge and layer recycle/restore', async () => {
  const f = fixture();
  const a = await text(f);
  const u = await f.client.createUnit(f.sessionId, {
    layerId: a.layer.id,
    startMs: 0,
    endMs: 2000,
    text: 'ab',
  });
  const split = await f.client.splitUnit(f.sessionId, {
    unitId: u.id,
    time: 1000,
    cutIndex: 1,
    rawInput: 'ab',
  });
  expect(row(await f.read(), a.manuscript.id).progress).toMatchObject({
    filled: 2,
    total: 2,
    percent: 100,
  });
  await f.client.mergeUnits(f.sessionId, {
    keepId: split.left.id,
    removeId: split.right.id,
    separator: '',
  });
  expect(row(await f.read(), a.manuscript.id).progress).toMatchObject({ filled: 1, total: 1 });
  await f.client.deleteLayer(f.sessionId, { id: a.layer.id, mode: 'soft' });
  expect(row(await f.read(), a.manuscript.id).progress).toEqual({
    state: 'unknown',
    reason: 'no-transcription-layer',
  });
  await f.client.restoreLayer(f.sessionId, a.layer.id);
  expect(row(await f.read(), a.manuscript.id).progress).toMatchObject({ filled: 1, total: 1 });
});

it('deduplicates recording identities without merging equal hashes and preserves missing-file manuscript types', async () => {
  const f = fixture();
  writeFileSync(join(f.folder, 'a.wav'), '');
  writeFileSync(join(f.folder, 'b.wav'), '');
  const a = await f.client.createMedia(f.sessionId, {
    relpath: 'a.wav',
    sha256: 'same',
    duration: 5,
  });
  await f.client.createMedia(f.sessionId, { relpath: 'b.wav', sha256: 'same', duration: 0 });
  const first = await f.client.createManuscript(f.sessionId, {
    title: { und: 'Take 1' },
    mediaId: a.id,
  });
  await f.client.createManuscript(f.sessionId, { title: { und: 'Take 2' }, mediaId: a.id });
  expect((await f.read()).recordings).toMatchObject({ count: 2, durationSeconds: 5 });
  rmSync(join(f.folder, 'a.wav'));
  const missing = await f.read();
  expect(missing.recordings).toMatchObject({ count: 2, missing: 1, durationSeconds: 5 });
  expect(row(missing, first.id)).toMatchObject({
    kind: 'recording-transcription',
    recording: { availability: 'missing', durationSeconds: 5 },
  });
  const outside = mkdtempSync(join(tmpdir(), 'jieyu-outside-overview-'));
  roots.push(outside);
  writeFileSync(join(outside, 'secret.wav'), '');
  symlinkSync(join(outside, 'secret.wav'), join(f.folder, 'a.wav'));
  f.db.prepare('UPDATE media SET duration=-1 WHERE id=?').run(a.id);
  const unsafe = await f.read();
  expect(unsafe.recordings).toMatchObject({
    unavailable: 1,
    missing: 0,
    unknownDurations: 1,
    knownDurationSeconds: 0,
    durationSeconds: null,
  });
  expect(JSON.stringify(unsafe)).not.toContain(outside);
});

it('holds one SQLite snapshot across a real interleaved writer commit', async () => {
  const f = fixture();
  const a = await text(f);
  const u = await unit(f, a.layer.id, 'old text');
  f.db.exec('PRAGMA journal_mode=WAL');
  const before = await f.read();
  const writer = new Database(join(f.folder, 'project.sqlite'));
  let committed = false;
  const prepare = f.db.prepare.bind(f.db);
  vi.spyOn(f.db, 'prepare').mockImplementation((sql) => {
    if (!committed && sql.includes('WITH targets AS')) {
      writer.transaction(() => {
        writer.prepare('UPDATE project SET title_json=?').run(JSON.stringify({ und: 'New title' }));
        writer.prepare('UPDATE unit_texts SET body=? WHERE unit_id=?').run('', u.id);
      })();
      committed = true;
    }
    return prepare(sql);
  });
  try {
    expect(await f.read()).toEqual(before);
    expect(committed).toBe(true);
    const after = await f.read();
    expect(after.project.title).toEqual({ und: 'New title' });
    expect(row(after, a.manuscript.id).progress).toMatchObject({ filled: 0 });
  } finally {
    vi.restoreAllMocks();
    writer.close();
  }
});

it('rejects unknown payload fields and stale sessions through the registered boundary', () => {
  const f = fixture();
  expect(() =>
    callDesktopSession(f.sessionId, 'project.overview', { projectId: 'other' }),
  ).toThrow();
  resetDesktopSessions();
  expect(() => callDesktopSession(f.sessionId, 'project.overview', {})).toThrow();
});

it('persists content and destructive undo/redo activity without treating reads or failures as edits', async () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date('2026-12-04T10:00:00.000Z'));
    const f = fixture();
    const a = await text(f);
    const u = await unit(f, a.layer.id, 'before');
    const activity = async () => row(await f.read(), a.manuscript.id).lastActivityAt;
    vi.setSystemTime(new Date('2026-12-04T11:00:00.000Z'));
    await f.client.updateUnitText(f.sessionId, { unitId: u.id, text: 'after' });
    expect(await activity()).toBe('2026-12-04T11:00:00.000Z');
    vi.setSystemTime(new Date('2026-12-04T12:00:00.000Z'));
    await f.client.deleteUnit(f.sessionId, u.id);
    expect(await activity()).toBe('2026-12-04T12:00:00.000Z');
    vi.setSystemTime(new Date('2026-12-04T13:00:00.000Z'));
    await f.client.undoStep(f.sessionId, a.manuscript.id);
    expect(await activity()).toBe('2026-12-04T13:00:00.000Z');
    vi.setSystemTime(new Date('2026-12-04T14:00:00.000Z'));
    await f.client.redoStep(f.sessionId, a.manuscript.id);
    expect(await activity()).toBe('2026-12-04T14:00:00.000Z');
    vi.setSystemTime(new Date('2026-12-04T15:00:00.000Z'));
    await expect(
      f.client.updateUnitText(f.sessionId, { unitId: u.id, text: 'must fail' }),
    ).rejects.toThrow();
    expect(await activity()).toBe('2026-12-04T14:00:00.000Z');
    await f.client.reopen(f.sessionId);
    expect(await activity()).toBe('2026-12-04T14:00:00.000Z');
  } finally {
    vi.useRealTimers();
  }
});
