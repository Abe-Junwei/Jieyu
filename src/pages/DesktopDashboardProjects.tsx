import { PanelFeedback, PanelFeedbackStack } from '../components/ui/PanelFeedback';
import { DismissTemporaryPaneContext } from '../contexts/AppSidePaneContext';
import { featureFlags } from '../ai/config/featureFlags';
import { useContext, useLayoutEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ContextMenu } from '../components/ContextMenu';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { IconTipTrigger } from '../components/ui/IconTip';
import { requestProjectClose } from '../desktop/projectClose';
import type { OpenedProject } from '../desktop/openProjectSession';
import type { RecentProject } from '../desktop/skeleton/recentProjects';
import type { useDesktopRecentProjectsController } from './useDesktopRecentProjectsController';
import { t, useLocale } from '../i18n';
import { DesktopProjectRow } from './DesktopProjectRow';

type Actions = ReturnType<typeof useDesktopRecentProjectsController>;
export function DesktopDashboardProjects({
  actions,
  projectId,
  currentPath,
  openedProjects = [],
  onCreate,
  onInfo,
  leave = (next) => next(),
}: {
  actions: Actions;
  projectId: string;
  currentPath: string | null;
  openedProjects?: OpenedProject[];
  title: string;
  onCreate: () => void;
  leave?: (next: () => void) => void;
  onInfo: (entry?: RecentProject) => void;
}) {
  const locale = useLocale();
  const dismissPane = useContext(DismissTemporaryPaneContext);
  const locations = [...openedProjects, ...actions.entries].map((p) => p.absolutePath);
  const navigate = useNavigate();
  const recentTarget = '.dashboard-recent-section :is(button, .dashboard-project-empty)';
  const root = useRef<HTMLDivElement>(null);
  const retrying = useRef(false);
  useLayoutEffect(() => {
    if (!retrying.current || actions.unavailable || actions.busy) return;
    retrying.current = false;
    if (document.activeElement === document.body)
      root.current?.querySelector<HTMLElement>(recentTarget)?.focus();
  }, [actions.unavailable, actions.busy, recentTarget]);
  const [menu, setMenu] = useState<{
    entry: RecentProject;
    openedTrigger?: HTMLElement;
    x: number;
    y: number;
  } | null>(null);
  const [remove, setRemove] = useState<RecentProject | null>(null);
  const [removeError, setRemoveError] = useState('');
  const removedPath = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (removedPath.current === null || remove || actions.busy) return;
    if (actions.entries.some((entry) => entry.absolutePath === removedPath.current)) return;
    removedPath.current = null;
    root.current?.querySelector<HTMLElement>(recentTarget)?.focus();
  }, [actions.busy, actions.entries, recentTarget, remove]);
  const showMenu = (
    entry: RecentProject,
    target: HTMLElement,
    x?: number,
    y?: number,
    opened = false,
  ) => {
    target.focus();
    const r = target.getBoundingClientRect();
    setMenu({
      entry,
      ...(opened && { openedTrigger: target }),
      x: x ?? r.left,
      y: y ?? r.bottom + 4,
    });
  };
  return (
    <div className="dashboard-projects" ref={root} aria-busy={actions.busy}>
      <section
        className="dashboard-current-project"
        aria-label={t(locale, 'app.center.openedProjects')}
      >
        <h2>{t(locale, 'app.center.openedProjects')}</h2>
        <div className="dashboard-project-list">
          {openedProjects.map((entry) => (
            <DesktopProjectRow
              key={entry.absolutePath}
              entry={entry}
              locations={locations}
              restored={Boolean(entry.restoredFrom)}
              current={entry.absolutePath === currentPath}
              busy={actions.busy}
              failure={actions.failure(entry)}
              menuLabel={t(
                locale,
                entry.absolutePath === currentPath
                  ? 'app.center.currentMore'
                  : 'app.center.openedMore',
              )}
              onOpen={() =>
                leave(() => {
                  if (entry.absolutePath === currentPath) void navigate('/');
                  else void actions.open(entry);
                })
              }
              {...(featureFlags.desktopProjectCloseEnabled && {
                menuOpen: !!menu?.openedTrigger && menu.entry.absolutePath === entry.absolutePath,
                onMenu: (target: HTMLElement, x?: number, y?: number) =>
                  showMenu(entry, target, x, y, true),
              })}
              onEdit={() => {
                if (featureFlags.desktopProjectInfoTabsEnabled) dismissPane?.();
                if (entry.absolutePath === currentPath) onInfo(entry);
                else leave(() => onInfo(entry));
              }}
              onRecover={() => leave(() => void actions.open(entry))}
            />
          ))}
          {!projectId && openedProjects.length === 0 && (
            <p className="dashboard-project-empty">{t(locale, 'app.center.noCurrentProject')}</p>
          )}
        </div>
      </section>
      <section
        className="dashboard-recent-section"
        aria-label={t(locale, 'app.dashboard.recentTitle')}
      >
        <header className="dashboard-recent-heading">
          <h2>{t(locale, 'app.dashboard.recentTitle')}</h2>
        </header>
        <div className="dashboard-project-list">
          {actions.entries.map((entry) => (
            <DesktopProjectRow
              key={entry.absolutePath}
              entry={entry}
              locations={locations}
              restored={Boolean(
                openedProjects.find((p) => p.absolutePath === entry.absolutePath)?.restoredFrom,
              )}
              current={false}
              busy={actions.busy}
              failure={actions.failure(entry)}
              menuLabel={t(locale, 'app.dashboard.more')}
              onOpen={() =>
                leave(() => {
                  if (entry.absolutePath === currentPath) void navigate('/');
                  else void actions.open(entry);
                })
              }
              onMenu={(target, x, y) => showMenu(entry, target, x, y)}
              onRecover={() =>
                leave(
                  () =>
                    void (['app.dashboard.missing', 'app.dashboard.identity'].includes(
                      actions.failure(entry)!,
                    )
                      ? actions.relocate(entry)
                      : actions.open(entry)),
                )
              }
            />
          ))}
          {actions.entries.length === 0 && !actions.busy && !actions.unavailable && (
            <p className="dashboard-project-empty" tabIndex={-1}>
              {t(locale, 'app.center.noRecent')}
            </p>
          )}
          {actions.unavailable && (
            <PanelFeedbackStack className="dashboard-project-failure">
              <PanelFeedback level="error" role="alert">
                {t(locale, 'app.dashboard.unavailable')}
              </PanelFeedback>
              <PanelButton
                variant="subtle"
                size="compact"
                icon="RotateCcw"
                aria-disabled={actions.busy}
                onClick={() => {
                  if (actions.busy) return;
                  retrying.current = true;
                  void actions.reload();
                }}
              >
                {t(locale, 'app.dashboard.retry')}
              </PanelButton>
            </PanelFeedbackStack>
          )}
        </div>
      </section>
      <div className="dashboard-project-actions">
        <IconTipTrigger label={t(locale, 'app.dashboard.newProject')}>
          <button
            className="icon-btn"
            disabled={actions.busy}
            aria-label={t(locale, 'app.dashboard.newProject')}
            onClick={() => leave(onCreate)}
          >
            <JieyuIcon name="FolderPlus" />
          </button>
        </IconTipTrigger>
        <IconTipTrigger label={t(locale, 'app.dashboard.openFolder')}>
          <button
            className="icon-btn"
            data-open-project=""
            disabled={actions.busy}
            aria-label={t(locale, 'app.dashboard.openFolder')}
            onClick={() => leave(() => void actions.choose())}
          >
            <JieyuIcon name="FolderOpen" />
          </button>
        </IconTipTrigger>
        <span className="dashboard-project-action-spacer" />
        {(['recycle', 'backups'] as const).map((tool) => (
          <IconTipTrigger key={tool} label={t(locale, `app.center.${tool}`)}>
            <button
              className="icon-btn"
              aria-label={t(locale, `app.center.${tool}`)}
              onClick={() => void navigate(`/desktop-project?center=${tool}`)}
            >
              <JieyuIcon name={tool === 'recycle' ? 'Trash' : 'ArchiveArrowUp'} />
            </button>
          </IconTipTrigger>
        ))}
      </div>
      {menu && (
        <ContextMenu
          appearance="desktop-transcription"
          {...(menu.openedTrigger && { className: 'dashboard-close-menu' })}
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={
            menu.openedTrigger
              ? [
                  {
                    label: t(locale, 'app.projectClose.close'),
                    disabled: actions.busy,
                    onClick: () => {
                      if (menu.openedTrigger && !actions.busy)
                        requestProjectClose(menu.entry, menu.openedTrigger);
                    },
                  },
                ]
              : [
                  {
                    label: t(locale, 'app.dashboard.relocate'),
                    onClick: () => void actions.relocate(menu.entry),
                  },
                  {
                    label: t(locale, 'app.dashboard.remove'),
                    separatorBefore: true,
                    onClick: () => {
                      setRemoveError('');
                      setRemove(menu.entry);
                    },
                  },
                ]
          }
        />
      )}
      <ModalPanel
        hideCloseButton
        isOpen={remove !== null}
        onClose={() => {
          if (!actions.busy) setRemove(null);
        }}
        closeDisabled={actions.busy}
        title={t(locale, 'app.dashboard.removeTitle')}
        closeLabel={t(locale, 'app.dashboard.close')}
        className="dashboard-dialog"
        titleClassName="dashboard-dialog-title"
        footer={
          <>
            <PanelButton disabled={actions.busy} onClick={() => setRemove(null)}>
              {t(locale, 'app.dashboard.cancel')}
            </PanelButton>
            <PanelButton
              variant="primary"
              disabled={actions.busy}
              onClick={async () => {
                if (!remove) return;
                const ok = await actions.remove(remove, (key) => setRemoveError(t(locale, key)));
                if (!ok) return;
                removedPath.current = remove.absolutePath;
                setRemove(null);
              }}
            >
              {t(locale, 'app.dashboard.removeConfirm')}
            </PanelButton>
          </>
        }
      >
        <p>{t(locale, 'app.dashboard.removeBody')}</p>
        {removeError && (
          <PanelFeedback level="error" role="alert">
            {removeError}
          </PanelFeedback>
        )}
      </ModalPanel>
    </div>
  );
}
