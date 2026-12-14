import { featureFlags } from '../../ai/config/featureFlags';
import { useFormValidationFocus } from '../../hooks/ui/useFormValidationFocus';
import { useEffect, useRef, useState } from 'react';
import type { ProjectCreationRecovery } from '../../desktop/projectCreationTypes';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import { useDesktopProjectCreationController } from '../../pages/useDesktopProjectCreationController';
import type { CreationRole } from '../../pages/desktopProjectCreationDraft';
import { ModalPanel } from '../ui/ModalPanel';
import { PanelButton } from '../ui/PanelButton';
import { FormField } from '../ui/FormField';
import { ProjectCreationLanguageRoles } from './ProjectCreationLanguageRoles';
import { DesktopCreationLanguageRegistration } from './DesktopCreationLanguageRegistration';
import { t, useLocale } from '../../i18n';
import '../../styles/pages/desktop-project-creation.css';

export function DesktopProjectCreationDialog({
  host,
  onOpened,
  onClose,
  recovery,
}: {
  host: DesktopReadHost;
  onOpened: (id: string) => void;
  onClose: () => void;
  recovery?: Extract<ProjectCreationRecovery, { status: 'granted' }>;
}) {
  const locale = useLocale();
  const model = useDesktopProjectCreationController(host, onOpened, onClose, recovery);
  const missingLocation = model.validationAttempt > 0 && !model.location;
  const missingName = model.invalidName || (model.validationAttempt > 0 && !model.name.trim());
  const formRoot = useFormValidationFocus(model.validationAttempt);
  const [registration, setRegistration] = useState<{
    role: CreationRole;
    parentId?: string;
  } | null>(null);
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const composing = useRef(false);
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const focusRole = useRef<typeof registration>(null);
  useEffect(() => {
    if (!registration && focusRole.current) {
      const { role, parentId } = focusRole.current;
      focusRole.current = null;
      const frame = requestAnimationFrame(() => {
        const group = document.querySelector(`[data-creation-role="${role}"]`);
        const dialects =
          parentId &&
          Array.from(group?.querySelectorAll<HTMLElement>('[data-dialect-for]') ?? []).find(
            (section) => section.dataset.dialectFor === parentId,
          );
        (dialects || group)
          ?.querySelector<HTMLInputElement>(
            ':scope > section > .creation-combobox input[role="combobox"]',
          )
          ?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  }, [registration]);
  const result = model.result;
  const form = result === null;
  const unsupported =
    result?.state === 'staged' && ['ENOTSUP', 'EOPNOTSUPP', 'EXDEV'].includes(result.failure ?? '');
  const active = result?.state === 'unknown' && result.reason === 'creator-busy';
  const dismissible = result?.state === 'unknown' && result.reason === 'unverified';
  const message =
    model.busy || active
      ? 'app.creation.waiting'
      : result?.state === 'committed'
        ? 'app.creation.ready'
        : unsupported
          ? 'app.creation.unsupportedLocation'
          : result?.state === 'staged'
            ? 'app.creation.staged'
            : result?.state === 'incomplete' || result?.state === 'not-submitted'
              ? 'app.creation.incomplete'
              : dismissible
                ? 'app.creation.unverified'
                : 'app.creation.unknown';
  const footer = form ? (
    <>
      <PanelButton variant="ghost" disabled={model.busy} onClick={model.close}>
        {t(locale, 'app.dashboard.cancel')}
      </PanelButton>
      <PanelButton variant="primary" disabled={model.busy} onClick={model.submit}>
        {t(locale, 'app.creation.create')}
      </PanelButton>
    </>
  ) : model.busy ? undefined : (
    <>
      <PanelButton
        variant="ghost"
        disabled={active}
        onClick={() => {
          if (dismissible) {
            model.close();
            return;
          }
          if (result?.state === 'committed') {
            if (result.needsCleanup) void model.command('resume');
            else onClose();
          } else if (result?.state === 'incomplete' || result?.state === 'not-submitted')
            void model.command('cancel');
          else setConfirmAbandon(true);
        }}
      >
        {t(
          locale,
          dismissible
            ? 'app.dashboard.close'
            : result?.state === 'committed'
              ? 'app.dashboard.done'
              : result?.state === 'incomplete' || result?.state === 'not-submitted'
                ? 'app.dashboard.cancel'
                : 'app.creation.abandon',
        )}
      </PanelButton>
      {!unsupported &&
      !active &&
      ['staged', 'incomplete', 'not-submitted', 'committed'].includes(result?.state ?? '') ? (
        <PanelButton variant="primary" onClick={() => void model.command('resume')}>
          {t(
            locale,
            result?.state === 'committed' ? 'app.creation.opening' : 'app.creation.continue',
          )}
        </PanelButton>
      ) : (
        <PanelButton variant="primary" onClick={() => void model.command('inspect')}>
          {t(locale, 'app.creation.checking')}
        </PanelButton>
      )}
    </>
  );
  return (
    <>
      <ModalPanel
        containerRef={formRoot}
        isOpen={registration === null && !confirmAbandon}
        onClose={model.close}
        closeDisabled={model.busy || (!form && !dismissible)}
        closeLabel={t(locale, 'app.dashboard.close')}
        title={t(
          locale,
          form
            ? 'app.dashboard.newProject'
            : model.busy
              ? 'app.creation.creating'
              : 'app.creation.unknownTitle',
        )}
        className="desktop-creation-dialog"
        titleClassName="creation-dialog-title"
        headerClassName="creation-dialog-header"
        bodyClassName="creation-dialog-body"
        footerClassName="creation-dialog-footer"
        footer={footer}
      >
        {form ? (
          <form
            noValidate
            onCompositionStart={() => {
              composing.current = true;
            }}
            onCompositionEnd={() => {
              composing.current = false;
            }}
            onSubmit={(event) => {
              event.preventDefault();
              if (!composing.current) model.submit();
            }}
          >
            <FormField
              label={t(locale, 'app.creation.name')}
              htmlFor="creation-project-name"
              error={
                missingName ? (
                  <span id="creation-project-name-error" role="alert">
                    {t(locale, 'app.creation.nameInvalid')}
                  </span>
                ) : undefined
              }
            >
              <input
                aria-invalid={missingName}
                aria-describedby={missingName ? 'creation-project-name-error' : undefined}
                id="creation-project-name"
                autoFocus
                value={model.name}
                disabled={model.busy}
                onChange={(event) => model.setName(event.target.value)}
              />
            </FormField>
            <FormField
              label={t(locale, 'app.creation.location')}
              htmlFor="creation-project-location"
              error={
                missingLocation ? (
                  <span id="project-location-error">
                    {t(locale, 'app.creation.locationRequired')}
                  </span>
                ) : undefined
              }
            >
              <div className="creation-location creation-location--chooser">
                <input
                  id="creation-project-location"
                  readOnly
                  className="creation-location-display"
                  data-empty={model.location === null}
                  title={model.location?.parentPath}
                  value={model.location?.parentPath ?? t(locale, 'app.creation.locationEmpty')}
                />
                <PanelButton
                  aria-describedby={
                    missingLocation ? 'project-location-error' : 'creation-project-location'
                  }
                  aria-invalid={missingLocation}
                  disabled={model.busy}
                  onClick={() => void model.choose()}
                >
                  {t(
                    locale,
                    model.location ? 'app.creation.changeLocation' : 'app.creation.choose',
                  )}
                </PanelButton>
              </div>
              {model.location && (
                <span className="creation-hint">
                  {t(locale, 'app.creation.preview')} {model.location.parentPath}/
                  {model.name.trim().normalize('NFC')}
                </span>
              )}
            </FormField>
            <ProjectCreationLanguageRoles
              host={host}
              model={model}
              expanded={expanded}
              toggle={(key) =>
                setExpanded((previous) => {
                  const next = new Set(previous);
                  if (!next.delete(key)) next.add(key);
                  return next;
                })
              }
              onRegister={(role, parentId) =>
                setRegistration({ role, ...(parentId ? { parentId } : {}) })
              }
            />
            {!featureFlags.desktopFieldworkPanelsEnabled && (
              <p className="creation-hint">{t(locale, 'app.creation.hint')}</p>
            )}
          </form>
        ) : (
          <>
            <p role="status">{t(locale, message)}</p>
            {model.location && (
              <p className="creation-full-path">
                {model.location.parentPath}/{model.name.trim().normalize('NFC')}
              </p>
            )}
          </>
        )}
        {model.error && (
          <p className="panel-form-error" role="alert">
            {t(locale, model.error)}
          </p>
        )}
      </ModalPanel>
      {confirmAbandon && (
        <ModalPanel
          isOpen
          onClose={() => setConfirmAbandon(false)}
          title={t(locale, 'app.creationHistory.abandonTitle')}
          closeLabel={t(locale, 'app.dashboard.close')}
          className="desktop-creation-dialog"
          titleClassName="creation-dialog-title"
          headerClassName="creation-dialog-header"
          bodyClassName="creation-dialog-body"
          footerClassName="creation-dialog-footer"
          footer={
            <>
              <PanelButton
                onClick={() => {
                  setConfirmAbandon(false);
                  void model.command('abandon');
                }}
              >
                {t(locale, 'app.creation.abandon')}
              </PanelButton>
              <PanelButton
                variant="primary"
                autoFocus
                onClick={() => {
                  setConfirmAbandon(false);
                  void model.command('inspect');
                }}
              >
                {t(locale, 'app.creation.checking')}
              </PanelButton>
            </>
          }
        >
          <p>{t(locale, 'app.creationHistory.abandonHint')}</p>
        </ModalPanel>
      )}
      {registration && (
        <DesktopCreationLanguageRegistration
          {...(registration.parentId ? ({ title: 'app.creation.registerDialect' } as const) : {})}
          onClose={() => {
            focusRole.current = registration;
            setRegistration(null);
          }}
          onSave={(language) => {
            const { role, parentId } = registration;
            if (parentId) {
              model.setDialects(role, parentId, [
                ...model.lists[role].filter((row) => row.language.parentId === parentId),
                { language, orthographyId: null },
              ]);
            } else model.register(role, language);
            focusRole.current = registration;
            setRegistration(null);
          }}
        />
      )}
    </>
  );
}
