import { SaveOutcomeToast } from '../components/desktop/SaveOutcomeToast';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, useLocale } from '../i18n';
import { assetDialogClasses } from './DesktopAssetPreview';
import {
  useDesktopAssetLifecycleController,
  type AssetLifecycleAction,
} from './useDesktopAssetLifecycleController';
export function DesktopAssetLifecycleDialog({
  host,
  sessionId,
  assetId,
  action,
  onClose,
  onUses,
}: {
  host: DesktopReadHost;
  sessionId: string;
  assetId: string;
  action: AssetLifecycleAction;
  onClose: () => void;
  onUses: () => void;
}) {
  const locale = useLocale();
  const model = useDesktopAssetLifecycleController(host, sessionId, assetId, action, onClose);
  const asset = model.preview?.snapshot.asset;
  const proofBlocked = action === 'delete' && !!model.preview?.usage.consentAssetIds.length;
  const allowed =
    action === 'delete'
      ? model.preview?.canDelete
      : action === 'purge'
        ? model.purge?.canPurge
        : asset?.deleted_at !== null;
  return (
    <ModalPanel
      hideCloseButton
      {...assetDialogClasses}
      isOpen
      title={t(locale, `app.assets.life.${action}`)}
      onClose={model.close}
      closeDisabled={model.busy || model.unknown}
      closeLabel={t(locale, 'app.dashboard.close')}
      footer={
        <>
          <PanelButton disabled={model.busy || model.unknown} onClick={model.close}>
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
          <PanelButton
            variant={action === 'delete' || action === 'purge' ? 'danger' : 'primary'}
            disabled={model.busy || model.cleanupUnknown || !asset || (!model.unknown && !allowed)}
            onClick={() => void (model.unknown ? model.check() : model.save())}
          >
            {t(
              locale,
              model.unknown
                ? 'app.metadata.check'
                : action === 'reminder'
                  ? 'app.assets.acknowledgeReminder'
                  : `app.assets.life.${action}`,
            )}
          </PanelButton>
        </>
      }
    >
      {!asset && model.busy && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
      {asset && (
        <>
          <p>{asset.display_name}</p>
          {!proofBlocked && <p>{t(locale, `app.assets.life.${action}Hint`)}</p>}
          {asset.retain_until && (
            <p>
              {t(locale, 'app.assets.retainUntil')} ·{' '}
              {new Date(asset.retain_until).toLocaleString(locale)}
            </p>
          )}
          {action === 'delete' && !allowed && (
            <>
              <p role="alert">
                {t(
                  locale,
                  proofBlocked ? 'app.assets.blockedProof' : 'app.assets.deleteReferenced',
                )}
              </p>
              <div className="desktop-asset-pagination">
                <PanelButton variant="subtle" onClick={onUses}>
                  {t(locale, 'app.assets.uses')}
                </PanelButton>
              </div>
            </>
          )}
          {model.purge?.blocker && (
            <p role="alert">{t(locale, `app.assets.block.${model.purge.blocker}`)}</p>
          )}
        </>
      )}
      {model.failed && (
        <>
          <p role="alert">{t(locale, 'app.assets.saveFailed')}</p>
          <PanelButton
            variant="subtle"
            disabled={model.busy || model.unknown}
            onClick={() => void model.load()}
          >
            {t(locale, 'app.metadata.latest')}
          </PanelButton>
        </>
      )}
      {model.cleanupUnknown && <p role="alert">{t(locale, 'app.assets.cleanupUnknown')}</p>}
      {model.unknown && <SaveOutcomeToast />}
    </ModalPanel>
  );
}
