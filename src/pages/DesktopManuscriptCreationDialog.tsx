import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { useFormValidationFocus } from '../hooks/ui/useFormValidationFocus';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { ModalPanel } from '../components/ui/ModalPanel';
import { FormField } from '../components/ui/FormField';
import { PanelButton } from '../components/ui/PanelButton';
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
  onCreated: (id: string) => void;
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
  const disabled = model.busy || model.unknown;
  const dialectLine = (names: string[] | undefined) =>
    names?.length
      ? `${t(locale, 'app.creation.dialects')}${locale === 'zh-CN' ? '：' : ': '}${names.join(locale === 'zh-CN' ? '、' : ', ')}`
      : null;
  return (
    <>
      <ModalPanel
        containerRef={formRoot}
        isOpen
        onClose={() => {
          if (!model.busy) onClose();
        }}
        closeDisabled={model.busy}
        title={t(locale, 'app.workspace.new')}
        closeLabel={t(locale, 'app.dashboard.close')}
        className="desktop-creation-dialog"
        titleClassName="creation-dialog-title"
        headerClassName="creation-dialog-header"
        bodyClassName="creation-dialog-body"
        footerClassName="creation-dialog-footer"
        footer={
          <>
            <PanelButton variant="ghost" disabled={model.busy} onClick={onClose}>
              {t(locale, model.unknown ? 'app.metadata.closeUnconfirmed' : 'app.dashboard.cancel')}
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
            </fieldset>
            {(['object', 'working'] as const).map((role) => (
              <fieldset key={role} className="manuscript-recording">
                <legend>{t(locale, `app.creation.${role}`)}</legend>
                <div className="manuscript-language-list">
                  {model.allowed[role].map((entry) => {
                    const checked = model.lists[role].some(
                      (row) => row.language.draftId === entry.language.draftId,
                    );
                    const dialect = dialectLine(entry.dialects);
                    return (
                      <div key={entry.language.draftId} className="manuscript-language-choice">
                        <label>
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabled}
                            aria-invalid={
                              model.validationAttempt > 0 && model.lists[role].length === 0
                            }
                            onChange={() => {
                              const next = new Set(
                                model.lists[role].map((row) => row.language.draftId),
                              );
                              if (checked) next.delete(entry.language.draftId);
                              else next.add(entry.language.draftId);
                              model.setLists((previous) => ({
                                ...previous,
                                [role]: model.allowed[role].filter((row) =>
                                  next.has(row.language.draftId),
                                ),
                              }));
                            }}
                          />
                          <span>{entry.language.label}</span>
                        </label>
                        {dialect ? (
                          <span className="creation-variety-preview">{dialect}</span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </fieldset>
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
            {model.busy && <p role="status">{t(locale, 'app.workspace.loading')}</p>}
            {model.unknown && (
              <>
                <p role="status">{t(locale, 'app.metadata.unknown')}</p>
                <p>{t(locale, 'app.metadata.unconfirmedHint')}</p>
              </>
            )}
          </>
        )}
      </ModalPanel>
    </>
  );
}
