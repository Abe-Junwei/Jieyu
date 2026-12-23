import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, expect, it, vi } from 'vitest';
import { callDesktopFixture as call } from '../../test/desktopLayerFixture';
import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import { getManuscript, type Manuscript } from './manuscripts';
import { exportDesktopManuscriptJyt, importDesktopJyt } from './projectExchange';
import { openProject, readExistingProjectIdentity } from './openProject';
import { previewAssetDeletion } from './projectAssetLifecycle';
import { readAssetUses } from './projectAssetAssociations';
import { registerProjectAsset } from './projectAssets';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import { manuscriptScope, readHistory, rememberHistoryFrame } from './sessionHistory';
import { callDesktopSessionWithVerifiedFiles } from './desktopCall';
import { bindDesktopMediaSession } from '../../desktop/skeleton/desktopMediaGrant';
import { desktopMediaPlayUrl } from './mediaUrl';
import { createLayer } from './layers';
import { putUnitTimeDraft } from './unitTimeDrafts';
import type { Unit } from './units';
import { diagnoseAlignmentRow } from '../../pages/desktopSourceAlignment';
import { planSourceAlignment } from './sourceAlignmentPlan';

const FLAG = 'VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED';
const roots: string[] = [];
afterEach(() => {
  vi.unstubAllEnvs();
  resetDesktopSessions();
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});

interface Alignment {
  id: string;
  manuscriptId: string;
  originalAssetId: string | null;
  targetAssetId: string;
  offsetMs: number;
  revision: number;
}

function directory(): string {
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-align-'));
  roots.push(dir);
  return dir;
}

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
    const assetId = (
      db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(media.id) as { id: string }
    ).id;
    return { mediaId: media.id, assetId };
  };
  const a = source('first.wav', 'first');
  const same = registerProjectAsset(db, { kind: 'media', id: a.mediaId }, 'Same bytes');
  db.prepare("UPDATE project_assets SET media_qualification_status='ready' WHERE id=?").run(same);
  const b = source('different.wav', 'different');
  const manuscript = call(sessionId, 'manuscripts.create', {
    title: { und: 'Synthetic source' },
    assetId: a.assetId,
  }) as Manuscript;
  const layer = call(sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const unit = call(sessionId, 'units.create', {
    layerId: layer.id,
    startMs: 100,
    endMs: 200,
    text: 'before',
  }) as Unit;
  return { folder, db, sessionId, a, b, same, manuscript, layer, unit };
}

function unitOf(sessionId: string, id: string): Unit {
  return call(sessionId, 'units.get', { id }) as Unit;
}

function pendingCount(db: ReturnType<typeof fixture>['db']): number {
  return (
    db.prepare('SELECT count(*) AS n FROM manuscript_source_alignments').get() as { n: number }
  ).n;
}

function frames(sessionId: string) {
  return [...(readHistory().books.get(sessionId)?.values() ?? [])].flatMap((book) => [
    ...book.undo,
    ...book.redo,
  ]);
}

it('rejects a stale selection after another source association changes the manuscript lifecycle', () => {
  vi.stubEnv(FLAG, 'true');
  const f = fixture();
  const id = f.manuscript.id;
  const candidate = call(f.sessionId, 'manuscripts.attachMediaPreview', {
    id,
    assetId: f.b.assetId,
  }) as { lifecycleGeneration: number; requiresAlignment: boolean };
  expect(candidate.requiresAlignment).toBe(true);
  const sameBytes = call(f.sessionId, 'manuscripts.attachMediaPreview', {
    id,
    assetId: f.same,
  }) as { baseline: string; requiresAlignment?: boolean };
  expect(sameBytes.requiresAlignment).toBeUndefined();
  call(f.sessionId, 'manuscripts.attachMedia', {
    id,
    assetId: f.same,
    baseline: sameBytes.baseline,
    operationId: 'associate-same-bytes',
  });
  expect(() =>
    call(f.sessionId, 'manuscripts.beginSourceAlignment', {
      manuscriptId: id,
      assetId: f.b.assetId,
      expectedLifecycle: candidate.lifecycleGeneration,
      operationId: 'stale-choice',
    }),
  ).toThrow('manuscript lifecycle changed');
  expect(pendingCount(f.db)).toBe(0);
  expect(getManuscript(f.db, id)?.assetId).toBe(f.same);
});

it('associates, saves and cancels a pending alignment without dropping interleaved text', () => {
  const f = fixture();
  const bare = call(f.sessionId, 'manuscripts.create', {
    title: { und: 'Untimed' },
    assetId: f.a.assetId,
  }) as Manuscript;
  const begin = (manuscriptId: string, assetId: string, operationId: string) => {
    const current = getManuscript(f.db, manuscriptId);
    return call(f.sessionId, 'manuscripts.beginSourceAlignment', {
      manuscriptId,
      assetId,
      expectedLifecycle: current?.lifecycleGeneration,
      operationId,
    }) as Alignment;
  };
  vi.stubEnv(FLAG, 'false');
  expect(() => begin(f.manuscript.id, f.b.assetId, 'off')).toThrow('source alignment is disabled');
  vi.stubEnv(FLAG, '1');
  putUnitTimeDraft(f.db, {
    unitId: f.unit.id,
    edge: 'start',
    rawInput: '0.1',
    baseMs: 100,
    issue: null,
  });
  expect(() => begin(f.manuscript.id, f.b.assetId, 'draft')).toThrow('manuscript has a time draft');
  f.db.prepare('DELETE FROM unit_time_drafts').run();
  expect(() => begin(f.manuscript.id, f.same, 'same')).toThrow(
    'same recording uses ordinary attach',
  );
  expect(() => begin(bare.id, f.b.assetId, 'bare')).toThrow(
    'untimed manuscript uses ordinary attach',
  );
  f.db.prepare('UPDATE media SET duration=? WHERE id=?').run(0.05, f.b.mediaId);
  const request = {
    manuscriptId: f.manuscript.id,
    assetId: f.b.assetId,
    expectedLifecycle: getManuscript(f.db, f.manuscript.id)?.lifecycleGeneration,
    operationId: 'align-begin',
  };
  const started = call(f.sessionId, 'manuscripts.beginSourceAlignment', request) as Alignment;
  expect(call(f.sessionId, 'manuscripts.beginSourceAlignment', request)).toEqual(started);
  expect(started).toMatchObject({
    originalAssetId: f.a.assetId,
    targetAssetId: f.b.assetId,
    offsetMs: 0,
    revision: 0,
  });
  expect(pendingCount(f.db)).toBe(1);
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.b.assetId);
  expect(getManuscript(f.db, f.manuscript.id)?.lifecycleGeneration).toBe(
    (request.expectedLifecycle ?? 0) + 1,
  );
  expect(unitOf(f.sessionId, f.unit.id)).toMatchObject({
    startMs: 100,
    endMs: 200,
    text: 'before',
  });
  expect(() => call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id })).toThrow(
    'source alignment is cancelled, not undone',
  );
  expect(pendingCount(f.db)).toBe(1);
  const projectId = (f.db.prepare('SELECT id FROM project').get() as { id: string }).id;
  const scopes = [`project/${projectId}` as const, manuscriptScope(f.manuscript.id)];
  rememberHistoryFrame(
    f.sessionId,
    {
      kind: 'detachMedia',
      undo: { manuscriptId: f.manuscript.id, mediaId: f.a.mediaId, assetId: f.a.assetId },
    },
    scopes,
  );
  rememberHistoryFrame(
    f.sessionId,
    {
      kind: 'sourceAlignment',
      undo: {
        ...started,
        lifecycleGeneration: getManuscript(f.db, f.manuscript.id)!.lifecycleGeneration,
      },
    },
    scopes,
  );
  call(f.sessionId, 'units.updateText', { unitId: f.unit.id, text: 'during' });
  const added = call(f.sessionId, 'units.create', {
    layerId: f.layer.id,
    startMs: null,
    endMs: null,
    text: 'added',
  }) as Unit;
  expect(() =>
    call(f.sessionId, 'units.create', {
      layerId: f.layer.id,
      startMs: 300,
      endMs: 400,
      text: 'timed',
    }),
  ).toThrow('manuscript source alignment is pending');
  expect(() =>
    call(f.sessionId, 'units.moveEdge', { unitId: f.unit.id, edge: 'end', time: 250 }),
  ).toThrow('manuscript source alignment is pending');
  expect(() =>
    call(f.sessionId, 'manuscripts.retime', {
      manuscriptId: f.manuscript.id,
      offsetMs: 10,
      scale: 1,
    }),
  ).toThrow('manuscript source alignment is pending');
  expect(() =>
    call(f.sessionId, 'manuscripts.attachMediaPreview', {
      id: f.manuscript.id,
      assetId: f.a.assetId,
    }),
  ).toThrow('manuscript source alignment is pending');
  expect(
    readAssetUses(f.db, f.a.assetId).entries.find((entry) => entry.id === f.manuscript.id)
      ?.sourceLabel,
  ).toBe('pending-original');
  expect(
    readAssetUses(f.db, f.b.assetId).entries.find((entry) => entry.id === f.manuscript.id)
      ?.sourceLabel,
  ).toBe('pending-target');
  expect(previewAssetDeletion(f.db, f.a.assetId).canDelete).toBe(false);
  expect(previewAssetDeletion(f.db, f.b.assetId).canDelete).toBe(false);
  const save = (offsetMs: number, expectedRevision: number, operationId: string) =>
    call(f.sessionId, 'manuscripts.saveSourceAlignment', {
      manuscriptId: f.manuscript.id,
      alignmentId: started.id,
      offsetMs,
      expectedRevision,
      operationId,
    }) as Alignment;
  expect(() => save(1000, 0, 'align-begin')).toThrow('operation id conflict');
  expect(save(1000, 0, 'align-save')).toMatchObject({ offsetMs: 1000, revision: 1 });
  expect(save(1000, 1, 'align-save-same')).toMatchObject({ offsetMs: 1000, revision: 1 });
  expect(() => save(1000, 0, 'align-stale')).toThrow('source alignment revision is stale');
  expect(unitOf(f.sessionId, f.unit.id)).toMatchObject({ startMs: 100, endMs: 200 });
  vi.stubEnv(FLAG, 'false');
  expect(() => save(1200, 1, 'align-disabled')).toThrow('source alignment is disabled');
  expect(() =>
    call(f.sessionId, 'units.moveEdge', { unitId: f.unit.id, edge: 'end', time: 250 }),
  ).toThrow('source alignment is disabled');
  const cancelled = call(f.sessionId, 'manuscripts.cancelSourceAlignment', {
    manuscriptId: f.manuscript.id,
    alignmentId: started.id,
    expectedRevision: 1,
    operationId: 'align-cancel',
  }) as Manuscript;
  expect(cancelled.assetId).toBe(f.a.assetId);
  expect(pendingCount(f.db)).toBe(0);
  expect(unitOf(f.sessionId, f.unit.id)).toMatchObject({
    startMs: 100,
    endMs: 200,
    text: 'during',
  });
  expect(unitOf(f.sessionId, added.id).text).toBe('added');
  expect(frames(f.sessionId).some((frame) => frame.edit.kind === 'sourceAlignment')).toBe(false);
  expect(frames(f.sessionId).some((frame) => frame.edit.kind === 'detachMedia')).toBe(true);
  call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
  expect(f.db.prepare('SELECT id FROM units WHERE id=?').get(added.id)).toBeUndefined();
  expect(unitOf(f.sessionId, f.unit.id).text).toBe('during');
  call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
  expect(unitOf(f.sessionId, f.unit.id)).toMatchObject({
    text: 'before',
    startMs: 100,
    endMs: 200,
  });
  expect(
    readHistory().books.get(f.sessionId)?.get(manuscriptScope(f.manuscript.id))?.undo.at(-1)?.edit
      .kind,
  ).toBe('detachMedia');
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.a.assetId);
});

it('reopens, exchanges and rejects an unresolved pending target, then cancels with the flag off', () => {
  const f = fixture();
  vi.stubEnv(FLAG, '1');
  call(f.sessionId, 'units.updateText', { unitId: f.unit.id, text: 'during' });
  const current = getManuscript(f.db, f.manuscript.id);
  const started = call(f.sessionId, 'manuscripts.beginSourceAlignment', {
    manuscriptId: f.manuscript.id,
    assetId: f.b.assetId,
    expectedLifecycle: current?.lifecycleGeneration,
    operationId: 'reopen-begin',
  }) as Alignment;
  call(f.sessionId, 'manuscripts.saveSourceAlignment', {
    manuscriptId: f.manuscript.id,
    alignmentId: started.id,
    offsetMs: 1000,
    expectedRevision: 0,
    operationId: 'reopen-save',
  });
  declareFixtureRoles(f.db);
  const packed = exportDesktopManuscriptJyt(f.db, [f.manuscript.id]);
  const imported = directory();
  importDesktopJyt(imported, packed);
  const opened = openProject(imported);
  expect(
    opened.db
      .prepare('SELECT original_asset_id, offset_ms FROM manuscript_source_alignments')
      .get(),
  ).toEqual({
    original_asset_id: f.a.assetId,
    offset_ms: 1000,
  });
  expect(getManuscript(opened.db, f.manuscript.id)?.assetId).toBe(f.b.assetId);
  expect(
    (
      opened.db.prepare('SELECT body FROM unit_texts WHERE unit_id=?').get(f.unit.id) as {
        body: string;
      }
    ).body,
  ).toBe('during');
  const assetIds = (
    opened.db.prepare('SELECT id FROM project_assets').all() as { id: string }[]
  ).map((row) => row.id);
  expect(assetIds).toEqual(expect.arrayContaining([f.a.assetId, f.b.assetId]));
  opened.close();
  resetDesktopSessions();
  const file = join(f.folder, 'project.sqlite');
  const broken = new Database(file);
  broken.prepare('UPDATE manuscripts SET asset_id=NULL WHERE id=?').run(f.manuscript.id);
  broken.close();
  expect(() => readExistingProjectIdentity(f.folder)).toThrow(
    'pending source alignment target is unresolved',
  );
  const restored = new Database(file);
  restored
    .prepare('UPDATE manuscripts SET asset_id=? WHERE id=?')
    .run(f.b.assetId, f.manuscript.id);
  restored.close();
  vi.stubEnv(FLAG, 'false');
  const again = openDesktopSession(f.folder, [f.folder]);
  const db = requireDesktopSession(again.sessionId).db;
  expect(db.prepare('SELECT offset_ms FROM manuscript_source_alignments').get()).toEqual({
    offset_ms: 1000,
  });
  const cancelled = call(again.sessionId, 'manuscripts.cancelSourceAlignment', {
    manuscriptId: f.manuscript.id,
    alignmentId: started.id,
    expectedRevision: 1,
    operationId: 'reopen-cancel',
  }) as Manuscript;
  expect(cancelled.assetId).toBe(f.a.assetId);
  expect(db.prepare('SELECT id FROM manuscript_source_alignments').get()).toBeUndefined();
  expect(unitOf(again.sessionId, f.unit.id)).toMatchObject({
    startMs: 100,
    endMs: 200,
    text: 'during',
  });
});

it('completes an in-range shift and undoes it without dropping text written while pending', () => {
  const f = fixture();
  vi.stubEnv(FLAG, '1');
  const current = getManuscript(f.db, f.manuscript.id);
  const started = call(f.sessionId, 'manuscripts.beginSourceAlignment', {
    manuscriptId: f.manuscript.id,
    assetId: f.b.assetId,
    expectedLifecycle: current?.lifecycleGeneration,
    operationId: 'done-begin',
  }) as Alignment;
  call(f.sessionId, 'units.updateText', { unitId: f.unit.id, text: 'during' });
  const added = call(f.sessionId, 'units.create', {
    layerId: f.layer.id,
    startMs: null,
    endMs: null,
    text: 'added',
  }) as Unit;
  const save = (offsetMs: number, expectedRevision: number, operationId: string) =>
    call(f.sessionId, 'manuscripts.saveSourceAlignment', {
      manuscriptId: f.manuscript.id,
      alignmentId: started.id,
      offsetMs,
      expectedRevision,
      operationId,
    }) as Alignment;
  save(-150, 0, 'done-outside');
  expect(() =>
    call(f.sessionId, 'manuscripts.completeSourceAlignment', {
      manuscriptId: f.manuscript.id,
      alignmentId: started.id,
      expectedRevision: 1,
      operationId: 'done-refused',
    }),
  ).toThrow('source alignment completion needs a range decision');
  expect(pendingCount(f.db)).toBe(1);
  expect(unitOf(f.sessionId, f.unit.id)).toMatchObject({
    startMs: 100,
    endMs: 200,
    text: 'during',
  });
  save(1000, 1, 'done-inside');
  const completed = call(f.sessionId, 'manuscripts.completeSourceAlignment', {
    manuscriptId: f.manuscript.id,
    alignmentId: started.id,
    expectedRevision: 2,
    operationId: 'done-complete',
  }) as Manuscript;
  expect(completed.assetId).toBe(f.b.assetId);
  expect(pendingCount(f.db)).toBe(0);
  expect(unitOf(f.sessionId, f.unit.id)).toMatchObject({
    startMs: 1100,
    endMs: 1200,
    text: 'during',
  });
  expect(unitOf(f.sessionId, added.id).text).toBe('added');
  expect(
    f.db.prepare('SELECT source_range_review_required FROM units WHERE id=?').get(f.unit.id),
  ).toEqual({
    source_range_review_required: 0,
  });
  call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.a.assetId);
  expect(pendingCount(f.db)).toBe(0);
  expect(unitOf(f.sessionId, f.unit.id)).toMatchObject({
    startMs: 100,
    endMs: 200,
    text: 'during',
  });
  expect(unitOf(f.sessionId, added.id).text).toBe('added');
  call(f.sessionId, 'units.redo', { manuscriptId: f.manuscript.id });
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.b.assetId);
  expect(unitOf(f.sessionId, f.unit.id)).toMatchObject({
    startMs: 1100,
    endMs: 1200,
    text: 'during',
  });
  expect(unitOf(f.sessionId, added.id).text).toBe('added');
});

function start(f: ReturnType<typeof fixture>): Alignment {
  vi.stubEnv(FLAG, '1');
  return call(f.sessionId, 'manuscripts.beginSourceAlignment', {
    manuscriptId: f.manuscript.id,
    assetId: f.b.assetId,
    expectedLifecycle: getManuscript(f.db, f.manuscript.id)!.lifecycleGeneration,
    operationId: 'begin',
  }) as Alignment;
}
function complete(f: ReturnType<typeof fixture>, a: Alignment) {
  return call(f.sessionId, 'manuscripts.completeSourceAlignment', {
    manuscriptId: f.manuscript.id,
    alignmentId: a.id,
    expectedRevision: 0,
    operationId: 'done',
  });
}
it('repeated undo redo remains usable', () => {
  const f = fixture(),
    a = start(f);
  complete(f, a);
  call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
  call(f.sessionId, 'units.redo', { manuscriptId: f.manuscript.id });
  expect(() => call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id })).not.toThrow();
});
it('production wrapper rejects beyond probed audio endpoint', async () => {
  const f = fixture(),
    a = start(f);
  const out = await callDesktopSessionWithVerifiedFiles(
    f.sessionId,
    'manuscripts.completeSourceAlignment',
    { manuscriptId: f.manuscript.id, alignmentId: a.id, expectedRevision: 0, operationId: 'done' },
    undefined,
    undefined,
    () => true,
    async () => 0.15,
  ).then(
    () => 'accepted',
    (e) => 'rejected: ' + e.message,
  );
  expect({ out, pending: pendingCount(f.db), end: unitOf(f.sessionId, f.unit.id).endMs }).toEqual({
    out: expect.stringMatching(/^rejected:/),
    pending: 1,
    end: 200,
  });
});
it('structures stay frozen while pending', () => {
  const f = fixture();
  start(f);
  expect(() =>
    call(f.sessionId, 'layers.create', {
      manuscriptId: f.manuscript.id,
      key: 'extra',
      name: { und: 'Extra' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    }),
  ).toThrow('manuscript source alignment is pending');
});
it('old coordinate history does not bound new source segment', () => {
  const f = fixture();
  f.db.prepare('UPDATE units SET start_ms=4000,end_ms=4800 WHERE id=?').run(f.unit.id);
  call(f.sessionId, 'units.moveEdge', { unitId: f.unit.id, edge: 'end', time: 5000 });
  const a = start(f);
  call(f.sessionId, 'manuscripts.saveSourceAlignment', {
    manuscriptId: f.manuscript.id,
    alignmentId: a.id,
    offsetMs: -4000,
    expectedRevision: 0,
    operationId: 'save',
  });
  call(f.sessionId, 'manuscripts.completeSourceAlignment', {
    manuscriptId: f.manuscript.id,
    alignmentId: a.id,
    expectedRevision: 1,
    operationId: 'done',
  });
  expect(unitOf(f.sessionId, f.unit.id)).toMatchObject({ startMs: 0, endMs: 1000 });
  writeFileSync(join(f.folder, 'third.wav'), 'third');
  const media = call(f.sessionId, 'media.create', {
    relpath: 'third.wav',
    filename: 'third.wav',
    sha256: createHash('sha256').update('third').digest('hex'),
    duration: 2,
  }) as { id: string };
  const asset = f.db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(media.id) as {
    id: string;
  };
  const preview = call(f.sessionId, 'manuscripts.attachMediaPreview', {
    id: f.manuscript.id,
    assetId: asset.id,
    intent: 'sameRecordingVersion',
  }) as { baseline: string };
  expect(() =>
    call(f.sessionId, 'manuscripts.attachMedia', {
      id: f.manuscript.id,
      assetId: asset.id,
      intent: 'sameRecordingVersion',
      confirmed: true,
      baseline: preview.baseline,
      operationId: 'replace-after-complete',
    }),
  ).not.toThrow();
});
it('cancel can restore original unavailable qualification', () => {
  const f = fixture();
  f.db
    .prepare("UPDATE project_assets SET media_qualification_status='unavailable' WHERE id=?")
    .run(f.a.assetId);
  expect(() =>
    f.db.prepare('UPDATE manuscripts SET asset_id=? WHERE id=?').run(f.a.assetId, f.manuscript.id),
  ).toThrow('transcription asset is unavailable');
  const a = start(f);
  f.db
    .prepare("UPDATE project_assets SET media_qualification_status='unavailable' WHERE id=?")
    .run(f.same);
  expect(() =>
    f.db.prepare('UPDATE manuscripts SET asset_id=? WHERE id=?').run(f.same, f.manuscript.id),
  ).toThrow('transcription asset is unavailable');
  expect(() =>
    call(f.sessionId, 'manuscripts.cancelSourceAlignment', {
      manuscriptId: f.manuscript.id,
      alignmentId: a.id,
      expectedRevision: 0,
      operationId: 'cancel',
    }),
  ).not.toThrow();
});

it('rejects direct structural writes and flag-off body or playback without changing history', () => {
  const f = fixture();
  start(f);
  call(f.sessionId, 'units.updateText', { unitId: f.unit.id, text: 'pending work' });
  const before = frames(f.sessionId).map((frame) => frame.frameId);
  expect(() =>
    createLayer(f.db, {
      manuscriptId: f.manuscript.id,
      key: 'extra',
      name: { und: 'Extra' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    }),
  ).toThrow('manuscript source alignment is pending');
  expect(frames(f.sessionId).map((frame) => frame.frameId)).toEqual(before);
  vi.stubEnv(FLAG, 'false');
  expect(() => call(f.sessionId, 'units.updateText', { unitId: f.unit.id, text: 'wrong' })).toThrow(
    'source alignment is disabled',
  );
  expect(unitOf(f.sessionId, f.unit.id).text).toBe('pending work');
  bindDesktopMediaSession(f.sessionId);
  expect(() => desktopMediaPlayUrl(f.sessionId, f.b.mediaId)).toThrow(
    'source alignment is disabled',
  );
  expect(frames(f.sessionId).map((frame) => frame.frameId)).toEqual(before);
});

it('accepts the exact probed audio endpoint but rejects shorter endpoints on undo and redo', async () => {
  const f = fixture();
  const a = start(f);
  await callDesktopSessionWithVerifiedFiles(
    f.sessionId,
    'manuscripts.completeSourceAlignment',
    {
      manuscriptId: f.manuscript.id,
      alignmentId: a.id,
      expectedRevision: 0,
      operationId: 'audio-done',
    },
    undefined,
    undefined,
    () => true,
    async () => 0.2,
  );
  await expect(
    callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      'units.undo',
      {
        manuscriptId: f.manuscript.id,
      },
      undefined,
      undefined,
      () => true,
      async () => 0.19997,
    ),
  ).rejects.toThrow('source alignment completion needs a range decision');
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.b.assetId);
  call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
  await expect(
    callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      'units.redo',
      {
        manuscriptId: f.manuscript.id,
      },
      undefined,
      undefined,
      () => true,
      async () => 0.19997,
    ),
  ).rejects.toThrow('source alignment completion needs a range decision');
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.a.assetId);
  expect(unitOf(f.sessionId, f.unit.id)).toMatchObject({ startMs: 100, endMs: 200 });
  expect(pendingCount(f.db)).toBe(0);
});

it('keeps body history through refused structural operations', () => {
  const f = fixture();
  start(f);
  call(f.sessionId, 'units.updateText', { unitId: f.unit.id, text: 'pending work' });
  const before = frames(f.sessionId).map((frame) => frame.frameId);
  for (const method of [
    'layers.create',
    'layers.restore',
    'layers.setHosts',
    'layers.place',
  ] as const) {
    const args =
      method === 'layers.create'
        ? {
            manuscriptId: f.manuscript.id,
            key: 'extra',
            name: { und: 'Extra' },
            tierType: 'time-aligned',
            contentType: 'transcription',
          }
        : method === 'layers.restore'
          ? { id: f.layer.id }
          : method === 'layers.setHosts'
            ? {
                layerId: f.layer.id,
                hostLayerIds: [f.layer.id],
                preferredHostLayerId: f.layer.id,
                linkType: 'direct',
              }
            : { layerId: f.layer.id };
    expect(() => call(f.sessionId, method, args)).toThrow('manuscript source alignment is pending');
    expect(frames(f.sessionId).map((frame) => frame.frameId)).toEqual(before);
  }
  call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
  expect(unitOf(f.sessionId, f.unit.id).text).toBe('before');
});

it('completes and replays more timed units than the SQLite variable limit', () => {
  const f = fixture();
  const insert = f.db.prepare(
    `INSERT INTO units(id,layer_id,start_ms,end_ms,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?)`,
  );
  for (let lane = 0; lane < 64; lane += 1) {
    const layer = call(f.sessionId, 'layers.create', {
      manuscriptId: f.manuscript.id,
      key: `capacity-${lane}`,
      name: { und: 'Capacity fixture' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    }) as { id: string };
    f.db.transaction(() => {
      for (let index = 0; index < 512; index += 1)
        insert.run(
          `capacity-${lane}-${index}`,
          layer.id,
          index * 2,
          index * 2 + 1,
          index,
          '2026-12-07T00:00:00.000Z',
          '2026-12-07T00:00:00.000Z',
        );
    })();
  }
  const a = start(f);
  complete(f, a);
  const count = () =>
    f.db.prepare('SELECT count(*) AS n FROM units WHERE start_ms IS NOT NULL').get();
  expect(count()).toEqual({ n: 32769 });
  for (let cycle = 0; cycle < 2; cycle += 1) {
    call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
    expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.a.assetId);
    call(f.sessionId, 'units.redo', { manuscriptId: f.manuscript.id });
    expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.b.assetId);
    expect(count()).toEqual({ n: 32769 });
  }
}, 60_000);

it('retargets a completed frame after another alignment is cancelled', () => {
  const f = fixture();
  const a = start(f);
  complete(f, a);
  const next = call(f.sessionId, 'manuscripts.beginSourceAlignment', {
    manuscriptId: f.manuscript.id,
    assetId: f.a.assetId,
    expectedLifecycle: getManuscript(f.db, f.manuscript.id)!.lifecycleGeneration,
    operationId: 'reverse-begin',
  }) as Alignment;
  call(f.sessionId, 'manuscripts.cancelSourceAlignment', {
    manuscriptId: f.manuscript.id,
    alignmentId: next.id,
    expectedRevision: 0,
    operationId: 'reverse-cancel',
  });
  call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
  expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.a.assetId);
  expect(pendingCount(f.db)).toBe(0);
});

it('allows a normal manuscript sharing the pending target to play with its own source context', () => {
  const f = fixture();
  const normal = call(f.sessionId, 'manuscripts.create', {
    title: { und: 'Independent manuscript' },
    assetId: f.b.assetId,
  }) as Manuscript;
  start(f);
  vi.stubEnv(FLAG, 'false');
  bindDesktopMediaSession(f.sessionId);
  expect(() => desktopMediaPlayUrl(f.sessionId, f.b.mediaId, false, f.manuscript.id)).toThrow(
    'source alignment is disabled',
  );
  expect(desktopMediaPlayUrl(f.sessionId, f.b.mediaId, false, normal.id).url).toMatch(
    /^jieyu-media:/,
  );
  expect(() => desktopMediaPlayUrl(f.sessionId, f.a.mediaId, false, normal.id)).toThrow(
    'media manuscript does not match',
  );
});

it('restores an unbound original clock without probing a nonexistent source', async () => {
  const base = fixture();
  const manuscript = call(base.sessionId, 'manuscripts.create', {
    title: { und: 'Originally unbound' },
    assetId: null,
  }) as Manuscript;
  const layer = call(base.sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'unbound',
    name: { und: 'Unbound text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const unit = call(base.sessionId, 'units.create', {
    layerId: layer.id,
    startMs: 4000,
    endMs: 5000,
    text: 'before',
  }) as Unit;
  const f = { ...base, manuscript, layer, unit };
  const a = start(f);
  expect(a.originalAssetId).toBeNull();
  call(f.sessionId, 'units.updateText', { unitId: unit.id, text: 'during' });
  call(f.sessionId, 'manuscripts.saveSourceAlignment', {
    manuscriptId: manuscript.id,
    alignmentId: a.id,
    expectedRevision: 0,
    offsetMs: -4000,
    operationId: 'unbound-save',
  });
  await callDesktopSessionWithVerifiedFiles(
    f.sessionId,
    'manuscripts.completeSourceAlignment',
    {
      manuscriptId: manuscript.id,
      alignmentId: a.id,
      expectedRevision: 1,
      operationId: 'unbound-complete',
    },
    undefined,
    undefined,
    () => true,
    async () => 1,
  );
  for (let cycle = 0; cycle < 2; cycle += 1) {
    await callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      'units.undo',
      { manuscriptId: manuscript.id },
      undefined,
      undefined,
      () => true,
      async () => {
        throw new Error('an unbound original must not be probed');
      },
    );
    expect(getManuscript(f.db, manuscript.id)?.assetId).toBeNull();
    expect(unitOf(f.sessionId, unit.id)).toMatchObject({
      startMs: 4000,
      endMs: 5000,
      text: 'during',
    });
    expect(pendingCount(f.db)).toBe(0);
    await callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      'units.redo',
      { manuscriptId: manuscript.id },
      undefined,
      undefined,
      () => true,
      async () => 1,
    );
    expect(unitOf(f.sessionId, unit.id)).toMatchObject({ startMs: 0, endMs: 1000, text: 'during' });
  }
});

it('retains multiple point identities and labels through complete, undo and redo', async () => {
  const f = fixture();
  call(f.sessionId, 'units.moveUnit', { unitId: f.unit.id, delta: 3900 });
  call(f.sessionId, 'units.moveEdge', { unitId: f.unit.id, edge: 'end', time: 5000 });
  const pointLayer = call(f.sessionId, 'layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'events',
    name: { und: 'Events' },
    tierType: 'time-aligned',
    contentType: 'point',
  }) as { id: string };
  for (let index = 0; index <= 25; index += 1)
    call(f.sessionId, 'points.create', {
      layerId: pointLayer.id,
      timeMs: 4000 + index * 40,
      label: `event-${index}`,
    });
  const points = () =>
    f.db
      .prepare('SELECT id,time_ms,label,created_at FROM points WHERE layer_id=? ORDER BY id')
      .all(pointLayer.id);
  const before = points();
  const after = before.map((row) => {
    const point = row as { id: string; time_ms: number; label: string; created_at: string };
    return { ...point, time_ms: point.time_ms - 4000 };
  });
  const a = start(f);
  call(f.sessionId, 'manuscripts.saveSourceAlignment', {
    manuscriptId: f.manuscript.id,
    alignmentId: a.id,
    offsetMs: -4000,
    expectedRevision: 0,
    operationId: 'points-save',
  });
  await callDesktopSessionWithVerifiedFiles(
    f.sessionId,
    'manuscripts.completeSourceAlignment',
    {
      manuscriptId: f.manuscript.id,
      alignmentId: a.id,
      expectedRevision: 1,
      operationId: 'points-complete',
    },
    undefined,
    undefined,
    () => true,
    async () => 1,
  );
  expect(points()).toEqual(after);
  for (let cycle = 0; cycle < 2; cycle += 1) {
    call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
    expect(points()).toEqual(before);
    await callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      'units.redo',
      { manuscriptId: f.manuscript.id },
      undefined,
      undefined,
      () => true,
      async () => 1,
    );
    expect(points()).toEqual(after);
  }
});

it('reads the pending alignment back after it is stored', () => {
  const f = fixture();
  vi.stubEnv(FLAG, '1');
  const current = getManuscript(f.db, f.manuscript.id);
  const begun = call(f.sessionId, 'manuscripts.beginSourceAlignment', {
    manuscriptId: f.manuscript.id,
    assetId: f.b.assetId,
    expectedLifecycle: current?.lifecycleGeneration,
    operationId: 'read-begin',
  }) as Alignment;
  expect(
    call(f.sessionId, 'manuscripts.readSourceAlignment', { manuscriptId: f.manuscript.id }),
  ).toEqual({
    ...begun,
    units: [{ id: f.unit.id, parentId: null, startMs: 100, endMs: 200 }],
    points: [],
    durationMs: 5000,
  });
  expect(
    call(f.sessionId, 'manuscripts.readSourceAlignment', { manuscriptId: 'missing' }),
  ).toBeNull();
});

it('feeds parent-child and untimed units from readSourceAlignment into diagnoseAlignmentRow', () => {
  const f = fixture();
  const childLayer = call(f.sessionId, 'layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'sub',
    name: { und: 'Sub' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    parentId: f.layer.id,
    hosts: [{ hostLayerId: f.layer.id, linkType: 'direct', preferred: true }],
  }) as { id: string };
  const noteLayer = call(f.sessionId, 'layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'note',
    name: { und: 'Note' },
    tierType: 'symbolic-association',
    contentType: 'note',
    parentId: f.layer.id,
  }) as { id: string };
  call(f.sessionId, 'units.create', {
    layerId: childLayer.id,
    parentUnitId: f.unit.id,
    startMs: 150,
    endMs: 200,
    text: 'child-timed',
  });
  call(f.sessionId, 'units.create', {
    layerId: noteLayer.id,
    parentUnitId: f.unit.id,
    startMs: null,
    endMs: null,
    text: 'child-untimed',
  });
  call(f.sessionId, 'units.create', {
    layerId: f.layer.id,
    startMs: null,
    endMs: null,
    text: 'root-untimed',
  });
  start(f);
  const row = call(f.sessionId, 'manuscripts.readSourceAlignment', {
    manuscriptId: f.manuscript.id,
  }) as {
    units: Array<{
      id: string;
      parentId: string | null;
      startMs: number | null;
      endMs: number | null;
    }>;
    points: Array<{ id: string; timeMs: number }>;
    durationMs: number | null;
  };
  const offsetMs = -1000;
  const bar = diagnoseAlignmentRow(row, offsetMs, 5);
  const plan = planSourceAlignment({
    units: row.units,
    points: row.points,
    offsetMs,
    durationMs: row.durationMs!,
  });
  expect(bar).toEqual({
    timed: plan.timed,
    untimed: plan.untimed,
    contained: plan.contained,
    crossing: plan.crossing,
    outside: plan.outside,
    fits: plan.fits,
    confirmable: plan.confirmable,
  });
  expect(bar).toMatchObject({ outside: 2, contained: 0, untimed: 1, confirmable: false });
});

it('rejects completion when only points exist with no timed units', () => {
  const f = fixture();
  const pointLayer = call(f.sessionId, 'layers.create', {
    manuscriptId: f.manuscript.id,
    key: 'pt',
    name: { und: 'Points' },
    tierType: 'time-aligned',
    contentType: 'point',
  }) as { id: string };
  const now = new Date().toISOString();
  f.db
    .prepare(
      'INSERT INTO points (id, layer_id, time_ms, label, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .run('pt-1', pointLayer.id, 100, 'mark', now, now);
  call(f.sessionId, 'units.delete', { unitId: f.unit.id });
  const a = start(f);
  expect(() => complete(f, a)).toThrow('source alignment has no timed text to confirm');
  expect(pendingCount(f.db)).toBe(1);
});

it('recovers the silent original and timed text when undoing a completed alignment', async () => {
  const f = fixture();
  f.db
    .prepare("UPDATE project_assets SET media_qualification_status='ready-video-only' WHERE id=?")
    .run(f.a.assetId);
  complete(f, start(f));
  const manuscriptId = f.manuscript.id;
  const replay = (method: 'units.undo' | 'units.redo') =>
    callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      method,
      { manuscriptId },
      undefined,
      undefined,
      () => true,
      async (file) => {
        if (file.endsWith('first.wav')) throw Error('silent original has no audio');
        return 5;
      },
    );
  await replay('units.undo');
  expect(getManuscript(f.db, manuscriptId)).toMatchObject({
    assetId: f.a.assetId,
    videoOnly: true,
  });
  await replay('units.redo');
  expect(getManuscript(f.db, manuscriptId)?.assetId).toBe(f.b.assetId);
  await replay('units.undo');
  call(f.sessionId, 'reopen', {});
  expect(getManuscript(requireDesktopSession(f.sessionId).db, manuscriptId)).toMatchObject({
    assetId: f.a.assetId,
    videoOnly: true,
  });
  expect(unitOf(f.sessionId, f.unit.id)).toMatchObject({
    startMs: 100,
    endMs: 200,
    text: 'before',
  });
});
