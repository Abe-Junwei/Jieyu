import type { EditWrite } from './standaloneWriteCatalog';
export { editWrites, type EditWrite } from './standaloneWriteCatalog';
import {
  checkedLayerCreate,
  layerCreatePreview,
  saveLayerCreate,
  layerCreateIdentity,
} from './standaloneLayerCreate';
import { checkedHosts, hostsPreview, saveHosts, hostsIdentity } from './standaloneHosts';
import { checkedLane, lanePreview, saveLane, laneIdentity } from './standaloneLane';
import {
  checkedTextNotes,
  textNotesPreview,
  saveTextNotes,
  textNotesIdentity,
} from './standaloneTextNotes';
import {
  checkedReminder,
  reminderPreview,
  saveReminder,
  reminderIdentity,
} from './standaloneReminder';
import { checkedAsset, assetPreview, saveAsset, assetIdentity } from './standaloneAsset';
import { checkedCatalog, catalogPreview, saveCatalog, catalogIdentity } from './standaloneCatalog';
import {
  checkedMetadata,
  metadataPreview,
  saveMetadata,
  metadataIdentity,
} from './standaloneMetadata';
import {
  checkedRangeReview,
  rangeReviewPreview,
  saveRangeReview,
  rangeReviewReceiptId,
} from './standaloneRangeReview';
import { checkedRecord, recordPreview, saveRecord, recordReceiptId } from './standaloneRecord';
import {
  checkedLanguage,
  languagePreview,
  saveLanguage,
  languageReceiptId,
} from './standaloneLanguage';
import {
  checkedUnitFlag,
  unitFlagPreview,
  saveUnitFlag,
  unitFlagReceiptIds,
} from './standaloneUnitFlags';
import type Database from 'better-sqlite3';
import { checkedPoint, pointIdentifier, pointPreview, savePoint } from './standalonePoint';
import { checkedNote, notePreview, saveNote, noteReceiptId } from './standaloneNote';
import { checkedNaming, namingPreview, saveNaming } from './standaloneNaming';

type Db = InstanceType<typeof Database>;
export function checkedEdit(method: EditWrite['command'], request: unknown) {
  switch (method) {
    case 'layers.create':
      return checkedLayerCreate(method, request);
    case 'layers.setHosts':
    case 'layers.clearHosts':
    case 'layers.place':
      return checkedHosts(method, request);
    case 'layers.replaceLaneLocks':
    case 'layers.clearLaneLocks':
      return checkedLane(method, request);
    case 'notes.editUnits':
      return checkedTextNotes(method, request);
    case 'assets.reminder':
      return checkedReminder(method, request);
    case 'assets.link':
    case 'assets.patch':
      return checkedAsset(method, request);
    case 'orthographies.create':
    case 'orthographies.update':
    case 'bridges.create':
    case 'bridges.update':
      return checkedCatalog(method, request);
    case 'project.metadata.update':
    case 'manuscripts.metadata.update':
    case 'layers.metadata.update':
      return checkedMetadata(method, request);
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
export function editPreview(db: Db, action: EditAction, folder: string) {
  switch (action.kind) {
    case 'noteCreate':
    case 'noteUpdate':
      return notePreview(db, action);
    case 'layerCreate':
      return layerCreatePreview(db, action);
    case 'layers.setHosts':
    case 'layers.clearHosts':
    case 'layers.place':
      return hostsPreview(db, action);
    case 'layers.replaceLaneLocks':
    case 'layers.clearLaneLocks':
      return lanePreview(db, action);
    case 'notes':
      return textNotesPreview(db, action);
    case 'assets.reminder':
      return reminderPreview(db, action);
    case 'assets.link':
    case 'assets.patch':
      return assetPreview(db, action, folder);
    case 'orthographyCreate':
    case 'orthographyUpdate':
    case 'bridgeCreate':
    case 'bridgeUpdate':
      return catalogPreview(db, action);
    case 'projectMetadata':
    case 'manuscriptMetadata':
    case 'layerMetadata':
      return metadataPreview(db, action);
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
export function saveEdit(db: Db, action: EditAction, folder: string) {
  switch (action.kind) {
    case 'noteCreate':
    case 'noteUpdate':
      return saveNote(db, action);
    case 'layerCreate':
      return saveLayerCreate(db, action);
    case 'layers.setHosts':
    case 'layers.clearHosts':
    case 'layers.place':
      return saveHosts(db, action);
    case 'layers.replaceLaneLocks':
    case 'layers.clearLaneLocks':
      return saveLane(db, action);
    case 'notes':
      return saveTextNotes(db, action);
    case 'assets.reminder':
      return saveReminder(db, action);
    case 'assets.link':
    case 'assets.patch':
      return saveAsset(db, action, folder);
    case 'orthographyCreate':
    case 'orthographyUpdate':
    case 'bridgeCreate':
    case 'bridgeUpdate':
      return saveCatalog(db, action);
    case 'projectMetadata':
    case 'manuscriptMetadata':
    case 'layerMetadata':
      return saveMetadata(db, action);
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
  if (
    action.kind === 'projectMetadata' ||
    action.kind === 'manuscriptMetadata' ||
    action.kind === 'layerMetadata'
  )
    return metadataIdentity(action, result);
  if (
    action.kind === 'orthographyCreate' ||
    action.kind === 'orthographyUpdate' ||
    action.kind === 'bridgeCreate' ||
    action.kind === 'bridgeUpdate'
  )
    return catalogIdentity(action, result);
  if (action.kind === 'assets.link' || action.kind === 'assets.patch')
    return assetIdentity(db, action, result);
  if (action.kind === 'assets.reminder') return reminderIdentity(db, action, result);
  if (action.kind === 'notes') return textNotesIdentity(db, action, result);
  if (action.kind === 'layers.replaceLaneLocks' || action.kind === 'layers.clearLaneLocks')
    return laneIdentity(db, action, result);
  if (
    action.kind === 'layers.setHosts' ||
    action.kind === 'layers.clearHosts' ||
    action.kind === 'layers.place'
  )
    return hostsIdentity(db, action, result);
  if (action.kind === 'layerCreate') return layerCreateIdentity(db, action, result);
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
