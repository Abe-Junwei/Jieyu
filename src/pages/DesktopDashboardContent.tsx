import { Link } from 'react-router-dom';
import { useSearchParams } from 'react-router-dom';
import { featureFlags } from '../ai/config/featureFlags';
import { useEffect, useState } from 'react';
import { DesktopDashboardDeleteDialog } from './DesktopDashboardDeleteDialog';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { ContextMenu } from '../components/ContextMenu';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import type { OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import type { ProjectContentView } from '../desktop/workspaceView';
import { t, tf, useLocale } from '../i18n';
import {
  dashboardKind,
  dashboardProgress,
  dashboardRecording,
  dashboardTitle,
} from './desktopDashboardDisplay';

export function DesktopDashboardContent({
  items,
  view,
  onOpen,
  onInfo,
  host,
  sessionId,
}: {
  items: OverviewManuscript[];
  view: ProjectContentView;
  onOpen: (item: OverviewManuscript) => void;
  onInfo: (item: OverviewManuscript) => void;
  host: DesktopReadHost;
  sessionId: string;
}) {
  const locale = useLocale();
  const dateFormat = new Intl.DateTimeFormat(locale, {
    dateStyle: view === 'cards' ? 'short' : 'medium',
    timeStyle: 'short',
  });
  const monthDayFormat = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' });
  const timeFormat = new Intl.DateTimeFormat(locale, { timeStyle: 'short' });
  const currentYear = new Date().getFullYear();
  const renderDate = (item: OverviewManuscript) => {
    const timestamp = item.lastActivityAt ?? item.createdAt;
    const date = new Date(timestamp);
    const label = tf(
      locale,
      item.lastActivityAt === null ? 'app.workspace.created' : 'app.workspace.activityDate',
      { date: dateFormat.format(date) },
    );
    return (
      <time className="dashboard-entry-date" dateTime={timestamp} title={label}>
        {view === 'list' && item.lastActivityAt !== null && date.getFullYear() === currentYear ? (
          <>
            {monthDayFormat.format(date)} <span>{timeFormat.format(date)}</span>
          </>
        ) : (
          label
        )}
      </time>
    );
  };
  const [lastDeleted, setLastDeleted] = useState<Record<string, string> | null>(null);
  const [search, setSearch] = useSearchParams();
  const [deleting, setDeleting] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ item: OverviewManuscript; x: number; y: number } | null>(null);
  useEffect(() => {
    if (menu && !items.some((item) => item.id === menu.item.id)) setMenu(null);
  }, [items, menu]);
  const menuItem = items.find((item) => item.id === menu?.item.id);
  const showMenu = (item: OverviewManuscript, target: HTMLElement, x?: number, y?: number) => {
    target.focus();
    const rect = target.getBoundingClientRect();
    setMenu({ item, x: x ?? rect.left, y: y ?? rect.bottom + 4 });
  };
  return (
    <>
      {lastDeleted && (
        <p role="status" className="dashboard-recycle-feedback">
          {tf(locale, 'app.center.movedToRecycle', { title: dashboardTitle(lastDeleted, locale) })}{' '}
          <Link to="/desktop-project?center=recycle">{t(locale, 'app.center.openRecycle')}</Link>
        </p>
      )}
      {view === 'list' && items.length > 0 && (
        <div className="dashboard-columns dashboard-manuscript-columns" aria-hidden="true">
          <span>{t(locale, 'app.workspace.sort.title')}</span>
          <span>{t(locale, 'app.workspace.languagesAndRecording')}</span>
          <span>{t(locale, 'app.workspace.sort.activity')}</span>
          <span>{t(locale, 'app.workspace.progressColumn')}</span>
        </div>
      )}
      <ul
        className="dashboard-grid dashboard-items"
        data-view={view}
        aria-label={t(locale, 'app.workspace.manuscripts')}
      >
        {items.map((item) => (
          <li
            key={item.id}
            data-manuscript-id={item.id}
            className="dashboard-item dashboard-entry"
            tabIndex={-1}
            onClick={(event) => {
              if (!(event.target as Element).closest('button')) event.currentTarget.focus();
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              showMenu(item, event.currentTarget, event.clientX, event.clientY);
            }}
            onKeyDown={(event) => {
              if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                event.preventDefault();
                showMenu(item, (event.target as Element).closest('button') ?? event.currentTarget);
              }
            }}
          >
            <div className="dashboard-item-heading">
              <JieyuIcon
                name={
                  item.kind === 'text'
                    ? 'FilePenLine'
                    : item.kind === 'recording-transcription'
                      ? 'FileVolume'
                      : 'FileQuestionMark'
                }
              />
              <div>
                <div className="dashboard-manuscript-title">
                  <button
                    className="dashboard-item-title"
                    onClick={() => onOpen(item)}
                    onKeyDown={(event) => {
                      if (event.key === ' ') event.preventDefault();
                    }}
                  >
                    {dashboardTitle(item.title, locale)}
                  </button>
                  {item.hasAttachments && (
                    <span
                      role="img"
                      aria-label={t(locale, 'app.attachments.present')}
                      title={t(locale, 'app.attachments.present')}
                    >
                      <JieyuIcon name="Paperclip" aria-hidden />
                    </span>
                  )}
                </div>
                <span className={view === 'list' ? 'dashboard-item-kind' : 'dashboard-kind-hidden'}>
                  {dashboardKind(item, locale)}
                </span>
              </div>
            </div>
            <div className="dashboard-entry-info">
              <p>
                {item.languages?.object
                  .map((entry) => dashboardTitle(entry.name, locale))
                  .join('、') || t(locale, 'app.workspace.languageUnknown')}
              </p>
              {(view === 'list' ||
                (item.recording && item.recording.availability !== 'available')) && (
                <p>{dashboardRecording(item, locale)}</p>
              )}
            </div>
            {renderDate(item)}
            <p className="dashboard-entry-extra" title={dashboardProgress(item.progress, locale)}>
              {dashboardProgress(item.progress, locale, true)}
            </p>
            <button
              className="icon-btn dashboard-entry-menu"
              aria-label={`${t(locale, 'app.dashboard.more')} ${dashboardTitle(item.title, locale)}`}
              onClick={(event) => showMenu(item, event.currentTarget)}
            >
              <JieyuIcon name="EllipsisVertical" />
            </button>
          </li>
        ))}
      </ul>
      {menu && menuItem && (
        <ContextMenu
          appearance="desktop-transcription"
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            { label: t(locale, 'app.workspace.open'), onClick: () => onOpen(menuItem) },
            { label: t(locale, 'app.workspace.manuscriptInfo'), onClick: () => onInfo(menuItem) },
            ...(featureFlags.desktopProjectAssetsV1Enabled
              ? [
                  {
                    label: t(locale, 'app.attachments.menu'),
                    onClick: () => {
                      const next = new URLSearchParams(search);
                      next.set('attachments', menuItem.id);
                      setSearch(next);
                    },
                  },
                ]
              : []),
            {
              label: t(locale, 'app.workspace.recycle'),
              separatorBefore: true,
              onClick: () => setDeleting(menuItem.id),
            },
          ]}
        />
      )}
      {deleting !== null && (
        <DesktopDashboardDeleteDialog
          host={host}
          sessionId={sessionId}
          id={deleting}
          onDeleted={setLastDeleted}
          onClose={() => setDeleting(null)}
        />
      )}
    </>
  );
}
