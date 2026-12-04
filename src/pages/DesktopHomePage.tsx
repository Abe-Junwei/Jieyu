import { useCallback, useState, useSyncExternalStore } from 'react';
import { useSearchParams } from 'react-router-dom';
import { featureFlags } from '../ai/config/featureFlags';
import { readDesktopProjectHost } from '../desktop/projectReadHost';
import {
  readOpenProjectSession,
  rememberOpenProjectSession,
  subscribeOpenProjectSession,
} from '../desktop/openProjectSession';
import { DesktopProjectCreationDialog } from '../components/desktop/DesktopProjectCreationDialog';
import { DesktopProjectReadPage } from './DesktopProjectReadPage';
import { DesktopRecentProjectsPage } from './DesktopRecentProjectsPage';
import { DesktopDashboardPage } from './DesktopDashboardPage';

export function DesktopHomePage() {
  const [creating, setCreating] = useState(false);
  const session = useSyncExternalStore(subscribeOpenProjectSession, readOpenProjectSession);
  const [search] = useSearchParams();
  const host = readDesktopProjectHost();
  const opened = useCallback((id: string) => {
    setCreating(false);
    rememberOpenProjectSession(id);
  }, []);
  if (
    !featureFlags.desktopDashboardV1Enabled ||
    !host ||
    search.has('manage') ||
    search.has('unitId')
  )
    return <DesktopProjectReadPage />;
  return (
    <>
      {session === null ? (
        <DesktopRecentProjectsPage
          host={host}
          onOpened={opened}
          onCreate={() => setCreating(true)}
        />
      ) : (
        <DesktopDashboardPage
          key={session}
          host={host}
          sessionId={session}
          onOpened={opened}
          onCreate={() => setCreating(true)}
        />
      )}
      {creating && (
        <DesktopProjectCreationDialog
          host={host}
          onOpened={opened}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}
