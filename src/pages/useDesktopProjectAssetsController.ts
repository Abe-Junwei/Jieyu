import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createDesktopClient, type AssetCandidateView } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import { readOpenProjectSession } from '../desktop/openProjectSession';

export function useDesktopProjectAssetsController(
  host: DesktopReadHost,
  sessionId: string,
  deleted = false,
) {
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const [candidate, setCandidate] = useState<AssetCandidateView | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [chooseFailed, setChooseFailed] = useState(false);
  const composing = useRef(false);
  const pending = useRef(false);
  const live = useRef(false);
  const catalog = useQuery({
    queryKey: [...desktopQueryKeys.assets(sessionId), 'catalog', deleted],
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    queryFn: () =>
      createDesktopClient({ desktopCall: host.desktopCall }).readAssetCatalog(sessionId, {
        deleted,
      }),
  });
  const reminders = useQuery({
    queryKey: [...desktopQueryKeys.assets(sessionId), 'reminders'],
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
    refetchOnWindowFocus: false,
    queryFn: () =>
      createDesktopClient({ desktopCall: host.desktopCall }).listAssetReminders(sessionId),
  });
  useEffect(() => {
    live.current = true;
    return () => {
      live.current = false;
    };
  }, []);
  const choose = async () => {
    if (pending.current || !host.chooseProjectAsset) return false;
    pending.current = true;
    setChoosing(true);
    setChooseFailed(false);
    try {
      const result = await host.chooseProjectAsset(sessionId);
      if ('cancelled' in result) return false;
      if (!live.current || readOpenProjectSession() !== sessionId) {
        await createDesktopClient({ desktopCall: host.desktopCall }).cancelAssetImport(
          sessionId,
          result.candidateId,
        );
        return false;
      }
      setCandidate(result);
      return true;
    } catch {
      if (live.current) setChooseFailed(true);
      return false;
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
    reminders,
    items,
    input,
    query,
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
