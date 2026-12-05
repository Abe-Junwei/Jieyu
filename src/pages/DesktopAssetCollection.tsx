import { useState } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import type { ProjectContentView } from '../desktop/workspaceView';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { t, tf, useLocale } from '../i18n';
import { assetIcons, assetKinds, assetMetadata, assetModified } from './desktopAssetDisplay';

export function DesktopAssetCollection({
  items,
  view,
  onOpen,
  showMenu,
}: {
  items: AssetCatalogItem[];
  view: ProjectContentView;
  onOpen: (item: AssetCatalogItem) => void;
  showMenu: (item: AssetCatalogItem, target: HTMLElement, x?: number, y?: number) => void;
}) {
  const locale = useLocale();
  const [limits, setLimits] = useState<Record<string, number>>({});
  return (
    <>
      {assetKinds.map((kind) => {
        const groupItems = items.filter((item) => item.content.kind === kind);
        return groupItems.length === 0 ? null : (
          <section key={kind} className="desktop-asset-group" aria-labelledby={`assets-${kind}`}>
            <h2 id={`assets-${kind}`}>
              {t(locale, `app.assets.${kind}`)} · {groupItems.length}
            </h2>
            <ul className="desktop-asset-items" data-view={view}>
              {groupItems.slice(0, limits[kind] ?? 100).map((item) => (
                <li
                  key={item.asset.id}
                  className="desktop-asset-item"
                  data-asset-id={item.asset.id}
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
                        event.target instanceof HTMLElement ? event.target : event.currentTarget,
                      );
                    }
                  }}
                >
                  <div className="desktop-asset-kind">
                    <JieyuIcon name={assetIcons[kind]} />
                    {t(locale, `app.assets.${kind}`)}
                    {item.content.mimeType !== 'application/octet-stream' &&
                      ` · ${item.content.mimeType.split('/').at(-1)}`}
                  </div>
                  <button className="dashboard-item-title" onClick={() => onOpen(item)}>
                    {item.asset.display_name}
                  </button>
                  <p className="desktop-asset-meta">{assetMetadata(item.content, locale)}</p>
                  <p className="desktop-asset-meta">
                    {t(locale, `app.assets.${item.content.status}`)} ·{' '}
                    {assetModified(item.asset, locale)}
                  </p>
                  <p className="desktop-asset-meta">
                    {tf(locale, 'app.assets.rights', {
                      license: item.asset.license_text ?? t(locale, 'app.assets.notDeclared'),
                      access: item.asset.access_text ?? t(locale, 'app.assets.notDeclared'),
                    })}
                  </p>
                  <button
                    className="icon-btn desktop-asset-menu"
                    aria-label={tf(locale, 'app.assets.menu', {
                      name: item.asset.display_name,
                    })}
                    onClick={(event) => showMenu(item, event.currentTarget)}
                  >
                    <JieyuIcon name="MoreVertical" />
                  </button>
                </li>
              ))}
            </ul>
            {groupItems.length > (limits[kind] ?? 100) && (
              <PanelButton
                onClick={() => setLimits({ ...limits, [kind]: (limits[kind] ?? 100) + 100 })}
              >
                {t(locale, 'app.assets.showMore')}
              </PanelButton>
            )}
          </section>
        );
      })}
    </>
  );
}
