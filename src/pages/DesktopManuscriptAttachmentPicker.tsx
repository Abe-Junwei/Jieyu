import { PanelFeedback } from '../components/ui/PanelFeedback';
import { useState, type ReactNode } from 'react';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { ModalPanel } from '../components/ui/ModalPanel';
import { assetDialogClasses } from './DesktopAssetPreview';
import { PanelButton } from '../components/ui/PanelButton';
import { DesktopAssetForm } from './DesktopAssetForm';
import { DesktopAssetChecking } from './DesktopAssetChecking';
import { useDesktopProjectAssetsController } from './useDesktopProjectAssetsController';
import { assetListSummary } from './desktopAssetDisplay';
import { t, useLocale } from '../i18n';

export function DesktopManuscriptAttachmentPicker(props: {
  host: DesktopReadHost;
  sessionId: string;
  manuscriptId: string;
  attachedIds: string[];
  selected: AssetCatalogItem | null;
  disabled: boolean;
  onSelect: (item: AssetCatalogItem) => void;
  onPreview: (item: AssetCatalogItem) => void;
  onImported: () => void;
  title: string;
  previewing: boolean;
  onClose: () => void;
  footer: ReactNode;
  feedback: ReactNode;
}) {
  const locale = useLocale();
  const model = useDesktopProjectAssetsController(props.host, props.sessionId);
  const [limit, setLimit] = useState(100);
  return (
    <>
      <ModalPanel
        hideCloseButton
        {...assetDialogClasses}
        className="desktop-creation-dialog desktop-media-picker desktop-manuscript-attachments"
        isOpen={!model.candidate && !model.choosing && !props.previewing}
        onClose={props.onClose}
        closeDisabled={props.disabled}
        closeLabel={t(locale, 'app.dashboard.close')}
        title={t(locale, 'app.attachments.addTitle')}
        footer={props.footer}
      >
        <strong>{props.title}</strong>
        <p className="creation-hint">{t(locale, 'app.attachments.allTypes')}</p>
        <input
          className="input"
          type="search"
          autoFocus
          aria-label={t(locale, 'app.assets.search')}
          placeholder={t(locale, 'app.assets.search')}
          value={model.input}
          disabled={props.disabled}
          onChange={(event) => model.changeSearch(event.target.value)}
          onCompositionStart={model.startComposition}
          onCompositionEnd={(event) => model.endComposition(event.currentTarget.value)}
        />
        <div
          className="desktop-media-options"
          role="radiogroup"
          aria-label={t(locale, 'app.attachments.addTitle')}
        >
          {model.items.slice(0, limit).map((item, index) => {
            const attached = props.attachedIds.includes(item.asset.id);
            return (
              <div
                className="desktop-media-option"
                key={item.asset.id}
                data-selected={props.selected?.asset.id === item.asset.id}
              >
                <label className="panel-radio">
                  <input
                    type="radio"
                    name="manuscript-attachment"
                    checked={props.selected?.asset.id === item.asset.id}
                    disabled={props.disabled || attached || item.content.status !== 'present'}
                    onChange={() => props.onSelect(item)}
                  />
                  <span>
                    <strong>{item.asset.display_name}</strong>
                    <span>
                      {assetListSummary(item.content, locale)}
                      {attached && ` · ${t(locale, 'app.attachments.alreadyAdded')}`}
                      {item.content.status !== 'present' &&
                        ` · ${t(locale, `app.assets.status.${item.content.status}`)}`}
                    </span>
                  </span>
                </label>
                <PanelButton
                  variant="subtle"
                  size="compact"
                  aria-label={
                    model.items.length > 1
                      ? `${t(locale, 'app.assets.preview')} · ${t(locale, 'app.workspace.assets')} ${index + 1}`
                      : undefined
                  }
                  disabled={props.disabled}
                  onClick={() => props.onPreview(item)}
                >
                  {t(locale, 'app.assets.preview')}
                </PanelButton>
              </div>
            );
          })}
        </div>
        {model.items.length > limit && (
          <PanelButton variant="subtle" onClick={() => setLimit(limit + 100)}>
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
        {!model.catalog.isError && !model.catalog.isFetching && !model.items.length && (
          <p role="status">
            {t(locale, model.catalog.data?.length ? 'app.assets.noResults' : 'app.assets.empty')}
          </p>
        )}
        <PanelButton
          variant="subtle"
          disabled={props.disabled || model.choosing || !props.host.chooseProjectAsset}
          onClick={() => void model.choose()}
        >
          {t(locale, 'app.assets.import')}
        </PanelButton>
        {model.chooseFailed && <p role="alert">{t(locale, 'app.assets.chooseFailed')}</p>}
        {props.feedback}
      </ModalPanel>
      {model.choosing && <DesktopAssetChecking onCancel={model.cancelChoose} />}
      {model.candidate && (
        <DesktopAssetForm
          host={props.host}
          sessionId={props.sessionId}
          hideAssociationInformation
          source={{
            kind: 'import',
            candidate: model.candidate,
            association: {
              target: { kind: 'manuscript', id: props.manuscriptId },
              information: { purposeNote: null, additionalRestriction: null },
            },
          }}
          onClose={model.closeImport}
          onSaved={props.onImported}
        />
      )}
    </>
  );
}
