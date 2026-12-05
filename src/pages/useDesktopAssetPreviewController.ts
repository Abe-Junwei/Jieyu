import { useEffect, useState } from 'react';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { readOpenProjectSession } from '../desktop/openProjectSession';

type Preview = Awaited<ReturnType<ReturnType<typeof createDesktopClient>['previewProjectAsset']>>;
export function useDesktopAssetPreviewController(
  host: DesktopReadHost,
  sessionId: string,
  assetId: string,
) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [failed, setFailed] = useState(false);
  const [epoch, setEpoch] = useState(0);
  const [measured, setMeasured] = useState('');
  useEffect(() => {
    let live = true;
    let previewId: string | null = null;
    const client = createDesktopClient({ desktopCall: host.desktopCall });
    const release = (id: string) => {
      void client.releaseAssetPreview(sessionId, id).catch(() => {
        /* Session teardown also revokes the grant. */
      });
    };
    setPreview(null);
    setFailed(false);
    setMeasured('');
    void client
      .previewProjectAsset(sessionId, assetId)
      .then((result) => {
        if (!live || readOpenProjectSession() !== sessionId) {
          if (result.previewId) release(result.previewId);
          return;
        }
        previewId = result.previewId;
        setPreview(result);
      })
      .catch(() => {
        if (live) setFailed(true);
      });
    return () => {
      live = false;
      if (previewId) release(previewId);
    };
  }, [host, sessionId, assetId, epoch]);
  return { preview, failed, measured, setMeasured, retry: () => setEpoch((value) => value + 1) };
}
