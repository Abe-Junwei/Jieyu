import { useState } from 'react';
import type {
  CustomFieldDefinition,
  MaterialEdit,
  ParticipantRow,
} from '../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { MaterialPersonPicker } from './MaterialPersonPicker';
import { FormField } from '../components/ui/FormField';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { validDesktopFields } from './desktopCustomFieldDraft';
import { t, useLocale } from '../i18n';
import { useFormValidationFocus } from '../hooks/ui/useFormValidationFocus';

export function MaterialQuickPerson({
  people,
  choose,
  host,
  sessionId,
  definitions,
  close,
  apply,
}: {
  people: ParticipantRow[];
  choose: (id: string) => void;
  host: DesktopReadHost;
  sessionId: string;
  definitions: CustomFieldDefinition[];
  close: () => void;
  apply: (person: MaterialEdit['newPeople'][number]) => void;
}) {
  const locale = useLocale();
  const [name, setName] = useState('');
  const [alias, setAlias] = useState('');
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
      bodyClassName="creation-dialog-body form-layout-container"
      footerClassName="creation-dialog-footer"
      containerRef={root}
      title={t(locale, 'app.material.addPerson')}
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
                name: name.trim(),
                pseudonym: alias.trim(),
                fieldValues: values,
                definitionRevisions: Object.fromEntries(definitions.map((d) => [d.id, d.revision])),
              });
            }}
          >
            {t(locale, 'app.participant.create')}
          </PanelButton>
        </>
      }
    >
      <MaterialPersonPicker people={people} choose={choose} />
      <div className="form-grid">
        <FormField label={t(locale, 'app.material.name')} span="half">
          <input
            className="input"
            autoComplete="off"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </FormField>
        <FormField label={t(locale, 'app.material.alias')} span="half">
          <input
            className="input"
            autoComplete="off"
            value={alias}
            onChange={(e) => setAlias(e.target.value)}
          />
        </FormField>
      </div>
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
