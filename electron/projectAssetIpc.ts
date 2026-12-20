import { projectTask } from './projectClose';
import { randomUUID } from 'node:crypto';
import { probeVendorRaw } from './vendorRaw';
import { probePreviewDuration, probeSilentVideo } from './silentVideoProbe';
import { probeDesktopMedia } from './mediaProbe';
import { resetAssetPreviews } from '../src/db/desktop/projectAssetPreviews';
import { dialog, ipcMain, type IpcMainInvokeEvent, type WebContents } from 'electron';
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

const choices = new Map<string, AbortController>();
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
  ipcMain.handle(
    'desktop:cancel-project-asset-choice',
    (event, sessionId: unknown, requestId: unknown) => {
      if (typeof sessionId !== 'string' || typeof requestId !== 'string')
        throw new Error('asset choice required');
      choices.get(`${event.sender.id}/${sessionId}/${requestId}`)?.abort();
    },
  );
  ipcMain.handle(
    'desktop:choose-project-asset',
    projectTask(async (event: IpcMainInvokeEvent, sessionId: unknown, requestId: unknown) => {
      if (typeof sessionId !== 'string') throw new Error('project session required');
      if (requestId !== undefined && (typeof requestId !== 'string' || requestId.length > 128))
        throw new Error('asset choice required');
      const key = `${event.sender.id}/${sessionId}/${requestId ?? randomUUID()}`;
      if (choices.has(key)) throw new Error('asset choice is pending');
      const controller = new AbortController();
      choices.set(key, controller);
      try {
        const sender = event.sender;
        trackAssetWindow(sender);
        const scope = {
          sessionId,
          epoch: desktopSessionEpoch(),
          ownerId: sender.id,
          folder: desktopSessionFolder(sessionId),
        };
        const isCurrent = () =>
          !controller.signal.aborted &&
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
          async (file, signal) => {
            const combined = AbortSignal.any([signal, controller.signal]);
            return (
              (await probeVendorRaw(file, combined, picked.filePaths[0])) ??
              probeDesktopMedia(ffmpeg, file, combined)
            );
          },
          (file, signal) =>
            probeSilentVideo(sender, sessionId, file, AbortSignal.any([signal, controller.signal])),
          (file, signal, video) =>
            probePreviewDuration(
              sender,
              sessionId,
              file,
              AbortSignal.any([signal, controller.signal]),
              video,
              true,
            ),
        );
        try {
          return describeAssetCandidate(requireDesktopSession(sessionId).db, scope, candidateId);
        } catch (error) {
          cancelAssetCandidate(scope, candidateId);
          throw error;
        }
      } catch (error) {
        if (controller.signal.aborted) return { cancelled: true };
        throw error;
      } finally {
        choices.delete(key);
      }
    }),
  );
}
