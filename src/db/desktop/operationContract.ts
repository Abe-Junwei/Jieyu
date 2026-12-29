import type { ImportTicket, ImportMethod, OutcomeRequest, ImportOutcome } from './importOutcome';
import type { BatchSelection, BatchInput, BatchRead, BatchResult } from './fieldworkBatchTypes';
import type { MaterialOptions, MaterialTarget } from './materialTypes';
import type { ParticipantRow, ParticipantDetail, ParticipantSave } from './participantTypes';
import type {
  AssignmentChange,
  AssignmentUnit,
  RecipientSelection,
} from '../../desktop/speakerAssignmentBasis';
import type { LanguageRemoval } from './languageRemoval';
import type { LanguageEdit } from './languageProfile';
import type { TextLanguageState } from './textLanguageWrite';
import type { UnitFormEdit } from './unitFormEdits';
import type { LayerDefaultRestore } from './layerStructure';
import type {
  LayerMetadataPatch,
  LayerMetadataUpdate,
  LayerMetadataView,
  previewLayerMetadata,
} from './layerMetadata';
import type {
  MergeRecordChoice,
  MergeRecordConflict,
  SplitRecordChoice,
} from './unitRecordTransforms';
import type {
  UnitRecord,
  UnitRecordTarget,
  UnitRecordUpdate,
  UnitRecordValues,
} from './unitRecords';

import type {
  AssetTargetSearch,
  searchAssetTargets,
  readAssetUses,
} from './projectAssetAssociations';
import type { AssetPurgeResult, previewAssetPurge } from './projectAssetPurge';
import type { AssetLifecycleEdit, previewAssetDeletion } from './projectAssetLifecycle';
import type { AssetReconnect } from './projectAssetReconnect';
import type {
  AssetContentInfo,
  AssetCatalogItem,
  readManuscriptAttachments,
} from './projectAssetContent';
import type { previewProjectAsset } from './projectAssetPreviews';
import type { AssetImport } from './projectAssetImport';
import type { AssetCandidateView } from './projectAssetCandidates';
import type {
  AssetSnapshot,
  ProjectAssetRow,
  AssetPatch,
  AssetLinkCreate,
  AssetLinkEdit,
  AssetLinkPatch,
} from './projectAssets';
import * as inputChecks from './desktopInputChecks';
import type { CustomReferencePage, CustomReferenceSearch } from './customFieldReferences';
import type { AnnotationImportFields } from './annotationImportConfiguration';
import type { UnitTextBasis } from './unitTextIdentity';
import type { UnitTextDraft } from './textSave';
import type { TextDraftBasis } from './textSave';
import type { ManuscriptPreviewInput, previewManuscriptName } from './manuscriptNaming';
import type { NamingPreset, PresetEdit } from './namingPresets';
import type {
  previewPresetImport,
  PresetPreviewInput,
  previewFileImport,
  FilePreviewInput,
} from './namingPresetImport';
import type { MetadataUpdate } from './projectMetadata';
import type { LanguageDisplay, LanguageDisplayMode } from '../../desktop/languageDisplay';
import type { MetadataSnapshot, MetadataLanguageUse } from './metadataSnapshot';
import type { readHistorySummary, HistoryJumpRequest } from './historyJump';
import type { HistoryRequest, HistoryScope, historyState } from './sessionHistory';
import type { replaySessionHistory, jumpHistory, HistoryDropRequest } from './historyCommands';
import type {
  ConfiguredProjectInput,
  ConfiguredManuscriptInput,
  ConfiguredManuscriptResult,
} from './projectCreation';
import type { ProjectOverview } from './projectOverview';
import type { CreationLanguages, InlineLanguage, LanguageSelection } from './projectLanguages';
import type { UnitAutoSegmentInput } from './unitAutoSegment';
import type { UnitNextInput } from './unitNext';
import type { previewAttachMedia } from './manuscriptMedia';
import type { UntimedCreateInput, untimedInsertPreview } from './unitUntimedCreate';
import type { UnitReorderInput } from './unitReorder';
import type { clearAlignmentPreview } from './unitAlignment';
import type { DetachMediaPreview } from './manuscriptMedia';
import type { UnitNotesInput } from './unitNotes';
import type { SplitTextPreview, FormalCut } from './unitSplitTextPlan';
// Renderer-safe: type imports and pure checks only. Handlers stay in the main process.
import type {
  AttachmentKind,
  AttachmentBytes,
  AttachmentCleanup,
  AttachmentLinkRemoval,
  AttachmentLinkView,
  AttachmentPublication,
  AttachmentPublish,
} from './attachments';
import type { CustomFieldMigrationPreview } from './customFieldMigration';
import type { CustomFieldPurgePreview } from './customFieldPurge';
import type {
  CustomFieldDefinition,
  CustomFieldHostPreview,
  CustomFieldHostValue,
  CustomFieldLocation,
  CustomFieldPreview,
  CustomFieldUnitValue,
} from './customFields';
import type {
  BridgeCreate,
  BridgeUpdate,
  LanguageEnsure,
  LanguageRegistration,
  OrthographyCreate,
  ProjectBridge,
  ProjectLanguage,
  ProjectOrthography,
} from './catalog';
import type { LexemeLinkCandidate, TokenLexemeLink } from './lexemeLink';
import type { JieyuAnchoredNote } from '../dmlexTypes';
import type { LexemeLinkWrite, LexemeSave, ProjectLexeme, ProjectLexemeLink } from './lexicon';
import type {
  ContentNote,
  ContentNoteAnchor,
  ContentNoteCategory,
  ContentNoteQuery,
  ContentNoteRevision,
  ContentNoteWrite,
} from './notes';
import type { CorpusQuery, CorpusQueryCursor, CorpusQueryPage } from './corpusQuery';
import type { EditInspection, EditReceiptKind } from './editReceipts';
import type { LayerHostsClear, LayerHostsPreview, LayerHostsSet, LayerPlace } from './layerHosts';
import type {
  DeletedLayer,
  LayerDelete,
  LayerHeight,
  LayerMove,
  LayerRename,
  LayerStyle,
} from './layerStructure';
import type { Layer, LayerCreate, LayerHostInput, LayerLink, LayerLinkType } from './layers';
import type {
  AcceptableRun,
  ModelRun,
  ModelRunFinish,
  ModelRunStart,
  PreviewCandidate,
  PreviewCandidateInput,
  TranscriptionAcceptance,
} from './modelRuns';
import type { DeletionReminder, DueDeletionReminder } from './manuscriptPurge';
import type {
  Manuscript,
  ManuscriptCreate,
  ManuscriptDeletePreview,
  RecordingDeletePreview,
  RecordingDeletion,
} from './manuscripts';
import type {
  readSourceAlignment,
  SourceAlignment,
  SourceAlignmentBackupResult,
  SourceAlignmentPreview,
} from './manuscriptSourceAlignment';
import type { DeletedMedia, Media, MediaCreate } from './media';
import type {
  RecordingAttach,
  RecordingClipRef,
  RecordingKind,
  RecordingPair,
  RecordingPairInput,
} from './recordingClips';
import type { TranscriptionPlan, TranscriptionTargetList } from './recordingTarget';
import type { MediaCleanup } from './mediaCleanup';
import type { MediaReregistration } from './mediaReregister';
import type { ProjectIdentity } from './projectIdentity';
import type { SourceCreate, SourcePatch, SourceReading, SourceRecord } from './sourceFields';
import type { SpeakerPatch, SpeakerReading } from './speakerFields';
import type { Speaker } from './speakers';
import type { ConversationPatch, ConversationReading } from './conversationFields';
import type { Conversation, ConversationCreate } from './conversations';
import type { Message, MessageAppend } from './messages';
import type { BibliographyPatch, BibliographyReading } from './bibliographyFields';
import type { LexemeLinkReading } from './referenceState';
import type { ImportResult } from './foreignImport';
import type { AnalysisApplyResult } from './analysis';
import type { AnalysisImportResult } from './analysisImport';
import type { AnalysisCandidateRecord } from './analysisCandidates';
import type {
  AnalysisAcceptResult,
  AnalysisCredentials,
  AnalysisReadState,
  UnitMorpheme,
  UnitWord,
} from './analysisRestore';
import type { UnitDeletePreview } from './unitEdges';
import type { AnalysisRoot, Unit, UnitCreate } from './units';
import type { Point, PointCreate, PointLabelUpdate, PointMove, PointQuery } from './points';

type UndoPolicy = 'read' | 'undoable' | 'clear' | 'replace-on-success' | 'preserve' | 'history';

export function clearsHistory(policy: UndoPolicy): boolean {
  return policy === 'clear';
}

// Only these result projections have a CLI adapter. No authority to invoke the
// underlying desktop method, pass a GUI grant, or enter another transport.
type CliProjection =
  | { id: 'cli.inspect'; domain: 'project'; command: 'inspect'; branch: 'counts' }
  | { id: 'cli.exportJyt'; domain: 'exchange'; command: 'export'; branch: 'jyt' }
  | { id: 'cli.exportJym'; domain: 'exchange'; command: 'export'; branch: 'jym' };
type ListQuery = {
  [D in 'manuscripts' | 'layers' | 'units' | 'speakers']: Readonly<{
    id: `cli.${D}`;
    domain: D;
    command: `${D}.list`;
    entry: 'cli';
  }>;
}['manuscripts' | 'layers' | 'units' | 'speakers'];
type DetailQuery = Readonly<
  { entry: 'cli'; detail: true } & (
    | { command: 'project.get'; id: 'cli.project'; domain: 'project' }
    | { command: 'project.metadata.get'; id: 'cli.projectMetadata'; domain: 'project' }
    | { command: 'manuscripts.metadata.get'; id: 'cli.manuscriptMetadata'; domain: 'manuscripts' }
    | { command: 'layers.metadata.get'; id: 'cli.layerMetadata'; domain: 'layers' }
    | { command: 'units.record.get'; id: 'cli.unitRecord'; domain: 'units' }
  )
>;
type FilteredQuery = Readonly<
  { entry: 'cli'; filtered: true } & (
    | { command: 'layers.listLaneLocks'; id: 'cli.laneLocks'; domain: 'layers' }
    | {
        command: 'manuscripts.readSourceAlignment';
        id: 'cli.sourceAlignment';
        domain: 'manuscripts';
      }
    | { command: 'units.previewFrameEdges'; id: 'cli.frameEdges'; domain: 'units'; detail: true }
    | { command: 'layers.previewConversion'; id: 'cli.previewConversion'; domain: 'layers' }
    | { command: 'workspace.filterSegments'; id: 'cli.filterSegments'; domain: 'workspace' }
    | { command: 'catalog.getLanguage'; id: 'cli.language'; domain: 'catalog'; detail: true }
    | { command: 'catalog.listLanguages'; id: 'cli.languages'; domain: 'catalog' }
    | { command: 'orthographies.list'; id: 'cli.orthographies'; domain: 'orthographies' }
    | { command: 'bridges.list'; id: 'cli.bridges'; domain: 'bridges' }
    | { command: 'metadata.languageUses'; id: 'cli.languageUses'; domain: 'metadata' }
    | { command: 'metadata.languageRemoval'; id: 'cli.languageRemoval'; domain: 'metadata' }
    | { command: 'layers.listLanguageMembers'; id: 'cli.layerLanguages'; domain: 'layers' }
    | { command: 'layers.listLinks'; id: 'cli.layerLinks'; domain: 'layers' }
    | {
        command: 'layers.conversionOptions';
        id: 'cli.conversionOptions';
        domain: 'layers';
        detail: true;
      }
    | { command: 'units.language.get'; id: 'cli.unitLanguage'; domain: 'units'; detail: true }
    | { command: 'notes.list'; id: 'cli.notes'; domain: 'notes' }
    | { command: 'points.list'; id: 'cli.points'; domain: 'points' }
    | { command: 'media.list'; id: 'cli.media'; domain: 'media' }
    | { command: 'recordings.list'; id: 'cli.recordings'; domain: 'recordings' }
    | { command: 'recordings.listTargets'; id: 'cli.recordingTargets'; domain: 'recordings' }
    | {
        command: 'recordings.planTranscription';
        id: 'cli.recordingPlan';
        domain: 'recordings';
        detail: true;
      }
    | { command: 'material.options'; id: 'cli.materialOptions'; domain: 'material'; detail: true }
    | { command: 'naming.list'; id: 'cli.namingPresets'; domain: 'naming' }
    | { command: 'naming.preview'; id: 'cli.namingPreview'; domain: 'naming'; detail: true }
    | {
        command: 'naming.previewManuscript';
        id: 'cli.manuscriptPreview';
        domain: 'naming';
        detail: true;
      }
    | { command: 'project.overview'; id: 'cli.projectOverview'; domain: 'project'; detail: true }
    | { command: 'assets.catalog'; id: 'cli.assetCatalog'; domain: 'assets' }
    | { command: 'assets.get'; id: 'cli.asset'; domain: 'assets'; detail: true }
    | { command: 'assets.manuscriptAttachments'; id: 'cli.assetAttachments'; domain: 'assets' }
    | { command: 'assets.reminders'; id: 'cli.assetReminders'; domain: 'assets' }
    | { command: 'assets.targets'; id: 'cli.assetTargets'; domain: 'assets' }
    | { command: 'assets.uses'; id: 'cli.assetUses'; domain: 'assets' }
    | {
        command: 'participants.detail';
        id: 'cli.participant';
        domain: 'participants';
        detail: true;
      }
    | { command: 'participants.directory'; id: 'cli.participants'; domain: 'participants' }
    | {
        command: 'customFields.listDefinitions';
        id: 'cli.fieldDefinitions';
        domain: 'customFields';
      }
    | {
        command: 'customFields.searchReferences';
        id: 'cli.fieldReferences';
        domain: 'customFields';
      }
    | { command: 'fieldwork.read'; id: 'cli.fieldwork'; domain: 'fieldwork' }
  )
>;
export type ReadQuery = ListQuery | DetailQuery | FilteredQuery;
type StandaloneWrite = Readonly<
  (
    | { method: 'speakers.create'; receipt: 'speakerCreate' }
    | { method: 'points.updateLabel'; receipt: 'pointLabel' }
    | { method: 'notes.create'; receipt: 'noteCreate' }
    | { method: 'notes.update'; receipt: 'noteUpdate' }
    | { method: 'layers.rename'; receipt: 'layers.rename' }
    | { method: 'naming.edit'; receipt: 'naming.edit' }
    | { method: 'units.setSkipProcessing'; receipt: 'skip' }
    | { method: 'units.setManySkipProcessing'; receipt: 'skipMany' }
    | { method: 'units.setCertainty'; receipt: 'certainty' }
    | { method: 'units.clearSourceRangeReview'; receipt: 'sourceRangeReviewClear' }
    | { method: 'units.language.mark'; receipt: 'textLanguage' }
    | { method: 'units.record.update'; receipt: 'unitRecord' }
    | { method: 'project.metadata.update'; receipt: 'projectMetadata' }
    | { method: 'manuscripts.metadata.update'; receipt: 'manuscriptMetadata' }
    | { method: 'layers.metadata.update'; receipt: 'layerMetadata' }
    | { method: 'orthographies.create'; receipt: 'orthographyCreate' }
    | { method: 'orthographies.update'; receipt: 'orthographyUpdate' }
    | { method: 'bridges.create'; receipt: 'bridgeCreate' }
    | { method: 'bridges.update'; receipt: 'bridgeUpdate' }
    | { method: 'assets.link'; receipt: 'assets.link' }
    | { method: 'assets.patch'; receipt: 'assets.patch' }
    | { method: 'assets.reminder'; receipt: 'assets.reminder' }
    | { method: 'notes.editUnits'; receipt: 'notes' }
    | { method: 'layers.replaceLaneLocks'; receipt: 'layers.replaceLaneLocks' }
    | { method: 'layers.clearLaneLocks'; receipt: 'layers.clearLaneLocks' }
    | { method: 'layers.setHosts'; receipt: 'layers.setHosts' }
    | { method: 'layers.clearHosts'; receipt: 'layers.clearHosts' }
    | { method: 'layers.place'; receipt: 'layers.place' }
    | { method: 'layers.create'; receipt: 'layerCreate' }
    | { method: 'points.move'; receipt: 'pointMove' }
    | { method: 'points.create'; receipt: 'pointCreate' }
    | { method: 'participants.save'; branch: 'create'; receipt: 'participantSave' }
  ) & {
    operationId: 'required';
    preview: 'required';
  }
>;
type OperationSpec<U extends UndoPolicy, I, O> = {
  readonly query: ReadQuery | undefined;
  readonly standaloneWrite: StandaloneWrite | undefined;
  readonly cliProjection: Readonly<CliProjection> | undefined;
  readonly undo: U;
  readonly check: (input: Record<string, unknown>) => I;
  readonly output: O;
};

export type UnitViewScope =
  | { manuscriptId: string; kind: 'all' }
  | { manuscriptId: string; kind: 'units'; unitIds: string[] };
export type UnitViewGuard = {
  viewScope?: UnitViewScope;
  expectedAffectedUnitIds?: string[];
  viewBasis?: string;
};

function viewStrings(value: unknown, name: string): string[] {
  if (!Array.isArray(value)) throw new Error(`desktop call ${name} must be an array`);
  const ids = value.map((id) => requiredString(id, name));
  if (new Set(ids).size !== ids.length) throw new Error(`desktop call ${name} repeats ids`);
  return ids.sort();
}

function readUnitViewScope(value: unknown): UnitViewScope {
  const scope = objectArg(value);
  const manuscriptId = requiredString(scope.manuscriptId, 'manuscriptId');
  let parsed: UnitViewScope;
  if (scope.kind === 'all') {
    knownKeys(scope, ['manuscriptId', 'kind']);
    parsed = { manuscriptId, kind: 'all' };
  } else if (scope.kind === 'units') {
    knownKeys(scope, ['manuscriptId', 'kind', 'unitIds']);
    parsed = { manuscriptId, kind: 'units', unitIds: viewStrings(scope.unitIds, 'unitIds') };
  } else throw new Error('viewScope kind is invalid');
  return parsed;
}

type ReadProjection = CliProjection | ReadQuery | { summary: CliProjection; full: ReadQuery };
function readProjection(projection?: ReadProjection) {
  if (projection && 'summary' in projection)
    return {
      cliProjection: Object.freeze(projection.summary),
      query: Object.freeze(projection.full),
    };
  return {
    query: projection && 'entry' in projection ? Object.freeze(projection) : undefined,
    cliProjection: projection && !('entry' in projection) ? Object.freeze(projection) : undefined,
  };
}
function spec<U extends UndoPolicy, I, O>(
  undo: U,
  check: (input: Record<string, unknown>) => I,
  scope: 'unit' | 'none' = 'unit',
  projection?: U extends 'read' ? ReadProjection : never,
  standaloneWrite?: U extends 'undoable'
    ? Exclude<StandaloneWrite, { method: 'assets.reminder' }>
    : U extends 'preserve'
      ? Extract<StandaloneWrite, { method: 'assets.reminder' }>
      : never,
): OperationSpec<U, I & UnitViewGuard, O> {
  return {
    undo,
    standaloneWrite: standaloneWrite && Object.freeze<StandaloneWrite>(standaloneWrite),
    ...readProjection(projection),
    output: undefined as O,
    check: (input) => {
      const guard: UnitViewGuard = {};
      if (scope === 'none') return { ...check(input), ...guard };
      const { viewScope, expectedAffectedUnitIds, viewBasis, ...body } = input;
      if (viewScope === undefined) {
        if (expectedAffectedUnitIds !== undefined || viewBasis !== undefined)
          throw new Error('viewScope is required');
        return { ...check(body), ...guard };
      }
      const parsed = readUnitViewScope(viewScope);
      return {
        ...check(body),
        viewScope: parsed,
        ...(expectedAffectedUnitIds === undefined
          ? {}
          : {
              expectedAffectedUnitIds: viewStrings(
                expectedAffectedUnitIds,
                'expectedAffectedUnitIds',
              ),
            }),
        ...(viewBasis === undefined ? {} : { viewBasis: requiredString(viewBasis, 'viewBasis') }),
      };
    },
  };
}

function mediaAttachIntent(value: unknown): 'sameRecordingVersion' {
  if (value !== 'sameRecordingVersion') throw new Error('unsupported media attach intent');
  return value;
}

function knownKeys(input: Record<string, unknown>, allowed: readonly string[]): void {
  for (const key of Object.keys(input)) {
    if (!allowed.includes(key)) throw new Error(`desktop call field ${key} is not supported`);
  }
}

function objectArg(args: unknown): Record<string, unknown> {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) {
    throw new Error('desktop call args must be an object');
  }
  return args as Record<string, unknown>;
}

function requiredString(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new Error(`desktop call ${name} must be a string`);
  }
  return value;
}

function requiredFlag(value: unknown, name: string): boolean {
  if (typeof value !== 'boolean') throw new Error(`desktop call ${name} must be a boolean`);
  return value;
}

function optionalString(value: unknown, name: string): string | null {
  if (value === null) return null;
  return requiredString(value, name);
}

function requiredNumber(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`desktop call ${name} must be a number`);
  }
  return value;
}

function stringMap(value: unknown, name: string): Record<string, string> {
  const record = objectArg(value);
  const out: Record<string, string> = {};
  for (const [key, item] of Object.entries(record)) {
    if (typeof item !== 'string') throw new Error(`desktop call ${name} values must be strings`);
    out[key] = item;
  }
  return out;
}

function conversionArgs(input: Record<string, unknown>) {
  if (!Array.isArray(input.targets)) throw Error('invalid targets');
  const targets = input.targets.map((item) => {
    const o = objectArg(item);
    knownKeys(o, ['languageId', 'targetId']);
    return {
      languageId: requiredString(o.languageId, 'languageId'),
      targetId: requiredString(o.targetId, 'targetId'),
    };
  });
  if (new Set(targets.map((t) => t.languageId)).size !== targets.length)
    throw Error('duplicate conversion language');
  if (typeof input.name !== 'string') throw Error('invalid name');
  return {
    inputLayerId: requiredString(input.inputLayerId, 'inputLayerId'),
    manuscriptId: requiredString(input.manuscriptId, 'manuscriptId'),
    name: input.name.trim(),
    targets,
    fieldValues: fieldValueMap(input.fieldValues),
  };
}
function fieldValueMap(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('desktop call fieldValues must be an object');
  }
  return value as Record<string, unknown>;
}

function layerLanguageMembers(value: unknown): NonNullable<LayerCreate['languages']> {
  if (!Array.isArray(value)) throw new Error('layer languages must be a list');
  return value.map((item: unknown) => {
    const row = objectArg(item);
    knownKeys(row, ['languageId', 'orthographyId']);
    return {
      languageId: requiredString(row.languageId, 'languageId'),
      ...('orthographyId' in row
        ? { orthographyId: optionalString(row.orthographyId, 'orthographyId') }
        : {}),
    };
  });
}

function configuredId(value: unknown, name: string): string {
  const id = requiredString(value, name);
  if (id.trim().length === 0) throw new Error(`${name} is empty`);
  return id;
}
function originalTitle(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '' || value.includes('\0'))
    throw new Error('invalid title');
  return value;
}
function creationTitle(value: unknown) {
  const map = objectArg(value);
  knownKeys(map, ['und']);
  return { und: originalTitle(map.und) };
}
function configuredName(value: unknown, name: string): Record<string, string> {
  const entries = Object.entries(stringMap(value, name))
    .filter(([, text]) => text.trim().length > 0)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  if (entries.length === 0 || entries.some(([key]) => key.trim().length === 0))
    throw new Error(`${name} is empty`);
  return Object.fromEntries(entries.map(([key, text]) => [key, text.trim().normalize('NFC')]));
}
function configuredMembers(value: unknown): LanguageSelection[] {
  if (!Array.isArray(value)) throw new Error('languages must be a list');
  const members = value.map((item: unknown): LanguageSelection => {
    const row = objectArg(item);
    knownKeys(row, ['languageId', 'orthographyId']);
    return {
      languageId: configuredId(row.languageId, 'languageId'),
      orthographyId:
        ('orthographyId' in row ? optionalString(row.orthographyId, 'orthographyId') : null) ??
        null,
    };
  });
  if (members.length === 0) throw new Error('language role must not be empty');
  if (new Set(members.map((row) => row.languageId)).size !== members.length)
    throw new Error('language is duplicated in role');
  return members;
}
function configuredCode(value: unknown, name: 'iso6393' | 'glottocode'): string | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value !== 'string') throw new Error(`${name} is invalid`);
  const code = value.trim().toLowerCase();
  if (code.length === 0) return undefined;
  if (!(name === 'iso6393' ? /^[a-z]{3}$/ : /^[a-z]{4}\d{4}$/).test(code))
    throw new Error(`${name} is invalid`);
  return code;
}
function creationFieldValues(value: unknown): Record<string, unknown> {
  const fields = value === undefined ? {} : fieldValueMap(value);
  const path = new Set<object>();
  const visit = (item: unknown): void => {
    if (item === null || typeof item === 'string' || typeof item === 'boolean') return;
    if (typeof item === 'number' && Number.isFinite(item)) return;
    if (typeof item !== 'object' || path.has(item))
      throw new Error('creation field values must be JSON');
    if (
      !Array.isArray(item) &&
      Object.getPrototypeOf(item) !== Object.prototype &&
      Object.getPrototypeOf(item) !== null
    )
      throw new Error('creation field values must be JSON');
    path.add(item);
    for (const child of Array.isArray(item) ? item : Object.values(item)) visit(child);
    path.delete(item);
  };
  visit(fields);
  return JSON.parse(JSON.stringify(fields)) as Record<string, unknown>;
}

function configuredLanguages(
  input: Record<string, unknown>,
  { allowVarieties = false, allowSchemeFields = false } = {},
): CreationLanguages {
  const registrations = input.newLanguages ?? [];
  if (!Array.isArray(registrations)) throw new Error('newLanguages must be a list');
  const newLanguages: InlineLanguage[] = registrations.map((item: unknown) => {
    const row = objectArg(item);
    knownKeys(row, ['draftId', 'definition', 'parentId', 'varietyKind']);
    const varietyKind = row.varietyKind;
    if (
      varietyKind !== undefined &&
      (!allowVarieties ||
        row.parentId === undefined ||
        (varietyKind !== 'dialect' && varietyKind !== 'vernacular'))
    )
      throw new Error('language variety kind is invalid');

    const definition = objectArg(row.definition);
    knownKeys(definition, [
      'name',
      'sourceType',
      'iso6393',
      'glottocode',
      'aliases',
      'fieldValues',
    ]);
    if ('aliases' in definition && !Array.isArray(definition.aliases))
      throw new Error('language aliases must be a list');
    if (Array.isArray(definition.aliases))
      for (const alias of definition.aliases) knownKeys(objectArg(alias), ['alias', 'aliasType']);
    const iso6393 = configuredCode(definition.iso6393, 'iso6393');
    const glottocode = configuredCode(definition.glottocode, 'glottocode');
    const { iso6393: _rawIso, glottocode: _rawGlottocode, ...fields } = definition;
    const normalized = languageEnsure({
      ...fields,
      ...(iso6393 === undefined ? {} : { iso6393 }),
      ...(glottocode === undefined ? {} : { glottocode }),
    });
    return {
      draftId: configuredId(row.draftId, 'draftId'),
      ...(varietyKind === 'dialect' || varietyKind === 'vernacular' ? { varietyKind } : {}),
      ...('parentId' in row ? { parentId: configuredId(row.parentId, 'parentId') } : {}),
      definition: {
        ...normalized,
        name: configuredName(definition.name, 'language name'),
        aliases: (normalized.aliases ?? []).map((alias) => ({
          ...alias,
          alias: alias.alias.trim().normalize('NFC'),
        })),
        fieldValues: creationFieldValues(definition.fieldValues),
      },
    };
  });
  const orthographies = input.newOrthographies ?? [];
  if (!Array.isArray(orthographies)) throw new Error('newOrthographies must be a list');
  const newOrthographies = orthographies.map((raw: unknown) => {
    const row = objectArg(raw);
    knownKeys(row, ['draftId', 'definition']);
    const definition = objectArg(row.definition);
    knownKeys(definition, [
      'languageId',
      'name',
      'scriptTag',
      'sourceType',
      'fieldValues',
      ...(allowSchemeFields ? ['fields'] : []),
    ]);
    return {
      draftId: configuredId(row.draftId, 'orthography draftId'),
      definition: {
        ...orthographyCreate(definition),
        name: configuredName(definition.name, 'orthography name'),
        fieldValues: creationFieldValues(definition.fieldValues),
      },
    };
  });
  return {
    // Empty registration lists preserve the accepted encoding-v1 receipt digest.
    ...(newOrthographies.length > 0 ? { newOrthographies } : {}),
    objectLanguages: configuredMembers(input.objectLanguages),
    workingLanguages: configuredMembers(input.workingLanguages),
    newLanguages,
  };
}
const languageDisplayModes: readonly LanguageDisplayMode[] = ['root', 'path', 'custom'];
function languageDisplays(value: unknown): LanguageDisplay[] {
  if (!Array.isArray(value)) throw new Error('languageDisplays must be a list');
  const rows = value.map((item: unknown) => {
    const row = objectArg(item);
    knownKeys(row, ['languageId', 'mode', 'customValue']);
    const languageId = configuredId(row.languageId, 'languageId');
    const mode = languageDisplayModes.find((known) => known === row.mode);
    if (mode === undefined) throw new Error('language display mode is invalid');
    const custom = row.customValue ?? null;
    if (mode !== 'custom') {
      if (custom !== null) throw new Error('language display name needs the custom mode');
      return { languageId, mode, customValue: null };
    }
    const customValue = typeof custom === 'string' ? custom.trim().normalize('NFC') : '';
    // Spaces and invisible characters alone would render as an empty name.
    if (!/[^\s\p{Cc}\p{Cf}]/u.test(customValue))
      throw new Error('language display name is missing');
    if (/[\0\p{Cs}]/u.test(customValue))
      throw new Error('language display name has unusable characters');
    return { languageId, mode, customValue };
  });
  if (new Set(rows.map((row) => row.languageId)).size !== rows.length)
    throw new Error('language display is duplicated');
  return rows;
}
function creationEncoding(input: Record<string, unknown>): 1 {
  if (input.encodingVersion !== undefined && input.encodingVersion !== 1)
    throw new Error('creation encoding version is unsupported');
  return 1;
}
export function checkConfiguredProject(raw: unknown): ConfiguredProjectInput {
  const input = objectArg(raw);
  knownKeys(input, [
    'encodingVersion',
    'projectId',
    'authorizedTarget',
    'operationId',
    'title',
    'objectLanguages',
    'workingLanguages',
    'newLanguages',
    'newOrthographies',
    'languageDisplays',
    'fieldValues',
  ]);
  return {
    encodingVersion: creationEncoding(input),
    projectId: configuredId(input.projectId, 'projectId'),
    authorizedTarget: configuredId(input.authorizedTarget, 'authorizedTarget'),
    operationId: configuredId(input.operationId, 'operationId'),
    title: creationTitle(input.title),
    ...configuredLanguages(input, { allowVarieties: true, allowSchemeFields: true }),
    ...(input.languageDisplays === undefined
      ? {}
      : { languageDisplays: languageDisplays(input.languageDisplays) }),
    fieldValues: creationFieldValues(input.fieldValues),
  };
}
export function checkConfiguredManuscript(raw: unknown): ConfiguredManuscriptInput {
  const input = objectArg(raw);
  knownKeys(input, [
    'encodingVersion',
    'operationId',
    'title',
    'mode',
    'assetId',
    'naming',
    'layerName',
    'layerLanguages',
    'defaultLanguageId',
    'objectLanguages',
    'workingLanguages',
    'newLanguages',
    'newOrthographies',
    'fieldValues',
    'layerFieldValues',
  ]);
  if (input.mode !== 'text' && input.mode !== 'recording')
    throw new Error('creation media mode is invalid');
  if (input.mode === 'text' && input.assetId !== undefined && input.assetId !== null)
    throw new Error('text manuscript cannot have a recording');
  const lists = configuredLanguages(input);
  const base = {
    encodingVersion: creationEncoding(input),
    ...('operationId' in input
      ? { operationId: configuredId(input.operationId, 'operationId') }
      : {}),
    title: creationTitle(input.title),
    ...('naming' in input ? { naming: inputChecks.checkManuscriptNaming(input.naming) } : {}),
    mode: input.mode as ConfiguredManuscriptInput['mode'],
    assetId: input.mode === 'recording' ? configuredId(input.assetId, 'assetId') : null,
  };
  // Manuscripts no longer create a starting layer. Older payloads keep their exact shape so stored receipts still match.
  if (!LEGACY_LAYER_KEYS.some((key) => key in input))
    return { ...base, ...lists, fieldValues: creationFieldValues(input.fieldValues) };
  const defaultLanguageId = configuredId(input.defaultLanguageId, 'defaultLanguageId');
  if (!lists.objectLanguages.some((row) => row.languageId === defaultLanguageId))
    throw new Error('default language is not an object language');
  const layerLanguages =
    input.layerLanguages === undefined ? undefined : configuredMembers(input.layerLanguages);
  if (
    layerLanguages !== undefined &&
    (!layerLanguages.some((row) => row.languageId === defaultLanguageId) ||
      layerLanguages.some(
        (row) => !lists.objectLanguages.some((member) => member.languageId === row.languageId),
      ))
  )
    throw new Error('layer language must belong to manuscript object languages');
  return {
    ...base,
    layerName: configuredName(input.layerName, 'layerName'),
    ...(layerLanguages === undefined ? {} : { layerLanguages }),
    defaultLanguageId,
    ...lists,
    fieldValues: creationFieldValues(input.fieldValues),
    layerFieldValues: creationFieldValues(input.layerFieldValues),
  };
}
const LEGACY_LAYER_KEYS = [
  'layerName',
  'layerLanguages',
  'defaultLanguageId',
  'layerFieldValues',
] as const;

const UNIT_RECORD_KEYS = ['ungrammatical', 'actualForm', 'targetForm'] as const;

function unitRecordTarget(input: Record<string, unknown>): UnitRecordTarget {
  return {
    unitId: requiredString(input.unitId, 'unitId'),
    textLayerId: requiredString(input.textLayerId, 'textLayerId'),
  };
}

function unitRecordText(value: unknown, field: string): string | null {
  const text = optionalString(value, field);
  if (text !== null && (text.trim() === '' || text.includes(String.fromCodePoint(0))))
    throw new Error(`desktop call ${field} is invalid`);
  return text;
}

function unitGrammarMark(value: unknown) {
  return value === 'suspect' ? value : requiredFlag(value, 'ungrammatical');
}

function checkUnitFormEdit(input: Record<string, unknown>): UnitFormEdit {
  const base = {
    textId: requiredString(input.textId, 'textId'),
    revision: requiredNumber(input.revision, 'revision'),
    id: requiredString(input.id, 'id'),
  };
  if (!Number.isSafeInteger(base.revision) || base.revision <= 0)
    throw new Error('segment form revision is invalid');
  if (input.type === 'clear') {
    knownKeys(input, ['type', 'textId', 'revision', 'id']);
    return { type: 'clear', ...base };
  }
  knownKeys(input, ['type', 'textId', 'revision', 'id', 'start', 'end', 'side', 'counterpart']);
  if (input.type !== 'save' || (input.side !== 'actual' && input.side !== 'target'))
    throw new Error('segment form edit is invalid');
  return {
    type: 'save',
    ...base,
    side: input.side,
    start: requiredNumber(input.start, 'start'),
    end: requiredNumber(input.end, 'end'),
    counterpart: unitRecordText(input.counterpart, 'counterpart'),
  };
}

function checkUnitRecordUpdate(input: Record<string, unknown>): UnitRecordUpdate {
  knownKeys(input, ['unitId', 'textLayerId', 'operationId', 'baseline', 'patch', 'formEdit']);
  const baseline = objectArg(input.baseline);
  knownKeys(baseline, [...UNIT_RECORD_KEYS, 'textId', 'forms']);
  const rawPatch = objectArg(input.patch);
  knownKeys(rawPatch, UNIT_RECORD_KEYS);
  const patch: Partial<UnitRecordValues> = {};
  for (const key of ['actualForm', 'targetForm'] as const) {
    if (Object.hasOwn(rawPatch, key)) patch[key] = unitRecordText(rawPatch[key], key);
  }
  if (Object.hasOwn(rawPatch, 'ungrammatical'))
    patch.ungrammatical = unitGrammarMark(rawPatch.ungrammatical);
  return {
    ...unitRecordTarget(input),
    operationId: requiredString(input.operationId, 'operationId'),
    baseline: {
      textId: optionalString(baseline.textId, 'textId'),
      actualForm: unitRecordText(baseline.actualForm, 'actualForm'),
      targetForm: unitRecordText(baseline.targetForm, 'targetForm'),
      ungrammatical: unitGrammarMark(baseline.ungrammatical),
    },
    patch,
    ...(input.formEdit === undefined
      ? {}
      : { formEdit: checkUnitFormEdit(objectArg(input.formEdit)) }),
  };
}

function checkLayerMetadataPatch(raw: unknown): LayerMetadataPatch {
  const input = objectArg(raw);
  const textKeys = [
    'languageId',
    'orthographyId',
    'bridgeId',
    'parentId',
    'participantLabel',
    'dataCategory',
    'delimiter',
  ] as const;
  knownKeys(input, [
    ...textKeys,
    'name',
    'isDefault',
    'modality',
    'tierType',
    'hosts',
    'languages',
  ]);
  const patch: LayerMetadataPatch = {};
  if (input.languages !== undefined) patch.languages = layerLanguageMembers(input.languages);
  for (const key of textKeys) {
    if (Object.hasOwn(input, key))
      patch[key] =
        key === 'delimiter' ? optionalString(input[key], key) : unitRecordText(input[key], key);
  }
  if (input.name !== undefined) patch.name = stringMap(input.name, 'name');
  if (input.modality === 'text' || input.modality === 'audio') patch.modality = input.modality;
  else if (input.modality !== undefined) throw new Error('layer modality is invalid');
  if (
    input.tierType === 'time-aligned' ||
    input.tierType === 'time-subdivision' ||
    input.tierType === 'symbolic-subdivision' ||
    input.tierType === 'symbolic-association'
  )
    patch.tierType = input.tierType;
  else if (input.tierType !== undefined) throw new Error('layer constraint is invalid');
  if (input.isDefault !== undefined) patch.isDefault = requiredFlag(input.isDefault, 'isDefault');
  if (input.hosts !== undefined) {
    if (!Array.isArray(input.hosts)) throw new Error('layer hosts must be an array');
    patch.hosts = input.hosts.map((rawHost) => {
      const host = objectArg(rawHost);
      knownKeys(host, ['hostLayerId', 'linkType', 'preferred']);
      const linkType = LAYER_LINK_TYPES.find((item) => item === host.linkType);
      if (linkType === undefined) throw new Error('layer link type is invalid');
      return {
        hostLayerId: requiredString(host.hostLayerId, 'hostLayerId'),
        linkType,
        preferred: requiredFlag(host.preferred, 'preferred'),
      };
    });
  }
  return patch;
}

function checkLayerCreate(input: Record<string, unknown>): LayerCreate & { operationId?: string } {
  knownKeys(input, [
    'manuscriptId',
    'key',
    'name',
    'tierType',
    'contentType',
    'languageId',
    'orthographyId',
    'languages',
    'parentId',
    'sortOrder',
    'fieldValues',
    'hosts',
    'operationId',
  ]);
  return {
    manuscriptId: requiredString(input.manuscriptId, 'manuscriptId'),
    key: requiredString(input.key, 'key'),
    name: stringMap(input.name, 'name'),
    tierType: requiredString(input.tierType, 'tierType'),
    contentType: requiredString(input.contentType, 'contentType'),
    ...('languageId' in input
      ? { languageId: optionalString(input.languageId, 'languageId') }
      : {}),
    ...('orthographyId' in input
      ? { orthographyId: optionalString(input.orthographyId, 'orthographyId') }
      : {}),
    ...('languages' in input ? { languages: layerLanguageMembers(input.languages) } : {}),
    ...('parentId' in input ? { parentId: optionalString(input.parentId, 'parentId') } : {}),
    ...('sortOrder' in input ? { sortOrder: requiredNumber(input.sortOrder, 'sortOrder') } : {}),
    ...('fieldValues' in input ? { fieldValues: fieldValueMap(input.fieldValues) } : {}),
    ...('hosts' in input ? { hosts: layerHosts(input.hosts) } : {}),
    ...editOperationId(input),
  };
}

function layerEdit<T>(check: (input: Record<string, unknown>) => T) {
  return ({ operationId, ...input }: Record<string, unknown>) => ({
    ...check(input),
    ...editOperationId({ operationId }),
  });
}

function checkLayerRename(input: Record<string, unknown>): LayerRename {
  knownKeys(input, ['id', 'name']);
  return { id: requiredString(input.id, 'id'), name: stringMap(input.name, 'name') };
}

function checkLayerHeight(input: Record<string, unknown>): LayerHeight {
  knownKeys(input, ['id', 'laneHeight']);
  return {
    id: requiredString(input.id, 'id'),
    laneHeight: requiredNumber(input.laneHeight, 'laneHeight'),
  };
}

function checkLayerStyle(input: Record<string, unknown>): LayerStyle {
  knownKeys(input, [
    'id',
    'orthographyId',
    'displayFont',
    'displayFontSize',
    'displayBold',
    'displayItalic',
    'reset',
  ]);
  if (typeof input.displayBold !== 'boolean') {
    throw new Error('desktop call displayBold must be a boolean');
  }
  if (typeof input.displayItalic !== 'boolean') {
    throw new Error('desktop call displayItalic must be a boolean');
  }
  if (input.reset !== undefined && input.reset !== true) {
    throw new Error('desktop call reset is not supported');
  }
  const fontSize = input.displayFontSize;
  if (fontSize !== null && typeof fontSize !== 'number') {
    throw new Error('desktop call displayFontSize must be a number');
  }
  return {
    id: requiredString(input.id, 'id'),
    orthographyId: optionalString(input.orthographyId, 'orthographyId'),
    displayFont: optionalString(input.displayFont, 'displayFont'),
    displayFontSize: fontSize === null ? null : requiredNumber(fontSize, 'displayFontSize'),
    displayBold: input.displayBold,
    displayItalic: input.displayItalic,
    ...(input.reset === true ? { reset: true } : {}),
  };
}

function checkLayerMove(input: Record<string, unknown>): LayerMove {
  knownKeys(input, ['id', 'direction']);
  if (input.direction !== 'up' && input.direction !== 'down') {
    throw new Error('desktop call direction is not supported');
  }
  return { id: requiredString(input.id, 'id'), direction: input.direction };
}

function checkLayerHostsSet(input: Record<string, unknown>): LayerHostsSet {
  knownKeys(input, ['layerId', 'hostLayerIds', 'preferredHostLayerId', 'linkType', 'append']);
  if (input.append !== undefined && input.append !== true && input.append !== false) {
    throw new Error('desktop call append is not supported');
  }
  if (!Array.isArray(input.hostLayerIds) || input.hostLayerIds.length === 0) {
    throw new Error('desktop call hosts must be an array');
  }
  const hostLayerIds = input.hostLayerIds.map((item) => requiredString(item, 'hostLayerId'));
  if (new Set(hostLayerIds).size !== hostLayerIds.length) {
    throw new Error('desktop call hosts must be unique');
  }
  if (!LAYER_LINK_TYPES.includes(input.linkType as LayerLinkType)) {
    throw new Error('desktop call linkType is not supported');
  }
  const preferredHostLayerId = requiredString(input.preferredHostLayerId, 'preferredHostLayerId');
  if (!hostLayerIds.includes(preferredHostLayerId)) {
    throw new Error('desktop call preferred host is missing');
  }
  return {
    layerId: requiredString(input.layerId, 'layerId'),
    hostLayerIds,
    preferredHostLayerId,
    linkType: input.linkType as LayerLinkType,
    ...(input.append === true ? { append: true } : {}),
  };
}

function checkLayerHostsClear(input: Record<string, unknown>): LayerHostsClear {
  knownKeys(input, ['layerId', 'sortOrder']);
  return {
    layerId: requiredString(input.layerId, 'layerId'),
    sortOrder: requiredNumber(input.sortOrder, 'sortOrder'),
  };
}

function checkLayerPlace(input: Record<string, unknown>): LayerPlace {
  knownKeys(input, ['layerId', 'hostLayerId', 'beforeId']);
  const hostLayerId =
    input.hostLayerId === undefined ? undefined : requiredString(input.hostLayerId, 'hostLayerId');
  const beforeId =
    input.beforeId === undefined ? undefined : requiredString(input.beforeId, 'beforeId');
  return {
    layerId: requiredString(input.layerId, 'layerId'),
    ...(hostLayerId === undefined ? {} : { hostLayerId }),
    ...(beforeId === undefined ? {} : { beforeId }),
  };
}

function checkLayerDelete(input: Record<string, unknown>): LayerDelete {
  knownKeys(input, ['id', 'mode', 'targetLayerId']);
  if (input.mode !== 'soft' && input.mode !== 'migrate' && input.mode !== 'purge') {
    throw new Error('desktop call mode is not supported');
  }
  return {
    id: requiredString(input.id, 'id'),
    mode: input.mode,
    ...(input.targetLayerId === undefined
      ? {}
      : { targetLayerId: requiredString(input.targetLayerId, 'targetLayerId') }),
  };
}

const LAYER_LINK_TYPES: readonly LayerLinkType[] = ['direct', 'free', 'literal', 'pedagogical'];

function layerHosts(value: unknown): LayerHostInput[] {
  if (!Array.isArray(value)) throw new Error('desktop call hosts must be an array');
  return value.map((item) => {
    const record = objectArg(item);
    knownKeys(record, ['hostLayerId', 'linkType', 'preferred']);
    const linkType = record.linkType;
    if (linkType !== undefined && !LAYER_LINK_TYPES.includes(linkType as LayerLinkType)) {
      throw new Error('desktop call linkType is not supported');
    }
    if (record.preferred !== undefined && typeof record.preferred !== 'boolean') {
      throw new Error('desktop call preferred must be a boolean');
    }
    return {
      hostLayerId: requiredString(record.hostLayerId, 'hostLayerId'),
      ...(linkType === undefined ? {} : { linkType: linkType as LayerLinkType }),
      ...(record.preferred === undefined ? {} : { preferred: record.preferred }),
    };
  });
}

function aliasInput(value: unknown): { alias: string; aliasType: string } {
  const record = objectArg(value);
  return {
    alias: requiredString(record.alias, 'alias'),
    aliasType: requiredString(record.aliasType, 'aliasType'),
  };
}

function languageEnsure(input: Record<string, unknown>): LanguageEnsure {
  knownKeys(input, ['id', 'name', 'sourceType', 'iso6393', 'glottocode', 'aliases', 'fieldValues']);
  for (const key of ['iso6393', 'glottocode'] as const) {
    if (key in input && typeof input[key] !== 'string') throw new Error(`${key} is invalid`);
  }
  const aliases = input.aliases;
  return {
    ...('id' in input ? { id: requiredString(input.id, 'id') } : {}),
    name: stringMap(input.name, 'name'),
    sourceType: requiredString(input.sourceType, 'sourceType'),
    ...(typeof input.iso6393 === 'string' ? { iso6393: input.iso6393 } : {}),
    ...(typeof input.glottocode === 'string' ? { glottocode: input.glottocode } : {}),
    ...(Array.isArray(aliases) ? { aliases: aliases.map(aliasInput) } : {}),
    ...('fieldValues' in input ? { fieldValues: fieldValueMap(input.fieldValues) } : {}),
  };
}

function orthographyCreate(input: Record<string, unknown>): OrthographyCreate {
  return {
    ...('fields' in input ? { fields: objectArg(input.fields) } : {}),
    languageId: requiredString(input.languageId, 'languageId'),
    name: stringMap(input.name, 'name'),
    scriptTag: requiredString(input.scriptTag, 'scriptTag'),
    sourceType: requiredString(input.sourceType, 'sourceType'),
    ...('fieldValues' in input ? { fieldValues: fieldValueMap(input.fieldValues) } : {}),
  };
}

function bridgeRules(value: unknown): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Error('bridge rules must be an object');
  }
  return value as Record<string, unknown>;
}

function bridgeCreate(input: Record<string, unknown>): BridgeCreate {
  knownKeys(input, [
    'engine',
    'rules',
    'status',
    'sampleCases',
    'sourceOrthographyId',
    'targetOrthographyId',
    'sourceRevision',
    'targetRevision',
    'fieldValues',
    'definitionRevisions',
  ]);
  const rules = bridgeRules(input.rules);
  if (input.engine !== 'table-map' || (input.status !== 'draft' && input.status !== 'active'))
    throw Error('invalid bridge engine or status');
  if ('sampleCases' in input && !Array.isArray(input.sampleCases))
    throw Error('invalid bridge samples');
  return {
    sourceOrthographyId: requiredString(input.sourceOrthographyId, 'sourceOrthographyId'),
    targetOrthographyId: requiredString(input.targetOrthographyId, 'targetOrthographyId'),
    sourceRevision: revisionOf(input.sourceRevision, 'sourceRevision'),
    targetRevision: revisionOf(input.targetRevision, 'targetRevision'),
    engine: input.engine,
    status: input.status,
    rules,
    sampleCases: (input.sampleCases ?? []) as NonNullable<BridgeCreate['sampleCases']>,
    ...('fieldValues' in input ? { fieldValues: fieldValueMap(input.fieldValues) } : {}),
    ...('definitionRevisions' in input
      ? { definitionRevisions: revisionBasis(input.definitionRevisions) }
      : {}),
  };
}

function senseFieldValueMap(value: unknown): Record<string, Record<string, unknown>> {
  const record = fieldValueMap(value);
  const senses: Record<string, Record<string, unknown>> = {};
  for (const [senseId, item] of Object.entries(record)) {
    senses[senseId] = fieldValueMap(item);
  }
  return senses;
}

function booleanMap(value: unknown): Record<string, boolean> {
  const record = objectArg(value);
  const tags: Record<string, boolean> = {};
  for (const [key, item] of Object.entries(record)) {
    if (typeof item !== 'boolean') throw new Error('lexeme tags are invalid');
    tags[key] = item;
  }
  return tags;
}

function accessArg(value: unknown): string | null {
  if (value === null) return null;
  if (typeof value !== 'string') throw new Error('lexeme access is invalid');
  return value;
}

function linkWrite(value: unknown): LexemeLinkWrite {
  const record = objectArg(value);
  return {
    targetType: requiredString(record.targetType, 'targetType'),
    targetId: requiredString(record.targetId, 'targetId'),
    senseId: requiredString(record.senseId, 'senseId'),
    ...(typeof record.role === 'string' ? { role: record.role } : {}),
  };
}

function lexemeSave(input: Record<string, unknown>): LexemeSave {
  const tags = input.tags;
  const link = input.link;
  return {
    ...(typeof input.id === 'string' ? { id: input.id } : {}),
    entry: objectArg(input.entry),
    ...(input.jieyu === undefined ? {} : { jieyu: objectArg(input.jieyu) }),
    ...(tags === undefined ? {} : { tags: booleanMap(tags) }),
    ...('accessRights' in input ? { accessRights: accessArg(input.accessRights) } : {}),
    ...(link === undefined ? {} : { link: linkWrite(link) }),
    ...('fieldValues' in input ? { fieldValues: fieldValueMap(input.fieldValues) } : {}),
    ...('senseFieldValues' in input
      ? { senseFieldValues: senseFieldValueMap(input.senseFieldValues) }
      : {}),
  };
}

function lexemeLink(input: Record<string, unknown>): LexemeLinkWrite & { lexemeId: string } {
  return {
    lexemeId: requiredString(input.lexemeId, 'lexemeId'),
    ...linkWrite(input),
  };
}

const NOTE_KINDS = [
  'project',
  'manuscript',
  'layer',
  'unit',
  'unit_text',
  'token',
  'morpheme',
  'analysis_node',
] as const;

const NOTE_VIEWS = ['timeline', 'waveform'] as const;

const NOTE_CATEGORIES = [
  'comment',
  'question',
  'todo',
  'linguistic',
  'fieldwork',
  'correction',
  'topic',
] as const;

function noteKind(value: unknown): ContentNoteAnchor['kind'] {
  if (typeof value !== 'string') throw new Error('note anchor is invalid');
  const found = NOTE_KINDS.find((kind) => kind === value);
  if (found === undefined) throw new Error('note anchor is invalid');
  return found;
}

function noteView(value: unknown): 'timeline' | 'waveform' {
  if (typeof value !== 'string') throw new Error('note anchor is invalid');
  const found = NOTE_VIEWS.find((view) => view === value);
  if (found === undefined) throw new Error('note anchor is invalid');
  return found;
}

function noteCategory(value: unknown): ContentNoteCategory | null {
  if (value === null) return null;
  if (typeof value !== 'string') throw new Error('note category is invalid');
  const found = NOTE_CATEGORIES.find((item) => item === value);
  if (found === undefined) throw new Error('note category is invalid');
  return found;
}

function noteAttachment(value: unknown): 'active' | 'detached' | 'any' {
  if (value === 'active' || value === 'detached' || value === 'any') return value;
  throw new Error('note attachment is invalid');
}

function noteAnchor(value: unknown): ContentNoteAnchor {
  const anchor = objectArg(value);
  const kind = noteKind(anchor.kind);
  switch (kind) {
    case 'project':
      knownKeys(anchor, ['kind']);
      return { kind };
    case 'manuscript':
      knownKeys(anchor, ['kind', 'manuscriptId']);
      return { kind, manuscriptId: requiredString(anchor.manuscriptId, 'manuscriptId') };
    case 'layer':
      knownKeys(anchor, ['kind', 'layerId']);
      return { kind, layerId: requiredString(anchor.layerId, 'layerId') };
    case 'unit':
      knownKeys(anchor, ['kind', 'unitId', 'view']);
      return {
        kind,
        unitId: requiredString(anchor.unitId, 'unitId'),
        ...('view' in anchor ? { view: noteView(anchor.view) } : {}),
      };
    case 'unit_text':
      knownKeys(anchor, ['kind', 'unitTextId']);
      return { kind, unitTextId: requiredString(anchor.unitTextId, 'unitTextId') };
    case 'token':
      knownKeys(anchor, ['kind', 'unitId', 'tokenId']);
      return {
        kind,
        unitId: requiredString(anchor.unitId, 'unitId'),
        tokenId: requiredString(anchor.tokenId, 'tokenId'),
      };
    case 'morpheme':
      knownKeys(anchor, ['kind', 'unitId', 'morphemeId']);
      return {
        kind,
        unitId: requiredString(anchor.unitId, 'unitId'),
        morphemeId: requiredString(anchor.morphemeId, 'morphemeId'),
      };
    case 'analysis_node':
      knownKeys(anchor, ['kind', 'unitId', 'nodeId']);
      return {
        kind,
        unitId: requiredString(anchor.unitId, 'unitId'),
        nodeId: requiredString(anchor.nodeId, 'nodeId'),
      };
    default: {
      const unreachable: never = kind;
      throw new Error(`note anchor is invalid: ${String(unreachable)}`);
    }
  }
}

function noteCreate(input: Record<string, unknown>): ContentNoteWrite {
  knownKeys(input, ['id', 'anchor', 'content', 'category', 'provenance', 'fieldValues']);
  return {
    ...(input.id === undefined ? {} : { id: requiredString(input.id, 'id') }),
    anchor: noteAnchor(input.anchor),
    content: stringMap(input.content, 'content'),
    ...('category' in input ? { category: noteCategory(input.category) } : {}),
    ...('provenance' in input ? { provenance: input.provenance } : {}),
    ...('fieldValues' in input ? { fieldValues: fieldValueMap(input.fieldValues) } : {}),
  };
}

function noteRevise(input: Record<string, unknown>): ContentNoteRevision {
  knownKeys(input, ['id', 'content', 'category']);
  if (!('content' in input) && !('category' in input)) throw new Error('note revision is empty');
  return {
    id: requiredString(input.id, 'id'),
    ...('content' in input ? { content: stringMap(input.content, 'content') } : {}),
    ...('category' in input ? { category: noteCategory(input.category) } : {}),
  };
}

function noteList(input: Record<string, unknown>): ContentNoteQuery {
  knownKeys(input, ['anchorKind', 'manuscriptId', 'unitId', 'nodeId', 'layerId', 'attachment']);
  return {
    ...('anchorKind' in input ? { anchorKind: noteKind(input.anchorKind) } : {}),
    ...('manuscriptId' in input
      ? { manuscriptId: requiredString(input.manuscriptId, 'manuscriptId') }
      : {}),
    ...('unitId' in input ? { unitId: requiredString(input.unitId, 'unitId') } : {}),
    ...('nodeId' in input ? { nodeId: requiredString(input.nodeId, 'nodeId') } : {}),
    ...('layerId' in input ? { layerId: requiredString(input.layerId, 'layerId') } : {}),
    ...('attachment' in input ? { attachment: noteAttachment(input.attachment) } : {}),
  };
}

function pointLabelText(value: unknown, name: string): string {
  if (typeof value !== 'string') throw new Error(`desktop call ${name} must be a string`);
  return value;
}

function pointCreate(input: Record<string, unknown>): PointCreate & { operationId?: string } {
  knownKeys(input, ['id', 'layerId', 'timeMs', 'label', 'operationId']);
  return {
    ...(input.id === undefined ? {} : { id: requiredString(input.id, 'id') }),
    layerId: requiredString(input.layerId, 'layerId'),
    timeMs: requiredMs(input.timeMs, 'timeMs'),
    ...(input.label === undefined ? {} : { label: pointLabelText(input.label, 'label') }),
    ...editOperationId(input),
  };
}

function pointLabel(input: Record<string, unknown>): PointLabelUpdate & { operationId?: string } {
  knownKeys(input, ['id', 'label', 'operationId']);
  return {
    id: requiredString(input.id, 'id'),
    label: pointLabelText(input.label, 'label'),
    ...editOperationId(input),
  };
}

function pointMove(input: Record<string, unknown>): PointMove & { operationId?: string } {
  knownKeys(input, ['id', 'timeMs', 'operationId']);
  return {
    id: requiredString(input.id, 'id'),
    timeMs: requiredMs(input.timeMs, 'timeMs'),
    ...editOperationId(input),
  };
}

function pointList(input: Record<string, unknown>): PointQuery {
  knownKeys(input, ['manuscriptId', 'layerId']);
  if (input.manuscriptId === undefined && input.layerId === undefined) {
    throw new Error('desktop call points.list needs a manuscript or layer');
  }
  return {
    ...(input.manuscriptId === undefined
      ? {}
      : { manuscriptId: requiredString(input.manuscriptId, 'manuscriptId') }),
    ...(input.layerId === undefined ? {} : { layerId: requiredString(input.layerId, 'layerId') }),
  };
}

function lexemeNoteSave(input: Record<string, unknown>): {
  lexemeId: string;
  id?: string;
  senseId?: string;
  content: Record<string, string>;
  category?: ContentNoteCategory | null;
  provenance?: unknown;
} {
  knownKeys(input, ['lexemeId', 'id', 'senseId', 'content', 'category', 'provenance']);
  return {
    lexemeId: requiredString(input.lexemeId, 'lexemeId'),
    ...(input.id === undefined ? {} : { id: requiredString(input.id, 'id') }),
    ...(input.senseId === undefined ? {} : { senseId: requiredString(input.senseId, 'senseId') }),
    content: stringMap(input.content, 'content'),
    ...('category' in input ? { category: noteCategory(input.category) } : {}),
    ...('provenance' in input ? { provenance: input.provenance } : {}),
  };
}

function requiredIndex(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(`desktop call ${name} must be an index`);
  }
  return value;
}

function requiredMs(value: unknown, name: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error(`desktop call ${name} must be a whole millisecond`);
  }
  return value;
}

function optionalMs(value: unknown, name: string): number | null {
  if (value === undefined || value === null) return null;
  return requiredMs(value, name);
}

function modelRunStart(input: Record<string, unknown>): ModelRunStart {
  knownKeys(input, [
    'manuscriptId',
    'layerId',
    'modelId',
    'modelVersion',
    'manifestSha256',
    'params',
    'rangeStartMs',
    'rangeEndMs',
  ]);
  return {
    manuscriptId: requiredString(input.manuscriptId, 'manuscriptId'),
    layerId: requiredString(input.layerId, 'layerId'),
    modelId: requiredString(input.modelId, 'modelId'),
    modelVersion: requiredString(input.modelVersion, 'modelVersion'),
    manifestSha256: requiredString(input.manifestSha256, 'manifestSha256'),
    params: objectArg(input.params),
    rangeStartMs: requiredMs(input.rangeStartMs, 'rangeStartMs'),
    rangeEndMs: requiredMs(input.rangeEndMs, 'rangeEndMs'),
  };
}

function modelRunFinish(input: Record<string, unknown>): ModelRunFinish {
  const status = requiredString(input.status, 'status');
  const runId = requiredString(input.runId, 'runId');
  const chunkCount = requiredIndex(input.chunkCount, 'chunkCount');
  if (status === 'error') {
    knownKeys(input, ['runId', 'status', 'chunkCount', 'errorCode']);
    return {
      runId,
      status,
      chunkCount,
      errorCode: requiredString(input.errorCode, 'errorCode'),
    };
  }
  if (status === 'ok' || status === 'cancelled') {
    knownKeys(input, ['runId', 'status', 'chunkCount']);
    return { runId, status, chunkCount };
  }
  throw new Error('desktop call status must be a run status');
}

function previewCandidate(value: unknown, index: number): PreviewCandidateInput {
  const candidate = objectArg(value);
  knownKeys(candidate, ['chunkIndex', 'segmentIndex', 'mediaStart', 'mediaEnd', 'confidence']);
  const parsed = {
    chunkIndex: requiredIndex(candidate.chunkIndex, `candidates.${index}.chunkIndex`),
    segmentIndex: requiredIndex(candidate.segmentIndex, `candidates.${index}.segmentIndex`),
    mediaStart: requiredNumber(candidate.mediaStart, `candidates.${index}.mediaStart`),
    mediaEnd: requiredNumber(candidate.mediaEnd, `candidates.${index}.mediaEnd`),
  };
  if (candidate.confidence === undefined) return parsed;
  // Same range as `storedSegmentConfidence`; the contract stays free of runtime imports.
  const confidence = candidate.confidence;
  if (
    typeof confidence !== 'number' ||
    !Number.isFinite(confidence) ||
    confidence < 0 ||
    confidence > 1
  ) {
    throw new Error(`desktop call candidates.${index}.confidence must be a number`);
  }
  return { ...parsed, confidence };
}

function modelRunPreview(input: Record<string, unknown>): {
  runId: string;
  candidates: PreviewCandidateInput[];
} {
  knownKeys(input, ['runId', 'candidates']);
  if (!Array.isArray(input.candidates)) throw new Error('desktop call candidates must be an array');
  return {
    runId: requiredString(input.runId, 'runId'),
    candidates: input.candidates.map((item, index) => previewCandidate(item, index)),
  };
}

function modelRunAccept(input: Record<string, unknown>): {
  operationId: string;
  runId: string;
  chunkIndex: number;
  segmentIndex: number;
  mediaStart: number;
  mediaEnd: number;
  targetFingerprint: string;
  text: string;
} {
  knownKeys(input, [
    'operationId',
    'runId',
    'chunkIndex',
    'segmentIndex',
    'mediaStart',
    'mediaEnd',
    'targetFingerprint',
    'text',
  ]);
  return {
    operationId: requiredString(input.operationId, 'operationId'),
    runId: requiredString(input.runId, 'runId'),
    chunkIndex: requiredIndex(input.chunkIndex, 'chunkIndex'),
    segmentIndex: requiredIndex(input.segmentIndex, 'segmentIndex'),
    mediaStart: requiredNumber(input.mediaStart, 'mediaStart'),
    mediaEnd: requiredNumber(input.mediaEnd, 'mediaEnd'),
    targetFingerprint: requiredString(input.targetFingerprint, 'targetFingerprint'),
    text: requiredString(input.text, 'text'),
  };
}

function optionalQueryString(input: Record<string, unknown>, name: string): string | null {
  if (!(name in input) || input[name] === null) return null;
  if (typeof input[name] !== 'string') throw new Error(`desktop call ${name} must be a string`);
  return input[name];
}

function requiredLimit(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new Error('desktop call limit must be a positive integer');
  }
  return value;
}

function corpusCursor(value: unknown): CorpusQueryCursor | null {
  if (value === undefined || value === null) return null;
  const cursor = objectArg(value);
  knownKeys(cursor, ['manuscriptId', 'layerId', 'startTime', 'sortOrder', 'unitId']);
  if (!('startTime' in cursor))
    throw new Error('desktop call startTime must be a whole millisecond');
  return {
    manuscriptId: requiredString(cursor.manuscriptId, 'manuscriptId'),
    layerId: requiredString(cursor.layerId, 'layerId'),
    startTime: optionalMs(cursor.startTime, 'startTime'),
    ...(cursor.sortOrder === undefined
      ? {}
      : { sortOrder: requiredNumber(cursor.sortOrder, 'sortOrder') }),
    unitId: requiredString(cursor.unitId, 'unitId'),
  };
}

function corpusQuery(input: Record<string, unknown>): CorpusQuery {
  knownKeys(input, [
    'manuscriptId',
    'text',
    'form',
    'gloss',
    'pos',
    'lexemeId',
    'senseId',
    'limit',
    'cursor',
  ]);
  const lexemeId = optionalQueryString(input, 'lexemeId');
  const senseId = optionalQueryString(input, 'senseId');
  if ((lexemeId === null) !== (senseId === null)) {
    throw new Error('sense query needs lexemeId and senseId');
  }
  return {
    manuscriptId: optionalQueryString(input, 'manuscriptId'),
    text: optionalQueryString(input, 'text'),
    form: optionalQueryString(input, 'form'),
    gloss: optionalQueryString(input, 'gloss'),
    pos: optionalQueryString(input, 'pos'),
    lexemeId,
    senseId,
    limit: requiredLimit(input.limit),
    cursor: corpusCursor(input.cursor),
  };
}

/** ADR-0129: optional so older callers keep working; the desktop page always sends one. */
function editOperationId(input: Record<string, unknown>): { operationId?: string } {
  if (input.operationId === undefined) return {};
  return { operationId: requiredString(input.operationId, 'operationId') };
}

export const MAX_AUTO_SEGMENT_RANGES = 2048;

function unitAutoSegment(
  input: Record<string, unknown>,
): UnitAutoSegmentInput & { operationId?: string } {
  knownKeys(input, [
    'operationId',
    'manuscriptId',
    'layerId',
    'mediaId',
    'durationMs',
    'engine',
    'candidates',
  ]);
  if (!Array.isArray(input.candidates) || input.candidates.length > MAX_AUTO_SEGMENT_RANGES) {
    throw new Error('auto segment candidates are invalid');
  }
  const engine = input.engine;
  if (engine !== 'silero' && engine !== 'energy') throw new Error('auto segment engine is invalid');
  const durationMs = requiredMs(input.durationMs, 'durationMs');
  if (!Number.isSafeInteger(durationMs) || durationMs === 0)
    throw new Error('auto segment duration is invalid');
  return {
    ...editOperationId(input),
    manuscriptId: requiredString(input.manuscriptId, 'manuscriptId'),
    layerId: requiredString(input.layerId, 'layerId'),
    mediaId: requiredString(input.mediaId, 'mediaId'),
    durationMs,
    engine,
    candidates: input.candidates.map((value: unknown) => {
      const candidate = objectArg(value);
      knownKeys(candidate, ['startMs', 'endMs']);
      const startMs = requiredMs(candidate.startMs, 'startMs');
      const endMs = requiredMs(candidate.endMs, 'endMs');
      if (!Number.isSafeInteger(endMs) || startMs >= endMs)
        throw new Error('auto segment range is invalid');
      return { startMs, endMs };
    }),
  };
}

function unitCreate(input: Record<string, unknown>): UnitCreate & { operationId?: string } {
  knownKeys(input, [
    'operationId',
    'layerId',
    'textLayerId',
    'startMs',
    'endMs',
    'text',
    'speakerId',
    'parentUnitId',
    'fieldValues',
  ]);
  const startMs = optionalMs(input.startMs, 'startMs');
  const endMs = optionalMs(input.endMs, 'endMs');
  if ((startMs === null) !== (endMs === null)) throw new Error('unit time is invalid');
  return {
    layerId: requiredString(input.layerId, 'layerId'),
    ...(input.textLayerId === undefined
      ? {}
      : { textLayerId: requiredString(input.textLayerId, 'textLayerId') }),
    startMs,
    endMs,
    text: typeof input.text === 'string' ? input.text : requiredString(input.text, 'text'),
    ...('speakerId' in input ? { speakerId: optionalString(input.speakerId, 'speakerId') } : {}),
    ...('parentUnitId' in input
      ? { parentUnitId: optionalString(input.parentUnitId, 'parentUnitId') }
      : {}),
    ...('fieldValues' in input ? { fieldValues: fieldValueMap(input.fieldValues) } : {}),
    ...editOperationId(input),
  };
}

function recordField(input: Record<string, unknown>) {
  const field = UNIT_RECORD_KEYS.find((key) => key === input.field);
  const layerId = requiredString(input.layerId, 'layerId');
  if (field === undefined) throw new Error('desktop call record field is invalid');
  return { layerId, field };
}

function splitRecordChoices(raw: unknown): SplitRecordChoice[] {
  if (!Array.isArray(raw)) throw new Error('recordChoices must be an array');
  return raw.map((item) => {
    const row = objectArg(item);
    knownKeys(row, ['unitId', 'layerId', 'field', 'side']);
    if (row.side !== 'left' && row.side !== 'right' && row.side !== 'both')
      throw new Error('desktop call split record side is invalid');
    return { ...recordField(row), unitId: requiredString(row.unitId, 'unitId'), side: row.side };
  });
}

function mergeRecordChoices(raw: unknown): MergeRecordChoice[] {
  if (!Array.isArray(raw)) throw new Error('recordChoices must be an array');
  return raw.map((item) => {
    const row = objectArg(item);
    knownKeys(row, ['layerId', 'field', 'value']);
    const field = recordField(row);
    return {
      ...field,
      value:
        field.field === 'ungrammatical'
          ? unitGrammarMark(row.value)
          : unitRecordText(row.value, field.field),
    };
  });
}

function unitSplit(input: Record<string, unknown>): {
  rightFieldValues?: Record<string, Record<string, unknown>>;
  recipientSide?: 'left' | 'right' | 'both';
  recordChoices?: SplitRecordChoice[];
  clearAlignment?: boolean;
  childSplitIndex?: number;
  baseline?: string;
  formalCuts?: FormalCut[];
  unitId: string;
  time?: number;
  operationId?: string;
  textLayerId?: string;
  cutIndex?: number;
  rawInput?: string;
} {
  knownKeys(input, [
    'operationId',
    'unitId',
    'time',
    'textLayerId',
    'cutIndex',
    'rawInput',
    'baseline',
    'formalCuts',
    'childSplitIndex',
    'clearAlignment',
    'recipientSide',
    'rightFieldValues',
    'recordChoices',
  ]);
  if (input.rawInput !== undefined && typeof input.rawInput !== 'string') {
    throw new Error('desktop call rawInput must be a string');
  }
  const formalCuts =
    input.formalCuts === undefined
      ? undefined
      : (() => {
          if (!Array.isArray(input.formalCuts)) throw new Error('formalCuts must be an array');
          return input.formalCuts.map((value) => {
            const row = objectArg(value);
            knownKeys(row, ['layerId', 'cutIndex']);
            return {
              layerId: requiredString(row.layerId, 'layerId'),
              cutIndex: requiredNumber(row.cutIndex, 'cutIndex'),
            };
          });
        })();
  const side = input.recipientSide;
  if (side !== undefined && side !== 'left' && side !== 'right' && side !== 'both')
    throw Error('invalid recipient side');
  return {
    ...('rightFieldValues' in input
      ? {
          rightFieldValues: Object.fromEntries(
            Object.entries(fieldValueMap(input.rightFieldValues)).map(([unitId, values]) => [
              unitId,
              fieldValueMap(values),
            ]),
          ),
        }
      : {}),
    ...(side === undefined ? {} : { recipientSide: side }),
    ...(input.recordChoices === undefined
      ? {}
      : { recordChoices: splitRecordChoices(input.recordChoices) }),
    ...(input.clearAlignment === undefined
      ? {}
      : { clearAlignment: requiredFlag(input.clearAlignment, 'clearAlignment') }),
    ...(input.childSplitIndex === undefined
      ? {}
      : { childSplitIndex: requiredNumber(input.childSplitIndex, 'childSplitIndex') }),
    ...(input.baseline === undefined
      ? {}
      : { baseline: requiredString(input.baseline, 'baseline') }),
    ...(formalCuts === undefined
      ? {}
      : { formalCuts, baseline: requiredString(input.baseline, 'baseline') }),
    unitId: requiredString(input.unitId, 'unitId'),
    ...(input.time === undefined ? {} : { time: requiredNumber(input.time, 'time') }),
    ...editOperationId(input),
    ...(input.textLayerId === undefined
      ? {}
      : { textLayerId: requiredString(input.textLayerId, 'textLayerId') }),
    ...(input.cutIndex === undefined
      ? {}
      : { cutIndex: requiredNumber(input.cutIndex, 'cutIndex') }),
    ...(input.rawInput === undefined ? {} : { rawInput: input.rawInput }),
  };
}

function mergeSeparatorOf(value: unknown): string {
  if (typeof value !== 'string') throw new Error('desktop call separator must be a string');
  return value;
}

function unitMergePreview(input: Record<string, unknown>): {
  unitIds?: string[];
  keepId: string;
  removeId: string;
  discardAudioIds?: string[];
} {
  knownKeys(input, ['keepId', 'removeId', 'unitIds', 'discardAudioIds']);
  return {
    ...(input.unitIds === undefined ? {} : { unitIds: stringIds(input.unitIds, 'unitIds') }),
    keepId: requiredString(input.keepId, 'keepId'),
    removeId: requiredString(input.removeId, 'removeId'),
    ...(input.discardAudioIds === undefined
      ? {}
      : { discardAudioIds: stringIds(input.discardAudioIds, 'discardAudioIds') }),
  };
}

function unitMergeText(value: unknown, name: string): string {
  if (typeof value !== 'string') throw new Error(`desktop call ${name} must be a string`);
  return value;
}

function unitMerge(input: Record<string, unknown>): {
  recipientSource?: string;
  recordChoices?: MergeRecordChoice[];
  textOverrides?: { layerId: string; text: string }[];
  unitIds?: string[];
  keepId: string;
  removeId: string;
  operationId?: string;
  separator?: string;
  discardAudioIds?: string[];
  baseline?: string;
  textLayerId?: string;
  keepText?: string;
  removeText?: string;
} {
  knownKeys(input, [
    'recordChoices',
    'recipientSource',
    'keepId',
    'removeId',
    'unitIds',
    'operationId',
    'separator',
    'discardAudioIds',
    'baseline',
    'textLayerId',
    'keepText',
    'removeText',
    'textOverrides',
  ]);
  const textCount = [input.textLayerId, input.keepText, input.removeText].filter(
    (value) => value !== undefined,
  ).length;
  if (textCount !== 0 && textCount !== 3) throw new Error('desktop call merge text is incomplete');
  const textOverrides =
    input.textOverrides === undefined
      ? undefined
      : (() => {
          if (!Array.isArray(input.textOverrides))
            throw new Error('textOverrides must be an array');
          return input.textOverrides.map((value) => {
            const row = objectArg(value);
            return {
              layerId: requiredString(row.layerId, 'layerId'),
              text: unitMergeText(row.text, 'text'),
            };
          });
        })();
  return {
    ...(input.recipientSource === undefined
      ? {}
      : { recipientSource: requiredString(input.recipientSource, 'recipientSource') }),
    ...(input.recordChoices === undefined
      ? {}
      : { recordChoices: mergeRecordChoices(input.recordChoices) }),
    ...(textOverrides === undefined ? {} : { textOverrides }),
    ...(input.unitIds === undefined ? {} : { unitIds: stringIds(input.unitIds, 'unitIds') }),
    keepId: requiredString(input.keepId, 'keepId'),
    removeId: requiredString(input.removeId, 'removeId'),
    ...(input.operationId === undefined
      ? {}
      : { operationId: requiredString(input.operationId, 'operationId') }),
    ...(input.separator === undefined ? {} : { separator: mergeSeparatorOf(input.separator) }),
    ...(input.discardAudioIds === undefined
      ? {}
      : { discardAudioIds: stringIds(input.discardAudioIds, 'discardAudioIds') }),
    ...(input.baseline === undefined
      ? {}
      : { baseline: requiredString(input.baseline, 'baseline') }),
    ...(textCount === 0
      ? {}
      : {
          textLayerId: requiredString(input.textLayerId, 'textLayerId'),
          keepText: unitMergeText(input.keepText, 'keepText'),
          removeText: unitMergeText(input.removeText, 'removeText'),
        }),
  };
}

function unitBoundary(input: Record<string, unknown>): {
  leftId: string;
  rightId: string;
  time: number;
} {
  return {
    leftId: requiredString(input.leftId, 'leftId'),
    rightId: requiredString(input.rightId, 'rightId'),
    time: requiredNumber(input.time, 'time'),
  };
}

function unitSharedBoundary(input: Record<string, unknown>): {
  leftId: string;
  rightId: string;
  time: number;
  operationId?: string;
} {
  knownKeys(input, ['leftId', 'rightId', 'time', 'operationId']);
  return { ...unitBoundary(input), ...editOperationId(input) };
}

function timeEdge(value: unknown): 'start' | 'end' {
  if (value === 'start' || value === 'end') return value;
  throw new Error('desktop call edge is invalid');
}

function unitEdge(input: Record<string, unknown>): {
  unitId: string;
  edge: 'start' | 'end';
  time: number;
  operationId?: string;
} {
  knownKeys(input, ['unitId', 'edge', 'time', 'operationId']);
  return {
    unitId: requiredString(input.unitId, 'unitId'),
    edge: timeEdge(input.edge),
    time: requiredNumber(input.time, 'time'),
    ...editOperationId(input),
  };
}

function unitAssignTime(input: Record<string, unknown>): {
  unitId: string;
  startMs: number;
  endMs: number;
  operationId?: string;
} {
  knownKeys(input, ['unitId', 'startMs', 'endMs', 'operationId']);
  return {
    unitId: requiredString(input.unitId, 'unitId'),
    startMs: requiredNumber(input.startMs, 'startMs'),
    endMs: requiredNumber(input.endMs, 'endMs'),
    ...editOperationId(input),
  };
}

function manuscriptDetach(input: Record<string, unknown>): {
  id: string;
  baseline?: string;
  operationId?: string;
} {
  knownKeys(input, ['id', 'baseline', 'operationId']);
  return {
    id: requiredString(input.id, 'id'),
    ...(input.baseline === undefined
      ? {}
      : { baseline: requiredString(input.baseline, 'baseline') }),
    ...editOperationId(input),
  };
}

function unitMove(input: Record<string, unknown>): {
  unitId: string;
  delta: number;
  operationId?: string;
} {
  knownKeys(input, ['unitId', 'delta', 'operationId']);
  return {
    unitId: requiredString(input.unitId, 'unitId'),
    delta: requiredNumber(input.delta, 'delta'),
    ...editOperationId(input),
  };
}

function unitStack(input: Record<string, unknown>): {
  manuscriptId?: string;
  operationId?: string;
  reportStale?: boolean;
} {
  knownKeys(input, ['manuscriptId', 'operationId', 'reportStale']);
  return {
    ...(input.reportStale === undefined
      ? {}
      : { reportStale: requiredFlag(input.reportStale, 'reportStale') }),
    ...(input.manuscriptId === undefined
      ? {}
      : { manuscriptId: requiredString(input.manuscriptId, 'manuscriptId') }),
    ...editOperationId(input),
  };
}

function unitStackDrop(input: Record<string, unknown>): { manuscriptId?: string } {
  knownKeys(input, ['manuscriptId']);
  if (input.manuscriptId === undefined) return {};
  return { manuscriptId: requiredString(input.manuscriptId, 'manuscriptId') };
}

function languageTarget(raw: unknown, profile = false) {
  const value = objectArg(raw);
  knownKeys(
    value,
    profile ? ['id', 'expectedRevision', 'change'] : ['id', 'expectedRevision', 'confirmation'],
  );
  const expectedRevision = requiredNumber(value.expectedRevision, 'expectedRevision');
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0)
    throw Error('invalid language revision');
  return {
    id: configuredId(value.id, 'id'),
    expectedRevision,
    ...(value.confirmation === undefined
      ? {}
      : { confirmation: requiredString(value.confirmation, 'confirmation') }),
  };
}
function languageProfileEdit(raw: unknown) {
  const target = languageTarget(raw, true);
  const change = objectArg(objectArg(raw).change);
  if (change.action !== 'profile') throw Error('invalid language profile');
  objectArg(change.fields);
  return { ...target, change: change as Extract<LanguageEdit['change'], { action: 'profile' }> };
}
export function checkMetadataUpdate(raw: unknown, project = false): MetadataUpdate {
  const input = objectArg(raw);
  knownKeys(input, [
    'id',
    'expectedRevision',
    'operationId',
    'patch',
    ...(project ? [] : ['expectedGeneration']),
  ]);
  if (
    !project &&
    (!Number.isSafeInteger(input.expectedGeneration) || Number(input.expectedGeneration) < 0)
  )
    throw new Error('invalid manuscript generation');
  const revision = requiredNumber(input.expectedRevision, 'expectedRevision');
  if (!Number.isSafeInteger(revision) || revision < 0) throw new Error('invalid metadata revision');
  const patch = objectArg(input.patch);
  if (
    patch.description !== undefined &&
    patch.description !== null &&
    (typeof patch.description !== 'string' || patch.description.includes('\0'))
  )
    throw new Error('invalid metadata description');
  knownKeys(patch, [
    'title',
    'description',
    'objectLanguages',
    'workingLanguages',
    'newLanguages',
    'newOrthographies',
    'fieldValues',
    ...(project ? ['languageProfile', 'removeLanguages', 'languageDisplays'] : ['material']),
  ]);
  if (patch.removeLanguages !== undefined && !Array.isArray(patch.removeLanguages))
    throw Error('invalid language removals');
  return {
    id: configuredId(input.id, 'id'),
    expectedRevision: revision,
    ...(project ? {} : { expectedGeneration: Number(input.expectedGeneration) }),
    operationId: configuredId(input.operationId, 'operationId'),
    patch: {
      ...configuredLanguages(patch, { allowVarieties: project }),
      ...(patch.languageDisplays === undefined
        ? {}
        : { languageDisplays: languageDisplays(patch.languageDisplays) }),
      ...(patch.material === undefined
        ? {}
        : { material: inputChecks.checkMaterialEdit(patch.material) }),
      ...(patch.languageProfile === undefined
        ? {}
        : { languageProfile: languageProfileEdit(patch.languageProfile) }),
      ...(patch.removeLanguages === undefined
        ? {}
        : { removeLanguages: patch.removeLanguages.map((v: unknown) => languageTarget(v)) }),
      ...(patch.title === undefined ? {} : { title: originalTitle(patch.title) }),
      ...(patch.description === undefined
        ? {}
        : { description: patch.description?.trim() === '' ? null : patch.description }),
      ...(patch.fieldValues === undefined
        ? {}
        : { fieldValues: creationFieldValues(patch.fieldValues) }),
    },
  };
}

function checkedTextBasis(value: unknown): UnitTextBasis {
  const b = objectArg(value);
  if (
    typeof b.baseBody !== 'string' ||
    typeof b.baseTextId !== 'string' ||
    b.baseTextId.trim() === '' ||
    !Number.isSafeInteger(b.baseFormRevision) ||
    (b.baseFormRevision as number) < 0 ||
    typeof b.baseLayerLanguageBasis !== 'string' ||
    !/^[0-9a-f]{64}$/.test(b.baseLayerLanguageBasis) ||
    typeof b.baseRole !== 'string' ||
    b.baseRole.trim() === '' ||
    typeof b.basisNeedsReview !== 'boolean'
  )
    throw new Error('invalid text basis');
  return {
    baseBody: b.baseBody,
    baseTextId: b.baseTextId,
    baseFormRevision: b.baseFormRevision as number,
    baseLayerLanguageBasis: b.baseLayerLanguageBasis,
    baseRole: b.baseRole,
    basisNeedsReview: b.basisNeedsReview,
  };
}
function textReplacement(input: Record<string, unknown>): {
  replacement?: import('./textLanguageRanges').TextReplacement;
} {
  if (input.replacement === undefined) return {};
  const r = objectArg(input.replacement);
  knownKeys(r, ['start', 'end', 'text']);
  if (
    !Number.isSafeInteger(r.start) ||
    !Number.isSafeInteger(r.end) ||
    (r.start as number) < 0 ||
    (r.end as number) < (r.start as number) ||
    typeof r.text !== 'string'
  )
    throw new Error('invalid text replacement');
  return { replacement: { start: r.start as number, end: r.end as number, text: r.text } };
}
function carriedTextDraft(input: Record<string, unknown>): { draftBasis?: TextDraftBasis } {
  if (input.draftBasis === undefined) return {};
  const b = objectArg(input.draftBasis);
  knownKeys(b, [
    'baseBody',
    'baseTextId',
    'baseFormRevision',
    'baseLayerLanguageBasis',
    'baseRole',
    'basisNeedsReview',
    'rawInput',
  ]);
  if (b.rawInput !== undefined && typeof b.rawInput !== 'string')
    throw new Error('invalid queued draft');
  return {
    draftBasis: {
      ...checkedTextBasis(b),
      ...(b.rawInput === undefined ? {} : { rawInput: b.rawInput as string }),
    },
  };
}

function historyScope(value: unknown): HistoryScope {
  if (typeof value !== 'string' || !/^(project|manuscript)\/.+/.test(value))
    throw new Error('invalid history scope');
  return value as HistoryScope;
}
function historyRequest(input: Record<string, unknown>): HistoryRequest & { operationId: string } {
  knownKeys(input, ['scopeId', 'frameId', 'revisions', 'operationId']);
  return {
    ...historyBase(input),
    frameId: requiredString(input.frameId, 'frameId'),
    operationId: requiredString(input.operationId, 'operationId'),
  };
}
function historyEpoch(input: Record<string, unknown>) {
  const epoch = requiredNumber(input.epoch, 'epoch');
  if (!Number.isSafeInteger(epoch) || epoch < 0) throw new Error('invalid history epoch');
  return epoch;
}
function historyBase(input: Record<string, unknown>) {
  const revisions = objectArg(input.revisions);
  for (const [scope, revision] of Object.entries(revisions)) {
    historyScope(scope);
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)
      throw new Error('invalid history revision');
  }
  return { scopeId: historyScope(input.scopeId), revisions: revisions as Record<string, number> };
}
function jumpRequest(input: Record<string, unknown>): HistoryJumpRequest & { operationId: string } {
  knownKeys(input, ['scopeId', 'target', 'epoch', 'revisions', 'operationId']);
  const target = objectArg(input.target);
  knownKeys(target, target.kind === 'after' ? ['kind', 'frameId'] : ['kind']);
  if (target.kind !== 'after' && target.kind !== 'initial')
    throw new Error('invalid history target');
  return {
    ...historyBase(input),
    epoch: historyEpoch(input),
    operationId: requiredString(input.operationId, 'operationId'),
    target:
      target.kind === 'after'
        ? { kind: 'after', frameId: requiredString(target.frameId, 'frameId') }
        : { kind: 'initial' },
  };
}

const EDIT_RECEIPT_KINDS: readonly EditReceiptKind[] = [
  'assets.purge',
  'assets.delete',
  'assets.restore',
  'assets.reminder',
  'assets.patch',
  'assets.link',
  'assets.import',
  'assets.unlink',
  'annotationImport',
  'layerConversion',
  'layerCreate',
  'layerMetadata',
  'layers.setHosts',
  'layers.clearHosts',
  'layers.place',
  'layers.rename',
  'layers.setHeight',
  'layers.setStyle',
  'layers.move',
  'layers.replaceLaneLocks',
  'layers.clearLaneLocks',
  'layers.delete',
  'layers.restore',
  'recordings.transcribe',
  'media.create',
  'media.restoreRegistered',
  'media.delete',
  'media.reregister',
  'recordings.createPair',
  'recordings.attach',
  'recordings.detach',
  'unitRecord',
  'textLanguage',
  'manuscriptRestore',
  'manuscriptDelete',
  'autoSegment',
  'createUntimed',
  'saveAndNext',
  'createManuscript',
  'createText',
  'createConfigured',
  'reorder',
  'assignTime',
  'clearAlignment',
  'retime',
  'detachMedia',
  'attachMedia',
  'sourceAlignmentBegin',
  'sourceAlignmentSave',
  'sourceAlignmentCancel',
  'sourceAlignmentComplete',
  'sourceRangeReviewClear',
  'create',
  'moveEdge',
  'moveSharedBoundary',
  'moveUnit',
  'delete',
  'deleteMany',
  'undo',
  'redo',
  'split',
  'merge',
  'pointCreate',
  'pointLabel',
  'pointMove',
  'pointDelete',
  'skip',
  'skipMany',
  'certainty',
  'notes',
  'noteCreate',
  'viewText',
  'naming.edit',
  'projectMetadata',
  'manuscriptMetadata',
  'historyJump',
  'historyUndo',
  'historyRedo',
  'languageEnsure',
  'fieldworkBatch',
  'materialTermUpdate',
  'languageUpdate',
  'orthographyCreate',
  'orthographyUpdate',
  'bridgeCreate',
  'bridgeUpdate',
  'customFields.setUnitValue',
  'customFields.removeUnitValue',
  'customFields.setValue',
  'customFields.removeValue',
  'customFields.createDefinition',
  'customFields.updateDefinition',
  'customFields.addOption',
  'customFields.updateOptionLabel',
  'customFields.importDefinition',
  'customFields.migrateDefinition',
  'lexicon.saveEntry',
  'lexicon.removeSense',
  'lexicon.linkSense',
  'lexicon.replaceTokenLink',
  'lexicon.clearTokenLink',
  'lexicon.createLinkedEntry',
  'notes.saveLexeme',
  'noteUpdate',
  'noteDelete',
  'sources.create',
  'conversations.create',
  'messages.append',
  'messages.update',
  'messages.clear',
  'analysis.apply',
  'analysis.segmentWords',
  'analysis.segmentMorphemes',
  'analysis.import',
  'analysis.accept',
  'analysis.restore',
  'analysis.split',
  'analysis.merge',
  'participantSave',
  'speakerCreate',
  'createAndAssign',
  'assign',
  'clearSpeaker',
];

function editInspect(input: Record<string, unknown>): {
  operationId: string;
  kind: EditReceiptKind;
  payload: Record<string, unknown>;
} {
  knownKeys(input, ['operationId', 'kind', 'payload']);
  const kind = EDIT_RECEIPT_KINDS.find((item) => item === input.kind);
  if (kind === undefined) throw new Error('desktop call kind is invalid');
  return {
    operationId: requiredString(input.operationId, 'operationId'),
    kind,
    payload: objectArg(input.payload),
  };
}

function unitTimeDraft(input: Record<string, unknown>): {
  unitId: string;
  edge: 'start' | 'end';
  rawInput: string;
  baseMs: number;
  issue: string | null;
} {
  knownKeys(input, ['unitId', 'edge', 'rawInput', 'baseMs', 'issue']);
  if (typeof input.rawInput !== 'string') throw new Error('desktop call rawInput must be a string');
  return {
    unitId: requiredString(input.unitId, 'unitId'),
    edge: timeEdge(input.edge),
    rawInput: input.rawInput,
    baseMs: requiredNumber(input.baseMs, 'baseMs'),
    issue: input.issue === null ? null : requiredString(input.issue, 'issue'),
  };
}

function recordingKind(value: unknown): RecordingKind {
  if (value === 'voice' || value === 'oral') return value;
  throw new Error('desktop call kind is invalid');
}

function attachmentKind(value: unknown): AttachmentKind {
  if (value === 'image' || value === 'audio' || value === 'document' || value === 'other')
    return value;
  throw new Error('attachment kind is invalid');
}

function attachmentBytes(value: unknown): Uint8Array {
  if (value instanceof Uint8Array) return value;
  throw new Error('attachment bytes are invalid');
}

function attachmentPublish(input: Record<string, unknown>): AttachmentPublish {
  knownKeys(input, ['lexemeId', 'displayName', 'kind', 'mimeType', 'bytes', 'operationId']);
  return {
    lexemeId: requiredString(input.lexemeId, 'lexemeId'),
    displayName: requiredString(input.displayName, 'displayName'),
    kind: attachmentKind(input.kind),
    mimeType: requiredString(input.mimeType, 'mimeType'),
    bytes: attachmentBytes(input.bytes),
    operationId: requiredString(input.operationId, 'operationId'),
  };
}

const CUSTOM_FIELD_DEFINITION_KEYS = [
  'targetType',
  'name',
  'description',
  'placeholder',
  'helpText',
  'fieldType',
  'required',
  'defaultValue',
  'pattern',
  'minValue',
  'maxValue',
  'targetTypes',
  'cardinality',
  'minItems',
  'maxItems',
  'sortOrder',
  'options',
] as const;

const CUSTOM_FIELD_UPDATE_KEYS = [
  'id',
  'expectedRevision',
  'name',
  'description',
  'placeholder',
  'helpText',
  'fieldType',
  'required',
  'defaultValue',
  'pattern',
  'minValue',
  'maxValue',
  'targetTypes',
  'cardinality',
  'minItems',
  'maxItems',
  'sortOrder',
] as const;

function checkedEdit<T>(check: (input: Record<string, unknown>) => T) {
  return (input: Record<string, unknown>) => {
    const { operationId, ...fields } = input;
    return { ...check(fields), ...editOperationId({ operationId }) };
  };
}
function allowEdit(input: Record<string, unknown>, keys: readonly string[]) {
  const { operationId, ...fields } = input;
  return { ...allow(fields, keys), ...editOperationId({ operationId }) };
}
function allow(input: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  knownKeys(input, keys);
  return input;
}

function sourceField(
  value: unknown,
  name: 'label' | 'externalId',
): { expectedRevision: number; value: string } | undefined {
  if (value === undefined) return undefined;
  const record = objectArg(value);
  knownKeys(record, ['expectedRevision', 'value']);
  const expectedRevision = requiredNumber(record.expectedRevision, `${name}.expectedRevision`);
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) {
    throw new Error(`desktop call ${name}.expectedRevision must be a revision`);
  }
  return { expectedRevision, value: requiredString(record.value, `${name}.value`) };
}

function sourceCreate(input: Record<string, unknown>): SourceCreate {
  knownKeys(input, ['label', 'externalId', 'mediaId', 'fieldValues']);
  const mediaId = input.mediaId === undefined ? null : optionalString(input.mediaId, 'mediaId');
  return {
    label: requiredString(input.label, 'label'),
    externalId: requiredString(input.externalId, 'externalId'),
    mediaId,
    ...('fieldValues' in input ? { fieldValues: fieldValueMap(input.fieldValues) } : {}),
  };
}

function sourcePatch(input: Record<string, unknown>): SourcePatch {
  knownKeys(input, ['operationId', 'id', 'label', 'externalId']);
  const label = sourceField(input.label, 'label');
  const externalId = sourceField(input.externalId, 'externalId');
  if (label === undefined && externalId === undefined) throw new Error('source patch is empty');
  return {
    operationId: requiredString(input.operationId, 'operationId'),
    id: requiredString(input.id, 'id'),
    ...(label === undefined ? {} : { label }),
    ...(externalId === undefined ? {} : { externalId }),
  };
}

function definitionIdOf(input: Record<string, unknown>): { definitionId: string } {
  knownKeys(input, ['definitionId']);
  return { definitionId: requiredString(input.definitionId, 'definitionId') };
}

function speakerPatch(input: Record<string, unknown>): SpeakerPatch {
  knownKeys(input, [
    'operationId',
    'id',
    'projectRoles',
    'catalogLanguages',
    ...inputChecks.profileFields,
  ]);
  const patch: SpeakerPatch = {
    operationId: speakerOperationId(input),
    id: requiredString(input.id, 'id'),
  };
  for (const key of inputChecks.profileFields) {
    const value = input[key];
    if (value === undefined) continue;
    if (key === 'education') {
      const education = speakerEnum(value, key, [
        'none',
        'preschool',
        'primary',
        'lowerSecondary',
        'upperSecondary',
        'vocational',
        'associate',
        'bachelor',
        'master',
        'doctorate',
        'other',
        'unknown',
      ]);
      if (education) patch.education = education;
    } else if (key === 'consentStatus') {
      const status = speakerEnum(value, key, ['granted', 'refused', 'withdrawn']);
      if (status) patch.consentStatus = status;
    } else if (key === 'accessRights') {
      const access = speakerEnum(value, key, ['open', 'restricted', 'confidential']);
      if (access) patch.accessRights = access;
    } else if (key === 'notes') {
      const notes = speakerNotes(value);
      if (notes) patch.notes = notes;
    } else if (key === 'birthYear' || key === 'residenceYears' || key === 'schoolYears') {
      const record = objectArg(value);
      knownKeys(record, ['expectedRevision', 'value']);
      const n = record.value;
      if (
        n !== null &&
        (!inputChecks.isParticipantYears(n) ||
          (key === 'birthYear' && (!Number.isInteger(n) || n < 1 || n > 9999)))
      )
        throw Error('desktop call ' + key + '.value is invalid');
      patch[key] = { expectedRevision: revisionOf(record.expectedRevision, key), value: n };
    } else if (key === 'code') {
      const record = objectArg(value);
      knownKeys(record, ['expectedRevision', 'value']);
      patch.code = {
        expectedRevision: revisionOf(record.expectedRevision, key),
        value: requiredString(record.value, 'code'),
      };
    } else {
      const text = speakerText(value, key, true);
      if (text) patch[key] = text;
    }
  }
  for (const key of ['projectRoles', 'catalogLanguages'] as const) {
    if (input[key] === undefined) continue;
    const record = objectArg(input[key]);
    knownKeys(record, ['expectedRevision', 'value']);
    const ids = record.value;
    if (
      (key === 'projectRoles' || ids !== null) &&
      (!Array.isArray(ids) ||
        ids.some((v) => typeof v !== 'string' || v.trim() === '') ||
        new Set(ids).size !== ids.length)
    )
      throw Error('desktop call ' + key + '.value must be unique ids');
    patch[key] = { expectedRevision: revisionOf(record.expectedRevision, key), value: ids };
  }
  if (Object.keys(patch).length === 2) throw Error('speaker patch is empty');
  return patch;
}

export function speakerText(
  value: unknown,
  name: string,
  nullable: boolean,
): { expectedRevision: number; value: string | null } | undefined {
  if (value === undefined) return undefined;
  const record = objectArg(value);
  knownKeys(record, ['expectedRevision', 'value']);
  const text = record.value;
  if (text === null && nullable) {
    return { expectedRevision: revisionOf(record.expectedRevision, name), value: null };
  }
  return {
    expectedRevision: revisionOf(record.expectedRevision, name),
    value: requiredString(text, `${name}.value`),
  };
}

export function speakerEnum<T extends string>(
  value: unknown,
  name: string,
  allowed: readonly T[],
): { expectedRevision: number; value: T | null } | undefined {
  if (value === undefined) return undefined;
  const record = objectArg(value);
  knownKeys(record, ['expectedRevision', 'value']);
  const item = record.value;
  if (item === null)
    return { expectedRevision: revisionOf(record.expectedRevision, name), value: null };
  if (typeof item !== 'string' || !allowed.includes(item as T)) {
    throw new Error(`desktop call ${name}.value is invalid`);
  }
  return { expectedRevision: revisionOf(record.expectedRevision, name), value: item as T };
}

export function speakerNotes(
  value: unknown,
): { expectedRevision: number; value: Record<string, string> | null } | undefined {
  if (value === undefined) return undefined;
  const record = objectArg(value);
  knownKeys(record, ['expectedRevision', 'value']);
  if (record.value === null) {
    return { expectedRevision: revisionOf(record.expectedRevision, 'notes'), value: null };
  }
  return {
    expectedRevision: revisionOf(record.expectedRevision, 'notes'),
    value: stringMap(record.value, 'notes.value'),
  };
}

export function revisionOf(value: unknown, name: string): number {
  const revision = requiredNumber(value, `${name}.expectedRevision`);
  if (!Number.isInteger(revision) || revision < 0) {
    throw new Error(`desktop call ${name}.expectedRevision must be a revision`);
  }
  return revision;
}

function stringIds(value: unknown, name: string): string[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`desktop call ${name} must be a list`);
  if (value.some((item) => typeof item !== 'string' || item.length === 0)) {
    throw new Error(`desktop call ${name} must be a list`);
  }
  return value as string[];
}

type AssignmentInput = { unitIds: string[]; operationId: string; assignmentBasis: string };

function speakerOperationId(input: Record<string, unknown>) {
  const operationId = requiredString(input.operationId, 'operationId');
  if (operationId.trim() === '') throw new Error('operationId is empty');
  return operationId;
}

function assignmentInput(input: Record<string, unknown>): AssignmentInput {
  const operationId = speakerOperationId(input);
  const assignmentBasis = requiredString(input.assignmentBasis, 'assignmentBasis');
  const unitIds = stringIds(input.unitIds, 'unitIds');
  if (unitIds.length === 0 || new Set(unitIds).size !== unitIds.length)
    throw new Error('speaker targets are invalid');
  return { operationId, assignmentBasis, unitIds };
}

function laneLockList(input: Record<string, unknown>): { manuscriptId: string } {
  knownKeys(input, ['manuscriptId']);
  return { manuscriptId: requiredString(input.manuscriptId, 'manuscriptId') };
}

function laneLockReplace(input: Record<string, unknown>): {
  layerId: string;
  locks: { speakerId: string; laneIndex: number }[];
} {
  knownKeys(input, ['layerId', 'locks']);
  if (!Array.isArray(input.locks)) throw new Error('desktop call locks must be a list');
  return {
    layerId: requiredString(input.layerId, 'layerId'),
    locks: input.locks.map((lock) => {
      if (typeof lock !== 'object' || lock === null || Array.isArray(lock)) {
        throw new Error('desktop call locks must be a list');
      }
      const row = lock as Record<string, unknown>;
      knownKeys(row, ['speakerId', 'laneIndex']);
      return {
        speakerId: requiredString(row.speakerId, 'speakerId'),
        laneIndex: requiredNumber(row.laneIndex, 'laneIndex'),
      };
    }),
  };
}

function laneLockClear(input: Record<string, unknown>): {
  layerId: string;
  speakerIds: string[];
} {
  knownKeys(input, ['layerId', 'speakerIds']);
  return {
    layerId: requiredString(input.layerId, 'layerId'),
    speakerIds: stringIds(input.speakerIds, 'speakerIds'),
  };
}

function conversationPatch(input: Record<string, unknown>): ConversationPatch {
  knownKeys(input, [
    'operationId',
    'id',
    'title',
    'mode',
    'providerId',
    'model',
    'archived',
    'clearedAt',
  ]);
  const title = speakerText(input.title, 'title', false);
  const providerId = speakerText(input.providerId, 'providerId', true);
  const model = speakerText(input.model, 'model', true);
  const clearedAt = speakerText(input.clearedAt, 'clearedAt', true);
  const mode = speakerEnum(input.mode, 'mode', ['assistant', 'analysis', 'review']);
  const archived = conversationArchived(input.archived);
  const patch: ConversationPatch = {
    operationId: requiredString(input.operationId, 'operationId'),
    id: requiredString(input.id, 'id'),
  };
  if (title !== undefined) {
    if (typeof title.value !== 'string')
      throw new Error('desktop call title.value must be a string');
    patch.title = { expectedRevision: title.expectedRevision, value: title.value };
  }
  if (mode !== undefined) patch.mode = mode;
  if (providerId !== undefined) patch.providerId = providerId;
  if (model !== undefined) patch.model = model;
  if (archived !== undefined) patch.archived = archived;
  if (clearedAt !== undefined) patch.clearedAt = clearedAt;
  if (Object.keys(patch).length === 2) throw new Error('conversation patch is empty');
  return patch;
}

function conversationArchived(
  value: unknown,
): { expectedRevision: number; value: boolean | null } | undefined {
  if (value === undefined) return undefined;
  const record = objectArg(value);
  knownKeys(record, ['expectedRevision', 'value']);
  const archived = record.value;
  if (archived !== null && typeof archived !== 'boolean') {
    throw new Error('desktop call archived.value must be a boolean');
  }
  return { expectedRevision: revisionOf(record.expectedRevision, 'archived'), value: archived };
}

function conversationCreate(input: Record<string, unknown>): ConversationCreate {
  knownKeys(input, ['title', 'fieldValues']);
  return {
    title: requiredString(input.title, 'title'),
    ...('fieldValues' in input ? { fieldValues: fieldValueMap(input.fieldValues) } : {}),
  };
}

function messageAppend(input: Record<string, unknown>): MessageAppend {
  knownKeys(input, ['id', 'conversationId', 'role', 'body', 'fieldValues']);
  return {
    ...(input.id === undefined ? {} : { id: requiredString(input.id, 'id') }),
    conversationId: requiredString(input.conversationId, 'conversationId'),
    role: messageRole(input.role),
    body: requiredString(input.body, 'body'),
    ...('fieldValues' in input ? { fieldValues: fieldValueMap(input.fieldValues) } : {}),
  };
}

function messageRole(value: unknown): MessageAppend['role'] {
  if (value === 'system' || value === 'user' || value === 'assistant' || value === 'tool') {
    return value;
  }
  throw new Error('desktop call role must be a message role');
}

function bibliographyPatch(input: Record<string, unknown>): BibliographyPatch {
  knownKeys(input, [
    'operationId',
    'id',
    'title',
    'authors',
    'year',
    'publisher',
    'doi',
    'url',
    'citationKey',
    'sourceType',
    'notes',
    'accessRights',
  ]);
  const title = speakerText(input.title, 'title', false);
  const publisher = speakerText(input.publisher, 'publisher', true);
  const doi = speakerText(input.doi, 'doi', true);
  const url = speakerText(input.url, 'url', true);
  const citationKey = speakerText(input.citationKey, 'citationKey', true);
  const year = bibliographyYear(input.year);
  const authors = bibliographyAuthors(input.authors);
  const sourceType = speakerEnum(input.sourceType, 'sourceType', [
    'book',
    'article',
    'thesis',
    'fieldnotes',
    'grammar',
    'other',
  ]);
  const accessRights = speakerEnum(input.accessRights, 'accessRights', [
    'open',
    'restricted',
    'confidential',
  ]);
  const notes = speakerNotes(input.notes);
  const patch: BibliographyPatch = {
    operationId: requiredString(input.operationId, 'operationId'),
    id: requiredString(input.id, 'id'),
  };
  if (title !== undefined) {
    if (typeof title.value !== 'string')
      throw new Error('desktop call title.value must be a string');
    patch.title = { expectedRevision: title.expectedRevision, value: title.value };
  }
  if (authors !== undefined) patch.authors = authors;
  if (year !== undefined) patch.year = year;
  if (publisher !== undefined) patch.publisher = publisher;
  if (doi !== undefined) patch.doi = doi;
  if (url !== undefined) patch.url = url;
  if (citationKey !== undefined) patch.citationKey = citationKey;
  if (sourceType !== undefined) patch.sourceType = sourceType;
  if (notes !== undefined) patch.notes = orderedNotes(notes);
  if (accessRights !== undefined) patch.accessRights = accessRights;
  if (Object.keys(patch).length === 2) throw new Error('bibliography patch is empty');
  return patch;
}

function bibliographyYear(
  value: unknown,
): { expectedRevision: number; value: number | null } | undefined {
  if (value === undefined) return undefined;
  const record = objectArg(value);
  knownKeys(record, ['expectedRevision', 'value']);
  const year = record.value;
  if (year !== null && (typeof year !== 'number' || !Number.isInteger(year))) {
    throw new Error('desktop call year.value must be a year');
  }
  return { expectedRevision: revisionOf(record.expectedRevision, 'year'), value: year };
}

function bibliographyAuthors(
  value: unknown,
): { expectedRevision: number; value: string[] | null } | undefined {
  if (value === undefined) return undefined;
  const record = objectArg(value);
  knownKeys(record, ['expectedRevision', 'value']);
  const authors = record.value;
  if (authors === null) {
    return { expectedRevision: revisionOf(record.expectedRevision, 'authors'), value: null };
  }
  if (
    !Array.isArray(authors) ||
    authors.some((item) => typeof item !== 'string' || item.length === 0)
  ) {
    throw new Error('desktop call authors.value must be author names');
  }
  return {
    expectedRevision: revisionOf(record.expectedRevision, 'authors'),
    value: authors as string[],
  };
}

function orderedNotes(patch: { expectedRevision: number; value: Record<string, string> | null }): {
  expectedRevision: number;
  value: Record<string, string> | null;
} {
  if (patch.value === null) return patch;
  const keys = Object.keys(patch.value).sort();
  if (keys.length === 0 || keys.some((key) => patch.value?.[key]?.length === 0)) {
    throw new Error('desktop call notes.value must be notes');
  }
  const ordered: Record<string, string> = {};
  for (const key of keys) ordered[key] = patch.value[key] ?? '';
  return { expectedRevision: patch.expectedRevision, value: ordered };
}

function fingerprintString(value: unknown): string {
  if (typeof value !== 'string') throw new Error('desktop call graphFingerprint must be a string');
  return value;
}

function analysisCredentials(input: Record<string, unknown>): AnalysisCredentials {
  const expected = objectArg(input.expected);
  knownKeys(expected, ['manuscriptGeneration', 'analysisGeneration', 'graphFingerprint']);
  return {
    manuscriptGeneration: requiredNumber(expected.manuscriptGeneration, 'manuscriptGeneration'),
    analysisGeneration: requiredNumber(expected.analysisGeneration, 'analysisGeneration'),
    graphFingerprint: fingerprintString(expected.graphFingerprint),
  };
}

function analysisImport(input: Record<string, unknown>): {
  unitId: string;
  expected: AnalysisCredentials;
  nodes: unknown[];
  relations: unknown[];
  removeNodes: unknown[];
  removeRelations: unknown[];
} {
  knownKeys(input, ['unitId', 'expected', 'nodes', 'relations', 'removeNodes', 'removeRelations']);
  return {
    unitId: requiredString(input.unitId, 'unitId'),
    expected: analysisCredentials(input),
    nodes: listArg(input.nodes, 'nodes'),
    relations: listArg(input.relations, 'relations'),
    removeNodes: listArg(input.removeNodes, 'removeNodes'),
    removeRelations: listArg(input.removeRelations, 'removeRelations'),
  };
}

function listArg(value: unknown, name: string): unknown[] {
  if (value === undefined) return [];
  if (!Array.isArray(value)) throw new Error(`desktop call ${name} must be a list`);
  return value;
}

function analysisSubmit(input: Record<string, unknown>): {
  unitId: string;
  graph: unknown;
  expected: AnalysisCredentials;
  definitionRevisions: { definitionId: string; revision: number }[];
} {
  knownKeys(input, ['unitId', 'graph', 'expected', 'definitionRevisions']);
  return {
    unitId: requiredString(input.unitId, 'unitId'),
    graph: input.graph,
    expected: analysisCredentials(input),
    definitionRevisions: revisionBasis(input.definitionRevisions),
  };
}

function revisionBasis(value: unknown): { definitionId: string; revision: number }[] {
  if (!Array.isArray(value)) throw new Error('custom field revision does not match');
  return value.map((item) => {
    const record = objectArg(item);
    knownKeys(record, ['definitionId', 'revision']);
    return {
      definitionId: requiredString(record.definitionId, 'definitionId'),
      revision: requiredNumber(record.revision, 'revision'),
    };
  });
}

function analysisCandidate(input: Record<string, unknown>): {
  candidateId: string;
  expected: AnalysisCredentials;
} {
  knownKeys(input, ['candidateId', 'expected']);
  return {
    candidateId: requiredString(input.candidateId, 'candidateId'),
    expected: analysisCredentials(input),
  };
}

function analysisRestore(input: Record<string, unknown>): {
  candidateId: string;
  expected: AnalysisCredentials;
  conversions?: unknown[];
} {
  knownKeys(input, ['candidateId', 'expected', 'conversions']);
  return {
    candidateId: requiredString(input.candidateId, 'candidateId'),
    expected: analysisCredentials(input),
    ...(input.conversions === undefined
      ? {}
      : { conversions: listArg(input.conversions, 'conversions') }),
  };
}

function analysisSplit(input: Record<string, unknown>): {
  unitId: string;
  nodeId: string;
  into: [unknown, unknown];
  expected: AnalysisCredentials;
} {
  knownKeys(input, ['unitId', 'nodeId', 'into', 'expected']);
  if (!Array.isArray(input.into) || input.into.length !== 2) {
    throw new Error('desktop call into must be a pair');
  }
  return {
    unitId: requiredString(input.unitId, 'unitId'),
    nodeId: requiredString(input.nodeId, 'nodeId'),
    into: [input.into[0], input.into[1]],
    expected: analysisCredentials(input),
  };
}

function analysisMerge(input: Record<string, unknown>): {
  unitId: string;
  nodeIds: [string, string];
  into: unknown;
  expected: AnalysisCredentials;
} {
  knownKeys(input, ['unitId', 'nodeIds', 'into', 'expected']);
  if (!Array.isArray(input.nodeIds) || input.nodeIds.length !== 2) {
    throw new Error('desktop call nodeIds must be a pair');
  }
  return {
    unitId: requiredString(input.unitId, 'unitId'),
    nodeIds: [
      requiredString(input.nodeIds[0], 'nodeIds'),
      requiredString(input.nodeIds[1], 'nodeIds'),
    ],
    into: input.into,
    expected: analysisCredentials(input),
  };
}

function analysisApply(input: Record<string, unknown>): {
  unitId: string;
  expected: { manuscriptGeneration: number; analysisGeneration: number; graphFingerprint: string };
  changes: unknown[];
} {
  knownKeys(input, ['unitId', 'expected', 'changes']);
  const expected = objectArg(input.expected);
  knownKeys(expected, ['manuscriptGeneration', 'analysisGeneration', 'graphFingerprint']);
  if (!Array.isArray(input.changes)) throw new Error('desktop call changes must be a list');
  return {
    unitId: requiredString(input.unitId, 'unitId'),
    expected: {
      manuscriptGeneration: requiredNumber(expected.manuscriptGeneration, 'manuscriptGeneration'),
      analysisGeneration: requiredNumber(expected.analysisGeneration, 'analysisGeneration'),
      graphFingerprint: requiredString(expected.graphFingerprint, 'graphFingerprint'),
    },
    changes: input.changes,
  };
}

function unitIdOf(input: Record<string, unknown>): { unitId: string } {
  knownKeys(input, ['unitId']);
  return { unitId: requiredString(input.unitId, 'unitId') };
}

function exportFile(input: Record<string, unknown>): { grantId: string } {
  knownKeys(input, ['grantId']);
  return { grantId: requiredString(input.grantId, 'grantId') };
}

function exportManuscript(input: Record<string, unknown>): {
  grantId: string;
  manuscriptId: string;
} {
  knownKeys(input, ['grantId', 'manuscriptId']);
  return {
    grantId: requiredString(input.grantId, 'grantId'),
    manuscriptId: requiredString(input.manuscriptId, 'manuscriptId'),
  };
}

function importChoices(raw: unknown): import('./annotationParticipants').ImportPeople {
  const value = objectArg(raw);
  knownKeys(value, ['basis', 'choices']);
  if (!Array.isArray(value.choices)) throw Error('invalid import participants');
  return {
    basis: requiredString(value.basis, 'basis'),
    choices: value.choices.map((item) => {
      const row = objectArg(item);
      const source = requiredString(row.source, 'source');
      if (row.create === true) {
        knownKeys(row, ['source', 'create']);
        return { source, create: true as const };
      }
      knownKeys(row, ['source', 'existing', 'revision']);
      return {
        source,
        existing: requiredString(row.existing, 'existing'),
        revision: requiredString(row.revision, 'revision'),
      };
    }),
  };
}

function exchangeImport(input: Record<string, unknown>): {
  grantId: string;
  rolesGrantId?: string;
  importFingerprint?: string;
  configuration?: AnnotationImportFields;
  participants?: ReturnType<typeof importChoices>;
  operationId?: string;
} {
  knownKeys(input, [
    'grantId',
    'rolesGrantId',
    'configuration',
    'participants',
    'operationId',
    'importFingerprint',
  ]);
  const fingerprint = input.importFingerprint;
  if (
    fingerprint !== undefined &&
    (typeof fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(fingerprint))
  )
    throw Error('invalid import fingerprint');
  const rolesGrantId =
    input.rolesGrantId === undefined
      ? undefined
      : requiredString(input.rolesGrantId, 'rolesGrantId');
  return {
    ...editOperationId(input),
    ...(input.participants === undefined
      ? {}
      : { participants: importChoices(input.participants) }),
    ...(input.configuration === undefined
      ? {}
      : { configuration: inputChecks.checkAnnotationImportFields(input.configuration) }),
    grantId: requiredString(input.grantId, 'grantId'),
    ...(fingerprint === undefined ? {} : { importFingerprint: fingerprint }),
    ...(rolesGrantId === undefined ? {} : { rolesGrantId }),
  };
}

function clearTextInput(
  input: Record<string, unknown>,
  writing = false,
): { textLayerId?: string; fingerprint?: string } {
  if (input.textLayerId === undefined) {
    if (input.fingerprint !== undefined) throw new Error('textLayerId is required');
    return {};
  }
  return {
    textLayerId: requiredString(input.textLayerId, 'textLayerId'),
    ...(writing ? { fingerprint: requiredString(input.fingerprint, 'fingerprint') } : {}),
  };
}

export const desktopOperations = {
  'metadata.languageUses': spec<
    'read',
    {
      id: string;
      kind: 'project' | 'manuscript';
      objectLanguages: LanguageSelection[];
      workingLanguages: LanguageSelection[];
    },
    MetadataLanguageUse[]
  >(
    'read',
    (input) => {
      knownKeys(input, ['id', 'kind', 'objectLanguages', 'workingLanguages']);
      if (input.kind !== 'project' && input.kind !== 'manuscript')
        throw new Error('invalid metadata kind');
      return {
        id: configuredId(input.id, 'id'),
        kind: input.kind,
        objectLanguages: configuredMembers(input.objectLanguages),
        workingLanguages: configuredMembers(input.workingLanguages),
      };
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'metadata.languageUses',
      id: 'cli.languageUses',
      domain: 'metadata',
    },
  ),
  'assets.previewPurge': spec<'read', { assetId: string }, ReturnType<typeof previewAssetPurge>>(
    'read',
    inputChecks.checkAssetId,
  ),
  'assets.purge': spec<'history', AssetLifecycleEdit, AssetPurgeResult>(
    'history',
    inputChecks.checkAssetLifecycle,
  ),
  'assets.previewDelete': spec<
    'read',
    { assetId: string },
    ReturnType<typeof previewAssetDeletion>
  >('read', inputChecks.checkAssetId),
  'assets.delete': spec<'undoable', AssetLifecycleEdit, AssetSnapshot>(
    'undoable',
    inputChecks.checkAssetLifecycle,
  ),
  'assets.restore': spec<'undoable', AssetLifecycleEdit, AssetSnapshot>(
    'undoable',
    inputChecks.checkAssetLifecycle,
  ),
  'assets.reminder': spec<'preserve', AssetLifecycleEdit, AssetSnapshot>(
    'preserve',
    inputChecks.checkAssetLifecycle,
    'unit',
    undefined,
    {
      method: 'assets.reminder',
      receipt: 'assets.reminder',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'assets.reminders': spec<'read', Record<string, never>, ProjectAssetRow[]>(
    'read',
    inputChecks.checkAssetReminders,
    'unit',
    {
      command: 'assets.reminders',
      id: 'cli.assetReminders',
      domain: 'assets',
      entry: 'cli',
      filtered: true,
    },
  ),
  'assets.inspect': spec<'read', { assetId: string }, AssetContentInfo>(
    'read',
    inputChecks.checkAssetId,
  ),
  'assets.preview': spec<
    'read',
    { assetId: string },
    Awaited<ReturnType<typeof previewProjectAsset>>
  >('read', inputChecks.checkAssetId),
  'assets.releasePreview': spec<'read', { previewId: string }, { released: true }>(
    'read',
    inputChecks.checkAssetPreviewRelease,
  ),
  'assets.reconnect': spec<'preserve', AssetReconnect, { assetId: string; status: 'ready' }>(
    'preserve',
    inputChecks.checkAssetReconnect,
  ),
  'naming.list': spec<'read', Record<string, never>, NamingPreset[]>(
    'read',
    (input) => {
      knownKeys(input, []);
      return {};
    },
    'none',
    {
      entry: 'cli',
      filtered: true,
      command: 'naming.list',
      id: 'cli.namingPresets',
      domain: 'naming',
    },
  ),
  'naming.previewManuscript': spec<
    'read',
    ManuscriptPreviewInput,
    ReturnType<typeof previewManuscriptName>
  >('read', inputChecks.checkManuscriptPreview, 'none', {
    entry: 'cli',
    filtered: true,
    command: 'naming.previewManuscript',
    id: 'cli.manuscriptPreview',
    domain: 'naming',
    detail: true,
  }),
  'naming.previewFile': spec<'read', FilePreviewInput, ReturnType<typeof previewFileImport>>(
    'read',
    inputChecks.checkFilePreview,
    'none',
  ),
  'naming.preview': spec<'read', PresetPreviewInput, ReturnType<typeof previewPresetImport>>(
    'read',
    inputChecks.checkPresetPreview,
    'none',
    {
      entry: 'cli',
      filtered: true,
      command: 'naming.preview',
      id: 'cli.namingPreview',
      domain: 'naming',
      detail: true,
    },
  ),
  'naming.edit': spec<'undoable', PresetEdit, NamingPreset | null>(
    'undoable',
    inputChecks.checkPresetEdit,
    'none',
    undefined,
    { method: 'naming.edit', receipt: 'naming.edit', operationId: 'required', preview: 'required' },
  ),
  'assets.import': spec<'undoable', AssetImport, AssetSnapshot>(
    'undoable',
    inputChecks.checkAssetImport,
  ),
  'assets.candidate': spec<'read', { candidateId: string }, AssetCandidateView>(
    'read',
    inputChecks.checkAssetCandidate,
  ),
  'assets.cancelImport': spec<'read', { candidateId: string }, { cancelled: true }>(
    'read',
    inputChecks.checkAssetCandidate,
  ),
  'assets.get': spec<
    'read',
    { assetId: string },
    AssetSnapshot & Pick<AssetCatalogItem, 'sensitivity'>
  >('read', inputChecks.checkAssetId, 'unit', {
    command: 'assets.get',
    id: 'cli.asset',
    domain: 'assets',
    entry: 'cli',
    filtered: true,
    detail: true,
  }),
  'assets.targets': spec<'read', AssetTargetSearch, ReturnType<typeof searchAssetTargets>>(
    'read',
    inputChecks.checkAssetTargetSearch,
    'unit',
    {
      command: 'assets.targets',
      id: 'cli.assetTargets',
      domain: 'assets',
      entry: 'cli',
      filtered: true,
    },
  ),
  'assets.uses': spec<'read', { assetId: string }, ReturnType<typeof readAssetUses>>(
    'read',
    inputChecks.checkAssetId,
    'unit',
    { command: 'assets.uses', id: 'cli.assetUses', domain: 'assets', entry: 'cli', filtered: true },
  ),
  'assets.manuscriptAttachments': spec<
    'read',
    { manuscriptId: string },
    ReturnType<typeof readManuscriptAttachments>
  >('read', inputChecks.checkManuscriptAttachments, 'unit', {
    command: 'assets.manuscriptAttachments',
    id: 'cli.assetAttachments',
    domain: 'assets',
    entry: 'cli',
    filtered: true,
  }),
  'assets.catalog': spec<
    'read',
    { query: string; deleted: boolean; assetId?: string },
    AssetCatalogItem[]
  >(
    'read',
    ({ assetId, ...filters }) => ({
      ...inputChecks.checkAssetList(filters),
      ...(assetId === undefined ? {} : { assetId: configuredId(assetId, 'assetId') }),
    }),
    'unit',
    {
      command: 'assets.catalog',
      id: 'cli.assetCatalog',
      domain: 'assets',
      entry: 'cli',
      filtered: true,
    },
  ),
  'assets.list': spec<'read', { query: string; deleted: boolean }, ProjectAssetRow[]>(
    'read',
    inputChecks.checkAssetList,
  ),
  'assets.patch': spec<'undoable', AssetPatch, AssetSnapshot>(
    'undoable',
    inputChecks.checkAssetPatch,
    'unit',
    undefined,
    {
      method: 'assets.patch',
      receipt: 'assets.patch',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'assets.link': spec<'undoable', AssetLinkCreate, AssetSnapshot>(
    'undoable',
    inputChecks.checkAssetLink,
    'unit',
    undefined,
    { method: 'assets.link', receipt: 'assets.link', operationId: 'required', preview: 'required' },
  ),
  'assets.linkPatch': spec<'undoable', AssetLinkPatch, AssetSnapshot>(
    'undoable',
    inputChecks.checkAssetLinkPatch,
  ),
  'assets.unlink': spec<'undoable', AssetLinkEdit, AssetSnapshot>(
    'undoable',
    inputChecks.checkAssetUnlink,
  ),
  'metadata.languageRemoval': spec<'read', { ids: string[] }, LanguageRemoval[]>(
    'read',
    (input) => {
      knownKeys(input, ['ids']);
      const ids = viewStrings(input.ids, 'ids');
      if (ids.length === 0) throw Error('missing language ids');
      return { ids };
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'metadata.languageRemoval',
      id: 'cli.languageRemoval',
      domain: 'metadata',
    },
  ),
  'project.metadata.get': spec<'read', { id: string }, MetadataSnapshot>(
    'read',
    (input) => {
      knownKeys(input, ['id']);
      return { id: requiredString(input.id, 'id') };
    },
    'unit',
    {
      id: 'cli.projectMetadata',
      domain: 'project',
      command: 'project.metadata.get',
      entry: 'cli',
      detail: true,
    },
  ),
  'project.metadata.update': spec<'undoable', MetadataUpdate, MetadataSnapshot>(
    'undoable',
    (input) => checkMetadataUpdate(input, true),
    'unit',
    undefined,
    {
      method: 'project.metadata.update',
      receipt: 'projectMetadata',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'manuscripts.metadata.get': spec<'read', { id: string }, MetadataSnapshot>(
    'read',
    (input) => {
      knownKeys(input, ['id']);
      return { id: requiredString(input.id, 'id') };
    },
    'unit',
    {
      id: 'cli.manuscriptMetadata',
      domain: 'manuscripts',
      command: 'manuscripts.metadata.get',
      entry: 'cli',
      detail: true,
    },
  ),
  'manuscripts.metadata.update': spec<'undoable', MetadataUpdate, MetadataSnapshot>(
    'undoable',
    checkMetadataUpdate,
    'unit',
    undefined,
    {
      method: 'manuscripts.metadata.update',
      receipt: 'manuscriptMetadata',
      operationId: 'required',
      preview: 'required',
    },
  ),

  'history.state': spec<'read', { scopeId: HistoryScope }, ReturnType<typeof historyState>>(
    'read',
    (input) => {
      knownKeys(input, ['scopeId']);
      return { scopeId: historyScope(input.scopeId) };
    },
  ),
  'history.readSummary': spec<
    'read',
    { scopeId: HistoryScope },
    ReturnType<typeof readHistorySummary>
  >('read', (input) => {
    knownKeys(input, ['scopeId']);
    return { scopeId: historyScope(input.scopeId) };
  }),
  'history.jump': spec<
    'history',
    HistoryJumpRequest & { operationId: string },
    ReturnType<typeof jumpHistory>
  >('history', jumpRequest),
  'history.drop': spec<'history', HistoryDropRequest, boolean>('history', (input) => {
    knownKeys(input, ['scopeId', 'epoch', 'revisions', 'direction', 'frameId']);
    if (input.direction !== 'undo' && input.direction !== 'redo')
      throw new Error('invalid history direction');
    return {
      ...historyBase(input),
      epoch: historyEpoch(input),
      direction: input.direction,
      frameId: requiredString(input.frameId, 'frameId'),
    };
  }),
  'history.undo': spec<
    'history',
    HistoryRequest & { operationId: string },
    ReturnType<typeof replaySessionHistory>
  >('history', historyRequest),
  'history.redo': spec<
    'history',
    HistoryRequest & { operationId: string },
    ReturnType<typeof replaySessionHistory>
  >('history', historyRequest),

  'project.overview': spec<'read', Record<string, never>, ProjectOverview>(
    'read',
    (input) => {
      knownKeys(input, []);
      return {} as Record<string, never>;
    },
    'unit',
    {
      summary: { id: 'cli.inspect', domain: 'project', command: 'inspect', branch: 'counts' },
      full: {
        entry: 'cli',
        filtered: true,
        command: 'project.overview',
        id: 'cli.projectOverview',
        domain: 'project',
        detail: true,
      },
    },
  ),
  'project.get': spec<'read', Record<string, never>, ProjectIdentity | null>(
    'read',
    (input) => {
      knownKeys(input, []);
      return {} as Record<string, never>;
    },
    'unit',
    { id: 'cli.project', domain: 'project', command: 'project.get', entry: 'cli', detail: true },
  ),
  'project.location': spec<'read', Record<string, never>, string>('read', (input) => {
    knownKeys(input, []);
    return {};
  }),
  'layers.listLanguageMembers': spec<'read', { id: string }, LayerMetadataView['members']>(
    'read',
    (input) => {
      knownKeys(input, ['id']);
      return { id: requiredString(input.id, 'id') };
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'layers.listLanguageMembers',
      id: 'cli.layerLanguages',
      domain: 'layers',
    },
  ),
  'layers.metadata.get': spec<'read', { id: string }, LayerMetadataView>(
    'read',
    (input) => {
      knownKeys(input, ['id']);
      return { id: requiredString(input.id, 'id') };
    },
    'unit',
    {
      id: 'cli.layerMetadata',
      domain: 'layers',
      command: 'layers.metadata.get',
      entry: 'cli',
      detail: true,
    },
  ),
  'layers.metadata.preview': spec<
    'read',
    { id: string; patch: LayerMetadataPatch },
    ReturnType<typeof previewLayerMetadata>
  >('read', (input) => {
    knownKeys(input, ['id', 'patch']);
    return { id: requiredString(input.id, 'id'), patch: checkLayerMetadataPatch(input.patch) };
  }),
  'layers.metadata.update': spec<'undoable', LayerMetadataUpdate, LayerMetadataView>(
    'undoable',
    (input) => {
      knownKeys(input, ['id', 'operationId', 'baseline', 'patch']);
      return {
        id: requiredString(input.id, 'id'),
        operationId: requiredString(input.operationId, 'operationId'),
        baseline: requiredString(input.baseline, 'baseline'),
        patch: checkLayerMetadataPatch(input.patch),
      };
    },
    'unit',
    undefined,
    {
      method: 'layers.metadata.update',
      receipt: 'layerMetadata',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'layers.conversionOptions': spec<
    'read',
    { inputLayerId: string },
    import('../../types/orthographyConversion').ConversionOptions
  >(
    'read',
    (input) => {
      knownKeys(input, ['inputLayerId']);
      return { inputLayerId: requiredString(input.inputLayerId, 'inputLayerId') };
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'layers.conversionOptions',
      id: 'cli.conversionOptions',
      domain: 'layers',
      detail: true,
    },
  ),
  'layers.previewConversion': spec<
    'read',
    import('../../types/orthographyConversion').ConversionInput & {
      page: number;
      locateBlocked: boolean;
    },
    import('../../types/orthographyConversion').ConversionPreview
  >(
    'read',
    (input) => {
      knownKeys(input, [
        'inputLayerId',
        'manuscriptId',
        'name',
        'targets',
        'fieldValues',
        'page',
        'locateBlocked',
      ]);
      const page = input.page;
      if (typeof page !== 'number' || !Number.isSafeInteger(page) || page < 0)
        throw Error('invalid page');
      return { ...conversionArgs(input), page, locateBlocked: input.locateBlocked === true };
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'layers.previewConversion',
      id: 'cli.previewConversion',
      domain: 'layers',
    },
  ),
  'layers.convert': spec<
    'undoable',
    import('../../types/orthographyConversion').ConversionCommit & { operationId: string },
    import('../../types/orthographyConversion').ConversionResult
  >('undoable', (input) => {
    knownKeys(input, [
      'inputLayerId',
      'manuscriptId',
      'name',
      'targets',
      'fieldValues',
      'baseline',
      'operationId',
    ]);
    return {
      ...conversionArgs(input),
      operationId: requiredString(input.operationId, 'operationId'),
      baseline: requiredString(input.baseline, 'baseline'),
    };
  }),
  'layers.create': spec<'undoable', LayerCreate & { operationId?: string }, Layer>(
    'undoable',
    checkLayerCreate,
    'unit',
    undefined,
    {
      method: 'layers.create',
      receipt: 'layerCreate',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'layers.list': spec<'read', { manuscriptId: string }, Layer[]>(
    'read',
    (input) => ({
      manuscriptId: requiredString(input.manuscriptId, 'manuscriptId'),
    }),
    'unit',
    { id: 'cli.layers', domain: 'layers', command: 'layers.list', entry: 'cli' },
  ),
  'layers.listLinks': spec<'read', { manuscriptId: string }, LayerLink[]>(
    'read',
    (input) => {
      knownKeys(input, ['manuscriptId']);
      return { manuscriptId: requiredString(input.manuscriptId, 'manuscriptId') };
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'layers.listLinks',
      id: 'cli.layerLinks',
      domain: 'layers',
    },
  ),
  'layers.previewHosts': spec<'read', LayerHostsSet, LayerHostsPreview>('read', checkLayerHostsSet),
  'layers.setHosts': spec<'undoable', LayerHostsSet & { operationId?: string }, LayerLink[]>(
    'undoable',
    layerEdit(checkLayerHostsSet),
    'unit',
    undefined,
    {
      method: 'layers.setHosts',
      receipt: 'layers.setHosts',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'layers.clearHosts': spec<
    'undoable',
    LayerHostsClear & { operationId?: string },
    { layerId: string }
  >('undoable', layerEdit(checkLayerHostsClear), 'unit', undefined, {
    method: 'layers.clearHosts',
    receipt: 'layers.clearHosts',
    operationId: 'required',
    preview: 'required',
  }),
  'layers.place': spec<'undoable', LayerPlace & { operationId?: string }, { layerId: string }>(
    'undoable',
    layerEdit(checkLayerPlace),
    'unit',
    undefined,
    {
      method: 'layers.place',
      receipt: 'layers.place',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'layers.rename': spec<'undoable', LayerRename & { operationId?: string }, Layer>(
    'undoable',
    layerEdit(checkLayerRename),
    'unit',
    undefined,
    {
      method: 'layers.rename',
      receipt: 'layers.rename',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'layers.setHeight': spec<'undoable', LayerHeight & { operationId?: string }, Layer>(
    'undoable',
    layerEdit(checkLayerHeight),
  ),
  'layers.setStyle': spec<'undoable', LayerStyle & { operationId?: string }, Layer>(
    'undoable',
    layerEdit(checkLayerStyle),
  ),
  'layers.move': spec<'undoable', LayerMove & { operationId?: string }, Layer>(
    'undoable',
    layerEdit(checkLayerMove),
  ),
  'layers.delete': spec<'undoable', LayerDelete & { operationId?: string }, { id: string }>(
    'undoable',
    layerEdit(checkLayerDelete),
  ),
  'layers.listDeleted': spec<'read', Record<string, never>, DeletedLayer[]>('read', (input) => {
    knownKeys(input, []);
    return {} as Record<string, never>;
  }),
  'layers.restore': spec<
    'undoable',
    { id: string; operationId?: string; defaultConflict?: LayerDefaultRestore },
    Layer
  >('undoable', (input) => {
    knownKeys(input, ['id', 'defaultConflict', 'operationId']);
    const base = { id: requiredString(input.id, 'id'), ...editOperationId(input) };
    if (input.defaultConflict === undefined) return base;
    const conflict = objectArg(input.defaultConflict);
    knownKeys(conflict, ['choice', 'expectedId']);
    if (conflict.choice !== 'keep' && conflict.choice !== 'replace')
      throw new Error('layer default choice is invalid');
    return {
      ...base,
      defaultConflict: {
        choice: conflict.choice,
        expectedId: requiredString(conflict.expectedId, 'expectedId'),
      },
    };
  }),
  'units.record.get': spec<'read', UnitRecordTarget, UnitRecord>(
    'read',
    (input) => {
      knownKeys(input, ['unitId', 'textLayerId', 'includeForms']);
      return {
        ...unitRecordTarget(input),
        ...(input.includeForms === undefined
          ? {}
          : {
              includeForms: requiredFlag(input.includeForms, 'includeForms'),
            }),
      };
    },
    'unit',
    {
      id: 'cli.unitRecord',
      domain: 'units',
      command: 'units.record.get',
      entry: 'cli',
      detail: true,
    },
  ),
  'units.record.update': spec<'undoable', UnitRecordUpdate, UnitRecord>(
    'undoable',
    checkUnitRecordUpdate,
    'unit',
    undefined,
    {
      method: 'units.record.update',
      receipt: 'unitRecord',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'units.setSkipProcessing': spec<
    'undoable',
    { unitId: string; skip: boolean; operationId?: string },
    Unit
  >(
    'undoable',
    (input) => {
      knownKeys(input, ['unitId', 'skip', 'operationId']);
      if (typeof input.skip !== 'boolean') throw new Error('desktop call skip must be a boolean');
      return {
        unitId: requiredString(input.unitId, 'unitId'),
        skip: input.skip,
        ...(input.operationId === undefined
          ? {}
          : { operationId: requiredString(input.operationId, 'operationId') }),
      };
    },
    'unit',
    undefined,
    {
      method: 'units.setSkipProcessing',
      receipt: 'skip',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'units.setCertainty': spec<
    'undoable',
    {
      unitIds: string[];
      textLayerId: string;
      value: 'not_understood' | 'uncertain' | 'certain' | null;
      operationId?: string;
    },
    Unit[]
  >(
    'undoable',
    (input) => {
      knownKeys(input, ['unitIds', 'textLayerId', 'value', 'operationId']);
      if (
        input.value !== null &&
        input.value !== 'not_understood' &&
        input.value !== 'uncertain' &&
        input.value !== 'certain'
      )
        throw new Error('invalid certainty');
      return {
        unitIds: stringIds(input.unitIds, 'unitIds'),
        textLayerId: requiredString(input.textLayerId, 'textLayerId'),
        value: input.value,
        ...(input.operationId === undefined
          ? {}
          : { operationId: requiredString(input.operationId, 'operationId') }),
      };
    },
    'unit',
    undefined,
    {
      method: 'units.setCertainty',
      receipt: 'certainty',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'units.setManySkipProcessing': spec<
    'undoable',
    { unitIds: string[]; skip: boolean; operationId?: string },
    Unit[]
  >(
    'undoable',
    (input) => {
      knownKeys(input, ['unitIds', 'skip', 'operationId']);
      if (!Array.isArray(input.unitIds) || input.unitIds.length === 0)
        throw new Error('processing targets are empty');
      if (typeof input.skip !== 'boolean') throw new Error('desktop call skip must be a boolean');
      return {
        unitIds: input.unitIds.map((id) => requiredString(id, 'unitId')),
        skip: input.skip,
        ...(input.operationId === undefined
          ? {}
          : { operationId: requiredString(input.operationId, 'operationId') }),
      };
    },
    'unit',
    undefined,
    {
      method: 'units.setManySkipProcessing',
      receipt: 'skipMany',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'units.updateText': spec<
    'replace-on-success',
    {
      unitId: string;
      textLayerId?: string;
      text: string;
      operationId?: string;
      groupId?: string;
      replacement?: import('./textLanguageRanges').TextReplacement;
      draftBasis?: TextDraftBasis;
      resolveDraft?: { baseBody: string; currentBody: string; rawInput: string };
    },
    Unit
  >('replace-on-success', (input) => {
    if (input.draftBasis === undefined) throw new Error('text edit is not prepared');
    if (typeof input.text !== 'string') throw new Error('desktop call text must be a string');
    const resolution = input.resolveDraft === undefined ? undefined : objectArg(input.resolveDraft);
    if (
      resolution &&
      [resolution.baseBody, resolution.currentBody, resolution.rawInput].some(
        (value) => typeof value !== 'string',
      )
    )
      throw new Error('invalid draft resolution');
    const checked = {
      ...carriedTextDraft(input),
      ...textReplacement(input),
      ...(input.groupId === undefined ? {} : { groupId: requiredString(input.groupId, 'groupId') }),
      ...(resolution === undefined
        ? {}
        : {
            resolveDraft: {
              baseBody: resolution.baseBody as string,
              currentBody: resolution.currentBody as string,
              rawInput: resolution.rawInput as string,
            },
          }),
      unitId: requiredString(input.unitId, 'unitId'),
      ...(input.textLayerId === undefined
        ? {}
        : { textLayerId: requiredString(input.textLayerId, 'textLayerId') }),
      text: input.text,
    };
    if (input.operationId === undefined) return checked;
    return { ...checked, operationId: requiredString(input.operationId, 'operationId') };
  }),
  'units.language.get': spec<'read', { unitId: string; textLayerId: string }, TextLanguageState>(
    'read',
    (input) => {
      knownKeys(input, ['unitId', 'textLayerId']);
      return {
        unitId: requiredString(input.unitId, 'unitId'),
        textLayerId: requiredString(input.textLayerId, 'textLayerId'),
      };
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'units.language.get',
      id: 'cli.unitLanguage',
      domain: 'units',
      detail: true,
    },
  ),
  'units.language.mark': spec<
    'undoable',
    {
      unitId: string;
      textLayerId: string;
      basis: UnitTextBasis;
      start: number;
      end: number;
      languageId: string | null;
      pendingOnly?: boolean;
      operationId: string;
    },
    TextLanguageState
  >(
    'undoable',
    (input) => {
      knownKeys(input, [
        'unitId',
        'textLayerId',
        'basis',
        'pendingOnly',
        'start',
        'end',
        'languageId',
        'operationId',
      ]);
      if (!Number.isSafeInteger(input.start) || !Number.isSafeInteger(input.end))
        throw new Error('invalid text language selection');
      if (input.pendingOnly !== undefined && typeof input.pendingOnly !== 'boolean')
        throw new Error('invalid pending language repair');
      return {
        ...(input.pendingOnly !== undefined ? { pendingOnly: input.pendingOnly } : {}),
        unitId: requiredString(input.unitId, 'unitId'),
        textLayerId: requiredString(input.textLayerId, 'textLayerId'),
        basis: checkedTextBasis(input.basis),
        start: input.start as number,
        end: input.end as number,
        languageId:
          input.languageId === null ? null : requiredString(input.languageId, 'languageId'),
        operationId: requiredString(input.operationId, 'operationId'),
      };
    },
    'unit',
    undefined,
    {
      method: 'units.language.mark',
      receipt: 'textLanguage',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'units.prepareTextEdit': spec<
    'preserve',
    { unitId: string; textLayerId?: string },
    UnitTextBasis
  >('preserve', (input) => {
    knownKeys(input, ['unitId', 'textLayerId']);
    return {
      unitId: requiredString(input.unitId, 'unitId'),
      ...(input.textLayerId === undefined
        ? {}
        : { textLayerId: requiredString(input.textLayerId, 'textLayerId') }),
    };
  }),
  'units.readTextDraft': spec<
    'read',
    { unitId: string; textLayerId?: string },
    UnitTextDraft | null
  >('read', (input) => {
    knownKeys(input, ['unitId', 'textLayerId']);
    return {
      unitId: requiredString(input.unitId, 'unitId'),
      ...(input.textLayerId === undefined
        ? {}
        : { textLayerId: requiredString(input.textLayerId, 'textLayerId') }),
    };
  }),
  'units.putTextDraft': spec<
    'preserve',
    UnitTextBasis & { unitId: string; textLayerId?: string; rawInput: string },
    UnitTextDraft | null
  >('preserve', (input) => {
    knownKeys(input, [
      'unitId',
      'textLayerId',
      'rawInput',
      'baseBody',
      'baseTextId',
      'baseFormRevision',
      'baseLayerLanguageBasis',
      'baseRole',
      'basisNeedsReview',
    ]);
    if (typeof input.rawInput !== 'string') throw new Error('invalid raw input');
    return {
      ...checkedTextBasis(input),
      unitId: requiredString(input.unitId, 'unitId'),
      rawInput: input.rawInput,
      ...(input.textLayerId === undefined
        ? {}
        : { textLayerId: requiredString(input.textLayerId, 'textLayerId') }),
    };
  }),
  'units.inspectTextSave': spec<
    'read',
    {
      operationId: string;
      unitId: string;
      textLayerId?: string;
      text: string;
      replacement?: import('./textLanguageRanges').TextReplacement;
      draftBasis?: TextDraftBasis;
    },
    'committed' | 'not-submitted' | 'conflict'
  >('read', (input) => {
    knownKeys(input, ['operationId', 'unitId', 'textLayerId', 'text', 'draftBasis', 'replacement']);
    if (typeof input.text !== 'string') throw new Error('desktop call text must be a string');
    return {
      ...carriedTextDraft(input),
      ...textReplacement(input),
      operationId: requiredString(input.operationId, 'operationId'),
      unitId: requiredString(input.unitId, 'unitId'),
      ...(input.textLayerId === undefined
        ? {}
        : { textLayerId: requiredString(input.textLayerId, 'textLayerId') }),
      text: input.text,
    };
  }),
  'units.discardTextDraft': spec<'preserve', { unitId: string; textLayerId?: string }, null>(
    'preserve',
    (input) => {
      knownKeys(input, ['unitId', 'textLayerId']);
      return {
        unitId: requiredString(input.unitId, 'unitId'),
        ...(input.textLayerId === undefined
          ? {}
          : { textLayerId: requiredString(input.textLayerId, 'textLayerId') }),
      };
    },
  ),
  'media.finishCleanup': spec<'preserve', { id: string; operationId: string }, MediaCleanup>(
    'preserve',
    (input) => {
      knownKeys(input, ['id', 'operationId']);
      return {
        id: requiredString(input.id, 'id'),
        operationId: requiredString(input.operationId, 'operationId'),
      };
    },
  ),
  'media.create': spec<'undoable', MediaCreate & { operationId?: string }, Media>(
    'undoable',
    (input) => ({
      ...editOperationId(input),
      ...(input.filename === undefined
        ? {}
        : { filename: requiredString(input.filename, 'filename') }),
      relpath: requiredString(input.relpath, 'relpath'),
      sha256: requiredString(input.sha256, 'sha256'),
      duration: requiredNumber(input.duration, 'duration'),
      ...('fieldValues' in input ? { fieldValues: fieldValueMap(input.fieldValues) } : {}),
    }),
  ),

  'recordings.createPair': spec<
    'undoable',
    RecordingPairInput & { operationId?: string },
    RecordingPair
  >('undoable', (input) => {
    knownKeys(input, ['hostLayerId', 'kind', 'audioName', 'textName', 'operationId']);
    return {
      ...editOperationId(input),
      hostLayerId: requiredString(input.hostLayerId, 'hostLayerId'),
      kind: recordingKind(input.kind),
      audioName: stringMap(input.audioName, 'audioName'),
      textName: stringMap(input.textName, 'textName'),
    };
  }),
  'recordings.attach': spec<'undoable', RecordingAttach, { fileId: string; audioId: string }>(
    'undoable',
    (input) => {
      knownKeys(input, ['unitId', 'layerId', 'mimeType', 'bytes', 'operationId']);
      return {
        unitId: requiredString(input.unitId, 'unitId'),
        layerId: requiredString(input.layerId, 'layerId'),
        mimeType: requiredString(input.mimeType, 'mimeType'),
        bytes: attachmentBytes(input.bytes),
        operationId: requiredString(input.operationId, 'operationId'),
      };
    },
  ),
  'recordings.detach': spec<
    'undoable',
    { unitId: string; layerId: string; audioId?: string; operationId?: string },
    { fileId: string }
  >('undoable', (input) => {
    knownKeys(input, ['unitId', 'layerId', 'audioId', 'operationId']);
    return {
      ...editOperationId(input),
      unitId: requiredString(input.unitId, 'unitId'),
      layerId: requiredString(input.layerId, 'layerId'),
      ...(input.audioId === undefined ? {} : { audioId: requiredString(input.audioId, 'audioId') }),
    };
  }),
  'recordings.read': spec<
    'read',
    { unitId: string; layerId: string; audioId?: string },
    { mimeType: string; bytes: Uint8Array }
  >('read', (input) => {
    knownKeys(input, ['unitId', 'layerId', 'audioId']);
    return {
      unitId: requiredString(input.unitId, 'unitId'),
      layerId: requiredString(input.layerId, 'layerId'),
      ...(input.audioId === undefined ? {} : { audioId: requiredString(input.audioId, 'audioId') }),
    };
  }),
  'recordings.list': spec<'read', { layerId: string }, RecordingClipRef[]>(
    'read',
    (input) => {
      knownKeys(input, ['layerId']);
      return { layerId: requiredString(input.layerId, 'layerId') };
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'recordings.list',
      id: 'cli.recordings',
      domain: 'recordings',
    },
  ),
  'recordings.listTargets': spec<'read', { layerId: string }, TranscriptionTargetList>(
    'read',
    (input) => {
      knownKeys(input, ['layerId']);
      return { layerId: requiredString(input.layerId, 'layerId') };
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'recordings.listTargets',
      id: 'cli.recordingTargets',
      domain: 'recordings',
    },
  ),
  'recordings.planTranscription': spec<
    'read',
    { unitId: string; layerId: string; targetLayerId: string },
    TranscriptionPlan
  >(
    'read',
    (input) => {
      knownKeys(input, ['unitId', 'layerId', 'targetLayerId']);
      return {
        unitId: requiredString(input.unitId, 'unitId'),
        layerId: requiredString(input.layerId, 'layerId'),
        targetLayerId: requiredString(input.targetLayerId, 'targetLayerId'),
      };
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'recordings.planTranscription',
      id: 'cli.recordingPlan',
      domain: 'recordings',
      detail: true,
    },
  ),
  'recordings.transcribe': spec<
    'undoable',
    {
      unitId: string;
      layerId: string;
      audioId?: string;
      targetLayerId: string;
      targetUnitId?: string;
      createUnit?: boolean;
      confirmHost?: boolean;
      confirmLonger?: boolean;
      operationId?: string;
    },
    { textLayerId: string }
  >('undoable', (input) => {
    knownKeys(input, [
      'unitId',
      'layerId',
      'audioId',
      'targetLayerId',
      'targetUnitId',
      'createUnit',
      'confirmHost',
      'confirmLonger',
      'operationId',
    ]);
    return {
      unitId: requiredString(input.unitId, 'unitId'),
      layerId: requiredString(input.layerId, 'layerId'),
      targetLayerId: requiredString(input.targetLayerId, 'targetLayerId'),
      ...(input.audioId === undefined ? {} : { audioId: requiredString(input.audioId, 'audioId') }),
      ...(input.targetUnitId === undefined
        ? {}
        : { targetUnitId: requiredString(input.targetUnitId, 'targetUnitId') }),
      ...(input.createUnit === undefined
        ? {}
        : { createUnit: requiredFlag(input.createUnit, 'createUnit') }),
      ...(input.confirmHost === undefined
        ? {}
        : { confirmHost: requiredFlag(input.confirmHost, 'confirmHost') }),
      ...(input.confirmLonger === undefined
        ? {}
        : { confirmLonger: requiredFlag(input.confirmLonger, 'confirmLonger') }),
      ...editOperationId(input),
    };
  }),
  'media.delete': spec<'undoable', { id: string; operationId?: string }, RecordingDeletion>(
    'undoable',
    (input) => {
      knownKeys(input, ['id', 'operationId']);
      return { ...editOperationId(input), id: requiredString(input.id, 'id') };
    },
  ),
  'media.previewDelete': spec<'read', { id: string }, RecordingDeletePreview>('read', (input) => {
    knownKeys(input, ['id']);
    return { id: requiredString(input.id, 'id') };
  }),
  'media.showReminder': spec<'preserve', { id: string }, DeletionReminder>('preserve', (input) => {
    knownKeys(input, ['id']);
    return { id: requiredString(input.id, 'id') };
  }),
  'media.reregister': spec<
    'undoable',
    { relpath: string; duration: number; operationId?: string },
    MediaReregistration
  >('undoable', (input) => {
    knownKeys(input, ['relpath', 'duration', 'operationId']);
    return {
      ...editOperationId(input),
      relpath: requiredString(input.relpath, 'relpath'),
      duration: requiredNumber(input.duration, 'duration'),
    };
  }),
  'media.restoreRegistered': spec<'undoable', { id: string; operationId?: string }, { id: string }>(
    'undoable',
    (input) => {
      knownKeys(input, ['id', 'operationId']);
      return { ...editOperationId(input), id: requiredString(input.id, 'id') };
    },
  ),
  'media.list': spec<'read', Record<string, never>, Media[]>(
    'read',
    (input) => {
      knownKeys(input, []);
      return {} as Record<string, never>;
    },
    'unit',
    { entry: 'cli', filtered: true, command: 'media.list', id: 'cli.media', domain: 'media' },
  ),
  'media.listDeleted': spec<'read', Record<string, never>, DeletedMedia[]>('read', (input) => {
    knownKeys(input, []);
    return {} as Record<string, never>;
  }),
  'manuscripts.createConfigured': spec<
    'undoable',
    ConfiguredManuscriptInput,
    ConfiguredManuscriptResult
  >('undoable', checkConfiguredManuscript),
  'manuscripts.createText': spec<
    'undoable',
    { title: Record<string, string>; operationId?: string },
    Manuscript
  >('undoable', (input) => {
    knownKeys(input, ['title', 'operationId']);
    return { title: creationTitle(input.title), ...editOperationId(input) };
  }),
  'manuscripts.create': spec<'undoable', ManuscriptCreate & { operationId?: string }, Manuscript>(
    'undoable',
    (input) => {
      knownKeys(input, ['assetId', 'mediaId', 'operationId', 'title']);
      if ('assetId' in input && 'mediaId' in input)
        throw new Error('select one transcription asset');
      return {
        ...editOperationId(input),
        title: creationTitle(input.title),
        ...('assetId' in input
          ? { assetId: input.assetId === null ? null : requiredString(input.assetId, 'assetId') }
          : {
              mediaId:
                input.mediaId === undefined || input.mediaId === null
                  ? null
                  : requiredString(input.mediaId, 'mediaId'),
            }),
        ...('fieldValues' in input ? { fieldValues: fieldValueMap(input.fieldValues) } : {}),
      };
    },
  ),
  'manuscripts.list': spec<'read', Record<string, never>, Manuscript[]>(
    'read',
    () => ({}) as Record<string, never>,
    'unit',
    { id: 'cli.manuscripts', domain: 'manuscripts', command: 'manuscripts.list', entry: 'cli' },
  ),
  'manuscripts.listDeleted': spec<'read', Record<string, never>, Manuscript[]>('read', (input) => {
    knownKeys(input, []);
    return {} as Record<string, never>;
  }),
  'manuscripts.delete': spec<
    'undoable',
    { id: string; expectedGeneration?: number; operationId?: string },
    Manuscript
  >('undoable', (input) => {
    knownKeys(input, ['id', 'expectedGeneration', 'operationId']);
    if (
      input.expectedGeneration !== undefined &&
      (!Number.isSafeInteger(input.expectedGeneration) || Number(input.expectedGeneration) < 0)
    )
      throw new Error('invalid manuscript lifecycle');
    return {
      id: requiredString(input.id, 'id'),
      ...editOperationId(input),
      ...(input.expectedGeneration === undefined
        ? {}
        : { expectedGeneration: Number(input.expectedGeneration) }),
    };
  }),
  'manuscripts.previewDelete': spec<'read', { id: string }, ManuscriptDeletePreview>(
    'read',
    (input) => {
      knownKeys(input, ['id']);
      return { id: requiredString(input.id, 'id') };
    },
  ),
  'manuscripts.restore': spec<'undoable', { id: string; operationId?: string }, Manuscript>(
    'undoable',
    (input) => {
      knownKeys(input, ['id', 'operationId']);
      return { ...editOperationId(input), id: requiredString(input.id, 'id') };
    },
  ),
  'manuscripts.showReminder': spec<'preserve', { id: string }, DeletionReminder>(
    'preserve',
    (input) => {
      knownKeys(input, ['id']);
      return { id: requiredString(input.id, 'id') };
    },
  ),
  'manuscripts.retime': spec<
    'undoable',
    { manuscriptId: string; offsetMs: number; scale: number; operationId?: string },
    { count: number }
  >('undoable', (input) => {
    knownKeys(input, ['manuscriptId', 'offsetMs', 'scale', 'operationId']);
    return {
      ...editOperationId(input),
      manuscriptId: requiredString(input.manuscriptId, 'manuscriptId'),
      offsetMs: requiredNumber(input.offsetMs, 'offsetMs'),
      scale: requiredNumber(input.scale, 'scale'),
    };
  }),
  'manuscripts.attachMediaPreview': spec<
    'read',
    { id: string; assetId: string; intent?: 'sameRecordingVersion' },
    ReturnType<typeof previewAttachMedia>
  >('read', (input) => {
    knownKeys(input, ['id', 'assetId', 'intent']);
    return {
      id: requiredString(input.id, 'id'),
      assetId: requiredString(input.assetId, 'assetId'),
      ...(input.intent === undefined ? {} : { intent: mediaAttachIntent(input.intent) }),
    };
  }),
  'manuscripts.attachMedia': spec<
    'undoable',
    {
      id: string;
      assetId: string;
      baseline: string;
      operationId?: string;
      intent?: 'sameRecordingVersion';
      confirmed?: boolean;
    },
    Manuscript
  >('undoable', (input) => {
    knownKeys(input, ['id', 'assetId', 'baseline', 'operationId', 'intent', 'confirmed']);
    const intent = input.intent === undefined ? undefined : mediaAttachIntent(input.intent);
    const confirmed =
      input.confirmed === undefined ? undefined : requiredFlag(input.confirmed, 'confirmed');
    if (intent === 'sameRecordingVersion' && confirmed !== true)
      throw new Error('same recording confirmation is required');
    return {
      id: requiredString(input.id, 'id'),
      assetId: requiredString(input.assetId, 'assetId'),
      baseline: requiredString(input.baseline, 'baseline'),
      ...(intent === undefined ? {} : { intent }),
      ...(confirmed === undefined ? {} : { confirmed }),
      ...editOperationId(input),
    };
  }),
  'manuscripts.detachMediaPreview': spec<'read', { id: string }, DetachMediaPreview>(
    'read',
    (input) => {
      knownKeys(input, ['id']);
      return { id: requiredString(input.id, 'id') };
    },
  ),
  'manuscripts.detachMedia': spec<
    'undoable',
    { id: string; baseline?: string; operationId?: string },
    Manuscript
  >('undoable', manuscriptDetach),
  'manuscripts.readSourceAlignment': spec<
    'read',
    { manuscriptId: string },
    ReturnType<typeof readSourceAlignment>
  >(
    'read',
    (input) => {
      knownKeys(input, ['manuscriptId']);
      return { manuscriptId: requiredString(input.manuscriptId, 'manuscriptId') };
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'manuscripts.readSourceAlignment',
      id: 'cli.sourceAlignment',
      domain: 'manuscripts',
    },
  ),
  'manuscripts.beginSourceAlignment': spec<
    'undoable',
    { manuscriptId: string; assetId: string; expectedLifecycle: number; operationId: string },
    SourceAlignment
  >('undoable', (input) => {
    knownKeys(input, ['manuscriptId', 'assetId', 'expectedLifecycle', 'operationId']);
    return {
      manuscriptId: requiredString(input.manuscriptId, 'manuscriptId'),
      assetId: requiredString(input.assetId, 'assetId'),
      expectedLifecycle: requiredNumber(input.expectedLifecycle, 'expectedLifecycle'),
      operationId: requiredString(input.operationId, 'operationId'),
    };
  }),
  'manuscripts.saveSourceAlignment': spec<
    'undoable',
    {
      manuscriptId: string;
      alignmentId: string;
      offsetMs: number;
      expectedRevision: number;
      operationId: string;
    },
    SourceAlignment
  >('undoable', (input) => {
    knownKeys(input, [
      'manuscriptId',
      'alignmentId',
      'offsetMs',
      'expectedRevision',
      'operationId',
    ]);
    return {
      manuscriptId: requiredString(input.manuscriptId, 'manuscriptId'),
      alignmentId: requiredString(input.alignmentId, 'alignmentId'),
      offsetMs: requiredNumber(input.offsetMs, 'offsetMs'),
      expectedRevision: requiredNumber(input.expectedRevision, 'expectedRevision'),
      operationId: requiredString(input.operationId, 'operationId'),
    };
  }),
  'manuscripts.cancelSourceAlignment': spec<
    'history',
    { manuscriptId: string; alignmentId: string; expectedRevision: number; operationId: string },
    Manuscript
  >('history', (input) => {
    knownKeys(input, ['manuscriptId', 'alignmentId', 'expectedRevision', 'operationId']);
    return {
      manuscriptId: requiredString(input.manuscriptId, 'manuscriptId'),
      alignmentId: requiredString(input.alignmentId, 'alignmentId'),
      expectedRevision: requiredNumber(input.expectedRevision, 'expectedRevision'),
      operationId: requiredString(input.operationId, 'operationId'),
    };
  }),
  'manuscripts.previewSourceAlignmentCompletion': spec<
    'read',
    {
      manuscriptId: string;
      alignmentId: string;
      expectedRevision: number;
      excludedUntimedIds?: string[];
    },
    SourceAlignmentPreview
  >('read', (input) => {
    knownKeys(input, ['manuscriptId', 'alignmentId', 'expectedRevision', 'excludedUntimedIds']);
    return {
      manuscriptId: requiredString(input.manuscriptId, 'manuscriptId'),
      alignmentId: requiredString(input.alignmentId, 'alignmentId'),
      expectedRevision: requiredNumber(input.expectedRevision, 'expectedRevision'),
      ...(input.excludedUntimedIds !== undefined
        ? { excludedUntimedIds: viewStrings(input.excludedUntimedIds, 'excludedUntimedIds') }
        : {}),
    };
  }),
  'manuscripts.completeSourceAlignment': spec<
    'undoable',
    {
      manuscriptId: string;
      alignmentId: string;
      expectedRevision: number;
      operationId: string;
      excludedUntimedIds?: string[];
      confirmedDigest?: string;
      backup?: SourceAlignmentBackupResult;
    },
    Manuscript & { backup: SourceAlignmentBackupResult }
  >('undoable', (input) => {
    knownKeys(input, [
      'manuscriptId',
      'alignmentId',
      'expectedRevision',
      'operationId',
      'excludedUntimedIds',
      'confirmedDigest',
      'backup',
    ]);
    let backup: SourceAlignmentBackupResult | undefined;
    if (input.backup !== undefined) {
      const rec = objectArg(input.backup);
      if (rec.state === 'not-required') {
        knownKeys(rec, ['state']);
        backup = { state: 'not-required' };
      } else if (rec.state === 'verified') {
        knownKeys(rec, ['state', 'operationId', 'previewDigest', 'backupId']);
        backup = {
          state: 'verified',
          operationId: requiredString(rec.operationId, 'backup.operationId'),
          previewDigest: requiredString(rec.previewDigest, 'backup.previewDigest'),
          backupId: requiredString(rec.backupId, 'backup.backupId'),
        };
      } else if (rec.state === 'waived') {
        knownKeys(rec, ['state', 'operationId', 'previewDigest', 'attemptId', 'failureDigest']);
        backup = {
          state: 'waived',
          operationId: requiredString(rec.operationId, 'backup.operationId'),
          previewDigest: requiredString(rec.previewDigest, 'backup.previewDigest'),
          attemptId: requiredString(rec.attemptId, 'backup.attemptId'),
          failureDigest: requiredString(rec.failureDigest, 'backup.failureDigest'),
        };
      } else {
        throw new Error('desktop call backup.state is invalid');
      }
    }
    return {
      manuscriptId: requiredString(input.manuscriptId, 'manuscriptId'),
      alignmentId: requiredString(input.alignmentId, 'alignmentId'),
      expectedRevision: requiredNumber(input.expectedRevision, 'expectedRevision'),
      operationId: requiredString(input.operationId, 'operationId'),
      ...(input.excludedUntimedIds !== undefined
        ? { excludedUntimedIds: viewStrings(input.excludedUntimedIds, 'excludedUntimedIds') }
        : {}),
      ...(input.confirmedDigest !== undefined
        ? { confirmedDigest: requiredString(input.confirmedDigest, 'confirmedDigest') }
        : {}),
      ...(backup !== undefined ? { backup } : {}),
    };
  }),
  'units.clearSourceRangeReview': spec<
    'undoable',
    { unitId: string; operationId: string },
    { unitId: string; cleared: boolean }
  >(
    'undoable',
    (input) => {
      knownKeys(input, ['unitId', 'operationId']);
      return {
        unitId: requiredString(input.unitId, 'unitId'),
        operationId: requiredString(input.operationId, 'operationId'),
      };
    },
    'unit',
    undefined,
    {
      method: 'units.clearSourceRangeReview',
      receipt: 'sourceRangeReviewClear',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'manuscripts.purge': spec<'history', { id: string }, { id: string }>('history', (input) => {
    knownKeys(input, ['id']);
    return { id: requiredString(input.id, 'id') };
  }),
  'catalog.ensureProjectDefinition': spec<
    'undoable',
    LanguageRegistration & { operationId?: string },
    ProjectLanguage
  >('undoable', (input) => {
    const { operationId, intent, existingId, ...fields } = input;
    const definition = languageEnsure(fields);
    const receipt = editOperationId({ operationId });
    if (intent === 'reuse') {
      const { id, ...other } = definition;
      if (id !== undefined) throw Error('custom language identity is invalid');
      return { ...other, ...receipt, intent, existingId: requiredString(existingId, 'existingId') };
    }
    if (
      'existingId' in input ||
      (intent !== undefined && intent !== 'ensure' && intent !== 'create')
    )
      throw Error('language intent is invalid');
    // Preserve the original digest when replaying pre-intent ensure calls.
    return intent === 'create'
      ? { ...definition, ...receipt, intent }
      : { ...definition, ...receipt };
  }),
  'catalog.getLanguage': spec<'read', { id: string }, ProjectLanguage | null>(
    'read',
    (input) => ({
      id: requiredString(input.id, 'id'),
    }),
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'catalog.getLanguage',
      id: 'cli.language',
      domain: 'catalog',
      detail: true,
    },
  ),
  'catalog.listLanguages': spec<'read', Record<string, never>, ProjectLanguage[]>(
    'read',
    (input) => {
      knownKeys(input, []);
      return {} as Record<string, never>;
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'catalog.listLanguages',
      id: 'cli.languages',
      domain: 'catalog',
    },
  ),
  'catalog.updateLanguage': spec<
    'undoable',
    LanguageEdit | { operationId?: string; id: string; locale: string; value: string },
    ProjectLanguage
  >('undoable', (input) => {
    if ('change' in input) {
      knownKeys(input, ['operationId', 'id', 'expectedRevision', 'change']);
      if (
        typeof input.expectedRevision !== 'number' ||
        !Number.isSafeInteger(input.expectedRevision) ||
        input.expectedRevision < 0
      )
        throw Error('invalid catalog revision');
      return {
        ...editOperationId(input),
        id: requiredString(input.id, 'id'),
        expectedRevision: input.expectedRevision,
        change: objectArg(input.change) as LanguageEdit['change'],
      };
    }
    knownKeys(input, ['operationId', 'id', 'locale', 'value']);
    return {
      ...editOperationId(input),
      id: requiredString(input.id, 'id'),
      locale: requiredString(input.locale, 'locale'),
      value: requiredString(input.value, 'value'),
    };
  }),
  'orthographies.create': spec<
    'undoable',
    OrthographyCreate & { operationId?: string },
    ProjectOrthography
  >(
    'undoable',
    (input) => {
      const { operationId, ...fields } = input;
      return { ...orthographyCreate(fields), ...editOperationId({ operationId }) };
    },
    'unit',
    undefined,
    {
      method: 'orthographies.create',
      receipt: 'orthographyCreate',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'orthographies.list': spec<'read', { languageId: string }, ProjectOrthography[]>(
    'read',
    (input) => {
      knownKeys(input, ['languageId']);
      return { languageId: requiredString(input.languageId, 'languageId') };
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'orthographies.list',
      id: 'cli.orthographies',
      domain: 'orthographies',
    },
  ),
  'orthographies.update': spec<
    'undoable',
    { operationId?: string } & import('./orthographyProfile').SchemeUpdate,
    ProjectOrthography
  >(
    'undoable',
    (input) => {
      if ('remove' in input) {
        knownKeys(input, ['operationId', 'id', 'scriptTag', 'expectedRevision', 'remove']);
        if (input.remove !== true || !Number.isSafeInteger(input.expectedRevision))
          throw Error('invalid scheme removal');
        return {
          ...editOperationId(input),
          id: requiredString(input.id, 'id'),
          scriptTag: requiredString(input.scriptTag, 'scriptTag'),
          expectedRevision: input.expectedRevision as number,
          remove: true as const,
        };
      }
      knownKeys(input, ['operationId', 'id', 'scriptTag', 'name', 'fields', 'expectedRevision']);
      if ('expectedRevision' in input && !Number.isSafeInteger(input.expectedRevision))
        throw Error('invalid revision');
      return {
        ...('expectedRevision' in input
          ? { expectedRevision: input.expectedRevision as number }
          : {}),
        ...('name' in input ? { name: stringMap(input.name, 'name') } : {}),
        ...('fields' in input ? { fields: objectArg(input.fields) } : {}),
        ...editOperationId(input),
        id: requiredString(input.id, 'id'),
        scriptTag: requiredString(input.scriptTag, 'scriptTag'),
      };
    },
    'unit',
    undefined,
    {
      method: 'orthographies.update',
      receipt: 'orthographyUpdate',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'bridges.create': spec<'undoable', BridgeCreate & { operationId?: string }, ProjectBridge>(
    'undoable',
    (input) => {
      const { operationId, ...fields } = input;
      return { ...bridgeCreate(fields), ...editOperationId({ operationId }) };
    },
    'unit',
    undefined,
    {
      method: 'bridges.create',
      receipt: 'bridgeCreate',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'bridges.get': spec<'read', { id: string }, ProjectBridge | null>('read', (input) => ({
    id: requiredString(input.id, 'id'),
  })),
  'bridges.list': spec<'read', Record<string, never>, ProjectBridge[]>(
    'read',
    (input) => {
      knownKeys(input, []);
      return {} as Record<string, never>;
    },
    'unit',
    { entry: 'cli', filtered: true, command: 'bridges.list', id: 'cli.bridges', domain: 'bridges' },
  ),
  'bridges.update': spec<'undoable', BridgeUpdate & { operationId?: string }, ProjectBridge>(
    'undoable',
    (input) => {
      const { id, operationId, expectedRevision, ...fields } = input;
      return {
        ...bridgeCreate(fields),
        id: requiredString(id, 'id'),
        expectedRevision: revisionOf(expectedRevision, 'expectedRevision'),
        ...editOperationId({ operationId }),
      };
    },
    'unit',
    undefined,
    {
      method: 'bridges.update',
      receipt: 'bridgeUpdate',
      operationId: 'required',
      preview: 'required',
    },
  ),

  'lexicon.saveEntry': spec<'undoable', LexemeSave & { operationId?: string }, ProjectLexeme>(
    'undoable',
    checkedEdit(lexemeSave),
  ),
  'lexicon.getEntry': spec<'read', { id: string }, ProjectLexeme | null>('read', (input) => ({
    id: requiredString(input.id, 'id'),
  })),
  'lexicon.linkSense': spec<
    'undoable',
    LexemeLinkWrite & { operationId?: string; lexemeId: string },
    ProjectLexemeLink
  >('undoable', checkedEdit(lexemeLink)),
  'lexicon.removeSense': spec<
    'undoable',
    { operationId?: string; lexemeId: string; senseId: string },
    ProjectLexeme
  >('undoable', (input) => ({
    ...editOperationId(input),
    lexemeId: requiredString(input.lexemeId, 'lexemeId'),
    senseId: requiredString(input.senseId, 'senseId'),
  })),
  'lexicon.listLinkCandidates': spec<'read', Record<string, never>, LexemeLinkCandidate[]>(
    'read',
    (input) => {
      knownKeys(input, []);
      return {} as Record<string, never>;
    },
  ),
  'lexicon.matchLink': spec<'read', { query: string }, LexemeLinkCandidate>('read', (input) => {
    knownKeys(input, ['query']);
    return { query: requiredString(input.query, 'query') };
  }),
  'lexicon.listTokenLinks': spec<'read', { unitId: string }, TokenLexemeLink[]>('read', (input) => {
    knownKeys(input, ['unitId']);
    return { unitId: requiredString(input.unitId, 'unitId') };
  }),
  'lexicon.replaceTokenLink': spec<
    'undoable',
    { operationId?: string; tokenId: string; lexemeId: string; senseId: string },
    TokenLexemeLink
  >('undoable', (input) => {
    knownKeys(input, ['operationId', 'tokenId', 'lexemeId', 'senseId']);
    return {
      ...editOperationId(input),
      tokenId: requiredString(input.tokenId, 'tokenId'),
      lexemeId: requiredString(input.lexemeId, 'lexemeId'),
      senseId: requiredString(input.senseId, 'senseId'),
    };
  }),
  'lexicon.clearTokenLink': spec<
    'undoable',
    { operationId?: string; tokenId: string },
    TokenLexemeLink[]
  >('undoable', (input) => {
    knownKeys(input, ['operationId', 'tokenId']);
    return { ...editOperationId(input), tokenId: requiredString(input.tokenId, 'tokenId') };
  }),
  'lexicon.createLinkedEntry': spec<
    'undoable',
    { operationId?: string; targetId: string; headword: string; translation: string },
    TokenLexemeLink
  >('undoable', (input) => {
    knownKeys(input, ['operationId', 'targetId', 'headword', 'translation']);
    return {
      ...editOperationId(input),
      targetId: requiredString(input.targetId, 'targetId'),
      headword: requiredString(input.headword, 'headword'),
      translation: requiredString(input.translation, 'translation'),
    };
  }),
  'notes.editUnits': spec<'undoable', UnitNotesInput, ContentNote[]>(
    'undoable',
    (input) => {
      knownKeys(input, [
        'unitIds',
        'textLayerId',
        'action',
        'noteId',
        'content',
        'category',
        'operationId',
      ]);
      if (input.action !== 'add' && input.action !== 'update' && input.action !== 'delete')
        throw new Error('invalid note action');
      const category = input.category;
      if (
        category !== undefined &&
        category !== null &&
        !['comment', 'question', 'todo', 'linguistic', 'fieldwork', 'correction', 'topic'].includes(
          String(category),
        )
      )
        throw new Error('invalid note category');
      return {
        unitIds: stringIds(input.unitIds, 'unitIds'),
        action: input.action,
        ...(input.textLayerId === undefined
          ? {}
          : { textLayerId: requiredString(input.textLayerId, 'textLayerId') }),
        ...(input.noteId === undefined ? {} : { noteId: requiredString(input.noteId, 'noteId') }),
        ...(input.content === undefined ? {} : { content: stringMap(input.content, 'content') }),
        ...(category === undefined ? {} : { category: category as ContentNoteCategory | null }),
        ...(input.operationId === undefined
          ? {}
          : { operationId: requiredString(input.operationId, 'operationId') }),
      };
    },
    'unit',
    undefined,
    { method: 'notes.editUnits', receipt: 'notes', operationId: 'required', preview: 'required' },
  ),
  'notes.create': spec<'undoable', ContentNoteWrite & { operationId?: string }, ContentNote>(
    'undoable',
    (input) => {
      const { operationId, ...payload } = input;
      return {
        ...noteCreate(payload),
        ...(operationId === undefined
          ? {}
          : { operationId: requiredString(operationId, 'operationId') }),
      };
    },
    'unit',
    undefined,
    { method: 'notes.create', receipt: 'noteCreate', operationId: 'required', preview: 'required' },
  ),
  'notes.update': spec<'undoable', ContentNoteRevision & { operationId?: string }, ContentNote>(
    'undoable',
    checkedEdit(noteRevise),
    'unit',
    undefined,
    { method: 'notes.update', receipt: 'noteUpdate', operationId: 'required', preview: 'required' },
  ),
  'notes.delete': spec<'undoable', { id: string; operationId?: string }, { id: string }>(
    'undoable',
    (input) => {
      knownKeys(input, ['id', 'operationId']);
      return { ...editOperationId(input), id: requiredString(input.id, 'id') };
    },
  ),
  'notes.list': spec<'read', ContentNoteQuery, ContentNote[]>('read', noteList, 'unit', {
    entry: 'cli',
    filtered: true,
    command: 'notes.list',
    id: 'cli.notes',
    domain: 'notes',
  }),
  'points.create': spec<'undoable', PointCreate & { operationId?: string }, Point>(
    'undoable',
    pointCreate,
    'unit',
    undefined,
    {
      method: 'points.create',
      receipt: 'pointCreate',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'points.updateLabel': spec<'undoable', PointLabelUpdate & { operationId?: string }, Point>(
    'undoable',
    pointLabel,
    'unit',
    undefined,
    {
      method: 'points.updateLabel',
      receipt: 'pointLabel',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'points.move': spec<'undoable', PointMove & { operationId?: string }, Point>(
    'undoable',
    pointMove,
    'unit',
    undefined,
    { method: 'points.move', receipt: 'pointMove', operationId: 'required', preview: 'required' },
  ),
  'points.delete': spec<'undoable', { id: string; operationId?: string }, { id: string }>(
    'undoable',
    (input) => {
      knownKeys(input, ['id', 'operationId']);
      return {
        id: requiredString(input.id, 'id'),
        ...editOperationId(input),
      };
    },
  ),
  'points.get': spec<'read', { id: string }, Point | null>('read', (input) => {
    knownKeys(input, ['id']);
    return { id: requiredString(input.id, 'id') };
  }),
  'points.list': spec<'read', PointQuery, Point[]>('read', pointList, 'unit', {
    entry: 'cli',
    filtered: true,
    command: 'points.list',
    id: 'cli.points',
    domain: 'points',
  }),
  'notes.saveLexeme': spec<
    'undoable',
    {
      operationId?: string;
      lexemeId: string;
      id?: string;
      senseId?: string;
      content: Record<string, string>;
      category?: ContentNoteCategory | null;
      provenance?: unknown;
    },
    JieyuAnchoredNote
  >('undoable', checkedEdit(lexemeNoteSave)),
  'notes.listLexeme': spec<'read', { lexemeId: string }, JieyuAnchoredNote[]>('read', (input) => {
    knownKeys(input, ['lexemeId']);
    return { lexemeId: requiredString(input.lexemeId, 'lexemeId') };
  }),
  'modelRuns.listAcceptable': spec<'read', { manuscriptId: string }, AcceptableRun[]>(
    'read',
    (input) => {
      knownKeys(input, ['manuscriptId']);
      return { manuscriptId: requiredString(input.manuscriptId, 'manuscriptId') };
    },
  ),
  'modelRuns.start': spec<'preserve', ModelRunStart, ModelRun>('preserve', modelRunStart),
  'modelRuns.finish': spec<'preserve', ModelRunFinish, ModelRun>('preserve', modelRunFinish),
  'modelRuns.preview': spec<
    'preserve',
    { runId: string; candidates: PreviewCandidateInput[] },
    { pendingCount: number; candidates: PreviewCandidate[] }
  >('preserve', modelRunPreview),
  'modelRuns.accept': spec<
    'undoable',
    {
      operationId: string;
      runId: string;
      chunkIndex: number;
      segmentIndex: number;
      mediaStart: number;
      mediaEnd: number;
      targetFingerprint: string;
      text: string;
    },
    TranscriptionAcceptance
  >('undoable', modelRunAccept),
  'modelRuns.abandon': spec<'preserve', { runId: string }, ModelRun>('preserve', (input) => {
    knownKeys(input, ['runId']);
    return { runId: requiredString(input.runId, 'runId') };
  }),
  'modelRuns.interrupt': spec<'preserve', Record<string, never>, ModelRun[]>(
    'preserve',
    (input) => {
      knownKeys(input, []);
      return {} as Record<string, never>;
    },
  ),
  'modelRuns.stopManuscript': spec<'preserve', { id: string }, ModelRun[]>('preserve', (input) => {
    knownKeys(input, ['id']);
    return { id: requiredString(input.id, 'id') };
  }),
  'modelRuns.stopRecording': spec<'preserve', { id: string }, ModelRun[]>('preserve', (input) => {
    knownKeys(input, ['id']);
    return { id: requiredString(input.id, 'id') };
  }),
  'modelRuns.get': spec<'read', { runId: string }, ModelRun | null>('read', (input) => {
    knownKeys(input, ['runId']);
    return { runId: requiredString(input.runId, 'runId') };
  }),
  'modelRuns.readAcceptance': spec<'read', { operationId: string }, TranscriptionAcceptance | null>(
    'read',
    (input) => {
      knownKeys(input, ['operationId']);
      return { operationId: requiredString(input.operationId, 'operationId') };
    },
  ),
  'corpus.query': spec<'read', CorpusQuery, CorpusQueryPage>('read', corpusQuery),
  'units.create': spec<'undoable', UnitCreate & { operationId?: string }, Unit>(
    'undoable',
    unitCreate,
  ),
  'units.autoSegment': spec<'undoable', UnitAutoSegmentInput & { operationId?: string }, Unit[]>(
    'undoable',
    unitAutoSegment,
  ),
  'units.get': spec<'read', { id: string }, Unit | null>('read', (input) => ({
    id: requiredString(input.id, 'id'),
  })),
  'units.list': spec<'read', { layerId: string }, Unit[]>(
    'read',
    (input) => ({
      layerId: requiredString(input.layerId, 'layerId'),
    }),
    'unit',
    { id: 'cli.units', domain: 'units', command: 'units.list', entry: 'cli' },
  ),
  'units.undoText': spec<'history', Record<string, never>, Unit | Unit[]>(
    'history',
    () => ({}) as Record<string, never>,
  ),
  'units.undo': spec<
    'history',
    ReturnType<typeof unitStack>,
    Unit | Unit[] | Point | Point[] | MetadataSnapshot[] | { stale: HistoryDropRequest }
  >('history', unitStack),
  'units.redo': spec<
    'history',
    ReturnType<typeof unitStack>,
    Unit | Unit[] | Point | Point[] | MetadataSnapshot[] | { stale: HistoryDropRequest }
  >('history', unitStack),
  'units.dropUndo': spec<'history', { manuscriptId?: string }, { dropped: boolean }>(
    'history',
    unitStackDrop,
  ),
  'units.dropRedo': spec<'history', { manuscriptId?: string }, { dropped: boolean }>(
    'history',
    unitStackDrop,
  ),
  'imports.reconcile': spec<'read', OutcomeRequest, ImportTicket | ImportOutcome | null>(
    'read',
    (raw) => {
      function method(m: unknown): ImportMethod {
        if (m === 'assets.import' || m === 'assets.reconnect' || m === 'exchange.importFile')
          return m;
        throw Error('invalid import method');
      }
      if (raw.action === 'prepare') {
        knownKeys(raw, ['action', 'method', 'args']);
        return { action: 'prepare', method: method(raw.method), args: objectArg(raw.args) };
      }
      knownKeys(raw, ['action', 'ticket']);
      if (raw.action !== 'inspect') throw Error('invalid import action');
      const t = objectArg(raw.ticket);
      knownKeys(t, ['method', 'operationId', 'projectId', 'library', 'fingerprint']);
      const library = requiredString(t.library, 'library');
      if (!/^[0-9a-f]{64}$/.test(library)) throw Error('invalid library');
      const fingerprint = requiredString(t.fingerprint, 'fingerprint');
      if (!/^[0-9a-f]{64}$/.test(fingerprint)) throw Error('invalid import fingerprint');
      return {
        action: 'inspect',
        ticket: {
          method: method(t.method),
          projectId: requiredString(t.projectId, 'projectId'),
          operationId: requiredString(t.operationId, 'operationId'),
          library,
          fingerprint,
        },
      };
    },
  ),
  'units.inspectEdit': spec<
    'read',
    { operationId: string; kind: EditReceiptKind; payload: Record<string, unknown> },
    EditInspection
  >('read', editInspect),
  'units.previewViewEdit': spec<
    'read',
    { method: string; input: Record<string, unknown>; scope: UnitViewScope },
    UnitViewGuard
  >('read', (input) => {
    knownKeys(input, ['method', 'input', 'scope']);
    return {
      method: requiredString(input.method, 'method'),
      input: objectArg(input.input),
      scope: readUnitViewScope(input.scope),
    };
  }),
  'units.splitPreview': spec<'read', { unitId: string; time?: number }, SplitTextPreview>(
    'read',
    (input) => {
      knownKeys(input, ['unitId', 'time']);
      return {
        unitId: requiredString(input.unitId, 'unitId'),
        ...(input.time === undefined ? {} : { time: requiredNumber(input.time, 'time') }),
      };
    },
  ),
  'units.split': spec<
    'undoable',
    {
      rightFieldValues?: Record<string, Record<string, unknown>>;
      recipientSide?: 'left' | 'right' | 'both';
      recordChoices?: SplitRecordChoice[];
      clearAlignment?: boolean;
      childSplitIndex?: number;
      baseline?: string;
      formalCuts?: FormalCut[];
      unitId: string;
      time?: number;
      operationId?: string;
      textLayerId?: string;
      cutIndex?: number;
      rawInput?: string;
    },
    { left: Unit; right: Unit; recordingCount: number }
  >('undoable', unitSplit),
  'units.merge': spec<
    'undoable',
    {
      recipientSource?: string;
      recordChoices?: MergeRecordChoice[];
      textOverrides?: { layerId: string; text: string }[];
      unitIds?: string[];
      keepId: string;
      removeId: string;
      operationId?: string;
      separator?: string;
      discardAudioIds?: string[];
      baseline?: string;
      textLayerId?: string;
      keepText?: string;
      removeText?: string;
    },
    Unit
  >('undoable', unitMerge),
  'units.mergePreview': spec<
    'read',
    { unitIds?: string[]; keepId: string; removeId: string; discardAudioIds?: string[] },
    {
      recipientConflict?: (RecipientSelection & { unitId: string })[];
      recordConflicts?: MergeRecordConflict[];
      unitIds?: string[];
      keepId: string;
      removeId: string;
      gapMs: number;
      noteCount: number;
      separator: string;
      baseline: string;
      earlier: { id: string; unitId: string; layerId: string; fileId: string }[];
      later: { id: string; unitId: string; layerId: string; fileId: string }[];
    }
  >('read', unitMergePreview),
  'units.updateBoundary': spec<
    'undoable',
    { leftId: string; rightId: string; time: number },
    { left: Unit; right: Unit }
  >('undoable', unitBoundary),
  'units.previewFrameEdges': spec<
    'read',
    { unitId: string; time: number },
    { start: boolean; end: boolean }
  >(
    'read',
    (input) => {
      knownKeys(input, ['unitId', 'time']);
      return {
        unitId: requiredString(input.unitId, 'unitId'),
        time: requiredNumber(input.time, 'time'),
      };
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'units.previewFrameEdges',
      id: 'cli.frameEdges',
      domain: 'units',
      detail: true,
    },
  ),
  'units.moveEdge': spec<
    'undoable',
    { unitId: string; edge: 'start' | 'end'; time: number; operationId?: string },
    Unit
  >('undoable', unitEdge),
  'units.saveAndNext': spec<'undoable', UnitNextInput & { operationId?: string }, Unit[]>(
    'undoable',
    (input) => {
      knownKeys(input, ['unitId', 'textLayerId', 'text', 'baseBody', 'basis', 'operationId']);
      const basis = checkedTextBasis(input.basis);
      if (typeof input.text !== 'string' || typeof input.baseBody !== 'string')
        throw new Error('next text and baseBody must be strings');
      return {
        basis,
        unitId: requiredString(input.unitId, 'unitId'),
        textLayerId: requiredString(input.textLayerId, 'textLayerId'),
        text: input.text,
        baseBody: input.baseBody,
        ...editOperationId(input),
      };
    },
  ),
  'units.untimedInsertPreview': spec<
    'read',
    Omit<UntimedCreateInput, 'texts' | 'baseline'>,
    ReturnType<typeof untimedInsertPreview>
  >('read', (input) => {
    knownKeys(input, ['layerId', 'afterIds', 'parentUnitId', 'speakerId']);
    return {
      layerId: requiredString(input.layerId, 'layerId'),
      ...(input.afterIds === undefined ? {} : { afterIds: stringIds(input.afterIds, 'afterIds') }),
      ...(input.parentUnitId === undefined
        ? {}
        : { parentUnitId: optionalString(input.parentUnitId, 'parentUnitId') }),
      ...(input.speakerId === undefined
        ? {}
        : { speakerId: optionalString(input.speakerId, 'speakerId') }),
    };
  }),
  'units.createUntimed': spec<'undoable', UntimedCreateInput & { operationId?: string }, Unit[]>(
    'undoable',
    (input) => {
      knownKeys(input, [
        'layerId',
        'texts',
        'afterIds',
        'parentUnitId',
        'speakerId',
        'baseline',
        'operationId',
      ]);
      if (!Array.isArray(input.texts) || input.texts.some((text) => typeof text !== 'string'))
        throw new Error('texts must be strings');
      return {
        layerId: requiredString(input.layerId, 'layerId'),
        texts: input.texts as string[],
        ...(input.afterIds === undefined
          ? {}
          : { afterIds: stringIds(input.afterIds, 'afterIds') }),
        ...(input.parentUnitId === undefined
          ? {}
          : { parentUnitId: optionalString(input.parentUnitId, 'parentUnitId') }),
        ...(input.speakerId === undefined
          ? {}
          : { speakerId: optionalString(input.speakerId, 'speakerId') }),
        ...(input.baseline === undefined
          ? {}
          : { baseline: requiredString(input.baseline, 'baseline') }),
        ...editOperationId(input),
      };
    },
  ),
  'units.reorder': spec<'read', UnitReorderInput & { operationId?: string }, Unit[]>(
    'read',
    (input) => {
      knownKeys(input, ['unitIds', 'afterId', 'baseline', 'operationId']);
      return {
        unitIds: stringIds(input.unitIds, 'unitIds'),
        afterId: optionalString(input.afterId, 'afterId'),
        ...(input.baseline === undefined
          ? {}
          : { baseline: requiredString(input.baseline, 'baseline') }),
        ...editOperationId(input),
      };
    },
  ),
  'units.clearAlignmentPreview': spec<
    'read',
    { unitId: string },
    ReturnType<typeof clearAlignmentPreview>
  >('read', (input) => {
    knownKeys(input, ['unitId']);
    return { unitId: requiredString(input.unitId, 'unitId') };
  }),
  'units.clearAlignment': spec<
    'undoable',
    { unitId: string; baseline: string; operationId?: string },
    Unit[]
  >('undoable', (input) => {
    knownKeys(input, ['unitId', 'baseline', 'operationId']);
    return {
      unitId: requiredString(input.unitId, 'unitId'),
      baseline: requiredString(input.baseline, 'baseline'),
      ...editOperationId(input),
    };
  }),
  'units.assignTime': spec<
    'undoable',
    { unitId: string; startMs: number; endMs: number; operationId?: string },
    Unit
  >('undoable', unitAssignTime),
  'units.moveSharedBoundary': spec<
    'undoable',
    { leftId: string; rightId: string; time: number; operationId?: string },
    { left: Unit; right: Unit }
  >('undoable', unitSharedBoundary),
  'units.moveUnit': spec<'undoable', { unitId: string; delta: number; operationId?: string }, Unit>(
    'undoable',
    unitMove,
  ),
  'units.deletePreview': spec<'read', { unitId: string; textLayerId?: string }, UnitDeletePreview>(
    'read',
    (input) => {
      knownKeys(input, ['unitId', 'textLayerId']);
      return { unitId: requiredString(input.unitId, 'unitId'), ...clearTextInput(input) };
    },
  ),
  'units.deleteManyPreview': spec<
    'read',
    { unitIds: string[]; textLayerId?: string },
    UnitDeletePreview
  >('read', (input) => {
    knownKeys(input, ['unitIds', 'textLayerId']);
    return { unitIds: stringIds(input.unitIds, 'unitIds'), ...clearTextInput(input) };
  }),
  'units.delete': spec<
    'undoable',
    { unitId: string; textLayerId?: string; fingerprint?: string; operationId?: string },
    { id: string }
  >('undoable', (input) => {
    knownKeys(input, ['unitId', 'textLayerId', 'fingerprint', 'operationId']);
    return {
      unitId: requiredString(input.unitId, 'unitId'),
      ...editOperationId(input),
      ...clearTextInput(input, true),
    };
  }),
  'units.deleteMany': spec<
    'undoable',
    { unitIds: string[]; textLayerId?: string; fingerprint?: string; operationId?: string },
    { ids: string[] }
  >('undoable', (input) => {
    knownKeys(input, ['unitIds', 'textLayerId', 'fingerprint', 'operationId']);
    return {
      unitIds: stringIds(input.unitIds, 'unitIds'),
      ...editOperationId(input),
      ...clearTextInput(input, true),
    };
  }),
  'units.readTimeDraft': spec<
    'read',
    { unitId: string },
    {
      unitId: string;
      edge: 'start' | 'end';
      rawInput: string;
      baseMs: number;
      issue: string | null;
      updatedAt: string;
      currentMs: number | null;
      conflict: boolean;
    }[]
  >('read', (input) => {
    knownKeys(input, ['unitId']);
    return { unitId: requiredString(input.unitId, 'unitId') };
  }),
  'units.putTimeDraft': spec<
    'preserve',
    {
      unitId: string;
      edge: 'start' | 'end';
      rawInput: string;
      baseMs: number;
      issue: string | null;
    },
    {
      unitId: string;
      edge: 'start' | 'end';
      rawInput: string;
      baseMs: number;
      issue: string | null;
      updatedAt: string;
    }
  >('preserve', unitTimeDraft),
  'units.discardTimeDraft': spec<'preserve', { unitId: string; edge?: 'start' | 'end' }, null>(
    'preserve',
    (input) => {
      knownKeys(input, ['unitId', 'edge']);
      return {
        unitId: requiredString(input.unitId, 'unitId'),
        ...(input.edge === undefined ? {} : { edge: timeEdge(input.edge) }),
      };
    },
  ),
  'deletion.listDue': spec<'read', Record<string, never>, DueDeletionReminder[]>(
    'read',
    (input) => {
      knownKeys(input, []);
      return {} as Record<string, never>;
    },
  ),
  'attachments.publish': spec<'undoable', AttachmentPublish, AttachmentPublication>(
    'undoable',
    attachmentPublish,
  ),
  'attachments.removeLink': spec<
    'undoable',
    {
      linkId: string;
      operationId: string;
      assetExpectedRevision: number;
      linkExpectedRevision: number;
    },
    AttachmentLinkRemoval
  >('undoable', (input) => {
    knownKeys(input, ['linkId', 'operationId', 'assetExpectedRevision', 'linkExpectedRevision']);
    const assetExpectedRevision = requiredNumber(
      input.assetExpectedRevision,
      'assetExpectedRevision',
    );
    const linkExpectedRevision = requiredNumber(input.linkExpectedRevision, 'linkExpectedRevision');
    if (
      ![assetExpectedRevision, linkExpectedRevision].every(
        (value) => Number.isSafeInteger(value) && value >= 0,
      )
    )
      throw new Error('asset revision is invalid');
    return {
      linkId: requiredString(input.linkId, 'linkId'),
      operationId: requiredString(input.operationId, 'operationId'),
      assetExpectedRevision,
      linkExpectedRevision,
    };
  }),
  'attachments.list': spec<'read', { lexemeId: string }, AttachmentLinkView[]>('read', (input) => {
    knownKeys(input, ['lexemeId']);
    return { lexemeId: requiredString(input.lexemeId, 'lexemeId') };
  }),
  'attachments.read': spec<'read', { linkId: string }, AttachmentBytes>('read', (input) => {
    knownKeys(input, ['linkId']);
    return { linkId: requiredString(input.linkId, 'linkId') };
  }),
  'attachments.finishCleanup': spec<'preserve', { fileId: string }, AttachmentCleanup>(
    'preserve',
    (input) => {
      knownKeys(input, ['fileId']);
      return { fileId: requiredString(input.fileId, 'fileId') };
    },
  ),
  'customFields.createDefinition': spec<'undoable', Record<string, unknown>, CustomFieldDefinition>(
    'undoable',
    (input) => allowEdit(input, CUSTOM_FIELD_DEFINITION_KEYS),
  ),
  'customFields.updateDefinition': spec<'undoable', Record<string, unknown>, CustomFieldDefinition>(
    'undoable',
    (input) => allowEdit(input, CUSTOM_FIELD_UPDATE_KEYS),
  ),
  'customFields.addOption': spec<'undoable', Record<string, unknown>, CustomFieldDefinition>(
    'undoable',
    (input) => allowEdit(input, ['definitionId', 'expectedRevision', 'label', 'sortOrder']),
  ),
  'customFields.updateOptionLabel': spec<
    'undoable',
    Record<string, unknown>,
    CustomFieldDefinition
  >('undoable', (input) =>
    allowEdit(input, ['definitionId', 'optionId', 'expectedRevision', 'label']),
  ),
  'customFields.importDefinition': spec<'undoable', Record<string, unknown>, CustomFieldDefinition>(
    'undoable',
    (input) => allowEdit(input, ['mode', 'definition']),
  ),
  'customFields.previewUnitValue': spec<'read', Record<string, unknown>, CustomFieldPreview>(
    'read',
    (input) => allow(input, ['definitionId', 'unitId', 'value']),
  ),
  'customFields.setUnitValue': spec<'undoable', Record<string, unknown>, CustomFieldUnitValue>(
    'undoable',
    (input) => allowEdit(input, ['definitionId', 'unitId', 'value', 'expectedRevision']),
  ),
  'customFields.removeUnitValue': spec<'undoable', Record<string, unknown>, void>(
    'undoable',
    (input) => allowEdit(input, ['definitionId', 'unitId']),
  ),
  'customFields.missingUnitFields': spec<'read', { unitId: string }, string[]>('read', (input) => {
    knownKeys(input, ['unitId']);
    return { unitId: requiredString(input.unitId, 'unitId') };
  }),
  'customFields.previewValue': spec<'read', Record<string, unknown>, CustomFieldHostPreview>(
    'read',
    (input) => allow(input, ['definitionId', 'targetType', 'targetId', 'value', 'lexemeId']),
  ),
  'customFields.setValue': spec<'undoable', Record<string, unknown>, CustomFieldHostValue>(
    'undoable',
    (input) =>
      allowEdit(input, [
        'definitionId',
        'targetType',
        'targetId',
        'value',
        'expectedRevision',
        'lexemeId',
      ]),
  ),
  'customFields.removeValue': spec<'undoable', Record<string, unknown>, void>('undoable', (input) =>
    allowEdit(input, ['definitionId', 'targetType', 'targetId', 'lexemeId']),
  ),
  'customFields.missingFields': spec<
    'read',
    { targetType: string; targetId: string; lexemeId?: string },
    string[]
  >('read', (input) => {
    knownKeys(input, ['targetType', 'targetId', 'lexemeId']);
    return {
      targetType: requiredString(input.targetType, 'targetType'),
      targetId: requiredString(input.targetId, 'targetId'),
      ...(input.lexemeId === undefined
        ? {}
        : { lexemeId: requiredString(input.lexemeId, 'lexemeId') }),
    };
  }),
  'customFields.searchReferences': spec<'read', CustomReferenceSearch, CustomReferencePage>(
    'read',
    inputChecks.checkCustomReferenceSearch,
    'unit',
    {
      command: 'customFields.searchReferences',
      id: 'cli.fieldReferences',
      domain: 'customFields',
      entry: 'cli',
      filtered: true,
    },
  ),
  'customFields.listDefinitions': spec<'read', Record<string, never>, CustomFieldDefinition[]>(
    'read',
    (input) => {
      knownKeys(input, []);
      return {} as Record<string, never>;
    },
    'unit',
    {
      command: 'customFields.listDefinitions',
      id: 'cli.fieldDefinitions',
      domain: 'customFields',
      entry: 'cli',
      filtered: true,
    },
  ),
  'customFields.locateValues': spec<'read', { definitionId: string }, CustomFieldLocation[]>(
    'read',
    definitionIdOf,
  ),
  'customFields.previewMigration': spec<
    'read',
    { definitionId: string },
    CustomFieldMigrationPreview
  >('read', definitionIdOf),
  'customFields.migrateDefinition': spec<
    'undoable',
    Record<string, unknown>,
    CustomFieldDefinition
  >('undoable', (input) =>
    allowEdit(input, ['definitionId', 'expectedRevision', 'definition', 'conversions']),
  ),
  'customFields.previewPurge': spec<'read', { definitionId: string }, CustomFieldPurgePreview>(
    'read',
    definitionIdOf,
  ),
  'customFields.purgeDefinition': spec<'history', Record<string, unknown>, void>(
    'history',
    (input) => allow(input, ['definitionId', 'expectedRevision', 'previewFingerprint']),
  ),
  'sources.create': spec<'undoable', SourceCreate & { operationId?: string }, SourceRecord>(
    'undoable',
    checkedEdit(sourceCreate),
  ),
  'sources.patch': spec<'undoable', SourcePatch, SourceReading>('undoable', sourcePatch),
  'sources.redeliver': spec<'preserve', { operationId: string }, SourceReading>(
    'preserve',
    (input) => {
      knownKeys(input, ['operationId']);
      return { operationId: requiredString(input.operationId, 'operationId') };
    },
  ),
  'fieldwork.read': spec<'read', BatchSelection, BatchRead>(
    'read',
    inputChecks.checkBatchSelection,
    'none',
    {
      command: 'fieldwork.read',
      id: 'cli.fieldwork',
      domain: 'fieldwork',
      entry: 'cli',
      filtered: true,
    },
  ),
  'fieldwork.batch': spec<'undoable', BatchInput, BatchResult>(
    'undoable',
    inputChecks.checkBatchInput,
    'none',
  ),
  'material.options': spec<'read', MaterialTarget, MaterialOptions>(
    'read',
    (input) => {
      knownKeys(input, ['kind', 'id']);
      if (input.kind !== 'asset' && input.kind !== 'manuscript')
        throw Error('invalid material kind');
      return { kind: input.kind, id: configuredId(input.id, 'id') };
    },
    'unit',
    {
      entry: 'cli',
      filtered: true,
      command: 'material.options',
      id: 'cli.materialOptions',
      domain: 'material',
      detail: true,
    },
  ),
  'participants.directory': spec<'read', Record<string, never>, ParticipantRow[]>(
    'read',
    (input) => {
      knownKeys(input, []);
      return {} as Record<string, never>;
    },
    'unit',
    {
      command: 'participants.directory',
      id: 'cli.participants',
      domain: 'participants',
      entry: 'cli',
      filtered: true,
    },
  ),
  'participants.detail': spec<'read', { id: string | null }, ParticipantDetail>(
    'read',
    (input) => {
      knownKeys(input, ['id']);
      return { id: input.id === null ? null : requiredString(input.id, 'id') };
    },
    'unit',
    {
      command: 'participants.detail',
      id: 'cli.participant',
      domain: 'participants',
      entry: 'cli',
      filtered: true,
      detail: true,
    },
  ),
  'materialTerms.remove': spec<
    'undoable',
    { id: string; expectedRevision: number; operationId: string },
    { id: string }
  >('undoable', (input) => {
    knownKeys(input, ['id', 'expectedRevision', 'operationId']);
    return {
      id: requiredString(input.id, 'id'),
      expectedRevision: revisionOf(input.expectedRevision, 'term'),
      operationId: requiredString(input.operationId, 'operationId'),
    };
  }),
  'participants.save': spec<'undoable', ParticipantSave, { id: string }>(
    'undoable',
    inputChecks.checkParticipantSave,
    'unit',
    undefined,
    {
      method: 'participants.save',
      branch: 'create',
      receipt: 'participantSave',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'speakers.patch': spec<'undoable', SpeakerPatch, SpeakerReading>('undoable', speakerPatch),
  'speakers.redeliver': spec<'preserve', { operationId: string }, SpeakerReading>(
    'preserve',
    (input) => {
      knownKeys(input, ['operationId']);
      return { operationId: requiredString(input.operationId, 'operationId') };
    },
  ),
  'speakers.create': spec<
    'undoable',
    { name: string | null; code?: string; operationId: string },
    Speaker
  >(
    'undoable',
    (input) => {
      knownKeys(input, ['name', 'code', 'operationId']);
      return {
        name: input.name === null ? null : requiredString(input.name, 'name'),
        ...(input.code === undefined ? {} : { code: requiredString(input.code, 'code') }),
        operationId: speakerOperationId(input),
      };
    },
    'unit',
    undefined,
    {
      method: 'speakers.create',
      receipt: 'speakerCreate',
      operationId: 'required',
      preview: 'required',
    },
  ),
  'speakers.createAndAssign': spec<
    'undoable',
    AssignmentInput & { name: string },
    { speaker: Speaker; units: AssignmentUnit[] }
  >('undoable', (input) => {
    knownKeys(input, ['name', 'unitIds', 'operationId', 'assignmentBasis']);
    return { ...assignmentInput(input), name: requiredString(input.name, 'name').trim() };
  }),
  'speakers.list': spec<'read', { manuscriptId?: string }, Speaker[]>(
    'read',
    (input) => {
      knownKeys(input, ['manuscriptId']);
      return input.manuscriptId === undefined
        ? {}
        : { manuscriptId: requiredString(input.manuscriptId, 'manuscriptId') };
    },
    'unit',
    { id: 'cli.speakers', domain: 'speakers', command: 'speakers.list', entry: 'cli' },
  ),
  'speakers.assign': spec<'undoable', AssignmentInput & AssignmentChange, AssignmentUnit[]>(
    'undoable',
    (input) => {
      const fields = ['unitIds', 'operationId', 'assignmentBasis', 'confirm'];
      const targets = assignmentInput(input);
      if (input.confirm !== undefined && (input.confirm !== true || targets.unitIds.length !== 1))
        throw Error('invalid conflict confirmation');
      const base = { ...targets, ...(input.confirm === true ? { confirm: true as const } : {}) };
      if (Object.hasOwn(input, 'speakerId')) {
        knownKeys(input, [...fields, 'speakerId']);
        return { ...base, speakerId: requiredString(input.speakerId, 'speakerId') };
      }
      knownKeys(input, [...fields, 'recipientIds', 'audience', 'recipientAction']);
      const { audience, recipientAction } = input;
      const recipientIds = stringIds(input.recipientIds, 'recipientIds');
      if (
        input.recipientIds === undefined ||
        new Set(recipientIds).size !== recipientIds.length ||
        !(audience === null || audience === 'everyone' || audience === 'unknown') ||
        (recipientIds.length > 0 && audience !== null) ||
        (recipientAction !== undefined &&
          ((recipientAction !== 'add' && recipientAction !== 'remove') ||
            recipientIds.length === 0))
      )
        throw Error('invalid recipient selection');
      return {
        ...base,
        recipientIds,
        audience,
        ...(recipientAction === undefined ? {} : { recipientAction }),
      };
    },
  ),
  'speakers.clear': spec<'undoable', AssignmentInput, AssignmentUnit[]>('undoable', (input) => {
    knownKeys(input, ['unitIds', 'operationId', 'assignmentBasis']);
    return assignmentInput(input);
  }),
  'layers.listLaneLocks': spec<
    'read',
    { manuscriptId: string },
    { layerId: string; speakerId: string; laneIndex: number }[]
  >('read', laneLockList, 'unit', {
    entry: 'cli',
    filtered: true,
    command: 'layers.listLaneLocks',
    id: 'cli.laneLocks',
    domain: 'layers',
  }),
  'layers.replaceLaneLocks': spec<
    'undoable',
    { operationId?: string; layerId: string; locks: { speakerId: string; laneIndex: number }[] },
    { layerId: string; speakerId: string; laneIndex: number }[]
  >('undoable', layerEdit(laneLockReplace), 'unit', undefined, {
    method: 'layers.replaceLaneLocks',
    receipt: 'layers.replaceLaneLocks',
    operationId: 'required',
    preview: 'required',
  }),
  'layers.clearLaneLocks': spec<
    'undoable',
    { operationId?: string; layerId: string; speakerIds: string[] },
    { layerId: string; speakerId: string; laneIndex: number }[]
  >('undoable', layerEdit(laneLockClear), 'unit', undefined, {
    method: 'layers.clearLaneLocks',
    receipt: 'layers.clearLaneLocks',
    operationId: 'required',
    preview: 'required',
  }),
  'conversations.create': spec<
    'undoable',
    ConversationCreate & { operationId?: string },
    Conversation
  >('undoable', checkedEdit(conversationCreate)),
  'conversations.list': spec<'read', Record<string, never>, Conversation[]>('read', (input) => {
    knownKeys(input, []);
    return {} as Record<string, never>;
  }),
  'conversations.patch': spec<'undoable', ConversationPatch, ConversationReading>(
    'undoable',
    conversationPatch,
  ),
  'conversations.redeliver': spec<'preserve', { operationId: string }, ConversationReading>(
    'preserve',
    (input) => {
      knownKeys(input, ['operationId']);
      return { operationId: requiredString(input.operationId, 'operationId') };
    },
  ),
  'messages.append': spec<'undoable', MessageAppend & { operationId?: string }, Message>(
    'undoable',
    checkedEdit(messageAppend),
  ),
  'messages.update': spec<'undoable', { id: string; body: string; operationId?: string }, Message>(
    'undoable',
    (input) => {
      knownKeys(input, ['operationId', 'id', 'body']);
      return {
        ...editOperationId(input),
        id: requiredString(input.id, 'id'),
        body: requiredString(input.body, 'body'),
      };
    },
  ),
  'messages.clear': spec<
    'undoable',
    { conversationId: string; operationId?: string },
    { conversationId: string; cleared: number }
  >('undoable', (input) => {
    knownKeys(input, ['operationId', 'conversationId']);
    return {
      ...editOperationId(input),
      conversationId: requiredString(input.conversationId, 'conversationId'),
    };
  }),
  'messages.list': spec<'read', { conversationId: string }, Message[]>('read', (input) => {
    knownKeys(input, ['conversationId']);
    return { conversationId: requiredString(input.conversationId, 'conversationId') };
  }),
  'bibliography.patch': spec<'undoable', BibliographyPatch, BibliographyReading>(
    'undoable',
    bibliographyPatch,
  ),
  'bibliography.redeliver': spec<'preserve', { operationId: string }, BibliographyReading>(
    'preserve',
    (input) => {
      knownKeys(input, ['operationId']);
      return { operationId: requiredString(input.operationId, 'operationId') };
    },
  ),
  'references.listLinks': spec<'read', Record<string, never>, LexemeLinkReading[]>(
    'read',
    (input) => {
      knownKeys(input, []);
      return {} as Record<string, never>;
    },
  ),
  'analysis.apply': spec<
    'undoable',
    ReturnType<typeof analysisApply> & { operationId?: string },
    AnalysisApplyResult
  >('undoable', checkedEdit(analysisApply)),
  'analysis.readState': spec<'read', { unitId: string }, AnalysisReadState>('read', unitIdOf),
  'analysis.listCandidates': spec<'read', { unitId: string }, AnalysisCandidateRecord[]>(
    'read',
    unitIdOf,
  ),
  'analysis.listWords': spec<'read', { unitId: string }, UnitWord[]>('read', unitIdOf),
  'analysis.segmentWords': spec<'undoable', { unitId: string; operationId?: string }, UnitWord[]>(
    'undoable',
    checkedEdit(unitIdOf),
  ),
  'analysis.listMorphemes': spec<'read', { unitId: string }, UnitMorpheme[]>('read', unitIdOf),
  'analysis.segmentMorphemes': spec<
    'undoable',
    { unitId: string; operationId?: string },
    UnitMorpheme[]
  >('undoable', checkedEdit(unitIdOf)),
  'analysis.import': spec<
    'undoable',
    ReturnType<typeof analysisImport> & { operationId?: string },
    AnalysisImportResult
  >('undoable', checkedEdit(analysisImport)),
  'analysis.submit': spec<'preserve', ReturnType<typeof analysisSubmit>, AnalysisCandidateRecord>(
    'preserve',
    analysisSubmit,
  ),
  'analysis.accept': spec<
    'undoable',
    ReturnType<typeof analysisCandidate> & { operationId?: string },
    AnalysisAcceptResult
  >('undoable', checkedEdit(analysisCandidate)),
  'analysis.restore': spec<
    'undoable',
    ReturnType<typeof analysisRestore> & { operationId?: string },
    AnalysisRoot
  >('undoable', checkedEdit(analysisRestore)),
  'analysis.split': spec<
    'undoable',
    ReturnType<typeof analysisSplit> & { operationId?: string },
    AnalysisRoot
  >('undoable', checkedEdit(analysisSplit)),
  'analysis.merge': spec<
    'undoable',
    ReturnType<typeof analysisMerge> & { operationId?: string },
    AnalysisRoot
  >('undoable', checkedEdit(analysisMerge)),
  'exchange.previewImport': spec<
    'read',
    { grantId: string; rolesGrantId?: string },
    import('./annotationParticipants').ImportPreview
  >('read', (raw) => {
    knownKeys(raw, ['grantId', 'rolesGrantId']);
    return {
      grantId: requiredString(raw.grantId, 'grantId'),
      ...(raw.rolesGrantId === undefined
        ? {}
        : { rolesGrantId: requiredString(raw.rolesGrantId, 'rolesGrantId') }),
    };
  }),
  'exchange.releaseImport': spec<
    'read',
    { grantId: string; rolesGrantId?: string },
    { released: true }
  >('read', (raw) => {
    const value = raw;
    knownKeys(value, ['grantId', 'rolesGrantId']);
    return {
      grantId: requiredString(value.grantId, 'grantId'),
      ...(value.rolesGrantId === undefined
        ? {}
        : { rolesGrantId: requiredString(value.rolesGrantId, 'rolesGrantId') }),
    };
  }),
  'exchange.importFile': spec<'undoable', ReturnType<typeof exchangeImport>, ImportResult>(
    'undoable',
    exchangeImport,
  ),
  'exchange.exportJyt': spec<'read', { grantId: string }, { file: string }>(
    'read',
    exportFile,
    'unit',
    { id: 'cli.exportJyt', domain: 'exchange', command: 'export', branch: 'jyt' },
  ),
  'exchange.exportJym': spec<'read', { grantId: string }, { file: string }>(
    'read',
    exportFile,
    'unit',
    { id: 'cli.exportJym', domain: 'exchange', command: 'export', branch: 'jym' },
  ),
  'exchange.exportManuscript': spec<
    'read',
    { grantId: string; manuscriptId: string },
    { file: string }
  >('read', exportManuscript),
};

export type DesktopOperations = typeof desktopOperations;

// Host projections have no desktop:call handler. Their grants are CLI-only.
export const deviceQueries = Object.freeze(
  (
    [
      { command: 'map.basemapSummary', id: 'cli.basemapSummary', domain: 'map', scope: 'device' },
      { command: 'map.providerSummary', id: 'cli.providerSummary', domain: 'map', scope: 'device' },
      { command: 'recent.list', id: 'cli.recentProjects', domain: 'recent', scope: 'projects' },
      { command: 'center.recycle', id: 'cli.recycle', domain: 'center', scope: 'projects' },
      { command: 'center.backups', id: 'cli.backups', domain: 'center', scope: 'projects' },
    ] as const
  ).map((spec) => Object.freeze({ ...spec, entry: 'cli' as const })),
);
export type DeviceQuery = (typeof deviceQueries)[number];
export const catalogQuery = Object.freeze({
  id: 'cli.creationCatalog',
  command: 'creation.catalog',
  domain: 'creation',
  entry: 'cli',
  scope: 'installation',
} as const);
export const segmentQuery = Object.freeze({
  id: 'cli.filterSegments',
  command: 'workspace.filterSegments',
  domain: 'workspace',
  entry: 'cli',
  filtered: true,
} as const);
export const readQueries: readonly ReadQuery[] = Object.freeze([
  ...Object.entries(desktopOperations).flatMap(([key, spec]) =>
    spec.query?.command === key && spec.undo === 'read' ? [spec.query] : [],
  ),
  segmentQuery,
]);

export function isDesktopOperation(method: string): method is keyof DesktopOperations {
  return Object.prototype.hasOwnProperty.call(desktopOperations, method);
}

export const layerDeletePolicy = {
  soft: desktopOperations['layers.delete'].undo,
  migrate: desktopOperations['layers.delete'].undo,
  purge: 'preserve',
} as const satisfies Record<LayerDelete['mode'], UndoPolicy>;

// The integrity report and its diagnostic envelope are aggregates without an IPC method.
// Keep their public branches with the projections; never infer access from undo policy.
const aggregates = [
  { id: 'cli.doctor', domain: 'project', command: 'doctor', branch: 'integrity' },
  { id: 'cli.diagnosePreview', domain: 'diagnostics', command: 'diagnose', branch: 'preview' },
  { id: 'cli.diagnoseWrite', domain: 'diagnostics', command: 'diagnose', branch: 'json' },
] as const;
export type CliResultSpec = Readonly<CliProjection | (typeof aggregates)[number]>;
export const cliResults: readonly CliResultSpec[] = Object.freeze(
  [
    ...Object.values(desktopOperations).flatMap(({ cliProjection }) =>
      cliProjection ? [cliProjection] : [],
    ),
    ...aggregates.map((item) => Object.freeze(item)),
  ].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
);

export function resolveCliResult(entry: string, id: string): CliResultSpec | undefined {
  return entry === 'cli' ? cliResults.find((item) => item.id === id) : undefined;
}
