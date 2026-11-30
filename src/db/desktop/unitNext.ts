import { readUnitTextDraft, putUnitTextDraft, type UnitTextDraft } from './textSave';
import type Database from 'better-sqlite3';
import { readStoredUnit, updateUnitText, type Unit, type UnitTextUndo } from './units';
import { undoUnitText } from './analysisRestore';
import {
  createUntimedUnits,
  undoUntimedCreate,
  redoUntimedCreate,
  type UntimedCreateUndo,
} from './unitUntimedCreate';
type Db = InstanceType<typeof Database>;
export interface UnitNextInput {
  unitId: string;
  textLayerId: string;
  text: string;
  baseBody: string;
}
export interface UnitNextUndo {
  manuscriptId: string;
  created: UntimedCreateUndo;
  text: UnitTextUndo | null;
  draft: UnitTextDraft | null;
}
export function saveAndCreateNext(
  db: Db,
  input: UnitNextInput,
): { units: Unit[]; undo: UnitNextUndo | null } {
  return db.transaction(() => {
    const current = readStoredUnit(db, input.unitId, input.textLayerId);
    if (
      !current ||
      current.layerId !== input.textLayerId ||
      current.startMs !== null ||
      current.endMs !== null
    )
      throw new Error('next paragraph needs an untimed owning layer');
    if (current.text !== input.baseBody) throw new Error('next paragraph base changed');
    if (input.text.trim() === '') return { units: [], undo: null };
    const draft = readUnitTextDraft(db, input.unitId, input.textLayerId);
    let text: UnitTextUndo | null = null;
    updateUnitText(
      db,
      { unitId: input.unitId, textLayerId: input.textLayerId, text: input.text },
      undefined,
      (value) => {
        text = value;
      },
    );
    const created = createUntimedUnits(db, {
      layerId: current.layerId,
      parentUnitId: current.parentUnitId,
      speakerId: current.speakerId,
      afterIds: [current.id],
      texts: [''],
    });
    return {
      units: created.units,
      undo: { manuscriptId: created.undo.manuscriptId, created: created.undo, text, draft },
    };
  })();
}
export function undoNext(db: Db, undo: UnitNextUndo): Unit[] {
  return db.transaction(() => {
    const units = undoUntimedCreate(db, undo.created);
    if (undo.text) undoUnitText(db, undo.text);
    if (undo.draft) putUnitTextDraft(db, undo.draft);
    return units;
  })();
}
export function redoNext(db: Db, undo: UnitNextUndo): { units: Unit[]; undo: UnitNextUndo } {
  return db.transaction(() => {
    let fresh: UnitTextUndo | null = null;
    if (undo.text)
      updateUnitText(
        db,
        {
          unitId: undo.text.unitId,
          textLayerId: undo.text.textLayerId,
          text: undo.text.after.text,
          provenanceJson: undo.text.after.provenanceJson,
        },
        undefined,
        (value) => {
          fresh = value;
        },
      );
    const units = redoUntimedCreate(db, undo.created);
    return { units, undo: { ...undo, text: fresh } };
  })();
}
