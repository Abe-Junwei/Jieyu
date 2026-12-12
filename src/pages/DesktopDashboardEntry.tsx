import type { ReactNode } from 'react';
import { IconTipTrigger } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, tf, useLocale } from '../i18n';

export function DesktopDashboardEntry({
  asset = false,
  id,
  title,
  icon,
  kind,
  list,
  hasAttachments,
  onOpen,
  onMenu,
  children,
}: {
  asset?: boolean;
  id: string;
  title: string;
  icon: string;
  kind: string;
  list: boolean;
  hasAttachments?: boolean;
  onOpen: () => void;
  onMenu: (target: HTMLElement, x?: number, y?: number) => void;
  children: ReactNode;
}) {
  const locale = useLocale();
  const more = t(locale, 'app.dashboard.more');
  return (
    <li
      className={asset ? 'desktop-asset-item dashboard-entry' : 'dashboard-item dashboard-entry'}
      data-manuscript-id={asset ? undefined : id}
      data-asset-id={asset ? id : undefined}
      tabIndex={-1}
      onClick={(event) => {
        if (!(event.target as Element).closest('button')) event.currentTarget.focus();
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        onMenu(event.currentTarget, event.clientX, event.clientY);
      }}
      onKeyDown={(event) => {
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault();
          onMenu((event.target as Element).closest('button') ?? event.currentTarget);
        }
      }}
    >
      <div className="dashboard-item-heading">
        <JieyuIcon name={icon} />
        <div>
          <div className="dashboard-manuscript-title">
            <button
              type="button"
              className="dashboard-item-title"
              title={asset ? title : undefined}
              onClick={onOpen}
              onKeyDown={(event) => {
                if (event.key === ' ') event.preventDefault();
              }}
            >
              {title}
            </button>
            {hasAttachments && (
              <span
                role="img"
                aria-label={t(locale, 'app.attachments.present')}
                title={t(locale, 'app.attachments.present')}
              >
                <JieyuIcon name="Paperclip" aria-hidden />
              </span>
            )}
          </div>
          <span className={list ? 'dashboard-item-kind' : 'dashboard-kind-hidden'}>{kind}</span>
        </div>
      </div>
      {children}
      <IconTipTrigger label={more}>
        <button
          type="button"
          className="icon-btn dashboard-entry-menu"
          aria-haspopup="menu"
          aria-label={asset ? tf(locale, 'app.assets.menu', { name: title }) : `${more} ${title}`}
          onClick={(event) => onMenu(event.currentTarget)}
        >
          <JieyuIcon name="EllipsisVertical" />
        </button>
      </IconTipTrigger>
    </li>
  );
}
