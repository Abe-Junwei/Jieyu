import { combineTextLanguages } from './textLanguageTransforms';
import {
  readTextLanguageRanges,
  writeTextLanguageRanges,
  languageMembers,
} from './textLanguageWrite';
import { validateLanguageRanges, type TextLanguageRange } from './textLanguageRanges';
import { createHash, randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { queueUnreferencedAttachment } from './attachments';
import { audiosOfText, insertTextAudio } from './unitTextAudios';
import type { RemovedUnit } from './unitSpan';
import type { UnitMergeInput } from './unitMerge';
import { combineFormRanges, readFormRanges, writeFormRanges } from './segmentFormRanges';
import { TEXT_AUDIO_CAP } from '../../utils/textAudioCap';
type SqliteDatabase = InstanceType<typeof Database>;
type Side = RemovedUnit;
type TextRow = RemovedUnit['texts'][number];
export interface UnitMergeTextDraftRow {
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

interface PlannedText {
  selfCertainty: string | null;
  surviving: TextRow | null;
  insertId: string | null;
  layerId: string;
  role: string;
  body: string;
  provenance: string | null;
  languages: TextLanguageRange[];
  formRangesJson: string;
  clips: { id: string; unit_text_id: string; file_id: string; position: number }[];
  dropIds: string[];
}

interface TextPlan {
  rows: PlannedText[];
  noteMoves: { from: string; to: string }[];
  bodyOf: (layerId: string) => string;
}

export function editorText(input: UnitMergeInput): EditorText | undefined {
  const count = [input.textLayerId, input.keepText, input.removeText].filter(
    (value) => value !== undefined,
  ).length;
  if (count === 0) return undefined;
  if (
    count !== 3 ||
    input.textLayerId === undefined ||
    input.keepText === undefined ||
    input.removeText === undefined
  ) {
    throw new Error('merge text is incomplete');
  }
  return {
    layerId: input.textLayerId,
    keepId: input.keepId,
    removeId: input.removeId,
    keep: input.keepText,
    remove: input.removeText,
  };
}

interface EditorText {
  layerId: string;
  keepId: string;
  removeId: string;
  keep: string;
  remove: string;
}

export function textPlan(
  db: SqliteDatabase,
  sources: readonly Side[],
  drafts: UnitMergeTextDraftRow[],
  separator: string,
  discardAudioIds: string[],
  editor: EditorText | undefined,
  overrides: { layerId: string; text: string }[],
  mergedIdentity: string,
): TextPlan {
  const discard = new Set(discardAudioIds);
  const keys = new Set<string>();
  for (const row of sources.flatMap((side) => side.texts)) keys.add(`${row.layer_id}\n${row.role}`);
  for (const draft of drafts) keys.add(`${draft.layer_id}\n${layerRole(db, draft.layer_id)}`);
  if (editor !== undefined) keys.add(`${editor.layerId}\n${layerRole(db, editor.layerId)}`);
  if (new Set(overrides.map((row) => row.layerId)).size !== overrides.length)
    throw new Error('duplicate merge layer');
  for (const row of overrides) {
    if (![...keys].some((key) => key.split('\n')[0] === row.layerId))
      throw new Error('merge layer is missing');
  }
  const rows: TextPlan['rows'] = [];
  const noteMoves: { from: string; to: string }[] = [];
  const bodies = new Map<string, string>();
  for (const key of keys) {
    const [layerId, role] = key.split('\n');
    if (layerId === undefined || role === undefined) throw new Error('unit merge readback failed');
    const sourceRows = sources.map((side) =>
      side.texts.find((row) => row.layer_id === layerId && row.role === role),
    );
    const sourceDrafts = sources.map((side) =>
      drafts.find((row) => row.unit_id === side.unit.id && row.layer_id === layerId),
    );
    const overlay = editor !== undefined && layerId === editor.layerId ? editor : undefined;
    const sourceBodies = sources.map((side, index) =>
      overlay !== undefined && side.unit.id === overlay.keepId
        ? overlay.keep
        : overlay !== undefined && side.unit.id === overlay.removeId
          ? overlay.remove
          : (sourceDrafts[index]?.raw_input ?? sourceRows[index]?.body ?? ''),
    );
    const sourceClips = sourceRows.map((row) =>
      row === undefined ? [] : audiosOfText(db, row.id),
    );
    const keep = sourceRows.map(
      (row, index) =>
        row !== undefined &&
        (sourceClips[index]!.length > 0 ||
          noteCount(db, row.id) > 0 ||
          row.self_certainty !== null ||
          row.ungrammatical !== null ||
          row.actual_form !== null ||
          row.target_form !== null ||
          row.form_ranges_json !== '[]'),
    );
    const override = overrides.find((row) => row.layerId === layerId);
    if (
      sourceBodies.every((body) => body === '') &&
      !keep.some(Boolean) &&
      (override?.text ?? '') === ''
    )
      continue;
    const surviving =
      sourceRows.find(
        (row, index) => row !== undefined && (keep[index] === true || sourceBodies[index] !== ''),
      ) ??
      sourceRows.find((row) => row !== undefined) ??
      null;
    const mergedBody = sourceBodies.filter((body) => body !== '').join(separator);
    const joined = override?.text ?? mergedBody;
    const nonempty = sourceBodies.flatMap((body, index) => (body === '' ? [] : [index]));
    const changed =
      (override !== undefined && override.text !== mergedBody) ||
      sourceBodies.some(
        (body, index) => overlay !== undefined && body !== (sourceRows[index]?.body ?? ''),
      );
    const only = nonempty.length === 1 ? nonempty[0]! : null;
    const provenance = changed
      ? null
      : only !== null
        ? sourceDrafts[only] !== undefined
          ? sourceDrafts[only].provenance_json
          : (sourceRows[only]?.provenance_json ?? null)
        : nonempty.length === 0
          ? (surviving?.provenance_json ?? null)
          : null;
    const seen = new Set<string>();
    const clips = [];
    for (const clip of sourceClips.flat()) {
      if (discard.has(clip.id) || seen.has(clip.file_id)) continue;
      seen.add(clip.file_id);
      clips.push(clip);
    }
    if (clips.length > TEXT_AUDIO_CAP) throw new Error('too many recordings');
    const dropIds = sourceRows.flatMap((row) =>
      row !== undefined && row.id !== surviving?.id ? [row.id] : [],
    );
    if (surviving !== null) for (const from of dropIds) noteMoves.push({ from, to: surviving.id });
    const selfCertainty = sourceRows.some((row) => row?.self_certainty == null)
      ? null
      : (['not_understood', 'uncertain', 'certain'].find((value) =>
          sourceRows.some((row) => row?.self_certainty === value),
        ) ?? null);
    let languageSerial = 0;
    const languageId = () =>
      createHash('sha256')
        .update(JSON.stringify(['merge', mergedIdentity, layerId, languageSerial++]))
        .digest('hex');
    rows.push({
      selfCertainty,
      surviving,
      insertId: surviving === null ? randomUUID() : null,
      layerId,
      role,
      body: joined,
      languages: combineTextLanguages(
        sourceBodies.map((body, index) => ({
          body,
          original: sourceRows[index]?.body ?? '',
          ranges: sourceRows[index] ? readTextLanguageRanges(db, sourceRows[index]!.id) : [],
        })),
        separator,
        joined,
        (
          db.prepare('SELECT language_id FROM layers WHERE id=?').get(layerId) as {
            language_id: string;
          }
        ).language_id,
        languageId,
      ),
      formRangesJson: writeFormRanges(
        combineFormRanges(
          sourceBodies.map((body, index) => ({
            body,
            original: sourceRows[index]?.body ?? '',
            ranges: readFormRanges(sourceRows[index]?.form_ranges_json),
          })),
          separator,
          joined,
        ),
      ),
      provenance,
      clips,
      dropIds,
    });
    bodies.set(layerId, joined);
  }
  return {
    rows,
    noteMoves,
    bodyOf: (layerId: string) => bodies.get(layerId) ?? '',
  };
}

export function writeTextRowMaps(
  db: SqliteDatabase,
  operationId: string,
  plan: TextPlan,
  now: string,
): void {
  const insert = db.prepare(
    `INSERT INTO unit_span_maps (operation_id, kind, old_id, new_id, created_at)
     VALUES (?, 'merge', ?, ?, ?)`,
  );
  for (const row of plan.rows) {
    if (row.surviving === null) continue;
    for (const id of row.dropIds) insert.run(operationId, id, row.surviving.id, now);
  }
}

function layerRole(db: SqliteDatabase, layerId: string): string {
  const row = db.prepare('SELECT content_type FROM layers WHERE id = ?').get(layerId) as
    { content_type: string } | undefined;
  if (row === undefined) throw new Error('text layer is missing');
  return row.content_type;
}

export function writeTexts(db: SqliteDatabase, newId: string, plan: TextPlan, now: string): void {
  const insert = db.prepare(
    `INSERT INTO unit_texts (id, unit_id, layer_id, role, body, provenance_json, self_certainty, form_ranges_json, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const row of plan.rows) {
    const surviving = row.surviving;
    if (surviving === null) {
      if (row.insertId === null) throw new Error('unit merge readback failed');
      insert.run(
        row.insertId,
        newId,
        row.layerId,
        row.role,
        row.body,
        row.provenance,
        row.selfCertainty,
        row.formRangesJson,
        now,
      );
      writeTextLanguageRanges(db, row.insertId, row.layerId, row.languages);
      continue;
    }
    const all = [
      ...audiosOfText(db, surviving.id),
      ...row.dropIds.flatMap((id) => audiosOfText(db, id)),
    ];
    const keepFiles = new Set(row.clips.map((clip) => clip.file_id));
    for (const clip of all) {
      db.prepare('DELETE FROM unit_text_audios WHERE id = ?').run(clip.id);
      if (!keepFiles.has(clip.file_id)) queueUnreferencedAttachment(db, clip.file_id);
    }
    db.prepare(
      `UPDATE unit_texts SET unit_id = ?, body = ?, provenance_json = ?, self_certainty = ?, form_ranges_json = ?, updated_at = ? WHERE id = ?`,
    ).run(
      newId,
      row.body,
      row.provenance,
      row.selfCertainty,
      row.formRangesJson,
      now,
      surviving.id,
    );
    validateLanguageRanges(row.body, row.languages, languageMembers(db, row.layerId));
    for (const textId of row.dropIds)
      db.prepare('DELETE FROM unit_text_language_ranges WHERE text_id=?').run(textId);
    writeTextLanguageRanges(db, surviving.id, row.layerId, row.languages);
    row.clips.forEach((clip, index) => {
      insertTextAudio(db, { ...clip, unit_text_id: surviving.id, position: index + 1 });
    });
  }
}

function noteCount(db: SqliteDatabase, textId: string): number {
  return (
    db.prepare('SELECT COUNT(*) AS n FROM notes WHERE unit_text_id = ?').get(textId) as {
      n: number;
    }
  ).n;
}
