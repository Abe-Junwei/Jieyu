import { hasUnitTextRecord } from './unitTextLayers';
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import {
  createContentNote,
  updateContentNote,
  deleteContentNote,
  readStoredContentNote,
  type ContentNoteCategory,
} from './notes';
import { readUnitTextBody, resolveUnitTextContext } from './unitTextLayers';
import { readStoredUnit } from './units';
import { textAudioCount } from './unitTextAudios';
type SqliteDatabase = InstanceType<typeof Database>;
type NoteRow = Record<string, string | null>;
export interface UnitNotesInput {
  unitIds: string[];
  textLayerId?: string;
  action: 'add' | 'update' | 'delete';
  noteId?: string;
  content?: Record<string, string>;
  category?: ContentNoteCategory | null;
  operationId?: string;
}
interface Carrier {
  id: string;
  unitId: string;
  layerId: string;
  role: string;
}
export interface UnitNotesUndo {
  manuscriptId: string;
  unitIds: string[];
  before: (NoteRow | null)[];
  after: (NoteRow | null)[];
  noteIds: string[];
  carriers: Carrier[];
  beforeFields: NoteRow[];
  afterFields: NoteRow[];
}
function row(db: SqliteDatabase, id: string): NoteRow | null {
  // shortcut: indexed primary-key snapshot of one affected note, including multilingual content.
  return (db.prepare('SELECT * FROM notes WHERE id = ?').get(id) as NoteRow | undefined) ?? null;
}
function fields(db: SqliteDatabase, ids: readonly string[]): NoteRow[] {
  return db
    .prepare(
      `SELECT definition_id, target_type, target_id, value_json, updated_at FROM custom_field_values WHERE target_type = 'note' AND target_id IN (${ids.map(() => '?').join(',')}) ORDER BY definition_id, target_id`,
    )
    .all(...ids) as NoteRow[];
}
function comparable(rows: (NoteRow | null)[]): string {
  return JSON.stringify(
    rows.map((item) =>
      item === null
        ? null
        : Object.fromEntries(Object.entries(item).filter(([key]) => key !== 'updated_at')),
    ),
  );
}
export function editUnitNotes(db: SqliteDatabase, input: UnitNotesInput) {
  return db.transaction(() => {
    if (input.unitIds.length === 0 || new Set(input.unitIds).size !== input.unitIds.length)
      throw new Error('invalid note targets');
    const contexts = input.unitIds.map((id) => resolveUnitTextContext(db, id, input.textLayerId));
    const first = contexts[0]!;
    if (contexts.some((context) => context.unitLayerId !== first.unitLayerId))
      throw new Error('note targets must share a layer');
    const carriers: Carrier[] = [];
    const noteIds =
      input.action === 'add' ? input.unitIds.map(() => randomUUID()) : [input.noteId ?? ''];
    const before = noteIds.map((id) => row(db, id));
    const beforeFields = fields(db, noteIds);
    if (input.action !== 'add') {
      const note = readStoredContentNote(db, noteIds[0]!);
      if (
        !note ||
        input.unitIds.length !== 1 ||
        note.unitId !== first.unitId ||
        note.attachment !== 'active' ||
        (input.textLayerId === undefined
          ? note.anchorKind !== 'unit'
          : note.anchorKind !== 'unit_text' || note.unitTextId !== readUnitTextBody(db, first).id)
      )
        throw new Error('note is outside the requested scope');
    }
    if (input.action === 'delete') {
      deleteContentNote(db, noteIds[0]!);
      db.prepare(
        "DELETE FROM custom_field_values WHERE target_type = 'note' AND target_id = ?",
      ).run(noteIds[0]!);
    } else if (input.action === 'update')
      updateContentNote(db, {
        id: noteIds[0]!,
        ...(input.content === undefined ? {} : { content: input.content }),
        ...(input.category === undefined ? {} : { category: input.category }),
      });
    else
      for (const [index, context] of contexts.entries()) {
        let textId: string | null = null;
        if (input.textLayerId !== undefined) {
          const text = readUnitTextBody(db, context);
          textId = text.id;
          if (textId === null) {
            if (context.role !== 'transcription' && context.role !== 'translation')
              throw new Error('notes require a text layer');
            textId = randomUUID();
            db.prepare(
              "INSERT INTO unit_texts (id, unit_id, layer_id, role, body, updated_at) VALUES (?, ?, ?, ?, '', ?)",
            ).run(
              textId,
              context.unitId,
              context.textLayerId,
              context.role,
              new Date().toISOString(),
            );
            carriers.push({
              id: textId,
              unitId: context.unitId,
              layerId: context.textLayerId,
              role: context.role,
            });
          }
        }
        createContentNote(db, {
          id: noteIds[index]!,
          anchor:
            textId === null
              ? { kind: 'unit', unitId: context.unitId, view: 'waveform' }
              : { kind: 'unit_text', unitTextId: textId },
          content: input.content ?? {},
          ...(input.category === undefined ? {} : { category: input.category }),
        });
      }
    const undo: UnitNotesUndo = {
      manuscriptId: first.manuscriptId,
      unitIds: input.unitIds,
      before,
      after: noteIds.map((id) => row(db, id)),
      noteIds,
      carriers,
      beforeFields,
      afterFields: fields(db, noteIds),
    };
    return {
      notes: noteIds.flatMap((id) => {
        const note = readStoredContentNote(db, id);
        return note === null ? [] : [note];
      }),
      undo,
    };
  })();
}
export function replayUnitNotes(db: SqliteDatabase, undo: UnitNotesUndo, redo: boolean) {
  return db.transaction(() => {
    for (const id of undo.unitIds) resolveUnitTextContext(db, id);
    const expected = redo ? undo.before : undo.after;
    if (
      comparable(fields(db, undo.noteIds)) !==
      comparable(redo ? undo.beforeFields : undo.afterFields)
    )
      throw new Error('note fields undo is stale');
    if (comparable(undo.noteIds.map((id) => row(db, id))) !== comparable(expected))
      throw new Error('note undo is stale');
    for (const carrier of undo.carriers) {
      const current = db
        .prepare('SELECT body, self_certainty FROM unit_texts WHERE id = ?')
        .get(carrier.id) as { body: string; self_certainty: string | null } | undefined;
      if (
        !redo &&
        (current === undefined ||
          current.body !== '' ||
          current.self_certainty !== null ||
          hasUnitTextRecord(db, carrier.id) ||
          textAudioCount(db, carrier.id) > 0 ||
          db
            .prepare(
              `SELECT 1 FROM notes WHERE unit_text_id = ? AND id NOT IN (${undo.noteIds.map(() => '?').join(',')}) LIMIT 1`,
            )
            .get(carrier.id, ...undo.noteIds) !== undefined)
      )
        throw new Error('note carrier undo is stale');
      if (redo && current === undefined)
        db.prepare(
          "INSERT INTO unit_texts (id, unit_id, layer_id, role, body, updated_at) VALUES (?, ?, ?, ?, '', ?)",
        ).run(carrier.id, carrier.unitId, carrier.layerId, carrier.role, new Date().toISOString());
    }
    const target = redo ? undo.after : undo.before;
    for (const [index, id] of undo.noteIds.entries()) {
      db.prepare('DELETE FROM notes WHERE id = ?').run(id);
      const saved = target[index];
      if (saved) {
        const keys = Object.keys(saved);
        db.prepare(
          `INSERT INTO notes (${keys.join(',')}) VALUES (${keys.map(() => '?').join(',')})`,
        ).run(...keys.map((key) => saved[key]));
      }
    }
    for (const id of undo.noteIds)
      db.prepare(
        "DELETE FROM custom_field_values WHERE target_type = 'note' AND target_id = ?",
      ).run(id);
    for (const saved of redo ? undo.afterFields : undo.beforeFields)
      db.prepare(
        'INSERT INTO custom_field_values (definition_id, target_type, target_id, value_json, updated_at) VALUES (?, ?, ?, ?, ?)',
      ).run(
        saved.definition_id,
        saved.target_type,
        saved.target_id,
        saved.value_json,
        saved.updated_at,
      );
    if (!redo)
      for (const carrier of undo.carriers)
        db.prepare('DELETE FROM unit_texts WHERE id = ?').run(carrier.id);
    return undo.unitIds.map((id) => readStoredUnit(db, id)!);
  })();
}
