import { resolveUnitTextContext } from './unitTextLayers';
import {
  editorText,
  textPlan,
  writeTextRowMaps,
  writeTexts,
  type TextDraftRow,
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
  drafts: TextDraftRow[];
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
  layerId: string;
  name: Record<string, string>;
  official: string;
  draft: string | null;
  result: string;
}

export interface MergePreview {
  unitIds: string[];
  texts: MergeTextPreview[];
  keepId: string;
  removeId: string;
  gapMs: number;
  noteCount: number;
  separator: string;
  baseline: string;
  earlier: MergeClip[];
  later: MergeClip[];
}

export function mergePreview(
  db: SqliteDatabase,
  input: { keepId: string; removeId: string; unitIds?: string[]; discardAudioIds?: string[] },
): MergePreview {
  const sources = orderedSources(db, input);
  const earlier = sources[0]!;
  const later = sources.at(-1)!;
  const ids = sources.map((side) => side.unit.id);
  return {
    unitIds: ids,
    keepId: earlier.unit.id,
    removeId: later.unit.id,
    gapMs: sources
      .slice(1)
      .reduce(
        (total, side, index) => total + (side.unit.start_ms! - sources[index]!.unit.end_ms!),
        0,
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
  return [...layerIds].map((layerId) => {
    const official = sources.map(
      (side) => side.texts.find((row) => row.layer_id === layerId)?.body ?? '',
    );
    const selected = sources.map((side) =>
      drafts.find((row) => row.unit_id === side.unit.id && row.layer_id === layerId),
    );
    const result = join(official.map((body, index) => selected[index]?.raw_input ?? body));
    const layer = db.prepare('SELECT name_json FROM layers WHERE id = ?').get(layerId) as {
      name_json: string;
    };
    return {
      layerId,
      name: JSON.parse(layer.name_json) as Record<string, string>,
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
  const payload = {
    ids,
    units: sources
      .map((side) => side.unit)
      .map((unit) => ({
        speaker: unit.speaker_id,
        start: unit.start_ms,
        end: unit.end_ms,
        parent: unit.parent_unit_id,
        fingerprint: unit.graph_fingerprint,
      })),
    between: sources.slice(1).flatMap((side, index) => betweenIds(db, sources[index]!, side)),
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
        provenance: row.provenance_json,
        selfCertainty: row.self_certainty,
      })),
    ),
    drafts: draftsOf(db, ...ids),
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
    const earlier = sources[0]!;
    const later = sources.at(-1)!;
    const ids = sources.map((side) => side.unit.id);
    const children = childrenOf(db, ...ids);
    const start = earlier.unit.start_ms as number;
    const end = later.unit.end_ms as number;
    assertChildren(children, start, end);
    const separator = chosenSeparator(db, input.separator);
    const drafts = draftsOf(db, ...ids);
    if (drafts.length > 0 && input.baseline === undefined && input.newId === undefined)
      throw new Error('merge drafts require confirmation');
    const saveReceipts = receiptsOf(db, ...ids);
    const editor = editorText(input);
    if (editor !== undefined)
      for (const side of sources) resolveUnitTextContext(db, side.unit.id, editor.layerId);
    const plan = textPlan(
      db,
      sources,
      drafts,
      separator,
      input.discardAudioIds ?? [],
      editor,
      input.textOverrides ?? [],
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
    const newId = input.newId ?? randomUUID();
    const operationId = input.operationId ?? randomUUID();
    const now = new Date().toISOString();
    const place = manuscriptOf(db, earlier.unit.id);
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
    );
    db.prepare(
      `UPDATE units SET parent_unit_id = ? WHERE parent_unit_id IN (${ids.map(() => '?').join(',')})`,
    ).run(newId, ...ids);
    writeTexts(db, newId, plan, now);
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
      unit.text !== body
    ) {
      throw new Error('unit merge readback failed');
    }
    return {
      unit,
      undo: {
        operationId,
        ...(input.textOverrides === undefined ? {} : { textOverrides: input.textOverrides }),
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
    deleteUnitTree(db, undo.newId);
    for (const side of undo.sources.slice(1))
      shiftSortOrders(db, layerId, side.unit.sort_order, 'up', [], 'gte');
    for (const side of undo.sources) insertRemovedUnit(db, side);
    const restoreParent = db.prepare('UPDATE units SET parent_unit_id = ? WHERE id = ?');
    for (const child of undo.children) restoreParent.run(child.parentId, child.id);
    const restoreDraft = db.prepare(
      `INSERT INTO unit_text_drafts (
        unit_id, layer_id, raw_input, base_body, provenance_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?)`,
    );
    for (const draft of undo.drafts) {
      restoreDraft.run(
        draft.unit_id,
        draft.layer_id,
        draft.raw_input,
        draft.base_body,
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
  if (
    earlier.unit.start_ms === null ||
    earlier.unit.end_ms === null ||
    later.unit.start_ms === null ||
    later.unit.end_ms === null
  ) {
    throw new Error('units need a saved time');
  }
  if (earlier.unit.end_ms > later.unit.start_ms) throw new Error('units are not adjacent');
  if (later.unit.sort_order <= earlier.unit.sort_order) {
    throw new Error('timed units are out of sort order');
  }
  const drafted = db
    .prepare('SELECT COUNT(*) AS n FROM unit_time_drafts WHERE unit_id IN (?, ?)')
    .get(earlier.unit.id, later.unit.id) as { n: number };
  if (drafted.n > 0) throw new Error('unit has a time draft');
  if (betweenIds(db, earlier, later).length > 0) throw new Error('a unit sits between the pair');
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

function assertChildren(children: ChildUnit[], start: number, end: number): void {
  for (const child of children) {
    if (child.start_ms === null || child.end_ms === null) continue;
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
  start: number,
  end: number,
  graph: Side['unit'] | null,
  now: string,
  skipped: boolean,
): void {
  db.prepare(
    `INSERT INTO units (
      id, layer_id, speaker_id, parent_unit_id, start_ms, end_ms, confidence, skip_processing,
      sort_order, created_at, updated_at, analysis_graph_json, analysis_generation,
      graph_fingerprint
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    newId,
    earlier.unit.layer_id,
    earlier.unit.speaker_id,
    earlier.unit.parent_unit_id,
    start,
    end,
    skipped ? 1 : 0,
    earlier.unit.sort_order,
    earlier.unit.created_at,
    now,
    graph?.analysis_graph_json ?? null,
    graph?.analysis_generation ?? 0,
    graph?.graph_fingerprint ?? '',
  );
}

function parkUnits(db: SqliteDatabase, ...ids: string[]): void {
  db.prepare(
    `UPDATE units
     SET start_ms = NULL, end_ms = NULL, sort_order = sort_order + 1000000
     WHERE id IN (${ids.map(() => '?').join(',')})`,
  ).run(...ids);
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

function draftsOf(db: SqliteDatabase, ...ids: string[]): TextDraftRow[] {
  return db
    .prepare(
      `SELECT unit_id, layer_id, raw_input, base_body, provenance_json, updated_at
       FROM unit_text_drafts WHERE unit_id IN (${ids.map(() => '?').join(',')}) ORDER BY unit_id, layer_id`,
    )
    .all(...ids) as TextDraftRow[];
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
  const sources = ids
    .map((id) => readRemovedUnit(db, id))
    .sort((a, b) => {
      const difference = (a.unit.start_ms ?? 0) - (b.unit.start_ms ?? 0);
      return difference === 0 ? a.unit.id.localeCompare(b.unit.id) : difference;
    });
  for (let index = 1; index < sources.length; index++)
    assertPair(db, sources[index - 1]!, sources[index]!);
  return sources;
}
