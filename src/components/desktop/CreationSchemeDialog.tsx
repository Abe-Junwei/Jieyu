import { useState } from 'react';
import type { CreationCatalogLanguage } from '../../desktop/creationCatalogTypes';
import { t, tf, useLocale } from '../../i18n';
import { protectCompositionEnter } from '../../hooks/ui/protectCompositionEnter';
import { ModalPanel } from '../ui/ModalPanel';
import { PanelButton } from '../ui/PanelButton';
import { FormField } from '../ui/FormField';

export function CreationSchemeDialog({
  language,
  onSave,
  onClose,
}: {
  language: CreationCatalogLanguage;
  onSave: (name: string, script: string) => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  const [name, setName] = useState('');
  const [script, setScript] = useState('');
  const label = name.trim().normalize('NFC');
  const duplicate = language.orthographies.some((item) => item.label.normalize('NFC') === label);
  const valid = !!label && !!script.trim() && !duplicate;
  return (
    <ModalPanel
      isOpen
      hideCloseButton
      onClose={onClose}
      title={t(locale, 'app.directory.newScheme')}
      closeLabel={t(locale, 'app.dashboard.close')}
      className="desktop-creation-dialog"
      titleClassName="creation-dialog-title"
      headerClassName="creation-dialog-header"
      bodyClassName="creation-dialog-body"
      footerClassName="creation-dialog-footer"
      footer={
        <>
          <PanelButton variant="ghost" onClick={onClose}>
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
          <PanelButton type="submit" form="creation-scheme" variant="primary" disabled={!valid}>
            {t(locale, 'app.creation.schemeSave')}
          </PanelButton>
        </>
      }
    >
      <form
        id="creation-scheme"
        onKeyDownCapture={protectCompositionEnter}
        onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          onSave(label, script.trim());
          onClose();
        }}
      >
        <p className="creation-hint">
          {tf(locale, 'app.creation.schemeHint', { language: language.label })}
        </p>
        <FormField
          label={t(locale, 'app.creation.schemeName')}
          htmlFor="creation-scheme-name"
          error={
            duplicate ? (
              <span role="alert" id="scheme-duplicate">
                {t(locale, 'app.creation.schemeDuplicate')}
              </span>
            ) : undefined
          }
        >
          <input
            id="creation-scheme-name"
            required
            autoFocus
            value={name}
            aria-invalid={duplicate}
            aria-describedby={duplicate ? 'scheme-duplicate' : undefined}
            onChange={(e) => setName(e.target.value)}
          />
        </FormField>
        <FormField label={t(locale, 'app.creation.schemeScript')} htmlFor="creation-scheme-script">
          <input
            id="creation-scheme-script"
            required
            placeholder="Latn"
            value={script}
            onChange={(e) => setScript(e.target.value)}
          />
        </FormField>
      </form>
    </ModalPanel>
  );
}
