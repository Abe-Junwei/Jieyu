import { splitRecordFields, type SplitRecordField } from './unitRecordTransforms';
import type { RemovedUnit } from './unitSpan';
import { unitAssetUses, type UnitAssetUse } from './projectAssetAllocation';
import { isUtf16Boundary } from '../../utils/utf16Boundary';
import { unitTreeTimes, descendantTimes } from './unitTimeTree';
import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { resolveUnitTextContext } from './unitTextLayers';
type SqliteDatabase = InstanceType<typeof Database>;
export interface FormalCut {
  layerId: string;
  cutIndex: number;
}
export interface SplitTextPreview {
  assetUses?: UnitAssetUse[];
  baseline: string;
  recordFields?: SplitRecordField[];
  retainedTimes?: ReturnType<typeof unitTreeTimes>;
  children?: { id: string; layerId: string; text: string }[];
  layers: {
    layerId: string;
    name: Record<string, string>;
    body: string;
    draft: string | null;
    baseBody: string | null;
  }[];
}

export function splitTextPreview(
  db: SqliteDatabase,
  unitId: string,
  time?: number,
): SplitTextPreview {
  return db.transaction(() => {
    const context = resolveUnitTextContext(db, unitId);
    const layers = db
      .prepare(
        `SELECT layers.id AS layerId, layers.name_json AS name,
      COALESCE(unit_texts.body, '') AS body, unit_text_drafts.raw_input AS draft,
      unit_text_drafts.base_body AS baseBody
      FROM layers
      LEFT JOIN unit_texts ON unit_texts.layer_id = layers.id AND unit_texts.unit_id = ?
      LEFT JOIN unit_text_drafts ON unit_text_drafts.layer_id = layers.id AND unit_text_drafts.unit_id = ?
      WHERE layers.deleted_at IS NULL AND layers.modality = 'text'
      AND (layers.id = ? OR (layers.tier_type = 'symbolic-association' AND EXISTS (SELECT 1 FROM layer_links WHERE layer_id = layers.id AND host_layer_id = ?)))
      ORDER BY layers.id`,
      )
      .all(unitId, unitId, context.unitLayerId, context.unitLayerId) as {
      layerId: string;
      name: string;
      body: string;
      draft: string | null;
      baseBody: string | null;
    }[];
    const material = db.prepare(`SELECT * FROM units WHERE id = ?`).get(unitId);
    const texts = db
      .prepare('SELECT * FROM unit_texts WHERE unit_id = ? ORDER BY layer_id, role')
      .all(unitId);
    const drafts = db
      .prepare('SELECT * FROM unit_text_drafts WHERE unit_id = ? ORDER BY layer_id')
      .all(unitId);
    const descendants = descendantTimes(db, [unitId]);
    const splitIds = [
      unitId,
      ...descendants
        .filter(
          (row) =>
            time !== undefined &&
            row.startMs !== null &&
            row.endMs !== null &&
            row.startMs < time &&
            row.endMs > time,
        )
        .map((row) => row.id),
    ];
    const recordFields = splitIds.flatMap((id) =>
      splitRecordFields({
        unit: db
          .prepare('SELECT id, addressee FROM units WHERE id = ?')
          .get(id) as RemovedUnit['unit'],
        texts: db
          .prepare(
            `SELECT layer_id,ungrammatical,actual_form,target_form,form_ranges_json
        FROM unit_texts WHERE unit_id=? ORDER BY layer_id,role`,
          )
          .all(id) as RemovedUnit['texts'],
      }),
    );
    const descendantForms = splitIds
      .slice(1)
      .flatMap((id) =>
        db
          .prepare(
            "SELECT id, form_ranges_json FROM unit_texts WHERE unit_id=? AND form_ranges_json <> '[]' ORDER BY id",
          )
          .all(id),
      );
    const children = descendants
      .filter((row) => row.parentId === unitId)
      .map(({ id, layerId, text }) => ({ id, layerId, text }));
    const baseline = createHash('sha256')
      .update(
        JSON.stringify([
          material,
          layers,
          texts,
          drafts,
          descendants,
          recordFields,
          descendantForms,
        ]),
      )
      .digest('hex');
    return {
      baseline,
      recordFields,
      assetUses: unitAssetUses(db, [unitId], time),
      retainedTimes: unitTreeTimes(db, [unitId]).filter(
        (row) => row.startMs !== null && row.endMs !== null,
      ),
      children,
      layers: layers.map((layer) => ({
        ...layer,
        name: JSON.parse(layer.name) as Record<string, string>,
      })),
    };
  })();
}

export function checkFormalCuts(
  db: SqliteDatabase,
  unitId: string,
  baseline: string,
  cuts: FormalCut[],
  time?: number,
): SplitTextPreview {
  const preview = splitTextPreview(db, unitId, time);
  if (preview.baseline !== baseline) throw new Error('split base changed');
  if (new Set(cuts.map((cut) => cut.layerId)).size !== cuts.length)
    throw new Error('duplicate split layer');
  for (const cut of cuts) {
    const row = preview.layers.find((layer) => layer.layerId === cut.layerId);
    if (!row || !isUtf16Boundary(row.body, cut.cutIndex))
      throw new Error('split text point is outside the text');
    if (row.draft !== null && row.baseBody !== row.body) throw new Error('text draft conflicts');
  }
  return preview;
}

/** Untimed child ownership is an explicit structural boundary, never a guessed millisecond. */
export function checkUntimedSplit(
  db: SqliteDatabase,
  root: { id: string; start_ms: number | null; end_ms: number | null },
  childSplitIndex: number | undefined,
  baseline: string | undefined,
): void {
  if (root.start_ms !== null || root.end_ms !== null)
    throw new Error('timed unit needs a time split');
  const { count } = db
    .prepare('SELECT COUNT(*) AS count FROM units WHERE parent_unit_id = ?')
    .get(root.id) as { count: number };
  if (
    (count > 0 && childSplitIndex === undefined) ||
    (childSplitIndex !== undefined &&
      (!Number.isInteger(childSplitIndex) || childSplitIndex < 0 || childSplitIndex > count))
  )
    throw new Error('untimed split needs a continuous child boundary');
  if (count > 0 && splitTextPreview(db, root.id).baseline !== baseline)
    throw new Error('split base changed');
}
