import type Database from 'better-sqlite3';

type Db = InstanceType<typeof Database>;

/** Pending rows are a source binding, not a finished alignment. Callers must not treat formal times as the new file. */
export function pendingSourceAlignment(db: Db, manuscriptId: string): { id: string } | undefined {
  return db
    .prepare('SELECT id FROM manuscript_source_alignments WHERE manuscript_id = ?')
    .get(manuscriptId) as { id: string } | undefined;
}

export function rejectPendingSourceEdit(db: Db, manuscriptId: string): void {
  if (pendingSourceAlignment(db, manuscriptId) !== undefined)
    throw new Error('manuscript source alignment is pending');
}

export function rejectPendingLayerEdit(db: Db, layerId: string): void {
  const row = db.prepare('SELECT manuscript_id AS id FROM layers WHERE id = ?').get(layerId) as
    { id: string } | undefined;
  if (row) rejectPendingSourceEdit(db, row.id);
}

export function rejectPendingUnitEdit(db: Db, unitId: string): void {
  const row = db
    .prepare(
      `SELECT layers.manuscript_id AS id
       FROM units JOIN layers ON layers.id = units.layer_id
       WHERE units.id = ?`,
    )
    .get(unitId) as { id: string } | undefined;
  if (row) rejectPendingSourceEdit(db, row.id);
}
