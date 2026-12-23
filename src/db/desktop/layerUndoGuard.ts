import { assertConversionIntegrity } from './conversionSource';
import { assertDefinitionValue, listDefinitions } from './customFields';
import type Database from 'better-sqlite3';
import type { LayerHistoryChange } from './layerHistory';
import { fieldReferenceIds } from './personReferences';

/** Rows outside the layer history snapshot with soft references or cascading deletion. */
export function assertRemovableLayer(
  db: InstanceType<typeof Database>,
  id: string,
  changes: LayerHistoryChange['changes'],
  expected: 'before' | 'after',
) {
  // Replay already matched each captured row by key and content. Equal counts
  // also rule out extra rows that would be lost to cascading text deletes.
  const counts = db
    .prepare(
      `SELECT
      (SELECT count(*) FROM unit_text_language_ranges WHERE layer_id=@id) AS ranges,
      (SELECT count(*) FROM unit_text_language_evidence WHERE layer_id=@id) AS evidence`,
    )
    .get({ id }) as { ranges: number; evidence: number };
  const captured = (table: 'unit_text_language_ranges' | 'unit_text_language_evidence') =>
    changes.filter((c) => c.table === table && c[expected]?.layer_id === id).length;
  if (
    counts.ranges !== captured('unit_text_language_ranges') ||
    counts.evidence !== captured('unit_text_language_evidence')
  )
    throw Error('layer undo is stale');
  if (
    db
      .prepare(
        `WITH texts AS (SELECT id FROM unit_texts WHERE layer_id=@id)
 SELECT 1 FROM notes WHERE layer_id=@id OR unit_text_id IN texts
 UNION ALL SELECT 1 FROM unit_text_audios WHERE unit_text_id IN texts
 UNION ALL SELECT 1 FROM unit_text_drafts WHERE layer_id=@id
 UNION ALL SELECT 1 FROM (${fieldReferenceIds}) WHERE id=@id OR id IN texts
 LIMIT 1`,
      )
      .get({ id }) !== undefined
  )
    throw Error('layer undo is stale');
}

export function assertRestoredConversion(db: InstanceType<typeof Database>, id: string) {
  assertConversionIntegrity(db);
  const fields = listDefinitions(db).filter((d) => d.targetType === 'layer' && d.required);
  const values = db
    .prepare(
      "SELECT definition_id,value_json FROM custom_field_values WHERE target_type='layer' AND target_id=?",
    )
    .all(id) as { definition_id: string; value_json: string }[];
  if (values.length !== fields.length) throw Error('layer fields changed');
  for (const field of fields) {
    const entry = values.find((v) => v.definition_id === field.id);
    if (!entry) throw Error('layer field changed');
    assertDefinitionValue(
      db,
      field,
      field.options.map((o) => o.id),
      JSON.parse(entry.value_json),
    );
  }
}
