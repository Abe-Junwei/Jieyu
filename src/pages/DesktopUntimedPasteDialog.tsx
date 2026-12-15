import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { t, tf, type Locale } from '../i18n';
import { splitUntimedParagraphs } from './desktopUntimedParagraphs';
export function DesktopUntimedPasteDialog(props: {
  locale: Locale;
  single?: boolean;
  afterLabel: string;
  saving: boolean;
  frozen: boolean;
  error: string;
  onCancel: () => void;
  onConfirm: (paragraphs: string[]) => void;
}) {
  const [raw, setRaw] = useState('');
  const paragraphs = props.single ? [raw] : splitUntimedParagraphs(raw);
  return (
    <ModalPanel
      hideCloseButton
      isOpen
      closeDisabled={props.saving || props.frozen}
      compact
      className="desktop-tx-orthography-dialog"
      bodyClassName="desktop-tx-orthography-form"
      title={t(
        props.locale,
        props.single ? 'app.desktopTranscription.addUntimed' : 'app.desktopTranscription.pasteText',
      )}
      closeLabel={t(props.locale, 'app.desktopTranscription.cancel')}
      onClose={props.onCancel}
      footer={
        <>
          <PanelButton
            type="button"
            disabled={props.saving || props.frozen}
            onClick={props.onCancel}
          >
            {t(props.locale, 'app.desktopTranscription.cancel')}
          </PanelButton>
          <PanelButton
            type="button"
            variant="primary"
            disabled={props.saving || !paragraphs.length}
            onClick={() => props.onConfirm(paragraphs)}
          >
            {tf(props.locale, 'app.desktopTranscription.pasteCreate', { count: paragraphs.length })}
          </PanelButton>
        </>
      }
    >
      <p>{props.afterLabel}</p>
      <FormField label={t(props.locale, 'app.desktopTranscription.pasteText')}>
        <textarea
          autoFocus
          rows={8}
          value={raw}
          disabled={props.saving || props.frozen}
          onChange={(event) => setRaw(event.target.value)}
        />
      </FormField>
      <p>{t(props.locale, 'app.desktopTranscription.pasteRule')}</p>
      <ol>
        {paragraphs.map((text, i) => (
          <li key={i}>
            <pre>{text}</pre>
          </li>
        ))}
      </ol>
      {props.error ? (
        <p className="panel-feedback panel-feedback--error" role="alert">
          {props.error}
        </p>
      ) : null}
    </ModalPanel>
  );
}
