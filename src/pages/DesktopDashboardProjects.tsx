import { useRef, useState } from 'react';
import { ContextMenu } from '../components/ContextMenu';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { IconTipTrigger } from '../components/ui/IconTip';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { RecentProject } from '../desktop/skeleton/recentProjects';
import { t, useLocale } from '../i18n';
import { useDesktopRecentProjectsController } from './useDesktopRecentProjectsController';
import { dashboardTitle } from './desktopDashboardDisplay';

export function DesktopDashboardProjects({
  host,
  projectId,
  title,
  onOpened,
  onCreate,
  onRefresh,
  onInfo,
  onRecycle,
}: {
  host: DesktopReadHost;
  projectId: string;
  title: string;
  onOpened: (id: string) => void;
  onCreate: () => void;
  onRefresh: () => void;
  onInfo: () => void;
  onRecycle: () => void;
}) {
  const locale = useLocale();
  const actions = useDesktopRecentProjectsController(host, onOpened, false);
  const [menu, setMenu] = useState<{ entry: RecentProject; x: number; y: number } | null>(null);
  const [path, setPath] = useState<RecentProject | null>(null);
  const [remove, setRemove] = useState<RecentProject | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const showMenu = (entry: RecentProject, target: HTMLElement, x?: number, y?: number) => {
    target.focus();
    const rect = target.getBoundingClientRect();
    setMenu({ entry, x: x ?? rect.left, y: y ?? rect.bottom + 4 });
  };
  const rows = [...actions.entries].sort(
    (a, b) => Number(b.projectId === projectId) - Number(a.projectId === projectId),
  );
  return (
    <div className="dashboard-projects" ref={root}>
      <div className="dashboard-project-list">
        {projectId !== '' && !rows.some((entry) => entry.projectId === projectId) && (
          <div className="dashboard-project-row is-current">
            <span>{title}</span>
            <small>{t(locale, 'app.workspace.current')}</small>
          </div>
        )}
        {rows.map((entry) => (
          <div
            key={entry.absolutePath}
            className={`dashboard-project-row ${entry.projectId === projectId ? 'is-current' : ''}`}
            tabIndex={-1}
            onContextMenu={(event) => {
              event.preventDefault();
              showMenu(entry, event.currentTarget, event.clientX, event.clientY);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                event.preventDefault();
                showMenu(entry, (event.target as Element).closest('button') ?? event.currentTarget);
              }
            }}
          >
            <button
              className="dashboard-project-name"
              aria-current={entry.projectId === projectId ? 'page' : undefined}
              disabled={actions.busy}
              onClick={() => {
                if (entry.projectId !== projectId) {
                  if (
                    ['app.dashboard.missing', 'app.dashboard.identity'].includes(
                      actions.failure(entry) ?? '',
                    )
                  )
                    void actions.relocate(entry);
                  else void actions.open(entry);
                }
              }}
            >
              {entry.projectId === projectId ? title : dashboardTitle(entry.displayTitle, locale)}
            </button>
            {entry.projectId === projectId && <small>{t(locale, 'app.workspace.current')}</small>}
            {actions.failure(entry) && (
              <small role="status">{t(locale, actions.failure(entry)!)}</small>
            )}
            <button
              className="icon-btn dashboard-project-more"
              disabled={actions.busy}
              aria-label={`${t(locale, 'app.dashboard.more')} ${entry.projectId === projectId ? title : dashboardTitle(entry.displayTitle, locale)}`}
              onClick={(event) => showMenu(entry, event.currentTarget)}
            >
              <JieyuIcon name="EllipsisVertical" />
            </button>
          </div>
        ))}
        {actions.unavailable && (
          <button className="dashboard-project-name" onClick={() => void actions.reload()}>
            {t(locale, 'app.dashboard.unavailable')} · {t(locale, 'app.dashboard.retry')}
          </button>
        )}
      </div>
      <div className="dashboard-project-actions">
        <IconTipTrigger label={t(locale, 'app.dashboard.newProject')}>
          <button
            className="icon-btn"
            onClick={onCreate}
            disabled={actions.busy}
            aria-label={t(locale, 'app.dashboard.newProject')}
          >
            <JieyuIcon name="FolderPlus" />
          </button>
        </IconTipTrigger>
        <IconTipTrigger label={t(locale, 'app.dashboard.openFolder')}>
          <button
            className="icon-btn"
            onClick={() => void actions.choose()}
            disabled={actions.busy}
            aria-label={t(locale, 'app.dashboard.openFolder')}
          >
            <JieyuIcon name="FolderOpen" />
          </button>
        </IconTipTrigger>
      </div>
      {menu && (
        <ContextMenu
          appearance="desktop-transcription"
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            ...(menu.entry.projectId === projectId
              ? [
                  { label: t(locale, 'app.workspace.info'), onClick: onInfo },
                  { label: t(locale, 'app.workspace.recycleBin'), onClick: onRecycle },
                ]
              : []),
            menu.entry.projectId === projectId
              ? { label: t(locale, 'app.workspace.refresh'), onClick: onRefresh }
              : {
                  label: t(locale, 'app.dashboard.open'),
                  disabled: actions.busy,
                  onClick: () => void actions.open(menu.entry),
                },
            ...(menu.entry.projectId === projectId
              ? []
              : [
                  {
                    label: t(locale, 'app.dashboard.relocate'),
                    disabled: actions.busy,
                    onClick: () => void actions.relocate(menu.entry),
                  },
                ]),
            { label: t(locale, 'app.dashboard.path'), onClick: () => setPath(menu.entry) },
            {
              label: t(locale, 'app.dashboard.remove'),
              separatorBefore: true,
              onClick: () => setRemove(menu.entry),
            },
          ]}
        />
      )}
      <ModalPanel
        isOpen={path !== null}
        onClose={() => setPath(null)}
        title={t(locale, 'app.dashboard.path')}
        closeLabel={t(locale, 'app.dashboard.close')}
        className="dashboard-dialog"
        headerClassName="dashboard-dialog-header"
        bodyClassName="dashboard-dialog-body"
        footerClassName="dashboard-dialog-footer"
        titleClassName="dashboard-dialog-title"
        footer={
          <PanelButton variant="primary" onClick={() => setPath(null)}>
            {t(locale, 'app.dashboard.done')}
          </PanelButton>
        }
      >
        <p className="dashboard-path">{path?.absolutePath}</p>
      </ModalPanel>
      <ModalPanel
        isOpen={remove !== null}
        onClose={() => {
          if (!actions.busy) setRemove(null);
        }}
        closeDisabled={actions.busy}
        title={t(locale, 'app.dashboard.removeTitle')}
        closeLabel={t(locale, 'app.dashboard.close')}
        className="dashboard-dialog"
        headerClassName="dashboard-dialog-header"
        bodyClassName="dashboard-dialog-body"
        footerClassName="dashboard-dialog-footer"
        titleClassName="dashboard-dialog-title"
        footer={
          <>
            <PanelButton disabled={actions.busy} onClick={() => setRemove(null)}>
              {t(locale, 'app.dashboard.cancel')}
            </PanelButton>
            <PanelButton
              variant="primary"
              disabled={actions.busy}
              onClick={() => {
                if (remove)
                  void actions.remove(remove).then((ok) => {
                    if (ok) {
                      setRemove(null);
                      requestAnimationFrame(() =>
                        root.current?.querySelector<HTMLButtonElement>('button')?.focus(),
                      );
                    }
                  });
              }}
            >
              {t(locale, 'app.dashboard.removeConfirm')}
            </PanelButton>
          </>
        }
      >
        <p>{t(locale, 'app.dashboard.removeBody')}</p>
      </ModalPanel>
    </div>
  );
}
