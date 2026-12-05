import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createDesktopClient, type AssetCandidateView } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import { readOpenProjectSession } from '../desktop/openProjectSession';

export function useDesktopProjectAssetsController(host: DesktopReadHost, sessionId: string) {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [candidate, setCandidate] = useState<AssetCandidateView | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [chooseFailed, setChooseFailed] = useState(false);
  const composing = useRef(false);
  const pending = useRef(false);
  const live = useRef(false);
  const catalog = useQuery({
    queryKey: desktopQueryKeys.assets(sessionId),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    queryFn: () =>
      createDesktopClient({ desktopCall: host.desktopCall }).readAssetCatalog(sessionId),
  });
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const choose = async () => {
    if (pending.current || !host.chooseProjectAsset) return;
    pending.current = true;
    setChoosing(true);
    setChooseFailed(false);
    try {
      const result = await host.chooseProjectAsset(sessionId);
      if ('cancelled' in result) return;
      if (!live.current || readOpenProjectSession() !== sessionId) {
        await createDesktopClient({ desktopCall: host.desktopCall }).cancelAssetImport(
          sessionId,
          result.candidateId,
        );
        return;
      }
      setCandidate(result);
    } catch {
      if (live.current) setChooseFailed(true);
    } finally {
      pending.current = false;
      if (live.current) setChoosing(false);
    }
  };
  const key = query.trim().normalize('NFKC').toLocaleLowerCase();
  const items = (catalog.data ?? []).filter((item) =>
    item.asset.display_name.normalize('NFKC').toLocaleLowerCase().includes(key),
  );
  return {
    catalog,
    items,
    input,
    candidate,
    choosing,
    chooseFailed,
    choose,
    closeImport: () => setCandidate(null),
    changeSearch: (value: string) => {
      setInput(value);
      if (!composing.current) setQuery(value);
    },
    startComposition: () => {
      composing.current = true;
    },
    endComposition: (value: string) => {
      composing.current = false;
      setInput(value);
      setQuery(value);
    },
    clearSearch: () => {
      setInput('');
      setQuery('');
    },
  };
}
