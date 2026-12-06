import { DesktopAssetChecking } from './DesktopAssetChecking';
import { DesktopAssetReconnect } from './DesktopAssetReconnect';
import { assetMenuItems } from './desktopAssetMenu';
import { DesktopAssetLifecycleDialog } from './DesktopAssetLifecycleDialog';
import type { AssetLifecycleAction } from './useDesktopAssetLifecycleController';
import { useEffect, useRef, useState, type ReactNode } from 'react';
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
import { DesktopDashboardSort } from './DesktopDashboardSort';
import {
  DesktopDashboardSearch,
  DesktopDashboardViewSwitch,
} from './DesktopDashboardBrowseControls';
import { assetKinds, dashboardAssets, transcriptionAssetAvailable } from './desktopAssetDisplay';
import type { DashboardSort } from './dashboardSortOrder';
import '../styles/pages/desktop-project-assets.css';

export function DesktopProjectAssets({
  host,
  sessionId,
  view,
  onView,
  sort,
  onSort,
  tabs,
  onCreate,
}: {
  host: DesktopReadHost;
  sessionId: string;
  view: ProjectContentView;
  onView: (value: ProjectContentView) => void;
  sort: DashboardSort;
  onSort: (sort: DashboardSort) => void;
  tabs: ReactNode;
  onCreate: (item: AssetCatalogItem) => void;
}) {
  const locale = useLocale();
  const [repair, setRepair] = useState<string | null>(null);
  const [deleted, setDeleted] = useState(false);
  const [lifecycle, setLifecycle] = useState<{
    assetId: string;
    action: AssetLifecycleAction;
  } | null>(null);
  const model = useDesktopProjectAssetsController(host, sessionId, deleted);
  const [kind, setKind] = useState<AssetCatalogItem['content']['kind'] | ''>('');
  const items = dashboardAssets(model.items, kind, sort, locale);
  const importButton = useRef<HTMLButtonElement>(null);
  const returnImportFocus = useRef(false);
  useEffect(() => {
    if (model.choosing || !returnImportFocus.current) return;
    returnImportFocus.current = false;
    if (model.candidate) return;
    const frame = requestAnimationFrame(() => importButton.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, [model.choosing, model.candidate]);
  const collection = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState<{
    item: AssetCatalogItem;
    mode: 'preview' | 'info' | 'associate' | 'uses' | 'manage';
  } | null>(null);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const menuItem = model.items.find((item) => item.asset.id === menu?.id);
  const showMenu = (item: AssetCatalogItem, target: HTMLElement, x?: number, y?: number) => {
    target.focus();
    const rect = target.getBoundingClientRect();
    setMenu({ id: item.asset.id, x: x ?? rect.left, y: y ?? rect.bottom + 4 });
  };
  const closeImport = () => {
    model.closeImport();
    requestAnimationFrame(() => importButton.current?.focus());
  };
  return (
    <>
      <div className="dashboard-collection-nav">
        {tabs}
        <PanelButton
          variant="ghost"
          size="compact"
          onClick={(event) => {
            event.currentTarget.focus();
            setMenu(null);
            setDeleted(!deleted);
            if (collection.current) collection.current.scrollTop = 0;
          }}
        >
          {t(locale, deleted ? 'app.assets.activeAssets' : 'app.assets.deletedAssets')}
        </PanelButton>
      </div>
      {deleted && (
        <h2 className="dashboard-scope-title">{t(locale, 'app.assets.deletedAssets')}</h2>
      )}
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
        {!deleted && (
          <PanelButton
            ref={importButton}
            size="compact"
            variant="primary"
            className="dashboard-collection-action"
            disabled={model.choosing || !host.chooseProjectAsset}
            onClick={() => {
              setRepair(null);
              returnImportFocus.current = true;
              void model.choose();
            }}
          >
            <JieyuIcon name="FolderOpen" />
            {t(locale, model.choosing ? 'app.assets.copying' : 'app.assets.import')}
          </PanelButton>
        )}
        <DesktopDashboardSearch model={model} label={t(locale, 'app.assets.search')} />
        <div className="dashboard-browse-controls">
          <select
            className="dashboard-type-filter"
            aria-label={t(locale, 'app.assets.typeFilter')}
            value={kind}
            onChange={(event) => {
              setKind(assetKinds.find((value) => value === event.target.value) ?? '');
              if (collection.current) collection.current.scrollTop = 0;
            }}
          >
            <option value="">{t(locale, 'app.assets.allTypes')}</option>
            {assetKinds.map((value) => (
              <option key={value} value={value}>
                {t(locale, `app.assets.${value}`)}
              </option>
            ))}
          </select>
          <DesktopDashboardSort
            assets
            sort={sort}
            onSort={(next) => {
              onSort(next);
              if (collection.current) collection.current.scrollTop = 0;
            }}
          />
          <DesktopDashboardViewSwitch
            collection={collection}
            label={t(locale, 'app.workspace.assets')}
            view={view}
            onView={onView}
          />
        </div>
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
            {(model.input || kind) && (
              <p className="dashboard-result-count">
                {tf(locale, 'app.assets.matches', {
                  matches: items.length,
                  count: model.catalog.data.length,
                })}
              </p>
            )}
            {items.length === 0 && (
              <p className="dashboard-state">
                {t(
                  locale,
                  model.catalog.data.length === 0
                    ? deleted
                      ? 'app.assets.deletedEmpty'
                      : 'app.assets.empty'
                    : 'app.workspace.noResults',
                )}
              </p>
            )}
            <DesktopAssetCollection
              key={JSON.stringify([deleted, kind, model.query])}
              items={items}
              deleted={deleted}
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
          items={[
            ...(transcriptionAssetAvailable(menuItem)
              ? [
                  {
                    label: t(locale, 'app.assets.createManuscript'),
                    onClick: () => onCreate(menuItem),
                  },
                ]
              : []),
            ...assetMenuItems(
              deleted,
              locale,
              (mode) => setOpened({ item: menuItem, mode }),
              (action) => setLifecycle({ assetId: menuItem.asset.id, action }),
              menuItem.asset.retain_until !== null &&
                Date.parse(menuItem.asset.retain_until) <= Date.now() + 7 * 86400000,
              menuItem.content.status === 'unresolved',
            ),
          ]}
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
          readOnly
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
      {model.choosing && <DesktopAssetChecking onCancel={model.cancelChoose} />}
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
          onClose={closeImport}
        />
      )}
    </>
  );
}
