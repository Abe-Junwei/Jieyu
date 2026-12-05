import {
  readOpenedProjects,
  subscribeOpenedProjects,
  rememberOpenedProject,
} from '../desktop/openProjectSession';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useRef, useEffect, useState, useSyncExternalStore } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { desktopQueryKeys } from '../desktop/desktopQueryKeys';
import type { RecentProject } from '../desktop/skeleton/recentProjects';
import { useDesktopRecentProjectsController } from './useDesktopRecentProjectsController';
export function useDesktopProjectSidebarController(
  host: DesktopReadHost,
  sessionId: string | null,
  onOpened: (id: string) => void,
) {
  const queryClient = useQueryClient();
  const [switching, setSwitching] = useState(false);
  const adopt = useCallback(
    async (id: string) => {
      setSwitching(true);
      const client = createDesktopClient({ desktopCall: host.desktopCall });
      // Keep the current frame until both target reads settle. Failed reads still
      // adopt the authoritative host session and use the normal query error UI.
      await Promise.allSettled([
        queryClient.fetchQuery({
          queryKey: desktopQueryKeys.overview(id),
          queryFn: () => client.getProjectOverview(id),
          retry: false,
        }),
        queryClient.fetchQuery({
          queryKey: desktopQueryKeys.location(id),
          queryFn: () => client.getProjectLocation(id),
          retry: false,
        }),
      ]);
      onOpened(id);
      setSwitching(false);
    },
    [host, onOpened, queryClient],
  );
  const recent = useDesktopRecentProjectsController(host, adopt, sessionId === null);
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
  const openedProjects = useSyncExternalStore(subscribeOpenedProjects, readOpenedProjects);
  useEffect(() => {
    const project = overview.data?.project;
    if (!project || !location.data) return;
    rememberOpenedProject({
      projectId: project.id,
      absolutePath: location.data,
      displayTitle: project.title,
      lastOpenedAt:
        recent.entries.find((entry) => entry.absolutePath === location.data)?.lastOpenedAt ??
        new Date().toISOString(),
    });
  }, [overview.data?.project, location.data, recent.entries]);
  const [infoSession, setInfoSession] = useState<string | null>(null);
  const [path, setPath] = useState<string | null>(null);
  const [pathFailed, setPathFailed] = useState(false);
  const live = useRef(sessionId);
  useEffect(() => {
    live.current = sessionId;
    setInfoSession((id) => (id === sessionId ? id : null));
    setPath(null);
    return () => {
      live.current = null;
    };
  }, [sessionId]);
  return {
    adopt,
    switching,
    recent,
    openedProjects,
    currentPath: location.data ?? null,
    overview,
    info: infoSession !== null && infoSession === sessionId,
    setInfo: (open: boolean) => setInfoSession(open ? sessionId : null),
    openInfo: (entry?: RecentProject) => {
      if (!entry || entry.absolutePath === location.data) setInfoSession(sessionId);
      else void recent.open(entry, setInfoSession);
    },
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
