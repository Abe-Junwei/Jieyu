import { FormField } from '../components/ui/FormField';
import { useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { t, type Locale } from '../i18n';
import type { UnitRecord, UnitRecordUpdate } from '../app/desktopProjectReadPageAccess';

export function DesktopUnitRecordDialog({
  locale,
  baseline,
  onClose,
  busy,
  pending,
  error,
  onSubmit,
}: {
  locale: Locale;
  baseline: UnitRecord;
  onClose: () => void;
  busy: boolean;
  pending: boolean;
  error: boolean;
  onSubmit: (patch: UnitRecordUpdate['patch']) => void;
}) {
  const [draft, setDraft] = useState(baseline);
  const empty = (text: string) => (text.trim() === '' ? null : text);
  return (
    <ModalPanel
      hideCloseButton
      isOpen
      title={t(locale, 'app.desktopTranscription.unitRecord')}
      onClose={onClose}
      closeDisabled={busy || pending}
      className="desktop-tx-orthography-dialog"
      bodyClassName="desktop-tx-orthography-form desktop-tx-record-form"
      footer={
        <>
          <PanelButton onClick={onClose} disabled={busy || pending}>
            {t(locale, 'app.desktopTranscription.cancel')}
          </PanelButton>
          <PanelButton
            variant="primary"
            onClick={() => {
              onSubmit({ addressee: draft.addressee });
            }}
            disabled={busy}
          >
            {t(
              locale,
              pending
                ? 'app.desktopTranscription.checkRecordSave'
                : 'app.desktopTranscription.saveRecord',
            )}
          </PanelButton>
        </>
      }
    >
      <fieldset disabled={busy || pending}>
        <legend>{t(locale, 'app.desktopTranscription.recordWholeSegment')}</legend>
        <FormField label={t(locale, 'workspace.annotation.addressee')}>
          <input
            value={draft.addressee ?? ''}
            onChange={(e) => setDraft({ ...draft, addressee: empty(e.target.value) })}
          />
        </FormField>
      </fieldset>
      {error || pending ? (
        <p role="status">
          {t(
            locale,
            pending
              ? 'app.desktopTranscription.recordSaveUnknown'
              : 'app.desktopTranscription.layerActionFailed',
          )}
        </p>
      ) : null}
    </ModalPanel>
  );
}
