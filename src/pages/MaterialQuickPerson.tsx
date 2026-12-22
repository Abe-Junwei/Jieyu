import { useState } from 'react';
import type { CustomFieldDefinition, MaterialEdit } from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { validDesktopFields } from './desktopCustomFieldDraft';
import { t, useLocale } from '../i18n';
import { useFormValidationFocus } from '../hooks/ui/useFormValidationFocus';

export function MaterialQuickPerson({
  initialAlias,
  host,
  sessionId,
  definitions,
  close,
  apply,
}: {
  initialAlias: string;
  host: DesktopReadHost;
  sessionId: string;
  definitions: CustomFieldDefinition[];
  close: () => void;
  apply: (person: MaterialEdit['newPeople'][number]) => void;
}) {
  const locale = useLocale();
  const [alias, setAlias] = useState(initialAlias);
  const [values, change] = useState<Record<string, unknown>>({});
  const [attempt, validate] = useState(0);
  const root = useFormValidationFocus(attempt);
  return (
    <ModalPanel
      isOpen
      hideCloseButton
      className="desktop-creation-dialog"
      titleClassName="creation-dialog-title"
      headerClassName="creation-dialog-header"
      bodyClassName="creation-dialog-body"
      footerClassName="creation-dialog-footer"
      containerRef={root}
      title={t(locale, 'app.participant.create')}
      onClose={close}
      closeLabel={t(locale, 'app.dashboard.close')}
      footer={
        <>
          <PanelButton variant="ghost" onClick={close}>
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
          <PanelButton
            variant="primary"
            onClick={() => {
              if (!validDesktopFields(definitions, values)) return validate((n) => n + 1);
              apply({
                draftId: crypto.randomUUID(),
                pseudonym: alias.trim(),
                fieldValues: values,
                definitionRevisions: Object.fromEntries(definitions.map((d) => [d.id, d.revision])),
              });
            }}
          >
            {t(locale, 'app.material.join')}
          </PanelButton>
        </>
      }
    >
      <label className="dialog-field">
        {t(locale, 'app.material.alias')}
        <input
          autoFocus
          className="input"
          value={alias}
          onChange={(e) => setAlias(e.target.value)}
        />
      </label>
      <p className="material-help">{t(locale, 'app.material.auto')}</p>
      <DesktopCustomFields
        {...{ host, sessionId, definitions, values }}
        onChange={change}
        disabled={false}
        inlineErrors
        validationAttempt={attempt}
      />
    </ModalPanel>
  );
}
