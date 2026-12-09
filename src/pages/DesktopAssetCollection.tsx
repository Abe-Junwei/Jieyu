import { qualificationDictKey } from '../desktop/mediaQualification';
import { useState } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import type { ProjectContentView } from '../desktop/workspaceView';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { t, tf, useLocale } from '../i18n';
import {
  assetIcons,
  assetListSummary,
  assetTypeGroup,
  assetTypeGroups,
  transcriptionAssetAvailable,
} from './desktopAssetDisplay';

export function DesktopAssetCollection({
  items,
  view,
  onOpen,
  onCreate,
  showMenu,
  grouped = false,
}: {
  items: AssetCatalogItem[];
  view: ProjectContentView;
  onOpen: (item: AssetCatalogItem) => void;
  onCreate?: (item: AssetCatalogItem) => void;
  showMenu: (item: AssetCatalogItem, target: HTMLElement, x?: number, y?: number) => void;
  grouped?: boolean;
}) {
  const locale = useLocale();
  const [limit, setLimit] = useState(100);
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: 'short', timeStyle: 'short' });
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
          <span>{t(locale, 'app.workspace.sort.name')}</span>
          <span>{t(locale, 'app.assets.fileInfo')}</span>
          <span>{t(locale, 'app.workspace.sort.modified')}</span>
          <span>{t(locale, 'app.assets.rightsColumn')}</span>
        </div>
      )}
      {sections.map((section) => (
        <section key={section.group ?? 'all'} className="desktop-asset-group">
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
              const summary = assetListSummary(content, locale);
              const modified = dateFormat.format(new Date(asset.updated_at));
              return (
                <li
                  key={asset.id}
                  className="desktop-asset-item dashboard-entry"
                  data-asset-id={asset.id}
                  tabIndex={-1}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    showMenu(item, event.currentTarget, event.clientX, event.clientY);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
                      event.preventDefault();
                      showMenu(
                        item,
                        (event.target as Element).closest('button') ?? event.currentTarget,
                      );
                    }
                  }}
                >
                  <div className="dashboard-item-heading">
                    <JieyuIcon name={assetIcons[content.kind]} />
                    <div>
                      <button
                        className="dashboard-item-title"
                        title={asset.display_name}
                        onClick={() => onOpen(item)}
                      >
                        {asset.display_name}
                      </button>
                      <span
                        className={
                          view === 'list' ? 'dashboard-item-kind' : 'dashboard-kind-hidden'
                        }
                      >
                        {t(locale, `app.assets.${content.kind}`)}
                      </span>
                    </div>
                  </div>
                  <div className="dashboard-entry-info">
                    {content.status !== 'present' && (
                      <p>{t(locale, `app.assets.status.${content.status}`)}</p>
                    )}
                    {asset.media_qualification_status &&
                      (asset.media_qualification_status !== 'ready' ||
                        content.status === 'present') && (
                        <p
                          className="desktop-asset-qualification"
                          data-status={asset.media_qualification_status}
                        >
                          {t(locale, qualificationDictKey(asset.media_qualification_status))}
                        </p>
                      )}
                    {summary && <p>{summary}</p>}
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
                  <div className="dashboard-entry-actions">
                    {onCreate && transcriptionAssetAvailable(item) && (
                      <button
                        type="button"
                        className="icon-btn dashboard-entry-action"
                        aria-label={t(locale, 'app.assets.createManuscript')}
                        title={t(locale, 'app.assets.createManuscript')}
                        onClick={() => onCreate(item)}
                      >
                        <JieyuIcon name="FilePenLine" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="icon-btn dashboard-entry-menu"
                      aria-label={tf(locale, 'app.assets.menu', { name: asset.display_name })}
                      onClick={(event) => showMenu(item, event.currentTarget)}
                    >
                      <JieyuIcon name="MoreVertical" />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
      {items.length > limit && (
        <PanelButton onClick={() => setLimit(limit + 100)}>
          {t(locale, 'app.assets.showMore')}
        </PanelButton>
      )}
    </>
  );
}
