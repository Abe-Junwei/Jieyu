import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { createDesktopClient, type AssetUseView } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import { readOpenProjectSession } from '../desktop/openProjectSession';
import { desktopCorpusLocateHref } from './desktopCorpusLocate';
export function useDesktopAssetUsesController(
  host: DesktopReadHost,
  sessionId: string,
  assetId: string,
  onClose: () => void,
) {
  const navigate = useNavigate();
  const [locateFailed, setLocateFailed] = useState(false);
  const live = useRef(false);
  const uses = useQuery({
    queryKey: [...desktopQueryKeys.assets(sessionId), 'uses', assetId],
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    queryFn: () =>
      createDesktopClient({ desktopCall: host.desktopCall }).readAssetUses(sessionId, assetId),
  });
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const open = async (entry: AssetUseView) => {
    setLocateFailed(false);
    try {
      const latest = await createDesktopClient({ desktopCall: host.desktopCall }).readAssetUses(
        sessionId,
        assetId,
      );
      if (!live.current || readOpenProjectSession() !== sessionId) return;
      const resolved = latest.entries.find(
        (row) => row.id === entry.id && row.origin === entry.origin,
      );
      const target = resolved?.location;
      if (!target?.available) throw new Error('asset usage target is unavailable');
      let href = '/';
      if (target.target.kind === 'lexeme')
        href = `/lexicon?${new URLSearchParams({ lexemeId: target.target.id })}`;
      else if (target.target.kind === 'manuscript')
        href =
          resolved?.origin === 'link'
            ? `/?${new URLSearchParams({ attachments: target.target.id, attachmentAsset: assetId })}`
            : `/transcription?${new URLSearchParams({ manuscriptId: target.target.id })}`;
      else if (target.target.kind === 'unit' && target.manuscriptId && target.layerId)
        href = desktopCorpusLocateHref({
          manuscriptId: target.manuscriptId,
          layerId: target.layerId,
          unitId: target.target.id,
        });
      await navigate(href);
      if (live.current) onClose();
    } catch {
      if (live.current) setLocateFailed(true);
    }
  };
  return { uses, open, locateFailed };
}
