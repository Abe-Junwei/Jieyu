import { PanelFeedback } from '../components/ui/PanelFeedback';
import { IconTipTrigger } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import type { AssetCatalogItem, AssetTargetView } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { featureFlags } from '../ai/config/featureFlags';
import { t, useLocale } from '../i18n';
import { assetDialogClasses, DesktopAssetPreview } from './DesktopAssetPreview';
import { DesktopAssetAssociationEditor } from './DesktopAssetAssociationEditor';
import { DesktopAssetForm } from './DesktopAssetForm';
import { assetTargetLabel } from './desktopAssetAssociationDisplay';
import { useDesktopProjectAssetsController } from './useDesktopProjectAssetsController';

export function DesktopObjectAssets({
  host,
  sessionId,
  target,
  compact = false,
}: {
  host: DesktopReadHost;
  sessionId: string;
  target: AssetTargetView;
  compact?: boolean;
}) {
  const locale = useLocale();
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  if (!featureFlags.desktopProjectAssetsV1Enabled) return null;
  return (
    <>
      {compact ? (
        <IconTipTrigger label={t(locale, 'app.assets.selectExisting')}>
          <button
            className="icon-btn"
            aria-label={t(locale, 'app.assets.selectExisting')}
            onClick={(event) => setTrigger(event.currentTarget)}
          >
            <JieyuIcon name="Paperclip" />
          </button>
        </IconTipTrigger>
      ) : (
        <PanelButton variant="subtle" onClick={(event) => setTrigger(event.currentTarget)}>
          {t(locale, 'app.assets.selectExisting')}
        </PanelButton>
      )}
      {trigger && (
        <ObjectAssetPicker
          {...{ host, sessionId, target }}
          onClose={() => {
            setTrigger(null);
            trigger.focus({ preventScroll: true });
          }}
        />
      )}
    </>
  );
}

export function ObjectAssetPicker({
  host,
  sessionId,
  target,
  onClose,
}: {
  host: DesktopReadHost;
  sessionId: string;
  target: AssetTargetView;
  onClose: () => void;
}) {
  const locale = useLocale();
  const model = useDesktopProjectAssetsController(host, sessionId);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [limit, setLimit] = useState(100);
  const [opened, setOpened] = useState<{ item: AssetCatalogItem; mode: 'info' | 'preview' } | null>(
    null,
  );
  if (opened?.mode === 'info')
    return (
      <DesktopAssetForm
        {...{ host, sessionId }}
        item={opened.item}
        source={{ kind: 'edit', assetId: opened.item.asset.id }}
        onClose={() => setOpened(null)}
      />
    );
  if (opened?.mode === 'preview')
    return (
      <DesktopAssetPreview
        {...{ host, sessionId }}
        item={opened.item}
        onClose={() => setOpened(null)}
        onInfo={() => setOpened({ ...opened, mode: 'info' })}
      />
    );
  if (model.candidate)
    return (
      <DesktopAssetForm
        {...{ host, sessionId, onClose }}
        source={{
          kind: 'import',
          candidate: model.candidate,
          association: {
            target: target.target,
            information: { purposeNote: null, additionalRestriction: null },
          },
        }}
      />
    );
  if (editing && selected)
    return (
      <DesktopAssetAssociationEditor
        {...{ host, sessionId, onClose }}
        assetId={selected}
        source={{ kind: 'create' }}
        fixedTarget={target}
      />
    );
  return (
    <ModalPanel
      hideCloseButton
      {...assetDialogClasses}
      isOpen
      onClose={onClose}
      closeLabel={t(locale, 'app.dashboard.close')}
      title={t(locale, 'app.assets.selectExisting')}
      footer={
        <>
          <PanelButton onClick={onClose}>{t(locale, 'app.dashboard.cancel')}</PanelButton>
          <PanelButton
            disabled={model.choosing || !host.chooseProjectAsset}
            onClick={() => void model.choose()}
          >
            {t(locale, 'app.assets.import')}
          </PanelButton>
          <PanelButton
            variant="primary"
            disabled={
              model.choosing || !selected || !model.items.some((item) => item.asset.id === selected)
            }
            onClick={() => setEditing(true)}
          >
            {t(locale, 'app.assets.createAssociation')}
          </PanelButton>
        </>
      }
    >
      <p>{assetTargetLabel(target, locale)}</p>
      <FormField label={t(locale, 'app.assets.search')} htmlFor="object-asset-search">
        <input
          id="object-asset-search"
          value={model.input}
          onChange={(e) => model.changeSearch(e.target.value)}
          onCompositionStart={model.startComposition}
          onCompositionEnd={(e) => model.endComposition(e.currentTarget.value)}
        />
      </FormField>
      {model.catalog.isError && (
        <>
          <PanelFeedback level="error" role="alert">
            {t(locale, 'app.workspace.loadFailed')}
          </PanelFeedback>
          <PanelButton
            variant="subtle"
            icon="RotateCcw"
            onClick={() => void model.catalog.refetch()}
          >
            {t(locale, 'app.dashboard.retry')}
          </PanelButton>
        </>
      )}
      {model.chooseFailed && <p role="alert">{t(locale, 'app.assets.chooseFailed')}</p>}
      {(model.catalog.isFetching || model.choosing) && (
        <p role="status">{t(locale, 'app.assets.checking')}</p>
      )}
      <ul className="desktop-asset-use-list">
        {model.items.slice(0, limit).map((item, index) => (
          <li key={item.asset.id}>
            <label className="panel-radio">
              <input
                type="radio"
                name="object-asset"
                checked={selected === item.asset.id}
                onChange={() => setSelected(item.asset.id)}
              />
              {item.asset.display_name}
            </label>
            <div className="action-button-group">
              <PanelButton
                variant="subtle"
                size="compact"
                aria-label={
                  model.items.length > 1
                    ? `${t(locale, 'app.assets.preview')} · ${t(locale, 'app.workspace.assets')} ${index + 1}`
                    : undefined
                }
                disabled={model.choosing}
                onClick={() => setOpened({ item, mode: 'preview' })}
              >
                {t(locale, 'app.assets.preview')}
              </PanelButton>
              <PanelButton
                variant="subtle"
                size="compact"
                aria-label={
                  model.items.length > 1
                    ? `${t(locale, 'app.assets.info')} · ${t(locale, 'app.workspace.assets')} ${index + 1}`
                    : undefined
                }
                disabled={model.choosing}
                onClick={() => setOpened({ item, mode: 'info' })}
              >
                {t(locale, 'app.assets.info')}
              </PanelButton>
            </div>
          </li>
        ))}
      </ul>
      {model.items.length > limit && (
        <PanelButton variant="subtle" onClick={() => setLimit(limit + 100)}>
          {t(locale, 'app.assets.showMore')}
        </PanelButton>
      )}
      {!model.catalog.isError && !model.catalog.isFetching && !model.items.length && (
        <p role="status">
          {t(locale, model.catalog.data?.length ? 'app.assets.noResults' : 'app.assets.empty')}
        </p>
      )}
    </ModalPanel>
  );
}
