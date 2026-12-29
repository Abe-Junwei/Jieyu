import {
  rangeReviewWrites,
  checkedRangeReview,
  rangeReviewPreview,
  saveRangeReview,
  rangeReviewReceiptId,
} from './standaloneRangeReview';
import {
  recordWrites,
  checkedRecord,
  recordPreview,
  saveRecord,
  recordReceiptId,
} from './standaloneRecord';
import {
  languageWrites,
  checkedLanguage,
  languagePreview,
  saveLanguage,
  languageReceiptId,
} from './standaloneLanguage';
import {
  checkedUnitFlag,
  unitFlagWrites,
  unitFlagPreview,
  saveUnitFlag,
  unitFlagReceiptIds,
} from './standaloneUnitFlags';
import type Database from 'better-sqlite3';
import {
  checkedPoint,
  pointWrites,
  pointIdentifier,
  pointPreview,
  savePoint,
} from './standalonePoint';
import { checkedNote, noteWrites, notePreview, saveNote, noteReceiptId } from './standaloneNote';
import { checkedNaming, namingWrites, namingPreview, saveNaming } from './standaloneNaming';

type Db = InstanceType<typeof Database>;
export const editWrites = [
  ...pointWrites,
  ...noteWrites,
  ...namingWrites,
  ...unitFlagWrites,
  ...rangeReviewWrites,
  ...recordWrites,
  ...languageWrites,
] as const;
export type EditWrite = (typeof editWrites)[number];
export function checkedEdit(method: EditWrite['command'], request: unknown) {
  switch (method) {
    case 'units.clearSourceRangeReview':
      return checkedRangeReview(method, request);
    case 'units.record.update':
      return checkedRecord(method, request);
    case 'units.language.mark':
      return checkedLanguage(method, request);
    case 'units.setSkipProcessing':
    case 'units.setManySkipProcessing':
    case 'units.setCertainty':
      return checkedUnitFlag(method, request);
    case 'notes.create':
    case 'notes.update':
      return checkedNote(method, request);
    case 'layers.rename':
    case 'naming.edit':
      return checkedNaming(method, request);
    default:
      return checkedPoint(method, request);
  }
}
export type EditAction = ReturnType<typeof checkedEdit>;
export function editPreview(db: Db, action: EditAction) {
  switch (action.kind) {
    case 'noteCreate':
    case 'noteUpdate':
      return notePreview(db, action);
    case 'sourceRangeReviewClear':
      return rangeReviewPreview(db, action);
    case 'unitRecord':
      return recordPreview(db, action);
    case 'textLanguage':
      return languagePreview(db, action);
    case 'skip':
    case 'skipMany':
    case 'certainty':
      return unitFlagPreview(db, action);
    case 'layers.rename':
    case 'naming.edit':
      return namingPreview(db, action);
    default:
      return pointPreview(db, action);
  }
}
export function saveEdit(db: Db, action: EditAction) {
  switch (action.kind) {
    case 'noteCreate':
    case 'noteUpdate':
      return saveNote(db, action);
    case 'sourceRangeReviewClear':
      return saveRangeReview(db, action);
    case 'unitRecord':
      return saveRecord(db, action);
    case 'textLanguage':
      return saveLanguage(db, action);
    case 'skip':
    case 'skipMany':
    case 'certainty':
      return saveUnitFlag(db, action);
    case 'layers.rename':
    case 'naming.edit':
      return saveNaming(db, action);
    default:
      return savePoint(db, action);
  }
}
export function editIdentity(db: Db, action: EditAction, result: unknown) {
  if (action.kind === 'textLanguage') {
    const unitId = languageReceiptId(action, result);
    return unitId === undefined ? undefined : { unitId };
  }
  if (action.kind === 'unitRecord') {
    const unitId = recordReceiptId(action, result);
    return unitId === undefined ? undefined : { unitId };
  }
  if (action.kind === 'sourceRangeReviewClear') {
    const unitId = rangeReviewReceiptId(action, result);
    return unitId === undefined ? undefined : { unitId };
  }
  if ('layerId' in action) {
    const unitIds = unitFlagReceiptIds(action, result);
    return unitIds ? { unitIds } : undefined;
  }
  const isNote = action.kind === 'noteCreate' || action.kind === 'noteUpdate';
  const id = pointIdentifier.safeParse(
    isNote ? noteReceiptId(db, result) : (result as { id?: unknown } | null)?.id,
  );
  if (!id.success || ('id' in action.input && action.input.id !== id.data)) return;
  if (isNote) return { noteId: id.data };
  if (action.kind === 'layers.rename') return { layerId: id.data };
  if (action.kind === 'naming.edit') return { presetId: id.data };
  return { pointId: id.data };
}
