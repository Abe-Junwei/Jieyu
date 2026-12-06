import {
  editUnitForms,
  readUnitFormState,
  replayUnitForms,
  type UnitFormHistory,
  type UnitFormEdit,
  type UnitFormState,
} from './unitFormEdits';
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { resolveUnitTextContext, type UnitTextContext } from './unitTextLayers';

type Db = InstanceType<typeof Database>;
export interface UnitRecordTarget {
  unitId: string;
  textLayerId: string;
  includeForms?: boolean;
}
export type UnitGrammarMark = false | true | 'suspect';

export function decodeUnitGrammar(value: number | null | undefined): UnitGrammarMark {
  if (value === 2) return 'suspect';
  return value === 1;
}

export interface UnitRecordValues {
  addressee: string | null;
  ungrammatical: UnitGrammarMark;
  actualForm: string | null;
  targetForm: string | null;
}
export interface UnitRecord extends UnitRecordValues {
  textId: string | null;
  forms?: UnitFormState | null;
}
export interface UnitRecordUpdate extends UnitRecordTarget {
  operationId: string;
  baseline: UnitRecord;
  patch: Partial<UnitRecordValues>;
  formEdit?: UnitFormEdit;
}
export interface UnitRecordUndo extends UnitRecordTarget {
  manuscriptId: string;
  before: UnitRecord;
  after: UnitRecord;
  forms?: UnitFormHistory[];
}

function context(db: Db, target: UnitRecordTarget): UnitTextContext {
  const found = resolveUnitTextContext(db, target.unitId, target.textLayerId);
  if (
    db.prepare("SELECT 1 FROM layers WHERE id = ? AND modality = 'text'").get(found.textLayerId) ===
    undefined
  )
    throw new Error('layer does not accept unit records');
  return found;
}

function read(db: Db, scope: UnitTextContext): UnitRecord {
  const { addressee } = db.prepare('SELECT addressee FROM units WHERE id=?').get(scope.unitId) as {
    addressee: string | null;
  };
  const row = db
    .prepare(
      `
    SELECT id AS textId, ungrammatical, actual_form AS actualForm, target_form AS targetForm
    FROM unit_texts WHERE unit_id=? AND layer_id=? AND role=?
  `,
    )
    .get(scope.unitId, scope.textLayerId, scope.role) as
    | {
        textId: string;
        ungrammatical: 1 | 2 | null;
        actualForm: string | null;
        targetForm: string | null;
      }
    | undefined;
  return {
    textId: row?.textId ?? null,
    addressee,
    ungrammatical: decodeUnitGrammar(row?.ungrammatical),
    actualForm: row?.actualForm ?? null,
    targetForm: row?.targetForm ?? null,
  };
}

export function readUnitRecord(db: Db, target: UnitRecordTarget): UnitRecord {
  const scope = context(db, target);
  const record = read(db, scope);
  return target.includeForms === true ? { ...record, forms: readUnitFormState(db, scope) } : record;
}

function matches(a: UnitRecord, b: UnitRecord): boolean {
  return (
    a.textId === b.textId &&
    a.addressee === b.addressee &&
    a.ungrammatical === b.ungrammatical &&
    a.actualForm === b.actualForm &&
    a.targetForm === b.targetForm
  );
}

function write(
  db: Db,
  scope: UnitTextContext,
  current: UnitRecord,
  next: UnitRecordValues,
  newTextId?: string,
) {
  if (next.addressee !== current.addressee) {
    db.prepare('UPDATE units SET addressee=? WHERE id=?').run(next.addressee, scope.unitId);
  }
  const changed =
    next.ungrammatical !== current.ungrammatical ||
    next.actualForm !== current.actualForm ||
    next.targetForm !== current.targetForm;
  if (changed) {
    const id = current.textId ?? newTextId ?? randomUUID();
    if (current.textId === null) {
      db.prepare(
        `
        INSERT INTO unit_texts (id,unit_id,layer_id,role,body,updated_at)
        VALUES (?,?,?,?,'',?)
      `,
      ).run(id, scope.unitId, scope.textLayerId, scope.role, new Date().toISOString());
    }
    db.prepare(
      'UPDATE unit_texts SET ungrammatical=?, actual_form=?, target_form=? WHERE id=?',
    ).run(
      next.ungrammatical === 'suspect' ? 2 : next.ungrammatical ? 1 : null,
      next.actualForm,
      next.targetForm,
      id,
    );
  }
  return read(db, scope);
}

export function updateUnitRecord(db: Db, input: UnitRecordUpdate) {
  const scope = context(db, input);
  const before = read(db, scope);
  if (
    scope.role !== 'transcription' &&
    (input.patch.ungrammatical === true || input.patch.ungrammatical === 'suspect')
  )
    throw new Error('grammar marks only apply to transcription');
  if (!matches(before, input.baseline)) throw new Error('unit record base changed');
  const forms = input.formEdit ? editUnitForms(db, scope, input.formEdit) : [];
  const after = write(db, scope, before, { ...before, ...input.patch });
  return {
    value: after,
    undo:
      forms.length === 0 && matches(before, after)
        ? null
        : ({
            unitId: scope.unitId,
            textLayerId: scope.textLayerId,
            manuscriptId: scope.manuscriptId,
            before,
            after,
            ...(forms.length === 0 ? {} : { forms }),
          } satisfies UnitRecordUndo),
  };
}

export function replayUnitRecord(db: Db, undo: UnitRecordUndo, forward: boolean): void {
  const scope = context(db, undo);
  const current = read(db, scope);
  const before =
    undo.before.textId === null && current.textId === undo.after.textId
      ? { ...undo.before, textId: current.textId }
      : undo.before;
  if (
    scope.manuscriptId !== undo.manuscriptId ||
    !matches(current, forward ? before : undo.after)
  ) {
    throw new Error('unit record undo is stale');
  }
  replayUnitForms(db, undo.forms ?? [], forward);
  write(db, scope, current, forward ? undo.after : undo.before, undo.after.textId ?? undefined);
  if (!forward && undo.before.textId === null) {
    db.prepare(
      `
      DELETE FROM unit_texts WHERE id=? AND body='' AND provenance_json IS NULL AND form_ranges_json = '[]'
        AND self_certainty IS NULL
        AND NOT EXISTS (SELECT 1 FROM notes WHERE unit_text_id=unit_texts.id)
        AND NOT EXISTS (SELECT 1 FROM unit_text_audios WHERE unit_text_id=unit_texts.id)
    `,
    ).run(current.textId);
  }
}

/** Split and merge operate on already checked layer identities and can preserve retained layers. */
export function writeUnitRecordFields(
  db: Db,
  unitId: string,
  layerId: string | null,
  patch: Partial<UnitRecordValues>,
  textId?: (unitId: string, layerId: string, role: string) => string,
): void {
  if (layerId === null) {
    db.prepare('UPDATE units SET addressee = ? WHERE id = ?').run(patch.addressee ?? null, unitId);
    return;
  }
  const scope = resolveUnitTextContext(db, unitId, layerId, { allowDeleted: true });
  const before = read(db, scope);
  write(db, scope, before, { ...before, ...patch }, textId?.(unitId, layerId, scope.role));
}
