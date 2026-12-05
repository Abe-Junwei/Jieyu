import { useQuery } from '@tanstack/react-query';
import { useRef, useEffect, useState } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import { useDesktopRecentProjectsController } from './useDesktopRecentProjectsController';
export function useDesktopProjectSidebarController(
  host: DesktopReadHost,
  sessionId: string | null,
  onOpened: (id: string) => void,
) {
  const recent = useDesktopRecentProjectsController(host, onOpened, sessionId === null);
  const overview = useQuery({
    queryKey: desktopQueryKeys.overview(sessionId ?? ''),
    enabled: sessionId !== null,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: () =>
      createDesktopClient({ desktopCall: host.desktopCall }).getProjectOverview(sessionId!),
  });
  const location = useQuery({
    queryKey: desktopQueryKeys.location(sessionId ?? ''),
    enabled: sessionId !== null,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: () =>
      createDesktopClient({ desktopCall: host.desktopCall }).getProjectLocation(sessionId!),
  });
  const [info, setInfo] = useState(false);
  const [path, setPath] = useState<string | null>(null);
  const [pathFailed, setPathFailed] = useState(false);
  const live = useRef(sessionId);
  useEffect(() => {
    live.current = sessionId;
    setInfo(false);
    setPath(null);
    return () => {
      live.current = null;
    };
  }, [sessionId]);
  return {
    recent,
    currentPath: location.data ?? null,
    overview,
    info,
    setInfo,
    path,
    setPath,
    pathFailed,
    closePath: () => {
      setPath(null);
      setPathFailed(false);
    },
    openPath: async () => {
      if (!sessionId) return;
      setPathFailed(false);
      try {
        const next = await createDesktopClient({
          desktopCall: host.desktopCall,
        }).getProjectLocation(sessionId);
        if (live.current === sessionId) setPath(next);
      } catch {
        if (live.current === sessionId) setPathFailed(true);
      }
    },
  };
}
