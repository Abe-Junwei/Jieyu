import { replayParticipant, type ParticipantUndo } from './participantWrite';
import { replayAnalysis, type AnalysisUndo } from './analysisHistory';
import { replayProjectRecord, type ProjectRecordUndo } from './projectRecordHistory';
import { replayLexicon, type LexiconUndo } from './lexiconHistory';
import { replayFieldDefinition, type FieldDefinitionUndo } from './fieldDefinitionHistory';
import { replayFieldValue, type FieldValueUndo } from './fieldValueHistory';
import { replayCatalog, type CatalogUndo } from './catalogHistory';
import { replayLiftImport, type LiftUndo } from './liftHistory';
import { replayMediaLifecycle, type MediaLifecycleUndo } from './mediaLifecycleHistory';
import { replayRecording, type RecordingUndo } from './recordingHistory';
import { replaySpeaker, type SpeakerUndo } from './speakerHistory';
import {
  replayTextLanguage,
  type TextLanguageUndo,
  writeTextLanguageRanges,
} from './textLanguageWrite';
import { getManuscript } from './manuscripts';
import {
  rejectDisabledSourceEdit,
  rejectPendingSourceEdit,
  pendingSourceAlignment,
} from './sourceAlignmentGuard';
import { splitRecordFields } from './unitRecordTransforms';
import { replayLayerChange, type LayerHistoryChange } from './layerHistory';
import { replayUnitRecord, type UnitRecordUndo } from './unitRecords';

import { replayAssetChange, retargetEditAssetHistory, type AssetUndo } from './projectAssetHistory';
import { bindAssetHistoryHolds } from './projectAssetReferences';
import { assetFileOf } from './projectAssets';
import { replayManuscriptCreation, type ManuscriptCreationUndo } from './manuscriptCreationHistory';
import { replayMetadata, retargetMetadataHistory, type MetadataUndo } from './projectMetadata';
import type { MetadataSnapshot } from './metadataSnapshot';
import {
  readHistory,
  readCommittedHistory,
  editHistory,
  resetHistory,
  manuscriptScope,
  rememberHistoryFrame,
  moveHistoryFrame,
  dropHistoryFrame,
  removeFrames,
  clearHistory,
  withHistoryTransaction,
  type HistoryBook as Book,
  type HistoryScope,
} from './sessionHistory';
import { redoAutoSegments, undoAutoSegments, type AutoSegmentUndo } from './unitAutoSegment';
import { undoNext, redoNext, type UnitNextUndo } from './unitNext';
import { beginSourceReplay } from './manuscriptDirectTextHistory';
import { replayAttachMedia, type AttachMediaUndo } from './manuscriptMedia';
import type { SourceAlignmentCompleteUndo, SourceAlignmentUndo } from './manuscriptSourceAlignment';
import {
  redoCompletedSourceAlignment,
  undoCompletedSourceAlignment,
} from './sourceAlignmentCompletion';
import {
  redoClearUnitSourceRangeReview,
  undoClearUnitSourceRangeReview,
  type SourceAlignmentReviewUndo,
} from './sourceAlignmentRangeReview';
import { undoUntimedCreate, redoUntimedCreate, type UntimedCreateUndo } from './unitUntimedCreate';
import { replayReorder, type UnitReorderUndo } from './unitReorder';
import { replayClearAlignment, type ClearAlignmentUndo } from './unitAlignment';
import { replayUnitNotes, type UnitNotesUndo } from './unitNotes';
import { replayCertainty, type CertaintyUndo } from './unitCertainty';
import { replayProcessing, type ProcessingUndo } from './unitProcessing';
import { splitTextPreview } from './unitSplitTextPlan';
import { undoTextClear, redoTextClear, type TextClearUndo } from './unitTextClear';
import type Database from 'better-sqlite3';
import { undoUnitText } from './analysisRestore';
import { redoAssignSpeaker, undoAssignSpeaker, type SpeakerAssignUndo } from './speakerAssign';
import {
  moveSharedBoundary,
  moveUnitSpan,
  moveUnitEdge,
  restoreRemovedUnit,
  treeStillMatches,
  type EdgeMove,
  type SharedBoundaryMove,
  type UnitSpanMove,
} from './unitEdges';
import { splitUnit, undoSplit, type UnitSplitUndo } from './unitSplit';
import { mergeUnits, undoMerge, type UnitMergeUndo } from './unitMerge';
import {
  deleteUnitTree,
  readRemovedUnit,
  readRemovedTextDrafts,
  type RemovedUnit,
} from './unitSpan';
import { retimeManuscript, type RetimeUndo } from './manuscripts';
import {
  redoPointCreate,
  redoPointDelete,
  redoPointLabel,
  redoPointMove,
  undoPointCreate,
  undoPointDelete,
  undoPointLabel,
  undoPointMove,
  type Point,
  type PointCreateUndo,
  type PointDeleteUndo,
  type PointLabelUndo,
  type PointMoveUndo,
} from './points';
import {
  readStoredUnit,
  redoAssignTime,
  undoAssignTime,
  updateUnitText,
  type AssignTimeUndo,
  type Unit,
  type UnitTextUndo,
} from './units';
import { redoDetachMedia, undoDetachMedia, type DetachMediaUndo } from './manuscripts';

type SqliteDatabase = InstanceType<typeof Database>;

export type SessionEditResult = Unit | Unit[] | Point | Point[] | MetadataSnapshot[];

export type SessionEdit =
  | { kind: 'recording'; undo: RecordingUndo }
  | { kind: 'manuscriptLifecycle'; undo: MediaLifecycleUndo }
  | { kind: 'mediaLifecycle'; undo: MediaLifecycleUndo }
  | { kind: 'participant'; undo: ParticipantUndo }
  | { kind: 'speaker'; undo: SpeakerUndo }
  | { kind: 'catalog'; undo: CatalogUndo }
  | { kind: 'fieldValue'; undo: FieldValueUndo }
  | { kind: 'fieldDefinition'; undo: FieldDefinitionUndo }
  | { kind: 'lexicon'; undo: LexiconUndo }
  | { kind: 'projectRecord'; undo: ProjectRecordUndo }
  | { kind: 'analysis'; undo: AnalysisUndo }
  | { kind: 'liftImport'; undo: LiftUndo }
  | { kind: 'projectAsset'; undo: AssetUndo }
  | { kind: 'manuscriptCreate'; undo: ManuscriptCreationUndo }
  | { kind: 'metadata'; undo: MetadataUndo }
  | { kind: 'language'; undo: TextLanguageUndo }
  | { kind: 'layer'; undo: LayerHistoryChange }
  | { kind: 'unitRecord'; undo: UnitRecordUndo }
  | { kind: 'notes'; undo: UnitNotesUndo }
  | { kind: 'certainty'; undo: CertaintyUndo }
  | { kind: 'skip'; undo: ProcessingUndo }
  | { kind: 'clearText'; undo: TextClearUndo }
  | { kind: 'text'; undo: UnitTextUndo }
  | { kind: 'split'; undo: UnitSplitUndo }
  | { kind: 'merge'; undo: UnitMergeUndo }
  | { kind: 'assign'; undo: SpeakerAssignUndo }
  | { kind: 'edge'; undo: EdgeMove }
  | { kind: 'boundary'; undo: SharedBoundaryMove }
  | { kind: 'span'; undo: UnitSpanMove }
  | { kind: 'autoSegment'; undo: AutoSegmentUndo }
  | { kind: 'create'; undo: { manuscriptId: string; tree: RemovedUnit; acceptedRun?: string } }
  | { kind: 'delete'; undo: { manuscriptId: string; tree: RemovedUnit } }
  | { kind: 'deleteMany'; undo: { manuscriptId: string; trees: RemovedUnit[] } }
  | { kind: 'retime'; undo: RetimeUndo; offsetMs: number; scale: number }
  | { kind: 'pointCreate'; undo: PointCreateUndo }
  | { kind: 'pointDelete'; undo: PointDeleteUndo }
  | { kind: 'pointLabel'; undo: PointLabelUndo }
  | { kind: 'pointMove'; undo: PointMoveUndo }
  | { kind: 'assignTime'; undo: AssignTimeUndo }
  | { kind: 'detachMedia'; undo: DetachMediaUndo }
  | { kind: 'clearAlignment'; undo: ClearAlignmentUndo }
  | { kind: 'createUntimed'; undo: UntimedCreateUndo }
  | { kind: 'reorder'; undo: UnitReorderUndo }
  | { kind: 'attachMedia'; undo: AttachMediaUndo }
  | { kind: 'sourceAlignment'; undo: SourceAlignmentUndo }
  | { kind: 'sourceAlignmentComplete'; undo: SourceAlignmentCompleteUndo }
  | { kind: 'sourceRangeReviewClear'; undo: SourceAlignmentReviewUndo }
  | { kind: 'saveAndNext'; undo: UnitNextUndo };

// Session history is memory-only; a restart drops it after committed SQL has survived.
let activeSessionId: string | undefined;
export function sessionHeldFileIds(excludingAssetId?: string): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const session of readCommittedHistory().books.values()) {
    for (const book of session.values()) {
      for (const frame of [...book.undo, ...book.redo]) {
        if (frame.edit.kind === 'projectAsset' && frame.edit.undo.id === excludingAssetId) continue;
        for (const id of fileIdsOf(frame.edit)) ids.add(id);
      }
    }
  }
  return ids;
}

bindAssetHistoryHolds((file, excludingAssetId) => {
  if (file.kind === 'attachment' && sessionHeldFileIds(excludingAssetId).has(file.id)) return true;
  for (const books of readCommittedHistory().books.values())
    for (const book of books.values())
      for (const frame of [...book.undo, ...book.redo]) {
        if (
          frame.edit.kind === 'participant' &&
          frame.edit.undo.proofFiles.some((p) => {
            // The owning joint step is removing this registration itself.
            if (
              p.assetId === excludingAssetId &&
              frame.edit.kind === 'participant' &&
              frame.edit.undo.imports.some((item) => item.change.id === p.assetId)
            )
              return false;
            if (p.kind !== file.kind || p.id !== file.id) return false;
            // Only a proof already undone in this session can follow its
            // own registration onto the redo stack. Purge still checks the ID.
            if (
              p.kind !== 'media' ||
              p.assetId !== excludingAssetId ||
              activeSessionId == null ||
              activeSessionId === ''
            )
              return true;
            const scope = frame.scopeIds[0];
            return (
              scope == null ||
              readHistory()
                .books.get(activeSessionId)
                ?.get(scope)
                ?.redo.some((other) => other.frameId === frame.frameId) !== true
            );
          })
        )
          return true;
        if (file.kind === 'media') {
          if (
            (frame.edit.kind === 'mediaLifecycle' || frame.edit.kind === 'manuscriptLifecycle') &&
            frame.edit.undo.before.media?.id === file.id
          )
            return true;
          if (frame.edit.kind === 'detachMedia' && frame.edit.undo.mediaId === file.id) return true;
          if (
            frame.edit.kind === 'attachMedia' &&
            [frame.edit.undo.beforeMediaId, frame.edit.undo.afterMediaId].includes(file.id)
          )
            return true;
        }
        const assets =
          frame.edit.kind === 'liftImport'
            ? frame.edit.undo.assets.map((a) => a.after)
            : frame.edit.kind === 'projectAsset'
              ? frame.edit.undo.id === excludingAssetId
                ? []
                : [frame.edit.undo.before, frame.edit.undo.after]
              : [];
        for (const value of assets) {
          if (!value) continue;
          const held = assetFileOf(value.asset);
          if (held.kind === file.kind && held.id === file.id) return true;
        }
      }
  return false;
});

export function consumeRedoSweep(): boolean {
  const state = editHistory();
  const due = state.redoSweepDue;
  state.redoSweepDue = false;
  return due;
}

export function bindSessionEdit(sessionId: string): void {
  activeSessionId = sessionId;
}

export function expireSessionEdit(): void {
  activeSessionId = undefined;
  resetHistory();
}

function fileIdsOf(edit: SessionEdit): string[] {
  switch (edit.kind) {
    case 'catalog':
      return [];
    case 'fieldValue':
      return [];
    case 'fieldDefinition':
      return [];
    case 'lexicon':
      return [];
    case 'projectRecord':
      return [];
    case 'analysis':
      return [];
    case 'liftImport':
      return edit.undo.assets.flatMap((a) =>
        a.after?.asset.file_id != null ? [a.after.asset.file_id] : [],
      );
    case 'projectAsset':
      return [edit.undo.before, edit.undo.after].flatMap((value) =>
        value?.asset.file_id != null ? [value.asset.file_id] : [],
      );
    case 'manuscriptCreate':
      return [];
    case 'recording':
      return [edit.undo.before, edit.undo.after].flatMap(
        (state) => state?.clips.map((clip) => clip.file_id) ?? [],
      );
    case 'manuscriptLifecycle':
    case 'mediaLifecycle':
      return [];
    case 'participant':
      return edit.undo.proofFiles.filter((f) => f.kind === 'attachment').map((f) => f.id);
    case 'speaker':
    case 'metadata':
    case 'language':
    case 'unitRecord':
    case 'layer':
      return [];
    case 'create':
    case 'delete':
      return edit.undo.tree.audios.map((row) => row.file_id);
    case 'deleteMany':
      return edit.undo.trees.flatMap((tree) => tree.audios.map((row) => row.file_id));
    case 'saveAndNext':
      return edit.undo.created.trees.flatMap((tree) => tree.audios.map((row) => row.file_id));
    case 'createUntimed':
      return edit.undo.trees.flatMap((tree) => tree.audios.map((row) => row.file_id));
    case 'split':
      return edit.undo.removed.flatMap((tree) => tree.audios.map((row) => row.file_id));
    case 'merge':
      return edit.undo.sources.flatMap((side) => side.audios.map((row) => row.file_id));
    case 'sourceAlignmentComplete':
      return edit.undo.deletedUnits.flatMap((tree) => tree.audios.map((row) => row.file_id));
    case 'autoSegment':
    case 'clearText':
    case 'text':
    case 'notes':
    case 'certainty':
    case 'skip':
    case 'assign':
    case 'edge':
    case 'boundary':
    case 'span':
    case 'retime':
    case 'pointCreate':
    case 'pointDelete':
    case 'pointLabel':
    case 'pointMove':
    case 'reorder':
    case 'clearAlignment':
    case 'assignTime':
    case 'attachMedia':
    case 'detachMedia':
    case 'sourceAlignment':
    case 'sourceRangeReviewClear':
      return [];
    default: {
      const unreachable: never = edit;
      return unreachable;
    }
  }
}

function manuscriptOf(edit: SessionEdit): string {
  switch (edit.kind) {
    case 'recording':
      return edit.undo.manuscriptId;
    case 'manuscriptLifecycle':
    case 'mediaLifecycle':
      return edit.undo.before.linked[0]?.id ?? edit.undo.id;
    case 'lexicon':
      return edit.undo.graph?.manuscriptId ?? edit.undo.id;
    case 'participant':
    case 'speaker':
    case 'catalog':
    case 'fieldValue':
    case 'fieldDefinition':
    case 'projectRecord':
    case 'liftImport':
    case 'projectAsset':
      return edit.undo.id;
    case 'analysis':
      return edit.undo.manuscriptId;
    case 'manuscriptCreate':
      return edit.undo.manuscriptId;
    case 'metadata':
      return edit.undo.after[0]!.id;
    case 'language':
    case 'unitRecord':
    case 'layer':
    case 'clearText':
      return edit.undo.manuscriptId;
    case 'text':
      return edit.undo.prior.manuscriptId;
    case 'split':
    case 'merge':
    case 'notes':
    case 'certainty':
    case 'skip':
    case 'assign':
    case 'edge':
    case 'boundary':
    case 'span':
    case 'create':
    case 'delete':
    case 'deleteMany':
    case 'autoSegment':
    case 'pointCreate':
    case 'pointDelete':
    case 'pointLabel':
    case 'pointMove':
    case 'createUntimed':
    case 'saveAndNext':
    case 'reorder':
    case 'clearAlignment':
    case 'assignTime':
    case 'attachMedia':
    case 'detachMedia':
    case 'sourceAlignment':
    case 'sourceAlignmentComplete':
    case 'sourceRangeReviewClear':
      return edit.undo.manuscriptId;
    case 'retime':
      return edit.undo.manuscriptId;
    default: {
      const unreachable: never = edit;
      return unreachable;
    }
  }
}

export function rememberSessionEdit(sessionId: string, edit: SessionEdit): void {
  if (activeSessionId !== sessionId) return;
  const manuscriptId = manuscriptOf(edit);
  const scopes: HistoryScope[] = [manuscriptScope(manuscriptId)];
  rememberHistoryFrame(sessionId, edit, scopes, {
    merge: (first, last) =>
      first.kind === 'text' &&
      last.kind === 'text' &&
      first.undo.unitId === last.undo.unitId &&
      first.undo.textLayerId === last.undo.textLayerId
        ? {
            kind: 'text',
            undo: {
              ...last.undo,
              prior: first.undo.prior,
              analysisAffected: first.undo.analysisAffected || last.undo.analysisAffected,
            },
          }
        : null,
  });
  editHistory().lastManuscript.set(sessionId, manuscriptId);
}

/** Offset saves stay on the begin frame so later text undo is not buried. */
export function reviseSourceAlignmentFrame(
  sessionId: string,
  undo: SourceAlignmentUndo,
  operationId: string,
): boolean {
  if (activeSessionId !== sessionId) return false;
  let found = false;
  for (const book of editHistory().books.get(sessionId)?.values() ?? []) {
    for (const frame of book.undo) {
      if (frame.edit.kind !== 'sourceAlignment' || frame.edit.undo.id !== undo.id) continue;
      if (frame.edit.undo.directText) undo.directText = frame.edit.undo.directText;
      frame.edit = { kind: 'sourceAlignment', undo };
      frame.operationIds.push(operationId);
      book.revision += 1;
      found = true;
    }
  }
  return found;
}

/** Cancel removes only this alignment's pending frames, including ones shared across scopes. */
export function dropSourceAlignmentFrames(sessionId: string, alignmentId: string): void {
  if (activeSessionId !== sessionId) return;
  const ids = new Set<string>();
  for (const book of readHistory().books.get(sessionId)?.values() ?? []) {
    for (const frame of [...book.undo, ...book.redo]) {
      if (frame.edit.kind === 'sourceAlignment' && frame.edit.undo.id === alignmentId)
        ids.add(frame.frameId);
    }
  }
  removeFrames(sessionId, ids);
}

export function clearSessionEdit(sessionId?: string): void {
  clearHistory(sessionId);
}

export function sessionEditManuscript(
  sessionId: string,
  manuscriptId: string | undefined,
): string | undefined {
  return manuscriptId ?? readHistory().lastManuscript.get(sessionId);
}

function topBook(sessionId: string, manuscriptId: string | undefined): Book | undefined {
  const id = manuscriptId ?? readHistory().lastManuscript.get(sessionId);
  if (id === undefined) return undefined;
  return editHistory().books.get(sessionId)?.get(manuscriptScope(id));
}

export function undoSessionEdit(
  sessionId: string,
  db: SqliteDatabase,
  only?: 'text',
  manuscriptId?: string,
): SessionEditResult {
  return withHistoryTransaction(db, () => {
    const book = activeSessionId === sessionId ? topBook(sessionId, manuscriptId) : undefined;
    const frame = book?.undo[book.undo.length - 1];
    if (!frame || (only === 'text' && frame.edit.kind !== 'text')) {
      throw new Error('unit text undo is empty');
    }
    const finish = beginSourceReplay(db, sessionId, frame, 'undo');
    const undone = guarded(db, () => applyUndo(db, frame.edit));
    moveHistoryFrame(sessionId, frame, 'undo');
    finish?.();
    if (
      frame.edit.kind === 'metadata' ||
      frame.edit.kind === 'fieldValue' ||
      frame.edit.kind === 'fieldDefinition'
    )
      retargetMetadataHistory(db, sessionId, frame.scopeIds);
    retargetEditAssetHistory(db, sessionId, frame.edit);
    retargetGeneration(db, sessionId, manuscriptOf(frame.edit), frame.edit.kind);
    return undone;
  });
}

export function redoSessionEdit(
  sessionId: string,
  db: SqliteDatabase,
  manuscriptId?: string,
): SessionEditResult {
  return withHistoryTransaction(db, () => {
    const book = activeSessionId === sessionId ? topBook(sessionId, manuscriptId) : undefined;
    const frame = book?.redo[book.redo.length - 1];
    if (!frame) throw new Error('unit text redo is empty');
    const finish = beginSourceReplay(db, sessionId, frame, 'redo');
    const next = guarded(db, () => applyRedo(db, frame.edit));
    moveHistoryFrame(sessionId, frame, 'redo', next.edit);
    finish?.();
    if (
      frame.edit.kind === 'metadata' ||
      frame.edit.kind === 'fieldValue' ||
      frame.edit.kind === 'fieldDefinition'
    )
      retargetMetadataHistory(db, sessionId, frame.scopeIds);
    retargetEditAssetHistory(db, sessionId, frame.edit);
    retargetGeneration(db, sessionId, manuscriptOf(next.edit), next.edit.kind);
    return next.value;
  });
}

/** ADR-0129: the step stays on its stack; only an explicit drop removes it. */
export class StaleEditError extends Error {
  readonly code = 'edit-stale';
}

function guarded<T>(db: SqliteDatabase, apply: () => T): T {
  try {
    return db.transaction(apply)();
  } catch (error) {
    if (error instanceof Error && error.message.endsWith('is stale')) {
      throw new StaleEditError(error.message);
    }
    throw error;
  }
}

/** Removes the top step without applying it. Returns false when that stack is empty. */
export function dropSessionEdit(
  sessionId: string,
  stack: 'undo' | 'redo',
  manuscriptId?: string,
): boolean {
  const id = manuscriptId ?? readHistory().lastManuscript.get(sessionId);
  return activeSessionId === sessionId && id !== undefined
    ? dropHistoryFrame(sessionId, manuscriptScope(id), stack)
    : false;
}

export function retargetGeneration(
  db: SqliteDatabase,
  sessionId: string,
  manuscriptId: string,
  kind: SessionEdit['kind'],
): void {
  const row = db
    .prepare('SELECT generation, lifecycle_generation, asset_id FROM manuscripts WHERE id = ?')
    .get(manuscriptId) as
    { generation: number; lifecycle_generation: number; asset_id: string | null } | undefined;
  if (!row) return;
  const book = editHistory().books.get(sessionId)?.get(manuscriptScope(manuscriptId));
  if (!book) return;
  for (const frame of book.undo) stampGeneration(db, frame.edit, row.generation);
  // A reversed source change restores the same binding with a newer lifecycle token.
  // Keep ordinary drafts, metadata revisions and unrelated lifecycle changes stale.
  if (
    kind !== 'attachMedia' &&
    kind !== 'detachMedia' &&
    kind !== 'sourceAlignment' &&
    kind !== 'sourceAlignmentComplete'
  )
    return;
  for (const { edit } of [...book.undo, ...book.redo]) {
    if (edit.kind !== 'metadata') continue;
    for (const item of [...edit.undo.before, ...edit.undo.after]) {
      if (
        item.kind === 'manuscript' &&
        item.id === manuscriptId &&
        (item.source?.assetId ?? null) === row.asset_id
      )
        item.lifecycleGeneration = row.lifecycle_generation;
    }
  }
}

function stampGeneration(db: SqliteDatabase, edit: SessionEdit, generation: number): void {
  switch (edit.kind) {
    case 'catalog':
    case 'fieldValue':
    case 'fieldDefinition':
    case 'lexicon':
    case 'projectRecord':
    case 'analysis':
    case 'liftImport':
    case 'projectAsset':
      return;
    case 'manuscriptCreate':
      return;
    case 'recording':
      return;
    case 'manuscriptLifecycle':
    case 'mediaLifecycle':
      return;
    case 'participant':
    case 'speaker':
    case 'metadata':
    case 'language':
    case 'unitRecord':
    case 'layer':
      return;
    case 'clearText':
      return;
    case 'saveAndNext':
      if (edit.undo.text) stampGeneration(db, { kind: 'text', undo: edit.undo.text }, generation);
      return;
    case 'text': {
      edit.undo.after.manuscriptGeneration = generation;
      const row = db
        .prepare('SELECT analysis_generation AS analysisGeneration FROM units WHERE id = ?')
        .get(edit.undo.unitId) as { analysisGeneration: number } | undefined;
      if (row) edit.undo.after.analysisGeneration = row.analysisGeneration;
      return;
    }
    case 'split':
    case 'merge':
      edit.undo.manuscriptGeneration = generation;
      return;
    case 'notes':
    case 'certainty':
    case 'skip':
    case 'assign':
    case 'edge':
    case 'boundary':
    case 'span':
    case 'create':
    case 'delete':
    case 'deleteMany':
    case 'autoSegment':
    case 'pointCreate':
    case 'pointDelete':
    case 'pointLabel':
    case 'pointMove':
    case 'createUntimed':
    case 'reorder':
    case 'clearAlignment':
    case 'assignTime':
    case 'attachMedia':
    case 'detachMedia':
    case 'sourceAlignment':
    case 'sourceRangeReviewClear':
      return;
    case 'sourceAlignmentComplete': {
      const current = getManuscript(db, edit.undo.manuscriptId);
      if (current) edit.undo.lifecycleGeneration = current.lifecycleGeneration;
      return;
    }
    case 'retime':
      return;
    default: {
      const unreachable: never = edit;
      return unreachable;
    }
  }
}

function assertAlignmentHistory(db: SqliteDatabase, edit: SessionEdit): void {
  if (edit.kind === 'participant' || edit.kind === 'speaker' || edit.kind === 'mediaLifecycle')
    return;
  const id = manuscriptOf(edit);
  rejectDisabledSourceEdit(db, id);
  if (!pendingSourceAlignment(db, id) || edit.kind === 'sourceAlignment') return;
  const untimed = edit.kind === 'create' && edit.undo.tree.unit.start_ms === null;
  if (edit.kind !== 'text' && edit.kind !== 'createUntimed' && !untimed)
    rejectPendingSourceEdit(db, id);
}

export function applyUndo(db: SqliteDatabase, edit: SessionEdit): SessionEditResult {
  assertAlignmentHistory(db, edit);
  switch (edit.kind) {
    case 'recording':
      replayRecording(db, edit.undo, false);
      return [];
    case 'manuscriptLifecycle':
    case 'mediaLifecycle':
      replayMediaLifecycle(db, edit.undo, false, edit.kind === 'manuscriptLifecycle');
      return [];
    case 'participant':
      replayParticipant(db, edit.undo, false);
      return [];
    case 'speaker':
      replaySpeaker(db, edit.undo, false);
      return [];
    case 'catalog':
      replayCatalog(db, edit.undo, false);
      return [];
    case 'fieldValue':
      replayFieldValue(db, edit.undo, false);
      return [];
    case 'fieldDefinition':
      replayFieldDefinition(db, edit.undo, false);
      return [];
    case 'lexicon':
      replayLexicon(db, edit.undo, false);
      return [];
    case 'projectRecord':
      replayProjectRecord(db, edit.undo, false);
      return [];
    case 'analysis':
      replayAnalysis(db, edit.undo, false);
      return [];
    case 'liftImport':
      replayLiftImport(db, edit.undo, false);
      return [];
    case 'projectAsset':
      replayAssetChange(db, edit.undo, false);
      return [];
    case 'manuscriptCreate':
      replayManuscriptCreation(db, edit.undo, false);
      return [];
    case 'language':
      replayTextLanguage(db, edit.undo, false);
      return [];
    case 'layer':
      replayLayerChange(db, edit.undo, false);
      return [];
    case 'unitRecord':
      replayUnitRecord(db, edit.undo, false);
      return [];
    case 'metadata':
      return replayMetadata(db, edit.undo, false);
    case 'clearText':
      return undoTextClear(db, edit.undo);
    case 'text':
      return undoUnitText(db, edit.undo);
    case 'split':
      return undoSplit(db, edit.undo);
    case 'merge':
      return undoMerge(db, edit.undo);
    case 'notes':
      return replayUnitNotes(db, edit.undo, false);
    case 'certainty':
      return replayCertainty(db, edit.undo, false);
    case 'skip':
      return replayProcessing(db, edit.undo, false);
    case 'assign':
      return undoAssignSpeaker(db, edit.undo);
    case 'edge':
      return undoEdge(db, edit.undo);
    case 'boundary':
      return undoBoundary(db, edit.undo);
    case 'span':
      return undoSpan(db, edit.undo);
    case 'autoSegment':
      return undoAutoSegments(db, edit.undo);
    case 'create':
      if (edit.undo.acceptedRun !== undefined) adjustAcceptance(db, edit.undo.acceptedRun, -1);
      return undoCreate(db, edit.undo.tree);
    case 'delete':
      return restoreRemovedUnit(db, edit.undo.tree);
    case 'deleteMany':
      return edit.undo.trees.map((tree) => restoreRemovedUnit(db, tree));
    case 'retime':
      edit.undo.manuscriptGeneration = retimeManuscript(
        db,
        { manuscriptId: edit.undo.manuscriptId, offsetMs: edit.offsetMs, scale: edit.scale },
        { direction: 'undo', undo: edit.undo },
      ).undo.manuscriptGeneration;
      return [];
    case 'pointCreate':
      return undoPointCreate(db, edit.undo);
    case 'pointDelete':
      return undoPointDelete(db, edit.undo);
    case 'pointLabel':
      return undoPointLabel(db, edit.undo);
    case 'pointMove':
      return undoPointMove(db, edit.undo);
    case 'createUntimed':
      return undoUntimedCreate(db, edit.undo);
    case 'saveAndNext':
      return undoNext(db, edit.undo);
    case 'reorder':
      return replayReorder(db, edit.undo, false);
    case 'clearAlignment':
      return replayClearAlignment(db, edit.undo, false);
    case 'assignTime':
      return undoAssignTime(db, edit.undo);
    case 'attachMedia':
      replayAttachMedia(db, edit.undo, false);
      return [];
    case 'sourceAlignment':
      throw new Error('source alignment is cancelled, not undone');
    case 'sourceAlignmentComplete':
      undoCompletedSourceAlignment(db, edit.undo);
      return [];
    case 'sourceRangeReviewClear':
      undoClearUnitSourceRangeReview(db, edit.undo);
      return readStoredUnit(db, edit.undo.unitId) ?? [];
    case 'detachMedia':
      undoDetachMedia(db, edit.undo);
      return [];
    default: {
      const unreachable: never = edit;
      return unreachable;
    }
  }
}

export function applyRedo(
  db: SqliteDatabase,
  edit: SessionEdit,
): { value: SessionEditResult; edit: SessionEdit } {
  assertAlignmentHistory(db, edit);
  switch (edit.kind) {
    case 'recording':
      replayRecording(db, edit.undo, true);
      return { value: [], edit };
    case 'manuscriptLifecycle':
    case 'mediaLifecycle':
      replayMediaLifecycle(db, edit.undo, true, edit.kind === 'manuscriptLifecycle');
      return { value: [], edit };
    case 'participant':
      replayParticipant(db, edit.undo, true);
      return { value: [], edit };
    case 'speaker':
      replaySpeaker(db, edit.undo, true);
      return { value: [], edit };
    case 'catalog':
      replayCatalog(db, edit.undo, true);
      return { value: [], edit };
    case 'fieldValue':
      replayFieldValue(db, edit.undo, true);
      return { value: [], edit };
    case 'fieldDefinition':
      replayFieldDefinition(db, edit.undo, true);
      return { value: [], edit };
    case 'lexicon':
      replayLexicon(db, edit.undo, true);
      return { value: [], edit };
    case 'projectRecord':
      replayProjectRecord(db, edit.undo, true);
      return { value: [], edit };
    case 'analysis':
      replayAnalysis(db, edit.undo, true);
      return { value: [], edit };
    case 'liftImport':
      replayLiftImport(db, edit.undo, true);
      return { value: [], edit };
    case 'projectAsset':
      replayAssetChange(db, edit.undo, true);
      return { value: [], edit };
    case 'manuscriptCreate':
      replayManuscriptCreation(db, edit.undo, true);
      return { value: [], edit };
    case 'language':
      replayTextLanguage(db, edit.undo, true);
      return { value: [], edit };
    case 'layer':
      replayLayerChange(db, edit.undo, true);
      return { value: [], edit };
    case 'unitRecord':
      replayUnitRecord(db, edit.undo, true);
      return { value: [], edit };
    case 'metadata':
      return { value: replayMetadata(db, edit.undo, true), edit };
    case 'clearText': {
      const undo = redoTextClear(db, edit.undo);
      return {
        value: undo.before.map((row) => readStoredUnit(db, row.unitId, undo.textLayerId)!),
        edit: { kind: 'clearText', undo },
      };
    }
    case 'text':
      return redoText(db, edit.undo);
    case 'split':
      return redoSplit(db, edit.undo);
    case 'merge':
      return redoMerge(db, edit.undo);
    case 'notes':
      return { value: replayUnitNotes(db, edit.undo, true), edit };
    case 'certainty':
      return { value: replayCertainty(db, edit.undo, true), edit };
    case 'skip':
      return { value: replayProcessing(db, edit.undo, true), edit };
    case 'assign':
      return redoAssign(db, edit.undo);
    case 'edge':
      return redoEdge(db, edit.undo);
    case 'boundary':
      return redoBoundary(db, edit.undo);
    case 'span':
      return redoSpan(db, edit.undo);
    case 'autoSegment':
      return { value: redoAutoSegments(db, edit.undo), edit };
    case 'create': {
      try {
        if (edit.undo.acceptedRun !== undefined) adjustAcceptance(db, edit.undo.acceptedRun, 1);
        const unit = restoreRemovedUnit(db, edit.undo.tree);
        return { value: unit, edit };
      } catch (error) {
        if (error instanceof Error && error.message.endsWith('undo is stale')) {
          throw new Error('unit create redo is stale');
        }
        throw error;
      }
    }
    case 'delete': {
      if (!treeStillMatches(db, edit.undo.tree)) throw new Error('unit delete redo is stale');
      deleteUnitTree(db, edit.undo.tree.unit.id);
      const ghost = readStoredUnit(db, edit.undo.tree.unit.id);
      if (ghost) throw new Error('unit delete redo is stale');
      return { value: unitFromTree(edit.undo.tree), edit };
    }
    case 'deleteMany': {
      if (edit.undo.trees.some((tree) => !treeStillMatches(db, tree))) {
        throw new Error('unit delete redo is stale');
      }
      for (const tree of edit.undo.trees) deleteUnitTree(db, tree.unit.id);
      if (edit.undo.trees.some((tree) => readStoredUnit(db, tree.unit.id))) {
        throw new Error('unit delete redo is stale');
      }
      return { value: edit.undo.trees.map(unitFromTree), edit };
    }
    case 'retime': {
      const retimed = retimeManuscript(
        db,
        {
          manuscriptId: edit.undo.manuscriptId,
          offsetMs: edit.offsetMs,
          scale: edit.scale,
        },
        { direction: 'redo', undo: edit.undo },
      );
      return {
        value: [],
        edit: {
          kind: 'retime',
          undo: retimed.undo,
          offsetMs: edit.offsetMs,
          scale: edit.scale,
        },
      };
    }
    case 'pointCreate':
      return { value: redoPointCreate(db, edit.undo), edit };
    case 'pointDelete':
      return { value: redoPointDelete(db, edit.undo), edit };
    case 'pointLabel': {
      const after = redoPointLabel(db, edit.undo);
      return {
        value: after,
        edit: {
          kind: 'pointLabel',
          undo: { manuscriptId: edit.undo.manuscriptId, before: edit.undo.before, after },
        },
      };
    }
    case 'pointMove': {
      const after = redoPointMove(db, edit.undo);
      return {
        value: after,
        edit: {
          kind: 'pointMove',
          undo: { manuscriptId: edit.undo.manuscriptId, before: edit.undo.before, after },
        },
      };
    }
    case 'createUntimed':
      return { value: redoUntimedCreate(db, edit.undo), edit };
    case 'saveAndNext': {
      const result = redoNext(db, edit.undo);
      return { value: result.units, edit: { kind: 'saveAndNext', undo: result.undo } };
    }
    case 'reorder':
      return { value: replayReorder(db, edit.undo, true), edit };
    case 'clearAlignment':
      return { value: replayClearAlignment(db, edit.undo, true), edit };
    case 'assignTime':
      return { value: redoAssignTime(db, edit.undo), edit };
    case 'attachMedia':
      replayAttachMedia(db, edit.undo, true);
      return { value: [], edit };
    case 'sourceAlignment':
      throw new Error('source alignment is cancelled, not undone');
    case 'sourceAlignmentComplete':
      redoCompletedSourceAlignment(db, edit.undo);
      return { value: [], edit };
    case 'sourceRangeReviewClear':
      redoClearUnitSourceRangeReview(db, edit.undo);
      return { value: readStoredUnit(db, edit.undo.unitId) ?? [], edit };
    case 'detachMedia':
      redoDetachMedia(db, edit.undo);
      return { value: [], edit };
    default: {
      const unreachable: never = edit;
      return unreachable;
    }
  }
}

function undoEdge(db: SqliteDatabase, undo: EdgeMove): Unit {
  const unit = readStoredUnit(db, undo.unitId);
  const current = undo.edge === 'start' ? unit?.startMs : unit?.endMs;
  if (!unit || current !== undo.to) throw new Error('edge undo is stale');
  return moveUnitEdge(
    db,
    {
      unitId: undo.unitId,
      edge: undo.edge,
      time: undo.from,
      ...(undo.followers ? { followers: undo.followers } : {}),
    },
    'from',
  ).unit;
}

function redoEdge(db: SqliteDatabase, undo: EdgeMove): { value: Unit; edit: SessionEdit } {
  const unit = readStoredUnit(db, undo.unitId);
  const current = undo.edge === 'start' ? unit?.startMs : unit?.endMs;
  if (!unit || current !== undo.from) throw new Error('edge redo is stale');
  const moved = moveUnitEdge(db, {
    unitId: undo.unitId,
    edge: undo.edge,
    time: undo.to,
    ...(undo.followers ? { followers: undo.followers } : {}),
  });
  if (!moved.move) throw new Error('edge redo is stale');
  return { value: moved.unit, edit: { kind: 'edge', undo: moved.move } };
}

function undoBoundary(db: SqliteDatabase, undo: SharedBoundaryMove): Unit[] {
  const left = readStoredUnit(db, undo.leftId);
  const right = readStoredUnit(db, undo.rightId);
  if (
    !left ||
    !right ||
    left.endMs !== undo.to ||
    right.startMs !== undo.to ||
    left.startMs !== undo.leftStart ||
    right.endMs !== undo.rightEnd
  ) {
    throw new Error('boundary undo is stale');
  }
  const moved = moveSharedBoundary(db, {
    leftId: undo.leftId,
    rightId: undo.rightId,
    time: undo.from,
  });
  return [moved.left, moved.right];
}

function redoBoundary(
  db: SqliteDatabase,
  undo: SharedBoundaryMove,
): { value: Unit[]; edit: SessionEdit } {
  const left = readStoredUnit(db, undo.leftId);
  const right = readStoredUnit(db, undo.rightId);
  if (!left || !right || left.endMs !== undo.from || right.startMs !== undo.from) {
    throw new Error('boundary redo is stale');
  }
  const moved = moveSharedBoundary(db, {
    leftId: undo.leftId,
    rightId: undo.rightId,
    time: undo.to,
  });
  if (!moved.move) throw new Error('boundary redo is stale');
  return { value: [moved.left, moved.right], edit: { kind: 'boundary', undo: moved.move } };
}

function undoSpan(db: SqliteDatabase, undo: UnitSpanMove): Unit {
  const unit = readStoredUnit(db, undo.unitId);
  if (!unit || unit.startMs !== undo.fromStart + undo.delta) throw new Error('edge undo is stale');
  return moveUnitSpan(db, { unitId: undo.unitId, delta: -undo.delta }).unit;
}

function redoSpan(db: SqliteDatabase, undo: UnitSpanMove): { value: Unit; edit: SessionEdit } {
  const unit = readStoredUnit(db, undo.unitId);
  if (!unit || unit.startMs !== undo.fromStart) throw new Error('edge redo is stale');
  const moved = moveUnitSpan(db, { unitId: undo.unitId, delta: undo.delta });
  if (!moved.move) throw new Error('edge redo is stale');
  return { value: moved.unit, edit: { kind: 'span', undo: moved.move } };
}

function adjustAcceptance(db: SqliteDatabase, runId: string, delta: number) {
  db.prepare(
    "UPDATE model_runs SET accepted_count=accepted_count+@delta,pending_count=pending_count-@delta WHERE id=@runId AND status='ok' AND accepted_count+@delta>=0 AND pending_count-@delta>=0",
  ).run({ runId, delta });
  if ((db.prepare('SELECT changes() AS n').get() as { n: number }).n !== 1)
    throw new Error('transcription acceptance is stale');
}
function undoCreate(db: SqliteDatabase, tree: RemovedUnit): Unit {
  if (
    !treeStillMatches(db, tree) ||
    (tree.textDrafts !== undefined &&
      JSON.stringify(readRemovedTextDrafts(db, tree.unit.id)) !== JSON.stringify(tree.textDrafts))
  ) {
    throw new Error('unit create undo is stale');
  }
  const unit = readStoredUnit(db, tree.unit.id);
  if (!unit) throw new Error('unit create undo is stale');
  deleteUnitTree(db, tree.unit.id);
  return unit;
}

function redoText(db: SqliteDatabase, undo: UnitTextUndo): { value: Unit; edit: SessionEdit } {
  let fresh: UnitTextUndo | null = null;
  const unit = updateUnitText(
    db,
    {
      unitId: undo.unitId,
      textLayerId: undo.textLayerId,
      text: undo.after.text,
      ...(undo.prior.resolvedDraft === undefined
        ? {}
        : {
            resolveDraft: {
              rawInput: undo.prior.resolvedDraft.rawInput,
              baseBody: undo.prior.resolvedDraft.baseBody,
              currentBody: undo.prior.text,
            },
          }),
      provenanceJson: undo.after.provenanceJson,
    },
    undefined,
    (next) => {
      fresh = next;
    },
  );
  if (fresh === null) throw new Error('text redo is stale');
  if (unit.textId !== null) {
    writeTextLanguageRanges(db, unit.textId, undo.textLayerId, undo.after.languageRanges ?? []);
    (fresh as UnitTextUndo).after.languageRanges = undo.after.languageRanges ?? [];
  }
  return { value: unit, edit: { kind: 'text', undo: fresh } };
}

function assertTransformRecords(db: SqliteDatabase, sources: RemovedUnit[]): void {
  const recordBasis = (source: RemovedUnit) =>
    splitRecordFields(source)
      .map((field) => JSON.stringify(field))
      .concat(
        [
          JSON.stringify([
            source.unit.parent_unit_id,
            source.unit.speaker_id,
            source.unit.audience,
            source.unit.recipientIds,
          ]),
        ],
        source.texts
          .filter((text) => text.form_ranges_json !== '[]')
          .map((text) => JSON.stringify([text.layer_id, text.form_ranges_json])),
        (source.textLanguages ?? [])
          .filter((text) => text.ranges.length > 0)
          .map((text) => JSON.stringify(text)),
      )
      .sort()
      .join('\n');
  if (
    sources.some(
      (source) => recordBasis(source) !== recordBasis(readRemovedUnit(db, source.unit.id)),
    )
  )
    throw new Error('segment records changed');
}

function redoSplit(db: SqliteDatabase, undo: UnitSplitUndo): { value: Unit; edit: SessionEdit } {
  try {
    assertTransformRecords(db, undo.removed);
    const split = splitUnit(db, {
      unitId: undo.rootId,
      ...(undo.clearedAlignment
        ? { clearAlignment: true, baseline: splitTextPreview(db, undo.rootId).baseline }
        : {}),
      ...(undo.childSplitIndex === undefined
        ? {}
        : {
            childSplitIndex: undo.childSplitIndex,
            baseline: splitTextPreview(db, undo.rootId).baseline,
          }),
      ...(undo.time === null ? {} : { time: undo.time }),
      operationId: undo.operationId,
      textLayerId: undo.textLayerId,
      cutIndex: undo.cutIndex,
      rawInput: undo.rawInput,
      presets: undo.presets,
      ...(undo.recipientSide === undefined
        ? {}
        : {
            recipientSide: undo.recipientSide,
            baseline: splitTextPreview(db, undo.rootId, undo.time ?? undefined).baseline,
          }),
      ...(undo.recordChoices === undefined
        ? {}
        : {
            recordChoices: undo.recordChoices,
            baseline: splitTextPreview(db, undo.rootId, undo.time ?? undefined).baseline,
          }),
      ...(undo.formalCuts === undefined
        ? {}
        : {
            formalCuts: undo.formalCuts,
            baseline: splitTextPreview(db, undo.rootId, undo.time ?? undefined).baseline,
          }),
    });
    return { value: split.left, edit: { kind: 'split', undo: split.undo } };
  } catch (error) {
    if (error instanceof Error && error.message.endsWith('redo is stale')) throw error;
    throw new Error('split redo is stale');
  }
}

function redoMerge(db: SqliteDatabase, undo: UnitMergeUndo): { value: Unit; edit: SessionEdit } {
  try {
    assertTransformRecords(db, undo.sources);
    const merged = mergeUnits(db, {
      unitIds: undo.sources.map((side) => side.unit.id),
      keepId: undo.earlier.unit.id,
      removeId: undo.later.unit.id,
      operationId: undo.operationId,
      separator: undo.separator,
      discardAudioIds: undo.discardAudioIds,
      newId: undo.newId,
      ...(undo.recipientSource === undefined ? {} : { recipientSource: undo.recipientSource }),
      ...(undo.textOverrides === undefined ? {} : { textOverrides: undo.textOverrides }),
      ...(undo.recordChoices === undefined ? {} : { recordChoices: undo.recordChoices }),
      ...(undo.textLayerId === undefined
        ? {}
        : {
            textLayerId: undo.textLayerId,
            keepText: undo.keepText ?? '',
            removeText: undo.removeText ?? '',
          }),
    });
    return { value: merged.unit, edit: { kind: 'merge', undo: merged.undo } };
  } catch (error) {
    if (error instanceof Error && error.message.endsWith('redo is stale')) throw error;
    throw new Error('merge redo is stale');
  }
}

function redoAssign(
  db: SqliteDatabase,
  undo: SpeakerAssignUndo,
): { value: Unit[]; edit: SessionEdit } {
  try {
    return { value: redoAssignSpeaker(db, undo), edit: { kind: 'assign', undo } };
  } catch (error) {
    if (error instanceof Error && error.message.endsWith('redo is stale')) throw error;
    throw new Error('assign redo is stale');
  }
}

function unitFromTree(tree: RemovedUnit): Unit {
  const text = tree.texts.find((row) => row.role === 'transcription')?.body ?? '';
  return {
    id: tree.unit.id,
    layerId: tree.unit.layer_id,
    textLayerId: tree.unit.layer_id,
    speakerId: tree.unit.speaker_id,
    audience: tree.unit.audience,
    recipientIds: tree.unit.recipientIds,
    interlocutorRevision: tree.unit.interlocutor_revision,
    parentUnitId: tree.unit.parent_unit_id,
    startMs: tree.unit.start_ms,
    endMs: tree.unit.end_ms,
    sortOrder: tree.unit.sort_order,
    text,
    textId: tree.texts.find((row) => row.role === 'transcription')?.id ?? null,
    draftText: null,
    createdAt: tree.unit.created_at,
    updatedAt: tree.unit.updated_at,
    confidence: tree.unit.confidence ?? null,
    skipProcessing: (tree.unit.skip_processing ?? 0) === 1,
  };
}
