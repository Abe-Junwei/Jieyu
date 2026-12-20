import {
  readOpenedProjects,
  readOpenProjectSession,
  subscribeOpenedProjects,
  trackOpenedProjectSession,
} from '../desktop/openProjectSession';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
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
  const [startup, setStartup] = useState(sessionId === null);
  useEffect(() => {
    if (sessionId) setStartup(false);
  }, [sessionId]);
  const recent = useDesktopRecentProjectsController(host, adopt, startup && sessionId === null);
  const refreshList = recent.refreshList;
  useEffect(() => {
    if (sessionId) void refreshList();
  }, [sessionId, refreshList]);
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
    if (!sessionId || readOpenProjectSession() !== sessionId || !project || !location.data) return;
    trackOpenedProjectSession({
      projectId: project.id,
      absolutePath: location.data,
      displayTitle: project.title,
      lastOpenedAt:
        recent.entries.find((entry) => entry.absolutePath === location.data)?.lastOpenedAt ??
        new Date().toISOString(),
    });
  }, [sessionId, overview.data?.project, location.data, recent.entries]);
  const [infoSession, setInfoSession] = useState<string | null>(null);
  useEffect(() => {
    setInfoSession((id) => (id === sessionId ? id : null));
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
  };
}
