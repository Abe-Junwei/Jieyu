import { PanelFeedback } from '../components/ui/PanelFeedback';
import { PanelButton } from '../components/ui/PanelButton';
import { ModalPanel } from '../components/ui/ModalPanel';
import { t, useLocale } from '../i18n';

/** Ask before a navigation or a fold would drop an open recording. */
export function DesktopOralLeaveDialog(props: {
  saving: boolean;
  saveFailed: boolean;
  onSave: () => void;
  onDiscard: () => void;
  onStay: () => void;
}) {
  const locale = useLocale();
  return (
    <ModalPanel
      isOpen
      className="desktop-draft-leave"
      compact
      hideCloseButton
      closeDisabled={props.saving}
      onClose={() => {
        if (!props.saving) props.onStay();
      }}
      title={t(locale, 'app.desktopTranscription.oralLeaveTitle')}
      footer={
        <>
          <PanelButton
            type="button"
            variant="primary"
            disabled={props.saving}
            onClick={props.onSave}
          >
            {t(locale, 'app.desktopTranscription.oralLeaveSave')}
          </PanelButton>
          <PanelButton
            type="button"
            variant="danger"
            disabled={props.saving}
            onClick={props.onDiscard}
          >
            {t(locale, 'app.desktopTranscription.oralLeaveDiscard')}
          </PanelButton>
          <PanelButton type="button" onClick={props.onStay}>
            {t(locale, 'app.desktopTranscription.oralLeaveStay')}
          </PanelButton>
        </>
      }
    >
      {props.saveFailed && (
        <PanelFeedback level="error" role="alert">
          {t(locale, 'app.desktopTranscription.oralSaveFailed')}
        </PanelFeedback>
      )}
    </ModalPanel>
  );
}
