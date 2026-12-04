import { useEffect, useRef, useState } from 'react';
import { DesktopCreationHistoryEntry } from '../components/desktop/DesktopCreationHistoryEntry';
import { ContextMenu } from '../components/ContextMenu';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { RecentProject } from '../desktop/skeleton/recentProjects';
import { t, useLocale } from '../i18n';
import { useDesktopRecentProjectsController } from './useDesktopRecentProjectsController';
import '../styles/pages/desktop-recent-projects.css';

export function DesktopRecentProjectsPage({
  host,
  onOpened,
  onCreate,
}: {
  host: DesktopReadHost;
  onOpened: (id: string) => void;
  onCreate?: () => void;
}) {
  const locale = useLocale();
  const actions = useDesktopRecentProjectsController(host, onOpened);
  const [menu, setMenu] = useState<{ entry: RecentProject; x: number; y: number } | null>(null);
  const [pathEntry, setPathEntry] = useState<RecentProject | null>(null);
  const [removeEntry, setRemoveEntry] = useState<RecentProject | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (
      menu &&
      !actions.entries.some(
        (entry) =>
          entry.projectId === menu.entry.projectId &&
          entry.absolutePath === menu.entry.absolutePath,
      )
    )
      setMenu(null);
  }, [menu, actions.entries]);
  const label = (entry: RecentProject) =>
    entry.displayTitle[locale] ??
    entry.displayTitle.und ??
    Object.values(entry.displayTitle)[0] ??
    '';
  const needsLocation = (entry: RecentProject) =>
    ['app.dashboard.missing', 'app.dashboard.identity'].includes(actions.failure(entry) ?? '');
  const activate = (entry: RecentProject) =>
    needsLocation(entry) ? actions.relocate(entry) : actions.open(entry);
  const actionLabel = (entry: RecentProject) =>
    needsLocation(entry)
      ? ('app.dashboard.relocate' as const)
      : actions.failure(entry)
        ? ('app.dashboard.retry' as const)
        : ('app.dashboard.open' as const);
  const openMenu = (entry: RecentProject, target: HTMLElement, x?: number, y?: number) => {
    if (actions.busy) return;
    target.focus();
    const rect = target.getBoundingClientRect();
    setMenu({ entry, x: x ?? rect.left, y: y ?? rect.bottom + 4 });
  };
  return (
    <section className="desktop-recent-projects" aria-busy={actions.busy}>
      <header className="desktop-recent-projects__header">
        <div>
          <h1 ref={titleRef} tabIndex={-1}>
            {t(locale, 'app.dashboard.recentTitle')}
          </h1>
          <p>{t(locale, 'app.dashboard.subtitle')}</p>
        </div>
        <div className="desktop-recent-projects__actions">
          <PanelButton disabled={actions.busy} onClick={() => void actions.choose()}>
            {t(locale, 'app.dashboard.openFolder')}
          </PanelButton>
          {onCreate && (
            <PanelButton variant="primary" disabled={actions.busy} onClick={onCreate}>
              {t(locale, 'app.dashboard.newProject')}
            </PanelButton>
          )}
        </div>
      </header>
      {actions.busy && <p role="status">{t(locale, 'app.dashboard.opening')}</p>}
      {actions.unavailable ? (
        <div role="alert">
          <p>{t(locale, 'app.dashboard.unavailable')}</p>
          <PanelButton disabled={actions.busy} onClick={() => void actions.reload()}>
            {t(locale, 'app.dashboard.retry')}
          </PanelButton>
        </div>
      ) : actions.entries.length === 0 && !actions.busy ? (
        <p>{t(locale, 'app.dashboard.empty')}</p>
      ) : null}
      <ul className="desktop-recent-projects__list">
        {actions.entries.map((entry) => (
          <li
            key={entry.absolutePath}
            tabIndex={-1}
            onContextMenu={(event) => {
              event.preventDefault();
              openMenu(entry, event.currentTarget, event.clientX, event.clientY);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                event.preventDefault();
                openMenu(entry, event.currentTarget);
              }
            }}
          >
            <div className="desktop-recent-projects__description">
              <button
                className="desktop-recent-projects__title"
                disabled={actions.busy}
                onClick={() => void activate(entry)}
              >
                {label(entry)}
              </button>
              <time dateTime={entry.lastOpenedAt}>
                {new Intl.DateTimeFormat(locale, {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }).format(new Date(entry.lastOpenedAt))}
              </time>
              {actions.failure(entry) && (
                <p role="status" className="desktop-recent-projects__failure">
                  {t(locale, actions.failure(entry)!)}
                </p>
              )}
              <button className="desktop-recent-projects__path" onClick={() => setPathEntry(entry)}>
                {t(locale, 'app.dashboard.path')}
              </button>
            </div>
            <PanelButton disabled={actions.busy} onClick={() => void activate(entry)}>
              {t(locale, actionLabel(entry))}
            </PanelButton>
            <button
              className="icon-btn"
              disabled={actions.busy}
              aria-label={`${t(locale, 'app.dashboard.more')}: ${label(entry)}`}
              aria-haspopup="menu"
              aria-expanded={menu?.entry.absolutePath === entry.absolutePath}
              onClick={(event) => openMenu(entry, event.currentTarget)}
            >
              <JieyuIcon name="EllipsisVertical" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <p className="desktop-recent-projects__hint">{t(locale, 'app.dashboard.hint')}</p>
      <DesktopCreationHistoryEntry host={host} onOpened={onOpened} disabled={actions.busy} />
      {menu && (
        <ContextMenu
          appearance="desktop-transcription"
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            {
              label: t(locale, actionLabel(menu.entry)),
              onClick: () => void activate(menu.entry),
            },
            { label: t(locale, 'app.dashboard.path'), onClick: () => setPathEntry(menu.entry) },
            {
              label: t(locale, 'app.dashboard.remove'),
              separatorBefore: true,
              onClick: () => setRemoveEntry(menu.entry),
            },
          ]}
        />
      )}
      <ModalPanel
        isOpen={pathEntry !== null}
        onClose={() => setPathEntry(null)}
        title={t(locale, 'app.dashboard.location')}
        closeLabel={t(locale, 'app.dashboard.close')}
        className="desktop-recent-projects__dialog"
        headerClassName="desktop-recent-projects__dialog-header"
        titleClassName="desktop-recent-projects__dialog-title"
        bodyClassName="desktop-recent-projects__dialog-body"
        footerClassName="desktop-recent-projects__dialog-footer"
        footer={
          <PanelButton variant="primary" onClick={() => setPathEntry(null)}>
            {t(locale, 'app.dashboard.done')}
          </PanelButton>
        }
      >
        <p className="desktop-recent-projects__full-path">{pathEntry?.absolutePath}</p>
      </ModalPanel>
      <ModalPanel
        isOpen={removeEntry !== null}
        onClose={() => {
          if (!actions.busy) setRemoveEntry(null);
        }}
        title={t(locale, 'app.dashboard.removeTitle')}
        closeLabel={t(locale, 'app.dashboard.close')}
        closeDisabled={actions.busy}
        className="desktop-recent-projects__dialog"
        headerClassName="desktop-recent-projects__dialog-header"
        titleClassName="desktop-recent-projects__dialog-title"
        bodyClassName="desktop-recent-projects__dialog-body"
        footerClassName="desktop-recent-projects__dialog-footer"
        footer={
          <>
            <PanelButton disabled={actions.busy} onClick={() => setRemoveEntry(null)}>
              {t(locale, 'app.dashboard.cancel')}
            </PanelButton>
            <PanelButton
              variant="primary"
              disabled={actions.busy}
              onClick={() => {
                if (removeEntry)
                  void actions.remove(removeEntry).then((ok) => {
                    if (ok) {
                      setRemoveEntry(null);
                      requestAnimationFrame(() => titleRef.current?.focus());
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
    </section>
  );
}
