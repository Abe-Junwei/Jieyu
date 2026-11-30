import type Database from 'better-sqlite3';
type Db = InstanceType<typeof Database>;

/** Reserve temporary positive keys above the complete layer, including already parked rows. */
export function temporaryOrder(db: Db, layerId: string, count = 1): number {
  const { maximum } = db
    .prepare('SELECT COALESCE(MAX(sort_order), -1) AS maximum FROM units WHERE layer_id = ?')
    .get(layerId) as { maximum: number };
  if (
    !Number.isSafeInteger(maximum) ||
    !Number.isSafeInteger(count) ||
    count < 1 ||
    maximum > Number.MAX_SAFE_INTEGER - count
  )
    throw new Error('unit order capacity exceeded');
  return maximum + 1;
}

/** Reorder complete layer IDs only; moving an aligned anchor is the caller's domain decision. */
export function writeUnitOrder(
  db: Db,
  layerId: string,
  ids: readonly string[],
  orders: readonly number[] = ids.map((_, i) => i),
): void {
  const rows = db
    .prepare('SELECT id FROM units WHERE layer_id = ? ORDER BY sort_order, id')
    .all(layerId) as { id: string }[];
  const idSet = new Set(ids);
  if (
    rows.length !== ids.length ||
    idSet.size !== ids.length ||
    rows.some((row) => !idSet.has(row.id))
  )
    throw new Error('unit order is stale');
  if (
    orders.length !== ids.length ||
    new Set(orders).size !== orders.length ||
    orders.some((n) => !Number.isSafeInteger(n) || n < 0)
  )
    throw new Error('invalid unit order');
  if (ids.length === 0) return;
  const start = Math.max(
    temporaryOrder(db, layerId, ids.length),
    orders.reduce((maximum, value) => Math.max(maximum, value), -1) + 1,
  );
  if (!Number.isSafeInteger(start + ids.length)) throw new Error('unit order capacity exceeded');
  const update = db.prepare('UPDATE units SET sort_order = ? WHERE id = ? AND layer_id = ?');
  ids.forEach((id, i) => update.run(start + i, id, layerId));
  ids.forEach((id, i) => update.run(orders[i], id, layerId));
}
