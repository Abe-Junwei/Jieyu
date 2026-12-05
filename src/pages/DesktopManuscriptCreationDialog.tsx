import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { useFormValidationFocus } from '../hooks/ui/useFormValidationFocus';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { ModalPanel } from '../components/ui/ModalPanel';
import { FormField } from '../components/ui/FormField';
import { PanelButton } from '../components/ui/PanelButton';
import { DesktopCreationLanguageField } from '../components/desktop/DesktopCreationLanguageField';
import { DesktopCreationLanguageRegistration } from '../components/desktop/DesktopCreationLanguageRegistration';
import type { CreationRole } from './desktopProjectCreationDraft';
import { useDesktopManuscriptCreationController } from './useDesktopManuscriptCreationController';
import { t, useLocale } from '../i18n';
import '../styles/pages/desktop-project-creation.css';

export function DesktopManuscriptCreationDialog({
  host,
  sessionId,
  projectId,
  onCreated,
  onClose,
  initialMode,
}: {
  host: DesktopReadHost;
  sessionId: string;
  projectId: string;
  onCreated: (id: string, layerId: string) => void;
  onClose: () => void;
  initialMode?: 'none' | 'import';
}) {
  const locale = useLocale();
  const model = useDesktopManuscriptCreationController(
    host,
    sessionId,
    projectId,
    onCreated,
    initialMode,
  );
  const formRoot = useFormValidationFocus(model.validationAttempt);
  const [registration, setRegistration] = useState<CreationRole | null>(null);
  const focusLanguages = useRef<CreationRole | null>(null);
  useEffect(() => {
    if (registration || !focusLanguages.current) return;
    const role = focusLanguages.current;
    focusLanguages.current = null;
    const frame = requestAnimationFrame(() =>
      document
        .querySelector<HTMLInputElement>(`[data-manuscript-role="${role}"] input[role="combobox"]`)
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [registration]);
  const layerHost = useMemo(
    () => ({
      ...host,
      searchCreationLanguages: async () => ({ entries: [], total: 0, next: null }),
    }),
    [host],
  );
  const disabled = model.busy || model.unknown;
  return (
    <>
      <ModalPanel
        containerRef={formRoot}
        isOpen={registration === null}
        onClose={() => {
          if (!disabled) onClose();
        }}
        closeDisabled={disabled}
        title={t(locale, 'app.workspace.new')}
        closeLabel={t(locale, 'app.dashboard.close')}
        className="desktop-creation-dialog"
        titleClassName="creation-dialog-title"
        headerClassName="creation-dialog-header"
        bodyClassName="creation-dialog-body"
        footerClassName="creation-dialog-footer"
        footer={
          <>
            <PanelButton variant="ghost" disabled={disabled} onClick={onClose}>
              {t(locale, 'app.dashboard.cancel')}
            </PanelButton>
            <PanelButton
              variant="primary"
              disabled={model.busy || model.failed}
              onClick={() => void (model.unknown ? model.check() : model.submit())}
            >
              {t(locale, model.unknown ? 'app.metadata.check' : 'app.manuscript.create')}
            </PanelButton>
          </>
        }
      >
        {model.failed ? (
          <>
            <p role="alert">{t(locale, 'app.workspace.loadFailed')}</p>
            <PanelButton onClick={() => void model.load()}>
              {t(locale, 'app.dashboard.retry')}
            </PanelButton>
          </>
        ) : model.busy && model.catalog.length === 0 ? (
          <p role="status">{t(locale, 'app.workspace.loading')}</p>
        ) : (
          <>
            <FormField label={t(locale, 'app.manuscript.name')} htmlFor="manuscript-name">
              <input
                aria-invalid={model.validationAttempt > 0 && !model.name.trim()}
                id="manuscript-name"
                autoFocus
                value={model.name}
                disabled={disabled}
                onChange={(event) => model.setName(event.target.value)}
              />
            </FormField>
            <fieldset className="manuscript-recording">
              <legend>{t(locale, 'app.metadata.recording')}</legend>
              <div>
                {(['existing', 'import', 'none'] as const).map((mode) => (
                  <label key={mode}>
                    <input
                      type="radio"
                      name="manuscript-recording"
                      checked={model.mode === mode}
                      disabled={disabled}
                      onChange={() => {
                        model.setMode(mode);
                        model.setMediaId('');
                      }}
                    />
                    {t(locale, `app.manuscript.${mode}`)}
                  </label>
                ))}
              </div>
              {model.mode === 'existing' && (
                <select
                  aria-invalid={model.validationAttempt > 0 && model.mediaId === ''}
                  aria-label={t(locale, 'app.manuscript.chooseRecording')}
                  value={model.mediaId}
                  disabled={disabled}
                  onChange={(event) => model.setMediaId(event.target.value)}
                >
                  <option value="">{t(locale, 'app.manuscript.chooseRecording')}</option>
                  {model.media.map((entry) => (
                    <option key={entry.id} value={entry.id}>
                      {entry.filename}
                    </option>
                  ))}
                </select>
              )}
              {model.mode === 'import' && (
                <>
                  <PanelButton disabled={disabled} onClick={() => void model.importRecording()}>
                    {t(locale, 'app.manuscript.chooseFile')}
                  </PanelButton>
                  {model.mediaId !== '' && (
                    <p>{model.media.find((entry) => entry.id === model.mediaId)?.filename}</p>
                  )}
                </>
              )}
              <p className="creation-hint">{t(locale, 'app.manuscript.importHint')}</p>
            </fieldset>
            {(['object', 'working'] as const).map((role) => (
              <div key={role} data-manuscript-role={role}>
                <DesktopCreationLanguageField
                  host={host}
                  label={t(locale, `app.creation.${role}`)}
                  selected={model.lists[role]}
                  local={model.catalog}
                  disabled={disabled}
                  invalid={model.validationAttempt > 0 && model.lists[role].length === 0}
                  onChange={(next) => {
                    model.setLists((previous) => ({ ...previous, [role]: next }));
                    if (role === 'object')
                      model.changeMembers(
                        model.members.filter((member) =>
                          next.some((entry) => entry.language.draftId === member.language.draftId),
                        ),
                      );
                  }}
                  onRegister={() => {
                    focusLanguages.current = role;
                    setRegistration(role);
                  }}
                />
              </div>
            ))}
            <DesktopCustomFields
              host={host}
              sessionId={sessionId}
              definitions={model.manuscriptDefinitions}
              values={model.fieldValues}
              onChange={model.setFieldValues}
              disabled={disabled}
              validationAttempt={model.validationAttempt}
            />
            <FormField
              label={t(locale, 'app.manuscript.layerName')}
              htmlFor="manuscript-layer-name"
            >
              <input
                aria-invalid={model.validationAttempt > 0 && !model.layerName.trim()}
                id="manuscript-layer-name"
                value={model.layerName}
                disabled={disabled}
                onChange={(event) => model.setLayerName(event.target.value)}
              />
            </FormField>
            <DesktopCreationLanguageField
              host={layerHost}
              invalid={model.validationAttempt > 0 && model.members.length === 0}
              label={t(locale, 'app.manuscript.members')}
              selected={model.members}
              local={model.lists.object.map((entry) => entry.language)}
              disabled={disabled}
              onChange={model.changeMembers}
            />
            <FormField label={t(locale, 'app.manuscript.default')} htmlFor="manuscript-default">
              <select
                aria-invalid={model.validationAttempt > 0 && !model.defaultLanguage}
                id="manuscript-default"
                value={model.defaultLanguage}
                disabled={disabled}
                onChange={(event) => model.setDefaultLanguage(event.target.value)}
              >
                <option value="">{t(locale, 'app.manuscript.chooseDefault')}</option>
                {model.members.map((entry) => (
                  <option key={entry.language.draftId} value={entry.language.draftId}>
                    {entry.language.label}
                  </option>
                ))}
              </select>
              <span className="creation-hint">{t(locale, 'app.manuscript.defaultHint')}</span>
            </FormField>
            <DesktopCustomFields
              host={host}
              sessionId={sessionId}
              definitions={model.layerDefinitions}
              values={model.layerFieldValues}
              onChange={model.setLayerFieldValues}
              disabled={disabled}
              validationAttempt={model.validationAttempt}
            />
            {model.busy && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
            {model.unknown && <p role="status">{t(locale, 'app.metadata.unknown')}</p>}
          </>
        )}
      </ModalPanel>
      {registration && (
        <DesktopCreationLanguageRegistration
          onClose={() => setRegistration(null)}
          onSave={(language) => {
            const known =
              model.catalog.find(
                (entry) =>
                  entry.draftId === language.draftId ||
                  (entry.iso6393 !== null && entry.iso6393 === language.iso6393),
              ) ?? language;
            model.setLists((previous) => ({
              ...previous,
              [registration]: previous[registration].some(
                (entry) => entry.language.draftId === known.draftId,
              )
                ? previous[registration]
                : [...previous[registration], { language: known, orthographyId: null }],
            }));
            setRegistration(null);
          }}
        />
      )}
    </>
  );
}
