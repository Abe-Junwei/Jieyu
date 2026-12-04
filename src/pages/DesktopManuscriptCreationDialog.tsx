import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { useFormValidationFocus } from '../hooks/ui/useFormValidationFocus';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { ModalPanel } from '../components/ui/ModalPanel';
import { FormField } from '../components/ui/FormField';
import { PanelButton } from '../components/ui/PanelButton';
import { DesktopCreationLanguageField } from '../components/desktop/DesktopCreationLanguageField';
import { DesktopManuscriptLanguages } from '../components/desktop/DesktopManuscriptLanguages';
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
  const [languages, setLanguages] = useState(false);
  const focusLanguages = useRef(false);
  useEffect(() => {
    if (languages || !focusLanguages.current) return;
    focusLanguages.current = false;
    const frame = requestAnimationFrame(() =>
      document.querySelector<HTMLButtonElement>('[data-manuscript-languages]')?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [languages]);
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
        isOpen={!languages}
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
            <div className="creation-languages">
              <span className="creation-label">{t(locale, 'app.manuscript.languages')}</span>
              {(['object', 'working'] as const).map((role) => (
                <p key={role}>
                  {t(
                    locale,
                    `app.workspace.${role === 'object' ? 'objectLanguages' : 'workingLanguages'}`,
                  )}
                  ：{model.lists[role].map((entry) => entry.language.label).join('、')}
                </p>
              ))}
              <PanelButton
                disabled={disabled}
                data-manuscript-languages
                onClick={() => {
                  focusLanguages.current = true;
                  setLanguages(true);
                }}
              >
                {t(locale, 'app.metadata.modifyLanguages')}
              </PanelButton>
            </div>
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
      {languages && (
        <DesktopManuscriptLanguages
          host={host}
          initial={model.lists}
          catalog={model.catalog}
          onClose={() => setLanguages(false)}
          onApply={(next) => {
            model.setLists(next);
            model.changeMembers(
              model.members.filter((member) =>
                next.object.some((entry) => entry.language.draftId === member.language.draftId),
              ),
            );
            setLanguages(false);
          }}
        />
      )}
    </>
  );
}
