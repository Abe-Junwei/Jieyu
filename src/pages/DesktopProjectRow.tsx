import { useId, useRef } from 'react';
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
  menuOpen,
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
  menuOpen?: boolean;
}) {
  const locale = useLocale();
  const menuButton = useRef<HTMLButtonElement>(null);
  const hasBothActions = !!onEdit && !!onMenu;
  const description = useId();
  const title = dashboardTitle(entry.displayTitle, locale);
  return (
    <div
      className={`dashboard-project-row${current ? ' is-current' : ''}${hasBothActions ? ' dashboard-project-row--opened' : ''}`}
      tabIndex={-1}
      onContextMenu={(e) => {
        e.preventDefault();
        if (!busy) onMenu?.(menuButton.current ?? e.currentTarget, e.clientX, e.clientY);
      }}
      onKeyDown={(e) => {
        if (e.key === 'ContextMenu' || (e.shiftKey && e.key === 'F10')) {
          e.preventDefault();
          if (!busy) onMenu?.(menuButton.current ?? e.currentTarget);
        }
      }}
    >
      <button
        className="dashboard-project-name"
        disabled={busy}
        aria-describedby={description}
        aria-label={title}
        aria-current={current ? 'page' : undefined}
        onClick={onOpen}
        title={entry.absolutePath}
      >
        <span>{title}</span>
        <small id={description}>{projectPathLabel(entry.absolutePath, locations)}</small>
        {restored && <small>{t(locale, 'app.center.restoredCopy')}</small>}
      </button>
      {failure && (
        <div className="dashboard-project-failure">
          <small role="status">{t(locale, failure)}</small>
          <PanelButton
            aria-description={title + ' · ' + projectPathLabel(entry.absolutePath, locations)}
            variant="subtle"
            size="compact"
            disabled={busy}
            onClick={onRecover}
          >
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
            aria-describedby={description}
            aria-label={`${t(locale, 'app.center.editProject')} ${title}`}
            onClick={onEdit}
          >
            <JieyuIcon name="SquarePen" />
          </button>
        </IconTipTrigger>
      )}
      {onMenu && (
        <IconTipTrigger label={menuLabel} suspended={!!menuOpen}>
          <button
            ref={menuButton}
            className={
              hasBothActions
                ? 'icon-btn dashboard-project-more dashboard-opened-project-menu'
                : 'icon-btn dashboard-project-more'
            }
            disabled={busy}
            aria-expanded={menuOpen}
            aria-describedby={description}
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
