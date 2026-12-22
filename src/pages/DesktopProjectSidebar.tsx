import { ProjectHistoryContext } from './ProjectHistorySession';
import type { CloseEditor } from '../desktop/projectClose';
import { DesktopProjectCloseDialog } from './DesktopProjectCloseDialog';
import { DesktopProjectClose } from './DesktopProjectClose';
import { useContext, useRef } from 'react';
import { featureFlags } from '../ai/config/featureFlags';
import {
  DismissTemporaryPaneContext,
  useRegisterAppSidePane,
} from '../contexts/AppSidePaneContext';
import { DesktopRailSubnav } from './DesktopRailSubnav';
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
  onReturnToOverview,
}: {
  host: DesktopReadHost;
  sessionId: string | null;
  model: ReturnType<typeof useDesktopProjectSidebarController>;
  onCreate: () => void;
  onReturnToOverview: (() => void) | undefined;
}) {
  const overviewButton = useRef<HTMLButtonElement>(null);
  const infoButton = useRef<HTMLButtonElement>(null);
  const closeEditor = useRef<CloseEditor>(null);
  const leaveRef = useRef<((next: () => void) => void) | null>(null);
  const locale = useLocale();
  const dismissPane = useContext(DismissTemporaryPaneContext);
  const project = model.overview.data?.project;
  const history = useContext(ProjectHistoryContext);
  const disabled = !sessionId || !project || model.switching || model.recent.busy;
  const disabledReason = !sessionId ? t(locale, 'app.center.noCurrentProject') : undefined;
  const showOverview = () => {
    onReturnToOverview?.();
    overviewButton.current?.focus();
  };
  useRegisterAppSidePane({
    title: t(locale, 'app.workspace.projects'),
    subtitle: '',
    content: (
      <DesktopDashboardProjects
        leave={(next) => {
          if (!history?.busy) {
            if (leaveRef.current) leaveRef.current(next);
            else next();
          }
        }}
        actions={model.recent}
        openedProjects={model.openedProjects}
        currentPath={model.currentPath}
        projectId={project?.id ?? ''}
        title={project ? dashboardTitle(project.title, locale) : ''}
        onCreate={onCreate}
      />
    ),
  });
  return (
    <>
      <DesktopRailSubnav
        label={t(locale, 'app.nav.project')}
        items={[
          {
            id: 'overview',
            label: t(locale, 'app.workspace.overview'),
            icon: 'LayoutDashboard',
            buttonRef: overviewButton,
            disabled,
            disabledReason,
          },
          {
            id: 'info',
            label: t(locale, 'app.workspace.info'),
            icon: 'Info',
            buttonRef: infoButton,
            disabled,
            disabledReason,
          },
        ]}
        current={
          !sessionId || !project
            ? null
            : model.info
              ? 'info'
              : onReturnToOverview
                ? null
                : 'overview'
        }
        onSelect={(id) => {
          if (history?.busy) return;
          dismissPane?.();
          if (id === 'info') model.setInfo(true);
          else if (leaveRef.current) leaveRef.current(showOverview);
          else showOverview();
        }}
      />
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
            requestAnimationFrame(() => {
              if (document.activeElement !== overviewButton.current) infoButton.current?.focus();
            });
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
