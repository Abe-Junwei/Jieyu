import { probeDesktopMedia } from './mediaProbe';
import { resetAssetPreviews } from '../src/db/desktop/projectAssetPreviews';
import { dialog, ipcMain, type WebContents } from 'electron';
import {
  prepareAssetCandidate,
  describeAssetCandidate,
  cancelAssetCandidate,
  resetAssetCandidates,
} from '../src/db/desktop/projectAssetCandidates';
import {
  desktopSessionEpoch,
  desktopSessionFolder,
  liveDesktopSession,
  requireDesktopSession,
} from '../src/db/desktop/projectSession';

const tracked = new WeakSet<WebContents>();
export function trackAssetWindow(sender: WebContents): void {
  if (tracked.has(sender)) return;
  const ownerId = sender.id;
  tracked.add(sender);
  sender.once('destroyed', () => {
    resetAssetPreviews(ownerId);
    resetAssetCandidates(ownerId);
  });
}
export function registerProjectAssetIpc(ffmpeg: string | null): void {
  ipcMain.handle('desktop:choose-project-asset', async (event, sessionId: unknown) => {
    if (typeof sessionId !== 'string') throw new Error('project session required');
    const sender = event.sender;
    trackAssetWindow(sender);
    const scope = {
      sessionId,
      epoch: desktopSessionEpoch(),
      ownerId: sender.id,
      folder: desktopSessionFolder(sessionId),
    };
    const isCurrent = () =>
      !sender.isDestroyed() &&
      desktopSessionEpoch() === scope.epoch &&
      liveDesktopSession()?.sessionId === sessionId;
    const picked = await dialog.showOpenDialog({ properties: ['openFile'] });
    if (picked.canceled || picked.filePaths[0] === undefined || !isCurrent())
      return { cancelled: true };
    const candidateId = await prepareAssetCandidate(
      scope,
      picked.filePaths[0],
      isCurrent,
      (file, signal) => probeDesktopMedia(ffmpeg, file, signal),
    );
    try {
      return describeAssetCandidate(requireDesktopSession(sessionId).db, scope, candidateId);
    } catch (error) {
      cancelAssetCandidate(scope, candidateId);
      throw error;
    }
  });
}
