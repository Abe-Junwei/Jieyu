import { observeOperation } from './operationTelemetry';
import { inspectImportTicket, prepareImportTicket, type OutcomeRequest } from './importOutcome';
import { readFieldworkBatch, editFieldworkBatch } from './fieldworkBatch';
import { materialOptions } from './materialOptions';
import { checkParticipantReceipt } from './desktopInputChecks';
import { participantDetail, participantDirectory } from './participantRead';
import { proofReplayFiles } from './participantProofFiles';
import { participantProofIds, saveParticipant } from './participantWrite';
import { beginSourceStep } from './manuscriptDirectTextHistory';
import { readLanguageRemoval } from './languageRemoval';
import { changeMediaLifecycle, changeManuscriptLifecycle } from './mediaLifecycleHistory';
import { registration } from './mediaRegistrationHistory';
import { editProjectRecord } from './projectRecordHistory';
import { editAnalysis } from './analysisHistory';
import { editLexicon } from './lexiconHistory';
import { editFieldDefinition } from './fieldDefinitionHistory';
import { editFieldValue } from './fieldValueHistory';
import { editCatalog, removeMaterialTerm } from './catalogHistory';
import { rememberAssetChange } from './projectAssetHistory';
import { recordingState } from './recordingHistory';
import { readTextLanguageState, editTextLanguage } from './textLanguageWrite';
import { prepareUnitTextEdit } from './unitTextIdentity';
import type { DesktopMediaProbe } from '../../desktop/mediaQualification';
import { manuscriptSource, resolveManuscriptSource } from './manuscriptSource';
import { captureLayerChange, layerManuscript } from './layerHistory';
import {
  previewLayerMetadata,
  readLayerLanguageMembers,
  readLayerMetadata,
  updateLayerMetadata,
} from './layerMetadata';
import { readUnitRecord, updateUnitRecord } from './unitRecords';
import { searchAssetTargets, readAssetUses } from './projectAssetAssociations';
import { purgeProjectAsset, previewAssetPurge } from './projectAssetPurge';
import {
  changeAssetLifecycle,
  showAssetReminder,
  listAssetReminders,
  previewAssetDeletion,
} from './projectAssetLifecycle';
import {
  withVerifiedAssetContents,
  inspectAssetContent,
  readAssetCatalog,
  readProjectAssetDetails,
  readManuscriptAttachments,
} from './projectAssetContent';
import { previewProjectAsset, releaseAssetPreview } from './projectAssetPreviews';
import { reconnectProjectAsset } from './projectAssetReconnect';
import { listNamingPresets } from './namingPresets';
import { editNamingPreset } from './namingPresetEdits';
import { previewPresetImport, previewFileImport } from './namingPresetImport';
import { importProjectAsset, requalifyUnavailableAssets } from './projectAssetImport';
import { describeAssetCandidate, cancelAssetCandidate } from './projectAssetCandidates';
import { getProjectAsset, listProjectAssets } from './projectAssets';
import {
  patchProjectAsset,
  linkProjectAsset,
  patchProjectAssetLink,
  unlinkProjectAsset,
} from './projectAssetOperations';
import { desktopExchangeHandlers } from './exchangeCommands';
import { prepareHistoryInterruption, type ClearMethod } from './historyInvalidation';
import { assertSourceAlignmentOperation } from './sourceAlignmentOperations';
import { searchCustomReferences } from './customFieldReferences';
import { captureManuscriptCreation } from './manuscriptCreationHistory';
import { rememberHistoryFrame, manuscriptScope, readHistory } from './sessionHistory';
import type { MetadataUpdate } from './projectMetadata';
import { metadataLanguageRemovalUses, publicMetadata, readMetadata } from './metadataSnapshot';
import { updateMetadata } from './projectMetadata';
import { readHistorySummary, historyPath } from './historyJump';
import {
  jumpHistory,
  dropHistory,
  staleHistoryStep,
  HistoryBlockedError,
  readSessionHistory,
  replaySessionHistory,
} from './historyCommands';
import {
  withHistoryTransaction,
  historyInTransaction,
  interruptHistory,
  historyHoldsIds,
} from './sessionHistory';
import { previewManuscriptName } from './manuscriptNaming';
import { createConfiguredManuscript } from './projectCreation';
import { createAutoSegments, type AutoSegmentUndo } from './unitAutoSegment';
import { saveAndCreateNext } from './unitNext';
import {
  previewAttachMedia,
  attachManuscriptMedia,
  withManuscriptAudioBounds,
} from './manuscriptMedia';
import { assetFileStamp, managedAssetPath } from './projectAssetFiles';
import { holdAssetFile } from './projectAssetReferences';
import { createUntimedUnits, untimedInsertPreview } from './unitUntimedCreate';
import { clearAlignmentPreview, clearAlignment } from './unitAlignment';
import { previewDetachMedia } from './manuscriptMedia';
import {
  beginSourceAlignment,
  cancelSourceAlignment,
  readSourceAlignment,
  saveSourceAlignmentOffset,
} from './manuscriptSourceAlignment';
import {
  completeSourceAlignment,
  previewSourceAlignmentCompletion,
} from './sourceAlignmentCompletion';
import { clearUnitSourceRangeReview } from './sourceAlignmentRangeReview';
import { assertUnitViewEdit, prepareUnitViewEdit, VIEW_EDIT_METHODS } from './unitViewScope';
import type { UnitViewGuard } from './operationContract';
import { editUnitNotes, editContentNote } from './unitNotes';
import { setUnitCertainty } from './unitCertainty';
import { setUnitsProcessing } from './unitProcessing';
import { splitTextPreview } from './unitSplitTextPlan';
import { textClearPreview, clearUnitTexts } from './unitTextClear';
import {
  finishAttachmentCleanup,
  listAttachmentLinks,
  publishAttachment,
  queueAttachmentSweep,
  readAttachmentLink,
  removeAttachmentLink,
  sweepUnheldAttachments,
} from './attachments';
import { applyAnalysis } from './analysis';
import { getProjectIdentity } from './projectIdentity';
import { readProjectOverview } from './projectOverview';
import { queryCorpus } from './corpusQuery';
import { importAnalysis } from './analysisImport';
import { listAnalysisCandidates } from './analysisCandidates';
import {
  acceptAnalysis,
  listUnitMorphemes,
  listUnitWords,
  mergeAnalysisNodes,
  readAnalysisState,
  restoreAnalysis,
  segmentUnitMorphemes,
  segmentUnitWords,
  splitAnalysisNode,
  submitAnalysis,
} from './analysisRestore';
import { assertProjectDirectoryLanguage } from './projectLanguages';
import {
  createBridge,
  createOrthography,
  ensureProjectLanguage,
  getBridge,
  getProjectLanguage,
  listBridges,
  listOrthographies,
  listProjectLanguages,
  updateBridge,
  updateOrthography,
  updateProjectLanguage,
} from './catalog';
import {
  addOption,
  createDefinition,
  importDefinition,
  listDefinitions,
  locateCustomFieldValues,
  missingFields,
  missingUnitFields,
  previewFieldValue,
  previewUnitValue,
  removeFieldValue,
  removeUnitValue,
  setFieldValue,
  setUnitValue,
  updateDefinition,
  updateOptionLabel,
} from './customFields';
import { migrateDefinition, previewMigration } from './customFieldMigration';
import { readLexemeLinks } from './referenceState';
import { patchBibliography, redeliverBibliography } from './bibliographyFields';
import { patchConversation, redeliverConversation } from './conversationFields';
import {
  assertSpeakerAssignment,
  assignSpeaker,
  clearSpeaker,
  assignmentResult,
  resolveAssignedSpeaker,
} from './speakerAssign';
import { clearLaneLocks, listManuscriptLaneLocks, replaceLaneLocks } from './layerLaneLocks';
import { createDirectorySpeaker, editDirectorySpeaker } from './speakerHistory';
import { redeliverSpeaker } from './speakerFields';
import { createSpeaker, listSpeakers } from './speakers';
import { createSource, patchSource, redeliverSource } from './sourceFields';
import { previewPurge, purgeDefinition } from './customFieldPurge';
import { clearLayerHosts, placeLayer, previewLayerHosts, setLayerHosts } from './layerHosts';
import { conversionOptions, previewConversion, generateConversion } from './conversion';
import { createLayer, listLayerLinks, listLayers } from './layers';
import {
  deleteLayer,
  purgeDeletedLayer,
  listDeletedLayers,
  moveLayer,
  renameLayer,
  restoreLayer,
  setLayerHeight,
  setLayerStyle,
} from './layerStructure';
import { linkSense, removeSense, saveLexemeEntry, getLexemeEntry } from './lexicon';
import {
  clearTokenLexemeLink,
  createLinkedLexeme,
  listLexemeLinkCandidates,
  listTokenLexemeLinks,
  matchLexemeLinkQuery,
  replaceTokenLexemeLink,
} from './lexemeLink';
import { createMedia, listActiveMedia, listDeletedMedia } from './media';
import {
  attachRecording,
  createRecordingPair,
  detachRecording,
  dropOralEngine,
  listRecordings,
  oralProvenanceJson,
  peekOralEngine,
  commitOralTranscript,
  oralTextBaseline,
  readRecording,
  recordingFileId,
} from './recordingClips';
import {
  assertTranscriptionWrite,
  listTranscriptionTargets,
  planTranscription,
  recordTranscriptionUnit,
} from './recordingTarget';
import { transcribeWavClip } from '../../desktop/projectTranscription';
import { finishMediaCleanup, type MediaTrash } from './mediaCleanup';
import { reregisterMedia, restoreRegisteredMedia } from './mediaReregister';
import {
  abandonPending,
  acceptTranscriptionCandidate,
  finishModelRun,
  getModelRun,
  interruptUnfinishedRuns,
  listAcceptableRuns,
  stopManuscriptTasks,
  stopRecordingTasks,
  previewModelRun,
  readTranscriptionAcceptance,
  startModelRun,
} from './modelRuns';
import {
  createContentNote,
  deleteContentNote,
  listContentNotes,
  listLexemeNotes,
  saveLexemeNote,
  updateContentNote,
} from './notes';
import {
  createPoint,
  deletePoint,
  getPoint,
  listPoints,
  movePoint,
  updatePointLabel,
} from './points';
import { createConversation, listConversations } from './conversations';
import {
  appendMessage,
  clearConversationMessages,
  listMessages,
  updateMessageBody,
} from './messages';
import {
  listDueDeletionReminders,
  purgeSessionManuscript,
  showDeletionReminder,
} from './manuscriptPurge';
import {
  getManuscript,
  createManuscript,
  deleteManuscript,
  deleteRecording,
  listDeletedManuscripts,
  listManuscripts,
  previewManuscriptDelete,
  previewRecordingDelete,
  detachManuscriptMedia,
  retimeManuscript,
  restoreManuscript,
} from './manuscripts';
import {
  desktopSessionEpoch,
  desktopSessionFolder,
  liveDesktopSession,
  reopenDesktopSession,
  requireDesktopSession,
} from './projectSession';
import {
  consumeRedoSweep,
  dropSessionEdit,
  dropSourceAlignmentFrames,
  rememberSessionEdit,
  redoSessionEdit,
  reviseSourceAlignmentFrame,
  retargetGeneration,
  sessionEditManuscript,
  StaleEditError,
  undoSessionEdit,
} from './sessionEdit';
import {
  clearsHistory,
  desktopOperations,
  isDesktopOperation,
  type DesktopOperations,
} from './operationContract';
import {
  assignUnitTime,
  createUnit,
  getUnit,
  listUnits,
  readStoredUnit,
  updateBoundary,
  updateUnitText,
  type Unit,
  type UnitTextUndo,
} from './units';
import {
  discardUnitTextDraft,
  inspectUnitTextSave,
  putUnitTextDraft,
  readUnitTextDraft,
  textSaveDigest,
} from './textSave';
import { resolveUnitTextContext } from './unitTextLayers';
import { mergePreview, mergeUnits } from './unitMerge';
import { readRemovedUnit } from './unitSpan';
import { splitUnit } from './unitSplit';
import {
  manuscriptIdOf,
  moveSharedBoundary,
  moveUnitEdge,
  previewUnitFrameEdges,
  moveUnitSpan,
  previewUnitDeletion,
  previewUnitsDeletion,
  timedDescendants,
  removeUnit,
  removeUnits,
} from './unitEdges';
import { inspectEditReceipt, withEditReceipt, type EditReceiptKind } from './editReceipts';
import { discardUnitTimeDraft, putUnitTimeDraft, readUnitTimeDrafts } from './unitTimeDrafts';

type ContractCtx = {
  db: ReturnType<typeof requireDesktopSession>['db'];
  folder: string;
  sessionId: string;
  trash?: MediaTrash;
  ownerWindowId: number;
  isCurrent: () => boolean;
};

function assetScope(ctx: ContractCtx) {
  return {
    sessionId: ctx.sessionId,
    epoch: desktopSessionEpoch(),
    folder: ctx.folder,
    ownerId: ctx.ownerWindowId,
  };
}

type ContractHandlers = {
  [K in keyof DesktopOperations]: DesktopOperations[K]['undo'] extends 'replace-on-success'
    ? {
        run: (
          ctx: ContractCtx,
          input: ReturnType<DesktopOperations[K]['check']>,
        ) => { value: DesktopOperations[K]['output']; undo: UnitTextUndo | null };
        remember: (sessionId: string, undo: UnitTextUndo) => void;
      }
    : {
        run: (
          ctx: ContractCtx,
          input: ReturnType<DesktopOperations[K]['check']>,
        ) => DesktopOperations[K]['output'] | Promise<DesktopOperations[K]['output']>;
      };
};

const EDIT_METHODS = {
  'assets.purge': 'assets.purge',
  'assets.delete': 'assets.delete',
  'assets.restore': 'assets.restore',
  'assets.reminder': 'assets.reminder',
  'assets.patch': 'assets.patch',
  'assets.link': 'assets.link',
  'assets.import': 'attachments.publish',
  'assets.unlink': 'attachments.removeLink',
  manuscriptRestore: 'manuscripts.restore',
  manuscriptDelete: 'manuscripts.delete',
  viewText: 'units.updateText',
  assign: 'speakers.assign',
  clearSpeaker: 'speakers.clear',
  skip: 'units.setSkipProcessing',
  skipMany: 'units.setManySkipProcessing',
  certainty: 'units.setCertainty',
  noteCreate: 'notes.create',
  notes: 'notes.editUnits',
  languageEnsure: 'catalog.ensureProjectDefinition',
  fieldworkBatch: 'fieldwork.batch',
  materialTermUpdate: 'materialTerms.remove',
  languageUpdate: 'catalog.updateLanguage',
  orthographyCreate: 'orthographies.create',
  orthographyUpdate: 'orthographies.update',
  bridgeCreate: 'bridges.create',
  bridgeUpdate: 'bridges.update',
  'customFields.setUnitValue': 'customFields.setUnitValue',
  'customFields.removeUnitValue': 'customFields.removeUnitValue',
  'customFields.setValue': 'customFields.setValue',
  'customFields.removeValue': 'customFields.removeValue',
  'customFields.createDefinition': 'customFields.createDefinition',
  'customFields.updateDefinition': 'customFields.updateDefinition',
  'customFields.addOption': 'customFields.addOption',
  'customFields.updateOptionLabel': 'customFields.updateOptionLabel',
  'customFields.importDefinition': 'customFields.importDefinition',
  'customFields.migrateDefinition': 'customFields.migrateDefinition',
  'lexicon.saveEntry': 'lexicon.saveEntry',
  'lexicon.removeSense': 'lexicon.removeSense',
  'lexicon.linkSense': 'lexicon.linkSense',
  'lexicon.replaceTokenLink': 'lexicon.replaceTokenLink',
  'lexicon.clearTokenLink': 'lexicon.clearTokenLink',
  'lexicon.createLinkedEntry': 'lexicon.createLinkedEntry',
  'notes.saveLexeme': 'notes.saveLexeme',
  noteUpdate: 'notes.update',
  noteDelete: 'notes.delete',
  'sources.create': 'sources.create',
  'conversations.create': 'conversations.create',
  'messages.append': 'messages.append',
  'messages.update': 'messages.update',
  'messages.clear': 'messages.clear',
  'analysis.apply': 'analysis.apply',
  'analysis.segmentWords': 'analysis.segmentWords',
  'analysis.segmentMorphemes': 'analysis.segmentMorphemes',
  'analysis.import': 'analysis.import',
  'analysis.accept': 'analysis.accept',
  'analysis.restore': 'analysis.restore',
  'analysis.split': 'analysis.split',
  'analysis.merge': 'analysis.merge',
  participantSave: 'participants.save',
  speakerCreate: 'speakers.create',
  createAndAssign: 'speakers.createAndAssign',
  create: 'units.create',
  autoSegment: 'units.autoSegment',
  moveEdge: 'units.moveEdge',
  moveSharedBoundary: 'units.moveSharedBoundary',
  moveUnit: 'units.moveUnit',
  delete: 'units.delete',
  deleteMany: 'units.deleteMany',
  'naming.edit': 'naming.edit',
  projectMetadata: 'project.metadata.update',
  manuscriptMetadata: 'manuscripts.metadata.update',
  layerConversion: 'layers.convert',
  layerCreate: 'layers.create',
  layerMetadata: 'layers.metadata.update',
  'layers.setHosts': 'layers.setHosts',
  'layers.clearHosts': 'layers.clearHosts',
  'layers.place': 'layers.place',
  'layers.rename': 'layers.rename',
  'layers.setHeight': 'layers.setHeight',
  'layers.setStyle': 'layers.setStyle',
  'layers.move': 'layers.move',
  'layers.replaceLaneLocks': 'layers.replaceLaneLocks',
  'layers.clearLaneLocks': 'layers.clearLaneLocks',
  'layers.delete': 'layers.delete',
  'layers.restore': 'layers.restore',
  'recordings.transcribe': 'recordings.transcribe',
  'recordings.attach': 'recordings.attach',
  'recordings.detach': 'recordings.detach',
  'media.create': 'media.create',
  'media.restoreRegistered': 'media.restoreRegistered',
  'media.delete': 'media.delete',
  'media.reregister': 'media.reregister',
  'recordings.createPair': 'recordings.createPair',
  unitRecord: 'units.record.update',
  textLanguage: 'units.language.mark',
  annotationImport: 'exchange.importFile',
  historyJump: 'history.jump',
  historyUndo: 'history.undo',
  historyRedo: 'history.redo',
  undo: 'units.undo',
  redo: 'units.redo',
  split: 'units.split',
  merge: 'units.merge',
  pointCreate: 'points.create',
  pointLabel: 'points.updateLabel',
  pointMove: 'points.move',
  pointDelete: 'points.delete',
  assignTime: 'units.assignTime',
  clearAlignment: 'units.clearAlignment',
  createUntimed: 'units.createUntimed',
  saveAndNext: 'units.saveAndNext',
  createManuscript: 'manuscripts.create',
  createText: 'manuscripts.createText',
  createConfigured: 'manuscripts.createConfigured',
  reorder: 'units.reorder',
  retime: 'manuscripts.retime',
  detachMedia: 'manuscripts.detachMedia',
  attachMedia: 'manuscripts.attachMedia',
  sourceAlignmentBegin: 'manuscripts.beginSourceAlignment',
  sourceAlignmentSave: 'manuscripts.saveSourceAlignment',
  sourceAlignmentCancel: 'manuscripts.cancelSourceAlignment',
  sourceAlignmentComplete: 'manuscripts.completeSourceAlignment',
  sourceRangeReviewClear: 'units.clearSourceRangeReview',
} as const satisfies Record<EditReceiptKind, keyof DesktopOperations>;

function recordLayerChange<T>(
  ctx: ContractCtx,
  manuscriptId: string,
  operation: () => T,
  migration?: string[],
): T {
  const done = captureLayerChange(ctx.db, manuscriptId, operation, migration);
  if (done.undo.changes.length > 0)
    rememberSessionEdit(ctx.sessionId, { kind: 'layer', undo: done.undo });
  return done.value;
}

function layerEditReceipt<T>(
  ctx: ContractCtx,
  kind: EditReceiptKind,
  input: { operationId?: string },
  layerId: string,
  operation: () => T,
  migration?: string[],
): T {
  const manuscriptId = layerManuscript(ctx.db, layerId);
  return withEditReceipt(
    ctx.db,
    {
      operationId: input.operationId,
      kind,
      payload: { ...input },
      manuscriptId: () => manuscriptId,
    },
    () => recordLayerChange(ctx, manuscriptId, operation, migration),
  );
}

function registerWithHistory<
  T extends
    | import('./media').Media
    | { status: 'created'; id: string }
    | { status: 'choose'; ids: string[] },
>(
  ctx: ContractCtx,
  kind: 'media.create' | 'media.reregister',
  input: { operationId?: string },
  write: () => T,
) {
  const { db, sessionId } = ctx;
  return withEditReceipt(
    db,
    { operationId: input.operationId, kind, payload: { ...input }, manuscriptId: () => null },
    () => {
      const result = write();
      if ('id' in result) {
        const asset = db
          .prepare('SELECT id FROM project_assets WHERE media_id=? AND deleted_at IS NULL')
          .get(result.id) as { id: string };
        rememberAssetChange(db, sessionId, null, asset.id, registration(db, result.id));
      }
      return result;
    },
  );
}
function rememberCreatedManuscript<T extends { id: string }>(
  ctx: ContractCtx,
  manuscript: T,
  guardName = false,
): T {
  rememberHistoryFrame(
    ctx.sessionId,
    {
      kind: 'manuscriptCreate',
      undo: {
        ...captureManuscriptCreation(ctx.db, manuscript.id),
        ...(guardName ? { guardName } : {}),
      },
    },
    [manuscriptScope(manuscript.id)],
  );
  return manuscript;
}
function editRecording<T>(
  ctx: ContractCtx,
  kind: 'recordings.attach' | 'recordings.detach',
  input: { unitId: string; layerId: string; operationId?: string },
  write: () => T,
) {
  const { unitId, layerId, operationId } = input;
  const manuscriptId = layerManuscript(ctx.db, layerId);
  return withHistoryTransaction(
    ctx.db,
    () =>
      withEditReceipt(
        ctx.db,
        {
          kind,
          operationId,
          payload: { ...input },
          manuscriptId: () => manuscriptId,
        },
        () => {
          const before = recordingState(ctx.db, input);
          const value = write();
          const after = recordingState(ctx.db, input);
          if (!after) throw new Error('missing recording carrier');
          if (JSON.stringify(before) !== JSON.stringify(after))
            rememberSessionEdit(ctx.sessionId, {
              kind: 'recording',
              undo: { manuscriptId, unitId, layerId, before, after },
            });
          return value;
        },
      ),
    operationId !== undefined ? { operationId } : {},
  );
}

const operationHandlers = {
  'assets.previewPurge': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.previewPurge']['check']>) =>
      previewAssetPurge(ctx.db, ctx.sessionId, input.assetId),
  },
  'assets.purge': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.purge']['check']>) =>
      purgeProjectAsset(ctx.db, ctx.folder, ctx.sessionId, input, ctx.trash, ctx.isCurrent),
  },
  'assets.previewDelete': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['assets.previewDelete']['check']>,
    ) => previewAssetDeletion(ctx.db, input.assetId),
  },
  'assets.delete': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.delete']['check']>) =>
      changeAssetLifecycle(ctx.db, ctx.sessionId, input, 'delete'),
  },
  'assets.restore': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.restore']['check']>) =>
      changeAssetLifecycle(ctx.db, ctx.sessionId, input, 'restore'),
  },
  'assets.reminder': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.reminder']['check']>) =>
      showAssetReminder(ctx.db, input),
  },
  'assets.reminders': { run: (ctx: ContractCtx) => listAssetReminders(ctx.db) },
  'assets.inspect': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.inspect']['check']>) =>
      inspectAssetContent(ctx.db, ctx.folder, input.assetId, ctx.isCurrent),
  },
  'assets.preview': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.preview']['check']>) =>
      previewProjectAsset(ctx.db, assetScope(ctx), input.assetId, ctx.isCurrent),
  },
  'assets.releasePreview': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['assets.releasePreview']['check']>,
    ) => releaseAssetPreview(assetScope(ctx), input.previewId),
  },
  'assets.reconnect': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.reconnect']['check']>) =>
      reconnectProjectAsset(ctx.db, assetScope(ctx), input),
  },
  'naming.list': { run: (ctx: ContractCtx) => listNamingPresets(ctx.db) },
  'naming.previewManuscript': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['naming.previewManuscript']['check']>,
    ) => previewManuscriptName(ctx.db, input),
  },
  'naming.previewFile': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['naming.previewFile']['check']>) =>
      previewFileImport(ctx.db, assetScope(ctx), input),
  },
  'naming.preview': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['naming.preview']['check']>) =>
      previewPresetImport(ctx.db, assetScope(ctx), input),
  },
  'naming.edit': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['naming.edit']['check']>) =>
      editNamingPreset(ctx.db, ctx.sessionId, input),
  },
  'assets.import': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.import']['check']>) =>
      importProjectAsset(ctx.db, assetScope(ctx), input),
  },
  'assets.candidate': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.candidate']['check']>) =>
      describeAssetCandidate(ctx.db, assetScope(ctx), input.candidateId),
  },
  'assets.cancelImport': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.cancelImport']['check']>) =>
      cancelAssetCandidate(assetScope(ctx), input.candidateId),
  },
  'assets.get': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.get']['check']>) =>
      readProjectAssetDetails(ctx.db, input.assetId),
  },
  'assets.targets': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.targets']['check']>) =>
      searchAssetTargets(ctx.db, input),
  },
  'assets.uses': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.uses']['check']>) =>
      readAssetUses(ctx.db, input.assetId),
  },
  'assets.manuscriptAttachments': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['assets.manuscriptAttachments']['check']>,
    ) => readManuscriptAttachments(ctx.db, ctx.folder, input.manuscriptId),
  },
  'assets.catalog': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.catalog']['check']>) =>
      readAssetCatalog(ctx.db, ctx.folder, input),
  },
  'assets.list': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.list']['check']>) =>
      listProjectAssets(ctx.db, input),
  },
  'assets.patch': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.patch']['check']>) =>
      patchProjectAsset(ctx.db, ctx.sessionId, ctx.folder, input),
  },
  'assets.link': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.link']['check']>) =>
      linkProjectAsset(ctx.db, ctx.sessionId, ctx.folder, input),
  },
  'assets.linkPatch': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.linkPatch']['check']>) =>
      patchProjectAssetLink(ctx.db, ctx.sessionId, input),
  },
  'assets.unlink': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['assets.unlink']['check']>) =>
      unlinkProjectAsset(ctx.db, ctx.sessionId, input),
  },

  'metadata.languageUses': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['metadata.languageUses']['check']>,
    ) => metadataLanguageRemovalUses(ctx.db, readMetadata(ctx.db, input.kind, input.id), input),
  },
  'metadata.languageRemoval': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['metadata.languageRemoval']['check']>,
    ) => {
      const retiring = new Set(input.ids);
      return input.ids.map((id) => readLanguageRemoval(ctx.db, id, retiring));
    },
  },
  'project.metadata.get': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['project.metadata.get']['check']>,
    ) => readMetadata(ctx.db, 'project', input.id),
  },
  'project.metadata.update': {
    run: (ctx: ContractCtx, input: MetadataUpdate) =>
      updateMetadata(ctx.db, ctx.sessionId, 'project', input),
  },
  'manuscripts.metadata.get': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.metadata.get']['check']>,
    ) => publicMetadata(readMetadata(ctx.db, 'manuscript', input.id)),
  },
  'manuscripts.metadata.update': {
    run: (ctx: ContractCtx, input: MetadataUpdate) =>
      updateMetadata(ctx.db, ctx.sessionId, 'manuscript', input),
  },

  'history.state': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['history.state']['check']>) =>
      readSessionHistory(ctx.db, ctx.sessionId, input.scopeId),
  },
  'history.readSummary': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['history.readSummary']['check']>) =>
      readHistorySummary(ctx.db, ctx.sessionId, desktopSessionEpoch(), input.scopeId),
  },
  'history.jump': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['history.jump']['check']>) =>
      jumpHistory(ctx.db, ctx.sessionId, desktopSessionEpoch(), input),
  },
  'history.drop': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['history.drop']['check']>) =>
      dropHistory(ctx.sessionId, desktopSessionEpoch(), input),
  },
  'history.undo': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['history.undo']['check']>) =>
      replaySessionHistory(ctx.db, ctx.sessionId, input, 'undo'),
  },
  'history.redo': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['history.redo']['check']>) =>
      replaySessionHistory(ctx.db, ctx.sessionId, input, 'redo'),
  },

  'project.overview': {
    run: (ctx: ContractCtx) => readProjectOverview(ctx.db, ctx.folder),
  },
  'project.get': {
    run: (ctx: ContractCtx) => getProjectIdentity(ctx.db),
  },
  'project.location': {
    run: (ctx: ContractCtx) => ctx.folder,
  },
  'layers.listLanguageMembers': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['layers.listLanguageMembers']['check']>,
    ) => readLayerLanguageMembers(ctx.db, input.id),
  },
  'layers.metadata.get': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['layers.metadata.get']['check']>) =>
      readLayerMetadata(ctx.db, input.id),
  },
  'layers.metadata.preview': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['layers.metadata.preview']['check']>,
    ) => previewLayerMetadata(ctx.db, input.id, input.patch),
  },
  'layers.metadata.update': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['layers.metadata.update']['check']>,
    ) => {
      const manuscriptId = layerManuscript(ctx.db, input.id);
      return withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'layerMetadata',
          payload: { ...input },
          manuscriptId: () => manuscriptId,
        },
        () => recordLayerChange(ctx, manuscriptId, () => updateLayerMetadata(ctx.db, input)),
      );
    },
  },
  'layers.conversionOptions': {
    run: (ctx: ContractCtx, input: { inputLayerId: string }) =>
      conversionOptions(ctx.db, input.inputLayerId),
  },
  'layers.previewConversion': {
    run: (
      ctx: ContractCtx,
      {
        page,
        locateBlocked,
        ...input
      }: ReturnType<DesktopOperations['layers.previewConversion']['check']>,
    ) => previewConversion(ctx.db, input, page, locateBlocked),
  },
  'layers.convert': {
    run: (
      ctx: ContractCtx,
      { operationId, ...input }: ReturnType<DesktopOperations['layers.convert']['check']>,
    ) => {
      let undo: import('./layerHistory').LayerHistoryChange | undefined;
      const saved = withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'layerConversion',
          payload: input,
          manuscriptId: () => input.manuscriptId,
        },
        () => {
          const generated: string[] = [];
          const done = captureLayerChange(
            ctx.db,
            input.manuscriptId,
            () => {
              const layerId = generateConversion(ctx.db, input);
              generated.push(layerId);
              return { layerId };
            },
            generated,
          );
          undo = done.undo;
          return done.value;
        },
      );
      if (undo) rememberSessionEdit(ctx.sessionId, { kind: 'layer', undo });
      return { ...saved, undone: false };
    },
  },
  'layers.create': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['layers.create']['check']>) =>
      withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'layerCreate',
          payload: { ...input },
          manuscriptId: () => input.manuscriptId,
        },
        () => recordLayerChange(ctx, input.manuscriptId, () => createLayer(ctx.db, input)),
      ),
  },
  'layers.list': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['layers.list']['check']>) =>
      listLayers(ctx.db, input.manuscriptId),
  },
  'layers.listLinks': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['layers.listLinks']['check']>) =>
      listLayerLinks(ctx.db, input.manuscriptId),
  },
  'layers.previewHosts': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['layers.previewHosts']['check']>) =>
      previewLayerHosts(ctx.db, input),
  },
  'layers.setHosts': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['layers.setHosts']['check']>) =>
      layerEditReceipt(ctx, 'layers.setHosts', input, input.layerId, () =>
        setLayerHosts(ctx.db, input),
      ),
  },
  'layers.clearHosts': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['layers.clearHosts']['check']>) => {
      return layerEditReceipt(ctx, 'layers.clearHosts', input, input.layerId, () => {
        clearLayerHosts(ctx.db, input);
        return { layerId: input.layerId };
      });
    },
  },
  'layers.place': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['layers.place']['check']>) => {
      return layerEditReceipt(ctx, 'layers.place', input, input.layerId, () => {
        placeLayer(ctx.db, input);
        return { layerId: input.layerId };
      });
    },
  },
  'layers.rename': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['layers.rename']['check']>) =>
      layerEditReceipt(ctx, 'layers.rename', input, input.id, () => renameLayer(ctx.db, input)),
  },
  'layers.setHeight': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['layers.setHeight']['check']>) =>
      layerEditReceipt(ctx, 'layers.setHeight', input, input.id, () =>
        setLayerHeight(ctx.db, input),
      ),
  },
  'layers.setStyle': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['layers.setStyle']['check']>) =>
      layerEditReceipt(ctx, 'layers.setStyle', input, input.id, () => setLayerStyle(ctx.db, input)),
  },
  'layers.move': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['layers.move']['check']>) =>
      layerEditReceipt(ctx, 'layers.move', input, input.id, () => moveLayer(ctx.db, input)),
  },
  'layers.delete': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['layers.delete']['check']>) =>
      input.mode === 'purge'
        ? withEditReceipt(
            ctx.db,
            {
              operationId: input.operationId,
              kind: 'layers.delete',
              payload: { ...input },
              manuscriptId: () => null,
            },
            () =>
              purgeDeletedLayer(ctx.db, input.id, (id, held) =>
                historyHoldsIds(ctx.sessionId, manuscriptScope(id), held),
              ),
          )
        : layerEditReceipt(
            ctx,
            'layers.delete',
            input,
            input.id,
            () => deleteLayer(ctx.db, input),
            input.mode === 'migrate' && input.targetLayerId !== undefined
              ? [input.id, input.targetLayerId]
              : undefined,
          ),
  },
  'layers.listDeleted': {
    run: (ctx: ContractCtx) => listDeletedLayers(ctx.db),
  },
  'layers.restore': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['layers.restore']['check']>) =>
      layerEditReceipt(ctx, 'layers.restore', input, input.id, () =>
        restoreLayer(ctx.db, input.id, input.defaultConflict),
      ),
  },
  'catalog.ensureProjectDefinition': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['catalog.ensureProjectDefinition']['check']>,
    ) =>
      editCatalog(ctx.db, ctx.sessionId, 'languageEnsure', 'language', input, (created) =>
        ensureProjectLanguage(ctx.db, input, created),
      ),
  },
  'catalog.getLanguage': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['catalog.getLanguage']['check']>) =>
      getProjectLanguage(ctx.db, input.id),
  },
  'catalog.listLanguages': {
    run: (ctx: ContractCtx) => listProjectLanguages(ctx.db),
  },
  'catalog.updateLanguage': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['catalog.updateLanguage']['check']>,
    ) =>
      editCatalog(ctx.db, ctx.sessionId, 'languageUpdate', 'language', input, () =>
        updateProjectLanguage(ctx.db, input),
      ),
  },
  'orthographies.create': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['orthographies.create']['check']>,
    ) =>
      editCatalog(ctx.db, ctx.sessionId, 'orthographyCreate', 'orthography', input, () => {
        assertProjectDirectoryLanguage(ctx.db, input.languageId);
        return createOrthography(ctx.db, input);
      }),
  },
  'orthographies.list': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['orthographies.list']['check']>) =>
      listOrthographies(ctx.db, input.languageId),
  },
  'orthographies.update': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['orthographies.update']['check']>,
    ) =>
      editCatalog(ctx.db, ctx.sessionId, 'orthographyUpdate', 'orthography', input, () =>
        updateOrthography(ctx.db, input),
      ),
  },
  'bridges.create': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['bridges.create']['check']>) =>
      editCatalog(ctx.db, ctx.sessionId, 'bridgeCreate', 'orthography-bridge', input, () =>
        createBridge(ctx.db, input),
      ),
  },
  'bridges.get': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['bridges.get']['check']>) =>
      getBridge(ctx.db, input.id),
  },
  'bridges.list': {
    run: (ctx: ContractCtx) => listBridges(ctx.db),
  },
  'bridges.update': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['bridges.update']['check']>) =>
      editCatalog(ctx.db, ctx.sessionId, 'bridgeUpdate', 'orthography-bridge', input, () =>
        updateBridge(ctx.db, input),
      ),
  },
  'lexicon.saveEntry': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['lexicon.saveEntry']['check']>) =>
      editLexicon(ctx.db, ctx.sessionId, 'lexicon.saveEntry', { ...input }, () =>
        saveLexemeEntry(ctx.db, input),
      ),
  },
  'lexicon.getEntry': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['lexicon.getEntry']['check']>) =>
      getLexemeEntry(ctx.db, input.id),
  },
  'lexicon.linkSense': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['lexicon.linkSense']['check']>) =>
      editLexicon(ctx.db, ctx.sessionId, 'lexicon.linkSense', { ...input }, () =>
        linkSense(ctx.db, input),
      ),
  },
  'lexicon.removeSense': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['lexicon.removeSense']['check']>) =>
      editLexicon(ctx.db, ctx.sessionId, 'lexicon.removeSense', { ...input }, () =>
        removeSense(ctx.db, input),
      ),
  },
  'lexicon.listLinkCandidates': {
    run: (ctx: ContractCtx) => listLexemeLinkCandidates(ctx.db),
  },
  'lexicon.matchLink': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['lexicon.matchLink']['check']>) =>
      matchLexemeLinkQuery(ctx.db, input.query),
  },
  'lexicon.listTokenLinks': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['lexicon.listTokenLinks']['check']>,
    ) => listTokenLexemeLinks(ctx.db, input.unitId),
  },
  'lexicon.replaceTokenLink': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['lexicon.replaceTokenLink']['check']>,
    ) =>
      editLexicon(ctx.db, ctx.sessionId, 'lexicon.replaceTokenLink', { ...input }, () =>
        replaceTokenLexemeLink(ctx.db, input),
      ),
  },
  'lexicon.clearTokenLink': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['lexicon.clearTokenLink']['check']>,
    ) =>
      editLexicon(ctx.db, ctx.sessionId, 'lexicon.clearTokenLink', { ...input }, () =>
        clearTokenLexemeLink(ctx.db, input.tokenId),
      ),
  },
  'lexicon.createLinkedEntry': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['lexicon.createLinkedEntry']['check']>,
    ) =>
      editLexicon(ctx.db, ctx.sessionId, 'lexicon.createLinkedEntry', { ...input }, () =>
        createLinkedLexeme(ctx.db, input),
      ),
  },
  'notes.editUnits': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['notes.editUnits']['check']>) =>
      withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'notes',
          payload: { ...input },
          manuscriptId: () => manuscriptIdOf(ctx.db, input.unitIds[0]!),
        },
        () => {
          const result = editUnitNotes(ctx.db, input);
          rememberSessionEdit(ctx.sessionId, { kind: 'notes', undo: result.undo });
          return result.notes;
        },
      ),
  },
  'notes.create': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['notes.create']['check']>) =>
      editContentNote(ctx.db, ctx.sessionId, 'noteCreate', input, () =>
        createContentNote(ctx.db, input),
      ),
  },
  'notes.update': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['notes.update']['check']>) =>
      editContentNote(ctx.db, ctx.sessionId, 'noteUpdate', input, () =>
        updateContentNote(ctx.db, input),
      ),
  },
  'notes.delete': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['notes.delete']['check']>) =>
      editContentNote(ctx.db, ctx.sessionId, 'noteDelete', input, () =>
        deleteContentNote(ctx.db, input.id),
      ),
  },
  'notes.list': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['notes.list']['check']>) =>
      listContentNotes(ctx.db, input),
  },
  'notes.saveLexeme': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['notes.saveLexeme']['check']>) =>
      editLexicon(ctx.db, ctx.sessionId, 'notes.saveLexeme', { ...input }, () =>
        saveLexemeNote(ctx.db, input),
      ),
  },
  'notes.listLexeme': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['notes.listLexeme']['check']>) =>
      listLexemeNotes(ctx.db, input.lexemeId),
  },
  'points.create': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['points.create']['check']>) => {
      const { operationId, ...create } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'pointCreate',
          payload: create,
          manuscriptId: (point) => point.manuscriptId,
        },
        () => {
          const point = createPoint(ctx.db, create);
          rememberSessionEdit(ctx.sessionId, {
            kind: 'pointCreate',
            undo: { manuscriptId: point.manuscriptId, point },
          });
          return point;
        },
      );
    },
  },
  'points.updateLabel': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['points.updateLabel']['check']>,
    ) => {
      const { operationId, ...update } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'pointLabel',
          payload: update,
          manuscriptId: (point) => point.manuscriptId,
        },
        () => {
          const before = getPoint(ctx.db, update.id);
          if (!before) throw new Error('point is missing');
          const after = updatePointLabel(ctx.db, update);
          if (before.label !== after.label) {
            rememberSessionEdit(ctx.sessionId, {
              kind: 'pointLabel',
              undo: { manuscriptId: after.manuscriptId, before, after },
            });
          }
          return after;
        },
      );
    },
  },
  'points.move': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['points.move']['check']>) => {
      const { operationId, ...move } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'pointMove',
          payload: move,
          manuscriptId: (point) => point.manuscriptId,
        },
        () => {
          const before = getPoint(ctx.db, move.id);
          if (!before) throw new Error('point is missing');
          const after = movePoint(ctx.db, move);
          if (before.timeMs !== after.timeMs) {
            rememberSessionEdit(ctx.sessionId, {
              kind: 'pointMove',
              undo: { manuscriptId: after.manuscriptId, before, after },
            });
          }
          return after;
        },
      );
    },
  },
  'points.delete': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['points.delete']['check']>) => {
      const { operationId, id } = input;
      let manuscriptId = '';
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'pointDelete',
          payload: { id },
          manuscriptId: () => manuscriptId,
        },
        () => {
          const before = getPoint(ctx.db, id);
          if (!before) throw new Error('point is missing');
          manuscriptId = before.manuscriptId;
          deletePoint(ctx.db, id);
          rememberSessionEdit(ctx.sessionId, {
            kind: 'pointDelete',
            undo: { manuscriptId: before.manuscriptId, point: before },
          });
          return { id };
        },
      );
    },
  },
  'points.get': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['points.get']['check']>) =>
      getPoint(ctx.db, input.id),
  },
  'points.list': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['points.list']['check']>) =>
      listPoints(ctx.db, input),
  },
  'modelRuns.listAcceptable': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['modelRuns.listAcceptable']['check']>,
    ) => listAcceptableRuns(ctx.db, input.manuscriptId),
  },
  'modelRuns.start': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['modelRuns.start']['check']>) =>
      startModelRun(ctx.db, input),
  },
  'modelRuns.finish': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['modelRuns.finish']['check']>) =>
      finishModelRun(ctx.db, input),
  },
  'modelRuns.preview': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['modelRuns.preview']['check']>) =>
      previewModelRun(ctx.db, input),
  },
  'modelRuns.accept': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['modelRuns.accept']['check']>) =>
      acceptTranscriptionCandidate(ctx.db, input, (unitId) =>
        rememberSessionEdit(ctx.sessionId, {
          kind: 'create',
          undo: {
            manuscriptId: manuscriptIdOf(ctx.db, unitId),
            tree: readRemovedUnit(ctx.db, unitId),
            acceptedRun: input.runId,
          },
        }),
      ),
  },
  'modelRuns.abandon': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['modelRuns.abandon']['check']>) =>
      abandonPending(ctx.db, input.runId),
  },
  'modelRuns.interrupt': {
    run: (ctx: ContractCtx) => interruptUnfinishedRuns(ctx.db),
  },
  'modelRuns.stopManuscript': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['modelRuns.stopManuscript']['check']>,
    ) => stopManuscriptTasks(ctx.db, input.id),
  },
  'modelRuns.stopRecording': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['modelRuns.stopRecording']['check']>,
    ) => stopRecordingTasks(ctx.db, input.id),
  },
  'modelRuns.get': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['modelRuns.get']['check']>) =>
      getModelRun(ctx.db, input.runId),
  },
  'modelRuns.readAcceptance': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['modelRuns.readAcceptance']['check']>,
    ) => readTranscriptionAcceptance(ctx.db, input.operationId),
  },
  'corpus.query': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['corpus.query']['check']>) =>
      queryCorpus(ctx.db, input),
  },
  'units.create': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.create']['check']>) => {
      const { operationId, ...create } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'create',
          payload: create,
          manuscriptId: (unit) => manuscriptIdOf(ctx.db, unit.id),
        },
        () => {
          const unit = createUnit(ctx.db, create);
          rememberSessionEdit(ctx.sessionId, {
            kind: 'create',
            undo: {
              manuscriptId: manuscriptIdOf(ctx.db, unit.id),
              tree: readRemovedUnit(ctx.db, unit.id),
            },
          });
          return unit;
        },
      );
    },
  },
  'units.autoSegment': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.autoSegment']['check']>) => {
      const { operationId, ...payload } = input;
      if (operationId === undefined) throw new Error('auto segment operationId is required');
      let undo: AutoSegmentUndo | undefined;
      const units = withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'autoSegment',
          payload,
          manuscriptId: () => payload.manuscriptId,
        },
        () => {
          const result = createAutoSegments(ctx.db, payload);
          if (result.units.length > 0) undo = result.undo;
          return result.units;
        },
      );
      if (undo) rememberSessionEdit(ctx.sessionId, { kind: 'autoSegment', undo });
      return units;
    },
  },
  'units.get': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.get']['check']>) =>
      getUnit(ctx.db, input.id),
  },
  'units.list': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.list']['check']>) =>
      listUnits(ctx.db, input.layerId),
  },
  'units.undoText': {
    run: (ctx: ContractCtx) => undoSessionEdit(ctx.sessionId, ctx.db, 'text') as Unit | Unit[],
  },
  'units.undo': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.undo']['check']>) => {
      const stackManuscript = sessionEditManuscript(ctx.sessionId, input.manuscriptId) ?? '-';
      return withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'undo',
          payload: input,
          manuscriptId: () => stackManuscript,
        },
        () => undoSessionEdit(ctx.sessionId, ctx.db, undefined, input.manuscriptId),
      );
    },
  },
  'units.redo': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.redo']['check']>) => {
      const stackManuscript = sessionEditManuscript(ctx.sessionId, input.manuscriptId) ?? '-';
      return withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'redo',
          payload: input,
          manuscriptId: () => stackManuscript,
        },
        () => redoSessionEdit(ctx.sessionId, ctx.db, input.manuscriptId),
      );
    },
  },
  'units.dropUndo': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.dropUndo']['check']>) => ({
      dropped: dropSessionEdit(ctx.sessionId, 'undo', input.manuscriptId),
    }),
  },
  'units.dropRedo': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.dropRedo']['check']>) => ({
      dropped: dropSessionEdit(ctx.sessionId, 'redo', input.manuscriptId),
    }),
  },
  'imports.reconcile': {
    run: (ctx: ContractCtx, input: OutcomeRequest) =>
      input.action === 'inspect'
        ? inspectImportTicket(ctx.db, input.ticket)
        : prepareImportTicket(ctx.db, assetScope(ctx), input.method, {
            ...desktopOperations[input.method].check(input.args),
          }),
  },
  'units.inspectEdit': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.inspectEdit']['check']>) => {
      const method =
        input.kind === 'assets.import' && 'candidateId' in input.payload
          ? 'choice' in input.payload
            ? 'assets.import'
            : 'assets.reconnect'
          : input.kind === 'assets.link' && 'linkId' in input.payload
            ? 'assets.linkPatch'
            : input.kind === 'assets.unlink' && 'assetId' in input.payload
              ? 'assets.unlink'
              : EDIT_METHODS[input.kind];
      const check =
        method === 'participants.save'
          ? checkParticipantReceipt
          : (desktopOperations[method].check as (raw: Record<string, unknown>) => object);
      const { operationId: _ignored, ...payload } = check({
        ...input.payload,
        operationId: input.operationId,
      }) as Record<string, unknown>;
      return inspectEditReceipt(ctx.db, {
        ...input,
        payload:
          method === 'assets.import' || method === 'assets.reconnect'
            ? { ...payload, ownerWindowId: ctx.ownerWindowId }
            : payload,
      });
    },
  },
  'units.previewViewEdit': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.previewViewEdit']['check']>,
    ) => {
      if (!isDesktopOperation(input.method) || !VIEW_EDIT_METHODS.has(input.method))
        throw new Error('operation has no unit view preview');
      const checked = desktopOperations[input.method].check(input.input);
      return ctx.db.transaction(() =>
        prepareUnitViewEdit(ctx.db, input.method, { ...checked }, input.scope),
      )();
    },
  },
  'units.splitPreview': {
    run: (ctx: ContractCtx, input: { unitId: string; time?: number }) =>
      splitTextPreview(ctx.db, input.unitId, input.time),
  },
  'units.split': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.split']['check']>) => {
      const { operationId, ...splitInput } = input;
      let manuscriptId: string | undefined;
      try {
        manuscriptId = manuscriptIdOf(ctx.db, splitInput.unitId);
      } catch (error) {
        if (!(error instanceof Error) || error.message !== 'unit is missing') throw error;
      }
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'split',
          payload: splitInput,
          manuscriptId: () => {
            if (manuscriptId === undefined) throw new Error('unit is missing');
            return manuscriptId;
          },
        },
        () => {
          const split = splitUnit(ctx.db, input);
          rememberSessionEdit(ctx.sessionId, { kind: 'split', undo: split.undo });
          return {
            left: split.left,
            right: split.right,
            recordingCount: split.undo.removed.reduce((count, row) => count + row.audios.length, 0),
          };
        },
      );
    },
  },
  'units.mergePreview': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.mergePreview']['check']>) =>
      mergePreview(ctx.db, input),
  },
  'units.merge': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.merge']['check']>) => {
      const { operationId, ...mergeInput } = input;
      let manuscriptId: string | undefined;
      try {
        manuscriptId = manuscriptIdOf(ctx.db, input.keepId);
      } catch (error) {
        if (!(error instanceof Error) || error.message !== 'unit is missing') throw error;
      }
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'merge',
          payload: mergeInput,
          manuscriptId: () => {
            if (manuscriptId === undefined) throw new Error('unit is missing');
            return manuscriptId;
          },
        },
        () => {
          const merged = mergeUnits(ctx.db, input);
          rememberSessionEdit(ctx.sessionId, { kind: 'merge', undo: merged.undo });
          return merged.unit;
        },
      );
    },
  },
  'units.updateBoundary': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.updateBoundary']['check']>,
    ) => {
      const before = readStoredUnit(ctx.db, input.leftId);
      const right = readStoredUnit(ctx.db, input.rightId);
      const moved = updateBoundary(ctx.db, input);
      if (
        before?.startMs != null &&
        before.endMs != null &&
        right?.endMs != null &&
        before.endMs !== moved.left.endMs
      ) {
        rememberSessionEdit(ctx.sessionId, {
          kind: 'boundary',
          undo: {
            leftId: input.leftId,
            rightId: input.rightId,
            from: before.endMs,
            to: input.time,
            leftStart: before.startMs,
            rightEnd: right.endMs,
            manuscriptId: manuscriptIdOf(ctx.db, input.leftId),
          },
        });
      }
      return moved;
    },
  },
  'units.saveAndNext': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.saveAndNext']['check']>) => {
      const { operationId, ...payload } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'saveAndNext',
          payload,
          manuscriptId: () => manuscriptIdOf(ctx.db, input.unitId),
        },
        () => {
          const result = saveAndCreateNext(ctx.db, payload);
          if (result.undo)
            rememberSessionEdit(ctx.sessionId, { kind: 'saveAndNext', undo: result.undo });
          return result.units;
        },
      );
    },
  },
  'units.untimedInsertPreview': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.untimedInsertPreview']['check']>,
    ) => untimedInsertPreview(ctx.db, input),
  },
  'units.createUntimed': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.createUntimed']['check']>,
    ) => {
      const { operationId, ...payload } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'createUntimed',
          payload,
          manuscriptId: () =>
            (
              ctx.db
                .prepare('SELECT manuscript_id AS id FROM layers WHERE id = ?')
                .get(payload.layerId) as { id: string }
            ).id,
        },
        () => {
          const result = createUntimedUnits(ctx.db, payload);
          rememberSessionEdit(ctx.sessionId, { kind: 'createUntimed', undo: result.undo });
          return result.units;
        },
      );
    },
  },
  'units.reorder': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.reorder']['check']>) => {
      const { operationId, ...payload } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'reorder',
          payload,
          manuscriptId: () => manuscriptIdOf(ctx.db, payload.unitIds[0]!),
        },
        () => {
          // Old operation IDs can still return their persisted receipt above.
          throw new Error('paragraph reordering has been removed');
        },
      );
    },
  },
  'units.clearAlignmentPreview': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.clearAlignmentPreview']['check']>,
    ) => clearAlignmentPreview(ctx.db, input.unitId),
  },
  'units.clearAlignment': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.clearAlignment']['check']>,
    ) => {
      const { operationId, ...payload } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'clearAlignment',
          payload,
          manuscriptId: () => manuscriptIdOf(ctx.db, payload.unitId),
        },
        () => {
          const result = clearAlignment(ctx.db, payload.unitId, payload.baseline);
          if (result.undo)
            rememberSessionEdit(ctx.sessionId, { kind: 'clearAlignment', undo: result.undo });
          return result.units;
        },
      );
    },
  },
  'units.assignTime': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.assignTime']['check']>) => {
      const { operationId, ...payload } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'assignTime',
          payload,
          manuscriptId: () => manuscriptIdOf(ctx.db, payload.unitId),
        },
        () => {
          const assigned = assignUnitTime(ctx.db, payload);
          rememberSessionEdit(ctx.sessionId, { kind: 'assignTime', undo: assigned.undo });
          return assigned.unit;
        },
      );
    },
  },
  'units.previewFrameEdges': {
    run: (ctx: ContractCtx, input: { unitId: string; time: number }) =>
      previewUnitFrameEdges(ctx.db, input.unitId, input.time),
  },
  'units.moveEdge': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.moveEdge']['check']>) => {
      const { operationId, ...move } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'moveEdge',
          payload: move,
          manuscriptId: () => manuscriptIdOf(ctx.db, move.unitId),
        },
        () => {
          const moved = moveUnitEdge(ctx.db, move);
          if (moved.move) {
            rememberSessionEdit(ctx.sessionId, { kind: 'edge', undo: moved.move });
            discardUnitTimeDraft(ctx.db, move.unitId, move.edge);
            for (const follower of moved.move.followers ?? []) {
              discardUnitTimeDraft(ctx.db, follower.unitId);
            }
          }
          return moved.unit;
        },
      );
    },
  },
  'units.moveSharedBoundary': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.moveSharedBoundary']['check']>,
    ) => {
      const { operationId, ...move } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'moveSharedBoundary',
          payload: move,
          manuscriptId: () => manuscriptIdOf(ctx.db, move.leftId),
        },
        () => {
          const moved = moveSharedBoundary(ctx.db, move);
          if (moved.move) {
            rememberSessionEdit(ctx.sessionId, { kind: 'boundary', undo: moved.move });
            discardUnitTimeDraft(ctx.db, move.leftId, 'end');
            discardUnitTimeDraft(ctx.db, move.rightId, 'start');
          }
          return { left: moved.left, right: moved.right };
        },
      );
    },
  },
  'units.moveUnit': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.moveUnit']['check']>) => {
      const { operationId, ...move } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'moveUnit',
          payload: move,
          manuscriptId: () => manuscriptIdOf(ctx.db, move.unitId),
        },
        () => {
          const moved = moveUnitSpan(ctx.db, move);
          if (moved.move) {
            rememberSessionEdit(ctx.sessionId, { kind: 'span', undo: moved.move });
            discardUnitTimeDraft(ctx.db, move.unitId);
            for (const child of timedDescendants(ctx.db, move.unitId)) {
              discardUnitTimeDraft(ctx.db, child.id);
            }
          }
          return moved.unit;
        },
      );
    },
  },
  'units.deletePreview': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.deletePreview']['check']>,
    ) =>
      input.textLayerId === undefined
        ? previewUnitDeletion(ctx.db, input.unitId)
        : textClearPreview(ctx.db, [input.unitId], input.textLayerId),
  },
  'units.deleteManyPreview': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.deleteManyPreview']['check']>,
    ) =>
      input.textLayerId === undefined
        ? previewUnitsDeletion(ctx.db, input.unitIds)
        : textClearPreview(ctx.db, input.unitIds, input.textLayerId),
  },
  'units.delete': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.delete']['check']>) => {
      const { operationId, unitId } = input;
      let manuscriptId = '';
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'delete',
          payload: {
            unitId,
            ...(input.textLayerId === undefined
              ? {}
              : { textLayerId: input.textLayerId, fingerprint: input.fingerprint }),
          },
          manuscriptId: () => manuscriptId,
        },
        () => {
          manuscriptId = manuscriptIdOf(ctx.db, unitId);
          if (input.textLayerId !== undefined) {
            const undo = clearUnitTexts(ctx.db, [unitId], input.textLayerId, input.fingerprint!);
            rememberSessionEdit(ctx.sessionId, { kind: 'clearText', undo });
            return { id: unitId };
          }
          const tree = removeUnit(ctx.db, unitId);
          rememberSessionEdit(ctx.sessionId, { kind: 'delete', undo: { manuscriptId, tree } });
          return { id: unitId };
        },
      );
    },
  },
  'units.deleteMany': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.deleteMany']['check']>) => {
      const { operationId, unitIds } = input;
      const firstId = unitIds[0];
      if (firstId === undefined) throw new Error('multiple units are required');
      let manuscriptId = '';
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'deleteMany',
          payload: {
            unitIds,
            ...(input.textLayerId === undefined
              ? {}
              : { textLayerId: input.textLayerId, fingerprint: input.fingerprint }),
          },
          manuscriptId: () => manuscriptId,
        },
        () => {
          manuscriptId = manuscriptIdOf(ctx.db, firstId);
          if (input.textLayerId !== undefined) {
            const undo = clearUnitTexts(ctx.db, unitIds, input.textLayerId, input.fingerprint!);
            rememberSessionEdit(ctx.sessionId, { kind: 'clearText', undo });
            return { ids: [...unitIds] };
          }
          const trees = removeUnits(ctx.db, unitIds);
          rememberSessionEdit(ctx.sessionId, { kind: 'deleteMany', undo: { manuscriptId, trees } });
          return { ids: [...unitIds] };
        },
      );
    },
  },
  'units.readTimeDraft': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.readTimeDraft']['check']>) =>
      readUnitTimeDrafts(ctx.db, input.unitId),
  },
  'units.putTimeDraft': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.putTimeDraft']['check']>) =>
      putUnitTimeDraft(ctx.db, input),
  },
  'units.discardTimeDraft': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.discardTimeDraft']['check']>,
    ) => {
      discardUnitTimeDraft(ctx.db, input.unitId, input.edge);
      return null;
    },
  },
  'deletion.listDue': {
    run: (ctx: ContractCtx) => listDueDeletionReminders(ctx.db),
  },
  'attachments.publish': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['attachments.publish']['check']>) =>
      publishAttachment(ctx.db, ctx.folder, input, ctx.sessionId),
  },
  'attachments.removeLink': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['attachments.removeLink']['check']>,
    ) => removeAttachmentLink(ctx.db, input, ctx.sessionId),
  },
  'attachments.list': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['attachments.list']['check']>) =>
      listAttachmentLinks(ctx.db, input.lexemeId),
  },
  'attachments.read': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['attachments.read']['check']>) =>
      readAttachmentLink(ctx.db, ctx.folder, input.linkId),
  },
  'attachments.finishCleanup': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['attachments.finishCleanup']['check']>,
    ) => {
      if (ctx.trash === undefined) throw new Error('attachment trash is missing');
      return finishAttachmentCleanup(ctx.db, ctx.folder, input.fileId, ctx.trash);
    },
  },
  'customFields.createDefinition': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.createDefinition']['check']>,
    ) =>
      editFieldDefinition(
        ctx.db,
        ctx.sessionId,
        'customFields.createDefinition',
        input,
        createDefinition,
      ),
  },
  'customFields.updateDefinition': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.updateDefinition']['check']>,
    ) =>
      editFieldDefinition(
        ctx.db,
        ctx.sessionId,
        'customFields.updateDefinition',
        input,
        updateDefinition,
      ),
  },
  'customFields.addOption': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.addOption']['check']>,
    ) => editFieldDefinition(ctx.db, ctx.sessionId, 'customFields.addOption', input, addOption),
  },
  'customFields.updateOptionLabel': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.updateOptionLabel']['check']>,
    ) =>
      editFieldDefinition(
        ctx.db,
        ctx.sessionId,
        'customFields.updateOptionLabel',
        input,
        updateOptionLabel,
      ),
  },
  'customFields.importDefinition': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.importDefinition']['check']>,
    ) =>
      editFieldDefinition(
        ctx.db,
        ctx.sessionId,
        'customFields.importDefinition',
        input,
        importDefinition,
      ),
  },
  'customFields.previewUnitValue': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.previewUnitValue']['check']>,
    ) => previewUnitValue(ctx.db, input),
  },
  'customFields.setUnitValue': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.setUnitValue']['check']>,
    ) => editFieldValue(ctx.db, ctx.sessionId, 'customFields.setUnitValue', input, setUnitValue),
  },
  'customFields.removeUnitValue': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.removeUnitValue']['check']>,
    ) =>
      editFieldValue(ctx.db, ctx.sessionId, 'customFields.removeUnitValue', input, removeUnitValue),
  },
  'customFields.missingUnitFields': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.missingUnitFields']['check']>,
    ) => missingUnitFields(ctx.db, input.unitId),
  },
  'customFields.previewValue': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.previewValue']['check']>,
    ) => previewFieldValue(ctx.db, input),
  },
  'customFields.setValue': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.setValue']['check']>,
    ) => editFieldValue(ctx.db, ctx.sessionId, 'customFields.setValue', input, setFieldValue),
  },
  'customFields.removeValue': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.removeValue']['check']>,
    ) => editFieldValue(ctx.db, ctx.sessionId, 'customFields.removeValue', input, removeFieldValue),
  },
  'customFields.missingFields': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.missingFields']['check']>,
    ) => missingFields(ctx.db, input.targetType, input.targetId, input.lexemeId),
  },
  'customFields.searchReferences': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.searchReferences']['check']>,
    ) => searchCustomReferences(ctx.db, input),
  },
  'customFields.listDefinitions': {
    run: (ctx: ContractCtx) => listDefinitions(ctx.db),
  },
  'customFields.locateValues': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.locateValues']['check']>,
    ) => locateCustomFieldValues(ctx.db, input.definitionId),
  },
  'customFields.previewMigration': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.previewMigration']['check']>,
    ) => previewMigration(ctx.db, input.definitionId),
  },
  'customFields.migrateDefinition': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.migrateDefinition']['check']>,
    ) =>
      editFieldDefinition(
        ctx.db,
        ctx.sessionId,
        'customFields.migrateDefinition',
        input,
        migrateDefinition,
      ),
  },
  'customFields.previewPurge': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.previewPurge']['check']>,
    ) => previewPurge(ctx.db, input.definitionId, ctx.sessionId),
  },
  'customFields.purgeDefinition': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['customFields.purgeDefinition']['check']>,
    ) => purgeDefinition(ctx.db, input, undefined, ctx.sessionId),
  },
  'sources.create': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['sources.create']['check']>) =>
      editProjectRecord(ctx.db, ctx.sessionId, 'sources.create', 'source', input, () =>
        createSource(ctx.db, input),
      ),
  },
  'sources.patch': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['sources.patch']['check']>) =>
      editProjectRecord(ctx.db, ctx.sessionId, 'sources.patch', 'source', input, () =>
        patchSource(ctx.db, input),
      ),
  },
  'sources.redeliver': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['sources.redeliver']['check']>) =>
      redeliverSource(ctx.db, input.operationId),
  },
  'fieldwork.read': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['fieldwork.read']['check']>) =>
      readFieldworkBatch(ctx.db, input),
  },
  'fieldwork.batch': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['fieldwork.batch']['check']>) =>
      editFieldworkBatch(ctx.db, ctx.sessionId, input),
  },
  'materialTerms.remove': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['materialTerms.remove']['check']>,
    ) => removeMaterialTerm(ctx.db, ctx.sessionId, input),
  },
  'material.options': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['material.options']['check']>) =>
      materialOptions(ctx.db, input),
  },
  'participants.directory': { run: (ctx: ContractCtx) => participantDirectory(ctx.db) },
  'participants.detail': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['participants.detail']['check']>) =>
      participantDetail(ctx.db, ctx.sessionId, input.id),
  },
  'participants.save': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['participants.save']['check']>) =>
      withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'participantSave',
          manuscriptId: () => null,
          payload: { ...input },
        },
        () => saveParticipant(ctx.db, ctx.sessionId, input, assetScope(ctx)),
      ),
  },
  'speakers.patch': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['speakers.patch']['check']>) =>
      editDirectorySpeaker(ctx.db, ctx.sessionId, input),
  },
  'speakers.redeliver': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['speakers.redeliver']['check']>) =>
      redeliverSpeaker(ctx.db, input.operationId),
  },
  'speakers.create': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['speakers.create']['check']>) =>
      createDirectorySpeaker(ctx.db, ctx.sessionId, input),
  },
  'speakers.createAndAssign': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['speakers.createAndAssign']['check']>,
    ) =>
      resolveAssignedSpeaker(
        ctx.db,
        withEditReceipt(
          ctx.db,
          {
            operationId: input.operationId,
            kind: 'createAndAssign',
            payload: input,
            manuscriptId: () => manuscriptIdOf(ctx.db, input.unitIds[0]!),
          },
          () => {
            assertSpeakerAssignment(ctx.db, input);
            if (input.name === '') throw new Error('speaker name is empty');
            const speaker = createSpeaker(ctx.db, { name: input.name });
            const assigned = assignSpeaker(ctx.db, {
              speakerId: speaker.id,
              unitIds: input.unitIds,
            });
            if (assigned.undo)
              rememberSessionEdit(ctx.sessionId, { kind: 'assign', undo: assigned.undo });
            return { speakerId: speaker.id, units: assignmentResult(assigned.units) };
          },
        ),
      ),
  },
  'speakers.list': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['speakers.list']['check']>) =>
      listSpeakers(ctx.db, input.manuscriptId),
  },
  'speakers.assign': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['speakers.assign']['check']>) =>
      withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'assign',
          payload: input,
          manuscriptId: () => manuscriptIdOf(ctx.db, input.unitIds[0]!),
        },
        () => {
          assertSpeakerAssignment(ctx.db, input);
          const changed = assignSpeaker(ctx.db, input);
          if (changed.undo)
            rememberSessionEdit(ctx.sessionId, { kind: 'assign', undo: changed.undo });
          return assignmentResult(changed.units);
        },
      ),
  },
  'speakers.clear': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['speakers.clear']['check']>) =>
      withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'clearSpeaker',
          payload: input,
          manuscriptId: () => manuscriptIdOf(ctx.db, input.unitIds[0]!),
        },
        () => {
          assertSpeakerAssignment(ctx.db, input);
          const changed = clearSpeaker(ctx.db, input);
          if (changed.undo)
            rememberSessionEdit(ctx.sessionId, { kind: 'assign', undo: changed.undo });
          return assignmentResult(changed.units);
        },
      ),
  },
  'layers.listLaneLocks': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['layers.listLaneLocks']['check']>,
    ) => listManuscriptLaneLocks(ctx.db, input.manuscriptId),
  },
  'layers.replaceLaneLocks': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['layers.replaceLaneLocks']['check']>,
    ) =>
      layerEditReceipt(ctx, 'layers.replaceLaneLocks', input, input.layerId, () =>
        replaceLaneLocks(ctx.db, input),
      ),
  },
  'layers.clearLaneLocks': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['layers.clearLaneLocks']['check']>,
    ) =>
      layerEditReceipt(ctx, 'layers.clearLaneLocks', input, input.layerId, () =>
        clearLaneLocks(ctx.db, input),
      ),
  },
  'conversations.create': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['conversations.create']['check']>,
    ) =>
      editProjectRecord(ctx.db, ctx.sessionId, 'conversations.create', 'conversation', input, () =>
        createConversation(ctx.db, input),
      ),
  },
  'conversations.list': {
    run: (ctx: ContractCtx) => listConversations(ctx.db),
  },
  'conversations.patch': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['conversations.patch']['check']>) =>
      editProjectRecord(ctx.db, ctx.sessionId, 'conversations.patch', 'conversation', input, () =>
        patchConversation(ctx.db, input),
      ),
  },
  'conversations.redeliver': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['conversations.redeliver']['check']>,
    ) => redeliverConversation(ctx.db, input.operationId),
  },
  'messages.append': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['messages.append']['check']>) =>
      editProjectRecord(ctx.db, ctx.sessionId, 'messages.append', 'message', input, () =>
        appendMessage(ctx.db, input),
      ),
  },
  'messages.update': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['messages.update']['check']>) =>
      editProjectRecord(ctx.db, ctx.sessionId, 'messages.update', 'message', input, () =>
        updateMessageBody(ctx.db, input),
      ),
  },
  'messages.clear': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['messages.clear']['check']>) =>
      editProjectRecord(ctx.db, ctx.sessionId, 'messages.clear', 'message', input, () =>
        clearConversationMessages(ctx.db, input.conversationId),
      ),
  },
  'messages.list': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['messages.list']['check']>) =>
      listMessages(ctx.db, input.conversationId),
  },
  'bibliography.patch': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['bibliography.patch']['check']>) =>
      editProjectRecord(ctx.db, ctx.sessionId, 'bibliography.patch', 'bibliography', input, () =>
        patchBibliography(ctx.db, input),
      ),
  },
  'bibliography.redeliver': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['bibliography.redeliver']['check']>,
    ) => redeliverBibliography(ctx.db, input.operationId),
  },
  'references.listLinks': {
    run: (ctx: ContractCtx) => readLexemeLinks(ctx.db),
  },
  'analysis.apply': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['analysis.apply']['check']>) =>
      editAnalysis(ctx.db, ctx.sessionId, 'analysis.apply', input, () =>
        applyAnalysis(ctx.db, input),
      ),
  },
  'analysis.readState': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['analysis.readState']['check']>) =>
      readAnalysisState(ctx.db, input.unitId),
  },
  'analysis.listCandidates': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['analysis.listCandidates']['check']>,
    ) => listAnalysisCandidates(ctx.db, input.unitId),
  },
  'analysis.listWords': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['analysis.listWords']['check']>) =>
      listUnitWords(ctx.db, input.unitId),
  },
  'analysis.segmentWords': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['analysis.segmentWords']['check']>,
    ) =>
      editAnalysis(ctx.db, ctx.sessionId, 'analysis.segmentWords', input, () =>
        segmentUnitWords(ctx.db, input.unitId),
      ),
  },
  'analysis.listMorphemes': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['analysis.listMorphemes']['check']>,
    ) => listUnitMorphemes(ctx.db, input.unitId),
  },
  'analysis.segmentMorphemes': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['analysis.segmentMorphemes']['check']>,
    ) =>
      editAnalysis(ctx.db, ctx.sessionId, 'analysis.segmentMorphemes', input, () =>
        segmentUnitMorphemes(ctx.db, input.unitId),
      ),
  },
  'analysis.import': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['analysis.import']['check']>) =>
      editAnalysis(ctx.db, ctx.sessionId, 'analysis.import', input, () =>
        importAnalysis(ctx.db, input),
      ),
  },
  'analysis.submit': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['analysis.submit']['check']>) =>
      submitAnalysis(ctx.db, input),
  },
  'analysis.accept': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['analysis.accept']['check']>) =>
      editAnalysis(ctx.db, ctx.sessionId, 'analysis.accept', input, () =>
        acceptAnalysis(ctx.db, input),
      ),
  },
  'analysis.restore': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['analysis.restore']['check']>) =>
      editAnalysis(ctx.db, ctx.sessionId, 'analysis.restore', input, () =>
        restoreAnalysis(ctx.db, input),
      ),
  },
  'analysis.split': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['analysis.split']['check']>) =>
      editAnalysis(ctx.db, ctx.sessionId, 'analysis.split', input, () =>
        splitAnalysisNode(ctx.db, input),
      ),
  },
  'analysis.merge': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['analysis.merge']['check']>) =>
      editAnalysis(ctx.db, ctx.sessionId, 'analysis.merge', input, () =>
        mergeAnalysisNodes(ctx.db, input),
      ),
  },
  ...desktopExchangeHandlers,
  'units.record.get': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.record.get']['check']>) =>
      readUnitRecord(ctx.db, input),
  },
  'units.record.update': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.record.update']['check']>) =>
      withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'unitRecord',
          payload: { ...input },
          manuscriptId: () => manuscriptIdOf(ctx.db, input.unitId),
        },
        () => {
          const updated = updateUnitRecord(ctx.db, input);
          if (updated.undo !== null)
            rememberSessionEdit(ctx.sessionId, { kind: 'unitRecord', undo: updated.undo });
          return updated.value;
        },
      ),
  },
  'units.setSkipProcessing': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.setSkipProcessing']['check']>,
    ) =>
      withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'skip',
          payload: input,
          manuscriptId: () => manuscriptIdOf(ctx.db, input.unitId),
        },
        () => {
          const changed = setUnitsProcessing(ctx.db, { unitIds: [input.unitId], skip: input.skip });
          if (changed.undo)
            rememberSessionEdit(ctx.sessionId, { kind: 'skip', undo: changed.undo });
          return changed.units[0]!;
        },
      ),
  },
  'units.setCertainty': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.setCertainty']['check']>) =>
      withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'certainty',
          payload: input,
          manuscriptId: () => manuscriptIdOf(ctx.db, input.unitIds[0]!),
        },
        () => {
          const result = setUnitCertainty(ctx.db, input);
          if (result.undo)
            rememberSessionEdit(ctx.sessionId, { kind: 'certainty', undo: result.undo });
          return result.units;
        },
      ),
  },
  'units.setManySkipProcessing': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.setManySkipProcessing']['check']>,
    ) =>
      withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'skipMany',
          payload: input,
          manuscriptId: () => manuscriptIdOf(ctx.db, input.unitIds[0]!),
        },
        () => {
          const changed = setUnitsProcessing(ctx.db, input);
          if (changed.undo)
            rememberSessionEdit(ctx.sessionId, { kind: 'skip', undo: changed.undo });
          return changed.units;
        },
      ),
  },
  'units.updateText': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.updateText']['check']>) => {
      const draft =
        input.textLayerId === undefined
          ? null
          : readUnitTextDraft(ctx.db, input.unitId, input.textLayerId);
      const matching = draft !== null && draft.rawInput === input.text;
      const engine =
        !matching && input.textLayerId !== undefined
          ? peekOralEngine(input.unitId, input.textLayerId)
          : undefined;
      const provenanceJson = matching
        ? draft.provenanceJson
        : engine === undefined || engine.text !== input.text
          ? undefined
          : oralProvenanceJson(engine);
      const box: { undo: UnitTextUndo | null } = { undo: null };
      const unit = updateUnitText(
        ctx.db,
        provenanceJson === undefined ? input : { ...input, provenanceJson },
        undefined,
        (undo) => {
          box.undo = undo;
        },
      );
      if (input.textLayerId !== undefined) dropOralEngine(input.unitId, input.textLayerId);
      return { value: unit, undo: box.undo };
    },
    remember: (sessionId, undo) => {
      rememberSessionEdit(sessionId, { kind: 'text', undo });
    },
  },
  'units.inspectTextSave': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.inspectTextSave']['check']>,
    ) => {
      const context = resolveUnitTextContext(ctx.db, input.unitId, input.textLayerId);
      return inspectUnitTextSave(
        ctx.db,
        input.operationId,
        textSaveDigest(
          input.unitId,
          context.textLayerId,
          input.text,
          input.draftBasis,
          input.replacement,
        ),
      );
    },
  },
  'units.language.get': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.language.get']['check']>) =>
      readTextLanguageState(ctx.db, input.unitId, input.textLayerId),
  },
  'units.language.mark': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.language.mark']['check']>) =>
      withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'textLanguage',
          payload: { ...input },
          manuscriptId: () => manuscriptIdOf(ctx.db, input.unitId),
        },
        () => {
          const done = editTextLanguage(ctx.db, input);
          if (done.undo) rememberSessionEdit(ctx.sessionId, { kind: 'language', undo: done.undo });
          return done.state;
        },
      ),
  },
  'units.prepareTextEdit': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.prepareTextEdit']['check']>,
    ) => prepareUnitTextEdit(ctx.db, input.unitId, input.textLayerId),
  },
  'units.readTextDraft': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.readTextDraft']['check']>) =>
      readUnitTextDraft(ctx.db, input.unitId, input.textLayerId),
  },
  'units.putTextDraft': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['units.putTextDraft']['check']>) =>
      putUnitTextDraft(ctx.db, input),
  },
  'units.discardTextDraft': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.discardTextDraft']['check']>,
    ) => {
      discardUnitTextDraft(ctx.db, input.unitId, input.textLayerId);
      if (input.textLayerId !== undefined) dropOralEngine(input.unitId, input.textLayerId);
      return null;
    },
  },
  'media.finishCleanup': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['media.finishCleanup']['check']>,
    ) => {
      if (ctx.trash === undefined) throw new Error('media trash is missing');
      return finishMediaCleanup(ctx.db, ctx.folder, input.id, input.operationId, ctx.trash);
    },
  },
  'media.create': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['media.create']['check']>) =>
      registerWithHistory(ctx, 'media.create', input, () => createMedia(ctx.db, ctx.folder, input)),
  },

  'recordings.createPair': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['recordings.createPair']['check']>,
    ) =>
      layerEditReceipt(ctx, 'recordings.createPair', input, input.hostLayerId, () =>
        createRecordingPair(ctx.db, input),
      ),
  },
  'recordings.attach': {
    run: async (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['recordings.attach']['check']>,
    ) => {
      return editRecording(ctx, 'recordings.attach', input, () =>
        attachRecording(ctx.db, ctx.folder, input),
      );
    },
  },
  'recordings.detach': {
    run: async (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['recordings.detach']['check']>,
    ) => {
      const removed = editRecording(ctx, 'recordings.detach', input, () =>
        detachRecording(ctx.db, input),
      );
      if (ctx.trash !== undefined) {
        await finishAttachmentCleanup(ctx.db, ctx.folder, removed.fileId, ctx.trash);
      }
      return removed;
    },
  },
  'recordings.read': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['recordings.read']['check']>) =>
      readRecording(ctx.db, ctx.folder, input),
  },
  'recordings.list': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['recordings.list']['check']>) =>
      listRecordings(ctx.db, input.layerId),
  },
  'recordings.listTargets': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['recordings.listTargets']['check']>,
    ) => listTranscriptionTargets(ctx.db, input.layerId),
  },
  'recordings.planTranscription': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['recordings.planTranscription']['check']>,
    ) =>
      planTranscription(ctx.db, {
        unitId: input.unitId,
        audioLayerId: input.layerId,
        targetLayerId: input.targetLayerId,
      }),
  },
  'recordings.transcribe': {
    run: async (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['recordings.transcribe']['check']>,
    ) => {
      const fileId = recordingFileId(ctx.db, input.unitId, input.layerId, input.audioId);
      if (fileId === null) throw new Error('recording is missing');
      const choice = {
        ...(input.targetUnitId === undefined ? {} : { targetUnitId: input.targetUnitId }),
        ...(input.createUnit === true ? { createUnit: true as const } : {}),
        ...(input.confirmHost === true ? { confirmHost: true as const } : {}),
        ...(input.confirmLonger === true ? { confirmLonger: true as const } : {}),
      };
      const plan = assertTranscriptionWrite(ctx.db, {
        unitId: input.unitId,
        audioLayerId: input.layerId,
        targetLayerId: input.targetLayerId,
        ...choice,
      });
      const clip = readRecording(ctx.db, ctx.folder, {
        unitId: input.unitId,
        layerId: input.layerId,
        ...(input.audioId === undefined ? {} : { audioId: input.audioId }),
      });
      const baseline =
        plan.kind === 'write'
          ? oralTextBaseline(ctx.db, { unitId: plan.unitId, textLayerId: plan.textLayerId })
          : JSON.stringify([plan.textLayerId, null]);
      const audioId =
        input.audioId ??
        listRecordings(ctx.db, input.layerId).find(
          (row) => row.unitId === input.unitId && row.fileId === fileId,
        )?.id;
      const heard = await transcribeWavClip(ctx.sessionId, clip.bytes);
      return withHistoryTransaction(
        ctx.db,
        () => {
          requireDesktopSession(ctx.sessionId);
          return withEditReceipt(
            ctx.db,
            {
              operationId: input.operationId,
              kind: 'recordings.transcribe',
              payload: { ...input },
              manuscriptId: () => layerManuscript(ctx.db, input.targetLayerId),
            },
            () => {
              assertSourceAlignmentOperation(ctx.db, 'recordings.transcribe', input);

              const again = assertTranscriptionWrite(ctx.db, {
                unitId: input.unitId,
                audioLayerId: input.layerId,
                targetLayerId: input.targetLayerId,
                ...choice,
              });
              if (again.kind !== plan.kind || again.textLayerId !== plan.textLayerId) {
                throw new Error('oral text changed');
              }
              const commit = (destUnitId: string) =>
                commitOralTranscript(ctx.db, {
                  unitId: input.unitId,
                  destUnitId,
                  audioLayerId: input.layerId,
                  textLayerId: again.textLayerId,
                  fileId,
                  ...(audioId === undefined ? {} : { audioId }),
                  baseline,
                  text: heard.text,
                  model: heard.model,
                  modelVersion: heard.modelVersion,
                });
              if (again.kind === 'create') {
                recordTranscriptionUnit(
                  ctx.db,
                  ctx.sessionId,
                  {
                    layerId: again.textLayerId,
                    startMs: again.startMs,
                    endMs: again.endMs,
                    speakerId: again.speakerId,
                  },
                  commit,
                );
                return { textLayerId: again.textLayerId };
              }
              if (plan.kind === 'write' && again.unitId !== plan.unitId)
                throw new Error('oral text changed');
              return commit(again.unitId);
            },
          );
        },
        { ...(input.operationId === undefined ? {} : { operationId: input.operationId }) },
      );
    },
  },
  'media.delete': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['media.delete']['check']>) =>
      changeMediaLifecycle(ctx, 'media.delete', input, () => deleteRecording(ctx.db, input.id)),
  },
  'media.previewDelete': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['media.previewDelete']['check']>) =>
      previewRecordingDelete(ctx.db, input.id),
  },
  'media.showReminder': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['media.showReminder']['check']>) =>
      showDeletionReminder(ctx.db, 'media', input.id),
  },
  'media.reregister': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['media.reregister']['check']>) =>
      registerWithHistory(ctx, 'media.reregister', input, () =>
        reregisterMedia(ctx.db, ctx.folder, input),
      ),
  },
  'media.restoreRegistered': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['media.restoreRegistered']['check']>,
    ) =>
      changeMediaLifecycle(ctx, 'media.restoreRegistered', input, () =>
        restoreRegisteredMedia(ctx.db, input.id),
      ),
  },
  'media.list': {
    run: (ctx: ContractCtx) => listActiveMedia(ctx.db),
  },
  'media.listDeleted': {
    run: (ctx: ContractCtx) => listDeletedMedia(ctx.db),
  },
  'manuscripts.createConfigured': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.createConfigured']['check']>,
    ) =>
      createConfiguredManuscript(
        ctx.db,
        input,
        (made) =>
          rememberCreatedManuscript(
            ctx,
            made.manuscript,
            !!input.naming && input.naming.mode !== 'prefilled',
          ),
        ctx.folder,
      ),
  },
  'manuscripts.createText': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.createText']['check']>,
    ) => {
      const { operationId, ...payload } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId: operationId ?? crypto.randomUUID(),
          kind: 'createText',
          payload,
          manuscriptId: (value) => value.id,
        },
        () =>
          rememberCreatedManuscript(
            ctx,
            createManuscript(ctx.db, { title: input.title, mediaId: null }, 'directText'),
          ),
      );
    },
  },
  'manuscripts.create': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['manuscripts.create']['check']>) =>
      withEditReceipt(
        ctx.db,
        {
          operationId: input.operationId,
          kind: 'createManuscript',
          payload: { ...input },
          manuscriptId: (value) => value.id,
        },
        () => rememberCreatedManuscript(ctx, createManuscript(ctx.db, input)),
      ),
  },
  'manuscripts.list': {
    run: (ctx: ContractCtx) => listManuscripts(ctx.db),
  },
  'manuscripts.listDeleted': {
    run: (ctx: ContractCtx) => listDeletedManuscripts(ctx.db),
  },
  'manuscripts.delete': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['manuscripts.delete']['check']>) =>
      changeManuscriptLifecycle(ctx, 'manuscriptDelete', input, () =>
        deleteManuscript(ctx.db, input.id, input.expectedGeneration),
      ),
  },
  'manuscripts.previewDelete': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.previewDelete']['check']>,
    ) => previewManuscriptDelete(ctx.db, input.id),
  },
  'manuscripts.restore': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['manuscripts.restore']['check']>) =>
      changeManuscriptLifecycle(ctx, 'manuscriptRestore', input, () =>
        restoreManuscript(ctx.db, input.id),
      ),
  },
  'manuscripts.showReminder': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.showReminder']['check']>,
    ) => showDeletionReminder(ctx.db, 'manuscript', input.id),
  },
  'manuscripts.attachMediaPreview': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.attachMediaPreview']['check']>,
    ) => previewAttachMedia(ctx.db, input.id, input.assetId, input.intent, ctx.folder, true),
  },
  'manuscripts.attachMedia': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.attachMedia']['check']>,
    ) => {
      const { operationId, ...payload } = input;
      return withEditReceipt(
        ctx.db,
        { operationId, kind: 'attachMedia', payload, manuscriptId: () => payload.id },
        () => {
          manuscriptSource(ctx.db, payload.assetId, ctx.folder);
          const result = attachManuscriptMedia(
            ctx.db,
            payload.id,
            payload.assetId,
            payload.baseline,
            payload.intent,
            payload.confirmed,
            ctx.folder,
          );
          if (result.undo)
            rememberSessionEdit(ctx.sessionId, { kind: 'attachMedia', undo: result.undo });
          return result.manuscript;
        },
      );
    },
  },
  'manuscripts.detachMediaPreview': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.detachMediaPreview']['check']>,
    ) => previewDetachMedia(ctx.db, input.id),
  },
  'manuscripts.detachMedia': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.detachMedia']['check']>,
    ) => {
      const { operationId, ...payload } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'detachMedia',
          payload,
          manuscriptId: () => payload.id,
        },
        () => {
          const detached = detachManuscriptMedia(ctx.db, payload.id, payload.baseline);
          rememberSessionEdit(ctx.sessionId, { kind: 'detachMedia', undo: detached.undo });
          return detached.manuscript;
        },
      );
    },
  },
  'manuscripts.readSourceAlignment': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.readSourceAlignment']['check']>,
    ) => readSourceAlignment(ctx.db, input.manuscriptId),
  },
  'manuscripts.beginSourceAlignment': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.beginSourceAlignment']['check']>,
    ) => {
      const { operationId, ...payload } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'sourceAlignmentBegin',
          payload,
          manuscriptId: () => payload.manuscriptId,
        },
        () => {
          const result = beginSourceAlignment(ctx.db, payload, ctx.folder);
          rememberSessionEdit(ctx.sessionId, { kind: 'sourceAlignment', undo: result.undo });
          return result.alignment;
        },
      );
    },
  },
  'manuscripts.saveSourceAlignment': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.saveSourceAlignment']['check']>,
    ) => {
      const { operationId, ...payload } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'sourceAlignmentSave',
          payload,
          manuscriptId: () => payload.manuscriptId,
        },
        () => {
          const result = saveSourceAlignmentOffset(ctx.db, payload);
          if (
            result.changed &&
            !reviseSourceAlignmentFrame(ctx.sessionId, result.undo, operationId)
          )
            rememberSessionEdit(ctx.sessionId, { kind: 'sourceAlignment', undo: result.undo });
          return result.alignment;
        },
      );
    },
  },
  'manuscripts.cancelSourceAlignment': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.cancelSourceAlignment']['check']>,
    ) => {
      const { operationId, ...payload } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'sourceAlignmentCancel',
          payload,
          manuscriptId: () => payload.manuscriptId,
        },
        () => {
          const result = cancelSourceAlignment(ctx.db, payload);
          dropSourceAlignmentFrames(ctx.sessionId, result.alignmentId);
          retargetGeneration(ctx.db, ctx.sessionId, result.manuscript.id, 'sourceAlignment');
          return result.manuscript;
        },
      );
    },
  },
  'manuscripts.previewSourceAlignmentCompletion': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.previewSourceAlignmentCompletion']['check']>,
    ) =>
      previewSourceAlignmentCompletion(ctx.db, { ...input, sessionId: ctx.sessionId }, ctx.folder),
  },
  'manuscripts.completeSourceAlignment': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.completeSourceAlignment']['check']>,
    ) => {
      const { operationId, ...payload } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'sourceAlignmentComplete',
          payload,
          manuscriptId: () => payload.manuscriptId,
        },
        () => {
          const result = completeSourceAlignment(
            ctx.db,
            { ...payload, sessionId: ctx.sessionId, operationId },
            ctx.folder,
          );
          dropSourceAlignmentFrames(ctx.sessionId, result.undo.alignmentId);
          rememberSessionEdit(ctx.sessionId, {
            kind: 'sourceAlignmentComplete',
            undo: result.undo,
          });
          return { ...result.manuscript, backup: result.backup };
        },
      );
    },
  },
  'units.clearSourceRangeReview': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['units.clearSourceRangeReview']['check']>,
    ) => {
      const { operationId, ...payload } = input;
      return withEditReceipt(
        ctx.db,
        {
          operationId,
          kind: 'sourceRangeReviewClear',
          payload,
          manuscriptId: () => {
            const row = ctx.db
              .prepare(
                `SELECT l.manuscript_id AS id
                 FROM units u JOIN layers l ON l.id = u.layer_id
                 WHERE u.id = ?`,
              )
              .get(payload.unitId) as { id: string } | undefined;
            if (!row) throw new Error('unit is missing');
            return row.id;
          },
        },
        () => {
          const result = clearUnitSourceRangeReview(ctx.db, payload.unitId);
          if (result.cleared) {
            rememberSessionEdit(ctx.sessionId, {
              kind: 'sourceRangeReviewClear',
              undo: result.undo,
            });
          }
          return { unitId: result.unitId, cleared: result.cleared };
        },
      );
    },
  },
  'manuscripts.retime': {
    run: (
      ctx: ContractCtx,
      input: ReturnType<DesktopOperations['manuscripts.retime']['check']>,
    ) => {
      const { operationId, ...payload } = input;
      return withEditReceipt(
        ctx.db,
        { operationId, kind: 'retime', payload, manuscriptId: () => payload.manuscriptId },
        () => {
          const { count, undo } = retimeManuscript(ctx.db, payload);
          if (count > 0)
            rememberSessionEdit(ctx.sessionId, {
              kind: 'retime',
              undo,
              offsetMs: payload.offsetMs,
              scale: payload.scale,
            });
          return { count };
        },
      );
    },
  },
  'manuscripts.purge': {
    run: (ctx: ContractCtx, input: ReturnType<DesktopOperations['manuscripts.purge']['check']>) =>
      purgeSessionManuscript(ctx.db, ctx.sessionId, input.id),
  },
} satisfies ContractHandlers;

// Promise-returning handlers must declare their external boundary at compile time.
type AsyncContractMethod = {
  [K in keyof typeof operationHandlers]: Extract<
    ReturnType<(typeof operationHandlers)[K]['run']>,
    Promise<unknown>
  > extends never
    ? never
    : K;
}[keyof typeof operationHandlers];
export const externallyCoordinated = {
  'assets.purge': true,
  'assets.inspect': true,
  'assets.preview': true,
  'assets.reconnect': true,
  'assets.import': true,
  'recordings.attach': true,
  'recordings.detach': true,
  'recordings.transcribe': true,
  'media.finishCleanup': true,
  'attachments.finishCleanup': true,
} satisfies Record<AsyncContractMethod, true> & Partial<Record<keyof DesktopOperations, true>>;

function interruptsHistory(method: keyof DesktopOperations): method is ClearMethod {
  return clearsHistory(desktopOperations[method].undo);
}

function runContract(
  method: keyof DesktopOperations,
  sessionId: string,
  args: unknown,
  trash?: MediaTrash,
  ownerWindowId = 0,
  isOwnerAlive: () => boolean = () => true,
): unknown {
  const project = requireDesktopSession(sessionId);
  const epoch = desktopSessionEpoch();
  const raw = objectArg(args);
  const scoped = raw.viewScope !== undefined;
  const ctx: ContractCtx = {
    db: project.db,
    ownerWindowId,
    isCurrent: () =>
      isOwnerAlive() &&
      desktopSessionEpoch() === epoch &&
      liveDesktopSession()?.sessionId === sessionId,
    folder: desktopSessionFolder(sessionId),
    sessionId,
    ...(trash === undefined ? {} : { trash }),
  };
  // Each handler remains checked by ContractHandlers; scope metadata survives the shared validator.
  const check = desktopOperations[method].check as (
    input: Record<string, unknown>,
  ) => Record<string, unknown> & UnitViewGuard;
  const input = check(raw);
  if (!scoped && typeof input.operationId === 'string') {
    const kind = (Object.keys(EDIT_METHODS) as EditReceiptKind[]).find(
      (kind) => EDIT_METHODS[kind] === method,
    );
    if (kind !== undefined) {
      const receipt = inspectEditReceipt(project.db, {
        operationId: input.operationId,
        kind,
        payload: input,
      });
      if (receipt.status === 'conflict') throw new Error('operation id conflict');
      if (receipt.status === 'committed') return receipt.result;
    }
  }
  assertSourceAlignmentOperation(project.db, method, input);
  const execute = () => {
    if (method === 'units.updateText') {
      const textInput = desktopOperations['units.updateText'].check(raw);
      const write = () => {
        const done = operationHandlers['units.updateText'].run(ctx, textInput);
        if (done.undo !== null)
          operationHandlers['units.updateText'].remember(sessionId, done.undo);
        if (!scoped) sweepClearedRedo(project.db, ctx.folder, trash);
        return done.value;
      };
      return withEditReceipt(
        project.db,
        {
          operationId: typeof input.operationId === 'string' ? input.operationId : undefined,
          kind: 'viewText',
          payload: input,
          manuscriptId: () => manuscriptIdOf(project.db, textInput.unitId),
        },
        write,
      );
    }
    const run = operationHandlers[method].run as (ctx: ContractCtx, input: unknown) => unknown;
    try {
      if (!interruptsHistory(method)) {
        const finish =
          method === 'assets.import'
            ? undefined
            : beginSourceStep(project.db, sessionId, method, input);
        const result = run(ctx, input);
        finish?.();
        return result;
      }
      const changedScopes = prepareHistoryInterruption(project.db, sessionId, method, input);
      const result = run(ctx, input);
      interruptHistory(sessionId, changedScopes(result), method);
      return result;
    } finally {
      if (!scoped) sweepClearedRedo(project.db, ctx.folder, trash);
    }
  };
  if (!scoped) return execute();
  try {
    return project.db.transaction(() => {
      const kind = (Object.keys(EDIT_METHODS) as EditReceiptKind[]).find(
        (kind) => EDIT_METHODS[kind] === method,
      );
      if (kind !== undefined && typeof input.operationId === 'string') {
        const inspection = inspectEditReceipt(project.db, {
          operationId: input.operationId,
          kind,
          payload: input,
        });
        if (inspection.status === 'conflict') throw new Error('operation id conflict');
        if (inspection.status === 'committed') return inspection.result;
      }
      const view = input.viewScope;
      if (
        view &&
        (method === 'units.undo' ||
          method === 'units.redo' ||
          method === 'history.undo' ||
          method === 'history.redo' ||
          method === 'history.jump')
      ) {
        const books = readHistory().books.get(sessionId);
        const id = view.manuscriptId;
        const scope = method.startsWith('history.')
          ? (input.scopeId as import('./sessionHistory').HistoryScope)
          : manuscriptScope(id);
        if (method === 'units.undo' || method === 'units.redo') {
          if (
            id !==
            sessionEditManuscript(
              sessionId,
              typeof input.manuscriptId === 'string' ? input.manuscriptId : undefined,
            )
          )
            throw Error('view targets do not belong to manuscript');
        }
        if (view.kind === 'units') {
          const visible = new Set(view.unitIds);
          const frames =
            method === 'history.jump'
              ? historyPath(books, epoch, desktopOperations['history.jump'].check(raw)).frames
              : (books?.get(scope)?.[method.endsWith('.undo') ? 'undo' : 'redo'].slice(-1) ?? []);
          for (const { edit } of frames)
            if (
              edit.kind === 'assign' &&
              edit.undo.manuscriptId === id &&
              edit.undo.units.some((row) => !visible.has(row.id))
            )
              throw Error('view excludes hidden unit');
        }
      } else assertUnitViewEdit(project.db, method, input);
      return execute();
    })();
  } finally {
    // Attachment sweeping must see the committed state, never the outer transaction in flight.
    sweepClearedRedo(project.db, ctx.folder, trash);
  }
}

function sweepClearedRedo(
  db: ContractCtx['db'],
  folder: string,
  trash: MediaTrash | undefined,
): void {
  if (historyInTransaction() || trash === undefined || !consumeRedoSweep()) return;
  queueAttachmentSweep(sweepUnheldAttachments(db, folder, trash));
}

export { observedCallDesktopSession as callDesktopSession };
function observedCallDesktopSession(
  sessionId: string,
  method: string,
  args: unknown,
  trash?: MediaTrash,
  ownerWindowId = 0,
  isOwnerAlive: () => boolean = () => true,
): unknown {
  return observeOperation(method, args, () =>
    callDesktopSession(sessionId, method, args, trash, ownerWindowId, isOwnerAlive),
  );
}

function callDesktopSession(
  sessionId: string,
  method: string,
  args: unknown,
  trash?: MediaTrash,
  ownerWindowId = 0,
  isOwnerAlive: () => boolean = () => true,
): unknown {
  if (isDesktopOperation(method)) {
    if (method in externallyCoordinated) {
      const finish = (value: unknown) => {
        if (liveDesktopSession()?.sessionId !== sessionId) return value;
        const project = requireDesktopSession(sessionId);
        sweepClearedRedo(project.db, desktopSessionFolder(sessionId), trash);
        return value;
      };
      const value = runContract(method, sessionId, args, trash, ownerWindowId, isOwnerAlive);
      return value instanceof Promise ? value.then(finish) : finish(value);
    }
    const project = requireDesktopSession(sessionId);
    const raw = objectArg(args);
    let result: unknown;
    try {
      result = withHistoryTransaction(
        project.db,
        () => runContract(method, sessionId, args, trash, ownerWindowId, isOwnerAlive),
        {
          ...(typeof raw.operationId === 'string' ? { operationId: raw.operationId } : {}),
          ...(method === 'units.updateText' && typeof raw.groupId === 'string'
            ? { groupId: raw.groupId }
            : {}),
        },
      );
    } catch (error) {
      if (error instanceof HistoryBlockedError && !historyInTransaction()) return error.result;
      // Read the original step synchronously after rollback, before a newer edit can replace it.
      if (
        error instanceof StaleEditError &&
        raw.reportStale === true &&
        (method === 'units.undo' || method === 'units.redo') &&
        !historyInTransaction()
      ) {
        const { manuscriptId } = desktopOperations[method].check(raw);
        const id = sessionEditManuscript(sessionId, manuscriptId);
        if (id !== undefined) {
          const stale = staleHistoryStep(
            sessionId,
            desktopSessionEpoch(),
            manuscriptScope(id),
            method === 'units.undo' ? 'undo' : 'redo',
          );
          if (stale) return { stale };
        }
      }
      throw error;
    }
    sweepClearedRedo(project.db, desktopSessionFolder(sessionId), trash);
    return result;
  }
  if (method === 'reopen') {
    reopenDesktopSession(sessionId);
    return { reopened: true };
  }
  throw new Error('unknown desktop call');
}

function objectArg(args: unknown): Record<string, unknown> {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) {
    throw new Error('desktop call args must be an object');
  }
  return args as Record<string, unknown>;
}

/** Main-process entry: file verification completes before the synchronous write transaction. */
export { observedCallDesktopSessionWithVerifiedFiles as callDesktopSessionWithVerifiedFiles };
async function observedCallDesktopSessionWithVerifiedFiles(
  ...args: Parameters<typeof callDesktopSessionWithVerifiedFiles>
): Promise<unknown> {
  return observeOperation(args[1], args[2], () => callDesktopSessionWithVerifiedFiles(...args));
}
async function callDesktopSessionWithVerifiedFiles(
  ...args: [
    ...Parameters<typeof callDesktopSession>,
    probeAudio?: (file: string) => Promise<number>,
    probeMedia?: (file: string, signal: AbortSignal) => Promise<DesktopMediaProbe>,
  ]
): Promise<unknown> {
  const [
    sessionId,
    method,
    raw,
    trash,
    ownerWindowId,
    isOwnerAlive = () => true,
    probeAudio,
    probeMedia,
  ] = args;
  const invoke = () =>
    callDesktopSession(sessionId, method, raw, trash, ownerWindowId, isOwnerAlive);
  if (!isDesktopOperation(method)) return invoke();
  const db = requireDesktopSession(sessionId).db,
    epoch = desktopSessionEpoch();
  const input = objectArg(raw);
  // Preserve receipt replay semantics: the contract validates kind/payload before returning the stored result.
  if (
    typeof input.operationId === 'string' &&
    db.prepare('SELECT 1 FROM edit_receipts WHERE operation_id=?').get(input.operationId) !==
      undefined
  )
    return invoke();
  if (
    probeMedia !== undefined &&
    (method === 'assets.catalog' || method === 'assets.list' || method === 'assets.get')
  )
    await requalifyUnavailableAssets(
      db,
      desktopSessionFolder(sessionId),
      probeMedia,
      () => isOwnerAlive() && desktopSessionEpoch() === epoch,
      method === 'assets.get' && typeof input.assetId === 'string' ? input.assetId : undefined,
    );
  const ids: string[] = [];
  const proofs: import('./participantWrite').ParticipantUndo['proofFiles'] = [];
  const registrations: Pick<import('./media').Media, 'id' | 'relpath' | 'sha256'>[] = [];
  const audioTargets = new Set<string>();
  const sourceIds = (_id: string, target?: string | null) => {
    if (target !== undefined && target !== null) {
      ids.push(target);
      audioTargets.add(target);
    }
  };
  const replaySource = (id: string, target?: string | null) => {
    // Silent sources have a verified video duration but no audio stream. The
    // common digest check below still runs for every restored source.
    if (
      target != null &&
      getProjectAsset(db, target).asset.media_qualification_status === 'ready-video-only'
    )
      ids.push(target);
    else sourceIds(id, target);
  };
  const replayProofs = proofReplayFiles();
  const verifyStep = (
    frame: import('./sessionHistory').HistoryFrame | undefined,
    undo: boolean,
  ) => {
    if (frame?.edit.kind === 'participant') {
      proofs.push(...replayProofs(frame.edit.undo, undo));
    }
    if (frame?.edit.kind === 'mediaLifecycle' || frame?.edit.kind === 'manuscriptLifecycle') {
      const target = undo ? frame.edit.undo.before : frame.edit.undo.after;
      if (
        target.media?.deleted_at === null &&
        frame.edit.undo.before.media?.deleted_at !== frame.edit.undo.after.media?.deleted_at
      )
        registrations.push(target.media);
    }
    if (!undo && frame?.edit.kind === 'projectAsset' && frame.edit.undo.registration)
      registrations.push(frame.edit.undo.registration.media);
    if (frame?.edit.kind === 'attachMedia')
      replaySource(
        frame.edit.undo.manuscriptId,
        undo ? frame.edit.undo.beforeAssetId : frame.edit.undo.afterAssetId,
      );
    if (frame?.edit.kind === 'detachMedia' && undo)
      replaySource(frame.edit.undo.manuscriptId, frame.edit.undo.assetId);
    if (frame?.edit.kind === 'sourceAlignmentComplete')
      replaySource(
        frame.edit.undo.manuscriptId,
        undo ? frame.edit.undo.originalAssetId : frame.edit.undo.targetAssetId,
      );
  };
  if (method === 'participants.save') {
    ids.push(...participantProofIds(db, desktopOperations[method].check(input)));
  } else if (method === 'manuscripts.beginSourceAlignment') {
    const checked = desktopOperations[method].check(input);
    sourceIds(checked.manuscriptId, checked.assetId);
  } else if (
    method === 'manuscripts.completeSourceAlignment' ||
    method === 'manuscripts.previewSourceAlignmentCompletion'
  ) {
    const checked = desktopOperations[method].check(input);
    sourceIds(checked.manuscriptId, getManuscript(db, checked.manuscriptId)?.assetId);
  }
  if (method === 'manuscripts.attachMediaPreview' || method === 'manuscripts.attachMedia') {
    const checked = desktopOperations[method].check(input);
    // Opening the chooser reads the old record's saved facts, even if its bytes are unavailable.
    if (!(
      method === 'manuscripts.attachMediaPreview' &&
      checked.assetId === getManuscript(db, checked.id)?.assetId &&
      checked.intent !== 'sameRecordingVersion'
    ))
      sourceIds(checked.id, checked.assetId);
  } else if (method === 'assets.link') ids.push(desktopOperations[method].check(input).assetId);
  else if (method === 'manuscripts.createConfigured' || method === 'manuscripts.create') {
    const checked = desktopOperations[method].check(input);
    const assetId = resolveManuscriptSource(db, checked);
    if (assetId !== null) ids.push(assetId);
  } else if (method === 'history.jump') {
    const checked = desktopOperations[method].check(input);
    const { frames, direction } = historyPath(readHistory().books.get(sessionId), epoch, checked);
    for (const frame of frames) verifyStep(frame, direction === 'undo');
  } else if (method === 'history.undo' || method === 'history.redo') {
    const checked = desktopOperations[method].check(input);
    const book = readHistory().books.get(sessionId)?.get(checked.scopeId);
    const frame = book?.[method === 'history.undo' ? 'undo' : 'redo'].find(
      (f) => f.frameId === checked.frameId,
    );
    verifyStep(frame, method === 'history.undo');
  } else if (['units.undo', 'units.redo', 'units.undoText', 'units.redoText'].includes(method)) {
    const checked = desktopOperations['units.undo'].check(input);
    const id = sessionEditManuscript(sessionId, checked.manuscriptId);
    const book =
      id !== undefined ? readHistory().books.get(sessionId)?.get(manuscriptScope(id)) : undefined;
    const frame = book?.[method.includes('undo') ? 'undo' : 'redo'].at(-1);
    verifyStep(frame, method.includes('undo'));
  }
  if (ids.length === 0 && registrations.length === 0 && proofs.length === 0) return invoke();
  const isCurrent = () => {
    if (!isOwnerAlive() || desktopSessionEpoch() !== epoch) return false;
    try {
      return requireDesktopSession(sessionId).db === db;
    } catch {
      return false;
    }
  };
  const folder = desktopSessionFolder(sessionId);
  const ends = new Map<string, number>();
  const stamps = new Map<string, string>();
  const releases: (() => void)[] = [];
  try {
    if (probeAudio !== undefined)
      for (const assetId of audioTargets) {
        if (!isCurrent()) throw new Error('asset session expired');
        const source = manuscriptSource(db, assetId);
        releases.push(holdAssetFile(db, { kind: 'media', id: source.mediaId }));
        const path = managedAssetPath(folder, source.relpath),
          stamp = assetFileStamp(path);
        const duration = await probeAudio(path);
        if (!isCurrent()) throw new Error('asset session expired');
        if (!Number.isFinite(duration) || duration <= 0 || assetFileStamp(path) !== stamp)
          throw new Error('transcription audio duration verification is stale');
        ends.set(assetId, duration);
        stamps.set(path, stamp);
      }
    return await withVerifiedAssetContents(
      db,
      folder,
      ids,
      isCurrent,
      () => {
        for (const [path, stamp] of stamps)
          if (assetFileStamp(path) !== stamp)
            throw new Error('transcription audio duration verification is stale');
        return withManuscriptAudioBounds(ends, invoke);
      },
      registrations,
      proofs,
    );
  } finally {
    for (const release of releases.reverse()) release();
  }
}

export {
  callStandaloneParticipant,
  callStandaloneEdit,
  callStandaloneSpeaker,
  SpeakerApprovalError,
  SpeakerRequestError,
} from './standaloneSpeaker';
