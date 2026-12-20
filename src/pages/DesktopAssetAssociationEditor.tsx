import { SaveOutcomeToast } from '../components/desktop/SaveOutcomeToast';
import { DesktopAssetTargetPicker } from './DesktopAssetTargetPicker';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, tf, useLocale } from '../i18n';
import { assetDialogClasses } from './DesktopAssetPreview';
import { useDesktopAssetAssociationController } from './useDesktopAssetAssociationController';
import { useDesktopAssetTargetsController } from './useDesktopAssetTargetsController';
import { sameAssetTarget, type AssociationSource } from './desktopAssetAssociationDraft';
import { assetTargetLabel } from './desktopAssetAssociationDisplay';
export function DesktopAssetAssociationEditor({
  host,
  sessionId,
  assetId,
  source,
  onClose,
  fixedTarget,
}: {
  host: DesktopReadHost;
  sessionId: string;
  assetId: string;
  source: AssociationSource;
  onClose: () => void;
  fixedTarget?: import('../app/desktopProjectReadPageAccess').AssetTargetView;
}) {
  const locale = useLocale();
  const targets = useDesktopAssetTargetsController(
    host,
    sessionId,
    source.kind === 'create' && !fixedTarget,
  );
  const selected = fixedTarget ?? targets.selected;
  const model = useDesktopAssetAssociationController(
    host,
    sessionId,
    assetId,
    source,
    onClose,
    selected !== null,
  );
  const disabled = model.busy || model.unknown || model.conflict;
  const existing =
    source.kind === 'create' &&
    selected &&
    model.uses?.snapshot.links.some((link) => sameAssetTarget(link, selected.target));
  const missing = source.kind !== 'create' && model.uses && !model.link;
  const title =
    source.kind === 'unlink'
      ? 'app.assets.unlinkTitle'
      : source.kind === 'edit'
        ? 'app.assets.editAssociation'
        : 'app.assets.associate';
  const saveKey =
    source.kind === 'unlink'
      ? 'app.assets.unlink'
      : source.kind === 'edit'
        ? 'app.metadata.save'
        : 'app.assets.createAssociation';
  const location = model.link
    ? model.uses?.entries.find((entry) => entry.link?.id === model.link!.id)?.location
    : null;
  return (
    <>
      <ModalPanel
        hideCloseButton
        {...assetDialogClasses}
        isOpen={!model.leaving}
        onClose={model.close}
        closeDisabled={model.busy || model.unknown}
        closeLabel={t(locale, 'app.dashboard.close')}
        title={t(locale, title)}
        footer={
          <>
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
                model.busy ||
                !model.uses ||
                model.conflict ||
                Boolean(missing) ||
                Boolean(existing) ||
                (!model.unknown && source.kind === 'create' && !selected)
              }
              onClick={() => void (model.unknown ? model.check() : model.save(selected))}
            >
              {t(locale, model.unknown ? 'app.metadata.check' : saveKey)}
            </PanelButton>
          </>
        }
      >
        {model.busy && !model.uses && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
        {model.uses && (
          <>
            <p className="dashboard-info-name">{model.uses.snapshot.asset.display_name}</p>
            {source.kind === 'create' && !fixedTarget && (
              <>
                <DesktopAssetTargetPicker
                  targets={targets}
                  snapshot={model.uses.snapshot}
                  disabled={disabled}
                />
              </>
            )}
            {fixedTarget && <p>{assetTargetLabel(fixedTarget, locale)}</p>}
            {location && (
              <p>
                {t(locale, `app.assets.target.${location.target.kind}`)} ·{' '}
                {assetTargetLabel(location, locale)}
              </p>
            )}
            {source.kind === 'unlink' ? (
              <p>{t(locale, 'app.assets.unlinkKept')}</p>
            ) : (
              <>
                <p className="dashboard-info-note">
                  {tf(locale, 'app.assets.rights', {
                    license:
                      model.uses.snapshot.asset.license_text ?? t(locale, 'app.assets.notDeclared'),
                    access:
                      model.uses.snapshot.asset.access_text ?? t(locale, 'app.assets.notDeclared'),
                  })}
                </p>
                <FormField label={t(locale, 'app.assets.purposeNote')} htmlFor="asset-purpose">
                  <input
                    id="asset-purpose"
                    disabled={disabled}
                    value={model.purpose}
                    onChange={(event) => model.setPurpose(event.target.value)}
                  />
                </FormField>
                <FormField
                  label={t(locale, 'app.assets.additionalRestriction')}
                  htmlFor="asset-restriction"
                >
                  <input
                    id="asset-restriction"
                    disabled={disabled}
                    value={model.restriction}
                    onChange={(event) => model.setRestriction(event.target.value)}
                  />
                </FormField>
                <p className="dashboard-info-note">{t(locale, 'app.assets.restrictionHint')}</p>
              </>
            )}
          </>
        )}
        {missing && <p role="alert">{t(locale, 'app.assets.linkMissing')}</p>}
        {model.failed && (
          <p role="alert">
            {t(locale, model.uses ? 'app.assets.saveFailed' : 'app.workspace.loadFailed')}
          </p>
        )}
        {model.failed && !model.uses && (
          <PanelButton variant="subtle" icon="RotateCcw" onClick={() => void model.load()}>
            {t(locale, 'app.dashboard.retry')}
          </PanelButton>
        )}
        {model.unknown && <SaveOutcomeToast />}
        {model.conflict && (
          <div role="alert">
            <p>{t(locale, 'app.assets.conflict')}</p>
            <PanelButton variant="subtle" onClick={() => void model.load()}>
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
          title={t(locale, 'app.metadata.leave')}
          closeLabel={t(locale, 'app.dashboard.close')}
          footer={
            <>
              <PanelButton onClick={model.stay}>{t(locale, 'app.metadata.stay')}</PanelButton>
              <PanelButton onClick={model.discard}>{t(locale, 'app.metadata.discard')}</PanelButton>
              <PanelButton
                variant="primary"
                disabled={model.conflict || (source.kind === 'create' && !selected)}
                onClick={() => void model.save(selected)}
              >
                {t(locale, saveKey)}
              </PanelButton>
            </>
          }
        >
          <p>{model.uses?.snapshot.asset.display_name}</p>
        </ModalPanel>
      )}
    </>
  );
}
