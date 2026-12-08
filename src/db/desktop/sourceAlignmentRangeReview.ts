import { assertInteractions, stamp, type Db } from './manuscriptSourceAlignment';

export interface SourceAlignmentReviewUndo {
  manuscriptId: string;
  unitId: string;
  before: 0 | 1;
}

/** Explicitly clears the range-review marker on one unit without touching self_certainty or times. */
export function clearUnitSourceRangeReview(
  db: Db,
  unitId: string,
): { unitId: string; manuscriptId: string; cleared: boolean; undo: SourceAlignmentReviewUndo } {
  assertInteractions();
  return db.transaction(() => {
    const row = db
      .prepare(
        `SELECT u.id AS unitId, l.manuscript_id AS manuscriptId,
                u.source_range_review_required AS review
         FROM units u JOIN layers l ON l.id = u.layer_id
         WHERE u.id = ?`,
      )
      .get(unitId) as { unitId: string; manuscriptId: string; review: 0 | 1 } | undefined;
    if (!row) throw new Error('unit is missing');
    if (row.review === 0) {
      return {
        unitId: row.unitId,
        manuscriptId: row.manuscriptId,
        cleared: false,
        undo: { manuscriptId: row.manuscriptId, unitId: row.unitId, before: 0 as const },
      };
    }
    const now = stamp();
    db.prepare(
      'UPDATE units SET source_range_review_required = 0, updated_at = ? WHERE id = ?',
    ).run(now, unitId);
    const after = db
      .prepare('SELECT source_range_review_required AS review FROM units WHERE id = ?')
      .get(unitId) as { review: number } | undefined;
    if (!after || after.review !== 0) throw new Error('unit range review readback failed');
    return {
      unitId: row.unitId,
      manuscriptId: row.manuscriptId,
      cleared: true,
      undo: { manuscriptId: row.manuscriptId, unitId: row.unitId, before: 1 as const },
    };
  })();
}

export function undoClearUnitSourceRangeReview(db: Db, undo: SourceAlignmentReviewUndo): void {
  db.transaction(() => {
    const row = db
      .prepare('SELECT source_range_review_required AS review FROM units WHERE id = ?')
      .get(undo.unitId) as { review: number } | undefined;
    if (!row || row.review !== 0) throw new Error('unit range review undo is stale');
    db.prepare(
      'UPDATE units SET source_range_review_required = ?, updated_at = ? WHERE id = ?',
    ).run(undo.before, stamp(), undo.unitId);
  })();
}

export function redoClearUnitSourceRangeReview(db: Db, undo: SourceAlignmentReviewUndo): void {
  db.transaction(() => {
    const row = db
      .prepare('SELECT source_range_review_required AS review FROM units WHERE id = ?')
      .get(undo.unitId) as { review: number } | undefined;
    if (!row || row.review !== undo.before) throw new Error('unit range review redo is stale');
    db.prepare(
      'UPDATE units SET source_range_review_required = 0, updated_at = ? WHERE id = ?',
    ).run(stamp(), undo.unitId);
  })();
}
