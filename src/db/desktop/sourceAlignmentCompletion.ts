import { readHistory, manuscriptScope } from './sessionHistory';
import {
  checkDirectText,
  afterBinding,
  restoreDirectText,
  suspendDirectText,
} from './manuscriptDirectText';
import { recipientProjection } from './unitRecipients';
import { treeStillMatches } from './unitEdges';
import { createHash } from 'node:crypto';
import { statSync } from 'node:fs';
import { getManuscript, type Manuscript } from './manuscripts';
import { manuscriptSource } from './manuscriptSource';
import { managedAssetPath } from './projectAssetFiles';
import { getProjectIdentity } from './projectIdentity';
import { manuscriptAudioDuration } from './manuscriptMedia';
import { planSourceAlignment } from './sourceAlignmentPlan';
import { deleteUnitTree, insertRemovedUnit, readRemovedUnit } from './unitSpan';
import {
  assertInteractions,
  audioDurationMs,
  bumpLifecycle,
  projectFolder,
  requirePending,
  rowOf,
  stamp,
  timedPoints,
  writeTimes,
  type Db,
  type SourceAlignmentBackupResult,
  type SourceAlignmentCompleteUndo,
  type SourceAlignmentPreview,
  type SourceAlignmentUntimedItem,
} from './manuscriptSourceAlignment';

function assetFingerprint(db: Db, assetId: string | null, folder?: string): unknown[] | null {
  if (assetId === null) return null;
  const row = db
    .prepare(
      `SELECT a.id AS assetId, a.media_id AS mediaId, a.media_qualification_status AS status,
              a.metadata_revision AS revision, a.lifecycle_generation AS generation,
              a.deleted_at AS deletedAt, m.sha256 AS sha256, m.relpath AS relpath,
              m.duration AS duration
       FROM project_assets a LEFT JOIN media m ON m.id = a.media_id
       WHERE a.id = ?`,
    )
    .get(assetId) as
    | {
        assetId: string;
        mediaId: string | null;
        status: string | null;
        revision: number;
        generation: number;
        deletedAt: string | null;
        sha256: string | null;
        relpath: string | null;
        duration: number | null;
      }
    | undefined;
  if (!row) return [assetId, null];
  let fileStamp: [number, number] | null = null;
  if (folder !== undefined && row.relpath !== null) {
    try {
      const stat = statSync(managedAssetPath(folder, row.relpath));
      fileStamp = [stat.size, Math.trunc(stat.mtimeMs)];
    } catch {
      fileStamp = null;
    }
  }
  return [
    row.assetId,
    row.mediaId,
    row.status,
    row.revision,
    row.generation,
    row.deletedAt,
    row.sha256,
    row.relpath,
    row.duration,
    fileStamp,
  ];
}

function readCompletionSnapshot(
  db: Db,
  input: {
    sessionId?: string | undefined;
    manuscriptId: string;
    alignmentId: string;
    expectedRevision: number;
    excludedUntimedIds?: readonly string[] | undefined;
  },
  folder?: string,
) {
  const { current, row, alignment } = requirePending(
    db,
    input.manuscriptId,
    input.alignmentId,
    input.expectedRevision,
  );
  const projectId = getProjectIdentity(db)?.id ?? null;
  const source = manuscriptSource(db, current.assetId!, folder);
  const durationMs = audioDurationMs(manuscriptAudioDuration(source.assetId, source.duration));
  const layers = db
    .prepare(
      `SELECT id, tier_type AS tierType, parent_id AS parentId, deleted_at AS deletedAt
       FROM layers WHERE manuscript_id = ? ORDER BY id`,
    )
    .all(input.manuscriptId) as Array<{
    id: string;
    tierType: string;
    parentId: string | null;
    deletedAt: string | null;
  }>;
  const units = db
    .prepare(
      `SELECT units.id AS id, units.layer_id AS layerId, units.parent_unit_id AS parentId,
              units.start_ms AS startMs, units.end_ms AS endMs,
              units.source_range_review_required AS review, units.updated_at AS updatedAt,units.speaker_id AS speakerId,${recipientProjection}
       FROM units JOIN layers ON layers.id = units.layer_id
       WHERE layers.manuscript_id = ?
       ORDER BY units.id`,
    )
    .all(input.manuscriptId) as Array<{
    id: string;
    layerId: string;
    parentId: string | null;
    startMs: number | null;
    endMs: number | null;
    review: 0 | 1;
    speakerId: string | null;
    interlocutor_revision: number;
    selection: string;
    updatedAt: string;
  }>;
  const texts = db
    .prepare(
      `SELECT t.unit_id AS unitId, t.id AS id, t.layer_id AS layerId, t.role AS role,
              t.body AS body, t.updated_at AS updatedAt
       FROM unit_texts t
       JOIN units u ON u.id = t.unit_id
       JOIN layers l ON l.id = u.layer_id
       WHERE l.manuscript_id = ?
       ORDER BY t.unit_id, t.layer_id, t.role, t.id`,
    )
    .all(input.manuscriptId) as Array<{
    unitId: string;
    id: string;
    layerId: string;
    role: string;
    body: string;
    updatedAt: string;
  }>;
  const points = timedPoints(db, input.manuscriptId);
  const timeDrafts = db
    .prepare(
      `SELECT d.unit_id AS unitId, d.edge AS edge, d.raw_input AS rawInput,
              d.base_ms AS baseMs, d.issue AS issue
       FROM unit_time_drafts d
       JOIN units u ON u.id = d.unit_id
       JOIN layers l ON l.id = u.layer_id
       WHERE l.manuscript_id = ?
       ORDER BY d.unit_id, d.edge`,
    )
    .all(input.manuscriptId) as Array<{
    unitId: string;
    edge: string;
    rawInput: string;
    baseMs: number | null;
    issue: string | null;
  }>;
  const untimedSet = new Set(
    units.filter((u) => u.startMs === null || u.endMs === null).map((u) => u.id),
  );
  const excludedUntimedIds = [
    ...new Set((input.excludedUntimedIds ?? []).filter((id) => untimedSet.has(id))),
  ].sort();
  const basePlan = planSourceAlignment({
    units,
    points,
    offsetMs: row.offset_ms,
    durationMs,
  });
  const plan = planSourceAlignment({
    units,
    points,
    offsetMs: row.offset_ms,
    durationMs,
    excludedUntimedIds,
  });
  const baseDeleted = new Set(basePlan.deleteUnitIds);
  const primaryText = new Map<string, string>();
  for (const rowText of texts) {
    if (!primaryText.has(rowText.unitId)) primaryText.set(rowText.unitId, rowText.body);
  }
  const untimedUnits: SourceAlignmentUntimedItem[] = units
    .filter((u) => u.startMs === null || u.endMs === null)
    .map((u) => ({
      id: u.id,
      parentId: u.parentId,
      text: primaryText.get(u.id) ?? '',
      deletedByParent: baseDeleted.has(u.id),
    }));
  const canonicalPayload = [
    1,
    input.sessionId ?? null,
    projectId,
    input.manuscriptId,
    current.lifecycleGeneration,
    alignment.id,
    alignment.revision,
    alignment.offsetMs,
    assetFingerprint(db, alignment.originalAssetId, folder),
    assetFingerprint(db, alignment.targetAssetId, folder),
    durationMs,
    layers.map((l) => [l.id, l.tierType, l.parentId, l.deletedAt]),
    units.map((u) => [
      u.id,
      u.layerId,
      u.parentId,
      u.startMs,
      u.endMs,
      u.review,
      u.updatedAt,
      u.speakerId,
      u.interlocutor_revision,
      u.selection,
    ]),
    texts.map((t) => [t.unitId, t.id, t.layerId, t.role, t.body, t.updatedAt]),
    points.map((p) => [p.id, p.layerId, p.timeMs, p.label]),
    timeDrafts.map((d) => [d.unitId, d.edge, d.rawInput, d.baseMs, d.issue]),
    excludedUntimedIds,
  ];
  const previewDigest = createHash('sha256').update(JSON.stringify(canonicalPayload)).digest('hex');
  const preview: SourceAlignmentPreview = {
    previewDigest,
    alignmentId: alignment.id,
    manuscriptId: alignment.manuscriptId,
    revision: alignment.revision,
    offsetMs: alignment.offsetMs,
    durationMs,
    originalAssetId: alignment.originalAssetId,
    targetAssetId: alignment.targetAssetId,
    hasTimeDraft: timeDrafts.length > 0,
    backupRequired: plan.deleteUnitIds.length > 0 || plan.deletePointIds.length > 0,
    plan,
    excludedUntimedIds,
    untimedUnits,
  };
  return { current, row, alignment, units, points, timeDrafts, preview };
}

/** Read-only completion preview with a deterministic digest covering the full manuscript state. */
export function previewSourceAlignmentCompletion(
  db: Db,
  input: {
    sessionId?: string | undefined;
    manuscriptId: string;
    alignmentId: string;
    expectedRevision: number;
    excludedUntimedIds?: readonly string[] | undefined;
  },
  folder?: string,
): SourceAlignmentPreview {
  assertInteractions();
  return readCompletionSnapshot(db, input, folder).preview;
}

function validateBackupResult(
  backup: SourceAlignmentBackupResult | undefined,
  backupRequired: boolean,
  previewDigest: string,
  operationId: string | undefined,
): SourceAlignmentBackupResult {
  if (!backupRequired) {
    if (backup === undefined || backup.state === 'not-required') return { state: 'not-required' };
    if (backup.previewDigest !== previewDigest) throw new Error('source alignment backup is stale');
    if (operationId !== undefined && backup.operationId !== operationId)
      throw new Error('source alignment backup operation mismatch');
    return backup;
  }
  if (backup === undefined || backup.state === 'not-required')
    throw new Error('source alignment deletion requires a backup or waiver');
  if (backup.previewDigest !== previewDigest) throw new Error('source alignment backup is stale');
  if (operationId !== undefined && backup.operationId !== operationId)
    throw new Error('source alignment backup operation mismatch');
  return backup;
}

function liveUnitReviewState(db: Db, manuscriptId: string) {
  return db
    .prepare(
      `SELECT units.id AS id, units.start_ms AS startMs, units.end_ms AS endMs,
              units.source_range_review_required AS review
       FROM units JOIN layers ON layers.id = units.layer_id
       WHERE layers.manuscript_id = ? AND units.start_ms IS NOT NULL
       ORDER BY units.id`,
    )
    .all(manuscriptId) as Array<{ id: string; startMs: number; endMs: number; review: 0 | 1 }>;
}

export function completeSourceAlignment(
  db: Db,
  input: {
    sessionId?: string | undefined;
    operationId?: string | undefined;
    manuscriptId: string;
    alignmentId: string;
    expectedRevision: number;
    excludedUntimedIds?: readonly string[] | undefined;
    confirmedDigest?: string | undefined;
    backup?: SourceAlignmentBackupResult | undefined;
  },
  folder?: string,
): {
  manuscript: Manuscript;
  backup: SourceAlignmentBackupResult;
  undo: SourceAlignmentCompleteUndo;
} {
  assertInteractions();
  return db.transaction(() => {
    const { row, alignment, units, points, timeDrafts, preview } = readCompletionSnapshot(
      db,
      input,
      folder,
    );
    if (timeDrafts.length > 0) throw new Error('manuscript has a time draft');
    if (input.confirmedDigest !== undefined && input.confirmedDigest !== preview.previewDigest)
      throw new Error('source alignment preview is stale');
    const { plan } = preview;
    if (!plan.valid) throw new Error('source alignment plan is invalid');
    if (!plan.confirmable) {
      if (input.confirmedDigest === undefined && (plan.outside > 0 || plan.crossing > 0))
        throw new Error('source alignment completion needs a range decision');
      throw new Error('source alignment has no timed text to confirm');
    }
    if (!plan.fits && input.confirmedDigest === undefined)
      throw new Error('source alignment completion needs a range decision');
    const backup = validateBackupResult(
      input.backup,
      preview.backupRequired,
      preview.previewDigest,
      input.operationId,
    );

    const unitById = new Map(units.map((u) => [u.id, u]));
    const pointById = new Map(points.map((p) => [p.id, p]));
    const deletedUnits = plan.deleteUnitIds.map((id) => readRemovedUnit(db, id, true));
    const deletedPoints = plan.deletePointIds.map((id) => {
      const point = pointById.get(id);
      if (!point) throw new Error('source alignment point is missing');
      return point;
    });

    // A pending alignment can survive session close. Only its live begin frame
    // can prove a former grant. Completion after reopen keeps it revoked.
    const begin =
      input.sessionId === undefined
        ? undefined
        : readHistory()
            .books.get(input.sessionId)
            ?.get(manuscriptScope(input.manuscriptId))
            ?.undo.find(
              ({ edit }) => edit.kind === 'sourceAlignment' && edit.undo.id === alignment.id,
            )?.edit;
    const directText =
      begin?.kind === 'sourceAlignment' ? structuredClone(begin.undo.directText) : undefined;
    checkDirectText(db, directText);
    const priorUnits = plan.mappedUnits.map((mapped) => {
      const original = unitById.get(mapped.id);
      if (!original || original.startMs === null || original.endMs === null)
        throw new Error('source alignment unit is missing');
      return {
        id: original.id,
        startMs: original.startMs,
        endMs: original.endMs,
        review: original.review,
      };
    });
    const nextUnits = plan.mappedUnits.map((mapped) => {
      const original = unitById.get(mapped.id)!;
      const review: 0 | 1 = original.review === 1 || mapped.review ? 1 : 0;
      return { id: mapped.id, startMs: mapped.startMs, endMs: mapped.endMs, review };
    });
    const priorPoints = plan.mappedPoints.map((mapped) => {
      const original = pointById.get(mapped.id);
      if (!original) throw new Error('source alignment point is missing');
      return { id: original.id, timeMs: original.timeMs };
    });
    const nextPoints = plan.mappedPoints.map((mapped) => {
      const original = pointById.get(mapped.id)!;
      return { ...original, timeMs: mapped.timeMs };
    });

    const now = stamp();
    const deletePoint = db.prepare('DELETE FROM points WHERE id = ?');
    for (const pointId of plan.deletePointIds) deletePoint.run(pointId);
    for (const unitId of plan.deleteUnitIds) deleteUnitTree(db, unitId);
    writeTimes(db, nextUnits, nextPoints, now);
    db.prepare('DELETE FROM manuscript_source_alignments WHERE id = ?').run(row.id);
    const lifecycleGeneration = bumpLifecycle(db, input.manuscriptId, now);
    afterBinding(db, directText);

    const manuscript = getManuscript(db, input.manuscriptId);
    const expectedAfter = [...nextUnits].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const expectedPointsAfter = [...plan.mappedPoints].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    const deletedStillPresent =
      plan.deleteUnitIds.some(
        (id) => db.prepare('SELECT 1 FROM units WHERE id = ?').get(id) !== undefined,
      ) ||
      plan.deletePointIds.some(
        (id) => db.prepare('SELECT 1 FROM points WHERE id = ?').get(id) !== undefined,
      );
    if (
      !manuscript ||
      manuscript.assetId !== alignment.targetAssetId ||
      rowOf(db, input.manuscriptId) !== undefined ||
      deletedStillPresent ||
      JSON.stringify(liveUnitReviewState(db, input.manuscriptId)) !==
        JSON.stringify(expectedAfter) ||
      JSON.stringify(livePoints(db, input.manuscriptId)) !== JSON.stringify(expectedPointsAfter)
    )
      throw new Error('manuscript source alignment readback failed');

    return {
      manuscript,
      backup,
      undo: {
        ...(directText ? { directText } : {}),
        alignmentId: alignment.id,
        manuscriptId: alignment.manuscriptId,
        originalAssetId: alignment.originalAssetId,
        targetAssetId: alignment.targetAssetId,
        offsetMs: alignment.offsetMs,
        lifecycleGeneration,
        units: priorUnits,
        mappedUnits: nextUnits,
        points: priorPoints,
        mappedPoints: plan.mappedPoints,
        deletedUnits,
        deletedPoints,
      },
    };
  })();
}

function livePoints(db: Db, manuscriptId: string) {
  return timedPoints(db, manuscriptId).map((point) => ({ id: point.id, timeMs: point.timeMs }));
}

function assertFitsOriginal(
  db: Db,
  originalAssetId: string | null,
  units: Array<{ startMs: number; endMs: number }>,
  points: Array<{ timeMs: number }>,
) {
  if (originalAssetId === null) return;
  const source = manuscriptSource(db, originalAssetId, projectFolder(db));
  const durationMs = audioDurationMs(manuscriptAudioDuration(source.assetId, source.duration));
  const outside =
    units.some((u) => u.startMs < 0 || u.endMs > durationMs) ||
    points.some((p) => p.timeMs < 0 || p.timeMs > durationMs);
  if (outside) throw new Error('source alignment completion needs a range decision');
}

export function undoCompletedSourceAlignment(db: Db, undo: SourceAlignmentCompleteUndo): void {
  db.transaction(() => {
    const current = getManuscript(db, undo.manuscriptId);
    if (
      !current ||
      current.deletedAt !== null ||
      current.assetId !== undo.targetAssetId ||
      current.lifecycleGeneration !== undo.lifecycleGeneration ||
      rowOf(db, undo.manuscriptId) !== undefined
    )
      throw new Error('source alignment undo is stale');
    checkDirectText(db, undo.directText);
    const expectedUnits = [...undo.mappedUnits].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    const expectedPoints = [...undo.mappedPoints].sort((a, b) =>
      a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
    );
    if (
      JSON.stringify(liveUnitReviewState(db, undo.manuscriptId)) !==
        JSON.stringify(expectedUnits) ||
      JSON.stringify(livePoints(db, undo.manuscriptId)) !== JSON.stringify(expectedPoints)
    )
      throw new Error('source alignment undo is stale');

    const storedPoints = timedPoints(db, undo.manuscriptId);
    const priorPoints = undo.points.map((point) => {
      const stored = storedPoints.find((row) => row.id === point.id);
      if (!stored) throw new Error('source alignment undo is stale');
      return { ...stored, timeMs: point.timeMs };
    });
    const restoredTimedUnits = [
      ...undo.units,
      ...undo.deletedUnits.flatMap(({ unit }) =>
        unit.start_ms !== null && unit.end_ms !== null
          ? [{ startMs: unit.start_ms, endMs: unit.end_ms }]
          : [],
      ),
    ];
    const restoredPoints = [
      ...priorPoints,
      ...undo.deletedPoints.map((p) => ({ timeMs: p.timeMs })),
    ];
    assertFitsOriginal(db, undo.originalAssetId, restoredTimedUnits, restoredPoints);

    const now = stamp();
    const clearUnit = db.prepare(
      'UPDATE units SET start_ms = NULL, end_ms = NULL, updated_at = ? WHERE id = ?',
    );
    for (const unit of undo.units) clearUnit.run(now, unit.id);
    const deletePoint = db.prepare('DELETE FROM points WHERE id = ?');
    for (const point of priorPoints) deletePoint.run(point.id);

    for (let i = undo.deletedUnits.length - 1; i >= 0; i -= 1) {
      insertRemovedUnit(db, undo.deletedUnits[i]!);
    }
    const insertPoint = db.prepare(
      `INSERT INTO points (id, layer_id, time_ms, label, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const point of undo.deletedPoints) {
      insertPoint.run(
        point.id,
        point.layerId,
        point.timeMs,
        point.label,
        point.createdAt,
        point.updatedAt,
      );
    }

    const restoreUnit = db.prepare(
      `UPDATE units SET start_ms = ?, end_ms = ?, source_range_review_required = ?, updated_at = ?
       WHERE id = ?`,
    );
    for (const unit of undo.units) {
      restoreUnit.run(unit.startMs, unit.endMs, unit.review, now, unit.id);
    }
    for (const point of priorPoints) {
      insertPoint.run(point.id, point.layerId, point.timeMs, point.label, point.createdAt, now);
    }
    db.prepare(
      `UPDATE manuscripts SET asset_id = ?, lifecycle_generation = lifecycle_generation + 1, updated_at = ?
       WHERE id = ?`,
    ).run(undo.originalAssetId, now, undo.manuscriptId);
    const manuscript = getManuscript(db, undo.manuscriptId);
    if (!manuscript || manuscript.assetId !== undo.originalAssetId)
      throw new Error('source alignment undo readback failed');
    restoreDirectText(db, undo.directText);
  })();
}

export function redoCompletedSourceAlignment(db: Db, undo: SourceAlignmentCompleteUndo): void {
  db.transaction(() => {
    const current = getManuscript(db, undo.manuscriptId);
    if (
      !current ||
      current.deletedAt !== null ||
      current.assetId !== undo.originalAssetId ||
      rowOf(db, undo.manuscriptId) !== undefined
    )
      throw new Error('source alignment redo is stale');
    checkDirectText(db, undo.directText);
    if (undo.directText) suspendDirectText(db, undo.manuscriptId, undo.targetAssetId);
    const expectedPriorUnits = [
      ...undo.units,
      ...undo.deletedUnits.flatMap(({ unit }) =>
        unit.start_ms !== null && unit.end_ms !== null
          ? [
              {
                id: unit.id,
                startMs: unit.start_ms,
                endMs: unit.end_ms,
                review: (unit.source_range_review_required ?? 0) as 0 | 1,
              },
            ]
          : [],
      ),
    ].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    const expectedPriorPoints = [
      ...undo.points,
      ...undo.deletedPoints.map((p) => ({ id: p.id, timeMs: p.timeMs })),
    ].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    if (
      JSON.stringify(liveUnitReviewState(db, undo.manuscriptId)) !==
        JSON.stringify(expectedPriorUnits) ||
      undo.deletedUnits.some((tree) => !treeStillMatches(db, tree)) ||
      JSON.stringify(livePoints(db, undo.manuscriptId)) !== JSON.stringify(expectedPriorPoints)
    )
      throw new Error('source alignment redo is stale');

    const source = manuscriptSource(db, undo.targetAssetId, projectFolder(db));
    const durationMs = audioDurationMs(manuscriptAudioDuration(source.assetId, source.duration));
    const outside =
      undo.mappedUnits.some((u) => u.startMs < 0 || u.endMs > durationMs) ||
      undo.mappedPoints.some((p) => p.timeMs < 0 || p.timeMs > durationMs);
    if (outside) throw new Error('source alignment completion needs a range decision');

    const storedPoints = timedPoints(db, undo.manuscriptId);
    const nextPoints = undo.mappedPoints.map((point) => {
      const stored = storedPoints.find((row) => row.id === point.id);
      if (!stored) throw new Error('source alignment redo is stale');
      return { ...stored, timeMs: point.timeMs };
    });

    const now = stamp();
    const deletePoint = db.prepare('DELETE FROM points WHERE id = ?');
    for (const point of undo.deletedPoints) deletePoint.run(point.id);
    for (const removed of undo.deletedUnits) deleteUnitTree(db, removed.unit.id);
    writeTimes(db, undo.mappedUnits, nextPoints, now);
    db.prepare(
      `UPDATE manuscripts SET asset_id = ?, lifecycle_generation = lifecycle_generation + 1, updated_at = ?
       WHERE id = ?`,
    ).run(undo.targetAssetId, now, undo.manuscriptId);
    const manuscript = getManuscript(db, undo.manuscriptId);
    if (!manuscript || manuscript.assetId !== undo.targetAssetId)
      throw new Error('source alignment redo readback failed');
    afterBinding(db, undo.directText);
  })();
}
