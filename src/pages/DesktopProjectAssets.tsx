import { PanelFeedback } from '../components/ui/PanelFeedback';
import { useImportResultFocus } from './useImportResultFocus';
import { NamingPresetMenu } from './NamingPresetMenu';
import { ProjectAssetImportFlow } from './ProjectAssetImportFlow';
import { useDashboardBatchSelection } from './useDashboardBatchSelection';
import { MotionRows } from '../components/ui/MotionRows';
import { DesktopCollectionState } from './DesktopCollectionState';
import { useToast } from '../contexts/ToastContext';
import { DesktopAssetChecking } from './DesktopAssetChecking';
import { DesktopAssetReconnect } from './DesktopAssetReconnect';
import { assetMenuItems } from './desktopAssetMenu';
import { DesktopAssetLifecycleDialog } from './DesktopAssetLifecycleDialog';
import type { AssetLifecycleAction } from './useDesktopAssetLifecycleController';
import { useEffect, useRef, useState } from 'react';
import { PanelButton } from '../components/ui/PanelButton';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { ContextMenu } from '../components/ContextMenu';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { ProjectContentView } from '../desktop/workspaceView';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { t, useLocale } from '../i18n';
import { useDesktopProjectAssetsController } from './useDesktopProjectAssetsController';
import { DesktopAssetCollection } from './DesktopAssetCollection';
import { DesktopAssetPreview } from './DesktopAssetPreview';
import { DesktopAssetAssociations } from './DesktopAssetAssociations';
import { DesktopAssetForm } from './DesktopAssetForm';
import { DesktopDashboardToolbar } from './DesktopDashboardBrowseControls';
import {
  assetTypeGroups,
  dashboardAssets,
  transcriptionAssetAvailable,
  type AssetTypeGroup,
} from './desktopAssetDisplay';
import type { DashboardSort } from './dashboardSortOrder';
import '../styles/pages/desktop-project-assets.css';

export function DesktopProjectAssets({
  switching,
  host,
  sessionId,
  view,
  onView,
  sort,
  onSort,
  onCreate,
}: {
  switching?: boolean;
  host: DesktopReadHost;
  sessionId: string;
  view: ProjectContentView;
  onView: (value: ProjectContentView) => void;
  sort: DashboardSort;
  onSort: (sort: DashboardSort) => void;
  onCreate: (item: AssetCatalogItem) => void;
}) {
  const locale = useLocale();
  const [repair, setRepair] = useState<string | null>(null);
  const [lifecycle, setLifecycle] = useState<{
    assetId: string;
    action: AssetLifecycleAction;
  } | null>(null);
  const model = useDesktopProjectAssetsController(host, sessionId);
  const [kind, setKind] = useState<AssetTypeGroup | ''>('');
  const items = dashboardAssets(model.items, kind, sort, locale);
  const focus = useImportResultFocus(model, () => setKind(''));
  const batch = useDashboardBatchSelection({
    host,
    sessionId,
    kind: 'asset',
    filter: JSON.stringify([kind, model.query, sort]),
    select: (ids) =>
      items
        .filter((item) => ids.has(item.asset.id))
        .map(({ asset }) => ({ id: asset.id, name: asset.display_name })),
    disabled: model.choosing || model.catalog.isError || model.catalog.isFetching,
    refresh: model.catalog.refetch,
  });
  const collection = useRef<HTMLDivElement>(null);
  const [opened, setOpened] = useState<{
    item: AssetCatalogItem;
    mode: 'preview' | 'info' | 'associate' | 'uses' | 'manage';
  } | null>(null);
  const { dismissToast } = useToast();
  const dialogOpen = Boolean(opened || lifecycle || model.candidate || model.choosing);
  useEffect(() => {
    // A previous save must not cover the next dialog's actions.
    if (dialogOpen) dismissToast('asset-form-success');
  }, [dialogOpen, dismissToast]);
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null);
  const menuItem = model.items.find((item) => item.asset.id === menu?.id);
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
      <DesktopDashboardToolbar
        section="assets"
        model={model}
        collection={collection}
        view={view}
        onView={onView}
        sort={sort}
        onSort={onSort}
        filter={
          <select
            className="input select-caret dashboard-type-filter"
            aria-label={t(locale, 'app.assets.typeFilter')}
            value={kind}
            onChange={(event) => {
              setKind(assetTypeGroups.find((value) => value === event.target.value) ?? '');
              if (collection.current) collection.current.scrollTop = 0;
            }}
          >
            <option value="">{t(locale, 'app.assets.allTypes')}</option>
            {assetTypeGroups.map((value) => (
              <option key={value} value={value}>
                {t(locale, `app.assets.${value}`)}
              </option>
            ))}
          </select>
        }
      >
        {batch.button}
        <PanelButton
          ref={focus.importButton}
          size="compact"
          variant="primary"
          className="dashboard-collection-action"
          disabled={model.importBlocked || model.choosing || !host.chooseProjectAsset}
          onClick={() => {
            setRepair(null);
            focus.returnImportFocus.current = true;
            void model.choose();
          }}
        >
          <JieyuIcon name="FolderOpen" />
          {t(locale, model.choosing ? 'app.assets.copying' : 'app.assets.import')}
        </PanelButton>
        {
          <NamingPresetMenu
            key={sessionId}
            {...{ host, sessionId }}
            disabled={model.choosing || model.importBlocked}
          />
        }
      </DesktopDashboardToolbar>
      {batch.dialog}
      <ProjectAssetImportFlow
        key={sessionId}
        {...{ host, sessionId }}
        locate={focus.locate}
        setBlocked={model.setImportBlocked}
        candidate={repair ? null : model.candidate}
        close={focus.closeImport}
        choose={model.choose}
      />
      <div
        ref={collection}
        className="dashboard-collection"
        id="dashboard-assets"
        role="tabpanel"
        aria-labelledby="dashboard-assets-tab"
      >
        <MotionRows
          root={collection}
          view={view}
          selector=".dashboard-entry"
          scope={JSON.stringify([sessionId, view, kind, model.query])}
          order={JSON.stringify(items.map((item) => item.asset.id))}
        />
        {model.choosing && <p role="status">{t(locale, 'app.assets.copyingHint')}</p>}
        {model.chooseFailed && (
          <PanelFeedback level="error" role="alert">
            {t(locale, 'app.assets.chooseFailed')}
          </PanelFeedback>
        )}
        {batch.notice}
        <DesktopCollectionState
          suppressIllustration={switching || model.choosing || model.chooseFailed}
          assets
          query={model.catalog}
          total={model.catalog.data?.length}
          matches={items.length}
          filtered={Boolean(model.input || kind)}
        />
        {model.catalog.data && (
          <DesktopAssetCollection
            target={focus.target}
            selection={batch.selection}
            refreshing={model.catalog.isFetching || model.catalog.isError}
            key={JSON.stringify([kind, model.query])}
            items={items}
            grouped={kind === ''}
            view={view}
            showMenu={showMenu}
            onOpen={(item) => setOpened({ item, mode: 'preview' })}
          />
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
              locale,
              (mode) => setOpened({ item: menuItem, mode }),
              (action) => setLifecycle({ assetId: menuItem.asset.id, action }),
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
          {...(transcriptionAssetAvailable(opened.item)
            ? {
                onCreate: () => {
                  const target = opened.item;
                  setOpened(null);
                  onCreate(target);
                },
              }
            : {})}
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
    </>
  );
}
