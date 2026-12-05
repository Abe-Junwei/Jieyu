import { useRegisterAppSidePane } from '../contexts/AppSidePaneContext';
import { DesktopDashboardProjects } from './DesktopDashboardProjects';
import { DesktopMetadataDialog } from './DesktopMetadataDialog';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { useDesktopProjectSidebarController } from './useDesktopProjectSidebarController';
import { dashboardTitle } from './desktopDashboardDisplay';
import { t, useLocale } from '../i18n';
import '../styles/pages/desktop-dashboard.css';
export function DesktopProjectSidebar({
  host,
  sessionId,
  model,
  onOpened,
  onCreate,
}: {
  host: DesktopReadHost;
  sessionId: string | null;
  model: ReturnType<typeof useDesktopProjectSidebarController>;
  onOpened: (id: string) => void;
  onCreate: () => void;
}) {
  const locale = useLocale();
  const project = model.overview.data?.project;
  useRegisterAppSidePane({
    title: t(locale, 'app.workspace.projects'),
    subtitle: '',
    content: (
      <DesktopDashboardProjects
        host={host}
        actions={model.recent}
        openedProjects={model.openedProjects}
        currentPath={model.currentPath}
        projectId={project?.id ?? ''}
        title={project ? dashboardTitle(project.title, locale) : ''}
        onOpened={onOpened}
        onCreate={onCreate}
        onInfo={() => model.setInfo(true)}
        onPath={() => void model.openPath()}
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
          onClose={() => model.setInfo(false)}
        />
      )}
      <ModalPanel
        isOpen={model.path !== null || model.pathFailed}
        onClose={model.closePath}
        title={t(locale, 'app.dashboard.path')}
        closeLabel={t(locale, 'app.dashboard.close')}
        className="dashboard-dialog"
        titleClassName="dashboard-dialog-title"
        footer={
          <PanelButton onClick={model.closePath}>{t(locale, 'app.dashboard.done')}</PanelButton>
        }
      >
        <p className="dashboard-path">
          {model.pathFailed ? t(locale, 'app.workspace.loadFailed') : model.path}
        </p>
      </ModalPanel>
    </>
  );
}
