import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { readUnitTextBody, resolveUnitTextContext } from './unitTextLayers';
import { readStoredUnit, type UnitSelfCertainty } from './units';
import { textAudioCount } from './unitTextAudios';
import { hasUnitTextMetadata } from './unitTextLayers';
type SqliteDatabase = InstanceType<typeof Database>;
interface Cell {
  body: string;
  unitId: string;
  textId: string | null;
  value: UnitSelfCertainty | null;
}
export interface CertaintyUndo {
  manuscriptId: string;
  textLayerId: string;
  before: Cell[];
  after: Cell[];
}
function cells(db: SqliteDatabase, unitIds: readonly string[], textLayerId: string): Cell[] {
  if (unitIds.length === 0 || new Set(unitIds).size !== unitIds.length)
    throw new Error('invalid certainty targets');
  let host: string | undefined;
  return unitIds.map((unitId) => {
    const context = resolveUnitTextContext(db, unitId, textLayerId);
    if (host !== undefined && host !== context.unitLayerId)
      throw new Error('certainty targets must share a layer');
    if (context.role !== 'transcription' && context.role !== 'translation')
      throw new Error('certainty requires a text layer');
    host = context.unitLayerId;
    const text = readUnitTextBody(db, context);
    return { unitId, textId: text.id, value: text.selfCertainty, body: text.body };
  });
}
function write(db: SqliteDatabase, cell: Cell, textLayerId: string): void {
  const context = resolveUnitTextContext(db, cell.unitId, textLayerId);
  const existing = readUnitTextBody(db, context);
  if (existing.id === null) {
    if (cell.textId === null) return;
    db.prepare(
      `INSERT INTO unit_texts (id, unit_id, layer_id, role, body, self_certainty, updated_at) VALUES (?, ?, ?, ?, '', ?, ?)`,
    ).run(
      cell.textId,
      cell.unitId,
      textLayerId,
      context.role,
      cell.value,
      new Date().toISOString(),
    );
  } else {
    db.prepare('UPDATE unit_texts SET self_certainty = ?, updated_at = ? WHERE id = ?').run(
      cell.value,
      new Date().toISOString(),
      existing.id,
    );
    if (
      cell.textId === null &&
      existing.body === '' &&
      textAudioCount(db, existing.id) === 0 &&
      !hasUnitTextMetadata(db, existing.id)
    )
      db.prepare('DELETE FROM unit_texts WHERE id = ?').run(existing.id);
  }
}
export function setUnitCertainty(
  db: SqliteDatabase,
  input: { unitIds: string[]; textLayerId: string; value: UnitSelfCertainty | null },
) {
  return db.transaction(() => {
    const before = cells(db, input.unitIds, input.textLayerId);
    const after = before.map((cell) => ({
      ...cell,
      textId:
        input.value === null &&
        cell.body === '' &&
        cell.textId !== null &&
        textAudioCount(db, cell.textId) === 0 &&
        !hasUnitTextMetadata(db, cell.textId)
          ? null
          : (cell.textId ?? (input.value === null ? null : randomUUID())),
      value: input.value,
    }));
    const changed = before.some((cell, index) => cell.value !== after[index]!.value);
    if (changed) after.forEach((cell) => write(db, cell, input.textLayerId));
    const manuscriptId = resolveUnitTextContext(
      db,
      input.unitIds[0]!,
      input.textLayerId,
    ).manuscriptId;
    return {
      units: input.unitIds.map((id) => readStoredUnit(db, id, input.textLayerId)!),
      undo: changed
        ? ({ manuscriptId, textLayerId: input.textLayerId, before, after } satisfies CertaintyUndo)
        : null,
    };
  })();
}
export function replayCertainty(db: SqliteDatabase, undo: CertaintyUndo, redo: boolean) {
  return db.transaction(() => {
    const expected = redo ? undo.before : undo.after;
    const actual = cells(
      db,
      expected.map((cell) => cell.unitId),
      undo.textLayerId,
    );
    if (JSON.stringify(actual) !== JSON.stringify(expected))
      throw new Error('certainty undo is stale');
    (redo ? undo.after : undo.before).forEach((cell) => write(db, cell, undo.textLayerId));
    return expected.map((cell) => readStoredUnit(db, cell.unitId, undo.textLayerId)!);
  })();
}
