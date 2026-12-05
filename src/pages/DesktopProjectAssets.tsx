import { DesktopAssetReconnect } from './DesktopAssetReconnect';
import { assetMenuItems } from './desktopAssetMenu';
import { DesktopAssetLifecycleDialog } from './DesktopAssetLifecycleDialog';
import type { AssetLifecycleAction } from './useDesktopAssetLifecycleController';
import { useLayoutEffect, useRef, useState } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { ContextMenu } from '../components/ContextMenu';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { ProjectContentView } from '../desktop/workspaceView';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { t, tf, useLocale } from '../i18n';
import { useDesktopProjectAssetsController } from './useDesktopProjectAssetsController';
import { DesktopAssetCollection } from './DesktopAssetCollection';
import { DesktopAssetPreview } from './DesktopAssetPreview';
import { DesktopAssetAssociations } from './DesktopAssetAssociations';
import { DesktopAssetForm } from './DesktopAssetForm';
import '../styles/pages/desktop-project-assets.css';

export function DesktopProjectAssets({
  host,
  sessionId,
  view,
  onView,
}: {
  host: DesktopReadHost;
  sessionId: string;
  view: ProjectContentView;
  onView: (value: ProjectContentView) => void;
}) {
  const locale = useLocale();
  const [repair, setRepair] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [lifecycle, setLifecycle] = useState<{
    assetId: string;
    action: AssetLifecycleAction;
  } | null>(null);
  const model = useDesktopProjectAssetsController(host, sessionId, deleted);
  const search = useRef<HTMLInputElement>(null);
  const collection = useRef<HTMLDivElement>(null);
  const anchor = useRef<string | null>(null);
  const [opened, setOpened] = useState<{
    item: AssetCatalogItem;
    mode: 'preview' | 'info' | 'associate' | 'uses' | 'manage';
  } | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const menuItem = model.items.find((item) => item.asset.id === menu?.id);
  useLayoutEffect(() => {
    const container = collection.current;
    if (!container || !anchor.current) return;
    const item = Array.from(container.querySelectorAll<HTMLElement>('[data-asset-id]')).find(
      (element) => element.dataset.assetId === anchor.current,
    );
    if (item)
      container.scrollTop +=
        item.getBoundingClientRect().top - container.getBoundingClientRect().top;
    anchor.current = null;
  }, [view]);
  const showMenu = (item: AssetCatalogItem, target: HTMLElement, x?: number, y?: number) => {
    target.focus();
    const rect = target.getBoundingClientRect();
    setMenu({ id: item.asset.id, x: x ?? rect.left, y: y ?? rect.bottom + 4 });
  };
  return (
    <>
      {model.reminders.data
        ?.filter((asset) => asset.reminder_shown_at === null)
        .map((asset) => (
          <PanelButton
            key={asset.id}
            onClick={() => setLifecycle({ assetId: asset.id, action: 'reminder' })}
          >
            {t(locale, 'app.assets.life.reminder')} · {asset.display_name}
          </PanelButton>
        ))}
      <div className="dashboard-toolbar">
        <PanelButton onClick={() => setDeleted(!deleted)}>
          {t(locale, deleted ? 'app.assets.activeAssets' : 'app.assets.deletedAssets')}
        </PanelButton>
        <div className="dashboard-search">
          <JieyuIcon name="Search" />
          <input
            ref={search}
            aria-label={t(locale, 'app.assets.search')}
            value={model.input}
            onChange={(event) => model.changeSearch(event.target.value)}
            onCompositionStart={model.startComposition}
            onCompositionEnd={(event) => model.endComposition(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                model.clearSearch();
              }
            }}
          />
          {model.input && (
            <button
              className="icon-btn"
              aria-label={t(locale, 'app.workspace.clear')}
              onClick={() => {
                model.clearSearch();
                search.current?.focus();
              }}
            >
              <JieyuIcon name="X" />
            </button>
          )}
        </div>
        <div
          className="dashboard-view-switch"
          role="group"
          aria-label={t(locale, 'app.workspace.assets')}
        >
          {(['cards', 'list'] as const).map((next) => (
            <button
              key={next}
              aria-pressed={view === next}
              onClick={() => {
                if (next === view) return;
                const container = collection.current;
                anchor.current = container
                  ? (Array.from(container.querySelectorAll<HTMLElement>('[data-asset-id]')).find(
                      (element) =>
                        element.getBoundingClientRect().bottom >
                        container.getBoundingClientRect().top,
                    )?.dataset.assetId ?? null)
                  : null;
                onView(next);
              }}
            >
              <JieyuIcon name={next === 'cards' ? 'LayoutGrid' : 'List'} />
              {t(locale, `app.workspace.${next}`)}
            </button>
          ))}
        </div>
        <PanelButton
          variant="primary"
          disabled={deleted || model.choosing || !host.chooseProjectAsset}
          onClick={() => {
            setRepair(null);
            void model.choose();
          }}
        >
          {t(locale, model.choosing ? 'app.assets.copying' : 'app.assets.import')}
        </PanelButton>
      </div>
      <div
        ref={collection}
        className="dashboard-collection"
        id="dashboard-assets"
        role="tabpanel"
        aria-labelledby="dashboard-assets-tab"
      >
        {model.choosing && <p role="status">{t(locale, 'app.assets.copyingHint')}</p>}
        {model.chooseFailed && <p role="alert">{t(locale, 'app.assets.chooseFailed')}</p>}
        {model.catalog.isFetching && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
        {model.catalog.isError && (
          <div role="alert">
            <p>{t(locale, 'app.workspace.loadFailed')}</p>
            <PanelButton onClick={() => void model.catalog.refetch()}>
              {t(locale, 'app.dashboard.retry')}
            </PanelButton>
          </div>
        )}
        {model.catalog.data && (
          <>
            {model.input && (
              <p className="dashboard-result-count">
                {tf(locale, 'app.assets.matches', {
                  matches: model.items.length,
                  count: model.catalog.data.length,
                })}
              </p>
            )}
            {model.items.length === 0 && (
              <p className="dashboard-state">
                {t(
                  locale,
                  model.catalog.data.length === 0 ? 'app.assets.empty' : 'app.workspace.noResults',
                )}
              </p>
            )}
            <DesktopAssetCollection
              items={model.items}
              view={view}
              showMenu={showMenu}
              onOpen={(item) => setOpened({ item, mode: 'preview' })}
            />
          </>
        )}
      </div>
      {menu && menuItem && (
        <ContextMenu
          appearance="desktop-transcription"
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={assetMenuItems(
            deleted,
            locale,
            (mode) => setOpened({ item: menuItem, mode }),
            (action) => setLifecycle({ assetId: menuItem.asset.id, action }),
            menuItem.asset.retain_until !== null &&
              Date.parse(menuItem.asset.retain_until) <= Date.now() + 7 * 86400000,
            menuItem.content.status === 'unresolved',
          )}
        />
      )}
      {opened?.mode === 'preview' && (
        <DesktopAssetPreview
          key={opened.item.asset.id}
          {...{ host, sessionId }}
          item={opened.item}
          onClose={() => setOpened(null)}
          onInfo={() => setOpened({ ...opened, mode: 'info' })}
          onReconnect={() => {
            setRepair(opened.item.asset.id);
            setOpened(null);
            void model.choose();
          }}
        />
      )}
      {opened?.mode === 'info' && (
        <DesktopAssetForm
          key={opened.item.asset.id}
          {...{ host, sessionId }}
          source={{ kind: 'edit', assetId: opened.item.asset.id }}
          item={opened.item}
          onClose={() => setOpened(null)}
        />
      )}
      {(opened?.mode === 'associate' || opened?.mode === 'uses' || opened?.mode === 'manage') && (
        <DesktopAssetAssociations
          key={opened.item.asset.id}
          {...{ host, sessionId }}
          assetId={opened.item.asset.id}
          initialCreate={opened.mode === 'associate'}
          initialManage={opened.mode === 'manage'}
          onClose={() => setOpened(null)}
        />
      )}
      {lifecycle && (
        <DesktopAssetLifecycleDialog
          key={`${lifecycle.assetId}/${lifecycle.action}`}
          {...{ host, sessionId }}
          {...lifecycle}
          onClose={() => setLifecycle(null)}
          onUses={() => {
            const item = model.items.find((row) => row.asset.id === lifecycle.assetId);
            setLifecycle(null);
            if (item) setOpened({ item, mode: 'uses' });
          }}
        />
      )}
      {model.candidate && repair && (
        <DesktopAssetReconnect
          {...{ host, sessionId }}
          source={{ kind: 'reconnect', candidate: model.candidate, assetId: repair }}
          onClose={model.closeImport}
        />
      )}
      {model.candidate && !repair && (
        <DesktopAssetForm
          key={model.candidate.candidateId}
          {...{ host, sessionId }}
          source={{ kind: 'import', candidate: model.candidate }}
          onClose={model.closeImport}
        />
      )}
    </>
  );
}
