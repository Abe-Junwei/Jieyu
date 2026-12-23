import { splitFieldPlan } from './unitSplitFields';
import { readRecipients, recipientsOf } from './unitRecipients';
import type { RecipientSelection } from '../../desktop/speakerAssignmentBasis';
import { readFormRanges } from './segmentFormRanges';
import { readUnitTextDraft } from './textSave';
import { readTextLanguageRanges, readLayerLanguageNames } from './textLanguageWrite';
import { readTextLanguageRangesBatch } from './textLanguageWrite';
import { splitRecordFields, type SplitRecordField } from './unitRecordTransforms';
import type { RemovedUnit } from './unitSpan';

import { isUtf16Boundary } from '../../utils/utf16Boundary';
import { unitTreeTimes } from './unitTimeTree';
import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { resolveUnitTextContext } from './unitTextLayers';
type SqliteDatabase = InstanceType<typeof Database>;
export interface FormalCut {
  layerId: string;
  cutIndex: number;
}
export interface SplitTextPreview {
  baseline: string;
  missingRightUnits?: { unitId: string; layerName: Record<string, string>; text: string }[];
  missingRightFields?: import('./customFields').CustomFieldDefinition[];
  recipientSelection?: RecipientSelection;
  recordFields?: SplitRecordField[];
  retainedTimes?: ReturnType<typeof unitTreeTimes>;
  children?: { id: string; layerId: string; text: string }[];
  layers: {
    layerId: string;
    name: Record<string, string>;
    body: string;
    draft: string | null;
    baseBody: string | null;
    formRanges?: import('./segmentFormRanges').SegmentFormRange[];
    languageRanges?: import('./textLanguageRanges').TextLanguageRange[];
    languageNames?: Record<string, Record<string, string>>;
    defaultLanguageId?: string;
    draftNeedsReview?: boolean;
  }[];
}

// Only recursively split descendants reached through a crossing parent.
// An untimed child keeps its entire subtree, even when a grandchild has a time.
export function splitTargets(
  tree: ReturnType<typeof unitTreeTimes>,
  unitId: string,
  time?: number,
): string[] {
  if (time === undefined) return [unitId];
  const point = time;
  const children = new Map<string, typeof tree>();
  for (const row of tree) {
    if (row.parentId === null) continue;
    const siblings = children.get(row.parentId) ?? [];
    siblings.push(row);
    children.set(row.parentId, siblings);
  }
  const root = tree.find((row) => row.id === unitId);
  if (!root) throw Error('unit is missing');
  const targets = new Set<string>();
  function visit(row: (typeof tree)[number]) {
    const { startMs, endMs, id } = row;
    if (
      targets.has(id) ||
      startMs === null ||
      endMs === null ||
      !Number.isInteger(time) ||
      point - startMs < 10 ||
      endMs - point < 10
    )
      throw Error('split point is outside the unit');
    targets.add(id);
    for (const child of children.get(id) ?? []) {
      if (
        child.startMs !== null &&
        child.endMs !== null &&
        child.startMs < point &&
        child.endMs > point
      )
        visit(child);
    }
  }
  visit(root);
  return [...targets];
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
        `SELECT layers.id AS layerId, layers.name_json AS name,layers.language_id AS defaultLanguageId,unit_texts.id AS textId,
      COALESCE(unit_texts.body, '') AS body, unit_texts.form_ranges_json AS forms, unit_text_drafts.raw_input AS draft,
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
      defaultLanguageId: string;
      textId: string | null;
      name: string;
      body: string;
      forms: string | null;
      draft: string | null;
      baseBody: string | null;
    }[];
    const material = db.prepare(`SELECT * FROM units WHERE id = ?`).get(unitId);
    const tree = unitTreeTimes(db, [unitId]);
    const descendants = tree.filter((row) => row.id !== unitId);
    const splitIds = splitTargets(tree, unitId, time);
    const recordFields = splitIds.flatMap((id) =>
      splitRecordFields({
        unit: { id },
        texts: db
          .prepare(
            `SELECT layer_id,ungrammatical,actual_form,target_form,form_ranges_json
        FROM unit_texts WHERE unit_id=? ORDER BY layer_id,role`,
          )
          .all(id) as RemovedUnit['texts'],
      }),
    );
    const ids = JSON.stringify(splitIds);
    const texts = db
      .prepare(
        'SELECT * FROM unit_texts WHERE unit_id IN(SELECT value FROM json_each(?)) ORDER BY unit_id,layer_id,role',
      )
      .all(ids);
    const drafts = db
      .prepare(
        'SELECT * FROM unit_text_drafts WHERE unit_id IN(SELECT value FROM json_each(?)) ORDER BY unit_id,layer_id',
      )
      .all(ids);
    const timeDrafts = db
      .prepare(
        'SELECT * FROM unit_time_drafts WHERE unit_id IN(SELECT value FROM json_each(?)) ORDER BY unit_id,edge',
      )
      .all(ids);
    const children = descendants
      .filter((row) => row.parentId === unitId)
      .map(({ id, layerId, text }) => ({ id, layerId, text }));
    const fields = splitFieldPlan(db, splitIds);
    const byId = new Map(tree.map((row) => [row.id, row]));
    const missingRightUnits =
      fields.missing.length === 0
        ? undefined
        : splitIds.map((id) => {
            const row = byId.get(id);
            if (!row) throw Error('unit is missing');
            return { unitId: id, layerName: row.layerName, text: row.text };
          });
    const values = db
      .prepare(
        "SELECT definition_id,target_id,value_json FROM custom_field_values WHERE target_type='unit' AND target_id IN (SELECT value FROM json_each(?)) ORDER BY target_id,definition_id",
      )
      .all(JSON.stringify(splitIds));
    const people = readRecipients(db, unitId);
    const baseline = createHash('sha256')
      .update(
        JSON.stringify([
          fields,
          missingRightUnits,
          values,
          people,
          material,
          layers,
          texts,
          drafts,
          descendants,
          recordFields,
          timeDrafts,
          [
            ...readTextLanguageRangesBatch(
              db,
              (
                db
                  .prepare(
                    `SELECT id FROM unit_texts WHERE unit_id IN(SELECT value FROM json_each(?)) ORDER BY id`,
                  )
                  .all(JSON.stringify(splitIds)) as { id: string }[]
              ).map((t) => t.id),
            ),
          ],
        ]),
      )
      .digest('hex');
    return {
      baseline,
      missingRightFields: fields.missing,
      ...(missingRightUnits ? { missingRightUnits } : {}),
      ...(people.parentUnitId === null &&
      (people.audience !== null || people.recipientIds.length > 0)
        ? { recipientSelection: recipientsOf(people) }
        : {}),
      recordFields,
      retainedTimes: tree.filter((row) => row.startMs !== null && row.endMs !== null),
      children,
      layers: layers.map((layer) => ({
        ...layer,
        formRanges: readFormRanges(layer.forms),
        languageRanges: layer.textId !== null ? readTextLanguageRanges(db, layer.textId) : [],
        languageNames: readLayerLanguageNames(db, layer.layerId),
        draftNeedsReview: readUnitTextDraft(db, unitId, layer.layerId)?.matchesCurrent === false,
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
  historyReplay = false,
): SplitTextPreview {
  const preview = splitTextPreview(db, unitId, time);
  if (preview.baseline !== baseline) throw new Error('split base changed');
  if (new Set(cuts.map((cut) => cut.layerId)).size !== cuts.length)
    throw new Error('duplicate split layer');
  for (const cut of cuts) {
    const row = preview.layers.find((layer) => layer.layerId === cut.layerId);
    if (!row || !isUtf16Boundary(row.body, cut.cutIndex))
      throw new Error('split text point is outside the text');
    if (
      row.draft !== null &&
      (row.baseBody !== row.body || (!historyReplay && row.draftNeedsReview === true))
    )
      throw new Error('text draft conflicts');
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
