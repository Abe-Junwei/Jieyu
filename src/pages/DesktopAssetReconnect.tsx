import { SaveOutcomeToast } from '../components/desktop/SaveOutcomeToast';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { t, useLocale } from '../i18n';
import { assetDialogClasses } from './DesktopAssetPreview';
import {
  useDesktopAssetFormController,
  type AssetFormSource,
} from './useDesktopAssetFormController';

export function DesktopAssetReconnect({
  host,
  sessionId,
  source,
  onClose,
}: {
  host: DesktopReadHost;
  sessionId: string;
  source: Extract<AssetFormSource, { kind: 'reconnect' }>;
  onClose: () => void;
}) {
  const locale = useLocale();
  const model = useDesktopAssetFormController(host, sessionId, source, onClose);
  return (
    <ModalPanel
      hideCloseButton={!model.leaving}
      {...assetDialogClasses}
      isOpen
      onClose={model.close}
      closeDisabled={model.busy || model.unknown}
      closeLabel={t(locale, 'app.dashboard.close')}
      title={t(locale, 'app.assets.reconnect')}
      footer={
        <>
          <PanelButton
            disabled={model.busy || model.unknown}
            onClick={model.leaving ? model.discard : model.close}
          >
            {t(locale, model.leaving ? 'app.metadata.discard' : 'app.dashboard.cancel')}
          </PanelButton>
          {model.leaving && (
            <PanelButton onClick={model.stay}>{t(locale, 'app.metadata.stay')}</PanelButton>
          )}
          <PanelButton
            variant="primary"
            disabled={model.busy || !model.snapshot}
            onClick={() => void (model.unknown ? model.check() : model.save())}
          >
            {t(locale, model.unknown ? 'app.metadata.check' : 'app.assets.reconnect')}
          </PanelButton>
        </>
      }
    >
      <p className="dashboard-info-name">{model.snapshot?.asset.display_name}</p>
      <p>{source.candidate.filename}</p>
      <p>{t(locale, 'app.assets.reconnectHint')}</p>
      {model.busy && <p role="status">{t(locale, 'app.assets.checking')}</p>}
      {model.unknown && <SaveOutcomeToast />}
      {model.failed && <p role="alert">{t(locale, 'app.assets.reconnectFailed')}</p>}
      {(model.loadFailed || model.failed) && (
        <PanelButton variant="subtle" icon="RotateCcw" onClick={() => void model.load()}>
          {t(locale, 'app.dashboard.retry')}
        </PanelButton>
      )}
    </ModalPanel>
  );
}
