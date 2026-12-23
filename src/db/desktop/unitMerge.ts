import { readRecipients, recipientsOf, equalRecipients, writeRecipients } from './unitRecipients';
import type { RecipientSelection } from '../../desktop/speakerAssignmentBasis';
import { combineFormRanges, readFormRanges } from './segmentFormRanges';
import { combineTextLanguages } from './textLanguageTransforms';
import { layerLanguageBasis } from './unitTextIdentity';
import {
  readTextLanguageRanges,
  readTextLanguageRangesBatch,
  readLayerLanguageNames,
} from './textLanguageWrite';
import { readUnitTextDraft } from './textSave';
import { rejectPendingUnitEdit } from './sourceAlignmentGuard';
import {
  describeMergeRecords,
  writeMergeRecords,
  type MergeRecordChoice,
  type MergeRecordConflict,
} from './unitRecordTransforms';

import { temporaryOrder } from './unitOrder';
import { unitTreeTimes, descendantTimes, type DescendantTime } from './unitTimeTree';
import { resolveUnitTextContext } from './unitTextLayers';
import {
  editorText,
  textPlan,
  writeTextRowMaps,
  writeTexts,
  type UnitMergeTextDraftRow,
} from './unitMergeTexts';
import {
  mergedFields,
  retargetInbound,
  refsIntact,
  fieldMap,
  type MovedRef,
} from './unitMergeReferences';
import { textsOf, afterFingerprint } from './unitMergeFingerprint';
import { createHash, randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import {
  clearAnalysisProjection,
  insertReviewSnapshot,
  readAnalysisMaterial,
} from './analysisCandidates';
import { missingUnitFields, writeRequiredFieldValues } from './customFields';
import { getSettings, replaceSettings } from './settings';
import { audiosOfText } from './unitTextAudios';
import {
  deleteUnitTree,
  insertRemovedUnit,
  readRemovedUnit,
  shiftSortOrders,
  type RemovedUnit,
} from './unitSpan';
import { readStoredUnit, type Unit } from './units';

type SqliteDatabase = InstanceType<typeof Database>;

export interface UnitMergeInput {
  recipientSource?: string;
  recordChoices?: MergeRecordChoice[];
  unitIds?: string[];
  textOverrides?: { layerId: string; text: string }[];
  keepId: string;
  removeId: string;
  operationId?: string;
  separator?: string;
  discardAudioIds?: string[];
  baseline?: string;
  /** Redo reuses the id from the first merge. */
  newId?: string;
  /** Visible text frozen when the confirm dialog opened, for this layer only. */
  textLayerId?: string;
  keepText?: string;
  removeText?: string;
}

interface ChildUnit {
  id: string;
  layer_id: string;
  speaker_id: string | null;
  parent_unit_id: string;
  start_ms: number | null;
  end_ms: number | null;
}

export interface UnitMergeUndo {
  recipientSource?: string;
  recordChoices?: MergeRecordChoice[];
  sources: RemovedUnit[];
  textOverrides?: { layerId: string; text: string }[];
  operationId: string;
  newId: string;
  manuscriptId: string;
  manuscriptGeneration: number;
  earlier: RemovedUnit;
  later: RemovedUnit;
  separator: string;
  discardAudioIds: string[];
  fingerprint: string;
  children: { id: string; parentId: string }[];
  clearedTimes?: DescendantTime[];
  drafts: UnitMergeTextDraftRow[];
  refs: MovedRef[];
  saveReceipts: SaveReceiptRow[];
  textLayerId?: string;
  keepText?: string;
  removeText?: string;
}

interface SaveReceiptRow {
  operation_id: string;
  digest: string;
  unit_id: string;
  layer_id: string;
  committed_at: string;
}

type Side = RemovedUnit;

export interface MergeClip {
  id: string;
  unitId: string;
  layerId: string;
  fileId: string;
}

export interface MergeTextPreview {
  formRanges?: readonly import('./segmentFormRanges').SegmentFormRange[];
  languageRanges?: import('./textLanguageRanges').TextLanguageRange[];
  languageNames?: Record<string, Record<string, string>>;
  defaultLanguageId?: string;
  draftNeedsReview?: boolean;
  layerId: string;
  name: Record<string, string>;
  official: string;
  draft: string | null;
  result: string;
}

export interface MergePreview {
  recipientConflict?: (RecipientSelection & { unitId: string })[];
  recordConflicts?: MergeRecordConflict[];
  recordCount?: number;
  unitIds: string[];
  texts: MergeTextPreview[];
  keepId: string;
  removeId: string;
  gapMs: number;
  /** Stored intervals discarded because a neighbor has no time. Empty when the result keeps a span. */
  droppedTimes: {
    unitId: string;
    layerId: string;
    layerName: Record<string, string>;
    text: string;
    startMs: number;
    endMs: number;
  }[];
  noteCount: number;
  separator: string;
  baseline: string;
  earlier: MergeClip[];
  later: MergeClip[];
}

function recipientConflict(sources: Side[]) {
  const first = sources[0]!.unit;
  if (sources.every(({ unit }) => equalRecipients(unit, first))) return {};
  return {
    recipientConflict: sources.map(({ unit }) => ({ unitId: unit.id, ...recipientsOf(unit) })),
  };
}

export function mergePreview(
  db: SqliteDatabase,
  input: { keepId: string; removeId: string; unitIds?: string[]; discardAudioIds?: string[] },
): MergePreview {
  const sources = orderedSources(db, input);
  const earlier = sources[0]!;
  const later = sources.at(-1)!;
  const ids = sources.map((side) => side.unit.id);
  const timed = sources.every((side) => side.unit.start_ms !== null && side.unit.end_ms !== null);
  return {
    unitIds: ids,
    ...describeMergeRecords(sources),
    ...recipientConflict(sources),
    keepId: earlier.unit.id,
    removeId: later.unit.id,
    gapMs: timed
      ? sources
          .slice(1)
          .reduce(
            (total, side, index) => total + (side.unit.start_ms! - sources[index]!.unit.end_ms!),
            0,
          )
      : 0,
    droppedTimes: timed
      ? []
      : unitTreeTimes(db, ids).flatMap((row) =>
          row.startMs === null || row.endMs === null
            ? []
            : [
                {
                  unitId: row.id,
                  layerId: row.layerId,
                  layerName: row.layerName,
                  text: row.text,
                  startMs: row.startMs,
                  endMs: row.endMs,
                },
              ],
        ),
    noteCount: noteCountOf(db, ...ids),
    separator: ' ',
    baseline: mergeBaseline(db, input),
    texts: previewTexts(db, sources),
    earlier: clipsOf(db, earlier.unit.id),
    later: sources.slice(1).flatMap((side) => clipsOf(db, side.unit.id)),
  };
}

function previewTexts(db: SqliteDatabase, sources: readonly Side[]): MergeTextPreview[] {
  const drafts = draftsOf(db, ...sources.map((side) => side.unit.id));
  const layerIds = new Set(
    [...sources.flatMap((side) => side.texts), ...drafts].map((row) => row.layer_id),
  );
  const join = (bodies: string[]) => bodies.filter((body) => body !== '').join(' ');
  // Recycled spellings still follow the merged unit, but are not editable in the preview.
  const active = db.prepare('SELECT 1 FROM layers WHERE id=? AND deleted_at IS NULL');
  for (const id of layerIds) if (active.get(id) === undefined) layerIds.delete(id);
  return [...layerIds].map((layerId) => {
    const official = sources.map(
      (side) => side.texts.find((row) => row.layer_id === layerId)?.body ?? '',
    );
    const selected = sources.map((side) =>
      drafts.find((row) => row.unit_id === side.unit.id && row.layer_id === layerId),
    );
    const result = join(official.map((body, index) => selected[index]?.raw_input ?? body));
    const layer = db
      .prepare('SELECT name_json,language_id FROM layers WHERE id = ?')
      .get(layerId) as {
      name_json: string;
      language_id: string;
    };
    return {
      layerId,
      name: JSON.parse(layer.name_json) as Record<string, string>,
      formRanges: combineFormRanges(
        sources.map((side, index) => ({
          body: selected[index]?.raw_input ?? official[index]!,
          original: official[index]!,
          ranges: readFormRanges(side.texts.find((t) => t.layer_id === layerId)?.form_ranges_json),
        })),
        ' ',
        result,
      ),
      languageRanges: combineTextLanguages(
        sources.map((side, index) => ({
          body: selected[index]?.raw_input ?? official[index]!,
          original: official[index]!,
          ranges: (() => {
            const t = side.texts.find((t) => t.layer_id === layerId);
            return t ? readTextLanguageRanges(db, t.id) : [];
          })(),
        })),
        ' ',
        result,
        layer.language_id,
      ),
      languageNames: readLayerLanguageNames(db, layerId),
      defaultLanguageId: layer.language_id,
      draftNeedsReview: sources.some(
        (side) => readUnitTextDraft(db, side.unit.id, layerId)?.matchesCurrent === false,
      ),
      official: join(official),
      draft: selected.some(Boolean) ? result : null,
      result,
    };
  });
}

export function mergeBaseline(
  db: SqliteDatabase,
  input: { keepId: string; removeId: string; unitIds?: string[]; discardAudioIds?: string[] },
): string {
  const sources = orderedSources(db, input);
  const ids = sources.map((side) => side.unit.id);
  const children = childrenOf(db, ...ids);
  const drafts = draftsOf(db, ...ids);
  const texts = sources.flatMap((side) => side.texts);
  const ranges = readTextLanguageRangesBatch(
    db,
    texts.map((row) => row.id),
  );
  const languageLayers = new Set([...texts, ...drafts].map((row) => row.layer_id));
  const payload = {
    ids,
    languages: [...languageLayers].sort().map((id) => [id, layerLanguageBasis(db, id)]),
    units: sources
      .map((side) => side.unit)
      .map((unit) => ({
        people: readRecipients(db, unit.id),
        speaker: unit.speaker_id,
        start: unit.start_ms,
        end: unit.end_ms,
        parent: unit.parent_unit_id,
        fingerprint: unit.graph_fingerprint,
      })),
    between: sources.slice(1).flatMap((side, index) => {
      const previous = sources[index]!;
      return [...betweenIds(db, previous, side), ...betweenSort(db, previous, side)];
    }),
    descendants: descendantTimes(db, ids),
    children: children.map((child) => ({
      id: child.id,
      parent: child.parent_unit_id,
      start: child.start_ms,
      end: child.end_ms,
      texts: textsOf(db, child.id),
    })),
    notes: sources.flatMap((side) => side.notes),
    texts: sources.map((side) =>
      side.texts.map((row) => ({
        id: row.id,
        layer: row.layer_id,
        body: row.body,
        languageRanges: ranges.get(row.id) ?? [],
        formRanges: row.form_ranges_json,
        provenance: row.provenance_json,
        selfCertainty: row.self_certainty,
        ungrammatical: row.ungrammatical,
        actualForm: row.actual_form,
        targetForm: row.target_form,
      })),
    ),
    drafts,
    fields: sources.map((side) => fieldMap(db, side.unit.id)),
    clips: sources.map((side) =>
      side.texts.map((row) => audiosOfText(db, row.id).map((clip) => clip.id)),
    ),
    discard: [...(input.discardAudioIds ?? [])].sort(),
  };
  return createHash('sha256').update(JSON.stringify(payload)).digest('hex');
}

export function mergeUnits(
  db: SqliteDatabase,
  input: UnitMergeInput,
  afterWrite?: () => void,
): { unit: Unit; undo: UnitMergeUndo } {
  const write = db.transaction(() => {
    rejectPendingUnitEdit(db, input.keepId);
    if (
      input.baseline !== undefined &&
      input.baseline !==
        mergeBaseline(db, {
          keepId: input.keepId,
          removeId: input.removeId,
          ...(input.unitIds === undefined ? {} : { unitIds: input.unitIds }),
          ...(input.discardAudioIds === undefined
            ? {}
            : { discardAudioIds: input.discardAudioIds }),
        })
    ) {
      throw new Error('merge baseline changed');
    }
    const sources = orderedSources(db, input);
    if (
      ((input.recordChoices?.length ?? 0) > 0 || input.recipientSource !== undefined) &&
      input.baseline === undefined &&
      input.newId === undefined
    )
      throw new Error('merge records require confirmation');
    const earlier = sources[0]!;
    const later = sources.at(-1)!;
    const ids = sources.map((side) => side.unit.id);

    const conflict = recipientConflict(sources).recipientConflict;
    const choice = conflict?.find((row) => row.unitId === input.recipientSource);
    if (conflict ? !choice : input.recipientSource !== undefined)
      throw Error('merge recipient choice required');
    const selection = choice ?? earlier.unit;
    const children = childrenOf(db, ...ids);
    const timed = sources.every((side) => side.unit.start_ms !== null && side.unit.end_ms !== null);
    const start = timed ? earlier.unit.start_ms : null;
    const end = timed ? later.unit.end_ms : null;
    const clearedTimes = timed ? [] : descendantTimes(db, ids);
    if (timed) assertChildren(children, start, end);
    const separator = chosenSeparator(db, input.separator);
    const drafts = draftsOf(db, ...ids);
    if (drafts.length > 0 && input.baseline === undefined && input.newId === undefined)
      throw new Error('merge drafts require confirmation');
    const saveReceipts = receiptsOf(db, ...ids);
    const editor = editorText(input);
    if (editor !== undefined)
      for (const side of sources) resolveUnitTextContext(db, side.unit.id, editor.layerId);
    if (input.newId === undefined)
      for (const override of input.textOverrides ?? [])
        resolveUnitTextContext(db, earlier.unit.id, override.layerId);
    if (input.newId === undefined)
      for (const side of sources)
        for (const row of draftsOf(db, side.unit.id)) {
          if (readUnitTextDraft(db, side.unit.id, row.layer_id)?.matchesCurrent === false)
            throw new Error('text draft conflicts');
        }
    const newId = input.newId ?? randomUUID();
    const plan = textPlan(
      db,
      sources,
      drafts,
      separator,
      input.discardAudioIds ?? [],
      editor,
      input.textOverrides ?? [],
      newId,
    );
    const body = plan.bodyOf(earlier.unit.layer_id);
    const graphSources = sources.filter((side) => side.unit.analysis_graph_json !== null);
    const graph =
      graphSources.length === 1 && graphText(graphSources[0]!.unit.analysis_graph_json) === body
        ? graphSources[0]!
        : null;
    const materials = new Map<string, ReturnType<typeof readAnalysisMaterial>>();
    for (const side of graphSources)
      if (side !== graph) materials.set(side.unit.id, readAnalysisMaterial(db, side.unit.id));
    const operationId = input.operationId ?? randomUUID();
    const now = new Date().toISOString();
    const place = manuscriptOf(db, earlier.unit.id);
    for (const row of clearedTimes) {
      db.prepare(
        'UPDATE units SET start_ms = NULL, end_ms = NULL, updated_at = ? WHERE id = ?',
      ).run(now, row.id);
      if (db.prepare('SELECT 1 FROM unit_time_drafts WHERE unit_id = ?').get(row.id) !== undefined)
        throw new Error('unit has a time draft');
    }
    parkUnits(db, ...ids);
    for (const side of sources.slice(1).reverse())
      shiftSortOrders(db, earlier.unit.layer_id, side.unit.sort_order, 'down', ids, 'gt');
    insertMergedUnit(
      db,
      newId,
      earlier,
      start,
      end,
      graph?.unit ?? null,
      now,
      sources.some((side) => side.unit.skip_processing === 1),
      sources.some((side) => side.unit.source_range_review_required === 1),
    );
    db.prepare(
      `UPDATE units SET parent_unit_id = ? WHERE parent_unit_id IN (${ids.map(() => '?').join(',')})`,
    ).run(newId, ...ids);
    writeTexts(db, newId, plan, now);
    if (earlier.unit.parent_unit_id === null) writeRecipients(db, newId, selection);
    writeMergeRecords(db, newId, sources, input.recordChoices ?? []);
    writeTextRowMaps(db, operationId, plan, now);
    const spanMap = db.prepare(
      "INSERT INTO unit_span_maps (operation_id, kind, old_id, new_id, created_at) VALUES (?, 'merge', ?, ?, ?)",
    );
    for (const id of ids) spanMap.run(operationId, id, newId, now);
    for (const side of sources) {
      const material = materials.get(side.unit.id);
      if (material !== undefined) {
        insertReviewSnapshot(db, { ...material, unitId: newId });
        clearAnalysisProjection(db, side.unit.id);
      } else if (side === graph) {
        db.prepare('UPDATE tokens SET unit_id = ? WHERE unit_id = ?').run(newId, side.unit.id);
        db.prepare(
          "UPDATE units SET analysis_graph_json = NULL, graph_fingerprint = '', analysis_generation = 0 WHERE id = ?",
        ).run(side.unit.id);
      }
    }
    db.prepare(
      `UPDATE analysis_candidates SET unit_id = ? WHERE unit_id IN (${ids.map(() => '?').join(',')})`,
    ).run(newId, ...ids);
    db.prepare(
      `UPDATE analysis_candidates
       SET status = 'rejected', updated_at = ?
       WHERE unit_id = ? AND kind = 'suggestion' AND status = 'pending'`,
    ).run(now, newId);
    db.prepare(
      `UPDATE notes SET unit_id = ? WHERE unit_id IN (${ids.map(() => '?').join(',')})`,
    ).run(newId, ...ids);
    for (const move of plan.noteMoves) {
      db.prepare('UPDATE notes SET unit_text_id = ? WHERE unit_text_id = ?').run(
        move.to,
        move.from,
      );
    }
    writeRequiredFieldValues(db, 'unit', newId, mergedFields(db, ids, newId));
    const refs = retargetInbound(db, ids, newId);
    for (const id of ids) deleteUnitTree(db, id);
    if (missingUnitFields(db, newId).length > 0)
      throw new Error('unit is missing a required field');
    storeSeparator(db, input.separator);
    bumpGeneration(db, place.manuscriptId, now);
    afterWrite?.();
    const unit = readStoredUnit(db, newId);
    if (
      !unit ||
      readStoredUnit(db, earlier.unit.id) !== null ||
      readStoredUnit(db, later.unit.id) !== null ||
      unit.startMs !== start ||
      unit.endMs !== end ||
      (earlier.unit.parent_unit_id === null && !equalRecipients(unit, selection)) ||
      unit.text !== body
    ) {
      throw new Error('unit merge readback failed');
    }
    return {
      unit,
      undo: {
        operationId,
        ...(input.textOverrides === undefined ? {} : { textOverrides: input.textOverrides }),
        ...(input.recipientSource === undefined ? {} : { recipientSource: input.recipientSource }),
        ...(input.recordChoices === undefined ? {} : { recordChoices: input.recordChoices }),
        ...(editor === undefined
          ? {}
          : {
              textLayerId: editor.layerId,
              keepText: editor.keep,
              removeText: editor.remove,
            }),
        newId,
        manuscriptId: place.manuscriptId,
        manuscriptGeneration: place.generation + 1,
        sources,
        earlier,
        later,
        separator,
        discardAudioIds: [...(input.discardAudioIds ?? [])],
        fingerprint: afterFingerprint(db, newId),
        clearedTimes,
        children: children.map((child) => ({ id: child.id, parentId: child.parent_unit_id })),
        drafts,
        refs,
        saveReceipts,
      },
    };
  });
  return write();
}

export function undoMerge(db: SqliteDatabase, undo: UnitMergeUndo, afterWrite?: () => void): Unit {
  const write = db.transaction(() => {
    if (afterFingerprint(db, undo.newId) !== undo.fingerprint || !refsIntact(db, undo.refs)) {
      throw new Error('unit merge undo is stale');
    }
    const layerId = undo.earlier.unit.layer_id;
    // The deferred parent key permits replacement in one transaction. A subdivision
    // must never be promoted to an independent root, even during history replay.
    deleteUnitTree(db, undo.newId);
    for (const side of undo.sources.slice(1))
      shiftSortOrders(db, layerId, side.unit.sort_order, 'up', [], 'gte');
    for (const side of undo.sources) insertRemovedUnit(db, side);
    const restoreParent = db.prepare('UPDATE units SET parent_unit_id = ? WHERE id = ?');
    for (const child of undo.children) restoreParent.run(child.parentId, child.id);
    for (const row of undo.clearedTimes ?? []) {
      db.prepare('UPDATE units SET start_ms = ?, end_ms = ? WHERE id = ?').run(
        row.startMs,
        row.endMs,
        row.id,
      );
    }
    const restoreDraft = db.prepare(
      `INSERT INTO unit_text_drafts (
        unit_id, layer_id, raw_input, base_body, base_text_id, base_form_revision, base_layer_language_basis, base_role, basis_needs_review, provenance_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const draft of undo.drafts) {
      restoreDraft.run(
        draft.unit_id,
        draft.layer_id,
        draft.raw_input,
        draft.base_body,
        draft.base_text_id,
        draft.base_form_revision,
        draft.base_layer_language_basis,
        draft.base_role,
        draft.basis_needs_review,
        draft.provenance_json,
        draft.updated_at,
      );
    }
    const restoreReceipt = db.prepare(
      `INSERT INTO text_save_receipts (operation_id, digest, unit_id, layer_id, committed_at)
       VALUES (?, ?, ?, ?, ?)`,
    );
    for (const row of undo.saveReceipts) {
      restoreReceipt.run(row.operation_id, row.digest, row.unit_id, row.layer_id, row.committed_at);
    }
    const restoreRef = db.prepare(
      `UPDATE custom_field_values
       SET value_json = ?, updated_at = ?
       WHERE definition_id = ? AND target_type = ? AND target_id = ?`,
    );
    for (const ref of undo.refs) {
      restoreRef.run(ref.valueJson, ref.updatedAt, ref.definitionId, ref.targetType, ref.targetId);
    }
    const now = new Date().toISOString();
    db.prepare('DELETE FROM unit_span_maps WHERE operation_id = ?').run(undo.operationId);
    bumpGeneration(db, undo.manuscriptId, now);
    afterWrite?.();
    const earlier = readStoredUnit(db, undo.earlier.unit.id);
    const later = readStoredUnit(db, undo.later.unit.id);
    if (!earlier || !later || readStoredUnit(db, undo.newId) !== null) {
      throw new Error('unit merge undo readback failed');
    }
    return earlier;
  });
  return write();
}

function timedSide(side: Side): boolean {
  return side.unit.start_ms !== null && side.unit.end_ms !== null;
}

function assertPair(db: SqliteDatabase, earlier: Side, later: Side): void {
  if (earlier.unit.layer_id !== later.unit.layer_id) {
    throw new Error('units are not in the same layer');
  }
  if (earlier.unit.speaker_id !== later.unit.speaker_id) {
    throw new Error('units do not share a speaker');
  }
  if (earlier.unit.parent_unit_id !== later.unit.parent_unit_id) {
    throw new Error('units do not share a parent');
  }
  if (later.unit.sort_order <= earlier.unit.sort_order) {
    throw new Error('timed units are out of sort order');
  }
  if (betweenSort(db, earlier, later).length > 0) throw new Error('a unit sits between the pair');
  if (timedSide(earlier) && timedSide(later)) {
    if ((earlier.unit.end_ms as number) > (later.unit.start_ms as number)) {
      throw new Error('units are not adjacent');
    }
  }
  const drafted = db
    .prepare('SELECT COUNT(*) AS n FROM unit_time_drafts WHERE unit_id IN (?, ?)')
    .get(earlier.unit.id, later.unit.id) as { n: number };
  if (drafted.n > 0) throw new Error('unit has a time draft');
  if (betweenIds(db, earlier, later).length > 0) throw new Error('a unit sits between the pair');
}

function betweenSort(db: SqliteDatabase, earlier: Side, later: Side): string[] {
  const rows = db
    .prepare(
      `SELECT id FROM units
       WHERE layer_id = ? AND id NOT IN (?, ?)
         AND sort_order > ? AND sort_order < ?
         AND ((speaker_id IS NULL AND ? IS NULL) OR speaker_id = ?)
       ORDER BY sort_order, id`,
    )
    .all(
      earlier.unit.layer_id,
      earlier.unit.id,
      later.unit.id,
      earlier.unit.sort_order,
      later.unit.sort_order,
      earlier.unit.speaker_id,
      earlier.unit.speaker_id,
    ) as { id: string }[];
  return rows.map((row) => row.id);
}

function betweenIds(db: SqliteDatabase, earlier: Side, later: Side): string[] {
  if (earlier.unit.end_ms === null || later.unit.start_ms === null) return [];
  const rows = db
    .prepare(
      `SELECT id FROM units
       WHERE layer_id = ? AND id NOT IN (?, ?)
         AND start_ms IS NOT NULL
         AND start_ms >= ? AND start_ms <= ?
         AND (? IS NULL OR end_ms <= ?)
         AND (? IS NULL OR speaker_id = ?)
       ORDER BY start_ms, id`,
    )
    .all(
      earlier.unit.layer_id,
      earlier.unit.id,
      later.unit.id,
      earlier.unit.speaker_id === null ? earlier.unit.start_ms : earlier.unit.end_ms,
      later.unit.start_ms,
      earlier.unit.speaker_id,
      later.unit.start_ms,
      earlier.unit.speaker_id,
      earlier.unit.speaker_id,
    ) as { id: string }[];
  return rows.map((row) => row.id);
}

function childrenOf(db: SqliteDatabase, ...ids: string[]): ChildUnit[] {
  return db
    .prepare(
      `SELECT id, layer_id, speaker_id, parent_unit_id, start_ms, end_ms
       FROM units WHERE parent_unit_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`,
    )
    .all(...ids) as ChildUnit[];
}

function assertChildren(children: ChildUnit[], start: number | null, end: number | null): void {
  for (const child of children) {
    if (child.start_ms === null || child.end_ms === null || start === null || end === null)
      continue;
    if (child.start_ms < start || child.end_ms > end) {
      throw new Error('a child falls outside the merged span');
    }
  }
  for (let i = 0; i < children.length; i += 1) {
    for (let j = i + 1; j < children.length; j += 1) {
      const left = children[i];
      const right = children[j];
      if (!left || !right) continue;
      if (left.layer_id !== right.layer_id || left.speaker_id !== right.speaker_id) continue;
      if (
        left.start_ms === null ||
        left.end_ms === null ||
        right.start_ms === null ||
        right.end_ms === null
      ) {
        continue;
      }
      if (left.start_ms < right.end_ms && right.start_ms < left.end_ms) {
        throw new Error('child intervals overlap');
      }
    }
  }
}

function graphText(json: string | null): string | null {
  if (json === null) return null;
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== 'object' || parsed === null || !('text' in parsed)) return null;
  const text = (parsed as { text: unknown }).text;
  return typeof text === 'string' ? text : null;
}

function insertMergedUnit(
  db: SqliteDatabase,
  newId: string,
  earlier: Side,
  start: number | null,
  end: number | null,
  graph: Side['unit'] | null,
  now: string,
  skipped: boolean,
  reviewRequired: boolean,
): void {
  db.prepare(
    `INSERT INTO units (
      id, layer_id, speaker_id, parent_unit_id, start_ms, end_ms, confidence, skip_processing,
      source_range_review_required, sort_order, created_at, updated_at, analysis_graph_json,
      analysis_generation, graph_fingerprint
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    newId,
    earlier.unit.layer_id,
    earlier.unit.speaker_id,
    earlier.unit.parent_unit_id,
    start,
    end,
    skipped ? 1 : 0,
    reviewRequired ? 1 : 0,
    earlier.unit.sort_order,
    earlier.unit.created_at,
    now,
    graph?.analysis_graph_json ?? null,
    graph?.analysis_generation ?? 0,
    graph?.graph_fingerprint ?? '',
  );
}

function parkUnits(db: SqliteDatabase, ...ids: string[]): void {
  for (const id of ids) {
    const row = db.prepare('SELECT layer_id FROM units WHERE id = ?').get(id) as
      { layer_id: string } | undefined;
    if (!row) throw new Error('unit is missing');
    const order = temporaryOrder(db, row.layer_id);
    db.prepare('UPDATE units SET start_ms = NULL, end_ms = NULL, sort_order = ? WHERE id = ?').run(
      order,
      id,
    );
  }
}

function chosenSeparator(db: SqliteDatabase, separator: string | undefined): string {
  if (separator !== undefined) return separator;
  const stored = readSeparator(db);
  return stored ?? ' ';
}

function storeSeparator(db: SqliteDatabase, separator: string | undefined): void {
  if (separator === undefined) return;
  const project = db.prepare('SELECT id FROM project').get() as { id: string } | undefined;
  if (project === undefined) return;
  const settings = getSettings(db, project.id) ?? {};
  const stored = typeof settings.mergeSeparator === 'string' ? settings.mergeSeparator : ' ';
  if (separator === stored) return;
  replaceSettings(db, project.id, { ...settings, mergeSeparator: separator });
}

function readSeparator(db: SqliteDatabase): string | null {
  const project = db.prepare('SELECT id FROM project').get() as { id: string } | undefined;
  if (project === undefined) return null;
  const settings = getSettings(db, project.id);
  const value = settings?.mergeSeparator;
  return typeof value === 'string' ? value : null;
}

function draftsOf(db: SqliteDatabase, ...ids: string[]): UnitMergeTextDraftRow[] {
  return db
    .prepare(
      `SELECT unit_id, layer_id, raw_input, base_body, base_text_id, base_form_revision, base_layer_language_basis, base_role, basis_needs_review, provenance_json, updated_at
       FROM unit_text_drafts WHERE unit_id IN (${ids.map(() => '?').join(',')}) ORDER BY unit_id, layer_id`,
    )
    .all(...ids) as UnitMergeTextDraftRow[];
}

function receiptsOf(db: SqliteDatabase, ...ids: string[]): SaveReceiptRow[] {
  return db
    .prepare(
      `SELECT operation_id, digest, unit_id, layer_id, committed_at
       FROM text_save_receipts WHERE unit_id IN (${ids.map(() => '?').join(',')}) ORDER BY operation_id`,
    )
    .all(...ids) as SaveReceiptRow[];
}

function clipsOf(db: SqliteDatabase, unitId: string): MergeClip[] {
  return db
    .prepare(
      `SELECT unit_text_audios.id AS id, unit_texts.unit_id AS unitId,
              unit_texts.layer_id AS layerId, unit_text_audios.file_id AS fileId
       FROM unit_text_audios
       JOIN unit_texts ON unit_texts.id = unit_text_audios.unit_text_id
       WHERE unit_texts.unit_id = ?
       ORDER BY unit_text_audios.position, unit_text_audios.id`,
    )
    .all(unitId) as MergeClip[];
}

function noteCountOf(db: SqliteDatabase, ...ids: string[]): number {
  const row = db
    .prepare(
      `SELECT COUNT(DISTINCT notes.id) AS n FROM notes
       WHERE notes.unit_id IN (${ids.map(() => '?').join(',')})
          OR notes.unit_text_id IN (SELECT id FROM unit_texts WHERE unit_id IN (${ids.map(() => '?').join(',')}))`,
    )
    .get(...ids, ...ids) as { n: number };
  return row.n;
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

function bumpGeneration(db: SqliteDatabase, manuscriptId: string, now: string): void {
  db.prepare('UPDATE manuscripts SET generation = generation + 1, updated_at = ? WHERE id = ?').run(
    now,
    manuscriptId,
  );
}

function orderedSources(
  db: SqliteDatabase,
  input: { keepId: string; removeId: string; unitIds?: string[] },
): Side[] {
  const ids = input.unitIds ?? [input.keepId, input.removeId];
  if (
    ids.length < 2 ||
    new Set(ids).size !== ids.length ||
    !ids.includes(input.keepId) ||
    !ids.includes(input.removeId)
  )
    throw new Error('invalid merge targets');
  for (const id of ids) resolveUnitTextContext(db, id);
  const loaded = ids.map((id) => readRemovedUnit(db, id));
  const byTime = loaded.every((side) => side.unit.start_ms !== null && side.unit.end_ms !== null);
  const sources = loaded.sort((a, b) => {
    const difference = byTime
      ? (a.unit.start_ms as number) - (b.unit.start_ms as number)
      : a.unit.sort_order - b.unit.sort_order;
    return difference === 0 ? a.unit.id.localeCompare(b.unit.id) : difference;
  });
  for (let index = 1; index < sources.length; index++)
    assertPair(db, sources[index - 1]!, sources[index]!);
  return sources;
}
