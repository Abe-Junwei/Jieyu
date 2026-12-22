import type Database from 'better-sqlite3';
import { fieldReferenceIds } from './personReferences';

// Polymorphic field targets have no FK. Remove owned values inside the purge
// transaction before testing incoming references so internal links do not pin the layer.
export function purgeLayerFields(db: InstanceType<typeof Database>, members: string) {
  const owned = `WITH selected(id) AS (SELECT value FROM json_each(?)),
 owned_units AS (SELECT id FROM units WHERE layer_id IN selected),
 owned_notes AS (SELECT id FROM notes WHERE layer_id IN selected OR unit_id IN owned_units)`;
  db.prepare(
    `${owned} DELETE FROM custom_field_values
 WHERE (target_type='layer' AND target_id IN selected)
 OR (target_type='unit' AND target_id IN owned_units)
 OR (target_type='note' AND target_id IN owned_notes)`,
  ).run(members);
  if (
    db
      .prepare(
        `${owned} SELECT 1 FROM (${fieldReferenceIds})
 WHERE id IN selected OR id IN owned_units OR id IN owned_notes LIMIT 1`,
      )
      .get(members) !== undefined
  )
    throw Error('layer is referenced by custom fields');
}
