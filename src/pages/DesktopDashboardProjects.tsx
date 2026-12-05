import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ContextMenu } from '../components/ContextMenu';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { IconTipTrigger } from '../components/ui/IconTip';
import { DesktopCreationHistoryEntry } from '../components/desktop/DesktopCreationHistoryEntry';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { OpenedProject } from '../desktop/openProjectSession';
import type { RecentProject } from '../desktop/skeleton/recentProjects';
import type { useDesktopRecentProjectsController } from './useDesktopRecentProjectsController';
import { t, useLocale } from '../i18n';
import { DesktopProjectRow } from './DesktopProjectRow';

type Actions = ReturnType<typeof useDesktopRecentProjectsController>;
export function DesktopDashboardProjects({
  host,
  actions,
  projectId,
  currentPath,
  openedProjects = [],
  onOpened,
  onCreate,
  onInfo,
  onPath,
}: {
  host: DesktopReadHost;
  actions: Actions;
  projectId: string;
  currentPath: string | null;
  openedProjects?: OpenedProject[];
  title: string;
  onOpened: (id: string) => void;
  onCreate: () => void;
  onInfo: () => void;
  onPath: () => void;
}) {
  const locale = useLocale();
  const locations = [...openedProjects, ...actions.entries].map((p) => p.absolutePath);
  const navigate = useNavigate();
  const root = useRef<HTMLDivElement>(null);
  const [menu, setMenu] = useState<{
    entry: RecentProject | null;
    scope: 'recent' | 'opened';
    x: number;
    y: number;
  } | null>(null);
  const [path, setPath] = useState<RecentProject | null>(null);
  const [remove, setRemove] = useState<RecentProject | null>(null);
  const showMenu = (
    entry: RecentProject | null,
    target: HTMLElement,
    x?: number,
    y?: number,
    scope: 'recent' | 'opened' = 'recent',
  ) => {
    target.focus();
    const r = target.getBoundingClientRect();
    setMenu({ entry, scope, x: x ?? r.left, y: y ?? r.bottom + 4 });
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
              restored={Boolean(
                openedProjects.find((p) => p.absolutePath === entry.absolutePath)?.restoredFrom,
              )}
              current={entry.absolutePath === currentPath}
              busy={actions.busy}
              failure={actions.failure(entry)}
              menuLabel={t(
                locale,
                entry.absolutePath === currentPath
                  ? 'app.center.currentMore'
                  : 'app.center.openedMore',
              )}
              onOpen={() => {
                if (entry.absolutePath === currentPath) void navigate('/desktop-project');
                else void actions.open(entry);
              }}
              onMenu={(target, x, y) =>
                showMenu(entry.absolutePath === currentPath ? null : entry, target, x, y, 'opened')
              }
              onRecover={() => void actions.open(entry)}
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
          <DesktopCreationHistoryEntry host={host} disabled={actions.busy} onOpened={onOpened} />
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
              onOpen={() => {
                if (entry.absolutePath === currentPath) void navigate('/desktop-project');
                else void actions.open(entry);
              }}
              onMenu={(target, x, y) => showMenu(entry, target, x, y)}
              onRecover={() =>
                void (['app.dashboard.missing', 'app.dashboard.identity'].includes(
                  actions.failure(entry)!,
                )
                  ? actions.relocate(entry)
                  : actions.open(entry))
              }
            />
          ))}
          {actions.entries.length === 0 && !actions.busy && !actions.unavailable && (
            <p className="dashboard-project-empty">{t(locale, 'app.center.noRecent')}</p>
          )}
          {actions.unavailable && (
            <button onClick={() => void actions.reload()}>
              {t(locale, 'app.dashboard.unavailable')} · {t(locale, 'app.dashboard.retry')}
            </button>
          )}
        </div>
      </section>
      <div className="dashboard-project-actions">
        <IconTipTrigger label={t(locale, 'app.dashboard.newProject')}>
          <button
            className="icon-btn"
            disabled={actions.busy}
            aria-label={t(locale, 'app.dashboard.newProject')}
            onClick={onCreate}
          >
            <JieyuIcon name="FolderPlus" />
          </button>
        </IconTipTrigger>
        <IconTipTrigger label={t(locale, 'app.dashboard.openFolder')}>
          <button
            className="icon-btn"
            disabled={actions.busy}
            aria-label={t(locale, 'app.dashboard.openFolder')}
            onClick={() => void actions.choose()}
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
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={
            menu.entry
              ? [
                  {
                    label: t(locale, 'app.dashboard.open'),
                    onClick: () => void actions.open(menu.entry!),
                  },
                  ...(menu.scope === 'recent'
                    ? [
                        {
                          label: t(locale, 'app.dashboard.relocate'),
                          onClick: () => void actions.relocate(menu.entry!),
                        },
                      ]
                    : []),
                  { label: t(locale, 'app.dashboard.path'), onClick: () => setPath(menu.entry) },
                  ...(menu.scope === 'recent'
                    ? [
                        {
                          label: t(locale, 'app.dashboard.remove'),
                          separatorBefore: true,
                          onClick: () => setRemove(menu.entry),
                        },
                      ]
                    : []),
                ]
              : [
                  { label: t(locale, 'app.workspace.info'), onClick: onInfo },
                  { label: t(locale, 'app.dashboard.path'), onClick: onPath },
                  {
                    label: t(locale, 'app.center.otherTools'),
                    onClick: () => void navigate('/desktop-project?manage=1'),
                  },
                ]
          }
        />
      )}
      <ModalPanel
        isOpen={path !== null}
        onClose={() => setPath(null)}
        title={t(locale, 'app.dashboard.path')}
        closeLabel={t(locale, 'app.dashboard.close')}
        className="dashboard-dialog"
        titleClassName="dashboard-dialog-title"
        footer={
          <PanelButton onClick={() => setPath(null)}>{t(locale, 'app.dashboard.done')}</PanelButton>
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
                        root.current
                          ?.querySelector<HTMLButtonElement>('.dashboard-project-name')
                          ?.focus(),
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
