import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { readUnitTextBasis, sameTextBasis, type UnitTextBasis } from './unitTextIdentity';
import { resolveUnitTextContext } from './unitTextLayers';
import {
  graphemeBoundaries,
  markTextLanguage,
  isPendingLanguageSelection,
  validateLanguageRanges,
  type TextLanguageRange,
  type LanguageEvidence,
} from './textLanguageRanges';

type Db = InstanceType<typeof Database>;
export interface TextLanguageState {
  basis: UnitTextBasis;
  defaultId: string;
  ranges: TextLanguageRange[];
}
export interface TextLanguageUndo {
  unitId: string;
  textLayerId: string;
  manuscriptId: string;
  body: string;
  textId: string;
  before: TextLanguageRange[];
  after: TextLanguageRange[];
}
export function readTextLanguageRangesBatch(
  db: Db,
  textIds: readonly string[],
): Map<string, TextLanguageRange[]> {
  if (textIds.length === 0) return new Map();
  const ids = JSON.stringify(textIds);
  const rows = db
    .prepare(
      `SELECT text_id AS textId,id,start_utf16 AS start,end_utf16 AS end,state,language_id AS languageId,reason
    FROM unit_text_language_ranges WHERE text_id IN(SELECT value FROM json_each(?)) ORDER BY start_utf16,id`,
    )
    .all(ids) as (Omit<TextLanguageRange, 'evidence'> & { textId: string })[];
  const evidence = db
    .prepare(
      `SELECT e.id,e.range_id AS rangeId,e.language_id AS languageId,e.source_range_id AS sourceRangeId,
    e.was_explicit AS wasExplicit,e.source_body AS sourceBody,e.source_start_utf16 AS sourceStartUtf16,e.source_end_utf16 AS sourceEndUtf16
    FROM unit_text_language_evidence e JOIN unit_text_language_ranges r ON r.id=e.range_id
    WHERE r.text_id IN(SELECT value FROM json_each(?)) ORDER BY e.id`,
    )
    .all(ids) as (Omit<LanguageEvidence, 'wasExplicit'> & {
    rangeId: string;
    wasExplicit: number;
  })[];
  const byRange = new Map<string, LanguageEvidence[]>();
  for (const { rangeId, wasExplicit, ...e } of evidence) {
    const items = byRange.get(rangeId) ?? [];
    items.push({ ...e, wasExplicit: wasExplicit === 1 });
    byRange.set(rangeId, items);
  }
  const out = new Map<string, TextLanguageRange[]>();
  for (const { textId, ...row } of rows) {
    const items = out.get(textId) ?? [];
    items.push({ ...row, evidence: byRange.get(row.id) ?? [] });
    out.set(textId, items);
  }
  return out;
}
export function readTextLanguageRanges(db: Db, textId: string): TextLanguageRange[] {
  return readTextLanguageRangesBatch(db, [textId]).get(textId) ?? [];
}
export function writeTextLanguageRanges(
  db: Db,
  textId: string,
  layerId: string,
  ranges: TextLanguageRange[],
): void {
  db.prepare('DELETE FROM unit_text_language_ranges WHERE text_id=?').run(textId);
  const put = db.prepare(
    `INSERT INTO unit_text_language_ranges(id,text_id,layer_id,start_utf16,end_utf16,state,language_id,reason) VALUES(?,?,?,?,?,?,?,?)`,
  );
  const evidence = db.prepare(
    `INSERT INTO unit_text_language_evidence(id,range_id,layer_id,language_id,source_range_id,was_explicit,source_body,source_start_utf16,source_end_utf16) VALUES(?,?,?,?,?,?,?,?,?)`,
  );
  for (const r of ranges) {
    put.run(r.id, textId, layerId, r.start, r.end, r.state, r.languageId, r.reason);
    for (const e of r.evidence)
      evidence.run(
        e.id,
        r.id,
        layerId,
        e.languageId,
        e.sourceRangeId,
        Number(e.wasExplicit),
        e.sourceBody,
        e.sourceStartUtf16,
        e.sourceEndUtf16,
      );
  }
}
export function languageMembers(db: Db, layerId: string): Set<string> {
  return new Set(
    (
      db.prepare('SELECT language_id FROM layer_languages WHERE layer_id=?').all(layerId) as {
        language_id: string;
      }[]
    ).map((x) => x.language_id),
  );
}
export function readTextLanguageState(
  db: Db,
  unitId: string,
  textLayerId?: string,
): TextLanguageState {
  const basis = readUnitTextBasis(db, unitId, textLayerId);
  const scope = resolveUnitTextContext(db, unitId, textLayerId);
  const layer = db.prepare('SELECT language_id FROM layers WHERE id=?').get(scope.textLayerId) as {
    language_id: string;
  };
  return {
    basis,
    defaultId: layer.language_id,
    ranges: readTextLanguageRanges(db, basis.baseTextId),
  };
}
/** Language-only changes intentionally invalidate open form and text selections. */
export function advanceTextRevision(db: Db, textId: string): void {
  db.prepare('UPDATE project SET form_revision=form_revision+1').run();
  db.prepare(
    'UPDATE unit_texts SET form_revision=(SELECT form_revision FROM project) WHERE id=?',
  ).run(textId);
}
type LanguageEdit = {
  unitId: string;
  textLayerId: string;
  basis: UnitTextBasis;
  start: number;
  end: number;
  languageId: string | null;
  pendingOnly?: boolean;
};
export function planTextLanguage(db: Db, input: LanguageEdit) {
  const scope = resolveUnitTextContext(db, input.unitId, input.textLayerId);
  const layer = db
    .prepare('SELECT modality,content_type FROM layers WHERE id=?')
    .get(input.textLayerId) as { modality: string; content_type: string };
  if (layer.modality === 'audio' || layer.content_type === 'point')
    throw new Error('layer does not accept text languages');
  const current = readTextLanguageState(db, input.unitId, input.textLayerId);
  if (!sameTextBasis(input.basis, current.basis))
    throw new Error('text language selection changed');
  const bounds = graphemeBoundaries(current.basis.baseBody);
  if (input.start >= input.end || !bounds.has(input.start) || !bounds.has(input.end))
    throw new Error('invalid text language selection');
  if (
    input.pendingOnly === true &&
    !isPendingLanguageSelection(current.ranges, input.start, input.end)
  )
    throw new Error('selection is outside pending language');
  const members = languageMembers(db, input.textLayerId);
  if (input.languageId !== null && !members.has(input.languageId))
    throw new Error('text language is not a layer member');
  const after = markTextLanguage(
    current.ranges,
    input.start,
    input.end,
    input.languageId,
    randomUUID,
  );
  validateLanguageRanges(current.basis.baseBody, after, members);
  const same =
    JSON.stringify(current.ranges.map(({ id: _id, ...r }) => r)) ===
    JSON.stringify(after.map(({ id: _id, ...r }) => r));
  return { scope, current, after, same };
}
export function editTextLanguage(
  db: Db,
  input: LanguageEdit,
): { state: TextLanguageState; undo: TextLanguageUndo | null } {
  return db.transaction(() => {
    const { scope, current, after, same } = planTextLanguage(db, input);
    if (same) return { state: current, undo: null };
    writeTextLanguageRanges(db, current.basis.baseTextId, input.textLayerId, after);
    advanceTextRevision(db, current.basis.baseTextId);
    const undo: TextLanguageUndo = {
      unitId: input.unitId,
      textLayerId: input.textLayerId,
      manuscriptId: scope.manuscriptId,
      body: current.basis.baseBody,
      textId: current.basis.baseTextId,
      before: current.ranges,
      after: readTextLanguageRanges(db, current.basis.baseTextId),
    };
    return { state: readTextLanguageState(db, input.unitId, input.textLayerId), undo };
  })();
}
export function replayTextLanguage(db: Db, undo: TextLanguageUndo, forward: boolean): void {
  const current = readTextLanguageState(db, undo.unitId, undo.textLayerId);
  if (
    current.basis.baseTextId !== undo.textId ||
    current.basis.baseBody !== undo.body ||
    JSON.stringify(current.ranges) !== JSON.stringify(forward ? undo.before : undo.after)
  )
    throw new Error('text language undo is stale');
  const next = forward ? undo.after : undo.before;
  validateLanguageRanges(undo.body, next, languageMembers(db, undo.textLayerId));
  writeTextLanguageRanges(db, undo.textId, undo.textLayerId, next);
  advanceTextRevision(db, undo.textId);
}

export function readLayerLanguageNames(
  db: Db,
  layerId: string,
): Record<string, Record<string, string>> {
  return Object.fromEntries(
    (
      db
        .prepare(
          `SELECT l.id,l.name_json FROM languages l JOIN layer_languages m ON m.language_id=l.id WHERE m.layer_id=?`,
        )
        .all(layerId) as { id: string; name_json: string }[]
    ).map((l) => [l.id, JSON.parse(l.name_json) as Record<string, string>]),
  );
}
