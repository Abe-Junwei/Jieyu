import {
  subscribeDesktopTextClose,
  reportDesktopTextClose,
  resetDesktopTextClose,
} from './desktopCloseFlush';
import type { HelpUpdateSnapshot } from '../src/desktop/helpUpdateState';
import type { ProjectTranscriptionInput } from '../src/desktop/transcriptionTypes';
import type { ProjectCreationFields } from '../src/desktop/projectCreationTypes';
import { contextBridge, ipcRenderer } from 'electron';
export interface RequestChunkEvent {
  requestId: string;
  chunk: string;
}

const desktop = {
  freshProfile: process.argv.includes('--jieyu-fresh-profile'),
  getHelpUpdates: (): Promise<HelpUpdateSnapshot> =>
    ipcRenderer.invoke('desktop:help-updates-state'),
  onHelpUpdatesChanged: (listener: (state: HelpUpdateSnapshot) => void) => {
    const handler = (_event: unknown, state: HelpUpdateSnapshot) => listener(state);
    ipcRenderer.on('desktop:help-updates-changed', handler);
    return () => ipcRenderer.removeListener('desktop:help-updates-changed', handler);
  },
  openHelp: (
    topic: string,
    theme: 'light' | 'dark',
    bounds: { x: number; y: number; width: number; height: number },
  ) => ipcRenderer.invoke('desktop:open-help', topic, theme, bounds),
  setHelpBounds: (bounds: { x: number; y: number; width: number; height: number }) =>
    ipcRenderer.send('desktop:help-bounds', bounds),
  closeHelp: () => ipcRenderer.send('desktop:close-help'),
  onHelpClosed: (listener: () => void) => {
    const handler = () => listener();
    ipcRenderer.on('desktop:help-closed', handler);
    return () => {
      ipcRenderer.removeListener('desktop:help-closed', handler);
    };
  },
  writeProbe: (note: string) => ipcRenderer.invoke('skeleton:write-probe', note),
  openProject: (folder: string) => ipcRenderer.invoke('skeleton:open-project', folder),
  openDesktopSession: (folder: string) => ipcRenderer.invoke('desktop:open-session', folder),
  closeDesktopSession: (sessionId: string) =>
    ipcRenderer.invoke('desktop:close-session', sessionId),
  inspectProjectClose: (sessionId: string) =>
    ipcRenderer.invoke('desktop:inspect-project-close', sessionId),
  closeProjectSession: (sessionId: string, allowHistory = false) =>
    ipcRenderer.invoke('desktop:close-project-session', sessionId, allowHistory),
  mapTile: (sessionId: string, id: string, path: string, connectionKey: string) =>
    ipcRenderer.invoke('desktop:distribution-tile', sessionId, id, path, connectionKey),
  getBasemap: () => ipcRenderer.invoke('desktop:distribution-basemap'),
  setBasemap: (input: unknown) => ipcRenderer.invoke('desktop:distribution-set-basemap', input),
  searchPlace: (sessionId: string, id: string, query: string, locale: string, expected: unknown) =>
    ipcRenderer.invoke('desktop:distribution-search', sessionId, id, query, locale, expected),
  reversePlace: (
    sessionId: string,
    id: string,
    latitude: number,
    longitude: number,
    locale: string,
    expected: unknown,
  ) =>
    ipcRenderer.invoke(
      'desktop:distribution-reverse',
      sessionId,
      id,
      latitude,
      longitude,
      locale,
      expected,
    ),
  getPlaceSearchConfig: () => ipcRenderer.invoke('desktop:distribution-config'),
  setPlaceSearchConfig: (input: unknown) =>
    ipcRenderer.invoke('desktop:distribution-set-config', input),
  desktopCall: (sessionId: string, method: string, args: unknown) =>
    ipcRenderer.invoke('desktop:call', sessionId, method, args),
  chooseLocalWhisper: (sessionId: string) =>
    ipcRenderer.invoke('desktop:choose-local-whisper', sessionId),
  chooseTranscriptionModel: (sessionId: string) =>
    ipcRenderer.invoke('desktop:choose-transcription-model', sessionId),
  transcribeProject: (sessionId: string, input: ProjectTranscriptionInput) =>
    ipcRenderer.invoke('desktop:transcribe-project', sessionId, input),
  cancelProjectTranscription: (sessionId: string, requestId: string) =>
    ipcRenderer.invoke('desktop:cancel-project-transcription', sessionId, requestId),
  projectReadEnabled: true,
  projectCenter: (input: import('../src/desktop/projectCenterTypes').ProjectCenterRequest) =>
    ipcRenderer.invoke('desktop:project-center', input),
  readWorkspaceView: () => ipcRenderer.invoke('desktop:workspace-view-read'),
  writeWorkspaceView: (view: 'cards' | 'list') =>
    ipcRenderer.invoke('desktop:workspace-view-write', view),
  searchCreationLanguages: (input: { query: string; locale: string; offset?: number }) =>
    ipcRenderer.invoke('desktop:creation-catalog', input),
  chooseProjectCreationParent: (sessionId: string | null) =>
    ipcRenderer.invoke('desktop:choose-creation-parent', sessionId),
  createConfiguredProject: (grantId: string, fields: ProjectCreationFields) =>
    ipcRenderer.invoke('desktop:create-configured-project', grantId, fields),
  projectCreationCommand: (grantId: string, action: 'inspect' | 'resume' | 'cancel' | 'abandon') =>
    ipcRenderer.invoke('desktop:project-creation-command', grantId, action),
  openCreatedProject: (grantId: string) =>
    ipcRenderer.invoke('desktop:open-created-project', grantId),
  listProjectCreations: () => ipcRenderer.invoke('desktop:list-project-creations'),
  changeProjectCreationHistory: (
    reviewId: string,
    action: 'compact' | 'abandon' | 'clear',
    value?: string | string[],
  ) => ipcRenderer.invoke('desktop:change-creation-history', reviewId, action, value),
  recoverProjectCreation: (reviewId: string, key: string) =>
    ipcRenderer.invoke('desktop:recover-project-creation', reviewId, key),
  openDesktopExchangeCopy: () => ipcRenderer.invoke('desktop:open-exchange-copy'),
  chooseExistingProject: (expectedSessionId: string | null) =>
    ipcRenderer.invoke('desktop:choose-existing-project', expectedSessionId),
  restoreStartupProject: () => ipcRenderer.invoke('desktop:restore-startup-project'),
  relocateRecentProject: (projectId: string, previousPath: string) =>
    ipcRenderer.invoke('desktop:relocate-recent-project', projectId, previousPath),
  listRecentProjects: () => ipcRenderer.invoke('desktop:list-recent-projects'),
  openRecentProject: (projectId: string, absolutePath: string, expectedSessionId: string | null) =>
    ipcRenderer.invoke('desktop:open-recent-project', projectId, absolutePath, expectedSessionId),
  rememberCurrentProject: (sessionId: string, refreshOnly?: true) =>
    ipcRenderer.invoke('desktop:remember-current-project', sessionId, refreshOnly),
  removeRecentProject: (projectId: string, absolutePath: string) =>
    ipcRenderer.invoke('desktop:remove-recent-project', projectId, absolutePath),
  chooseDesktopFolder: () => ipcRenderer.invoke('desktop:choose-folder'),
  importRecording: (sessionId: string | null) =>
    ipcRenderer.invoke('desktop:import-recording', sessionId),
  chooseProjectAsset: (sessionId: string, requestId?: string) =>
    ipcRenderer.invoke('desktop:choose-project-asset', sessionId, requestId),
  cancelProjectAssetChoice: (sessionId: string, requestId: string) =>
    ipcRenderer.invoke('desktop:cancel-project-asset-choice', sessionId, requestId),
  chooseImportFile: (sessionId: string) =>
    ipcRenderer.invoke('desktop:choose-import-file', sessionId),
  chooseExportFile: (sessionId: string, name: string) =>
    ipcRenderer.invoke('desktop:choose-export-file', sessionId, name),
  listDailyBackups: (sessionId: string) => ipcRenderer.invoke('desktop:list-backups', sessionId),
  restoreDailyBackup: (sessionId: string, day: string) =>
    ipcRenderer.invoke('desktop:restore-backup', sessionId, day),
  listSourceAlignmentBackups: (sessionId: string) =>
    ipcRenderer.invoke('desktop:list-source-alignment-backups', sessionId),
  restoreSourceAlignmentBackup: (sessionId: string, operationId: string) =>
    ipcRenderer.invoke('desktop:restore-source-alignment-backup', sessionId, operationId),
  completeSourceAlignmentWithBackup: (sessionId: string, input: Record<string, unknown>) =>
    ipcRenderer.invoke('desktop:source-alignment-complete-with-backup', sessionId, input),
  cancelSourceAlignmentCompletion: (sessionId: string, operationId: string) =>
    ipcRenderer.invoke('desktop:source-alignment-cancel-completion', sessionId, operationId),
  openRestoredBackup: (sessionId: string) =>
    ipcRenderer.invoke('desktop:open-restored-backup', sessionId),
  desktopVideoExchange: (
    sessionId: string,
    manuscriptId: string,
    include?: string,
    sourceKey?: string,
  ) => ipcRenderer.invoke('desktop:video-exchange', sessionId, manuscriptId, include, sourceKey),
  desktopVideoProxy: (sessionId: string, manuscriptId: string, action: string) =>
    ipcRenderer.invoke('desktop:video-proxy', sessionId, manuscriptId, action),
  desktopMediaUrl: (sessionId: string, mediaId: string, manuscriptId?: string) =>
    ipcRenderer.invoke('desktop:media-url', sessionId, mediaId, manuscriptId),
  storeSecret: (plain: string) => ipcRenderer.invoke('skeleton:store-secret', plain),
  startRequest: (requestId: string, url: string) =>
    ipcRenderer.invoke('skeleton:start-request', requestId, url),
  abortRequest: (requestId: string) => ipcRenderer.invoke('skeleton:abort-request', requestId),
  onOperationHistory: (label: string, open: () => void) => {
    const show = () => open();
    ipcRenderer.on('desktop:show-history', show);
    ipcRenderer.send('desktop:history-menu', label);
    return () => {
      ipcRenderer.removeListener('desktop:show-history', show);
      ipcRenderer.send('desktop:history-menu', null);
    };
  },
  onTextClose: subscribeDesktopTextClose,
  reportTextClose: reportDesktopTextClose,
  onDiscardClose: (listener: () => void) => {
    const wrapped = () => {
      resetDesktopTextClose();
      listener();
    };
    ipcRenderer.on('desktop:discard-close', wrapped);
    return () => {
      ipcRenderer.removeListener('desktop:discard-close', wrapped);
    };
  },
  onRequestChunk: (listener: (event: RequestChunkEvent) => void) => {
    const wrapped = (_event: unknown, payload: RequestChunkEvent) => listener(payload);
    ipcRenderer.on('skeleton:request-chunk', wrapped);
    return () => {
      ipcRenderer.removeListener('skeleton:request-chunk', wrapped);
    };
  },
  mediaUrl: (name: string) => ipcRenderer.invoke('skeleton:media-url', name),
  openStorage: (folder: string) => ipcRenderer.invoke('storage:open', folder),
  storageCall: (method: string, args: readonly unknown[]) =>
    ipcRenderer.invoke('storage:call', method, args),
  reopenStorage: () => ipcRenderer.invoke('storage:reopen'),
};

contextBridge.exposeInMainWorld('jieyuDesktop', desktop);

export type JieyuDesktop = typeof desktop;
