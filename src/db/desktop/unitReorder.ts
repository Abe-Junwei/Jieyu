import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { layerOrder } from './unitUntimedCreate';
import { writeUnitOrder } from './unitOrder';
import { readStoredUnit, type Unit } from './units';
type Db = InstanceType<typeof Database>;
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
function anchors(rows: Unit[], id: string): string {
  const at = rows.findIndex((row) => row.id === id);
  const left =
    rows
      .slice(0, at)
      .reverse()
      .find((row) => row.startMs !== null)?.id ?? null;
  const right = rows.slice(at + 1).find((row) => row.startMs !== null)?.id ?? null;
  return JSON.stringify([left, right]);
}
export function reorderPreview(db: Db, input: UnitReorderInput) {
  if (input.unitIds.length === 0 || new Set(input.unitIds).size !== input.unitIds.length)
    throw new Error('invalid reorder selection');
  const first = readStoredUnit(db, input.unitIds[0]!);
  if (!first) throw new Error('unit is missing');
  const before = layerOrder(db, first.layerId);
  const rows = before.map((row) => readStoredUnit(db, row.id)!);
  const chosen = new Set(input.unitIds);
  const selected = rows.filter((row) => chosen.has(row.id));
  if (
    selected.length !== chosen.size ||
    selected.some(
      (row) =>
        row.parentUnitId !== first.parentUnitId || row.startMs !== null || row.endMs !== null,
    )
  )
    throw new Error('reorder needs untimed units in the same layer and parent');
  const indices = rows.flatMap((row, i) => (chosen.has(row.id) ? [i] : []));
  if (indices.at(-1)! - indices[0]! + 1 !== indices.length)
    throw new Error('reorder selection must be contiguous');
  const remaining = rows.filter((row) => !chosen.has(row.id));
  if (input.afterId !== null && chosen.has(input.afterId))
    return {
      layerId: first.layerId,
      before,
      after: before,
      baseline: content(db, first.layerId) + JSON.stringify(before),
    };
  const target = input.afterId === null ? null : remaining.find((row) => row.id === input.afterId);
  if (input.afterId !== null && !target) throw new Error('reorder target is missing');
  const seam = target ? remaining.indexOf(target) + 1 : 0;
  const neighbor = target ?? remaining[0];
  if (neighbor && neighbor.parentUnitId !== first.parentUnitId)
    throw new Error('reorder crosses parent');
  const afterRows = [...remaining.slice(0, seam), ...selected, ...remaining.slice(seam)];
  if (anchors(rows, selected[0]!.id) !== anchors(afterRows, selected[0]!.id))
    throw new Error('reorder crosses aligned anchor');
  return {
    layerId: first.layerId,
    before,
    after: afterRows.map((row, i) => ({ id: row.id, sort_order: before[i]!.sort_order })),
    baseline: content(db, first.layerId) + JSON.stringify(before),
  };
}
export function reorderUnits(
  db: Db,
  input: UnitReorderInput,
): { units: Unit[]; undo: UnitReorderUndo | null } {
  return db.transaction(() => {
    const preview = reorderPreview(db, input);
    if (input.baseline !== undefined && input.baseline !== preview.baseline)
      throw new Error('reorder preview is stale');
    if (JSON.stringify(preview.before) === JSON.stringify(preview.after))
      return { units: [], undo: null };
    writeUnitOrder(
      db,
      preview.layerId,
      preview.after.map((row) => row.id),
      preview.after.map((row) => row.sort_order),
    );
    const { manuscriptId } = db
      .prepare('SELECT manuscript_id AS manuscriptId FROM layers WHERE id = ?')
      .get(preview.layerId) as { manuscriptId: string };
    return {
      units: input.unitIds.map((id) => readStoredUnit(db, id)!),
      undo: {
        manuscriptId,
        layerId: preview.layerId,
        before: preview.before,
        after: preview.after,
        fingerprint: content(db, preview.layerId),
      },
    };
  })();
}
export function replayReorder(db: Db, undo: UnitReorderUndo, redo: boolean): Unit[] {
  return db.transaction(() => {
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
