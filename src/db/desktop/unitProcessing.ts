import type Database from 'better-sqlite3';
import { readStoredUnit, setUnitSkipProcessing } from './units';
import { resolveUnitTextContext } from './unitTextLayers';

type SqliteDatabase = InstanceType<typeof Database>;

export interface ProcessingUndo {
  manuscriptId: string;
  layerId: string;
  skip: boolean;
  units: { id: string; skip: boolean }[];
}

/** Validate the complete set before writing; a no-op must not consume an undo step. */
export function setUnitsProcessing(
  db: SqliteDatabase,
  input: { unitIds: readonly string[]; skip: boolean },
) {
  return db.transaction(() => {
    if (input.unitIds.length === 0 || new Set(input.unitIds).size !== input.unitIds.length) {
      throw new Error('processing targets are empty or repeated');
    }
    const before = input.unitIds.map((id) => {
      const unit = readStoredUnit(db, id);
      if (!unit) throw new Error('unit is missing');
      resolveUnitTextContext(db, id);
      return unit;
    });
    const layerId = before[0]!.layerId;
    if (before.some((unit) => unit.layerId !== layerId)) {
      throw new Error('processing targets must share a layer');
    }
    const layer = db
      .prepare('SELECT manuscript_id FROM layers WHERE id = ? AND deleted_at IS NULL')
      .get(layerId) as { manuscript_id: string } | undefined;
    if (!layer) throw new Error('layer is missing');
    const changed = before.filter((unit) => unit.skipProcessing !== input.skip);
    const units = before.map((unit) =>
      unit.skipProcessing === input.skip
        ? unit
        : setUnitSkipProcessing(db, { unitId: unit.id, skip: input.skip }),
    );
    const undo: ProcessingUndo | null =
      changed.length === 0
        ? null
        : {
            manuscriptId: layer.manuscript_id,
            layerId,
            skip: input.skip,
            units: changed.map((unit) => ({ id: unit.id, skip: unit.skipProcessing })),
          };
    return { units, undo };
  })();
}

export function replayProcessing(db: SqliteDatabase, undo: ProcessingUndo, redo: boolean) {
  return db.transaction(() => {
    for (const row of undo.units) {
      const unit = readStoredUnit(db, row.id);
      const layer =
        unit &&
        (db
          .prepare('SELECT manuscript_id FROM layers WHERE id = ? AND deleted_at IS NULL')
          .get(unit.layerId) as { manuscript_id: string } | undefined);
      if (
        !unit ||
        unit.layerId !== undo.layerId ||
        layer?.manuscript_id !== undo.manuscriptId ||
        unit.skipProcessing !== (redo ? row.skip : undo.skip)
      ) {
        throw new Error('unit processing undo is stale');
      }
    }
    return undo.units.map((row) =>
      setUnitSkipProcessing(db, {
        unitId: row.id,
        skip: redo ? undo.skip : row.skip,
      }),
    );
  })();
}
