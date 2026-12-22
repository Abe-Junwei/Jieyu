import { readRecipients, recipientsOf, writeRecipients, equalRecipients } from './unitRecipients';
import { readUnitTextDraft } from './textSave';
import { unitTextPayloadSql } from './unitTextIdentity';
import { splitTextLanguages } from './textLanguageTransforms';
import { mapTextLanguages } from './textLanguageRanges';
import {
  readTextLanguageRanges,
  writeTextLanguageRanges,
  languageMembers,
} from './textLanguageWrite';
import { validateLanguageRanges } from './textLanguageRanges';
import { rejectPendingUnitEdit } from './sourceAlignmentGuard';
import {
  mapFormRanges,
  readFormRanges,
  splitFormRanges,
  writeFormRanges,
} from './segmentFormRanges';
import { writeSplitRecords, type SplitRecordChoice } from './unitRecordTransforms';

import {
  clearAlignment,
  clearAlignmentPreview,
  replayClearAlignment,
  type ClearAlignmentUndo,
} from './unitAlignment';
import { unitTreeTimes } from './unitTimeTree';
import { splitTextPreview, checkUntimedSplit, splitTargets } from './unitSplitTextPlan';
import { isUtf16Boundary } from '../../utils/utf16Boundary';
import { temporaryOrder } from './unitOrder';
import { checkFormalCuts, type FormalCut } from './unitSplitTextPlan';
import { createHash, randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import {
  clearAnalysisProjection,
  detachAnalysisAssociations,
  insertReviewSnapshot,
  analysisGraphNodeIds,
  readAnalysisMaterial,
} from './analysisCandidates';
import { rightValues } from './unitSplitFields';
import { missingFields, writeUnitFieldValues } from './customFields';
import { textAudioCount } from './unitTextAudios';
import { assertUnitTextRoleFree, readStoredUnit, type Unit } from './units';
import {
  deleteUnitTree,
  insertRemovedUnit,
  insertRemovedUnitRow,
  readRemovedUnit,
  shiftSortOrders,
  type RemovedUnit,
} from './unitSpan';

type SqliteDatabase = InstanceType<typeof Database>;

export interface UnitSplitPreset {
  oldId: string;
  leftId: string;
  rightId: string;
}

export interface UnitSplitUndo {
  automatic: boolean;
  rightFieldValues: Record<string, Record<string, unknown>>;
  recipientSide?: 'left' | 'right' | 'both';
  recordChoices?: SplitRecordChoice[];
  clearedAlignment?: ClearAlignmentUndo;
  operationId: string;
  manuscriptId: string;
  manuscriptGeneration: number;
  rootId: string;
  leftId: string;
  rightId: string;
  time: number | null;
  childSplitIndex?: number;
  formalCuts?: FormalCut[];
  textLayerId: string;
  cutIndex: number;
  rawInput: string;
  presets: UnitSplitPreset[];
  removed: RemovedUnit[];
  reparents: { id: string; parentId: string }[];
  createdIds: string[];
  fingerprint: string;
  textDrafts: TextDraftRow[];
  saveReceipts: SaveReceiptRow[];
}

interface TextDraftRow {
  unit_id: string;
  layer_id: string;
  raw_input: string;
  base_body: string;
  base_text_id: string;
  base_form_revision: number;
  base_layer_language_basis: string;
  base_role: string;
  basis_needs_review: number;
  provenance_json: string | null;
  updated_at: string;
}

interface SaveReceiptRow {
  operation_id: string;
  digest: string;
  unit_id: string;
  layer_id: string;
  committed_at: string;
}

interface LiveUnit {
  id: string;
  layer_id: string;
  speaker_id: string | null;
  parent_unit_id: string | null;
  start_ms: number | null;
  end_ms: number | null;
  confidence: number | null;
  skip_processing: number;
  source_range_review_required: number;
  sort_order: number;
  created_at: string;
  analysis_graph_json: string | null;
  analysis_generation: number;
  graph_fingerprint: string;
}

interface TextRow {
  form_ranges_json: string;
  self_certainty: string | null;
  id: string;
  layer_id: string;
  role: string;
  body: string;
  provenance_json: string | null;
}

export interface UnitSplitInput {
  rightFieldValues?: Record<string, Record<string, unknown>>;
  recipientSide?: 'left' | 'right' | 'both';
  recordChoices?: SplitRecordChoice[];
  clearAlignment?: boolean;
  baseline?: string;
  childSplitIndex?: number;
  formalCuts?: FormalCut[];
  unitId: string;
  /** Omitted when the cut is a character index and no millisecond is invented. */
  time?: number;
  operationId?: string;
  textLayerId?: string;
  cutIndex?: number;
  rawInput?: string;
  leftId?: string;
  rightId?: string;
  presets?: UnitSplitPreset[];
}

interface SplitAccum {
  automatic: boolean;
  rightFieldValues: Record<string, Record<string, unknown>>;
  recordChoices: SplitRecordChoice[];
  operationId: string;
  time: number | null;
  removed: RemovedUnit[];
  reparents: { id: string; parentId: string }[];
  createdIds: string[];
  presets: UnitSplitPreset[];
  requested: UnitSplitPreset[];
  textDrafts: TextDraftRow[];
  saveReceipts: SaveReceiptRow[];
  childSplitIndex?: number;
  formalCuts?: FormalCut[];
}

export function splitUnit(
  db: SqliteDatabase,
  input: UnitSplitInput,
  afterWrite?: () => void,
): { left: Unit; right: Unit; undo: UnitSplitUndo } {
  if (input.time !== undefined && !Number.isInteger(input.time)) {
    throw new Error('split point is outside the unit');
  }
  const write = db.transaction(() => {
    rejectPendingUnitEdit(db, input.unitId);
    let root = liveUnit(db, input.unitId);
    // Explicit text operations retain their own history protocol. A plain split never edits text.
    const automatic =
      input.cutIndex === undefined &&
      input.rawInput === undefined &&
      input.formalCuts === undefined &&
      input.childSplitIndex === undefined &&
      input.recordChoices === undefined &&
      input.recipientSide === undefined;
    if (
      input.baseline !== undefined &&
      input.baseline !== splitTextPreview(db, root.id, input.time).baseline
    )
      throw Error('split base changed');
    if (input.rightFieldValues !== undefined && input.baseline === undefined && !input.presets)
      throw Error('split base changed');
    const splitIds = splitTargets(unitTreeTimes(db, [root.id]), root.id, input.time);
    // A field added after creation can leave a historical gap. Only newly broken
    // requirements block the retained left half. Every new right half must be complete.
    const priorMissing = new Map(
      splitIds.map((id) => [id, new Set(missingFields(db, 'unit', id))]),
    );
    const rightFieldValues =
      input.presets && input.rightFieldValues
        ? input.rightFieldValues
        : rightValues(db, splitIds, input.rightFieldValues);
    const recordChoices = input.recordChoices ?? [];
    const selection = readRecipients(db, root.id);
    const owns =
      selection.parentUnitId === null &&
      (selection.audience !== null || selection.recipientIds.length > 0);
    if (!automatic && owns !== (input.recipientSide !== undefined))
      throw Error('split recipient choice required');
    if (!automatic && (owns || recordChoices.length > 0) && input.baseline === undefined)
      throw new Error('split record base changed');
    let clearedAlignment: ClearAlignmentUndo | undefined;
    if (input.clearAlignment === true) {
      if (input.time !== undefined || input.baseline === undefined)
        throw new Error('split base changed');
      const owner = db
        .prepare(
          'SELECT (SELECT media_id FROM project_assets WHERE id=manuscripts.asset_id) AS media_id FROM manuscripts JOIN layers ON layers.manuscript_id=manuscripts.id WHERE layers.id=?',
        )
        .get(root.layer_id) as { media_id: string | null };
      if (owner.media_id !== null) throw new Error('timed unit needs a time split');
      // Nested SAVEPOINTs remain inside this split transaction; no separate session edit is recorded.
      clearedAlignment =
        clearAlignment(db, root.id, clearAlignmentPreview(db, root.id).baseline).undo ?? undefined;
      root = liveUnit(db, root.id);
    }
    const sharedOrthography = db
      .prepare(
        `SELECT 1 FROM layer_links JOIN layers ON layers.id = layer_links.layer_id
      WHERE host_layer_id = ? AND layers.deleted_at IS NULL AND layers.content_type = 'transcription'
      AND layers.tier_type = 'symbolic-association' AND layers.modality = 'text' LIMIT 1`,
      )
      .get(root.layer_id);
    if (!automatic && sharedOrthography !== undefined && input.formalCuts === undefined) {
      throw new Error('shared split requires confirmation');
    }
    if (input.time === undefined) {
      if (automatic && (root.start_ms !== null || root.end_ms !== null))
        throw Error('timed unit needs a time split');
      if (!automatic)
        checkUntimedSplit(
          db,
          root,
          input.childSplitIndex,
          input.clearAlignment === true ? splitTextPreview(db, root.id).baseline : input.baseline,
        );
    }
    const textLayerId = input.textLayerId ?? root.layer_id;
    const formal =
      input.formalCuts === undefined
        ? undefined
        : checkFormalCuts(
            db,
            root.id,
            input.clearAlignment === true
              ? splitTextPreview(db, root.id).baseline
              : (input.baseline ?? ''),
            input.formalCuts,
            input.time,
            input.presets !== undefined,
          );
    const source = automatic
      ? (textsOf(db, root.id).find((t) => t.layer_id === root.layer_id)?.body ?? '')
      : formal === undefined
        ? sourceText(db, root.id, textLayerId, input.rawInput, input.presets !== undefined)
        : (formal.layers.find((row) => row.layerId === textLayerId)?.body ?? '');
    const formalIndex = input.formalCuts?.find((row) => row.layerId === textLayerId)?.cutIndex;
    const cutIndex = formalIndex ?? input.cutIndex ?? source.length;
    if (
      !isUtf16Boundary(source, cutIndex) ||
      (!automatic && input.time === undefined && (cutIndex <= 0 || cutIndex >= source.length))
    )
      throw new Error('split text point is outside the text');
    const place = manuscriptOf(db, root.id);
    const operationId = input.operationId ?? randomUUID();
    const requested = [...(input.presets ?? [])];
    if (
      input.leftId !== undefined &&
      input.rightId !== undefined &&
      !requested.some((row) => row.oldId === root.id)
    ) {
      requested.unshift({ oldId: root.id, leftId: input.leftId, rightId: input.rightId });
    }
    const accum: SplitAccum = {
      automatic,
      rightFieldValues,
      operationId,
      recordChoices,
      ...(input.childSplitIndex === undefined ? {} : { childSplitIndex: input.childSplitIndex }),
      time: input.time ?? null,
      removed: [],
      reparents: [],
      createdIds: [],
      presets: [],
      requested,
      ...(input.formalCuts === undefined ? {} : { formalCuts: input.formalCuts }),
      textDrafts: [],
      saveReceipts: [],
    };
    const split = splitOne(db, accum, root, {
      textLayerId,
      cutIndex,
      source,
      ...(formal === undefined ? {} : { consumeTextDraft: false }),
      parentLeft: root.parent_unit_id,
      parentRight: root.parent_unit_id,
    });
    for (const { oldId, leftId, rightId } of accum.presets) {
      const prior = priorMissing.get(oldId);
      if (
        !prior ||
        missingFields(db, 'unit', leftId).some((id) => !prior.has(id)) ||
        missingFields(db, 'unit', rightId).length > 0
      )
        throw Error('unit is missing a required field');
    }
    if (owns) {
      if (input.recipientSide !== 'right') writeRecipients(db, split.leftId, selection);
      if (input.recipientSide !== 'left') writeRecipients(db, split.rightId, selection);
    }
    if (recordChoices.some((choice) => !accum.presets.some((row) => row.oldId === choice.unitId)))
      throw new Error('split record target changed');
    const now = new Date().toISOString();
    bumpGeneration(db, place.manuscriptId, now);
    afterWrite?.();
    const left = readStoredUnit(db, split.leftId);
    const right = readStoredUnit(db, split.rightId);
    const generation = generationOf(db, place.manuscriptId);
    if (
      !left ||
      !right ||
      !equalRecipients(left, input.recipientSide === 'right' ? {} : selection) ||
      !equalRecipients(right, input.recipientSide === 'left' ? {} : selection) ||
      readStoredUnit(db, root.id) !== null ||
      left.startMs !== root.start_ms ||
      left.endMs !== (input.time === undefined ? root.end_ms : input.time) ||
      right.startMs !== (input.time === undefined ? null : input.time) ||
      right.endMs !== (input.time === undefined ? null : root.end_ms) ||
      generation !== place.generation + 1
    ) {
      throw new Error('unit split readback failed');
    }
    return {
      left,
      right,
      undo: {
        automatic,
        rightFieldValues,
        ...(clearedAlignment ? { clearedAlignment } : {}),
        operationId,
        manuscriptId: place.manuscriptId,
        manuscriptGeneration: generation,
        rootId: root.id,
        leftId: split.leftId,
        rightId: split.rightId,
        time: input.time ?? null,
        ...(input.childSplitIndex === undefined ? {} : { childSplitIndex: input.childSplitIndex }),
        ...(input.formalCuts === undefined ? {} : { formalCuts: input.formalCuts }),
        textLayerId,
        cutIndex,
        rawInput: source,
        presets: accum.presets,
        removed: accum.removed,
        reparents: accum.reparents,
        createdIds: accum.createdIds,
        fingerprint: fingerprintOf(db, accum.createdIds),
        ...(input.recipientSide === undefined ? {} : { recipientSide: input.recipientSide }),
        ...(recordChoices.length === 0 ? {} : { recordChoices }),
        textDrafts: accum.textDrafts,
        saveReceipts: accum.saveReceipts,
      },
    };
  });
  return write();
}

export function undoSplit(db: SqliteDatabase, undo: UnitSplitUndo, afterWrite?: () => void): Unit {
  const write = db.transaction(() => {
    if (!splitStillAfter(db, undo)) throw new Error('unit split undo is stale');
    const now = new Date().toISOString();
    for (const id of undo.createdIds) parkUnit(db, id);
    for (const removed of undo.removed) insertRemovedUnitRow(db, removed.unit);
    for (const row of undo.reparents) {
      db.prepare('UPDATE units SET parent_unit_id = ? WHERE id = ?').run(row.parentId, row.id);
    }
    for (const id of [...undo.createdIds].reverse()) deleteUnitTree(db, id);
    for (const removed of undo.removed) insertRemovedContents(db, removed);
    for (const removed of [...undo.removed].sort((a, b) => b.unit.sort_order - a.unit.sort_order)) {
      shiftSortOrders(db, removed.unit.layer_id, removed.unit.sort_order, 'down', [], 'gt');
    }
    restoreDrafts(db, undo);
    db.prepare('DELETE FROM unit_span_maps WHERE operation_id = ?').run(undo.operationId);
    if (undo.clearedAlignment) replayClearAlignment(db, undo.clearedAlignment, false);
    bumpGeneration(db, undo.manuscriptId, now);
    afterWrite?.();
    const unit = readStoredUnit(db, undo.rootId);
    const restored = undo.removed.find((row) => row.unit.id === undo.rootId);
    if (
      !unit ||
      restored === undefined ||
      unit.startMs !==
        (undo.clearedAlignment?.before.find((row) => row.id === undo.rootId)?.startMs ??
          restored.unit.start_ms) ||
      unit.endMs !==
        (undo.clearedAlignment?.before.find((row) => row.id === undo.rootId)?.endMs ??
          restored.unit.end_ms)
    ) {
      throw new Error('unit split undo readback failed');
    }
    for (const id of undo.createdIds) {
      if (readStoredUnit(db, id) !== null) throw new Error('unit split undo readback failed');
    }
    return unit;
  });
  return write();
}

function splitOne(
  db: SqliteDatabase,
  accum: SplitAccum,
  unit: LiveUnit,
  cut: {
    textLayerId: string;
    cutIndex: number;
    source: string;
    parentLeft: string | null;
    parentRight: string | null;
    consumeTextDraft?: boolean;
  },
): { leftId: string; rightId: string } {
  const textOnly = accum.time === null;
  if (!textOnly && (unit.start_ms === null || unit.end_ms === null)) {
    throw new Error('split point is outside the unit');
  }
  if (unit.start_ms !== null && unit.end_ms !== null) {
    assertTimeDrafts(db, unit.id, unit.start_ms, unit.end_ms);
  }
  const preset = presetFor(accum.requested, unit.id);
  const removed = readRemovedUnit(db, unit.id);
  accum.removed.push(removed);
  const drafts = textDraftsOf(db, unit.id);
  if (accum.automatic)
    for (const draft of drafts)
      sourceText(db, unit.id, draft.layer_id, undefined, accum.requested.length > 0);
  accum.textDrafts.push(...drafts);
  accum.saveReceipts.push(...receiptsOf(db, unit.id));
  const texts = textsOf(db, unit.id);
  const transcription = texts.find(
    (row) => row.layer_id === unit.layer_id && row.role === 'transcription',
  );
  const ownLayer = cut.textLayerId === unit.layer_id;
  const ownCut = accum.formalCuts?.find((row) => row.layerId === unit.layer_id);
  const ownBody = transcription?.body ?? '';
  const leftBody = ownCut
    ? ownBody.slice(0, ownCut.cutIndex)
    : ownLayer
      ? cut.source.slice(0, cut.cutIndex)
      : ownBody;
  const rightBody = ownCut
    ? ownBody.slice(ownCut.cutIndex)
    : ownLayer
      ? cut.source.slice(cut.cutIndex)
      : '';
  const graphText = readGraphText(unit.analysis_graph_json);
  const keepGraph = graphText !== null && leftBody === graphText && rightBody === '';
  const material = capturedMaterial(db, unit.id, keepGraph, graphText);
  // Same direct-child order as splitTextPreview: layers.sort_order, units.sort_order, units.id.
  const children = db
    .prepare(
      `SELECT units.id AS id FROM units
       JOIN layers ON layers.id = units.layer_id
       WHERE units.parent_unit_id = ?
       ORDER BY layers.sort_order, units.sort_order, units.id`,
    )
    .all(unit.id) as { id: string }[];
  const { leftId, rightId } = preset;
  accum.presets.push(preset);
  accum.createdIds.push(leftId, rightId);
  const now = new Date().toISOString();
  const parked = temporaryOrder(db, unit.layer_id, 2) + 1;
  db.prepare(
    'UPDATE units SET start_ms = NULL, end_ms = NULL, sort_order = ?, updated_at = ? WHERE id = ?',
  ).run(parked, now, unit.id);
  shiftSortOrders(db, unit.layer_id, unit.sort_order, 'up', [unit.id], 'gt');
  insertHalf(db, {
    id: leftId,
    unit,
    parentId: cut.parentLeft,
    startMs: unit.start_ms,
    endMs: textOnly ? unit.end_ms : accum.time,
    sortOrder: unit.sort_order,
    keepGraph,
    now,
  });
  insertHalf(db, {
    id: rightId,
    unit,
    parentId: cut.parentRight,
    startMs: textOnly ? null : accum.time,
    endMs: textOnly ? null : unit.end_ms,
    sortOrder: unit.sort_order + 1,
    keepGraph: false,
    now,
  });
  writeMaps(db, accum.operationId, unit.id, leftId, rightId, now);
  if (accum.automatic) {
    // Keep text identities and dependent records, including drafts and ranges, intact.
    db.prepare('UPDATE unit_texts SET unit_id=? WHERE unit_id=?').run(leftId, unit.id);
    // Moving the same text to a new unit advances its form revision. Only a fresh
    // split validated every draft above. History replay must preserve stale bases.
    if (drafts.length > 0 && accum.requested.length === 0) {
      db.prepare(
        `UPDATE unit_text_drafts AS draft SET base_form_revision = text.form_revision
         FROM unit_texts AS text
         WHERE draft.unit_id = ? AND text.unit_id = ? AND text.id = draft.base_text_id
           AND text.layer_id = draft.layer_id AND text.role = draft.base_role
           AND text.body = draft.base_body AND draft.basis_needs_review = 0`,
      ).run(unit.id, leftId);
    }
  } else if (accum.formalCuts !== undefined && accum.removed.length === 1) {
    for (const row of texts) {
      const index =
        accum.formalCuts.find((item) => item.layerId === row.layer_id)?.cutIndex ?? row.body.length;
      moveTexts(
        db,
        leftId,
        rightId,
        [row],
        { textLayerId: row.layer_id, cutIndex: index, source: row.body },
        now,
      );
    }
  } else moveTexts(db, leftId, rightId, texts, cut, now);
  if (!accum.automatic)
    writeSplitRecords(db, removed, leftId, rightId, accum.recordChoices, splitTextId);
  moveDrafts(
    db,
    unit.id,
    leftId,
    rightId,
    cut.textLayerId,
    unit.start_ms,
    unit.end_ms,
    !accum.automatic && cut.consumeTextDraft !== false,
  );
  db.prepare('UPDATE text_save_receipts SET unit_id = ? WHERE unit_id = ?').run(leftId, unit.id);
  if (!keepGraph && unit.analysis_graph_json !== null) {
    if (material?.graph) insertReviewSnapshot(db, { ...material, unitId: leftId });
    const targets = analysisTargets(db, unit.id, material?.graph ?? null, unit.analysis_graph_json);
    detachAnalysisAssociations(db, unit.id, targets, now);
    clearAnalysisProjection(db, unit.id);
  }
  db.prepare(
    `UPDATE notes SET unit_id = (
       SELECT unit_texts.unit_id FROM unit_texts WHERE unit_texts.id = notes.unit_text_id
     )
     WHERE anchor_kind = 'unit_text' AND unit_id = ?`,
  ).run(unit.id);
  db.prepare('UPDATE notes SET unit_id = ? WHERE unit_id = ?').run(leftId, unit.id);
  if (keepGraph) {
    db.prepare('UPDATE tokens SET unit_id = ? WHERE unit_id = ?').run(leftId, unit.id);
  }
  db.prepare(`UPDATE analysis_candidates SET unit_id = ? WHERE unit_id = ?`).run(leftId, unit.id);
  db.prepare(
    `UPDATE analysis_candidates
     SET status = 'rejected', updated_at = ?
     WHERE unit_id = ? AND kind = 'suggestion' AND status = 'pending'`,
  ).run(now, leftId);
  db.prepare('UPDATE reception_batches SET unit_id = ? WHERE unit_id = ?').run(leftId, unit.id);
  db.prepare('UPDATE transcription_acceptances SET unit_id = ? WHERE unit_id = ?').run(
    leftId,
    unit.id,
  );
  db.prepare(
    "UPDATE custom_field_values SET target_id=? WHERE target_type='unit' AND target_id=?",
  ).run(leftId, unit.id);
  writeUnitFieldValues(db, rightId, accum.rightFieldValues[unit.id]);
  for (const [index, child] of children.entries()) {
    const row = liveUnit(db, child.id);
    if (textOnly || row.start_ms === null || row.end_ms === null) {
      accum.reparents.push({ id: row.id, parentId: unit.id });
      db.prepare('UPDATE units SET parent_unit_id = ? WHERE id = ?').run(
        accum.automatic || !textOnly || index < (accum.childSplitIndex ?? 0) ? leftId : rightId,
        row.id,
      );
      continue;
    }

    if (accum.time !== null && row.end_ms <= accum.time) {
      accum.reparents.push({ id: row.id, parentId: unit.id });
      db.prepare('UPDATE units SET parent_unit_id = ? WHERE id = ?').run(leftId, row.id);
    } else if (accum.time !== null && row.start_ms >= accum.time) {
      accum.reparents.push({ id: row.id, parentId: unit.id });
      db.prepare('UPDATE units SET parent_unit_id = ? WHERE id = ?').run(rightId, row.id);
    } else {
      const childTexts = textsOf(db, row.id);
      const childBody = childTexts.find((item) => item.layer_id === row.layer_id)?.body ?? '';
      splitOne(db, accum, row, {
        textLayerId: row.layer_id,
        cutIndex: childBody.length,
        source: childBody,
        parentLeft: leftId,
        parentRight: rightId,
        consumeTextDraft: false,
      });
    }
  }
  db.prepare('DELETE FROM units WHERE id = ?').run(unit.id);
  return { leftId, rightId };
}

function insertHalf(
  db: SqliteDatabase,
  input: {
    id: string;
    unit: LiveUnit;
    parentId: string | null;
    startMs: number | null;
    endMs: number | null;
    sortOrder: number;
    keepGraph: boolean;
    now: string;
  },
): void {
  db.prepare(
    `INSERT INTO units (
      id, layer_id, speaker_id, parent_unit_id, start_ms, end_ms, confidence, skip_processing,
      source_range_review_required, sort_order, created_at, updated_at, analysis_graph_json,
      analysis_generation, graph_fingerprint
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    input.id,
    input.unit.layer_id,
    input.unit.speaker_id,
    input.parentId,
    input.startMs,
    input.endMs,
    input.unit.skip_processing,
    input.unit.source_range_review_required,
    input.sortOrder,
    input.now,
    input.now,
    input.keepGraph ? input.unit.analysis_graph_json : null,
    input.keepGraph ? input.unit.analysis_generation : 0,
    input.keepGraph ? input.unit.graph_fingerprint : '',
  );
}

function moveTexts(
  db: SqliteDatabase,
  leftId: string,
  rightId: string,
  texts: TextRow[],
  cut: { textLayerId: string; cutIndex: number; source: string },
  now: string,
): void {
  const saved = texts.map((row) => ({ row, ranges: readTextLanguageRanges(db, row.id) }));
  moveTextsWithoutLanguages(db, leftId, rightId, texts, cut, now);
  for (const { row, ranges } of saved) {
    const defaultId = (
      db.prepare('SELECT language_id FROM layers WHERE id=?').get(row.layer_id) as {
        language_id: string;
      }
    ).language_id;
    let serial = 0;
    const languageId = () =>
      createHash('sha256')
        .update(JSON.stringify(['split', leftId, rightId, row.id, serial++]))
        .digest('hex');
    const mapped =
      row.layer_id === cut.textLayerId
        ? mapTextLanguages(row.body, cut.source, ranges, defaultId, languageId)
        : ranges;
    const halves =
      row.layer_id === cut.textLayerId
        ? splitTextLanguages(mapped, cut.cutIndex, languageId)
        : [mapped, []];
    for (const [index, unitId] of [leftId, rightId].entries()) {
      const target = db
        .prepare('SELECT id,body FROM unit_texts WHERE unit_id=? AND layer_id=? AND role=?')
        .get(unitId, row.layer_id, row.role) as { id: string; body: string } | undefined;
      if (!target) continue;
      const next = halves[index] ?? [];
      validateLanguageRanges(target.body, next, languageMembers(db, row.layer_id));
      writeTextLanguageRanges(db, target.id, row.layer_id, next);
    }
  }
}

function moveTextsWithoutLanguages(
  db: SqliteDatabase,
  leftId: string,
  rightId: string,
  texts: TextRow[],
  cut: { textLayerId: string; cutIndex: number; source: string },
  now: string,
): void {
  let sawCut = false;
  for (const row of texts) {
    if (row.layer_id !== cut.textLayerId) {
      db.prepare(
        "UPDATE unit_texts SET unit_id = ?, self_certainty = CASE WHEN body = '' THEN NULL ELSE self_certainty END WHERE id = ?",
      ).run(leftId, row.id);
      continue;
    }
    sawCut = true;
    const leftBody = cut.source.slice(0, cut.cutIndex);
    const rightBody = cut.source.slice(cut.cutIndex);
    const [leftForms, rightForms] = splitFormRanges(
      mapFormRanges(readFormRanges(row.form_ranges_json), row.body, cut.source),
      cut.cutIndex,
    );
    if (leftBody === '' && rightBody !== '') {
      if (textAudioCount(db, row.id) > 0 || leftForms.length > 0) {
        const carrierId = splitTextId(leftId, row.layer_id, row.role);
        db.prepare(
          `INSERT INTO unit_texts (id, unit_id, layer_id, role, body, form_ranges_json, updated_at)
           VALUES (?, ?, ?, ?, '', ?, ?)`,
        ).run(carrierId, leftId, row.layer_id, row.role, writeFormRanges(leftForms), now);
        db.prepare('UPDATE unit_text_audios SET unit_text_id = ? WHERE unit_text_id = ?').run(
          carrierId,
          row.id,
        );
      }
      db.prepare(
        'UPDATE unit_texts SET unit_id = ?, body = ?, form_ranges_json = ?, updated_at = ? WHERE id = ?',
      ).run(rightId, rightBody, writeFormRanges(rightForms), now, row.id);
      continue;
    }
    if (rightBody === '') {
      db.prepare(
        `UPDATE unit_texts
         SET unit_id = ?, body = ?, self_certainty = CASE WHEN ? = '' THEN NULL ELSE self_certainty END, provenance_json = ?, form_ranges_json = ?, updated_at = ?
         WHERE id = ?`,
      ).run(
        leftId,
        leftBody,
        leftBody,
        leftBody === row.body ? row.provenance_json : null,
        writeFormRanges(leftForms),
        now,
        row.id,
      );
      continue;
    }
    db.prepare(
      `UPDATE unit_texts
       SET unit_id = ?, body = ?, self_certainty = CASE WHEN ? = '' THEN NULL ELSE self_certainty END, provenance_json = NULL, form_ranges_json = ?, updated_at = ?
       WHERE id = ?`,
    ).run(leftId, leftBody, leftBody, writeFormRanges(leftForms), now, row.id);
    assertUnitTextRoleFree(db, rightId, row.role, row.layer_id);
    db.prepare(
      `INSERT INTO unit_texts (id, unit_id, layer_id, role, body, self_certainty, form_ranges_json, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(
      splitTextId(rightId, row.layer_id, row.role),
      rightId,
      row.layer_id,
      row.role,
      rightBody,
      row.self_certainty,
      writeFormRanges(rightForms),
      now,
    );
  }
  if (sawCut) return;
  const leftBody = cut.source.slice(0, cut.cutIndex);
  const rightBody = cut.source.slice(cut.cutIndex);
  const role = layerRole(db, cut.textLayerId);
  if (leftBody !== '') insertText(db, leftId, cut.textLayerId, role, leftBody, now);
  if (rightBody !== '') insertText(db, rightId, cut.textLayerId, role, rightBody, now);
}

function moveDrafts(
  db: SqliteDatabase,
  oldId: string,
  leftId: string,
  rightId: string,
  textLayerId: string,
  startMs: number | null,
  endMs: number | null,
  consumeTextDraft: boolean,
): void {
  if (consumeTextDraft) {
    db.prepare('DELETE FROM unit_text_drafts WHERE unit_id = ? AND layer_id = ?').run(
      oldId,
      textLayerId,
    );
  }
  db.prepare('UPDATE unit_text_drafts SET unit_id = ? WHERE unit_id = ?').run(leftId, oldId);
  const drafts = db
    .prepare('SELECT edge, base_ms FROM unit_time_drafts WHERE unit_id = ?')
    .all(oldId) as { edge: string; base_ms: number }[];
  for (const draft of drafts) {
    const target = draft.edge === 'start' ? leftId : rightId;
    db.prepare('UPDATE unit_time_drafts SET unit_id = ? WHERE unit_id = ? AND edge = ?').run(
      target,
      oldId,
      draft.edge,
    );
    if (draft.edge === 'start' && (startMs === null || draft.base_ms !== startMs)) {
      throw new Error('time draft conflicts');
    }
    if (draft.edge === 'end' && (endMs === null || draft.base_ms !== endMs)) {
      throw new Error('time draft conflicts');
    }
  }
}

function sourceText(
  db: SqliteDatabase,
  unitId: string,
  layerId: string,
  rawInput: string | undefined,
  historyReplay = false,
): string {
  const stored = db
    .prepare('SELECT body FROM unit_texts WHERE unit_id = ? AND layer_id = ?')
    .get(unitId, layerId) as { body: string } | undefined;
  const body = stored?.body ?? '';
  const draft = readUnitTextDraft(db, unitId, layerId);
  if (draft && (draft.baseBody !== body || (!historyReplay && draft.matchesCurrent === false)))
    throw new Error('text draft conflicts');
  const expected = draft?.rawInput ?? body;
  if (rawInput !== undefined && rawInput !== expected) throw new Error('split base changed');
  return rawInput ?? expected;
}

function assertTimeDrafts(
  db: SqliteDatabase,
  unitId: string,
  startMs: number,
  endMs: number,
): void {
  const rows = db
    .prepare('SELECT edge, base_ms FROM unit_time_drafts WHERE unit_id = ?')
    .all(unitId) as { edge: string; base_ms: number }[];
  for (const row of rows) {
    if (row.edge === 'start' && row.base_ms !== startMs) throw new Error('time draft conflicts');
    if (row.edge === 'end' && row.base_ms !== endMs) throw new Error('time draft conflicts');
  }
}

function presetFor(requested: readonly UnitSplitPreset[], oldId: string): UnitSplitPreset {
  return (
    requested.find((row) => row.oldId === oldId) ?? {
      oldId,
      leftId: randomUUID(),
      rightId: randomUUID(),
    }
  );
}

function writeMaps(
  db: SqliteDatabase,
  operationId: string,
  oldId: string,
  leftId: string,
  rightId: string,
  now: string,
): void {
  const insert = db.prepare(
    `INSERT INTO unit_span_maps (operation_id, kind, old_id, new_id, created_at)
     VALUES (?, 'split', ?, ?, ?)`,
  );
  insert.run(operationId, oldId, leftId, now);
  insert.run(operationId, oldId, rightId, now);
}

function splitStillAfter(db: SqliteDatabase, undo: UnitSplitUndo): boolean {
  return (
    generationOf(db, undo.manuscriptId) === undo.manuscriptGeneration &&
    fingerprintOf(db, undo.createdIds) === undo.fingerprint
  );
}

function fingerprintOf(db: SqliteDatabase, ids: readonly string[]): string {
  const parts = [...ids].sort().map((id) => ({
    id,
    recipients: recipientsOf(readRecipients(db, id)),
    unit: db
      .prepare(
        `SELECT start_ms, end_ms, speaker_id, skip_processing, source_range_review_required, parent_unit_id
         FROM units WHERE id = ?`,
      )
      .get(id),
    languages: (
      db
        .prepare(
          `SELECT id FROM unit_texts WHERE unit_id=? AND ${unitTextPayloadSql()} ORDER BY id`,
        )
        .all(id) as {
        id: string;
      }[]
    ).map((t) => ({ id: t.id, ranges: readTextLanguageRanges(db, t.id) })),
    texts: db
      .prepare(
        `SELECT id, layer_id, body, self_certainty, ungrammatical, actual_form, target_form, form_ranges_json FROM unit_texts WHERE unit_id = ? AND ${unitTextPayloadSql()} ORDER BY layer_id`,
      )
      .all(id),
    notes: db
      .prepare('SELECT id, attachment, unit_text_id FROM notes WHERE unit_id = ? ORDER BY id')
      .all(id),
    tokens: db.prepare('SELECT id FROM tokens WHERE unit_id = ? ORDER BY id').all(id),
    drafts: textDraftsOf(db, id),
    times: db
      .prepare(
        'SELECT edge, raw_input, base_ms FROM unit_time_drafts WHERE unit_id = ? ORDER BY edge',
      )
      .all(id),
    children: db.prepare('SELECT id FROM units WHERE parent_unit_id = ? ORDER BY id').all(id),
    candidates: db
      .prepare('SELECT id, kind, status FROM analysis_candidates WHERE unit_id = ? ORDER BY id')
      .all(id),
    fields: db
      .prepare(
        `SELECT definition_id, value_json FROM custom_field_values
         WHERE target_type = 'unit' AND target_id = ? ORDER BY definition_id`,
      )
      .all(id),
    clips: db
      .prepare(
        `SELECT unit_text_audios.id AS id, unit_text_audios.unit_text_id AS textId,
                unit_text_audios.file_id AS fileId, unit_text_audios.position AS position
         FROM unit_text_audios
         JOIN unit_texts ON unit_texts.id = unit_text_audios.unit_text_id
         WHERE unit_texts.unit_id = ?
         ORDER BY unit_text_audios.position, unit_text_audios.id`,
      )
      .all(id),
  }));
  return createHash('sha256').update(JSON.stringify(parts)).digest('hex');
}

function liveUnit(db: SqliteDatabase, id: string): LiveUnit {
  const row = db
    .prepare(
      `SELECT id, layer_id, speaker_id, parent_unit_id, start_ms, end_ms, confidence,
              skip_processing, source_range_review_required, sort_order, created_at,
              analysis_graph_json, analysis_generation, graph_fingerprint
       FROM units WHERE id = ?`,
    )
    .get(id) as LiveUnit | undefined;
  if (!row) throw new Error('unit is missing');
  return row;
}

function textsOf(db: SqliteDatabase, unitId: string): TextRow[] {
  return db
    .prepare(
      `SELECT id, layer_id, role, body, provenance_json, self_certainty, form_ranges_json
       FROM unit_texts WHERE unit_id = ?`,
    )
    .all(unitId) as TextRow[];
}

function textDraftsOf(db: SqliteDatabase, unitId: string): TextDraftRow[] {
  return db
    .prepare(
      `SELECT unit_id, layer_id, raw_input, base_body, base_text_id, base_form_revision, base_layer_language_basis, base_role, basis_needs_review, provenance_json, updated_at
       FROM unit_text_drafts WHERE unit_id = ? ORDER BY layer_id`,
    )
    .all(unitId) as TextDraftRow[];
}

export function assertSplitDraftsUnchanged(db: SqliteDatabase, undo: UnitSplitUndo): void {
  // The history snapshot and these rows follow the same unit traversal and layer order.
  const drafts = undo.removed.flatMap(({ unit }) => textDraftsOf(db, unit.id));
  if (JSON.stringify(drafts) !== JSON.stringify(undo.textDrafts))
    throw new Error('split redo is stale');
}

function receiptsOf(db: SqliteDatabase, unitId: string): SaveReceiptRow[] {
  return db
    .prepare(
      `SELECT operation_id, digest, unit_id, layer_id, committed_at
       FROM text_save_receipts WHERE unit_id = ?`,
    )
    .all(unitId) as SaveReceiptRow[];
}

function readGraphText(json: string | null): string | null {
  if (json === null) return null;
  const parsed = JSON.parse(json) as { text?: unknown };
  return typeof parsed.text === 'string' ? parsed.text : null;
}

function capturedMaterial(
  db: SqliteDatabase,
  unitId: string,
  keepGraph: boolean,
  graphText: string | null,
) {
  if (keepGraph || graphText === null) return null;
  try {
    return readAnalysisMaterial(db, unitId);
  } catch {
    return null;
  }
}

function analysisTargets(
  db: SqliteDatabase,
  unitId: string,
  graph: Parameters<typeof analysisGraphNodeIds>[0],
  json: string,
): string[] {
  const tokenIds = (
    db.prepare('SELECT id FROM tokens WHERE unit_id = ?').all(unitId) as { id: string }[]
  ).map((row) => row.id);
  const morphemeIds =
    tokenIds.length === 0
      ? []
      : (
          db
            .prepare(
              `SELECT id FROM morphemes WHERE token_id IN (${tokenIds.map(() => '?').join(', ')})`,
            )
            .all(...tokenIds) as { id: string }[]
        ).map((row) => row.id);
  return [
    ...new Set([
      ...(graph ? analysisGraphNodeIds(graph) : nodeIdsFromJson(json)),
      ...tokenIds,
      ...morphemeIds,
    ]),
  ];
}

function nodeIdsFromJson(json: string): string[] {
  const parsed = JSON.parse(json) as { nodes?: { id?: unknown }[] };
  return (parsed.nodes ?? []).flatMap((node) => (typeof node.id === 'string' ? [node.id] : []));
}

function layerRole(db: SqliteDatabase, layerId: string): string {
  const row = db.prepare('SELECT content_type FROM layers WHERE id = ?').get(layerId) as
    { content_type: string } | undefined;
  if (!row) throw new Error('unit is missing');
  return row.content_type;
}

// History reuses the half IDs. Derive new carriers from them so later record edits can replay.
function splitTextId(unitId: string, layerId: string, role: string): string {
  return createHash('sha256')
    .update(JSON.stringify(['jieyu/split/text', unitId, layerId, role]))
    .digest('hex');
}

function insertText(
  db: SqliteDatabase,
  unitId: string,
  layerId: string,
  role: string,
  body: string,
  now: string,
): void {
  assertUnitTextRoleFree(db, unitId, role, layerId);
  db.prepare(
    `INSERT INTO unit_texts (id, unit_id, layer_id, role, body, updated_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ).run(splitTextId(unitId, layerId, role), unitId, layerId, role, body, now);
}

function parkUnit(db: SqliteDatabase, id: string): void {
  const row = db.prepare('SELECT layer_id FROM units WHERE id = ?').get(id) as
    { layer_id: string } | undefined;
  if (!row) return;
  db.prepare('UPDATE units SET start_ms = NULL, end_ms = NULL, sort_order = ? WHERE id = ?').run(
    nextSort(db, row.layer_id),
    id,
  );
}

function insertRemovedContents(db: SqliteDatabase, removed: RemovedUnit): void {
  const unitId = removed.unit.id;
  // A clearing split detaches these rows and keeps their ids. Drop the detached copies so the snapshot can restore them.
  for (const link of removed.links) {
    db.prepare('DELETE FROM token_lexeme_links WHERE id = ?').run(link.id);
  }
  db.prepare('DELETE FROM units WHERE id = ?').run(unitId);
  insertRemovedUnit(db, removed);
}

function restoreDrafts(db: SqliteDatabase, undo: UnitSplitUndo): void {
  const text = db.prepare(
    `INSERT INTO unit_text_drafts (
       unit_id, layer_id, raw_input, base_body, base_text_id, base_form_revision, base_layer_language_basis, base_role, basis_needs_review, provenance_json, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const row of undo.textDrafts) {
    text.run(
      row.unit_id,
      row.layer_id,
      row.raw_input,
      row.base_body,
      row.base_text_id,
      row.base_form_revision,
      row.base_layer_language_basis,
      row.base_role,
      row.basis_needs_review,
      row.provenance_json,
      row.updated_at,
    );
  }
  const receipt = db.prepare(
    `INSERT INTO text_save_receipts (operation_id, digest, unit_id, layer_id, committed_at)
     VALUES (?, ?, ?, ?, ?)`,
  );
  for (const row of undo.saveReceipts) {
    receipt.run(row.operation_id, row.digest, row.unit_id, row.layer_id, row.committed_at);
  }
}

function nextSort(db: SqliteDatabase, layerId: string): number {
  return temporaryOrder(db, layerId);
}

function manuscriptOf(
  db: SqliteDatabase,
  unitId: string,
): { manuscriptId: string; generation: number } {
  const row = db
    .prepare(
      `SELECT manuscripts.id AS manuscriptId, manuscripts.generation AS generation
       FROM units
       JOIN layers ON layers.id = units.layer_id
       JOIN manuscripts ON manuscripts.id = layers.manuscript_id
       WHERE units.id = ?`,
    )
    .get(unitId) as { manuscriptId: string; generation: number } | undefined;
  if (!row) throw new Error('unit is missing');
  return row;
}

function generationOf(db: SqliteDatabase, manuscriptId: string): number {
  const row = db.prepare('SELECT generation FROM manuscripts WHERE id = ?').get(manuscriptId) as
    { generation: number } | undefined;
  if (!row) throw new Error('unit is missing');
  return row.generation;
}

function bumpGeneration(db: SqliteDatabase, manuscriptId: string, now: string): void {
  db.prepare('UPDATE manuscripts SET generation = generation + 1, updated_at = ? WHERE id = ?').run(
    now,
    manuscriptId,
  );
}
