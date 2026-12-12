import { IconTipTrigger } from '../components/ui/IconTip';
import type { RecentProject } from '../desktop/skeleton/recentProjects';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import { t, useLocale, type DictKey } from '../i18n';
import { dashboardTitle, projectPathLabel } from './desktopDashboardDisplay';

export function DesktopProjectRow({
  entry,
  restored,
  locations = [],
  current,
  busy,
  failure,
  onOpen,
  onMenu,
  onEdit,
  onRecover,
  menuLabel,
}: {
  entry: RecentProject;
  restored?: boolean;
  locations?: string[];
  current: boolean;
  busy: boolean;
  failure?: DictKey | undefined;
  onOpen: () => void;
  onMenu?: (target: HTMLElement, x?: number, y?: number) => void;
  onEdit?: () => void;
  onRecover: () => void;
  menuLabel: string;
}) {
  const locale = useLocale();
  const title = dashboardTitle(entry.displayTitle, locale);
  return (
    <div
      className={`dashboard-project-row${current ? ' is-current' : ''}`}
      tabIndex={-1}
      onContextMenu={(e) => {
        e.preventDefault();
        onMenu?.(e.currentTarget, e.clientX, e.clientY);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault();
          onMenu?.(e.currentTarget);
        }
      }}
    >
      <button
        className="dashboard-project-name"
        disabled={busy}
        aria-label={title}
        aria-current={current ? 'page' : undefined}
        onClick={onOpen}
        title={entry.absolutePath}
      >
        <span>{title}</span>
        <small>{projectPathLabel(entry.absolutePath, locations)}</small>
        {restored && <small>{t(locale, 'app.center.restoredCopy')}</small>}
      </button>
      {failure && (
        <div className="dashboard-project-failure">
          <small role="status">{t(locale, failure)}</small>
          <PanelButton disabled={busy} onClick={onRecover}>
            {t(
              locale,
              ['app.dashboard.missing', 'app.dashboard.identity'].includes(failure)
                ? 'app.dashboard.relocate'
                : 'app.dashboard.retry',
            )}
          </PanelButton>
        </div>
      )}
      {onEdit && (
        <IconTipTrigger label={t(locale, 'app.center.editProject')}>
          <button
            className="icon-btn dashboard-project-more"
            disabled={busy}
            aria-label={`${t(locale, 'app.center.editProject')} ${title}`}
            onClick={onEdit}
          >
            <JieyuIcon name="SquarePen" />
          </button>
        </IconTipTrigger>
      )}
      {onMenu && (
        <IconTipTrigger label={menuLabel}>
          <button
            className="icon-btn dashboard-project-more"
            disabled={busy}
            aria-label={`${menuLabel} ${title}`}
            aria-haspopup="menu"
            onClick={(e) => onMenu?.(e.currentTarget)}
          >
            <JieyuIcon name="EllipsisVertical" />
          </button>
        </IconTipTrigger>
      )}
    </div>
  );
}
