import { projectTask } from './projectClose';
import { BrowserWindow, dialog, ipcMain, type IpcMainInvokeEvent } from 'electron';
import { readManifest } from '../src/db/desktop/videoProxyFiles';
import { originalProblem, sourceFor, verifiedProxyPlayback } from './videoProxyPlayback';
import {
  assertExportTarget,
  canExportVideoManuscriptMedia,
  videoExchangeReviewKey,
  exportDesktopVideoManuscript,
  saveDesktopPackage,
} from '../src/db/desktop/projectExchange';
import { requireDesktopSession } from '../src/db/desktop/projectSession';

export function registerVideoExchangeIpc(
  hasDecoder: boolean,
  trusted: (event: IpcMainInvokeEvent) => boolean,
) {
  ipcMain.handle(
    'desktop:video-exchange',
    projectTask(
      async (
        event: IpcMainInvokeEvent,
        session: unknown,
        manuscriptId: unknown,
        include: unknown,
        expectedSource: unknown,
      ) => {
        if (
          !trusted(event) ||
          typeof session !== 'string' ||
          typeof manuscriptId !== 'string' ||
          (include !== undefined &&
            include !== 'annotations' &&
            include !== 'original' &&
            include !== 'proxy')
        )
          throw new Error('invalid video exchange request');
        const source = sourceFor(session, manuscriptId);
        const reviewKey = () =>
          JSON.stringify([
            session,
            source.prefix,
            source.assetId,
            videoExchangeReviewKey(requireDesktopSession(session).db, manuscriptId),
          ]);
        const sourceKey = reviewKey();
        if (include !== undefined && expectedSource !== sourceKey)
          throw new Error('video source changed');
        if (include === undefined) {
          const manifest = readManifest(source);
          const problem = await originalProblem(source, manifest ?? undefined);
          const canShare = canExportVideoManuscriptMedia(
            requireDesktopSession(session).db,
            manuscriptId,
          );
          const copy =
            canShare && problem && manifest
              ? await verifiedProxyPlayback(
                  session,
                  manuscriptId,
                  source,
                  manifest,
                  problem,
                  hasDecoder,
                )
              : null;
          return {
            media: canShare ? (problem ? (copy ? 'proxy' : null) : 'original') : null,
            sourceKey,
          };
        }
        const window = BrowserWindow.fromWebContents(event.sender);
        if (!window) throw new Error('video workspace is not available');
        const selected = await dialog.showSaveDialog(window, {
          defaultPath: include === 'annotations' ? 'manuscript.jyt' : 'manuscript.jym',
          filters: [{ name: 'Jieyu', extensions: [include === 'annotations' ? 'jyt' : 'jym'] }],
        });
        if (selected.canceled || !selected.filePath) return { saved: false };
        const current = sourceFor(session, manuscriptId);
        if (
          current.prefix !== source.prefix ||
          current.assetId !== source.assetId ||
          reviewKey() !== sourceKey
        )
          throw new Error('video source changed');
        assertExportTarget(current.folder, selected.filePath, [current.media.relpath]);
        const bytes = exportDesktopVideoManuscript(
          requireDesktopSession(session).db,
          current.folder,
          manuscriptId,
          include,
        );
        saveDesktopPackage(selected.filePath, bytes);
        return { saved: true };
      },
    ),
  );
}
