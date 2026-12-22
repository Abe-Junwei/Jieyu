import { AssetMetadataFields } from './AssetMetadataFields';
import { SaveOutcomeToast } from '../components/desktop/SaveOutcomeToast';
import '../styles/pages/desktop-fieldwork.css';
import { DesktopMediaQualification } from './DesktopMediaQualification';
import { isQualifiedMedia } from '../desktop/mediaQualification';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { useFormValidationFocus } from '../hooks/ui/useFormValidationFocus';
import { FormField } from '../components/ui/FormField';
import type { AssetCatalogItem } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, tf, useLocale } from '../i18n';
import { assetDialogClasses } from './DesktopAssetPreview';
import {
  assetListSummary,
  assetMetadata,
  assetModified,
  assetSize,
  assetTypeGroup,
} from './desktopAssetDisplay';
import {
  useDesktopAssetFormController,
  type AssetFormSource,
} from './useDesktopAssetFormController';

export function DesktopAssetForm({
  host,
  sessionId,
  source,
  item,
  onClose,
  onSaved,
  hideAssociationInformation = false,
  returningToTranscript = false,
}: {
  host: DesktopReadHost;
  sessionId: string;
  source: Exclude<AssetFormSource, { kind: 'reconnect' }>;
  item?: AssetCatalogItem;
  onClose: () => void;
  hideAssociationInformation?: boolean;
  returningToTranscript?: boolean;
  onSaved?: (snapshot: import('../app/desktopProjectReadPageAccess').AssetSnapshot) => void;
}) {
  const locale = useLocale();
  const model = useDesktopAssetFormController(
    host,
    sessionId,
    source,
    onClose,
    onSaved,
    returningToTranscript,
  );
  const original =
    model.captureEnabled && item
      ? [
          item.content.filename,
          t(locale, `app.assets.${assetTypeGroup(item)}`),
          assetListSummary(item.content, locale),
        ]
          .filter(Boolean)
          .join(' · ')
      : '';
  const formRoot = useFormValidationFocus(model.validationAttempt);
  const retained = model.snapshot !== null && model.snapshot.asset.deleted_at !== null;
  const disabled = retained || model.busy || model.unknown || model.conflict !== null;
  const ready = source.kind === 'import' || model.snapshot !== null;
  return (
    <>
      <ModalPanel
        hideCloseButton
        {...assetDialogClasses}
        titleClassName={
          source.kind === 'edit' ? 'form-page-title' : assetDialogClasses.titleClassName
        }
        containerRef={formRoot}
        isOpen={!model.leaving}
        onClose={model.close}
        closeLabel={t(locale, 'app.dashboard.close')}
        closeDisabled={model.busy || model.unknown}
        title={t(locale, source.kind === 'import' ? 'app.assets.importTitle' : 'app.assets.info')}
        footer={
          <>
            {model.captureEnabled && model.snapshot && (
              <time className="metadata-stamp" dateTime={model.snapshot.asset.updated_at}>
                {assetModified(model.snapshot.asset, locale)}
              </time>
            )}
            {model.pendingPeople > 0 && (
              <span className="metadata-stamp" role="status">
                {tf(locale, 'app.directory.pendingCount', { count: model.pendingPeople })}
              </span>
            )}
            <div className="metadata-actions">
              <PanelButton
                variant="ghost"
                onClick={model.close}
                disabled={model.busy || model.unknown}
              >
                {t(locale, 'app.dashboard.cancel')}
              </PanelButton>
              <PanelButton
                variant="primary"
                disabled={
                  !!model.binding ||
                  retained ||
                  (!model.dirty && !model.unknown && model.captureEnabled) ||
                  model.busy ||
                  !ready ||
                  model.conflict !== null
                }
                onClick={() => void (model.unknown ? model.check() : model.save())}
              >
                {t(
                  locale,
                  model.unknown
                    ? 'app.metadata.check'
                    : source.kind === 'import'
                      ? 'app.assets.import'
                      : 'app.metadata.save',
                )}
              </PanelButton>
            </div>
          </>
        }
      >
        {source.kind === 'import' && (
          <>
            <p>
              {source.candidate.filename} · {assetSize(source.candidate.byteSize, locale)}
            </p>
            <p>{t(locale, 'app.assets.originalKept')}</p>
            {source.candidate.mediaQualification && (
              <DesktopMediaQualification live status={source.candidate.mediaQualification.status} />
            )}
            {source.candidate.mediaQualification &&
              !isQualifiedMedia(source.candidate.mediaQualification.status) && (
                <p>{t(locale, 'app.assets.qualification.keep')}</p>
              )}
            {source.candidate.duplicates.length > 0 && (
              <fieldset className="desktop-asset-duplicates" disabled={disabled}>
                <legend>{t(locale, 'app.assets.duplicate')}</legend>
                <p>{t(locale, 'app.assets.duplicateHint')}</p>
                {source.candidate.duplicates.map((asset) => (
                  <label key={asset.id}>
                    <input
                      type="radio"
                      name="asset-choice"
                      checked={model.reuse === asset.id}
                      onChange={() => model.setReuse(asset.id)}
                    />
                    {t(locale, 'app.assets.reuse')} · {asset.display_name}
                  </label>
                ))}
                <label>
                  <input
                    type="radio"
                    name="asset-choice"
                    checked={model.reuse === null}
                    onChange={() => model.setReuse(null)}
                  />
                  {t(locale, 'app.assets.newRecord')}
                </label>
              </fieldset>
            )}
          </>
        )}
        {!model.captureEnabled && item && <p>{assetMetadata(item.content, locale)}</p>}
        {!model.captureEnabled && model.snapshot && (
          <p>{assetModified(model.snapshot.asset, locale)}</p>
        )}
        {model.busy && !ready && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
        {model.loadFailed && (
          <>
            <div className="metadata-source" role="alert">
              <span>{t(locale, 'app.workspace.loadFailed')}</span>
              <PanelButton
                variant="subtle"
                icon="RotateCcw"
                size="compact"
                onClick={() => void model.load()}
              >
                {t(locale, 'app.dashboard.retry')}
              </PanelButton>
            </div>
          </>
        )}
        {ready && model.reuse === null && (
          <AssetMetadataFields {...{ model, host, sessionId, disabled, original }} />
        )}
        {source.kind === 'import' &&
          model.association &&
          !hideAssociationInformation &&
          (['purposeNote', 'additionalRestriction'] as const).map((field) => (
            <FormField
              key={field}
              label={t(locale, `app.assets.${field}`)}
              htmlFor={`import-${field}`}
            >
              <input
                id={`import-${field}`}
                disabled={model.busy || model.unknown}
                value={model.association?.information[field] ?? ''}
                onChange={(event) =>
                  model.setAssociation((current) =>
                    current
                      ? {
                          ...current,
                          information: {
                            ...current.information,
                            [field]: event.target.value.trim() ? event.target.value : null,
                          },
                        }
                      : null,
                  )
                }
              />
            </FormField>
          ))}
        {model.failed && <p role="alert">{model.failed}</p>}
        {model.unknown && <SaveOutcomeToast />}
        {model.conflict && (
          <div role="alert">
            <p>{t(locale, 'app.assets.conflict')}</p>
            <p>{model.conflict.asset.display_name}</p>
            <PanelButton variant="subtle" onClick={model.useLatest}>
              {t(locale, 'app.metadata.latest')}
            </PanelButton>
          </div>
        )}
      </ModalPanel>
      {model.leaving && (
        <ModalPanel
          hideCloseButton
          {...assetDialogClasses}
          isOpen
          onClose={model.stay}
          closeLabel={t(locale, 'app.dashboard.close')}
          title={t(locale, 'app.metadata.leave')}
          footer={
            <>
              <PanelButton onClick={model.stay}>{t(locale, 'app.metadata.stay')}</PanelButton>
              <PanelButton onClick={model.discard}>{t(locale, 'app.metadata.discard')}</PanelButton>
              <PanelButton
                variant="primary"
                disabled={!!model.binding || model.conflict !== null}
                onClick={() => void model.save()}
              >
                {t(locale, 'app.metadata.save')}
              </PanelButton>
            </>
          }
        >
          <p>{model.fields.displayName}</p>
        </ModalPanel>
      )}
    </>
  );
}
