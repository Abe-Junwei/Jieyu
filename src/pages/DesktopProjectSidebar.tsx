import type { CloseEditor } from '../desktop/projectClose';
import { DesktopProjectCloseDialog } from './DesktopProjectCloseDialog';
import { DesktopProjectClose } from './DesktopProjectClose';
import { useRef } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import { useRegisterAppSidePane } from '../contexts/AppSidePaneContext';
import { DesktopDashboardProjects } from './DesktopDashboardProjects';
import { DesktopMetadataDialog } from './DesktopMetadataDialog';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { useDesktopProjectSidebarController } from './useDesktopProjectSidebarController';
import { dashboardTitle } from './desktopDashboardDisplay';
import { t, useLocale } from '../i18n';
import '../styles/pages/desktop-dashboard.css';
export function DesktopProjectSidebar({
  host,
  sessionId,
  model,
  onCreate,
}: {
  host: DesktopReadHost;
  sessionId: string | null;
  model: ReturnType<typeof useDesktopProjectSidebarController>;
  onCreate: () => void;
}) {
  const closeEditor = useRef<CloseEditor>(null);
  const leaveRef = useRef<((next: () => void) => void) | null>(null);
  const locale = useLocale();
  const project = model.overview.data?.project;
  useRegisterAppSidePane({
    title: t(locale, 'app.workspace.projects'),
    subtitle: '',
    content: (
      <DesktopDashboardProjects
        leave={(next) => (leaveRef.current ? leaveRef.current(next) : next())}
        actions={model.recent}
        openedProjects={model.openedProjects}
        currentPath={model.currentPath}
        projectId={project?.id ?? ''}
        title={project ? dashboardTitle(project.title, locale) : ''}
        onCreate={onCreate}
        onInfo={model.openInfo}
      />
    ),
  });
  return (
    <>
      {model.info && sessionId && project && (
        <DesktopMetadataDialog
          closeEditor={closeEditor}
          leaveRef={featureFlags.desktopProjectInfoTabsEnabled ? leaveRef : null}
          key={sessionId}
          host={host}
          sessionId={sessionId}
          kind="project"
          id={project.id}
          onClose={() => {
            model.setInfo(false);
            requestAnimationFrame(() =>
              document
                .querySelector<HTMLButtonElement>(
                  document.querySelector('.app-side-pane-collapsed')
                    ? '.app-left-rail-pane-toggle'
                    : '.dashboard-current-project .is-current .dashboard-project-more',
                )
                ?.focus(),
            );
          }}
        />
      )}
      {model.recent.release && (
        <DesktopProjectCloseDialog
          state={{
            phase: model.recent.busy ? 'closing' : model.recent.release.phase,
            title: t(locale, 'app.home.currentProject'),
          }}
          onAction={() => void model.recent.retryRelease()}
        />
      )}
      {featureFlags.desktopProjectCloseEnabled && (
        <DesktopProjectClose {...{ host, sessionId, model, closeEditor }} />
      )}
    </>
  );
}
