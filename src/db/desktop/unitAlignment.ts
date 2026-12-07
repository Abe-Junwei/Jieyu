import { rejectPendingUnitEdit } from './sourceAlignmentGuard';
import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { unitTreeTimes } from './unitTimeTree';
import { readStoredUnit, type Unit } from './units';
type Db = InstanceType<typeof Database>;
export interface TimeRow {
  id: string;
  layerId: string;
  parentId: string | null;
  startMs: number | null;
  endMs: number | null;
  text: string;
  layerName: Record<string, string>;
}
export interface ClearAlignmentUndo {
  manuscriptId: string;
  unitId: string;
  before: TimeRow[];
  after: string;
}
function material(db: Db, unitId: string): TimeRow[] {
  const root = readStoredUnit(db, unitId);
  if (!root) throw new Error('unit is missing');
  const rows = unitTreeTimes(db, [unitId]);
  const owner = db
    .prepare('SELECT manuscript_id AS id FROM layers WHERE id = ?')
    .get(root.layerId) as { id: string };
  const foreign = db
    .prepare(
      'SELECT 1 FROM units u JOIN layers l ON l.id=u.layer_id WHERE u.id IN (SELECT value FROM json_each(?)) AND l.manuscript_id <> ? LIMIT 1',
    )
    .get(JSON.stringify(rows.map((row) => row.id)), owner.id);
  if (foreign !== undefined) throw new Error('unit descendant is outside manuscript');
  return rows;
}
function digest(rows: TimeRow[]): string {
  return createHash('sha256')
    .update(
      JSON.stringify(
        rows.map((row) => [row.id, row.layerId, row.parentId, row.startMs, row.endMs, row.text]),
      ),
    )
    .digest('hex');
}
export function clearAlignmentPreview(db: Db, unitId: string) {
  return db.transaction(() => {
    const rows = material(db, unitId);
    const timed = rows.filter((row) => row.startMs !== null || row.endMs !== null);
    return { baseline: digest(rows), rows: timed };
  })();
}
export function clearAlignment(
  db: Db,
  unitId: string,
  baseline: string,
): { units: Unit[]; undo: ClearAlignmentUndo | null } {
  return db.transaction(() => {
    rejectPendingUnitEdit(db, unitId);
    const before = material(db, unitId);
    if (digest(before) !== baseline) throw new Error('alignment preview is stale');
    if (!before.some((row) => row.startMs !== null || row.endMs !== null))
      return { units: [], undo: null };
    const manuscript = db
      .prepare('SELECT manuscript_id AS id FROM layers WHERE id = ?')
      .get(before[0]!.layerId) as { id: string };
    const clear = db.prepare(
      'UPDATE units SET start_ms = NULL, end_ms = NULL, updated_at = ? WHERE id = ?',
    );
    const now = new Date().toISOString();
    for (const row of before) {
      if (
        db.prepare('SELECT 1 FROM unit_time_drafts WHERE unit_id = ? LIMIT 1').get(row.id) !==
        undefined
      )
        throw new Error('unit has a time draft');
      clear.run(now, row.id);
    }
    db.prepare(
      'UPDATE manuscripts SET generation = generation + 1, updated_at = ? WHERE id = ?',
    ).run(now, manuscript.id);
    const after = material(db, unitId);
    if (after.some((row) => row.startMs !== null || row.endMs !== null))
      throw new Error('alignment clear readback failed');
    return {
      units: after.map((row) => readStoredUnit(db, row.id)!),
      undo: { manuscriptId: manuscript.id, unitId, before, after: digest(after) },
    };
  })();
}
export function replayClearAlignment(db: Db, undo: ClearAlignmentUndo, redo: boolean): Unit[] {
  return db.transaction(() => {
    const current = material(db, undo.unitId);
    if (digest(current) !== (redo ? digest(undo.before) : undo.after))
      throw new Error('alignment undo is stale');
    // Parents precede descendants when restoring timed containment.
    const update = db.prepare(
      'UPDATE units SET start_ms = ?, end_ms = ?, updated_at = ? WHERE id = ?',
    );
    const now = new Date().toISOString();
    const pending = new Map(undo.before.map((row) => [row.id, row]));
    while (pending.size > 0) {
      const ready = [...pending.values()].filter(
        (row) => row.parentId === null || !pending.has(row.parentId),
      );
      if (ready.length === 0) throw new Error('unit parent cycle');
      for (const row of ready) {
        update.run(redo ? null : row.startMs, redo ? null : row.endMs, now, row.id);
        pending.delete(row.id);
      }
    }
    db.prepare(
      'UPDATE manuscripts SET generation = generation + 1, updated_at = ? WHERE id = ?',
    ).run(now, undo.manuscriptId);
    const after = material(db, undo.unitId);
    if (digest(after) !== (redo ? undo.after : digest(undo.before)))
      throw new Error('alignment replay readback failed');
    return after.map((row) => readStoredUnit(db, row.id)!);
  })();
}
