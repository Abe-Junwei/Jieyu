import { useState } from 'react';
import { newCatalogUuid as uuid } from '../../services/projectCatalogScope';
import { ModalPanel } from '../ui/ModalPanel';
import { FormField } from '../ui/FormField';
import { PanelButton } from '../ui/PanelButton';
import { t, useLocale, type DictKey } from '../../i18n';
import type { CreationCatalogLanguage } from '../../desktop/creationCatalogTypes';
export function DesktopCreationLanguageRegistration({
  onClose,
  onSave,
  title = 'app.creation.registerTitle',
}: {
  onClose: () => void;
  onSave: (language: CreationCatalogLanguage) => void;
  title?: DictKey;
}) {
  const locale = useLocale();
  const [attempted, setAttempted] = useState(false);
  const [name, setName] = useState('');
  const [iso, setIso] = useState('');
  const nameInvalid = attempted && !name.trim();
  const isoInvalid = attempted && !!iso.trim() && !/^[a-z]{3}$/i.test(iso.trim());
  const save = () => {
    const label = name.trim().normalize('NFC');
    const code = iso.trim().toLowerCase();
    if (!label || (code && !/^[a-z]{3}$/.test(code))) {
      setAttempted(true);
      return;
    }
    onSave({
      draftId: code ? `catalog:${code}` : uuid(),
      label,
      english: label,
      iso6393: code || null,
      orthographies: [],
      definition: {
        name: { und: label },
        ...(code ? { iso6393: code } : {}),
        sourceType: 'user-custom',
      },
    });
  };
  return (
    <ModalPanel
      isOpen
      onClose={onClose}
      title={t(locale, title)}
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
          <PanelButton variant="primary" onClick={save}>
            {t(locale, title)}
          </PanelButton>
        </>
      }
    >
      <FormField
        label={t(locale, 'app.creation.languageName')}
        htmlFor="creation-language-name"
        error={
          nameInvalid ? (
            <span id="creation-language-name-error" role="alert">
              {t(locale, 'app.creation.registerNameRequired')}
            </span>
          ) : undefined
        }
      >
        <input
          id="creation-language-name"
          aria-invalid={nameInvalid}
          aria-describedby={nameInvalid ? 'creation-language-name-error' : undefined}
          autoFocus
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </FormField>
      <FormField
        label={t(locale, 'app.creation.iso')}
        htmlFor="creation-language-iso"
        error={
          isoInvalid ? (
            <span id="creation-language-iso-error" role="alert">
              {t(locale, 'app.creation.registerIsoInvalid')}
            </span>
          ) : undefined
        }
      >
        <input
          id="creation-language-iso"
          aria-invalid={isoInvalid}
          aria-describedby={isoInvalid ? 'creation-language-iso-error' : undefined}
          value={iso}
          onChange={(event) => setIso(event.target.value)}
        />
      </FormField>
      <p className="creation-hint">{t(locale, 'app.creation.registerHint')}</p>
    </ModalPanel>
  );
}
