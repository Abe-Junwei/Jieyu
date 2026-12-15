import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { assetDialogClasses } from './DesktopAssetPreview';
import { t, useLocale } from '../i18n';
export function DesktopAssetChecking({ onCancel }: { onCancel: () => void }) {
  const locale = useLocale();
  return (
    <ModalPanel
      hideCloseButton
      {...assetDialogClasses}
      isOpen
      title={t(locale, 'app.assets.importTitle')}
      closeLabel={t(locale, 'app.dashboard.close')}
      onClose={onCancel}
      footer={
        <>
          <PanelButton variant="ghost" onClick={onCancel}>
            {t(locale, 'app.material.cancelCheck')}
          </PanelButton>
          <PanelButton variant="primary" disabled>
            {t(locale, 'app.material.checking')}
          </PanelButton>
        </>
      }
    >
      <p role="status">{t(locale, 'app.material.checking')}</p>
      <p>{t(locale, 'app.material.checkingHint')}</p>
    </ModalPanel>
  );
}
