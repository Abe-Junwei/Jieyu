import {
  directTextState,
  checkDirectText,
  afterBinding,
  suspendDirectText,
  restoreDirectText,
  type DirectTextChange,
} from './manuscriptDirectText';
import { manuscriptSource } from './manuscriptSource';
import { rejectPendingSourceEdit } from './sourceAlignmentGuard';
import { manuscriptSourceTimes } from './manuscriptSourceTimes';
import { dirname } from 'node:path';
import { assertAssetFileReady } from './projectAssetReferences';
import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { getManuscript, type Manuscript } from './manuscripts';
import { secToMs } from './timeMs';
type Db = InstanceType<typeof Database>;
export interface DetachMediaUndo {
  manuscriptId: string;
  mediaId: string;
  assetId: string;
}
export interface DetachMediaPreview {
  assetId: string;
  id: string;
  mediaId: string;
  baseline: string;
  timedUnitCount: number;
  pointCount: number;
}
function assertIdle(db: Db, id: string): void {
  if (
    db
      .prepare("SELECT 1 FROM model_runs WHERE manuscript_id = ? AND status = 'running' LIMIT 1")
      .get(id) !== undefined
  )
    throw new Error('manuscript has a running task');
}
export function previewDetachMedia(db: Db, id: string): DetachMediaPreview {
  const current = getManuscript(db, id);
  if (!current || current.deletedAt !== null) throw new Error('manuscript is missing');
  rejectPendingSourceEdit(db, id);
  if (current.mediaId === null) throw new Error('manuscript has no recording');
  assertIdle(db, id);
  const units = db
    .prepare(
      'SELECT u.id, u.start_ms, u.end_ms FROM units u JOIN layers l ON l.id = u.layer_id WHERE l.manuscript_id = ? ORDER BY u.id',
    )
    .all(id) as { id: string; start_ms: number | null; end_ms: number | null }[];
  const points = db
    .prepare(
      'SELECT p.id,p.time_ms FROM points p JOIN layers l ON l.id=p.layer_id WHERE l.manuscript_id = ? ORDER BY p.id',
    )
    .all(id);
  return {
    id,
    mediaId: current.mediaId,
    assetId: current.assetId!,
    baseline: createHash('sha256')
      .update(
        JSON.stringify([
          current.assetId,
          current.mediaId,
          current.lifecycleGeneration,
          units,
          points,
        ]),
      )
      .digest('hex'),
    timedUnitCount: units.filter((row) => row.start_ms !== null).length,
    pointCount: points.length,
  };
}
/** Binding changes invalidate old candidates, but never rewrite segment or point times. */
export function detachManuscriptMedia(
  db: Db,
  id: string,
  baseline?: string,
): { manuscript: Manuscript; undo: DetachMediaUndo } {
  return db.transaction(() => {
    const preview = previewDetachMedia(db, id);
    if (baseline !== undefined && baseline !== preview.baseline)
      throw new Error('manuscript media preview is stale');
    db.prepare(
      'UPDATE manuscripts SET asset_id = NULL, lifecycle_generation = lifecycle_generation + 1, updated_at = ? WHERE id = ?',
    ).run(new Date().toISOString(), id);
    const manuscript = getManuscript(db, id);
    if (!manuscript || manuscript.mediaId !== null)
      throw new Error('manuscript detach readback failed');
    return {
      manuscript,
      undo: { manuscriptId: id, mediaId: preview.mediaId, assetId: preview.assetId },
    };
  })();
}
export function undoDetachMedia(db: Db, undo: DetachMediaUndo): Manuscript {
  return db.transaction(() => {
    const current = getManuscript(db, undo.manuscriptId);
    if (!current || current.deletedAt !== null || current.mediaId !== null)
      throw new Error('manuscript detach undo is stale');
    assertIdle(db, undo.manuscriptId);
    manuscriptSource(db, undo.assetId);
    const media = db
      .prepare('SELECT duration FROM media WHERE id = ? AND deleted_at IS NULL')
      .get(undo.mediaId) as { duration: number } | undefined;
    if (!media) throw new Error('manuscript detach undo is stale');
    assertAssetFileReady(db, { kind: 'media', id: undo.mediaId });
    const end = secToMs(media.duration);
    const outside = db
      .prepare(
        `SELECT 1 FROM units u JOIN layers l ON l.id = u.layer_id
      WHERE l.manuscript_id = ? AND (u.start_ms < 0 OR u.end_ms > ?)
      UNION ALL SELECT 1 FROM points p JOIN layers l ON l.id=p.layer_id
      WHERE l.manuscript_id = ? AND (p.time_ms < 0 OR p.time_ms > ?) LIMIT 1`,
      )
      .get(undo.manuscriptId, end, undo.manuscriptId, end);
    if (outside !== undefined) throw new Error('manuscript media bounds undo is stale');
    db.prepare(
      'UPDATE manuscripts SET asset_id = ?, lifecycle_generation = lifecycle_generation + 1, updated_at = ? WHERE id = ?',
    ).run(undo.assetId, new Date().toISOString(), undo.manuscriptId);
    const manuscript = getManuscript(db, undo.manuscriptId);
    if (!manuscript || manuscript.assetId !== undo.assetId || manuscript.mediaId !== undo.mediaId)
      throw new Error('manuscript detach undo readback failed');
    return manuscript;
  })();
}
export function redoDetachMedia(db: Db, undo: DetachMediaUndo): Manuscript {
  const current = getManuscript(db, undo.manuscriptId);
  if (!current || current.assetId !== undo.assetId)
    throw new Error('manuscript detach redo is stale');
  return detachManuscriptMedia(db, undo.manuscriptId).manuscript;
}

// Verified candidate audio endpoints are scoped to the synchronous domain operation.
let audioEnds: ReadonlyMap<string, number> = new Map();
export function withManuscriptAudioBounds<T>(ends: ReadonlyMap<string, number>, run: () => T): T {
  const previous = audioEnds;
  audioEnds = ends;
  try {
    return run();
  } finally {
    audioEnds = previous;
  }
}
export function manuscriptAudioDuration(assetId: string, fallback: number): number {
  return audioEnds.get(assetId) ?? fallback;
}
export type MediaAttachIntent = 'ordinary' | 'sameRecordingVersion';
export interface AttachMediaUndo {
  directText?: DirectTextChange;
  intent?: MediaAttachIntent;
  manuscriptId: string;
  beforeAssetId: string | null;
  afterAssetId: string;
  beforeMediaId: string | null;
  afterMediaId: string;
}
export interface MediaBoundsIssue {
  id: string;
  layerId: string;
  kind: 'unit' | 'point';
  startMs: number;
  endMs: number;
}
export function previewAttachMedia(
  db: Db,
  id: string,
  assetId: string,
  intent: MediaAttachIntent = 'ordinary',
  folder?: string,
  allowAlignmentPreview = false,
) {
  const current = getManuscript(db, id);
  if (!current || current.deletedAt !== null) throw new Error('manuscript is missing');
  rejectPendingSourceEdit(db, id);
  assertIdle(db, id);
  const source = manuscriptSource(db, assetId, assetId === current.assetId ? undefined : folder);
  const mediaId = source.mediaId;
  const times = manuscriptSourceTimes(db, id);
  const before = current.assetId === null ? null : manuscriptSource(db, current.assetId);
  const audioDurationSec = manuscriptAudioDuration(assetId, source.duration);
  const differenceSeconds = before === null ? null : audioDurationSec - before.duration;
  if (intent === 'sameRecordingVersion' && before === null)
    throw new Error('original transcription source is unavailable');
  const requiresAlignment =
    intent === 'ordinary' && times.locked && (!before || before.sha256 !== source.sha256);
  if (requiresAlignment && !allowAlignmentPreview)
    throw new Error('manuscript transcription source is locked');
  const durationMs = audioDurationSec * 1000;
  // Compare in seconds with representation-noise allowance only, never round an endpoint up to a millisecond.
  const exceedsEnd = (timeMs: number) =>
    timeMs / 1000 - audioDurationSec > Number.EPSILON * Math.max(1, audioDurationSec) * 2;
  const units = db
    .prepare(
      'SELECT u.id,u.layer_id AS layerId,u.start_ms AS startMs,u.end_ms AS endMs FROM units u JOIN layers l ON l.id=u.layer_id WHERE l.manuscript_id = ? ORDER BY u.id',
    )
    .all(id) as { id: string; layerId: string; startMs: number | null; endMs: number | null }[];
  const points = db
    .prepare(
      'SELECT p.id,p.layer_id AS layerId,p.time_ms AS timeMs FROM points p JOIN layers l ON l.id=p.layer_id WHERE l.manuscript_id = ? ORDER BY p.id',
    )
    .all(id) as { id: string; layerId: string; timeMs: number }[];
  const issues: MediaBoundsIssue[] = [
    ...units.flatMap((row) =>
      row.startMs !== null && row.endMs !== null && (row.startMs < 0 || exceedsEnd(row.endMs))
        ? [{ ...row, kind: 'unit' as const, startMs: row.startMs, endMs: row.endMs }]
        : [],
    ),
    ...points
      .filter((row) => row.timeMs < 0 || exceedsEnd(row.timeMs))
      .map((row) => ({
        id: row.id,
        layerId: row.layerId,
        kind: 'point' as const,
        startMs: row.timeMs,
        endMs: row.timeMs,
      })),
  ];
  return {
    id,
    mediaId,
    assetId,
    durationMs,
    lifecycleGeneration: current.lifecycleGeneration,
    ...(requiresAlignment ? { requiresAlignment: true } : {}),
    issues,
    intent,
    before,
    source,
    times,
    differenceSeconds,
    audioDurationSec,
    recoverableOutside: times.minMs !== null && (times.minMs < 0 || exceedsEnd(times.maxMs!)),
    baseline: createHash('sha256')
      .update(
        JSON.stringify([
          current.assetId,
          current.mediaId,
          current.lifecycleGeneration,
          directTextState(db, id),
          before,
          source,
          intent,
          times,
          mediaId,
          durationMs,
          units,
          points,
        ]),
      )
      .digest('hex'),
  };
}
export function attachManuscriptMedia(
  db: Db,
  id: string,
  assetId: string,
  baseline: string,
  intent: MediaAttachIntent = 'ordinary',
  confirmed = false,
  folder?: string,
) {
  return db.transaction(() => {
    if (intent === 'sameRecordingVersion' && !confirmed)
      throw new Error('same recording confirmation is required');
    manuscriptSource(db, assetId, folder);
    const preview = previewAttachMedia(db, id, assetId, intent, folder);
    if (preview.baseline !== baseline) throw new Error('manuscript media preview is stale');
    if (preview.issues.length > 0 || preview.recoverableOutside)
      throw new Error('recording does not contain all unit and point times');
    const before = getManuscript(db, id)!;
    const mediaId = preview.mediaId;
    if (before.assetId === assetId) return { manuscript: before, undo: null };
    const directText = suspendDirectText(db, id, assetId);
    db.prepare(
      'UPDATE manuscripts SET asset_id = ?, lifecycle_generation = lifecycle_generation + 1, updated_at = ? WHERE id = ?',
    ).run(assetId, new Date().toISOString(), id);
    const manuscript = getManuscript(db, id);
    if (!manuscript || manuscript.assetId !== assetId || manuscript.mediaId !== mediaId)
      throw new Error('manuscript attach readback failed');
    afterBinding(db, directText);
    return {
      manuscript,
      undo: {
        ...(directText ? { directText } : {}),
        intent,
        manuscriptId: id,
        beforeAssetId: before.assetId,
        afterAssetId: assetId,
        beforeMediaId: before.mediaId,
        afterMediaId: mediaId,
      } satisfies AttachMediaUndo,
    };
  })();
}
export function replayAttachMedia(db: Db, undo: AttachMediaUndo, redo: boolean): Manuscript {
  return db.transaction(() => {
    const current = getManuscript(db, undo.manuscriptId);
    checkDirectText(db, undo.directText);
    const expected = redo ? undo.beforeAssetId : undo.afterAssetId;
    if (!current || current.assetId !== expected)
      throw new Error('manuscript attach undo is stale');
    const target = redo ? undo.afterAssetId : undo.beforeAssetId;
    if (target === null) {
      detachManuscriptMedia(db, undo.manuscriptId);
      restoreDirectText(db, undo.directText);
      return getManuscript(db, undo.manuscriptId)!;
    }
    if (!undo.directText && directTextState(db, undo.manuscriptId).direct !== 0)
      throw Error('manuscript attach undo is stale');
    const intent = undo.intent ?? 'ordinary';
    const file = (db.prepare('PRAGMA database_list').get() as { file: string }).file;
    const folder = file.length > 0 ? dirname(file) : undefined;
    const preview = previewAttachMedia(db, undo.manuscriptId, target, intent, folder);
    const result = attachManuscriptMedia(
      db,
      undo.manuscriptId,
      target,
      preview.baseline,
      intent,
      true,
      folder,
    ).manuscript;
    afterBinding(db, undo.directText);
    return result;
  })();
}
