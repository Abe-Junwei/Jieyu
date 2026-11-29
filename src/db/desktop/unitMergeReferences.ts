import type Database from 'better-sqlite3';
type SqliteDatabase = InstanceType<typeof Database>;

export interface MovedRef {
  definitionId: string;
  targetType: string;
  targetId: string;
  valueJson: string;
  nextJson: string;
  updatedAt: string;
}

export function mergedFields(
  db: SqliteDatabase,
  sourceIds: readonly string[],
  newId: string,
): Record<string, unknown> {
  const from = new Set(sourceIds);
  const merged: Record<string, unknown> = {};
  for (const sourceId of sourceIds) {
    for (const [id, value] of Object.entries(retargetFields(fieldMap(db, sourceId), from, newId))) {
      if (merged[id] !== undefined && JSON.stringify(merged[id]) !== JSON.stringify(value))
        throw new Error('custom fields differ');
      merged[id] = value;
    }
  }
  return merged;
}

function retargetFields(
  fields: Record<string, unknown>,
  from: ReadonlySet<string>,
  to: string,
): Record<string, unknown> {
  const next: Record<string, unknown> = {};
  for (const [id, value] of Object.entries(fields)) next[id] = retargetValue(value, from, to);
  return next;
}

function retargetValue(value: unknown, from: ReadonlySet<string>, to: string): unknown {
  if (Array.isArray(value)) return value.map((item) => retargetValue(item, from, to));
  if (typeof value !== 'object' || value === null) return value;
  const record = { ...(value as Record<string, unknown>) };
  let changed = false;
  if (
    record.targetType === 'unit' &&
    typeof record.targetId === 'string' &&
    from.has(record.targetId)
  ) {
    record.targetId = to;
    changed = true;
  }
  if (typeof record.unitId === 'string' && from.has(record.unitId)) {
    record.unitId = to;
    changed = true;
  }
  return changed ? record : value;
}

export function retargetInbound(
  db: SqliteDatabase,
  sourceIds: readonly string[],
  newId: string,
): MovedRef[] {
  const from = new Set(sourceIds);
  const rows = db
    .prepare(
      `SELECT definition_id, target_type, target_id, value_json, updated_at
       FROM custom_field_values ORDER BY definition_id, target_type, target_id`,
    )
    .all() as {
    definition_id: string;
    target_type: string;
    target_id: string;
    value_json: string;
    updated_at: string;
  }[];
  const update = db.prepare(
    `UPDATE custom_field_values SET value_json = ?
     WHERE definition_id = ? AND target_type = ? AND target_id = ?`,
  );
  const moved: MovedRef[] = [];
  for (const row of rows) {
    if (row.target_type === 'unit' && from.has(row.target_id)) continue;
    const value = JSON.parse(row.value_json) as unknown;
    const next = retargetValue(value, from, newId);
    const nextJson = JSON.stringify(next);
    if (nextJson === JSON.stringify(value)) continue;
    moved.push({
      definitionId: row.definition_id,
      targetType: row.target_type,
      targetId: row.target_id,
      valueJson: row.value_json,
      nextJson,
      updatedAt: row.updated_at,
    });
    update.run(nextJson, row.definition_id, row.target_type, row.target_id);
  }
  return moved;
}

export function refsIntact(db: SqliteDatabase, refs: readonly MovedRef[]): boolean {
  const read = db.prepare(
    `SELECT value_json FROM custom_field_values
     WHERE definition_id = ? AND target_type = ? AND target_id = ?`,
  );
  return refs.every((ref) => {
    const row = read.get(ref.definitionId, ref.targetType, ref.targetId) as
      { value_json: string } | undefined;
    return row?.value_json === ref.nextJson;
  });
}

export function fieldMap(db: SqliteDatabase, unitId: string): Record<string, unknown> {
  const rows = db
    .prepare(
      `SELECT definition_id, value_json FROM custom_field_values
       WHERE target_type = 'unit' AND target_id = ? ORDER BY definition_id`,
    )
    .all(unitId) as { definition_id: string; value_json: string }[];
  const fields: Record<string, unknown> = {};
  for (const row of rows) fields[row.definition_id] = JSON.parse(row.value_json) as unknown;
  return fields;
}
