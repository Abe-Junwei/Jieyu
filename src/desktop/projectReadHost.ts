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
export interface DesktopReadHost {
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
  chooseExistingProject?(
    expectedSessionId: string | null,
  ): Promise<{ sessionId: string; recentProjectsUnavailable?: true } | { cancelled: true }>;
  listRecentProjects?(): Promise<RecentProjectsResult>;
  openRecentProject?(
    projectId: string,
    absolutePath: string,
    expectedSessionId: string | null,
  ): Promise<{ sessionId: string; recentProjectsUnavailable?: true }>;
  rememberCurrentProject?(sessionId: string): Promise<RecentProjectsResult>;
  removeRecentProject?(projectId: string, absolutePath: string): Promise<RecentProjectsResult>;
  chooseDesktopFolder(): Promise<
    { sessionId: string; recentProjectsUnavailable?: true } | { cancelled: true }
  >;
  startTextProject?(title: string, operationId: string): Promise<{ sessionId: string }>;
  importRecording?(
    sessionId: string | null,
  ): Promise<
    | { cancelled: true }
    | { relpath: string; sha256: string; filename: string; url: string; sessionId: string }
  >;
  chooseImportFile?(
    sessionId: string,
  ): Promise<{ grantId: string; rolesGrantId?: string } | { cancelled: true }>;
  chooseExportFile?(
    sessionId: string,
    name: string,
  ): Promise<{ grantId: string } | { cancelled: true }>;
  listDailyBackups?(sessionId: string): Promise<{ days: string[] }>;
  restoreDailyBackup?(
    sessionId: string,
    day: string,
  ): Promise<{ cancelled: true } | { folder: string }>;
  openRestoredBackup?(sessionId: string): Promise<{ sessionId: string }>;
  chooseLocalWhisper?(sessionId: string): Promise<TranscriptionModel | { cancelled: true }>;
  chooseTranscriptionModel?(sessionId: string): Promise<TranscriptionModel | { cancelled: true }>;
  transcribeProject?(
    sessionId: string,
    input: ProjectTranscriptionInput,
  ): Promise<ProjectTranscriptionResult>;
  cancelProjectTranscription?(sessionId: string, requestId: string): Promise<void>;
  desktopCall(sessionId: string, method: string, args: unknown): Promise<unknown>;
  onTextClose?(listener: () => void): () => void;
  reportTextClose?(result: string): void;
  onDiscardClose?(listener: () => void): () => void;
  desktopMediaUrl(sessionId: string, mediaId: string): Promise<{ url: string }>;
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
