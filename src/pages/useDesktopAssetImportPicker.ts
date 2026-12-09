import { useEffect, useRef, useState } from 'react';
import {
  createDesktopClient,
  type AssetCandidateView,
  type AssetCatalogItem,
  type AssetSnapshot,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { transcriptionAssetAvailable } from './desktopAssetDisplay';

export function useDesktopAssetImportPicker(
  host: DesktopReadHost,
  sessionId: string,
  onImported: (item: AssetCatalogItem) => void,
) {
  const [candidate, setCandidate] = useState<AssetCandidateView | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [chooseFailed, setChooseFailed] = useState(false);
  const pending = useRef(false);
  const request = useRef<string | null>(null);
  const live = useRef(false);
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      if (request.current)
        void host.cancelProjectAssetChoice?.(sessionId, request.current).catch(() => {});
    };
  }, [host, sessionId]);
  const choose = async () => {
    if (pending.current || !host.chooseProjectAsset) return false;
    pending.current = true;
    const requestId = crypto.randomUUID();
    request.current = requestId;
    setChoosing(true);
    setChooseFailed(false);
    try {
      const result = await host.chooseProjectAsset(sessionId, requestId);
      if ('cancelled' in result) return false;
      if (
        request.current !== requestId ||
        !live.current ||
        readOpenProjectSession() !== sessionId
      ) {
        await createDesktopClient({ desktopCall: host.desktopCall }).cancelAssetImport(
          sessionId,
          result.candidateId,
        );
        return false;
      }
      setCandidate(result);
      return true;
    } catch {
      if (live.current && request.current === requestId) setChooseFailed(true);
      return false;
    } finally {
      if (request.current === requestId) {
        request.current = null;
        pending.current = false;
        if (live.current) setChoosing(false);
      }
    }
  };
  const cancelChoose = () => {
    const active = request.current;
    request.current = null;
    pending.current = false;
    setChoosing(false);
    if (active) void host.cancelProjectAssetChoice?.(sessionId, active).catch(() => {});
  };
  const bindSaved = (snapshot: AssetSnapshot) => {
    void createDesktopClient({ desktopCall: host.desktopCall })
      .readAssetCatalog(sessionId, { deleted: false })
      .then((catalog) => {
        if (!live.current) return;
        const item = catalog.find((row) => row.asset.id === snapshot.asset.id);
        if (item && transcriptionAssetAvailable(item)) onImported(item);
      })
      .catch(() => {});
  };
  return {
    candidate,
    choosing,
    chooseFailed,
    choose,
    cancelChoose,
    closeImport: () => setCandidate(null),
    bindSaved,
  };
}
