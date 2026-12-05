import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { useFormValidationFocus } from '../hooks/ui/useFormValidationFocus';
import { useEffect, useRef, useState } from 'react';
import { ModalPanel } from '../components/ui/ModalPanel';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { DesktopCreationLanguageField } from '../components/desktop/DesktopCreationLanguageField';
import { DesktopCreationLanguageRegistration } from '../components/desktop/DesktopCreationLanguageRegistration';
import { DesktopManuscriptLanguages } from '../components/desktop/DesktopManuscriptLanguages';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import type { MetadataKind, OverviewManuscript } from '../app/desktopProjectReadPageAccess';
import type { CreationRole } from './desktopProjectCreationDraft';
import { useDesktopMetadataController } from './useDesktopMetadataController';
import { dashboardTitle, dashboardRecording } from './desktopDashboardDisplay';
import { t, useLocale } from '../i18n';
import '../styles/pages/desktop-project-creation.css';

export function DesktopMetadataDialog({
  host,
  sessionId,
  kind,
  id,
  manuscript,
  onClose,
}: {
  host: DesktopReadHost;
  sessionId: string;
  kind: MetadataKind;
  id: string;
  manuscript?: OverviewManuscript;
  onClose: () => void;
}) {
  const locale = useLocale();
  const model = useDesktopMetadataController(host, sessionId, kind, id, onClose);
  const formRoot = useFormValidationFocus(model.validationAttempt);
  const [languages, setLanguages] = useState(false);
  const [location, setLocation] = useState(false);
  const [registration, setRegistration] = useState<CreationRole | null>(null);
  const focusRole = useRef<CreationRole | 'languages' | 'location' | null>(null);
  useEffect(() => {
    if (registration !== null || languages || location || focusRole.current === null) return;
    const role = focusRole.current;
    focusRole.current = null;
    const frame = requestAnimationFrame(() =>
      document
        .querySelector<HTMLInputElement>(
          role === 'languages' || role === 'location'
            ? `[data-metadata-return="${role}"]`
            : `[data-metadata-role="${role}"] input[role="combobox"]`,
        )
        ?.focus(),
    );
    return () => cancelAnimationFrame(frame);
  }, [registration, languages, location]);
  const disabled = model.busy || model.unknown || model.conflict !== null;
  const controls = {
    className: 'desktop-creation-dialog',
    titleClassName: 'creation-dialog-title',
    headerClassName: 'creation-dialog-header',
    bodyClassName: 'creation-dialog-body',
    footerClassName: 'creation-dialog-footer',
    closeLabel: t(locale, 'app.dashboard.close'),
  };
  return (
    <>
      <ModalPanel
        containerRef={formRoot}
        {...controls}
        isOpen={!languages && !location && registration === null && !model.leaving}
        onClose={model.close}
        closeDisabled={model.busy || model.unknown}
        title={t(
          locale,
          kind === 'project' ? 'app.workspace.info' : 'app.workspace.manuscriptInfo',
        )}
        footer={
          <>
            <PanelButton
              variant="ghost"
              disabled={model.busy || model.unknown}
              onClick={model.close}
            >
              {t(locale, 'app.dashboard.cancel')}
            </PanelButton>
            <PanelButton
              variant="primary"
              disabled={model.busy || model.snapshot === null || model.conflict !== null}
              onClick={() => void (model.unknown ? model.check() : model.save())}
            >
              {t(locale, model.unknown ? 'app.metadata.check' : 'app.metadata.save')}
            </PanelButton>
          </>
        }
      >
        {model.busy && model.snapshot === null && (
          <p role="status">{t(locale, 'app.workspace.loading')}</p>
        )}
        {model.failed && (
          <>
            <p role="alert">{t(locale, 'app.workspace.loadFailed')}</p>
            <PanelButton onClick={() => void model.load()}>
              {t(locale, 'app.dashboard.retry')}
            </PanelButton>
          </>
        )}
        {model.snapshot && (
          <>
            <FormField label={t(locale, 'app.metadata.name')} htmlFor="metadata-name">
              <input
                autoFocus
                aria-invalid={model.validationAttempt > 0 && !model.name.trim()}
                id="metadata-name"
                value={model.name}
                disabled={disabled}
                onChange={(event) => model.setName(event.target.value)}
              />
            </FormField>
            {kind === 'project' && (
              <FormField label={t(locale, 'app.dashboard.location')} htmlFor="metadata-location">
                <div className="creation-location">
                  <input id="metadata-location" readOnly value={model.location} />
                  <PanelButton
                    data-metadata-return="location"
                    onClick={() => {
                      focusRole.current = 'location';
                      setLocation(true);
                    }}
                  >
                    {t(locale, 'app.dashboard.path')}
                  </PanelButton>
                </div>
              </FormField>
            )}
            {kind === 'project' ? (
              (['object', 'working'] as const).map((role) => (
                <div key={role} data-metadata-role={role}>
                  <DesktopCreationLanguageField
                    withVarieties={kind === 'project'}
                    host={host}
                    invalid={model.validationAttempt > 0 && model.lists[role].length === 0}
                    label={t(locale, `app.creation.${role}`)}
                    selected={model.lists[role]}
                    local={model.catalog}
                    disabled={disabled}
                    onChange={(next) =>
                      model.setLists((previous) => ({ ...previous, [role]: next }))
                    }
                    onRegister={() => {
                      focusRole.current = role;
                      setRegistration(role);
                    }}
                  />
                </div>
              ))
            ) : (
              <>
                {(['object', 'working'] as const).map((role) => (
                  <div className="creation-languages" key={role}>
                    <span className="creation-label">{t(locale, `app.creation.${role}`)}</span>
                    <p>{model.lists[role].map((row) => row.language.label).join('、')}</p>
                  </div>
                ))}
                <PanelButton
                  disabled={disabled}
                  data-metadata-return="languages"
                  onClick={() => {
                    focusRole.current = 'languages';
                    setLanguages(true);
                  }}
                >
                  {t(locale, 'app.metadata.modifyLanguages')}
                </PanelButton>
                <p className="creation-hint">{t(locale, 'app.metadata.independent')}</p>
                {manuscript && (
                  <div className="creation-languages">
                    <span className="creation-label">{t(locale, 'app.metadata.recording')}</span>
                    <p>{dashboardRecording(manuscript, locale)}</p>
                  </div>
                )}
              </>
            )}
            <DesktopCustomFields
              host={host}
              sessionId={sessionId}
              definitions={model.definitions}
              values={model.fieldValues}
              onChange={model.setFieldValues}
              disabled={disabled}
              validationAttempt={model.validationAttempt}
            />
            {model.unknown && <p role="status">{t(locale, 'app.metadata.unknown')}</p>}
            {model.conflict && (
              <div className="creation-languages" role="alert">
                <p>{t(locale, 'app.metadata.conflict')}</p>
                <p>{dashboardTitle(model.conflict.title, locale)}</p>
                {(['object', 'working'] as const).map((role) => (
                  <p key={role}>
                    {t(locale, `app.creation.${role}`)}：
                    {model.conflict?.[`${role}Languages`]
                      .map(
                        (entry) =>
                          model.catalog.find((language) => language.draftId === entry.languageId)
                            ?.label ?? entry.languageId,
                      )
                      .join('、')}
                  </p>
                ))}
                <PanelButton onClick={model.useLatest}>
                  {t(locale, 'app.metadata.latest')}
                </PanelButton>
              </div>
            )}
          </>
        )}
      </ModalPanel>
      {model.leaving && (
        <ModalPanel
          {...controls}
          isOpen
          onClose={model.stay}
          title={t(locale, 'app.metadata.leave')}
          closeDisabled={model.busy || model.unknown}
          footer={
            <>
              <PanelButton
                variant="ghost"
                disabled={model.busy || model.unknown}
                onClick={model.stay}
              >
                {t(locale, 'app.metadata.stay')}
              </PanelButton>
              <PanelButton disabled={model.busy || model.unknown} onClick={model.discard}>
                {t(locale, 'app.metadata.discard')}
              </PanelButton>
              <PanelButton
                variant="primary"
                disabled={model.busy || model.unknown || model.conflict !== null}
                onClick={() => void model.save()}
              >
                {t(locale, 'app.metadata.save')}
              </PanelButton>
            </>
          }
        >
          <p>{model.name}</p>
        </ModalPanel>
      )}
      {languages && (
        <DesktopManuscriptLanguages
          host={host}
          initial={model.lists}
          catalog={model.catalog}
          onClose={() => setLanguages(false)}
          onApply={(next) => {
            model.setLists(next);
            setLanguages(false);
          }}
        />
      )}
      {location && (
        <ModalPanel
          {...controls}
          isOpen
          onClose={() => setLocation(false)}
          title={t(locale, 'app.dashboard.location')}
          footer={
            <PanelButton variant="primary" onClick={() => setLocation(false)}>
              {t(locale, 'app.dashboard.done')}
            </PanelButton>
          }
        >
          <p className="creation-full-path">{model.location}</p>
        </ModalPanel>
      )}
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
                (row) => row.language.draftId === known.draftId,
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
