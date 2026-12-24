import type { DashboardSelection } from './useDashboardBatchSelection';
import { DesktopAssetSensitivity } from './DesktopAssetSensitivity';
import { isQualifiedMedia } from '../desktop/mediaQualification';
import { DesktopMediaQualification } from './DesktopMediaQualification';
import { DesktopDashboardEntry } from './DesktopDashboardEntry';
import { useEffect, useState } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import type { ProjectContentView } from '../desktop/workspaceView';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { t, tf, useLocale } from '../i18n';
import {
  assetIcons,
  assetListSummary,
  assetTypeGroup,
  assetTypeGroups,
} from './desktopAssetDisplay';

export function DesktopAssetCollection({
  target,
  selection,
  items,
  view,
  onOpen,
  showMenu,
  grouped = false,
  refreshing = false,
}: {
  target?: string;
  selection?: DashboardSelection | undefined;
  items: AssetCatalogItem[];
  view: ProjectContentView;
  onOpen: (item: AssetCatalogItem) => void;
  showMenu: (item: AssetCatalogItem, target: HTMLElement, x?: number, y?: number) => void;
  grouped?: boolean;
  refreshing?: boolean;
}) {
  const locale = useLocale();
  const [limit, setLimit] = useState(100);
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' });
  useEffect(() => {
    if (!target) return;
    // Count the visible order, including sections before this item's type.
    const ordered = grouped
      ? assetTypeGroups.flatMap((group) => items.filter((item) => assetTypeGroup(item) === group))
      : items;
    const position = ordered.findIndex((item) => item.asset.id === target);
    if (position >= limit) setLimit(Math.ceil((position + 1) / 100) * 100);
  }, [target, items, grouped, limit]);
  let remaining = limit;
  const sections = (grouped ? assetTypeGroups : [null]).flatMap((group) => {
    const rows = group === null ? items : items.filter((item) => assetTypeGroup(item) === group);
    if (!rows.length || remaining <= 0) return [];
    const shown = rows.slice(0, remaining);
    remaining -= shown.length;
    return [{ group, total: rows.length, shown }];
  });
  return (
    <>
      {view === 'list' && items.length > 0 && (
        <div className="dashboard-columns desktop-asset-columns" aria-hidden="true">
          <span className={selection ? 'dashboard-batch-column' : undefined}>
            {t(locale, 'app.workspace.sort.name')}
          </span>
          <span>{t(locale, 'app.assets.fileInfo')}</span>
          <span>{t(locale, 'app.workspace.sort.modified')}</span>
          <span>{t(locale, 'app.assets.rightsColumn')}</span>
        </div>
      )}
      {sections.map((section) => (
        <section key={section.group ?? 'all'}>
          {section.group && (
            <h3 className="desktop-asset-group-title">
              {t(locale, `app.assets.${section.group}`)}
              <span>{section.total}</span>
            </h3>
          )}
          <ul
            className="dashboard-grid desktop-asset-items"
            data-view={view}
            aria-label={t(locale, 'app.workspace.assets')}
          >
            {section.shown.map((item) => {
              const { asset, content } = item;
              const qualification =
                asset.media_qualification_status === 'ready-video-only'
                  ? 'ready-video-only'
                  : content.hasAudioTrack === false
                    ? 'no-audio'
                    : asset.media_qualification_status;
              const summary = assetListSummary(content, locale);
              const modified = dateFormat.format(new Date(asset.updated_at));
              return (
                <DesktopDashboardEntry
                  selection={selection}
                  asset
                  imported={target === asset.id}
                  key={asset.id}
                  id={asset.id}
                  icon={assetIcons[assetTypeGroup(item)]}
                  title={asset.display_name}
                  kind={t(locale, `app.assets.${assetTypeGroup(item)}`)}
                  list={view === 'list'}
                  onOpen={() => onOpen(item)}
                  onMenu={(target, x, y) => showMenu(item, target, x, y)}
                >
                  <div className="dashboard-entry-info">
                    {content.status !== 'present' && (
                      <p>{t(locale, `app.assets.status.${content.status}`)}</p>
                    )}
                    {qualification &&
                      (!isQualifiedMedia(qualification) || content.status === 'present') && (
                        <DesktopMediaQualification status={qualification} />
                      )}
                    {summary && <p>{summary}</p>}
                    {refreshing ? (
                      <p>{t(locale, 'app.assets.checkSensitivity')}</p>
                    ) : (
                      <DesktopAssetSensitivity mode="card" value={item.sensitivity} />
                    )}
                  </div>
                  <time className="dashboard-entry-date" dateTime={asset.updated_at}>
                    {view === 'list'
                      ? modified
                      : tf(locale, 'app.workspace.modified', { date: modified })}
                  </time>
                  {view === 'list' ? (
                    <p className="dashboard-entry-extra">
                      {tf(locale, 'app.assets.rights', {
                        license: asset.license_text ?? t(locale, 'app.assets.notDeclared'),
                        access: asset.access_text ?? t(locale, 'app.assets.notDeclared'),
                      })}
                    </p>
                  ) : null}
                </DesktopDashboardEntry>
              );
            })}
          </ul>
        </section>
      ))}
      {items.length > limit && (
        <PanelButton variant="subtle" onClick={() => setLimit(limit + 100)}>
          {t(locale, 'app.assets.showMore')}
        </PanelButton>
      )}
    </>
  );
}
