import { PanelFeedback } from '../components/ui/PanelFeedback';
import { useEffect, useState, type ReactNode } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { DesktopAssetForm } from './DesktopAssetForm';
import { DesktopAssetPreview, assetDialogClasses } from './DesktopAssetPreview';
import { DesktopAssetChecking } from './DesktopAssetChecking';
import { useDesktopProjectAssetsController } from './useDesktopProjectAssetsController';
import { transcriptionAssetAvailable, assetListSummary } from './desktopAssetDisplay';
import { t, useLocale } from '../i18n';
import '../styles/pages/desktop-media-picker.css';

export function DesktopMediaPicker(props: {
  host: DesktopReadHost;
  sessionId: string;
  selectedId: string | null;
  onSelect: (item: AssetCatalogItem) => void;
  onConfirm: () => void;
  onClose: () => void;
  busy: boolean;
  frozen: boolean;
  canConfirm: boolean;
  error: string;
  title?: string;
  confirmLabel?: string;
  children?: ReactNode;
  excludedAssetId?: string;
  /** Existing-source chooser hides the second import prompt. */
  allowImport?: boolean;
  requireAudio?: boolean;
}) {
  const locale = useLocale();
  const { onSelect, requireAudio } = props;
  const model = useDesktopProjectAssetsController(props.host, props.sessionId);
  const [limit, setLimit] = useState(100);
  const [preview, setPreview] = useState<AssetCatalogItem | null>(null);
  const [imported, setImported] = useState<string | null>(null);
  useEffect(() => {
    const item = model.catalog.data?.find((row) => row.asset.id === imported);
    if (!item) return;
    if (
      transcriptionAssetAvailable(item) &&
      (!requireAudio || item.asset.media_qualification_status === 'ready')
    )
      onSelect(item);
    setImported(null);
  }, [imported, model.catalog.data, onSelect, requireAudio]);
  const allowImport = props.allowImport !== false;
  const disabled = props.busy || props.frozen;
  const items = model.items.filter(
    (item) =>
      transcriptionAssetAvailable(item) &&
      (!requireAudio || item.asset.media_qualification_status === 'ready') &&
      item.asset.id !== props.excludedAssetId,
  );
  return (
    <>
      <ModalPanel
        hideCloseButton
        {...assetDialogClasses}
        className="desktop-creation-dialog desktop-media-picker"
        isOpen={!model.candidate && !model.choosing && !preview}
        title={props.title ?? t(locale, 'app.material.choose')}
        closeLabel={t(locale, 'app.dashboard.close')}
        closeDisabled={disabled}
        onClose={props.onClose}
        footer={
          <>
            <PanelButton variant="ghost" disabled={disabled} onClick={props.onClose}>
              {t(locale, 'app.dashboard.cancel')}
            </PanelButton>
            <PanelButton
              variant="primary"
              disabled={props.busy || !props.canConfirm}
              onClick={props.onConfirm}
            >
              {props.confirmLabel ?? t(locale, 'app.material.use')}
            </PanelButton>
          </>
        }
      >
        {props.children ?? <p>{t(locale, 'app.material.availableHint')}</p>}
        <input
          className="input"
          type="search"
          autoFocus
          aria-label={t(locale, 'app.assets.search')}
          placeholder={t(locale, 'app.assets.search')}
          value={model.input}
          disabled={disabled}
          onCompositionStart={model.startComposition}
          onCompositionEnd={(event) => {
            setLimit(100);
            model.endComposition(event.currentTarget.value);
          }}
          onChange={(event) => {
            setLimit(100);
            model.changeSearch(event.target.value);
          }}
        />
        <div
          className="desktop-media-options"
          role="radiogroup"
          aria-label={t(locale, 'app.material.choose')}
        >
          {items.slice(0, limit).map((item, index) => (
            <div
              className="desktop-media-option"
              key={item.asset.id}
              data-selected={props.selectedId === item.asset.id}
            >
              <label className="panel-radio">
                <input
                  type="radio"
                  name="transcription-asset"
                  value={item.asset.id}
                  checked={props.selectedId === item.asset.id}
                  disabled={disabled}
                  onChange={() => props.onSelect(item)}
                />
                <span>
                  <strong>{item.asset.display_name}</strong>
                  <span>{assetListSummary(item.content, locale)}</span>
                </span>
              </label>
              <PanelButton
                variant="subtle"
                size="compact"
                aria-label={
                  items.length > 1
                    ? `${t(locale, 'app.material.listen')} · ${t(locale, 'app.workspace.assets')} ${index + 1}`
                    : undefined
                }
                disabled={disabled}
                onClick={() => setPreview(item)}
              >
                {t(locale, 'app.material.listen')}
              </PanelButton>
            </div>
          ))}
        </div>
        {items.length > limit && (
          <PanelButton variant="subtle" disabled={disabled} onClick={() => setLimit(limit + 100)}>
            {t(locale, 'app.assets.showMore')}
          </PanelButton>
        )}
        {model.catalog.isFetching && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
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
        {!model.catalog.isError && !model.catalog.isFetching && !items.length && (
          <p>{t(locale, 'app.material.noAvailable')}</p>
        )}
        {allowImport && (
          <>
            <p className="creation-hint">{t(locale, 'app.material.importHint')}</p>
            <PanelButton
              variant="subtle"
              disabled={disabled || !props.host.chooseProjectAsset}
              onClick={() => void model.choose()}
            >
              {t(locale, 'app.assets.import')}
            </PanelButton>
          </>
        )}
        {allowImport && model.chooseFailed && (
          <PanelFeedback level="error" role="alert">
            {t(locale, 'app.assets.chooseFailed')}
          </PanelFeedback>
        )}
        {props.error && (
          <PanelFeedback level="error" role="alert">
            {props.error}
          </PanelFeedback>
        )}
      </ModalPanel>
      {model.choosing && <DesktopAssetChecking onCancel={model.cancelChoose} />}
      {model.candidate && (
        <DesktopAssetForm
          host={props.host}
          sessionId={props.sessionId}
          source={{ kind: 'import', candidate: model.candidate }}
          onClose={model.closeImport}
          onSaved={(snapshot) => {
            setImported(snapshot.asset.id);
            void model.catalog.refetch();
          }}
        />
      )}
      {preview && (
        <DesktopAssetPreview
          host={props.host}
          sessionId={props.sessionId}
          item={preview}
          onClose={() => setPreview(null)}
          onInfo={() => setPreview(null)}
        />
      )}
    </>
  );
}
