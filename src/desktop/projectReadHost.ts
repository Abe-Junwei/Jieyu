import type { AssetCandidateView } from '../db/desktop/projectAssetCandidates';
import type {
  TranscriptionModel,
  ProjectTranscriptionInput,
  ProjectTranscriptionResult,
} from './transcriptionTypes';
import type { ProjectContentView, WorkspaceViewResult } from './workspaceView';
import type { RecentProjectsResult, RecentProjectStartupResult } from './recentProjectsHost';
import type {
  ProjectCreationFields,
  ProjectCreationLocation,
  ProjectCreationResult,
  CreatedProjectOpen,
  ProjectCreationRecovery,
  ProjectCreationHistoryResult,
  ProjectCreationHistoryChange,
} from './projectCreationTypes';
import type { CreationCatalogPage } from './creationCatalogTypes';
export interface PlaceSuggestion {
  description: string;
  latitude: number;
  longitude: number;
  country_code: string | null;
}
export type PlaceSearchConfig =
  { provider: 'locationiq'; token: string } | { provider: 'nominatim'; endpoint: string };
export type PlaceSearchSummary =
  | { provider: 'locationiq'; sessionOnly?: true }
  | { provider: 'nominatim'; endpoint: string; sessionOnly?: true };
export type BasemapConnection =
  { provider: 'osm' } | { provider: 'xyz'; template: string; attribution: string };
export type BasemapSummary = {
  savedXyzHost?: string;
  provider: BasemapConnection['provider'];
  host: string;
  attribution?: string;
  key: string;
  sessionOnly?: true;
};
export interface ProjectCloseInspection {
  state: 'ready' | 'busy' | 'stale' | 'closed' | 'partial';
  hasHistory: boolean;
}
export interface ProjectCloseResult {
  state: 'closed' | 'busy' | 'stale' | 'failed' | 'partial';
}
export interface DesktopReadHost {
  inspectProjectClose?(sessionId: string): Promise<ProjectCloseInspection>;
  closeProjectSession?(sessionId: string, allowHistory?: boolean): Promise<ProjectCloseResult>;
  getPlaceSearchConfig?(): Promise<PlaceSearchSummary | null>;
  setPlaceSearchConfig?(config: PlaceSearchConfig | null): Promise<PlaceSearchSummary | null>;
  getBasemap?(): Promise<BasemapSummary | null>;
  setBasemap?(
    connection: BasemapConnection | { provider: 'saved-xyz' } | null,
  ): Promise<BasemapSummary | null>;
  mapTile?(
    sessionId: string,
    id: string,
    path: string,
    connectionKey: string,
  ): Promise<ArrayBuffer>;
  reversePlace?(
    sessionId: string,
    id: string,
    latitude: number,
    longitude: number,
    locale: string,
    expected: PlaceSearchSummary,
  ): Promise<PlaceSuggestion | null>;
  searchPlace?(
    sessionId: string,
    id: string,
    query: string,
    locale: string,
    expected: PlaceSearchSummary,
  ): Promise<PlaceSuggestion[]>;
  projectCenter?(
    input: import('./projectCenterTypes').ProjectCenterRequest,
  ): Promise<import('./projectCenterTypes').ProjectCenterResult>;
  listProjectCreations?(): Promise<ProjectCreationHistoryResult>;
  changeProjectCreationHistory?(
    reviewId: string,
    action: 'compact' | 'abandon' | 'clear',
    value?: string | string[],
  ): Promise<ProjectCreationHistoryChange>;
  recoverProjectCreation?(reviewId: string, key: string): Promise<ProjectCreationRecovery>;
  readWorkspaceView?(): Promise<WorkspaceViewResult>;
  writeWorkspaceView?(view: ProjectContentView): Promise<WorkspaceViewResult>;
  searchCreationLanguages?(input: {
    query: string;
    locale: string;
    offset?: number;
  }): Promise<CreationCatalogPage>;
  chooseProjectCreationParent?(expectedSessionId: string | null): Promise<ProjectCreationLocation>;
  createConfiguredProject?(
    grantId: string,
    fields: ProjectCreationFields,
  ): Promise<ProjectCreationResult>;
  projectCreationCommand?(
    grantId: string,
    action: 'inspect' | 'resume' | 'cancel' | 'abandon',
  ): Promise<ProjectCreationResult>;
  openCreatedProject?(grantId: string): Promise<CreatedProjectOpen>;
  projectReadEnabled: boolean;
  restoreStartupProject?(): Promise<RecentProjectStartupResult>;
  relocateRecentProject?(
    projectId: string,
    previousPath: string,
  ): Promise<RecentProjectsResult | { status: 'cancelled' }>;
  openDesktopExchangeCopy?(): Promise<
    { sessionId: string; recentProjectsUnavailable?: true } | { cancelled: true }
  >;
  chooseExistingProject?(
    expectedSessionId: string | null,
  ): Promise<{ sessionId: string; recentProjectsUnavailable?: true } | { cancelled: true }>;
  listRecentProjects?(): Promise<RecentProjectsResult>;
  openRecentProject?(
    projectId: string,
    absolutePath: string,
    expectedSessionId: string | null,
  ): Promise<{ sessionId: string; recentProjectsUnavailable?: true }>;
  rememberCurrentProject?(sessionId: string, refreshOnly?: true): Promise<RecentProjectsResult>;
  removeRecentProject?(projectId: string, absolutePath: string): Promise<RecentProjectsResult>;
  chooseDesktopFolder(): Promise<
    { sessionId: string; recentProjectsUnavailable?: true } | { cancelled: true }
  >;
  importRecording?(
    sessionId: string | null,
  ): Promise<
    | { cancelled: true }
    | { relpath: string; sha256: string; filename: string; url: string; sessionId: string }
  >;
  chooseProjectAsset?(
    sessionId: string,
    requestId?: string,
  ): Promise<AssetCandidateView | { cancelled: true }>;
  cancelProjectAssetChoice?(sessionId: string, requestId: string): Promise<void>;
  chooseImportFile?(
    sessionId: string,
  ): Promise<{ grantId: string; rolesGrantId?: string; fileName: string } | { cancelled: true }>;
  chooseExportFile?(
    sessionId: string,
    name: string,
  ): Promise<{ grantId: string } | { cancelled: true }>;
  listDailyBackups?(sessionId: string): Promise<{ days: string[] }>;
  restoreDailyBackup?(
    sessionId: string,
    day: string,
  ): Promise<{ cancelled: true } | { folder: string }>;
  listSourceAlignmentBackups?(sessionId: string): Promise<{
    backups: Array<{
      operationId: string;
      attemptId: string;
      projectId: string;
      alignmentId: string;
      previewDigest: string;
      publishedAt: string;
      publishSequence: number;
      fileCount: number;
    }>;
  }>;
  restoreSourceAlignmentBackup?(
    sessionId: string,
    operationId: string,
  ): Promise<{ cancelled: true } | { folder: string }>;
  cancelSourceAlignmentCompletion?(sessionId: string, operationId: string): Promise<void>;
  completeSourceAlignmentWithBackup?(
    sessionId: string,
    input: {
      operationId: string;
      manuscriptId: string;
      alignmentId: string;
      expectedRevision: number;
      confirmedDigest: string;
      excludedUntimedIds?: string[];
      waiver?: { attemptId: string; failureDigest: string };
    },
  ): Promise<
    | { status: 'completed'; result: unknown; rotationIncomplete?: true }
    | {
        status: 'backup-failed';
        operationId: string;
        attemptId: string;
        previewDigest: string;
        failureDigest: string;
        message: string;
      }
  >;
  openRestoredBackup?(sessionId: string): Promise<{ sessionId: string }>;
  chooseLocalWhisper?(sessionId: string): Promise<TranscriptionModel | { cancelled: true }>;
  chooseTranscriptionModel?(sessionId: string): Promise<TranscriptionModel | { cancelled: true }>;
  transcribeProject?(
    sessionId: string,
    input: ProjectTranscriptionInput,
  ): Promise<ProjectTranscriptionResult>;
  cancelProjectTranscription?(sessionId: string, requestId: string): Promise<void>;
  desktopCall(sessionId: string, method: string, args: unknown): Promise<unknown>;
  onOperationHistory?(label: string, open: () => void): () => void;
  onTextClose?(listener: (token: string) => void): () => void;
  reportTextClose?(result: string, token?: string): void;
  onDiscardClose?(listener: () => void): () => void;
  desktopVideoExchange?(
    sessionId: string,
    manuscriptId: string,
    include?: import('./videoProxyTypes').DesktopVideoExchangeContent,
    sourceKey?: string,
  ): Promise<{ media: 'original' | 'proxy' | null; sourceKey: string } | { saved: boolean }>;
  desktopVideoProxy?(
    sessionId: string,
    manuscriptId: string,
    action: import('./videoProxyTypes').DesktopVideoProxyAction,
  ): Promise<import('./videoProxyTypes').DesktopVideoProxyState>;
  desktopMediaUrl(
    sessionId: string,
    mediaId: string,
    manuscriptId?: string,
  ): Promise<{ url: string }>;
}

export function readDesktopProjectHost(): DesktopReadHost | null {
  const host = (globalThis as { jieyuDesktop?: Partial<DesktopReadHost> }).jieyuDesktop;
  if (
    host?.projectReadEnabled !== true ||
    host.chooseDesktopFolder === undefined ||
    host.desktopCall === undefined ||
    host.desktopMediaUrl === undefined
  ) {
    return null;
  }
  return host as DesktopReadHost;
}
