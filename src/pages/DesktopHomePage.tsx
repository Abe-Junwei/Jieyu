import { useCallback, useState, useSyncExternalStore } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { featureFlags } from '../ai/config/featureFlags';
import { readDesktopProjectHost, type DesktopReadHost } from '../desktop/projectReadHost';
import {
  readOpenProjectSession,
  rememberOpenProjectSession,
  subscribeOpenProjectSession,
} from '../desktop/openProjectSession';
import { DesktopProjectCreationDialog } from '../components/desktop/DesktopProjectCreationDialog';
import { DesktopProjectReadPage } from './DesktopProjectReadPage';
import { DesktopRecentProjectsPage } from './DesktopRecentProjectsPage';
import { DesktopDashboardPage } from './DesktopDashboardPage';
import { DesktopProjectCenterPage } from './DesktopProjectCenterPage';
import { DesktopProjectSidebar } from './DesktopProjectSidebar';
import { useDesktopProjectSidebarController } from './useDesktopProjectSidebarController';
export function DesktopHomePage() {
  const [search] = useSearchParams();
  const host = readDesktopProjectHost();
  if (
    !featureFlags.desktopDashboardV1Enabled ||
    !host ||
    search.has('manage') ||
    search.has('unitId')
  )
    return <DesktopProjectReadPage />;
  return <DashboardHome host={host} />;
}
function DashboardHome({ host }: { host: DesktopReadHost }) {
  const [creating, setCreating] = useState(false);
  const session = useSyncExternalStore(subscribeOpenProjectSession, readOpenProjectSession);
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const tool = search.get('center');
  const opened = useCallback(
    (id: string) => {
      setCreating(false);
      rememberOpenProjectSession(id);
      // Dashboard's canonical route is /; the legacy redirect remounts this owner.
      void navigate('/');
    },
    [navigate],
  );
  const sidebar = useDesktopProjectSidebarController(host, session, opened);
  return (
    <>
      <DesktopProjectSidebar
        host={host}
        sessionId={session}
        model={sidebar}
        onOpened={sidebar.adopt}
        onCreate={() => setCreating(true)}
      />
      {tool === 'recycle' || tool === 'backups' ? (
        <DesktopProjectCenterPage key={tool} host={host} tool={tool} onOpened={sidebar.adopt} />
      ) : session === null ? (
        <DesktopRecentProjectsPage actions={sidebar.recent} onCreate={() => setCreating(true)} />
      ) : (
        <DesktopDashboardPage
          key={session}
          host={host}
          sessionId={session}
          switching={sidebar.switching || sidebar.recent.busy}
        />
      )}
      {creating && (
        <DesktopProjectCreationDialog
          host={host}
          onOpened={sidebar.adopt}
          onClose={() => setCreating(false)}
        />
      )}
    </>
  );
}
