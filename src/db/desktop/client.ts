import {
  trackImport,
  importStore,
  reconcileImports,
  acknowledgeImport,
  type PendingImportStore,
} from './pendingImports';
import type { ImportTicket } from './importOutcome';
import type { BatchSelection, BatchInput } from './fieldworkBatchTypes';
import type { MaterialTarget } from './materialTypes';
import type { ParticipantSave } from './participantTypes';
import type { UnitTextBasis } from './unitTextIdentity';
import type { LayerDefaultRestore } from './layerStructure';
import type { LayerMetadataUpdate } from './layerMetadata';
import type { SplitRecordChoice, MergeRecordChoice } from './unitRecordTransforms';

import type { AssetTargetSearch } from './projectAssetAssociations';
import type { AssetLifecycleEdit } from './projectAssetLifecycle';
import type { AssetReconnect } from './projectAssetReconnect';
import type { AssetImport } from './projectAssetImport';
import type { AssetPatch, AssetLinkCreate, AssetLinkEdit, AssetLinkPatch } from './projectAssets';
import type { CustomReferenceSearch } from './customFieldReferences';
import type { AnnotationImportFields } from './annotationImportConfiguration';
import type { TextDraftBasis } from './textSave';
import type { PresetChange } from './namingPresets';
import type { ManuscriptPreviewInput } from './manuscriptNaming';
import type { PresetPreviewInput, FilePreviewInput } from './namingPresetImport';
import type { MetadataUpdate } from './projectMetadata';
import type { HistoryDropRequest } from './historyCommands';
import type { HistoryJumpRequest } from './historyJump';
import type { HistoryRequest, HistoryScope } from './sessionHistory';
import type { ConfiguredManuscriptInput, ConfiguredManuscriptResult } from './projectCreation';
import type { UnitAutoSegmentInput } from './unitAutoSegment';
import type { UnitNextInput } from './unitNext';
import type { UntimedCreateInput } from './unitUntimedCreate';
import type { UnitViewScope } from './operationContract';
import type { UnitNotesInput } from './unitNotes';
import type {
  BridgeCreate,
  BridgeUpdate,
  LanguageRegistration,
  OrthographyCreate,
} from './catalog';
import type { EditInspection, EditReceiptKind } from './editReceipts';
import type { DesktopOperations } from './operationContract';
import type { LayerCreate } from './layers';
import type { LexemeLinkWrite, LexemeSave } from './lexicon';
import type { MediaCreate } from './media';
import type { ManuscriptCreate } from './manuscripts';
import type { AnalysisCredentials } from './analysisRestore';
import type { SourceCreate, SourcePatch } from './sourceFields';
import type { CorpusQueryCursor } from './corpusQuery';
import type { ConversationCreate } from './conversations';
import type { MessageAppend } from './messages';
import type { UnitCreate } from './units';
import type { ContentNoteQuery, ContentNoteWrite } from './notes';
import type { PointCreate, PointLabelUpdate, PointMove, PointQuery } from './points';
import type { PreviewCandidateInput } from './modelRuns';

export interface DesktopBridge {
  desktopCall(sessionId: string, method: string, args: unknown): Promise<unknown>;
}

type EditMethod =
  | 'naming.edit'
  | 'assets.purge'
  | 'assets.delete'
  | 'assets.restore'
  | 'assets.reminder'
  | 'assets.reconnect'
  | 'assets.import'
  | 'assets.patch'
  | 'assets.link'
  | 'assets.linkPatch'
  | 'assets.unlink'
  | 'attachments.publish'
  | 'attachments.removeLink'
  | 'layers.create'
  | 'layers.metadata.update'
  | 'layers.setHosts'
  | 'layers.clearHosts'
  | 'layers.place'
  | 'layers.rename'
  | 'layers.setHeight'
  | 'layers.setStyle'
  | 'layers.move'
  | 'layers.replaceLaneLocks'
  | 'layers.clearLaneLocks'
  | 'layers.delete'
  | 'layers.restore'
  | 'media.create'
  | 'media.restoreRegistered'
  | 'media.reregister'
  | 'recordings.createPair'
  | 'manuscripts.restore'
  | 'manuscripts.delete'
  | 'notes.create'
  | 'notes.editUnits'
  | 'units.language.mark'
  | 'units.record.update'
  | 'units.setCertainty'
  | 'speakers.assign'
  | 'speakers.clear'
  | 'catalog.ensureProjectDefinition'
  | 'fieldwork.batch'
  | 'materialTerms.remove'
  | 'catalog.updateLanguage'
  | 'orthographies.create'
  | 'orthographies.update'
  | 'bridges.create'
  | 'bridges.update'
  | 'customFields.setUnitValue'
  | 'customFields.removeUnitValue'
  | 'customFields.setValue'
  | 'customFields.removeValue'
  | 'customFields.createDefinition'
  | 'customFields.updateDefinition'
  | 'customFields.addOption'
  | 'customFields.updateOptionLabel'
  | 'customFields.importDefinition'
  | 'customFields.migrateDefinition'
  | 'lexicon.saveEntry'
  | 'lexicon.removeSense'
  | 'lexicon.linkSense'
  | 'lexicon.replaceTokenLink'
  | 'lexicon.clearTokenLink'
  | 'lexicon.createLinkedEntry'
  | 'notes.saveLexeme'
  | 'notes.update'
  | 'notes.delete'
  | 'sources.create'
  | 'conversations.create'
  | 'messages.append'
  | 'analysis.apply'
  | 'analysis.segmentWords'
  | 'analysis.segmentMorphemes'
  | 'analysis.import'
  | 'analysis.accept'
  | 'analysis.restore'
  | 'analysis.split'
  | 'analysis.merge'
  | 'participants.save'
  | 'speakers.create'
  | 'speakers.createAndAssign'
  | 'units.setSkipProcessing'
  | 'units.setManySkipProcessing'
  | 'units.create'
  | 'units.autoSegment'
  | 'units.moveEdge'
  | 'units.moveSharedBoundary'
  | 'units.moveUnit'
  | 'units.delete'
  | 'units.deleteMany'
  | 'project.metadata.update'
  | 'manuscripts.metadata.update'
  | 'exchange.importFile'
  | 'history.jump'
  | 'history.undo'
  | 'history.redo'
  | 'units.undo'
  | 'units.redo'
  | 'units.split'
  | 'units.merge'
  | 'points.create'
  | 'points.updateLabel'
  | 'points.move'
  | 'points.delete'
  | 'units.assignTime'
  | 'manuscripts.retime'
  | 'manuscripts.detachMedia'
  | 'units.clearAlignment'
  | 'units.createUntimed'
  | 'manuscripts.attachMedia'
  | 'manuscripts.beginSourceAlignment'
  | 'manuscripts.saveSourceAlignment'
  | 'manuscripts.cancelSourceAlignment'
  | 'manuscripts.completeSourceAlignment'
  | 'units.clearSourceRangeReview'
  | 'units.saveAndNext'
  | 'manuscripts.create'
  | 'manuscripts.createText'
  | 'manuscripts.createConfigured';

const EDIT_KINDS: Record<EditMethod, EditReceiptKind> = {
  'naming.edit': 'naming.edit',
  'assets.purge': 'assets.purge',
  'assets.delete': 'assets.delete',
  'assets.restore': 'assets.restore',
  'assets.reminder': 'assets.reminder',
  'assets.reconnect': 'assets.import',
  'assets.import': 'assets.import',
  'assets.patch': 'assets.patch',
  'assets.link': 'assets.link',
  'assets.linkPatch': 'assets.link',
  'assets.unlink': 'assets.unlink',
  'layers.create': 'layerCreate',
  'layers.metadata.update': 'layerMetadata',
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
  'media.create': 'media.create',
  'media.restoreRegistered': 'media.restoreRegistered',
  'media.reregister': 'media.reregister',
  'recordings.createPair': 'recordings.createPair',
  'manuscripts.restore': 'manuscriptRestore',
  'manuscripts.delete': 'manuscriptDelete',
  'notes.create': 'noteCreate',
  'notes.editUnits': 'notes',
  'units.record.update': 'unitRecord',
  'units.language.mark': 'textLanguage',
  'units.setCertainty': 'certainty',
  'speakers.assign': 'assign',
  'speakers.clear': 'clearSpeaker',
  'catalog.ensureProjectDefinition': 'languageEnsure',
  'fieldwork.batch': 'fieldworkBatch',
  'materialTerms.remove': 'materialTermUpdate',
  'catalog.updateLanguage': 'languageUpdate',
  'orthographies.create': 'orthographyCreate',
  'orthographies.update': 'orthographyUpdate',
  'bridges.create': 'bridgeCreate',
  'bridges.update': 'bridgeUpdate',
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
  'notes.update': 'noteUpdate',
  'notes.delete': 'noteDelete',
  'sources.create': 'sources.create',
  'conversations.create': 'conversations.create',
  'messages.append': 'messages.append',
  'analysis.apply': 'analysis.apply',
  'analysis.segmentWords': 'analysis.segmentWords',
  'analysis.segmentMorphemes': 'analysis.segmentMorphemes',
  'analysis.import': 'analysis.import',
  'analysis.accept': 'analysis.accept',
  'analysis.restore': 'analysis.restore',
  'analysis.split': 'analysis.split',
  'analysis.merge': 'analysis.merge',
  'participants.save': 'participantSave',
  'speakers.create': 'speakerCreate',
  'speakers.createAndAssign': 'createAndAssign',
  'units.setSkipProcessing': 'skip',
  'units.setManySkipProcessing': 'skipMany',
  'units.create': 'create',
  'units.autoSegment': 'autoSegment',
  'units.moveEdge': 'moveEdge',
  'units.moveSharedBoundary': 'moveSharedBoundary',
  'attachments.publish': 'assets.import',
  'attachments.removeLink': 'assets.unlink',
  'units.moveUnit': 'moveUnit',
  'units.delete': 'delete',
  'units.deleteMany': 'deleteMany',
  'project.metadata.update': 'projectMetadata',
  'manuscripts.metadata.update': 'manuscriptMetadata',
  'exchange.importFile': 'annotationImport',
  'history.jump': 'historyJump',
  'history.undo': 'historyUndo',
  'history.redo': 'historyRedo',
  'units.undo': 'undo',
  'units.redo': 'redo',
  'units.split': 'split',
  'units.merge': 'merge',
  'points.create': 'pointCreate',
  'points.updateLabel': 'pointLabel',
  'points.move': 'pointMove',
  'points.delete': 'pointDelete',
  'units.assignTime': 'assignTime',
  'units.clearAlignment': 'clearAlignment',
  'units.createUntimed': 'createUntimed',
  'manuscripts.attachMedia': 'attachMedia',
  'manuscripts.beginSourceAlignment': 'sourceAlignmentBegin',
  'manuscripts.saveSourceAlignment': 'sourceAlignmentSave',
  'manuscripts.cancelSourceAlignment': 'sourceAlignmentCancel',
  'manuscripts.completeSourceAlignment': 'sourceAlignmentComplete',
  'units.clearSourceRangeReview': 'sourceRangeReviewClear',
  'units.saveAndNext': 'saveAndNext',
  'manuscripts.create': 'createManuscript',
  'manuscripts.createText': 'createText',
  'manuscripts.createConfigured': 'createConfigured',
  'manuscripts.retime': 'retime',
  'manuscripts.detachMedia': 'detachMedia',
};

/** ADR-0129: the edit may or may not have committed, and the library could not say which. */
export type DesktopLayerEditMethod = Extract<
  EditMethod,
  `layers.${string}` | 'recordings.createPair'
>;

export const EDIT_OUTCOME_UNKNOWN = 'edit outcome is unknown';

/**
 * One bridge call per action. A lost response is returned as a failure and is not sent again,
 * except for receipted edits (ADR-0129), which ask the library by operation id first.
 */
export function createDesktopClient(
  bridge: DesktopBridge,
  options?: {
    pendingImports?: PendingImportStore;
    /** Single-file form: recover only via a ticket that checks current visibility and names. */
    reconcileAssetImports?: boolean;
    inspectRepeatedEdit?: boolean;
    checkOnly?: () => boolean;
  },
) {
  // A directory retry retains the same client and operation ID. Require a definitive
  // negative receipt before resending. Other callers keep their existing protocol.
  let previousEdit: string | undefined;
  async function once<K extends keyof DesktopOperations>(
    sessionId: string,
    method: K,
    args: unknown,
  ): Promise<DesktopOperations[K]['output']> {
    return (await bridge.desktopCall(sessionId, method, args)) as DesktopOperations[K]['output'];
  }
  /** committed → stored result; not-submitted → one retry with the same id; otherwise unknown. */
  function editPayload(input: unknown) {
    if (input === null || typeof input !== 'object' || Array.isArray(input))
      throw new Error('edit input is invalid');
    return input as Record<string, unknown>;
  }
  async function receipted<K extends EditMethod>(
    sessionId: string,
    method: K,
    payload: Record<string, unknown>,
    operationId: string = globalThis.crypto.randomUUID(),
  ): Promise<DesktopOperations[K]['output']> {
    const send = () => submitEdit(sessionId, method, payload, operationId);
    if (
      method === 'assets.import' ||
      method === 'assets.reconnect' ||
      method === 'exchange.importFile'
    ) {
      const request = structuredClone(payload);
      return trackImport(
        bridge,
        importStore(options?.pendingImports),
        sessionId,
        method,
        { ...request, operationId },
        (ticket) =>
          submitEdit(
            sessionId,
            method,
            method === 'exchange.importFile' && ticket
              ? { ...request, importFingerprint: ticket.fingerprint }
              : request,
            operationId,
            ticket,
          ),
        EDIT_OUTCOME_UNKNOWN,
      );
    }
    return send();
  }
  async function submitEdit<K extends EditMethod>(
    sessionId: string,
    method: K,
    payload: Record<string, unknown>,
    operationId: string,
    ticket?: ImportTicket,
  ): Promise<DesktopOperations[K]['output']> {
    const reconcile = method === 'assets.import' && options?.reconcileAssetImports === true;
    if (reconcile && !ticket) throw Error('cannot save pending import');
    const args = { ...payload, operationId };
    const inspect = () =>
      once(sessionId, 'units.inspectEdit', {
        operationId,
        kind: EDIT_KINDS[method],
        payload,
      });
    if (!reconcile && options?.inspectRepeatedEdit === true) {
      const key = JSON.stringify([sessionId, method, operationId]);
      if (previousEdit === key) {
        const prior = await inspect().catch(() => null);
        if (prior?.status === 'committed') return prior.result as DesktopOperations[K]['output'];
        if (prior?.status !== 'not-submitted') throw new Error(EDIT_OUTCOME_UNKNOWN);
        if (options.checkOnly?.() === true) throw new Error('edit not submitted');
      }
      previousEdit = key;
    }
    try {
      return await once(sessionId, method, args);
    } catch (error) {
      // Local view cancellation is definitive; automatic retry must not cross into a new filter.
      if (error instanceof Error && 'editNotSubmitted' in error && error.editNotSubmitted === true)
        throw error;
      if (reconcile && ticket) {
        // A receipt may contain a name that has since changed or become restricted.
        // Consult the full receipt only to prove a rejected write was never submitted.
        const state = await once(sessionId, 'imports.reconcile', {
          action: 'inspect',
          ticket,
        }).catch(() => null);
        if (
          state &&
          'status' in state &&
          (state.status === 'pending' || state.status === 'not-found')
        ) {
          const rejected = await inspect().catch(() => null);
          if (rejected?.status === 'not-submitted') throw error;
        }
        throw new Error(EDIT_OUTCOME_UNKNOWN, { cause: error });
      }
      let found: EditInspection;
      try {
        found = await inspect();
      } catch {
        throw new Error(EDIT_OUTCOME_UNKNOWN, { cause: error });
      }
      if (found.status === 'committed') return found.result as DesktopOperations[K]['output'];
      if (found.status !== 'not-submitted') throw new Error(EDIT_OUTCOME_UNKNOWN, { cause: error });
      // A rejected name requires fresh user confirmation, even if it becomes free now.
      if (
        (method === 'assets.import' || method === 'manuscripts.createConfigured') &&
        payload.naming !== undefined
      )
        throw error;
      if (
        (method === 'speakers.assign' || method === 'speakers.clear') &&
        error instanceof Error &&
        /speaker recipient conflict|stale|is missing/.test(error.message)
      )
        throw error;
      try {
        return await once(sessionId, method, args);
      } catch (retryError) {
        let again: EditInspection;
        try {
          again = await inspect();
        } catch {
          throw new Error(EDIT_OUTCOME_UNKNOWN, { cause: retryError });
        }
        if (again.status === 'committed') return again.result as DesktopOperations[K]['output'];
        if (again.status === 'not-submitted') throw retryError;
        throw new Error(EDIT_OUTCOME_UNKNOWN, { cause: retryError });
      }
    }
  }
  async function inspectImportEdit(
    sessionId: string,
    input: { kind: 'assets.import' | 'annotationImport'; operationId: string; payload: object },
  ) {
    const result = await once(sessionId, 'units.inspectEdit', input);
    if (result.status === 'committed') {
      try {
        const store = importStore(options?.pendingImports);
        if (store && store.length > 0) {
          const method =
            input.kind === 'annotationImport'
              ? 'exchange.importFile'
              : 'choice' in input.payload
                ? 'assets.import'
                : 'assets.reconnect';
          const ticket = await once(sessionId, 'imports.reconcile', {
            action: 'prepare',
            method,
            args: { ...input.payload, operationId: input.operationId },
          });
          if (ticket && 'fingerprint' in ticket) acknowledgeImport(store, ticket);
        }
      } catch {
        /* Keep the ticket if the window or store closed during confirmation. */
      }
    }
    return result;
  }
  return {
    reconcilePendingImports: (sessionId: string) =>
      reconcileImports(bridge, importStore(options?.pendingImports), sessionId),
    acknowledgeImportOutcome: (ticket: ImportTicket) =>
      acknowledgeImport(importStore(options?.pendingImports), ticket),
    editLayer: (
      sessionId: string,
      method: DesktopLayerEditMethod,
      payload: Record<string, unknown>,
    ) => receipted(sessionId, method, payload),
    inspectTextSaveResult: (
      sessionId: string,
      input: { operationId: string; payload: Record<string, unknown> },
    ) => once(sessionId, 'units.inspectEdit', { ...input, kind: 'viewText' }),
    inspectAssetEdit: (
      sessionId: string,
      input: {
        operationId: string;
        kind: 'assets.import' | 'assets.patch' | 'assets.link' | 'assets.unlink';
        payload:
          | Omit<AssetReconnect, 'operationId'>
          | Omit<AssetImport, 'operationId'>
          | Omit<AssetPatch, 'operationId'>
          | Omit<AssetLinkCreate, 'operationId'>
          | Omit<AssetLinkEdit, 'operationId'>
          | Omit<AssetLinkPatch, 'operationId'>;
      },
    ) =>
      input.kind === 'assets.import'
        ? inspectImportEdit(sessionId, { ...input, kind: input.kind })
        : once(sessionId, 'units.inspectEdit', input),
    inspectAssetLifecycle: (
      sessionId: string,
      input: {
        operationId: string;
        kind: 'assets.delete' | 'assets.restore' | 'assets.purge' | 'assets.reminder';
        payload: Omit<AssetLifecycleEdit, 'operationId'>;
      },
    ) => once(sessionId, 'units.inspectEdit', input),
    searchAssetTargets: (sessionId: string, input: AssetTargetSearch) =>
      once(sessionId, 'assets.targets', input),
    readAssetUses: (sessionId: string, assetId: string) =>
      once(sessionId, 'assets.uses', { assetId }),
    previewAssetPurge: (sessionId: string, assetId: string) =>
      once(sessionId, 'assets.previewPurge', { assetId }),
    purgeProjectAsset: (
      sessionId: string,
      input: Omit<AssetLifecycleEdit, 'operationId'>,
      operationId?: string,
    ) => receipted(sessionId, 'assets.purge', { ...input }, operationId),
    previewAssetDeletion: (sessionId: string, assetId: string) =>
      once(sessionId, 'assets.previewDelete', { assetId }),
    deleteProjectAsset: (
      sessionId: string,
      input: Omit<AssetLifecycleEdit, 'operationId'>,
      operationId?: string,
    ) => receipted(sessionId, 'assets.delete', { ...input }, operationId),
    restoreProjectAsset: (
      sessionId: string,
      input: Omit<AssetLifecycleEdit, 'operationId'>,
      operationId?: string,
    ) => receipted(sessionId, 'assets.restore', { ...input }, operationId),
    showAssetReminder: (
      sessionId: string,
      input: Omit<AssetLifecycleEdit, 'operationId'>,
      operationId?: string,
    ) => receipted(sessionId, 'assets.reminder', { ...input }, operationId),
    listAssetReminders: (sessionId: string) => once(sessionId, 'assets.reminders', {}),
    inspectProjectAsset: (sessionId: string, assetId: string) =>
      once(sessionId, 'assets.inspect', { assetId }),
    previewProjectAsset: (sessionId: string, assetId: string) =>
      once(sessionId, 'assets.preview', { assetId }),
    releaseAssetPreview: (sessionId: string, previewId: string) =>
      once(sessionId, 'assets.releasePreview', { previewId }),
    reconnectProjectAsset: (
      sessionId: string,
      input: Omit<AssetReconnect, 'operationId'>,
      operationId?: string,
    ) => receipted(sessionId, 'assets.reconnect', { ...input }, operationId),
    listNamingPresets: (sessionId: string) => once(sessionId, 'naming.list', {}),
    previewManuscriptName: (sessionId: string, input: ManuscriptPreviewInput) =>
      once(sessionId, 'naming.previewManuscript', input),
    previewFileImport: (sessionId: string, input: FilePreviewInput) =>
      once(sessionId, 'naming.previewFile', input),
    previewPresetImport: (sessionId: string, input: PresetPreviewInput) =>
      once(sessionId, 'naming.preview', input),
    editNamingPreset: (sessionId: string, input: PresetChange, operationId?: string) =>
      receipted(sessionId, 'naming.edit', { ...input }, operationId),
    importProjectAsset: (
      sessionId: string,
      input: Omit<AssetImport, 'operationId'>,
      operationId?: string,
    ) => receipted(sessionId, 'assets.import', { ...input }, operationId),
    getAssetCandidate: (sessionId: string, candidateId: string) =>
      once(sessionId, 'assets.candidate', { candidateId }),
    cancelAssetImport: (sessionId: string, candidateId: string) =>
      once(sessionId, 'assets.cancelImport', { candidateId }),
    getProjectAsset: (sessionId: string, assetId: string) =>
      once(sessionId, 'assets.get', { assetId }),
    readManuscriptAttachments: (sessionId: string, manuscriptId: string) =>
      once(sessionId, 'assets.manuscriptAttachments', { manuscriptId }),
    readAssetCatalog: (
      sessionId: string,
      input: { query?: string; deleted?: boolean; assetId?: string } = {},
    ) => once(sessionId, 'assets.catalog', input),
    listProjectAssets: (sessionId: string, input: { query?: string; deleted?: boolean } = {}) =>
      once(sessionId, 'assets.list', input),
    patchProjectAsset: (
      sessionId: string,
      input: Omit<AssetPatch, 'operationId'>,
      operationId?: string,
    ) => receipted(sessionId, 'assets.patch', { ...input }, operationId),
    linkProjectAsset: (
      sessionId: string,
      input: Omit<AssetLinkCreate, 'operationId'>,
      operationId?: string,
    ) => receipted(sessionId, 'assets.link', { ...input }, operationId),
    patchProjectAssetLink: (
      sessionId: string,
      input: Omit<AssetLinkPatch, 'operationId'>,
      operationId?: string,
    ) => receipted(sessionId, 'assets.linkPatch', { ...input }, operationId),
    unlinkProjectAsset: (
      sessionId: string,
      input: Omit<AssetLinkEdit, 'operationId'>,
      operationId?: string,
    ) => receipted(sessionId, 'assets.unlink', { ...input }, operationId),

    getMetadataLanguageUses: (
      sessionId: string,
      kind: 'project' | 'manuscript',
      input: { id: string } & Pick<MetadataUpdate['patch'], 'objectLanguages' | 'workingLanguages'>,
    ) => once(sessionId, 'metadata.languageUses', { ...input, kind }),
    getProjectLocation: (sessionId: string) => once(sessionId, 'project.location', {}),
    inspectMetadataUpdate: (
      sessionId: string,
      kind: 'project' | 'manuscript',
      input: MetadataUpdate,
    ) =>
      once(sessionId, 'units.inspectEdit', {
        operationId: input.operationId,
        kind: kind === 'project' ? 'projectMetadata' : 'manuscriptMetadata',
        payload: input,
      }),
    getLanguageRemoval: (sessionId: string, ids: string[]) =>
      once(sessionId, 'metadata.languageRemoval', { ids }),
    getProjectMetadata: (sessionId: string, id: string) =>
      once(sessionId, 'project.metadata.get', { id }),
    getManuscriptMetadata: (sessionId: string, id: string) =>
      once(sessionId, 'manuscripts.metadata.get', { id }),
    updateProjectMetadata: (
      sessionId: string,
      input: Omit<MetadataUpdate, 'operationId'>,
      operationId?: string,
    ) => receipted(sessionId, 'project.metadata.update', { ...input }, operationId),
    updateManuscriptMetadata: (
      sessionId: string,
      input: Omit<MetadataUpdate, 'operationId'>,
      operationId?: string,
    ) => receipted(sessionId, 'manuscripts.metadata.update', { ...input }, operationId),

    readHistorySummary: (sessionId: string, scopeId: HistoryScope) =>
      once(sessionId, 'history.readSummary', { scopeId }),
    getHistory: (sessionId: string, scopeId: HistoryScope) =>
      once(sessionId, 'history.state', { scopeId }),
    inspectHistoryStep: (
      sessionId: string,
      direction: 'undo' | 'redo',
      request: HistoryRequest,
      operationId: string,
    ) =>
      once(sessionId, 'units.inspectEdit', {
        kind: EDIT_KINDS[direction === 'undo' ? 'history.undo' : 'history.redo'],
        payload: { ...request },
        operationId,
      }),
    jumpHistory: (sessionId: string, request: HistoryJumpRequest, operationId: string) =>
      receipted(sessionId, 'history.jump', { ...request }, operationId),
    inspectHistoryJump: (sessionId: string, request: HistoryJumpRequest, operationId: string) =>
      once(sessionId, 'units.inspectEdit', {
        kind: 'historyJump',
        payload: { ...request },
        operationId,
      }),
    dropHistory: (sessionId: string, request: HistoryDropRequest) =>
      once(sessionId, 'history.drop', request),
    undoHistory: (sessionId: string, request: HistoryRequest, operationId?: string) =>
      receipted(sessionId, 'history.undo', { ...request }, operationId),
    redoHistory: (sessionId: string, request: HistoryRequest, operationId?: string) =>
      receipted(sessionId, 'history.redo', { ...request }, operationId),

    createMedia: (sessionId: string, input: MediaCreate) =>
      receipted(sessionId, 'media.create', { ...input }),

    createConfiguredManuscript: (
      sessionId: string,
      input: Omit<ConfiguredManuscriptInput, 'operationId' | 'encodingVersion'>,
      operationId?: string,
    ) => receipted(sessionId, 'manuscripts.createConfigured', { ...input }, operationId),
    inspectConfiguredManuscript: async (
      sessionId: string,
      input: Omit<ConfiguredManuscriptInput, 'operationId' | 'encodingVersion'>,
      operationId: string,
    ) =>
      (await once(sessionId, 'units.inspectEdit', {
        operationId,
        kind: 'createConfigured',
        payload: input,
      })) as
        | { status: 'committed'; result: ConfiguredManuscriptResult }
        | { status: 'not-submitted' | 'conflict' },
    createTextManuscript: (
      sessionId: string,
      title: Record<string, string>,
      operationId?: string,
    ) => receipted(sessionId, 'manuscripts.createText', { title }, operationId),
    createManuscript: (sessionId: string, input: ManuscriptCreate) =>
      receipted(sessionId, 'manuscripts.create', { ...input }),
    loadConversion: (sessionId: string, input: { inputLayerId: string }) =>
      once(sessionId, 'layers.conversionOptions', input),
    previewConversion: (
      sessionId: string,
      input: import('../../types/orthographyConversion').ConversionInput,
      page: number,
      locateBlocked = false,
    ) => once(sessionId, 'layers.previewConversion', { ...input, page, locateBlocked }),
    commitConversion: (
      sessionId: string,
      input: import('../../types/orthographyConversion').ConversionCommit,
      operationId: string,
    ) => once(sessionId, 'layers.convert', { ...input, operationId }),
    queryConversion: async (
      sessionId: string,
      input: import('../../types/orthographyConversion').ConversionCommit,
      operationId: string,
    ) => {
      const receipt = await once(sessionId, 'units.inspectEdit', {
        kind: 'layerConversion',
        payload: input,
        operationId,
      });
      if (receipt.status === 'conflict') throw Error('operation id conflict');
      return receipt.status === 'committed'
        ? (receipt.result as import('../../types/orthographyConversion').ConversionResult)
        : null;
    },
    createLayer: (sessionId: string, input: LayerCreate, operationId?: string) =>
      receipted(sessionId, 'layers.create', { ...input }, operationId),
    createUnit: (sessionId: string, input: UnitCreate) =>
      receipted(sessionId, 'units.create', { ...input }),
    autoSegment: (sessionId: string, input: UnitAutoSegmentInput) =>
      receipted(sessionId, 'units.autoSegment', { ...input }),
    getUnit: (sessionId: string, id: string) => once(sessionId, 'units.get', { id }),
    listManuscripts: (sessionId: string) => once(sessionId, 'manuscripts.list', {}),
    getProject: (sessionId: string) => once(sessionId, 'project.get', {}),
    getProjectOverview: (sessionId: string) => once(sessionId, 'project.overview', {}),
    previewImport: (sessionId: string, input: { grantId: string; rolesGrantId?: string }) =>
      once(sessionId, 'exchange.previewImport', {
        grantId: input.grantId,
        ...(input.rolesGrantId === undefined ? {} : { rolesGrantId: input.rolesGrantId }),
      }),
    importFile: (
      sessionId: string,
      input: {
        grantId: string;
        rolesGrantId?: string;
        configuration?: AnnotationImportFields;
        participants?: import('./annotationParticipants').ImportPeople;
      },
      operationId?: string,
    ) => receipted(sessionId, 'exchange.importFile', input, operationId),
    releaseImport: (sessionId: string, input: { grantId: string; rolesGrantId?: string }) =>
      once(sessionId, 'exchange.releaseImport', {
        grantId: input.grantId,
        ...(input.rolesGrantId === undefined ? {} : { rolesGrantId: input.rolesGrantId }),
      }),
    inspectImport: (
      sessionId: string,
      input: {
        grantId: string;
        rolesGrantId?: string;
        configuration?: AnnotationImportFields;
        participants?: import('./annotationParticipants').ImportPeople;
      },
      operationId: string,
    ) =>
      inspectImportEdit(sessionId, {
        operationId,
        kind: 'annotationImport',
        payload: input,
      }),
    exportJyt: (sessionId: string, input: { grantId: string }) =>
      once(sessionId, 'exchange.exportJyt', input),
    exportJym: (sessionId: string, input: { grantId: string }) =>
      once(sessionId, 'exchange.exportJym', input),
    exportManuscript: (sessionId: string, input: { grantId: string; manuscriptId: string }) =>
      once(sessionId, 'exchange.exportManuscript', input),
    previewManuscriptDelete: (sessionId: string, id: string) =>
      once(sessionId, 'manuscripts.previewDelete', { id }),
    deleteManuscript: (
      sessionId: string,
      id: string,
      expectedGeneration?: number,
      operationId?: string,
    ) =>
      receipted(
        sessionId,
        'manuscripts.delete',
        { id, ...(expectedGeneration === undefined ? {} : { expectedGeneration }) },
        operationId,
      ),
    inspectManuscriptDelete: (
      sessionId: string,
      id: string,
      expectedGeneration: number,
      operationId: string,
    ) =>
      once(sessionId, 'units.inspectEdit', {
        operationId,
        kind: 'manuscriptDelete',
        payload: { id, expectedGeneration },
      }),
    listDueReminders: (sessionId: string) => once(sessionId, 'deletion.listDue', {}),
    showManuscriptReminder: (sessionId: string, id: string) =>
      once(sessionId, 'manuscripts.showReminder', { id }),
    retimeManuscript: (
      sessionId: string,
      input: { manuscriptId: string; offsetMs: number; scale: number },
    ) => receipted(sessionId, 'manuscripts.retime', input),
    showRecordingReminder: (sessionId: string, id: string) =>
      once(sessionId, 'media.showReminder', { id }),
    inspectLayerCreation: (sessionId: string, input: LayerCreate, operationId: string) =>
      once(sessionId, 'units.inspectEdit', {
        operationId,
        kind: 'layerCreate',
        payload: { ...input },
      }),
    listLayers: (sessionId: string, manuscriptId: string) =>
      once(sessionId, 'layers.list', { manuscriptId }),
    listLayerLinks: (sessionId: string, manuscriptId: string) =>
      once(sessionId, 'layers.listLinks', { manuscriptId }),
    previewLayerHosts: (
      sessionId: string,
      input: {
        layerId: string;
        hostLayerIds: string[];
        preferredHostLayerId: string;
        linkType: 'direct' | 'free' | 'literal' | 'pedagogical';
      },
    ) => once(sessionId, 'layers.previewHosts', input),
    setLayerHosts: (
      sessionId: string,
      input: {
        layerId: string;
        hostLayerIds: string[];
        preferredHostLayerId: string;
        linkType: 'direct' | 'free' | 'literal' | 'pedagogical';
        append?: boolean;
      },
    ) => receipted(sessionId, 'layers.setHosts', input),
    clearLayerHosts: (sessionId: string, input: { layerId: string; sortOrder: number }) =>
      receipted(sessionId, 'layers.clearHosts', input),
    placeLayer: (
      sessionId: string,
      input: { layerId: string; hostLayerId?: string; beforeId?: string },
    ) => receipted(sessionId, 'layers.place', input),
    renameLayer: (sessionId: string, input: { id: string; name: Record<string, string> }) =>
      receipted(sessionId, 'layers.rename', input),
    setLayerHeight: (sessionId: string, input: { id: string; laneHeight: number }) =>
      receipted(sessionId, 'layers.setHeight', input),
    setLayerStyle: (
      sessionId: string,
      input: {
        id: string;
        orthographyId: string | null;
        displayFont: string | null;
        displayFontSize: number | null;
        displayBold: boolean;
        displayItalic: boolean;
        reset?: boolean;
      },
    ) => receipted(sessionId, 'layers.setStyle', input),
    moveLayer: (sessionId: string, input: { id: string; direction: 'up' | 'down' }) =>
      receipted(sessionId, 'layers.move', input),
    deleteLayer: (
      sessionId: string,
      input: { id: string; mode: 'soft' | 'migrate' | 'purge'; targetLayerId?: string },
    ) => receipted(sessionId, 'layers.delete', input),
    listDeletedLayers: (sessionId: string) => once(sessionId, 'layers.listDeleted', {}),
    restoreLayer: (sessionId: string, id: string, defaultConflict?: LayerDefaultRestore) =>
      receipted(sessionId, 'layers.restore', {
        id,
        ...(defaultConflict ? { defaultConflict } : {}),
      }),
    listUnits: (sessionId: string, layerId: string) => once(sessionId, 'units.list', { layerId }),
    queryCorpus: (
      sessionId: string,
      input: {
        manuscriptId?: string;
        text?: string;
        form?: string;
        gloss?: string;
        pos?: string;
        lexemeId?: string;
        senseId?: string;
        limit: number;
        cursor?: CorpusQueryCursor;
      },
    ) => once(sessionId, 'corpus.query', input),
    previewUnitViewEdit: (
      sessionId: string,
      input: { method: string; input: Record<string, unknown>; scope: UnitViewScope },
    ) => once(sessionId, 'units.previewViewEdit', input),
    setUnitSkipProcessing: (sessionId: string, input: { unitId: string; skip: boolean }) =>
      receipted(sessionId, 'units.setSkipProcessing', input),
    setManyUnitSkipProcessing: (sessionId: string, input: { unitIds: string[]; skip: boolean }) =>
      receipted(sessionId, 'units.setManySkipProcessing', input),
    updateUnitText: (
      sessionId: string,
      input: {
        unitId: string;
        textLayerId?: string;
        text: string;
        operationId?: string;
        groupId?: string;
        draftBasis?: TextDraftBasis;
        replacement?: import('./textLanguageRanges').TextReplacement;
        resolveDraft?: { baseBody: string; currentBody: string; rawInput: string };
      },
    ) => once(sessionId, 'units.updateText', input),
    readTextLanguages: (sessionId: string, unitId: string, textLayerId: string) =>
      once(sessionId, 'units.language.get', { unitId, textLayerId }),
    markTextLanguage: (
      sessionId: string,
      input: Omit<ReturnType<DesktopOperations['units.language.mark']['check']>, 'operationId'> & {
        operationId?: string;
      },
    ) => receipted(sessionId, 'units.language.mark', input, input.operationId),
    prepareTextEdit: (sessionId: string, unitId: string, textLayerId?: string) =>
      once(sessionId, 'units.prepareTextEdit', layerScoped(unitId, textLayerId)),
    readTextDraft: (sessionId: string, unitId: string, textLayerId?: string) =>
      once(sessionId, 'units.readTextDraft', layerScoped(unitId, textLayerId)),
    inspectTextSave: (
      sessionId: string,
      input: {
        operationId: string;
        unitId: string;
        textLayerId?: string;
        text: string;
        draftBasis?: TextDraftBasis;
        replacement?: import('./textLanguageRanges').TextReplacement;
      },
    ) => once(sessionId, 'units.inspectTextSave', input),
    putTextDraft: (
      sessionId: string,
      input: UnitTextBasis & { unitId: string; textLayerId?: string; rawInput: string },
    ) => once(sessionId, 'units.putTextDraft', input),
    discardTextDraft: (sessionId: string, unitId: string, textLayerId?: string) =>
      once(sessionId, 'units.discardTextDraft', layerScoped(unitId, textLayerId)),
    undoUnitText: (sessionId: string) => once(sessionId, 'units.undoText', {}),
    undoStep: (sessionId: string, manuscriptId?: string) =>
      receipted(sessionId, 'units.undo', manuscriptId === undefined ? {} : { manuscriptId }),
    redoStep: (sessionId: string, manuscriptId?: string) =>
      receipted(sessionId, 'units.redo', manuscriptId === undefined ? {} : { manuscriptId }),
    runHistoryStep: (
      sessionId: string,
      action: 'undo' | 'redo',
      manuscriptId: string | null,
      operationId?: string,
    ) =>
      receipted(
        sessionId,
        action === 'undo' ? 'units.undo' : 'units.redo',
        {
          reportStale: true,
          ...(manuscriptId === null ? {} : { manuscriptId }),
        },
        operationId,
      ),
    inspectManuscriptStep: (
      sessionId: string,
      action: 'undo' | 'redo',
      manuscriptId: string,
      operationId: string,
    ) =>
      once(sessionId, 'units.inspectEdit', {
        kind: EDIT_KINDS[action === 'undo' ? 'units.undo' : 'units.redo'],
        payload: { reportStale: true, manuscriptId },
        operationId,
      }),
    saveAndNext: (sessionId: string, input: UnitNextInput, operationId?: string) =>
      receipted(sessionId, 'units.saveAndNext', { ...input }, operationId),
    previewUntimedInsert: (
      sessionId: string,
      input: Omit<UntimedCreateInput, 'texts' | 'baseline'>,
    ) => once(sessionId, 'units.untimedInsertPreview', input),
    createUntimedUnits: (sessionId: string, input: UntimedCreateInput, operationId?: string) =>
      receipted(sessionId, 'units.createUntimed', { ...input }, operationId),
    previewClearAlignment: (sessionId: string, unitId: string) =>
      once(sessionId, 'units.clearAlignmentPreview', { unitId }),
    clearUnitAlignment: (
      sessionId: string,
      input: { unitId: string; baseline: string },
      operationId?: string,
    ) => receipted(sessionId, 'units.clearAlignment', { ...input }, operationId),
    assignUnitTime: (
      sessionId: string,
      input: { unitId: string; startMs: number; endMs: number },
      operationId?: string,
    ) => receipted(sessionId, 'units.assignTime', { ...input }, operationId),
    previewAttachMedia: (
      sessionId: string,
      id: string,
      assetId: string,
      intent?: 'sameRecordingVersion',
    ) =>
      once(sessionId, 'manuscripts.attachMediaPreview', {
        id,
        assetId,
        ...(intent === undefined ? {} : { intent }),
      }),
    readSourceAlignment: (sessionId: string, manuscriptId: string) =>
      once(sessionId, 'manuscripts.readSourceAlignment', { manuscriptId }),
    beginSourceAlignment: (
      sessionId: string,
      input: { manuscriptId: string; assetId: string; expectedLifecycle: number },
      operationId?: string,
    ) => receipted(sessionId, 'manuscripts.beginSourceAlignment', { ...input }, operationId),
    saveSourceAlignment: (
      sessionId: string,
      input: {
        manuscriptId: string;
        alignmentId: string;
        offsetMs: number;
        expectedRevision: number;
      },
      operationId?: string,
    ) => receipted(sessionId, 'manuscripts.saveSourceAlignment', { ...input }, operationId),
    cancelSourceAlignment: (
      sessionId: string,
      input: { manuscriptId: string; alignmentId: string; expectedRevision: number },
      operationId?: string,
    ) => receipted(sessionId, 'manuscripts.cancelSourceAlignment', { ...input }, operationId),
    previewSourceAlignmentCompletion: (
      sessionId: string,
      input: {
        manuscriptId: string;
        alignmentId: string;
        expectedRevision: number;
        excludedUntimedIds?: string[];
      },
    ) => once(sessionId, 'manuscripts.previewSourceAlignmentCompletion', input),
    completeSourceAlignment: (
      sessionId: string,
      input: {
        manuscriptId: string;
        alignmentId: string;
        expectedRevision: number;
        excludedUntimedIds?: string[];
        confirmedDigest?: string;
        backup?:
          | { state: 'not-required' }
          | { state: 'verified'; operationId: string; previewDigest: string; backupId: string }
          | {
              state: 'waived';
              operationId: string;
              previewDigest: string;
              attemptId: string;
              failureDigest: string;
            };
      },
      operationId?: string,
    ) => receipted(sessionId, 'manuscripts.completeSourceAlignment', { ...input }, operationId),
    clearUnitSourceRangeReview: (
      sessionId: string,
      input: { unitId: string },
      operationId?: string,
    ) => receipted(sessionId, 'units.clearSourceRangeReview', { ...input }, operationId),
    attachManuscriptMedia: (
      sessionId: string,
      input: {
        id: string;
        assetId: string;
        baseline: string;
        intent?: 'sameRecordingVersion';
        confirmed?: boolean;
      },
      operationId?: string,
    ) => receipted(sessionId, 'manuscripts.attachMedia', { ...input }, operationId),
    previewDetachMedia: (sessionId: string, id: string) =>
      once(sessionId, 'manuscripts.detachMediaPreview', { id }),
    detachManuscriptMedia: (
      sessionId: string,
      id: string,
      baseline?: string,
      operationId?: string,
    ) =>
      receipted(
        sessionId,
        'manuscripts.detachMedia',
        {
          id,
          ...(baseline === undefined ? {} : { baseline }),
        },
        operationId,
      ),
    updateLayerMetadata: (sessionId: string, input: LayerMetadataUpdate) =>
      receipted(sessionId, 'layers.metadata.update', { ...input }, input.operationId),
    splitUnit: (
      sessionId: string,
      input: {
        rightFieldValues?: Record<string, Record<string, unknown>>;
        recipientSide?: 'left' | 'right' | 'both';
        recordChoices?: SplitRecordChoice[];
        clearAlignment?: boolean;
        childSplitIndex?: number;
        baseline?: string;
        formalCuts?: { layerId: string; cutIndex: number }[];
        unitId: string;
        time?: number;
        textLayerId?: string;
        cutIndex?: number;
        rawInput?: string;
      },
      operationId?: string,
    ) => receipted(sessionId, 'units.split', { ...input }, operationId),
    editUnitNotes: (sessionId: string, input: UnitNotesInput) =>
      receipted(sessionId, 'notes.editUnits', { ...input }, input.operationId),
    updateUnitRecord: (sessionId: string, input: import('./unitRecords').UnitRecordUpdate) =>
      receipted(sessionId, 'units.record.update', { ...input }, input.operationId),
    setUnitCertainty: (
      sessionId: string,
      input: {
        unitIds: string[];
        textLayerId: string;
        value: 'not_understood' | 'uncertain' | 'certain' | null;
      },
    ) => receipted(sessionId, 'units.setCertainty', input),
    mergeUnits: (
      sessionId: string,
      input: {
        recipientSource?: string;
        recordChoices?: MergeRecordChoice[];
        operationId?: string;
        unitIds?: string[];
        keepId: string;
        removeId: string;
        separator?: string;
        discardAudioIds?: string[];
        baseline?: string;
        textOverrides?: { layerId: string; text: string }[];
        textLayerId?: string;
        keepText?: string;
        removeText?: string;
      },
    ) => receipted(sessionId, 'units.merge', { ...input }, input.operationId),
    updateBoundary: (sessionId: string, input: { leftId: string; rightId: string; time: number }) =>
      once(sessionId, 'units.updateBoundary', input),
    previewUnitFrameEdges: (sessionId: string, unitId: string, time: number) =>
      once(sessionId, 'units.previewFrameEdges', { unitId, time }),
    moveUnitEdge: (
      sessionId: string,
      input: { unitId: string; edge: 'start' | 'end'; time: number },
      operationId?: string,
    ) => receipted(sessionId, 'units.moveEdge', { ...input }, operationId),
    moveSharedBoundary: (
      sessionId: string,
      input: { leftId: string; rightId: string; time: number },
    ) => receipted(sessionId, 'units.moveSharedBoundary', { ...input }),
    moveUnit: (sessionId: string, input: { unitId: string; delta: number }) =>
      receipted(sessionId, 'units.moveUnit', { ...input }),
    previewUnitDelete: (sessionId: string, unitId: string, textLayerId?: string) =>
      once(sessionId, 'units.deletePreview', {
        unitId,
        ...(textLayerId === undefined ? {} : { textLayerId }),
      }),
    previewUnitsDelete: (sessionId: string, unitIds: string[], textLayerId?: string) =>
      once(sessionId, 'units.deleteManyPreview', {
        unitIds,
        ...(textLayerId === undefined ? {} : { textLayerId }),
      }),
    deleteUnit: (
      sessionId: string,
      unitId: string,
      clear?: { textLayerId: string; fingerprint: string },
    ) => receipted(sessionId, 'units.delete', { unitId, ...clear }),
    deleteUnits: (
      sessionId: string,
      unitIds: string[],
      clear?: { textLayerId: string; fingerprint: string },
    ) => receipted(sessionId, 'units.deleteMany', { unitIds, ...clear }),
    readTimeDraft: (sessionId: string, unitId: string) =>
      once(sessionId, 'units.readTimeDraft', { unitId }),
    putTimeDraft: (
      sessionId: string,
      input: {
        unitId: string;
        edge: 'start' | 'end';
        rawInput: string;
        baseMs: number;
        issue: string | null;
      },
    ) => once(sessionId, 'units.putTimeDraft', input),
    discardTimeDraft: (sessionId: string, unitId: string, edge?: 'start' | 'end') =>
      once(sessionId, 'units.discardTimeDraft', edge === undefined ? { unitId } : { unitId, edge }),
    createCustomFieldDefinition: (sessionId: string, input: unknown) =>
      receipted(sessionId, 'customFields.createDefinition', editPayload(input)),
    updateCustomFieldDefinition: (sessionId: string, input: unknown) =>
      receipted(sessionId, 'customFields.updateDefinition', editPayload(input)),
    addCustomFieldOption: (sessionId: string, input: unknown) =>
      receipted(sessionId, 'customFields.addOption', editPayload(input)),
    updateCustomFieldOptionLabel: (sessionId: string, input: unknown) =>
      receipted(sessionId, 'customFields.updateOptionLabel', editPayload(input)),
    importCustomFieldDefinition: (sessionId: string, input: unknown) =>
      receipted(sessionId, 'customFields.importDefinition', editPayload(input)),
    previewUnitValue: (sessionId: string, input: unknown) =>
      once(sessionId, 'customFields.previewUnitValue', input),
    setUnitValue: (sessionId: string, input: unknown) =>
      receipted(sessionId, 'customFields.setUnitValue', editPayload(input)),
    removeUnitValue: (sessionId: string, input: unknown) =>
      receipted(sessionId, 'customFields.removeUnitValue', editPayload(input)),
    missingUnitFields: (sessionId: string, unitId: string) =>
      once(sessionId, 'customFields.missingUnitFields', { unitId }),
    previewFieldValue: (sessionId: string, input: unknown) =>
      once(sessionId, 'customFields.previewValue', input),
    setFieldValue: (sessionId: string, input: unknown) =>
      receipted(sessionId, 'customFields.setValue', editPayload(input)),
    removeFieldValue: (sessionId: string, input: unknown) =>
      receipted(sessionId, 'customFields.removeValue', editPayload(input)),
    missingFields: (sessionId: string, targetType: string, targetId: string, lexemeId?: string) =>
      once(sessionId, 'customFields.missingFields', {
        targetType,
        targetId,
        ...(lexemeId === undefined ? {} : { lexemeId }),
      }),
    searchCustomReferences: (sessionId: string, input: CustomReferenceSearch) =>
      once(sessionId, 'customFields.searchReferences', input),
    listCustomFieldDefinitions: (sessionId: string) =>
      once(sessionId, 'customFields.listDefinitions', {}),
    listLexemeLinks: (sessionId: string) => once(sessionId, 'references.listLinks', {}),
    locateFieldValues: (sessionId: string, definitionId: string) =>
      once(sessionId, 'customFields.locateValues', { definitionId }),
    previewCustomFieldMigration: (sessionId: string, definitionId: string) =>
      once(sessionId, 'customFields.previewMigration', {
        definitionId,
      }),
    migrateCustomFieldDefinition: (sessionId: string, input: unknown) =>
      receipted(sessionId, 'customFields.migrateDefinition', editPayload(input)),
    previewCustomFieldPurge: (sessionId: string, definitionId: string) =>
      once(sessionId, 'customFields.previewPurge', { definitionId }),
    purgeCustomFieldDefinition: (sessionId: string, input: unknown) =>
      once(sessionId, 'customFields.purgeDefinition', input),
    ensureProjectDefinition: (
      sessionId: string,
      input: LanguageRegistration,
      operationId?: string,
    ) => receipted(sessionId, 'catalog.ensureProjectDefinition', { ...input }, operationId),
    getLanguage: (sessionId: string, id: string) => once(sessionId, 'catalog.getLanguage', { id }),
    createOrthography: (sessionId: string, input: OrthographyCreate, operationId?: string) =>
      receipted(sessionId, 'orthographies.create', { ...input }, operationId),
    createBridge: (sessionId: string, input: BridgeCreate, operationId?: string) =>
      receipted(sessionId, 'bridges.create', { ...input }, operationId),
    getBridge: (sessionId: string, id: string) => once(sessionId, 'bridges.get', { id }),
    listLanguages: (sessionId: string) => once(sessionId, 'catalog.listLanguages', {}),
    updateLanguage: (
      sessionId: string,
      input:
        import('./languageProfile').LanguageEdit | { id: string; locale: string; value: string },
      operationId?: string,
    ) => receipted(sessionId, 'catalog.updateLanguage', { ...input }, operationId),
    listOrthographies: (sessionId: string, languageId: string) =>
      once(sessionId, 'orthographies.list', { languageId }),
    updateOrthography: (
      sessionId: string,
      input: import('./orthographyProfile').SchemeUpdate,
      operationId?: string,
    ) => receipted(sessionId, 'orthographies.update', { ...input }, operationId),
    listBridges: (sessionId: string) => once(sessionId, 'bridges.list', {}),
    updateBridge: (sessionId: string, input: BridgeUpdate, operationId?: string) =>
      receipted(sessionId, 'bridges.update', { ...input }, operationId),
    createSpeaker: (sessionId: string, input: { name: string | null; code?: string }) =>
      receipted(sessionId, 'speakers.create', input),
    createAndAssignSpeaker: (
      sessionId: string,
      input: { name: string; unitIds: string[]; assignmentBasis: string; operationId?: string },
    ) => receipted(sessionId, 'speakers.createAndAssign', input, input.operationId),
    readFieldworkBatch: (sessionId: string, input: BatchSelection) =>
      once(sessionId, 'fieldwork.read', input),
    editFieldworkBatch: (sessionId: string, input: BatchInput) =>
      receipted(sessionId, 'fieldwork.batch', structuredClone(input), input.operationId),
    inspectFieldworkBatch: (sessionId: string, input: BatchInput) =>
      once(sessionId, 'units.inspectEdit', {
        kind: 'fieldworkBatch',
        operationId: input.operationId,
        payload: input,
      }),
    materialTerms: {
      remove: (
        sessionId: string,
        input: { id: string; expectedRevision: number },
        operationId?: string,
      ) => receipted(sessionId, 'materialTerms.remove', input, operationId),
    },
    materialOptions: (sessionId: string, target: MaterialTarget) =>
      once(sessionId, 'material.options', { ...target }),
    participantDirectory: (sessionId: string) => once(sessionId, 'participants.directory', {}),
    participantDetail: (sessionId: string, id: string | null) =>
      once(sessionId, 'participants.detail', { id }),
    saveParticipant: (sessionId: string, input: ParticipantSave) =>
      receipted(sessionId, 'participants.save', input, input.operationId),
    inspectParticipant: (sessionId: string, input: ParticipantSave) =>
      once(sessionId, 'units.inspectEdit', {
        kind: 'participantSave',
        operationId: input.operationId,
        payload: input,
      }),
    listSpeakers: (sessionId: string) => once(sessionId, 'speakers.list', {}),
    assignSpeaker: (
      sessionId: string,
      input: import('../../desktop/speakerAssignmentBasis').AssignmentChange & {
        unitIds: string[];
        assignmentBasis: string;
      },
      operationId?: string,
    ) => receipted(sessionId, 'speakers.assign', input, operationId),
    clearSpeaker: (
      sessionId: string,
      input: { unitIds: string[]; assignmentBasis: string },
      operationId?: string,
    ) => receipted(sessionId, 'speakers.clear', input, operationId),
    inspectSpeakerEdit: (
      sessionId: string,
      input: {
        operationId: string;
        kind: 'assign' | 'clearSpeaker';
        payload: { unitIds: string[]; assignmentBasis: string };
      },
    ) => once(sessionId, 'units.inspectEdit', input),
    listLaneLocks: (sessionId: string, manuscriptId: string) =>
      once(sessionId, 'layers.listLaneLocks', { manuscriptId }),
    replaceLaneLocks: (
      sessionId: string,
      input: { layerId: string; locks: { speakerId: string; laneIndex: number }[] },
    ) => receipted(sessionId, 'layers.replaceLaneLocks', input),
    clearLaneLocks: (sessionId: string, input: { layerId: string; speakerIds: string[] }) =>
      receipted(sessionId, 'layers.clearLaneLocks', input),
    patchSpeaker: (sessionId: string, input: unknown) => once(sessionId, 'speakers.patch', input),
    saveLexemeEntry: (sessionId: string, input: LexemeSave) =>
      receipted(sessionId, 'lexicon.saveEntry', { ...input }),
    getLexemeEntry: (sessionId: string, id: string) => once(sessionId, 'lexicon.getEntry', { id }),
    linkSense: (sessionId: string, input: LexemeLinkWrite & { lexemeId: string }) =>
      receipted(sessionId, 'lexicon.linkSense', { ...input }),
    removeSense: (sessionId: string, input: { lexemeId: string; senseId: string }) =>
      receipted(sessionId, 'lexicon.removeSense', { ...input }),
    listLinkCandidates: (sessionId: string) => once(sessionId, 'lexicon.listLinkCandidates', {}),
    matchLexemeLink: (sessionId: string, query: string) =>
      once(sessionId, 'lexicon.matchLink', { query }),
    listTokenLinks: (sessionId: string, unitId: string) =>
      once(sessionId, 'lexicon.listTokenLinks', { unitId }),
    replaceTokenLink: (
      sessionId: string,
      input: { tokenId: string; lexemeId: string; senseId: string },
    ) => receipted(sessionId, 'lexicon.replaceTokenLink', { ...input }),
    createLinkedLexeme: (
      sessionId: string,
      input: { targetId: string; headword: string; translation: string },
    ) => receipted(sessionId, 'lexicon.createLinkedEntry', { ...input }),
    clearTokenLink: (sessionId: string, tokenId: string) =>
      receipted(sessionId, 'lexicon.clearTokenLink', { tokenId }),
    createNote: (sessionId: string, input: ContentNoteWrite) =>
      receipted(sessionId, 'notes.create', { ...input }),
    updateNote: (
      sessionId: string,
      input: {
        id: string;
        content?: Record<string, string>;
        category?: ContentNoteWrite['category'];
      },
    ) => receipted(sessionId, 'notes.update', { ...input }),
    deleteNote: (sessionId: string, id: string) => receipted(sessionId, 'notes.delete', { id }),
    listNotes: (sessionId: string, input: ContentNoteQuery = {}) =>
      once(sessionId, 'notes.list', input),
    saveLexemeNote: (
      sessionId: string,
      input: {
        lexemeId: string;
        id?: string;
        senseId?: string;
        content: Record<string, string>;
        category?: ContentNoteWrite['category'];
        provenance?: unknown | null;
      },
    ) => receipted(sessionId, 'notes.saveLexeme', { ...input }),
    listLexemeNotes: (sessionId: string, lexemeId: string) =>
      once(sessionId, 'notes.listLexeme', { lexemeId }),
    createPoint: (sessionId: string, input: PointCreate) =>
      receipted(sessionId, 'points.create', { ...input }),
    updatePointLabel: (sessionId: string, input: PointLabelUpdate) =>
      receipted(sessionId, 'points.updateLabel', { ...input }),
    movePoint: (sessionId: string, input: PointMove) =>
      receipted(sessionId, 'points.move', { ...input }),
    deletePoint: (sessionId: string, id: string) => receipted(sessionId, 'points.delete', { id }),
    getPoint: (sessionId: string, id: string) => once(sessionId, 'points.get', { id }),
    listPoints: (sessionId: string, input: PointQuery) => once(sessionId, 'points.list', input),
    applyAnalysis: (
      sessionId: string,
      input: {
        unitId: string;
        expected: {
          manuscriptGeneration: number;
          analysisGeneration: number;
          graphFingerprint: string;
        };
        changes: unknown[];
      },
    ) => receipted(sessionId, 'analysis.apply', input),
    importAnalysis: (
      sessionId: string,
      input: {
        unitId: string;
        expected: AnalysisCredentials;
        nodes?: unknown[];
        relations?: unknown[];
        removeNodes?: string[];
        removeRelations?: string[];
      },
    ) => receipted(sessionId, 'analysis.import', input),
    readAnalysisState: (sessionId: string, unitId: string) =>
      once(sessionId, 'analysis.readState', { unitId }),
    listCandidates: (sessionId: string, unitId: string) =>
      once(sessionId, 'analysis.listCandidates', { unitId }),
    listWords: (sessionId: string, unitId: string) =>
      once(sessionId, 'analysis.listWords', { unitId }),
    segmentWords: (sessionId: string, unitId: string) =>
      receipted(sessionId, 'analysis.segmentWords', { unitId }),
    listMorphemes: (sessionId: string, unitId: string) =>
      once(sessionId, 'analysis.listMorphemes', {
        unitId,
      }),
    segmentMorphemes: (sessionId: string, unitId: string) =>
      receipted(sessionId, 'analysis.segmentMorphemes', { unitId }),
    submitAnalysis: (
      sessionId: string,
      input: {
        unitId: string;
        graph: unknown;
        expected: AnalysisCredentials;
        definitionRevisions: { definitionId: string; revision: number }[];
      },
    ) => once(sessionId, 'analysis.submit', input),
    acceptAnalysis: (
      sessionId: string,
      input: { candidateId: string; expected: AnalysisCredentials },
    ) => receipted(sessionId, 'analysis.accept', input),
    restoreAnalysis: (
      sessionId: string,
      input: { candidateId: string; expected: AnalysisCredentials; conversions?: unknown[] },
    ) => receipted(sessionId, 'analysis.restore', input),
    splitAnalysisNode: (
      sessionId: string,
      input: {
        unitId: string;
        nodeId: string;
        into: [unknown, unknown];
        expected: AnalysisCredentials;
      },
    ) => receipted(sessionId, 'analysis.split', input),
    mergeAnalysisNodes: (
      sessionId: string,
      input: {
        unitId: string;
        nodeIds: [string, string];
        into: unknown;
        expected: AnalysisCredentials;
      },
    ) => receipted(sessionId, 'analysis.merge', input),
    createConversation: (
      sessionId: string,
      title: string,
      fieldValues?: ConversationCreate['fieldValues'],
    ) =>
      receipted(sessionId, 'conversations.create', {
        title,
        ...(fieldValues === undefined ? {} : { fieldValues }),
      }),
    listConversations: (sessionId: string) => once(sessionId, 'conversations.list', {}),
    appendMessage: (sessionId: string, input: MessageAppend) =>
      receipted(sessionId, 'messages.append', { ...input }),
    listMessages: (sessionId: string, conversationId: string) =>
      once(sessionId, 'messages.list', { conversationId }),
    patchConversation: (
      sessionId: string,
      input: {
        operationId: string;
        id: string;
        title: { expectedRevision: number; value: string };
      },
    ) => once(sessionId, 'conversations.patch', input),
    reopen: async (sessionId: string) =>
      (await bridge.desktopCall(sessionId, 'reopen', {})) as { reopened: true },
    createSource: (sessionId: string, input: SourceCreate) =>
      input.mediaId === ''
        ? Promise.reject(new Error('desktop call mediaId must be a string'))
        : receipted(sessionId, 'sources.create', { ...input }),
    patchSource: (sessionId: string, input: SourcePatch) => once(sessionId, 'sources.patch', input),
    redeliverSource: (sessionId: string, operationId: string) =>
      once(sessionId, 'sources.redeliver', { operationId }),
    purgeManuscript: (sessionId: string, id: string) =>
      once(sessionId, 'manuscripts.purge', { id }),
    finishMediaCleanup: (sessionId: string, id: string, operationId: string) =>
      once(sessionId, 'media.finishCleanup', { id, operationId }),
    listDeletedManuscripts: (sessionId: string) => once(sessionId, 'manuscripts.listDeleted', {}),
    listDeletedMedia: (sessionId: string) => once(sessionId, 'media.listDeleted', {}),
    restoreManuscript: (sessionId: string, id: string) =>
      receipted(sessionId, 'manuscripts.restore', { id }),
    listMedia: (sessionId: string) => once(sessionId, 'media.list', {}),
    reregisterMedia: (sessionId: string, input: { relpath: string; duration: number }) =>
      receipted(sessionId, 'media.reregister', { ...input }),
    restoreRegisteredMedia: (sessionId: string, id: string) =>
      receipted(sessionId, 'media.restoreRegistered', { id }),
    readModelRunAcceptance: (sessionId: string, operationId: string) =>
      once(sessionId, 'modelRuns.readAcceptance', { operationId }),
    abandonModelRun: (sessionId: string, runId: string) =>
      once(sessionId, 'modelRuns.abandon', { runId }),
    listAcceptableRuns: (sessionId: string, manuscriptId: string) =>
      once(sessionId, 'modelRuns.listAcceptable', { manuscriptId }),
    previewModelRun: (
      sessionId: string,
      input: { runId: string; candidates: PreviewCandidateInput[] },
    ) => once(sessionId, 'modelRuns.preview', input),
    acceptModelRun: (
      sessionId: string,
      input: {
        operationId: string;
        runId: string;
        chunkIndex: number;
        segmentIndex: number;
        mediaStart: number;
        mediaEnd: number;
        targetFingerprint: string;
        text: string;
      },
    ) => once(sessionId, 'modelRuns.accept', input),
    listAttachments: (sessionId: string, lexemeId: string) =>
      once(sessionId, 'attachments.list', { lexemeId }),
    readAttachment: (sessionId: string, linkId: string) =>
      once(sessionId, 'attachments.read', { linkId }),
    finishAttachmentCleanup: (sessionId: string, fileId: string) =>
      once(sessionId, 'attachments.finishCleanup', { fileId }),
    publishAttachment: (
      sessionId: string,
      input: {
        lexemeId: string;
        displayName: string;
        kind: 'image' | 'audio' | 'document';
        mimeType: string;
        bytes: Uint8Array;
        operationId: string;
      },
    ) => receipted(sessionId, 'attachments.publish', input, input.operationId),
    removeAttachmentLink: (
      sessionId: string,
      linkId: string,
      expected: { assetExpectedRevision: number; linkExpectedRevision: number },
    ) => receipted(sessionId, 'attachments.removeLink', { linkId, ...expected }),
  };
}

function layerScoped(
  unitId: string,
  textLayerId?: string,
): { unitId: string; textLayerId?: string } {
  return textLayerId === undefined ? { unitId } : { unitId, textLayerId };
}
