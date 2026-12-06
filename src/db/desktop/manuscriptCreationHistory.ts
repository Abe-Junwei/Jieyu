import type Database from 'better-sqlite3';
import { editDigest } from './editReceipts';
import { deleteManuscript, restoreManuscript } from './manuscripts';

type SqliteDatabase = InstanceType<typeof Database>;
export interface ManuscriptCreationUndo {
  manuscriptId: string;
  fingerprint: string;
  lifecycleGeneration: number;
}
function material(db: SqliteDatabase, id: string) {
  const row = db.prepare('SELECT * FROM manuscripts WHERE id=?').get(id) as
    Record<string, unknown> | undefined;
  if (!row) throw new Error('manuscript creation undo is stale');
  const {
    deleted_at: _deleted,
    retain_until: _retain,
    reminder_shown_at: _reminder,
    lifecycle_generation: _lifecycle,
    metadata_revision: _metadataRevision,
    generation: _generation,
    updated_at: _updated,
    ...manuscript
  } = row;
  const layers = db.prepare('SELECT * FROM layers WHERE manuscript_id=? ORDER BY id').all(id);
  const ownedLayers = 'SELECT id FROM layers WHERE manuscript_id=?';
  const units = db
    .prepare(`SELECT id FROM units WHERE layer_id IN (${ownedLayers}) LIMIT 1`)
    .get(id);
  const notes = db.prepare('SELECT id FROM notes WHERE manuscript_id=? LIMIT 1').get(id);
  const runs = db.prepare('SELECT id FROM model_runs WHERE manuscript_id=? LIMIT 1').get(id);
  if (units !== undefined || notes !== undefined || runs !== undefined)
    throw new Error('manuscript creation undo is stale');
  const links = db
    .prepare(
      `SELECT * FROM layer_links WHERE layer_id IN (${ownedLayers}) OR host_layer_id IN (${ownedLayers}) ORDER BY id`,
    )
    .all(id, id);
  const values = db
    .prepare(
      `SELECT definition_id,target_type,target_id,value_json FROM custom_field_values WHERE (target_type='manuscript' AND target_id=?) OR (target_type='layer' AND target_id IN (${ownedLayers})) ORDER BY definition_id,target_type,target_id`,
    )
    .all(id, id);
  const languageLists = {
    manuscript: db
      .prepare('SELECT * FROM manuscript_languages WHERE manuscript_id=? ORDER BY role,sort_order')
      .all(id),
    layers: db
      .prepare(
        `SELECT * FROM layer_languages WHERE layer_id IN (${ownedLayers}) ORDER BY layer_id,sort_order`,
      )
      .all(id),
  };
  const media =
    row.asset_id === null
      ? null
      : db
          .prepare(
            'SELECT a.*,m.sha256,m.duration FROM project_assets a JOIN media m ON m.id=a.media_id WHERE a.id=?',
          )
          .get(row.asset_id);
  return {
    row,
    fingerprint: editDigest('manuscriptCreation', {
      manuscript,
      layers,
      links,
      values,
      languageLists,
      media,
    }),
  };
}
export function captureManuscriptCreation(db: SqliteDatabase, id: string): ManuscriptCreationUndo {
  const initial = material(db, id);
  return {
    manuscriptId: id,
    fingerprint: initial.fingerprint,
    lifecycleGeneration: Number(initial.row.lifecycle_generation),
  };
}
export function replayManuscriptCreation(
  db: SqliteDatabase,
  undo: ManuscriptCreationUndo,
  forward: boolean,
): void {
  const current = material(db, undo.manuscriptId);
  if (
    current.fingerprint !== undo.fingerprint ||
    current.row.lifecycle_generation !== undo.lifecycleGeneration ||
    (forward ? current.row.deleted_at === null : current.row.deleted_at !== null)
  )
    throw new Error('manuscript creation undo is stale');
  const next = forward
    ? restoreManuscript(db, undo.manuscriptId)
    : deleteManuscript(db, undo.manuscriptId);
  undo.lifecycleGeneration = next.lifecycleGeneration;
}
