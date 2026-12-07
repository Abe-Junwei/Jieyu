import { rejectPendingLayerEdit } from './sourceAlignmentGuard';
import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { layerOrder } from './unitUntimedCreate';
import { writeUnitOrder } from './unitOrder';
import { readStoredUnit, type Unit } from './units';
type Db = InstanceType<typeof Database>;
/** Compatibility wire payload for previously committed reorder receipts. */
export interface UnitReorderInput {
  unitIds: string[];
  afterId: string | null;
  baseline?: string;
}
export interface UnitReorderUndo {
  manuscriptId: string;
  layerId: string;
  before: { id: string; sort_order: number }[];
  after: { id: string; sort_order: number }[];
  fingerprint: string;
}
function content(db: Db, layerId: string): string {
  const rows = db
    .prepare(
      'SELECT id,parent_unit_id,speaker_id,start_ms,end_ms FROM units WHERE layer_id = ? ORDER BY id',
    )
    .all(layerId);
  return createHash('sha256').update(JSON.stringify(rows)).digest('hex');
}
/** Compatibility for undo/redo frames created before paragraph reordering was removed. */
export function replayReorder(db: Db, undo: UnitReorderUndo, redo: boolean): Unit[] {
  return db.transaction(() => {
    rejectPendingLayerEdit(db, undo.layerId);
    const expected = redo ? undo.before : undo.after;
    if (
      JSON.stringify(layerOrder(db, undo.layerId)) !== JSON.stringify(expected) ||
      content(db, undo.layerId) !== undo.fingerprint
    )
      throw new Error('reorder undo is stale');
    const order = redo ? undo.after : undo.before;
    writeUnitOrder(
      db,
      undo.layerId,
      order.map((row) => row.id),
      order.map((row) => row.sort_order),
    );
    return order.map((row) => readStoredUnit(db, row.id)!);
  })();
}
