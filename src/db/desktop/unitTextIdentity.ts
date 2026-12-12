import { createHash, randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { rejectDisabledUnitEdit } from './sourceAlignmentGuard';
import { readUnitTextBody, resolveUnitTextContext } from './unitTextLayers';

type SqliteDatabase = InstanceType<typeof Database>;

/** Persisted facts, deliberately not foreign keys to the current text. */
export interface UnitTextBasis {
  baseBody: string;
  baseTextId: string;
  baseFormRevision: number;
  baseLayerLanguageBasis: string;
  baseRole: string;
  basisNeedsReview: boolean;
}
export function layerLanguageBasis(db: SqliteDatabase, layerId: string): string {
  const layer = db.prepare('SELECT language_id FROM layers WHERE id=?').get(layerId) as
    { language_id: string } | undefined;
  if (!layer) throw new Error('text layer is missing');
  const members = db
    .prepare(
      `SELECT language_id,orthography_id,sort_order FROM layer_languages
    WHERE layer_id=? ORDER BY sort_order,language_id`,
    )
    .all(layerId);
  return createHash('sha256')
    .update(JSON.stringify([layer.language_id, members]))
    .digest('hex');
}
export function readUnitTextBasis(
  db: SqliteDatabase,
  unitId: string,
  textLayerId?: string,
): UnitTextBasis {
  const context = resolveUnitTextContext(db, unitId, textLayerId);
  const row = readUnitTextBody(db, context);
  if (row.id === null) throw new Error('text edit is not prepared');
  return {
    baseBody: row.body,
    baseTextId: row.id,
    baseFormRevision: row.formRevision,
    baseRole: context.role,
    baseLayerLanguageBasis: layerLanguageBasis(db, context.textLayerId),
    basisNeedsReview: false,
  };
}
export function sameTextBasis(a: UnitTextBasis, b: UnitTextBasis): boolean {
  return (
    !a.basisNeedsReview &&
    !b.basisNeedsReview &&
    a.baseBody === b.baseBody &&
    a.baseTextId === b.baseTextId &&
    a.baseFormRevision === b.baseFormRevision &&
    a.baseRole === b.baseRole &&
    a.baseLayerLanguageBasis === b.baseLayerLanguageBasis
  );
}
/** Explicit preparation is a write, never a side effect of reading. */
export function prepareUnitTextEdit(
  db: SqliteDatabase,
  unitId: string,
  textLayerId?: string,
): UnitTextBasis {
  return db.transaction(() => {
    rejectDisabledUnitEdit(db, unitId);
    const context = resolveUnitTextContext(db, unitId, textLayerId);
    db.prepare(
      `INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at)
      VALUES(?,?,?,?,?,?) ON CONFLICT(unit_id,layer_id,role) DO NOTHING`,
    ).run(randomUUID(), unitId, context.textLayerId, context.role, '', new Date().toISOString());
    return readUnitTextBasis(db, unitId, context.textLayerId);
  })();
}
/** SQL expression with a caller-owned alias. Pure carriers have no business payload. */
export function unitTextPayloadSql(alias = 'unit_texts'): string {
  if (!/^[a-z_]+$/.test(alias)) throw new Error('invalid text alias');
  return `(${alias}.body<>'' OR ${alias}.provenance_json IS NOT NULL
    OR ${alias}.self_certainty IS NOT NULL OR ${alias}.ungrammatical IS NOT NULL
    OR ${alias}.actual_form IS NOT NULL OR ${alias}.target_form IS NOT NULL
    OR ${alias}.form_ranges_json<>'[]'
    OR EXISTS(SELECT 1 FROM notes WHERE unit_text_id=${alias}.id AND attachment='active')
    OR EXISTS(SELECT 1 FROM unit_text_audios WHERE unit_text_id=${alias}.id)
    OR EXISTS(SELECT 1 FROM unit_text_language_ranges WHERE text_id=${alias}.id))`;
}
