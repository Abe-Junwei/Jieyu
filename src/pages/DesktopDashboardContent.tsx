import type { DashboardSelection } from './useDashboardBatchSelection';
import { DesktopDashboardEntry } from './DesktopDashboardEntry';
import { Link } from 'react-router-dom';
import { useSearchParams } from 'react-router-dom';
import { featureFlags } from '../ai/config/featureFlags';
import { useEffect, useState } from 'react';
import { DesktopDashboardDeleteDialog } from './DesktopDashboardDeleteDialog';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { ContextMenu } from '../components/ContextMenu';
import type { OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import type { ProjectContentView } from '../desktop/workspaceView';
import { t, tf, useLocale } from '../i18n';
import {
  dashboardKind,
  dashboardProgress,
  dashboardRecording,
  dashboardTitle,
} from './desktopDashboardDisplay';
import { shownLanguageNames, type ShownLanguageDirectory } from './shownLanguageNames';

export function DesktopDashboardContent({
  selection,
  items,
  view,
  onOpen,
  onInfo,
  host,
  sessionId,
  languageDirectory,
}: {
  selection?: DashboardSelection | undefined;
  items: OverviewManuscript[];
  languageDirectory?: ShownLanguageDirectory | undefined;
  view: ProjectContentView;
  onOpen: (item: OverviewManuscript) => void;
  onInfo: (item: OverviewManuscript) => void;
  host: DesktopReadHost;
  sessionId: string;
}) {
  const locale = useLocale();
  const manuscriptLanguages = (item: OverviewManuscript) => {
    const entries = item.languages?.object ?? [];
    const shown = shownLanguageNames(
      languageDirectory,
      entries.map((entry) => entry.languageId),
      locale,
    );
    return entries
      .map((entry) => shown.get(entry.languageId) ?? dashboardTitle(entry.name, locale))
      .join('、');
  };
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
          <span className={selection ? 'dashboard-batch-column' : undefined}>
            {t(locale, 'app.workspace.sort.title')}
          </span>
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
          <DesktopDashboardEntry
            selection={selection}
            key={item.id}
            id={item.id}
            icon={
              item.kind === 'text'
                ? 'FilePenLine'
                : item.kind === 'recording-transcription'
                  ? 'FileVolume'
                  : 'FileQuestionMark'
            }
            title={dashboardTitle(item.title, locale)}
            kind={dashboardKind(item, locale)}
            hasAttachments={Boolean(item.hasAttachments)}
            list={view === 'list'}
            onOpen={() => onOpen(item)}
            onMenu={(target, x, y) => showMenu(item, target, x, y)}
          >
            <div className="dashboard-entry-info">
              <p>{manuscriptLanguages(item) || t(locale, 'app.workspace.languageUnknown')}</p>
              {(view === 'list' ||
                (item.recording && item.recording.availability !== 'available')) && (
                <p>{dashboardRecording(item, locale)}</p>
              )}
            </div>
            {renderDate(item)}
            <p className="dashboard-entry-extra" title={dashboardProgress(item.progress, locale)}>
              {dashboardProgress(item.progress, locale, true)}
            </p>
          </DesktopDashboardEntry>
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
