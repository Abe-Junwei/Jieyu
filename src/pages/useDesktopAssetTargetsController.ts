import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  createDesktopClient,
  type AssetTarget,
  type AssetTargetView,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
export function useDesktopAssetTargetsController(
  host: DesktopReadHost,
  sessionId: string,
  enabled: boolean,
) {
  const [kind, setKind] = useState<AssetTarget['kind']>('project');
  const [input, setInput] = useState(''),
    [query, setQuery] = useState('');
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<AssetTargetView | null>(null);
  const composing = useRef(false);
  const page = useQuery({
    queryKey: [...desktopQueryKeys.assets(sessionId), 'targets', kind, query, offset],
    enabled,
    retry: false,
    staleTime: 0,
    refetchOnWindowFocus: false,
    queryFn: () =>
      createDesktopClient({ desktopCall: host.desktopCall }).searchAssetTargets(sessionId, {
        kind,
        query,
        offset,
      }),
  });
  const commit = (value: string) => {
    setQuery(value);
    setOffset(0);
    setSelected(null);
  };
  return {
    kind,
    input,
    offset,
    selected,
    setSelected,
    page,
    chooseKind: (value: AssetTarget['kind']) => {
      setKind(value);
      setOffset(0);
      setSelected(null);
    },
    changeSearch: (value: string) => {
      setInput(value);
      if (!composing.current) commit(value);
    },
    startComposition: () => {
      composing.current = true;
    },
    endComposition: (value: string) => {
      composing.current = false;
      setInput(value);
      commit(value);
    },
    changePage: (value: number) => {
      setOffset(value);
      setSelected(null);
    },
  };
}
