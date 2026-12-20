import type { ReactNode } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { PanelFeedback } from '../components/ui/PanelFeedback';
import { t, tf, useLocale } from '../i18n';
import '../styles/pages/desktop-collection-state.css';

export function DesktopEmptyState({
  icon,
  title,
  description,
  children,
}: {
  icon?: ReactNode;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="desktop-empty-state">
      {icon}
      <h2>{title}</h2>
      <p>{description}</p>
      {children}
    </div>
  );
}

export function DesktopCollectionState({
  assets = false,
  query,
  total,
  matches,
  filtered,
}: {
  assets?: boolean;
  query: { isFetching: boolean; isError: boolean; refetch: () => Promise<unknown> };
  total: number | undefined;
  matches: number;
  filtered: boolean;
}) {
  const locale = useLocale();
  if (query.isFetching)
    return (
      <p role="status" className="desktop-collection-state">
        {t(locale, 'app.workspace.loading')}
      </p>
    );
  if (query.isError)
    return (
      <div className="desktop-collection-state">
        <PanelFeedback level="error" role="alert">
          {t(
            locale,
            total === undefined ? 'app.workspace.firstLoadFailed' : 'app.workspace.loadFailed',
          )}
        </PanelFeedback>
        <PanelButton variant="subtle" icon="RotateCcw" onClick={() => void query.refetch()}>
          {t(locale, 'app.dashboard.retry')}
        </PanelButton>
      </div>
    );
  if (total === undefined || (!filtered && matches > 0)) return null;
  const empty = assets ? 'app.assets.empty' : 'app.workspace.empty';
  const noResults = assets ? 'app.assets.noResults' : 'app.workspace.noResults';
  return (
    <div className="desktop-collection-state" role="status">
      {filtered && total > 0 && (
        <span>
          {tf(locale, assets ? 'app.assets.matches' : 'app.workspace.matches', {
            matches,
            count: total,
          })}
        </span>
      )}
      {matches === 0 && <span>{t(locale, total ? noResults : empty)}</span>}
    </div>
  );
}
