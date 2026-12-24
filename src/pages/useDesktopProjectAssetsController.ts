import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import { useDesktopAssetImportPicker } from './useDesktopAssetImportPicker';

export function useDesktopProjectAssetsController(
  host: DesktopReadHost,
  sessionId: string,
  deleted = false,
) {
  const [importBlocked, setImportBlocked] = useState(false);
  const [input, setInput] = useState('');
  const [query, setQuery] = useState('');
  const picker = useDesktopAssetImportPicker(host, sessionId);
  const composing = useRef(false);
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
  const key = query.trim().normalize('NFKC').toLocaleLowerCase();
  const items = (catalog.data ?? []).filter((item) =>
    item.asset.display_name.normalize('NFKC').toLocaleLowerCase().includes(key),
  );
  return {
    catalog,
    importBlocked,
    setImportBlocked,
    reminders,
    items,
    input,
    query,
    ...picker,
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
