import { featureFlags } from '../ai/config/featureFlags';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { Navigate, useNavigate, useSearchParams } from 'react-router-dom';
import { DesktopUnavailable } from '../components/DesktopRoute';
import { readDesktopProjectHost, type DesktopReadHost } from '../desktop/projectReadHost';
import {
  readOpenProjectSession,
  rememberOpenProjectSession,
  subscribeOpenProjectSession,
} from '../desktop/openProjectSession';
import { DesktopProjectCreationDialog } from '../components/desktop/DesktopProjectCreationDialog';
import { DesktopRecentProjectsPage } from './DesktopRecentProjectsPage';
import { DesktopDashboardPage } from './DesktopDashboardPage';
import { DesktopProjectCenterPage } from './DesktopProjectCenterPage';
import { ProjectHistorySession } from './ProjectHistorySession';
import { DesktopProjectSidebar } from './DesktopProjectSidebar';
import { useDesktopProjectSidebarController } from './useDesktopProjectSidebarController';
export function DesktopHomePage() {
  const [search] = useSearchParams();
  const host = readDesktopProjectHost();
  if (!host) return <DesktopUnavailable />;
  if (search.has('unitId')) return <Navigate replace to={`/transcription?${search.toString()}`} />;
  if (search.has('manage')) return <Navigate replace to="/" />;
  return <DashboardHome host={host} />;
}
function DashboardHome({ host }: { host: DesktopReadHost }) {
  const [creating, setCreating] = useState(false);
  const session = useSyncExternalStore(subscribeOpenProjectSession, readOpenProjectSession);
  const [search] = useSearchParams();
  const navigate = useNavigate();
  const tool = search.get('center');
  const inCenter = tool === 'recycle' || tool === 'backups';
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
  const info =
    featureFlags.desktopProjectInfoTabsEnabled && sidebar.info && !!sidebar.overview.data;
  return (
    <ProjectHistorySession
      host={host}
      sessionId={session}
      projectId={sidebar.overview.data?.project.id}
      info={info}
      disabled={(!info && inCenter) || creating || sidebar.switching || sidebar.recent.busy}
    >
      <DesktopProjectSidebar
        host={host}
        sessionId={session}
        model={sidebar}
        onReturnToOverview={inCenter ? () => void navigate('/') : undefined}
        onCreate={() => setCreating(true)}
      />
      {info ? null : inCenter ? (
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
    </ProjectHistorySession>
  );
}
