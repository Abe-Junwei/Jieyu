import { useLayoutEffect, useRef, useState } from 'react';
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
  onImported?: (item: AssetCatalogItem | null) => void,
  onCandidate?: (file: AssetCandidateView) => void,
) {
  const [candidate, setCandidate] = useState<AssetCandidateView | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [chooseFailed, setChooseFailed] = useState(false);
  const binding = useRef<string | null>(null);
  const request = useRef<string | null>(null);
  const live = useRef(false);
  const { cancelProjectAssetChoice } = host;
  useLayoutEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
      binding.current = null;
      const active = request.current;
      request.current = null;
      if (active) void cancelProjectAssetChoice?.(sessionId, active).catch(() => {});
    };
  }, [cancelProjectAssetChoice, sessionId]);
  const choose = async () => {
    if (request.current || binding.current || !host.chooseProjectAsset) return false;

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
      // Draft owners register disposal before a close can unmount the picker.
      if (onCandidate) onCandidate(result);
      else setCandidate(result);
      return true;
    } catch {
      if (live.current && request.current === requestId) setChooseFailed(true);
      return false;
    } finally {
      if (request.current === requestId) {
        request.current = null;
        if (live.current) setChoosing(false);
      }
    }
  };
  const cancelChoose = () => {
    const active = request.current;
    request.current = null;
    binding.current = null;
    setChoosing(false);
    if (active)
      void host.cancelProjectAssetChoice?.(sessionId, active).catch(() => {
        if (live.current && !request.current && !binding.current) setChooseFailed(true);
      });
  };
  const bindSaved = (snapshot: AssetSnapshot) => {
    if (!onImported) return;
    onImported(null);
    const token = crypto.randomUUID();
    binding.current = token;
    setChoosing(true);
    setChooseFailed(false);
    const current = () =>
      live.current && binding.current === token && readOpenProjectSession() === sessionId;
    void createDesktopClient({ desktopCall: host.desktopCall })
      .readAssetCatalog(sessionId, { deleted: false })
      .then((catalog) => {
        if (!current()) return;
        const item = catalog.find((row) => row.asset.id === snapshot.asset.id);
        if (item && transcriptionAssetAvailable(item)) onImported(item);
        else setChooseFailed(true);
      })
      .catch(() => {
        if (current()) setChooseFailed(true);
      })
      .finally(() => {
        if (binding.current === token) {
          binding.current = null;
          setChoosing(false);
        }
      });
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
