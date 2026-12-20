import { suspendDirectText, afterBinding, type DirectTextChange } from './manuscriptDirectText';
import { randomUUID } from 'node:crypto';
import { dirname } from 'node:path';
import type Database from 'better-sqlite3';
import { getManuscript, type Manuscript } from './manuscripts';
import { manuscriptSource } from './manuscriptSource';
import { sourceAlignmentInteractionsEnabled } from './sourceAlignmentGuard';
import { manuscriptAudioDuration } from './manuscriptMedia';
import type { SourceAlignmentPlan } from './sourceAlignmentPlan';
import type { RemovedUnit } from './unitSpan';

export type Db = InstanceType<typeof Database>;

export interface SourceAlignment {
  id: string;
  manuscriptId: string;
  originalAssetId: string | null;
  targetAssetId: string;
  offsetMs: number;
  revision: number;
}

export type SourceAlignmentBackupResult =
  | { state: 'not-required' }
  | { state: 'verified'; operationId: string; previewDigest: string; backupId: string }
  | {
      state: 'waived';
      operationId: string;
      previewDigest: string;
      attemptId: string;
      failureDigest: string;
    };

export interface SourceAlignmentUntimedItem {
  id: string;
  parentId: string | null;
  text: string;
  deletedByParent: boolean;
}

export interface SourceAlignmentPreview {
  previewDigest: string;
  alignmentId: string;
  manuscriptId: string;
  revision: number;
  offsetMs: number;
  durationMs: number;
  originalAssetId: string | null;
  targetAssetId: string;
  hasTimeDraft: boolean;
  backupRequired: boolean;
  plan: SourceAlignmentPlan;
  excludedUntimedIds: string[];
  untimedUnits: SourceAlignmentUntimedItem[];
}

export interface SourceAlignmentUndo extends SourceAlignment {
  directText?: DirectTextChange;
  lifecycleGeneration: number;
}

export interface SourceAlignmentCompleteUndo {
  directText?: DirectTextChange;
  alignmentId: string;
  manuscriptId: string;
  originalAssetId: string | null;
  targetAssetId: string;
  offsetMs: number;
  lifecycleGeneration: number;
  units: Array<{ id: string; startMs: number; endMs: number; review: 0 | 1 }>;
  mappedUnits: Array<{ id: string; startMs: number; endMs: number; review: 0 | 1 }>;
  points: Array<{ id: string; timeMs: number }>;
  mappedPoints: Array<{ id: string; timeMs: number }>;
  deletedUnits: RemovedUnit[];
  deletedPoints: Array<{
    id: string;
    layerId: string;
    timeMs: number;
    label: string;
    createdAt: string;
    updatedAt: string;
  }>;
}

interface AlignmentRow {
  id: string;
  manuscript_id: string;
  original_asset_id: string | null;
  offset_ms: number;
  revision: number;
}

export function assertInteractions(): void {
  if (!sourceAlignmentInteractionsEnabled()) throw new Error('source alignment is disabled');
}

function assertOffset(offsetMs: number): void {
  if (!Number.isSafeInteger(offsetMs)) throw new Error('source alignment offset is invalid');
}

export function stamp(): string {
  return new Date().toISOString();
}

export function projectFolder(db: Db): string | undefined {
  const file = (db.prepare('PRAGMA database_list').get() as { file: string }).file;
  return file.length > 0 ? dirname(file) : undefined;
}

export function rowOf(db: Db, manuscriptId: string): AlignmentRow | undefined {
  return db
    .prepare(
      `SELECT id, manuscript_id, original_asset_id, offset_ms, revision
       FROM manuscript_source_alignments WHERE manuscript_id = ?`,
    )
    .get(manuscriptId) as AlignmentRow | undefined;
}

function viewOf(row: AlignmentRow, targetAssetId: string): SourceAlignment {
  return {
    id: row.id,
    manuscriptId: row.manuscript_id,
    originalAssetId: row.original_asset_id,
    targetAssetId,
    offsetMs: row.offset_ms,
    revision: row.revision,
  };
}

/** The durable pending row, including after a process restart. Null when this manuscript is not aligning. */
export function readSourceAlignment(db: Db, manuscriptId: string) {
  const row = rowOf(db, manuscriptId);
  const manuscript = getManuscript(db, manuscriptId);
  if (
    row === undefined ||
    manuscript === null ||
    manuscript.assetId === null ||
    manuscript.assetId === ''
  )
    return null;
  const units = alignmentUnits(db, manuscriptId);
  const points = timedPoints(db, manuscriptId).map(({ id, timeMs }) => ({ id, timeMs }));
  return {
    ...viewOf(row, manuscript.assetId),
    units,
    points,
    durationMs: targetDurationMs(db, manuscript.assetId),
  };
}

export function audioDurationMs(seconds: number): number {
  const ms = seconds * 1000;
  return Math.floor(ms + Number.EPSILON * Math.max(1, ms) * 2);
}

/** The same duration completion judges against; null when the target file cannot be checked right now. */
function targetDurationMs(db: Db, assetId: string): number | null {
  try {
    const source = manuscriptSource(db, assetId);
    return audioDurationMs(manuscriptAudioDuration(source.assetId, source.duration));
  } catch {
    return null;
  }
}

export function requirePending(
  db: Db,
  manuscriptId: string,
  alignmentId: string,
  revision: number,
) {
  const current = getManuscript(db, manuscriptId);
  const row = rowOf(db, manuscriptId);
  if (!current || current.deletedAt !== null || current.assetId === null || !row)
    throw new Error('manuscript source alignment is missing');
  if (row.id !== alignmentId || row.revision !== revision)
    throw new Error('source alignment revision is stale');
  return { current, row, alignment: viewOf(row, current.assetId) };
}

function alignmentUnits(db: Db, manuscriptId: string) {
  return db
    .prepare(
      `SELECT units.id AS id, units.parent_unit_id AS parentId,
              units.start_ms AS startMs, units.end_ms AS endMs
       FROM units JOIN layers ON layers.id = units.layer_id
       WHERE layers.manuscript_id = ?
       ORDER BY units.id`,
    )
    .all(manuscriptId) as Array<{
    id: string;
    parentId: string | null;
    startMs: number | null;
    endMs: number | null;
  }>;
}

function timedUnits(db: Db, manuscriptId: string) {
  return db
    .prepare(
      `SELECT units.id AS id, units.start_ms AS startMs, units.end_ms AS endMs
       FROM units JOIN layers ON layers.id = units.layer_id
       WHERE layers.manuscript_id = ? AND units.start_ms IS NOT NULL
       ORDER BY units.id`,
    )
    .all(manuscriptId) as Array<{ id: string; startMs: number; endMs: number }>;
}

export function timedPoints(db: Db, manuscriptId: string) {
  return db
    .prepare(
      `SELECT points.id AS id, points.layer_id AS layerId, points.time_ms AS timeMs,
              points.label AS label, points.created_at AS createdAt, points.updated_at AS updatedAt
       FROM points JOIN layers ON layers.id = points.layer_id
       WHERE layers.manuscript_id = ?
       ORDER BY points.id`,
    )
    .all(manuscriptId) as Array<{
    id: string;
    layerId: string;
    timeMs: number;
    label: string;
    createdAt: string;
    updatedAt: string;
  }>;
}

export function writeTimes(
  db: Db,
  units: Array<{ id: string; startMs: number; endMs: number; review?: 0 | 1 }>,
  points: Array<{
    id: string;
    layerId: string;
    timeMs: number;
    label: string;
    createdAt: string;
  }>,
  now: string,
): void {
  const clearUnit = db.prepare(
    'UPDATE units SET start_ms = NULL, end_ms = NULL, updated_at = ? WHERE id = ?',
  );
  for (const unit of units) clearUnit.run(now, unit.id);
  const setUnit = db.prepare(
    'UPDATE units SET start_ms = ?, end_ms = ?, updated_at = ? WHERE id = ?',
  );
  const setUnitWithReview = db.prepare(
    `UPDATE units SET start_ms = ?, end_ms = ?, source_range_review_required = ?, updated_at = ?
     WHERE id = ?`,
  );
  for (const unit of units) {
    if (unit.review === undefined) setUnit.run(unit.startMs, unit.endMs, now, unit.id);
    else setUnitWithReview.run(unit.startMs, unit.endMs, unit.review, now, unit.id);
  }
  const deletePoint = db.prepare('DELETE FROM points WHERE id = ?');
  for (const point of points) deletePoint.run(point.id);
  const insertPoint = db.prepare(
    `INSERT INTO points (id, layer_id, time_ms, label, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  );
  for (const point of points)
    insertPoint.run(point.id, point.layerId, point.timeMs, point.label, point.createdAt, now);
}

export function bumpLifecycle(db: Db, manuscriptId: string, now: string): number {
  db.prepare(
    `UPDATE manuscripts
     SET lifecycle_generation = lifecycle_generation + 1, updated_at = ?
     WHERE id = ?`,
  ).run(now, manuscriptId);
  const stored = getManuscript(db, manuscriptId);
  if (!stored) throw new Error('manuscript source alignment readback failed');
  return stored.lifecycleGeneration;
}

export function beginSourceAlignment(
  db: Db,
  input: { manuscriptId: string; assetId: string; expectedLifecycle: number },
  folder?: string,
): { alignment: SourceAlignment; manuscript: Manuscript; undo: SourceAlignmentUndo } {
  assertInteractions();
  return db.transaction(() => {
    const current = getManuscript(db, input.manuscriptId);
    if (!current || current.deletedAt !== null) throw new Error('manuscript is missing');
    if (current.lifecycleGeneration !== input.expectedLifecycle)
      throw new Error('manuscript lifecycle changed');
    if (rowOf(db, input.manuscriptId) !== undefined)
      throw new Error('manuscript source alignment is pending');
    if (
      db
        .prepare("SELECT 1 FROM model_runs WHERE manuscript_id = ? AND status = 'running' LIMIT 1")
        .get(input.manuscriptId) !== undefined
    )
      throw new Error('manuscript has a running task');
    if (
      db
        .prepare(
          `SELECT 1 FROM unit_time_drafts d
           JOIN units u ON u.id = d.unit_id
           JOIN layers l ON l.id = u.layer_id
           WHERE l.manuscript_id = ? LIMIT 1`,
        )
        .get(input.manuscriptId) !== undefined
    )
      throw new Error('manuscript has a time draft');
    if (current.assetId === input.assetId) throw new Error('source alignment target is unchanged');
    const timed =
      timedUnits(db, input.manuscriptId).length + timedPoints(db, input.manuscriptId).length > 0;
    if (!timed) throw new Error('untimed manuscript uses ordinary attach');
    const target = manuscriptSource(db, input.assetId, folder);
    if (current.assetId !== null) {
      const original = db
        .prepare(
          `SELECT media.sha256 AS sha256
           FROM project_assets JOIN media ON media.id = project_assets.media_id
           WHERE project_assets.id = ?`,
        )
        .get(current.assetId) as { sha256: string } | undefined;
      if (original?.sha256 === target.sha256)
        throw new Error('same recording uses ordinary attach');
    }
    const now = stamp();
    const id = randomUUID();
    const directText = suspendDirectText(db, input.manuscriptId, input.assetId);
    db.prepare(
      `INSERT INTO manuscript_source_alignments
         (id, manuscript_id, original_asset_id, offset_ms, revision, created_at, updated_at)
       VALUES (?, ?, ?, 0, 0, ?, ?)`,
    ).run(id, input.manuscriptId, current.assetId, now, now);
    db.prepare(
      `UPDATE manuscripts SET asset_id = ?, lifecycle_generation = lifecycle_generation + 1, updated_at = ?
       WHERE id = ?`,
    ).run(input.assetId, now, input.manuscriptId);
    const manuscript = getManuscript(db, input.manuscriptId);
    const row = rowOf(db, input.manuscriptId);
    if (!manuscript || manuscript.assetId !== input.assetId || !row || row.offset_ms !== 0)
      throw new Error('manuscript source alignment readback failed');
    const alignment = viewOf(row, input.assetId);
    afterBinding(db, directText);
    return {
      alignment,
      manuscript,
      undo: {
        ...alignment,
        lifecycleGeneration: manuscript.lifecycleGeneration,
        ...(directText ? { directText } : {}),
      },
    };
  })();
}

export function saveSourceAlignmentOffset(
  db: Db,
  input: { manuscriptId: string; alignmentId: string; offsetMs: number; expectedRevision: number },
): { alignment: SourceAlignment; changed: boolean; undo: SourceAlignmentUndo } {
  assertInteractions();
  assertOffset(input.offsetMs);
  return db.transaction(() => {
    const { current, row, alignment } = requirePending(
      db,
      input.manuscriptId,
      input.alignmentId,
      input.expectedRevision,
    );
    if (row.offset_ms === input.offsetMs)
      return {
        alignment,
        changed: false,
        undo: { ...alignment, lifecycleGeneration: current.lifecycleGeneration },
      };
    if (row.revision >= Number.MAX_SAFE_INTEGER)
      throw new Error('source alignment revision overflow');
    const now = stamp();
    db.prepare(
      `UPDATE manuscript_source_alignments
       SET offset_ms = ?, revision = revision + 1, updated_at = ?
       WHERE id = ? AND revision = ?`,
    ).run(input.offsetMs, now, row.id, row.revision);
    const next = rowOf(db, input.manuscriptId);
    if (!next || next.offset_ms !== input.offsetMs || next.revision !== row.revision + 1)
      throw new Error('manuscript source alignment readback failed');
    const saved = viewOf(next, current.assetId!);
    return {
      alignment: saved,
      changed: true,
      undo: { ...saved, lifecycleGeneration: current.lifecycleGeneration },
    };
  })();
}

export function cancelSourceAlignment(
  db: Db,
  input: { manuscriptId: string; alignmentId: string; expectedRevision: number },
): { manuscript: Manuscript; alignmentId: string } {
  return db.transaction(() => {
    const { row } = requirePending(
      db,
      input.manuscriptId,
      input.alignmentId,
      input.expectedRevision,
    );
    const now = stamp();
    const before = timedUnits(db, input.manuscriptId);
    db.prepare(
      `UPDATE manuscripts SET asset_id = ?, lifecycle_generation = lifecycle_generation + 1, updated_at = ?
       WHERE id = ?`,
    ).run(row.original_asset_id, now, input.manuscriptId);
    db.prepare('DELETE FROM manuscript_source_alignments WHERE id = ?').run(row.id);
    const manuscript = getManuscript(db, input.manuscriptId);
    const after = timedUnits(db, input.manuscriptId);
    if (
      !manuscript ||
      manuscript.assetId !== row.original_asset_id ||
      rowOf(db, input.manuscriptId) !== undefined ||
      JSON.stringify(after) !== JSON.stringify(before)
    )
      throw new Error('manuscript source alignment readback failed');
    return { manuscript, alignmentId: row.id };
  })();
}
