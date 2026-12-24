export type * from '../db/desktop/fieldworkBatchTypes';
export { planBatchTarget } from '../db/desktop/fieldworkBatchPlan';
export { checkBatchInput } from '../db/desktop/fieldworkBatchInput';
export type * from '../db/desktop/materialTypes';
export { replacementTerms } from '../db/desktop/materialTypes';
/** Desktop folder reader for pages. Pages cannot import `../db`. */
export type { LanguageRemoval } from '../db/desktop/languageRemoval';
export type { Manuscript, ManuscriptDeletePreview } from '../db/desktop/manuscripts';
export type { DeletedMedia } from '../db/desktop/media';
export type { DueDeletionReminder } from '../db/desktop/manuscriptPurge';
export { createDesktopClient, EDIT_OUTCOME_UNKNOWN } from '../db/desktop/client';
export type { HistoryScope } from '../db/desktop/sessionHistory';
export type { HistoryTarget } from '../db/desktop/historyJump';
export type { JumpBlocked } from '../db/desktop/historyCommands';
export type { ProjectOverview, OverviewManuscript } from '../db/desktop/projectOverview';
export type {
  MetadataSnapshot,
  MetadataKind,
  MetadataLanguageUse,
} from '../db/desktop/metadataSnapshot';
export type { CustomFieldDefinition } from '../db/desktop/customFields';
export type { OverviewProgress } from '../db/desktop/projectOverviewProgress';
export type { UnitDeletePreview } from '../db/desktop/unitEdges';
export type {
  CorpusQueryCursor,
  CorpusQueryHit,
  CorpusQueryItem,
  CorpusTextSpan,
} from '../db/desktop/corpusQuery';
export type { ContentNote, ContentNoteCategory } from '../db/desktop/notes';
export type { Speaker } from '../db/desktop/speakers';
export type {
  LanguageVarietyKind,
  ProjectBridge,
  ProjectLanguage,
  ProjectOrthography,
} from '../db/desktop/catalog';
export { CUSTOM_FIELD_TARGETS, CUSTOM_FIELD_TYPES } from '../db/desktop/customFieldValidation';
export {
  loadDesktopProjectRead,
  type DesktopProjectRead,
  type DesktopProjectReadApi,
} from '../db/desktop/projectRead';

export type { SplitTextPreview, FormalCut } from '../db/desktop/unitSplitTextPlan';

export type { UnitViewScope, UnitViewGuard } from '../db/desktop/operationContract';

export type { DetachMediaPreview } from '../db/desktop/manuscriptMedia';

export type { UntimedCreateInput } from '../db/desktop/unitUntimedCreate';
export type { UnitNextInput } from '../db/desktop/unitNext';

export {
  assertCustomFieldValue,
  parseCustomFieldReferences,
} from '../db/desktop/customFieldValidation';
export type { CustomFieldRef, CustomFieldTarget } from '../db/desktop/customFieldValidation';
export type {
  CustomReferenceCandidate,
  CustomReferencePage,
} from '../db/desktop/customFieldReferences';
export type { AnnotationImportFields } from '../db/desktop/annotationImportConfiguration';

export type { AssetCatalogItem, AssetContentInfo } from '../db/desktop/projectAssetContent';
export type {
  AssetInformation,
  AssetSnapshot,
  ProjectAssetRow,
  AssetPatch,
} from '../db/desktop/projectAssets';
export type { AssetCandidateView } from '../db/desktop/projectAssetCandidates';
export type { AssetImport } from '../db/desktop/projectAssetImport';

export type {
  AssetTargetView,
  AssetTargetSearch,
  AssetUseView,
  readAssetUses,
} from '../db/desktop/projectAssetAssociations';
export type {
  AssetTarget,
  ProjectAssetLinkRow,
  AssetLinkCreate,
  AssetLinkEdit,
  AssetLinkPatch,
} from '../db/desktop/projectAssets';

export type { AssetReconnect } from '../db/desktop/projectAssetReconnect';

export type { readManuscriptAttachments } from '../db/desktop/projectAssetContent';

export type { DeletedLayer, LayerDefaultRestore } from '../db/desktop/layerStructure';
export type {
  LayerMetadataPatch,
  LayerMetadataUpdate,
  LayerMetadataView,
} from '../db/desktop/layerMetadata';
export type { LayerHostInput } from '../db/desktop/layers';
export type {
  MergeRecordChoice,
  MergeRecordConflict,
  SplitRecordChoice,
  SplitRecordField,
} from '../db/desktop/unitRecordTransforms';
export type { SegmentFormRange } from '../db/desktop/segmentFormRanges';
export type { UnitFormEdit, UnitFormState } from '../db/desktop/unitFormEdits';
export type { UnitRecord, UnitRecordTarget, UnitRecordUpdate } from '../db/desktop/unitRecords';
export type { previewLayerMetadata } from '../db/desktop/layerMetadata';

export type { DesktopLayerEditMethod } from '../db/desktop/client';

export type { UnitTextBasis } from '../db/desktop/unitTextIdentity';
export type { LayerLanguageMember } from '../db/desktop/layerLanguages';
export type { TextLanguageRange } from '../db/desktop/textLanguageRanges';
export type { TextLanguageState } from '../db/desktop/textLanguageWrite';

export { mapTextLanguages, isPendingLanguageSelection } from '../db/desktop/textLanguageRanges';

export { mapFormRanges } from '../db/desktop/segmentFormRanges';

export { capturePeriod, type CaptureDate } from '../db/desktop/capturePeriod';
export type { Place, Observation, Metric, ProfileChange } from '../db/desktop/languageProfile';
export { participantRoles } from '../db/desktop/participantTypes';
export type {
  ParticipantData,
  ParticipantDetail,
  ParticipantLanguage,
  ParticipantEvidence,
  ParticipantSave,
  ParticipantRow,
  ParticipantMaterial,
  ParticipantRole,
} from '../db/desktop/participantTypes';
export type { NamingPreset, PresetChange } from '../db/desktop/namingPresets';
