import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import { getManuscript, type Manuscript } from './manuscripts';
import type { SourceAlignment, SourceAlignmentPreview } from './manuscriptSourceAlignment';
import type { Unit } from './units';

const FLAG = 'VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED';
const dirs: string[] = [];

afterEach(() => {
  vi.unstubAllEnvs();
  resetDesktopSessions();
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

function call<T = unknown>(sessionId: string, method: string, input: Record<string, unknown>): T {
  return callDesktopFixture(sessionId, method, input) as T;
}

function addAudio(
  sessionId: string,
  db: ReturnType<typeof requireDesktopSession>['db'],
  folder: string,
  name: string,
  duration: number,
) {
  const bytes = `${name}-${duration}`;
  writeFileSync(join(folder, name), bytes);
  const media = call<{ id: string }>(sessionId, 'media.create', {
    relpath: name,
    filename: name,
    sha256: createHash('sha256').update(bytes).digest('hex'),
    duration,
  });
  const asset = db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(media.id) as {
    id: string;
  };
  return { mediaId: media.id, assetId: asset.id };
}

function setupFixture(origDuration = 620, targetDuration = 10) {
  vi.stubEnv(FLAG, '1');
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-source-align-p3-'));
  dirs.push(folder);
  const sessionId = openDesktopSession(folder, [folder]).sessionId;
  const { db } = requireDesktopSession(sessionId);
  const orig = addAudio(sessionId, db, folder, 'orig.wav', origDuration);
  const target = addAudio(sessionId, db, folder, 'target.wav', targetDuration);
  const manuscript = call<Manuscript>(sessionId, 'manuscripts.create', {
    title: { und: 'Field Recording' },
    assetId: orig.assetId,
  });
  const parentLayer = call<{ id: string }>(sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Transcription' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  const childLayer = call<{ id: string }>(sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'child',
    name: { und: 'Child' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    parentId: parentLayer.id,
    hosts: [{ hostLayerId: parentLayer.id, linkType: 'direct', preferred: true }],
  });
  const childLayer2 = call<{ id: string }>(sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'child2',
    name: { und: 'Child 2' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    parentId: parentLayer.id,
    hosts: [{ hostLayerId: parentLayer.id, linkType: 'direct', preferred: true }],
  });
  const grandLayer = call<{ id: string }>(sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'grand',
    name: { und: 'Grandchild' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  const pointLayer = call<{ id: string }>(sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'pts',
    name: { und: 'Points' },
    tierType: 'time-aligned',
    contentType: 'point',
  });
  return {
    folder,
    sessionId,
    db,
    orig,
    target,
    manuscript,
    parentLayer,
    childLayer,
    childLayer2,
    grandLayer,
    pointLayer,
  };
}

function unitOf(sessionId: string, unitId: string): Unit | null {
  return call<Unit | null>(sessionId, 'units.get', { id: unitId });
}

describe('source alignment P3 completion preview, transaction, undo/redo, and review', () => {
  it('completes parent-child-grandchild clipping, edge deletion, point bounds, untimed exclusion, and full undo/redo', () => {
    const f = setupFixture(620, 10);
    // Parent [598000, 610000] crosses [600000, 610000] -> clips to [0, 10000], review=true
    const parent = call<Unit>(f.sessionId, 'units.create', {
      layerId: f.parentLayer.id,
      startMs: 598_000,
      endMs: 610_000,
      text: 'parent before',
    });
    // Edge-touching child [598000, 600000] -> deleted (no zero-length unit)
    const touchingChild = call<Unit>(f.sessionId, 'units.create', {
      layerId: f.childLayer2.id,
      parentUnitId: parent.id,
      startMs: 598_000,
      endMs: 600_000,
      text: 'touching child',
    });
    // Crossing child [599000, 604000] -> clips to [0, 4000], review=true
    const crossingChild = call<Unit>(f.sessionId, 'units.create', {
      layerId: f.childLayer.id,
      parentUnitId: parent.id,
      startMs: 599_000,
      endMs: 604_000,
      text: 'crossing child',
    });
    // Second-level independent grandchild [599500, 602000] -> clips to [0, 2000], review=true
    const crossingGrand = call<Unit>(f.sessionId, 'units.create', {
      layerId: f.grandLayer.id,
      parentUnitId: crossingChild.id,
      startMs: 599_500,
      endMs: 602_000,
      text: 'crossing grand',
    });
    // Second-level grandchild outside [599000, 599500] -> deleted
    const outsideGrand = call<Unit>(f.sessionId, 'units.create', {
      layerId: f.grandLayer.id,
      parentUnitId: crossingChild.id,
      startMs: 599_000,
      endMs: 599_500,
      text: 'outside grand',
    });
    // Inside child [604000, 610000] -> maps to [4000, 10000], review=false
    const insideChild = call<Unit>(f.sessionId, 'units.create', {
      layerId: f.childLayer.id,
      parentUnitId: parent.id,
      startMs: 604_000,
      endMs: 610_000,
      text: 'inside child',
    });
    // Untimed units: one kept by default, one excluded by user
    const untimedKept = call<Unit>(f.sessionId, 'units.create', {
      layerId: f.parentLayer.id,
      startMs: null,
      endMs: null,
      text: 'untimed kept',
    });
    const untimedExcluded = call<Unit>(f.sessionId, 'units.create', {
      layerId: f.parentLayer.id,
      startMs: null,
      endMs: null,
      text: 'untimed excluded',
    });
    // Points: 600000 and 610000 kept, 599999 deleted
    const pStart = call<{ id: string }>(f.sessionId, 'points.create', {
      layerId: f.pointLayer.id,
      timeMs: 600_000,
      label: 'start',
      operationId: 'p-start',
    });
    const pEnd = call<{ id: string }>(f.sessionId, 'points.create', {
      layerId: f.pointLayer.id,
      timeMs: 610_000,
      label: 'end',
      operationId: 'p-end',
    });
    const pOut = call<{ id: string }>(f.sessionId, 'points.create', {
      layerId: f.pointLayer.id,
      timeMs: 599_999,
      label: 'out',
      operationId: 'p-out',
    });

    const align = call<SourceAlignment>(f.sessionId, 'manuscripts.beginSourceAlignment', {
      manuscriptId: f.manuscript.id,
      assetId: f.target.assetId,
      expectedLifecycle: f.manuscript.lifecycleGeneration,
      operationId: 'begin-1',
    });
    call<SourceAlignment>(f.sessionId, 'manuscripts.saveSourceAlignment', {
      manuscriptId: f.manuscript.id,
      alignmentId: align.id,
      offsetMs: -600_000,
      expectedRevision: 0,
      operationId: 'save-1',
    });
    // Edit text while pending: must survive both completion and undo
    call(f.sessionId, 'units.updateText', {
      unitId: parent.id,
      text: 'parent edited while pending',
    });

    const preview = call<SourceAlignmentPreview>(
      f.sessionId,
      'manuscripts.previewSourceAlignmentCompletion',
      {
        manuscriptId: f.manuscript.id,
        alignmentId: align.id,
        expectedRevision: 1,
        excludedUntimedIds: [untimedExcluded.id],
      },
    );
    expect(preview.backupRequired).toBe(true);
    expect(preview.plan.confirmable).toBe(true);
    expect(preview.plan.deleteUnitIds).toEqual(
      expect.arrayContaining([touchingChild.id, outsideGrand.id, untimedExcluded.id]),
    );
    expect(preview.plan.deletePointIds).toEqual([pOut.id]);

    // Refuses deletion without backup or waiver
    expect(() =>
      call(f.sessionId, 'manuscripts.completeSourceAlignment', {
        manuscriptId: f.manuscript.id,
        alignmentId: align.id,
        expectedRevision: 1,
        excludedUntimedIds: [untimedExcluded.id],
        confirmedDigest: preview.previewDigest,
        backup: { state: 'not-required' },
        operationId: 'complete-no-backup',
      }),
    ).toThrow('source alignment deletion requires a backup or waiver');

    // Accepts waived backup and records backup state in result + receipt
    const completed = call<Manuscript & { backup: { state: string } }>(
      f.sessionId,
      'manuscripts.completeSourceAlignment',
      {
        manuscriptId: f.manuscript.id,
        alignmentId: align.id,
        expectedRevision: 1,
        excludedUntimedIds: [untimedExcluded.id],
        confirmedDigest: preview.previewDigest,
        backup: {
          state: 'waived',
          operationId: 'complete-waived',
          previewDigest: preview.previewDigest,
          attemptId: 'attempt-1',
          failureDigest: 'sha256:disk-full',
        },
        operationId: 'complete-waived',
      },
    );
    expect(completed.assetId).toBe(f.target.assetId);
    expect(completed.backup).toEqual({
      state: 'waived',
      operationId: 'complete-waived',
      previewDigest: preview.previewDigest,
      attemptId: 'attempt-1',
      failureDigest: 'sha256:disk-full',
    });

    // Unknown-outcome receipt inspection returns committed result without re-running
    const receipt = call<{ status: string; result?: { backup?: { state: string } } }>(
      f.sessionId,
      'units.inspectEdit',
      {
        operationId: 'complete-waived',
        kind: 'sourceAlignmentComplete',
        payload: {
          manuscriptId: f.manuscript.id,
          alignmentId: align.id,
          expectedRevision: 1,
          excludedUntimedIds: [untimedExcluded.id],
          confirmedDigest: preview.previewDigest,
          backup: {
            state: 'waived',
            operationId: 'complete-waived',
            previewDigest: preview.previewDigest,
            attemptId: 'attempt-1',
            failureDigest: 'sha256:disk-full',
          },
        },
      },
    );
    expect(receipt.status).toBe('committed');
    expect(receipt.result?.backup?.state).toBe('waived');

    // Verify mapped units, review flags, deletions, points, untimed
    expect(unitOf(f.sessionId, parent.id)).toMatchObject({
      startMs: 0,
      endMs: 10_000,
      text: 'parent edited while pending',
      sourceRangeReviewRequired: true,
    });
    expect(unitOf(f.sessionId, crossingChild.id)).toMatchObject({
      startMs: 0,
      endMs: 4_000,
      sourceRangeReviewRequired: true,
    });
    expect(unitOf(f.sessionId, crossingGrand.id)).toMatchObject({
      startMs: 0,
      endMs: 2_000,
      sourceRangeReviewRequired: true,
    });
    expect(unitOf(f.sessionId, insideChild.id)).toMatchObject({
      startMs: 4_000,
      endMs: 10_000,
      sourceRangeReviewRequired: false,
    });
    expect(unitOf(f.sessionId, touchingChild.id)).toBeNull();
    expect(unitOf(f.sessionId, outsideGrand.id)).toBeNull();
    expect(unitOf(f.sessionId, untimedExcluded.id)).toBeNull();
    expect(unitOf(f.sessionId, untimedKept.id)).toMatchObject({
      startMs: null,
      endMs: null,
      text: 'untimed kept',
    });
    const pointsAfter = call<Array<{ id: string; timeMs: number }>>(f.sessionId, 'points.list', {
      layerId: f.pointLayer.id,
    });
    expect(pointsAfter.map((p) => [p.id, p.timeMs])).toEqual([
      [pStart.id, 0],
      [pEnd.id, 10_000],
    ]);

    // One undo restores original source, original times, deleted subtrees & points, prior review=false,
    // while keeping text edited while pending
    call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
    expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.orig.assetId);
    expect(unitOf(f.sessionId, parent.id)).toMatchObject({
      startMs: 598_000,
      endMs: 610_000,
      text: 'parent edited while pending',
      sourceRangeReviewRequired: false,
    });
    expect(unitOf(f.sessionId, touchingChild.id)).toMatchObject({
      startMs: 598_000,
      endMs: 600_000,
      text: 'touching child',
    });
    expect(unitOf(f.sessionId, outsideGrand.id)).toMatchObject({
      startMs: 599_000,
      endMs: 599_500,
      text: 'outside grand',
    });
    expect(unitOf(f.sessionId, untimedExcluded.id)).toMatchObject({
      startMs: null,
      endMs: null,
      text: 'untimed excluded',
    });
    const pointsUndone = call<Array<{ id: string; timeMs: number }>>(f.sessionId, 'points.list', {
      layerId: f.pointLayer.id,
    });
    expect(pointsUndone.map((p) => p.id).sort()).toEqual([pStart.id, pEnd.id, pOut.id].sort());

    // Redo returns to completed state
    call(f.sessionId, 'units.redo', { manuscriptId: f.manuscript.id });
    expect(getManuscript(f.db, f.manuscript.id)?.assetId).toBe(f.target.assetId);
    expect(unitOf(f.sessionId, parent.id)).toMatchObject({
      startMs: 0,
      endMs: 10_000,
      sourceRangeReviewRequired: true,
    });
    expect(unitOf(f.sessionId, touchingChild.id)).toBeNull();
    expect(unitOf(f.sessionId, outsideGrand.id)).toBeNull();
    expect(unitOf(f.sessionId, untimedExcluded.id)).toBeNull();
  });

  it('rejects completion when text or offset changes after preview', () => {
    const f = setupFixture(20, 10);
    const u = call<Unit>(f.sessionId, 'units.create', {
      layerId: f.parentLayer.id,
      startMs: 0,
      endMs: 12_000,
      text: 'v1',
    });
    const align = call<SourceAlignment>(f.sessionId, 'manuscripts.beginSourceAlignment', {
      manuscriptId: f.manuscript.id,
      assetId: f.target.assetId,
      expectedLifecycle: f.manuscript.lifecycleGeneration,
      operationId: 'begin-stale',
    });
    const preview = call<SourceAlignmentPreview>(
      f.sessionId,
      'manuscripts.previewSourceAlignmentCompletion',
      {
        manuscriptId: f.manuscript.id,
        alignmentId: align.id,
        expectedRevision: 0,
      },
    );
    expect(preview.backupRequired).toBe(false);

    // Mutate text after preview
    call(f.sessionId, 'units.updateText', { unitId: u.id, text: 'v2' });
    expect(() =>
      call(f.sessionId, 'manuscripts.completeSourceAlignment', {
        manuscriptId: f.manuscript.id,
        alignmentId: align.id,
        expectedRevision: 0,
        confirmedDigest: preview.previewDigest,
        backup: { state: 'not-required' },
        operationId: 'complete-stale-text',
      }),
    ).toThrow('source alignment preview is stale');
    expect(unitOf(f.sessionId, u.id)).toMatchObject({ startMs: 0, endMs: 12_000, text: 'v2' });

    // Re-preview after text edit -> succeeds with not-required (clipping only, no deletes)
    const preview2 = call<SourceAlignmentPreview>(
      f.sessionId,
      'manuscripts.previewSourceAlignmentCompletion',
      {
        manuscriptId: f.manuscript.id,
        alignmentId: align.id,
        expectedRevision: 0,
      },
    );
    const done = call<Manuscript & { backup: { state: string } }>(
      f.sessionId,
      'manuscripts.completeSourceAlignment',
      {
        manuscriptId: f.manuscript.id,
        alignmentId: align.id,
        expectedRevision: 0,
        confirmedDigest: preview2.previewDigest,
        backup: { state: 'not-required' },
        operationId: 'complete-clip-only',
      },
    );
    expect(done.backup).toEqual({ state: 'not-required' });
    expect(unitOf(f.sessionId, u.id)).toMatchObject({
      startMs: 0,
      endMs: 10_000,
      sourceRangeReviewRequired: true,
    });
  });

  it('keeps range-review flag across text edits and clears it only via undoable clearSourceRangeReview', () => {
    const f = setupFixture(20, 10);
    const u = call<Unit>(f.sessionId, 'units.create', {
      layerId: f.parentLayer.id,
      startMs: 0,
      endMs: 12_000,
      text: 'clip me',
    });
    const align = call<SourceAlignment>(f.sessionId, 'manuscripts.beginSourceAlignment', {
      manuscriptId: f.manuscript.id,
      assetId: f.target.assetId,
      expectedLifecycle: f.manuscript.lifecycleGeneration,
      operationId: 'begin-review',
    });
    const preview = call<SourceAlignmentPreview>(
      f.sessionId,
      'manuscripts.previewSourceAlignmentCompletion',
      {
        manuscriptId: f.manuscript.id,
        alignmentId: align.id,
        expectedRevision: 0,
      },
    );
    call(f.sessionId, 'manuscripts.completeSourceAlignment', {
      manuscriptId: f.manuscript.id,
      alignmentId: align.id,
      expectedRevision: 0,
      confirmedDigest: preview.previewDigest,
      backup: { state: 'not-required' },
      operationId: 'complete-review',
    });
    // Editing text does not clear the review flag
    call(f.sessionId, 'units.updateText', { unitId: u.id, text: 'edited after clip' });
    expect(unitOf(f.sessionId, u.id)?.sourceRangeReviewRequired).toBe(true);

    // Explicit clear clears it and is undoable / redoable
    const cleared = call<{ unitId: string; cleared: boolean }>(
      f.sessionId,
      'units.clearSourceRangeReview',
      { unitId: u.id, operationId: 'clear-review-1' },
    );
    expect(cleared).toEqual({ unitId: u.id, cleared: true });
    expect(unitOf(f.sessionId, u.id)?.sourceRangeReviewRequired).toBe(false);

    call(f.sessionId, 'units.undo', { manuscriptId: f.manuscript.id });
    expect(unitOf(f.sessionId, u.id)?.sourceRangeReviewRequired).toBe(true);

    call(f.sessionId, 'units.redo', { manuscriptId: f.manuscript.id });
    expect(unitOf(f.sessionId, u.id)?.sourceRangeReviewRequired).toBe(false);
  });

  it('rejects range-review clearing while the feature flag is off', () => {
    const f = setupFixture(20, 10);
    const u = call<Unit>(f.sessionId, 'units.create', {
      layerId: f.parentLayer.id,
      startMs: 0,
      endMs: 12_000,
      text: 'clip me',
    });
    const align = call<SourceAlignment>(f.sessionId, 'manuscripts.beginSourceAlignment', {
      manuscriptId: f.manuscript.id,
      assetId: f.target.assetId,
      expectedLifecycle: f.manuscript.lifecycleGeneration,
      operationId: 'begin-off',
    });
    const preview = call<SourceAlignmentPreview>(
      f.sessionId,
      'manuscripts.previewSourceAlignmentCompletion',
      { manuscriptId: f.manuscript.id, alignmentId: align.id, expectedRevision: 0 },
    );
    call(f.sessionId, 'manuscripts.completeSourceAlignment', {
      manuscriptId: f.manuscript.id,
      alignmentId: align.id,
      expectedRevision: 0,
      confirmedDigest: preview.previewDigest,
      backup: { state: 'not-required' },
      operationId: 'complete-off',
    });
    vi.stubEnv(FLAG, undefined);
    expect(() =>
      call(f.sessionId, 'units.clearSourceRangeReview', { unitId: u.id, operationId: 'clear-off' }),
    ).toThrow('source alignment is disabled');
    expect(unitOf(f.sessionId, u.id)?.sourceRangeReviewRequired).toBe(true);
  });
});
