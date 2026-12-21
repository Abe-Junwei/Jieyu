import { useLanguageFilter } from './useLanguageFilter';
import { SaveOutcomeToast } from './SaveOutcomeToast';
import { PanelFeedback } from '../ui/PanelFeedback';
import type { CustomFieldDefinition } from '../../app/desktopProjectReadPageAccess';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import { useFormValidationFocus } from '../../hooks/ui/useFormValidationFocus';
import { ModalPanel } from '../ui/ModalPanel';
import { PanelButton } from '../ui/PanelButton';
import { FormField } from '../ui/FormField';
import { DesktopCustomFields } from './DesktopCustomFields';
import { t, useLocale } from '../../i18n';

export function DesktopLayerCreationDialog({
  host,
  sessionId,
  contentType,
  name,
  onNameChange,
  language,
  onLanguageChange,
  languages,
  names,
  definitions,
  values,
  onValuesChange,
  busy,
  unknown,
  validation,
  error,
  onSubmit,
  onClose,
}: {
  host: Pick<DesktopReadHost, 'desktopCall'>;
  sessionId: string;
  contentType: string;
  name: string;
  onNameChange: (value: string) => void;
  language: string;
  onLanguageChange: (value: string) => void;
  languages: readonly { languageId: string }[];
  names: ReadonlyMap<string, import('./useLanguageFilter').LanguageChoice & { path: string }>;
  definitions: readonly CustomFieldDefinition[];
  values: Record<string, unknown>;
  onValuesChange: (next: Record<string, unknown>) => void;
  busy: boolean;
  unknown: boolean;
  validation: number;
  error: string;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const locale = useLocale();
  const root = useFormValidationFocus(validation);
  const filter = useLanguageFilter(
    [...names.values()].filter(({ id }) => languages.some((row) => row.languageId === id)),
    busy || unknown,
  );
  return (
    <ModalPanel
      hideCloseButton
      isOpen
      containerRef={root}
      onClose={onClose}
      closeDisabled={busy}
      title={t(locale, 'app.customFields.newLayer')}
      closeLabel={t(locale, 'app.dashboard.close')}
      className="desktop-creation-dialog"
      titleClassName="creation-dialog-title"
      headerClassName="creation-dialog-header"
      bodyClassName="creation-dialog-body"
      footerClassName="creation-dialog-footer"
      footer={
        <>
          <PanelButton disabled={busy} onClick={onClose}>
            {t(locale, unknown ? 'app.metadata.closeUnconfirmed' : 'app.dashboard.cancel')}
          </PanelButton>
          <PanelButton variant="primary" disabled={busy} onClick={onSubmit}>
            {t(locale, unknown ? 'app.metadata.check' : 'app.customFields.createLayer')}
          </PanelButton>
        </>
      }
    >
      <FormField label={t(locale, 'app.customFields.layerName')} htmlFor="new-layer-name">
        <input
          id="new-layer-name"
          autoFocus
          value={name}
          disabled={busy || unknown}
          aria-invalid={validation > 0 && !name.trim()}
          onChange={(event) => onNameChange(event.target.value)}
        />
      </FormField>
      {contentType !== 'point' && filter.search}
      {contentType !== 'point' && (
        <FormField label={t(locale, 'app.manuscript.default')} htmlFor="new-layer-language">
          <select
            id="new-layer-language"
            disabled={busy || unknown}
            aria-invalid={validation > 0 && !language}
            value={language}
            onChange={(event) => onLanguageChange(event.target.value)}
          >
            <option value="">{t(locale, 'app.manuscript.chooseDefault')}</option>
            {languages
              .filter((m) => filter.visible(m.languageId, language))
              .map((member) => (
                <option key={member.languageId} value={member.languageId}>
                  {names.get(member.languageId)?.path ?? member.languageId}
                </option>
              ))}
          </select>
        </FormField>
      )}
      <DesktopCustomFields
        host={host}
        sessionId={sessionId}
        definitions={definitions}
        values={values}
        onChange={onValuesChange}
        disabled={busy || unknown}
        validationAttempt={validation}
      />
      {error && (
        <PanelFeedback level="error" role="alert">
          {error}
        </PanelFeedback>
      )}
      {unknown && (
        <>
          <SaveOutcomeToast />
          <p>{t(locale, 'app.metadata.unconfirmedHint')}</p>
        </>
      )}
    </ModalPanel>
  );
}
