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
  const locale = useLocale();
  const project = model.overview.data?.project;
  useRegisterAppSidePane({
    title: t(locale, 'app.workspace.projects'),
    subtitle: '',
    content: (
      <DesktopDashboardProjects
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
          key={sessionId}
          host={host}
          sessionId={sessionId}
          kind="project"
          id={project.id}
          onClose={() => {
            model.setInfo(false);
            requestAnimationFrame(() =>
              document.querySelector<HTMLButtonElement>(
                '.dashboard-current-project .is-current .dashboard-project-more',
              )?.focus(),
            );
          }}
        />
      )}
    </>
  );
}
