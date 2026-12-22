import { useLanguageFilter } from '../components/desktop/useLanguageFilter';
import { projectLanguagePaths } from './projectLanguagePaths';
import { SaveOutcomeToast } from '../components/desktop/SaveOutcomeToast';
import { PanelFeedback } from '../components/ui/PanelFeedback';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { useFormValidationFocus } from '../hooks/ui/useFormValidationFocus';
import { useDesktopAnnotationImport } from './useDesktopAnnotationImport';
import { tf, t, useLocale } from '../i18n';
import '../styles/pages/desktop-project-creation.css';

type Picked = Exclude<
  Awaited<ReturnType<NonNullable<DesktopReadHost['chooseImportFile']>>>,
  { cancelled: true }
>;
export function DesktopAnnotationImportDialog(props: {
  host: Pick<
    DesktopReadHost,
    'desktopCall' | 'onTextClose' | 'reportTextClose' | 'chooseImportFile'
  >;
  sessionId: string;
  picked: Picked;
  onImported: () => Promise<unknown>;
  onClose: () => void;
}) {
  const locale = useLocale();
  const model = useDesktopAnnotationImport(
    props.host,
    props.sessionId,
    props.picked,
    props.onImported,
    props.onClose,
  );
  const { data, draft, state } = model;
  const paths = projectLanguagePaths(data?.languages ?? [], locale);
  const root = useFormValidationFocus(state.validation);
  const disabled = state.busy || state.unknown || state.consumed;
  const filter = useLanguageFilter([...paths.values()], disabled);
  return (
    <ModalPanel
      isOpen
      title={t(locale, 'app.annotationImport.title')}
      closeLabel={t(locale, 'app.dashboard.close')}
      containerRef={root}
      onClose={() => void model.close()}
      closeDisabled={state.busy || state.unknown}
      className="desktop-creation-dialog"
      titleClassName="creation-dialog-title"
      headerClassName="creation-dialog-header"
      bodyClassName="creation-dialog-body"
      footerClassName="creation-dialog-footer"
      footer={
        <>
          <PanelButton
            variant="ghost"
            disabled={state.busy || state.unknown}
            onClick={() => void model.close()}
          >
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
          {data !== null && (
            <PanelButton
              autoFocus={model.lexicon}
              variant="primary"
              disabled={state.busy || state.failed || state.consumed || data === null}
              onClick={() => void (state.unknown ? model.check() : model.submit())}
            >
              {t(locale, state.unknown ? 'app.metadata.check' : 'app.desktopRead.importFile')}
            </PanelButton>
          )}
        </>
      }
    >
      {state.failed ? (
        <>
          <p role="alert">{t(locale, 'app.workspace.loadFailed')}</p>
          <PanelButton onClick={() => void model.load()}>
            {t(locale, 'app.dashboard.retry')}
          </PanelButton>
        </>
      ) : data === null ? (
        <p role="status">{t(locale, 'app.workspace.loading')}</p>
      ) : (
        <>
          <p className="creation-hint">{model.selection.fileName}</p>
          {!model.lexicon && (
            <>
              <FormField label={t(locale, 'app.manuscript.name')} htmlFor="annotation-title">
                <input
                  id="annotation-title"
                  autoFocus
                  value={draft.name}
                  disabled={disabled}
                  aria-invalid={state.validation > 0 && !draft.name.trim()}
                  onChange={(e) => model.setDraft((d) => ({ ...d, name: e.target.value }))}
                />
              </FormField>
              {filter.search}
              {(['object', 'working'] as const).map((role) => (
                <FormField
                  key={role}
                  label={t(
                    locale,
                    role === 'object'
                      ? 'app.annotationImport.objectDefault'
                      : 'app.annotationImport.workingDefault',
                  )}
                  htmlFor={`annotation-${role}`}
                >
                  <select
                    id={`annotation-${role}`}
                    disabled={disabled}
                    value={draft[role]}
                    aria-invalid={state.validation > 0 && !draft[role]}
                    onChange={(e) => model.setDraft((d) => ({ ...d, [role]: e.target.value }))}
                  >
                    <option value="">{t(locale, 'app.manuscript.chooseDefault')}</option>
                    {(role === 'object'
                      ? data?.project.objectLanguages
                      : data?.project.workingLanguages
                    )
                      ?.filter((member) => filter.visible(member.languageId, draft[role]))
                      .map((member) => (
                        <option key={member.languageId} value={member.languageId}>
                          {paths.get(member.languageId)?.path ?? member.languageId}
                        </option>
                      ))}
                  </select>
                </FormField>
              ))}
              {data.preview?.sources.map(({ source, name, tier }) => (
                <FormField
                  key={source}
                  label={tf(locale, 'app.annotationImport.participant', { name, tier })}
                  htmlFor={`annotation-person-${source}`}
                >
                  <select
                    id={`annotation-person-${source}`}
                    disabled={disabled}
                    value={draft.people[source] ?? ''}
                    aria-invalid={state.validation > 0 && !draft.people[source]}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      model.setDraft((d) => ({ ...d, people: { ...d.people, [source]: value } }));
                    }}
                  >
                    <option value="">{t(locale, 'app.annotationImport.choose')}</option>
                    <option value="create">{t(locale, 'app.annotationImport.create')}</option>
                    {data.preview?.candidates.map((person) => (
                      <option key={person.id} value={'id:' + person.id}>
                        {person.label}
                      </option>
                    ))}
                  </select>
                </FormField>
              ))}
              {(['manuscript', 'layer'] as const).map((target) => (
                <DesktopCustomFields
                  key={target}
                  host={props.host}
                  sessionId={props.sessionId}
                  definitions={data?.fields.filter((f) => f.targetType === target) ?? []}
                  values={target === 'manuscript' ? draft.fields : draft.layerFields}
                  onChange={(values) =>
                    model.setDraft((d) => ({
                      ...d,
                      [target === 'manuscript' ? 'fields' : 'layerFields']: values,
                    }))
                  }
                  disabled={disabled}
                  validationAttempt={state.validation}
                />
              ))}
            </>
          )}
          {state.validation > 0 && model.invalid && (
            <PanelFeedback level="error" role="alert">
              {t(locale, 'app.customFields.invalid')}
            </PanelFeedback>
          )}
          {state.exchangeFailed && (
            <PanelFeedback level="error" role="alert">
              {t(locale, 'app.desktopRead.exchangeFailed')}
            </PanelFeedback>
          )}
          {state.unknown && <SaveOutcomeToast />}
          {state.consumed && (
            <>
              <p role="status">{t(locale, 'app.annotationImport.reselect')}</p>
              <PanelButton
                disabled={state.busy || !props.host.chooseImportFile}
                onClick={() => void model.reselect()}
              >
                {t(locale, 'app.annotationImport.reselectAction')}
              </PanelButton>
            </>
          )}
        </>
      )}
    </ModalPanel>
  );
}
