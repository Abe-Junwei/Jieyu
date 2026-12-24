import { featureFlags } from '../ai/config/featureFlags';
import { InfoSummary } from './ProjectInfoDetails';
import { profileDisplayValue } from './LanguageProfileField';
import { createDesktopClient } from '../app/desktopProjectReadPageAccess';
import { useEffect, useId, useRef, useLayoutEffect, useState } from 'react';
import { FormField } from '../components/ui/FormField';
import { FormDisclosure } from '../components/ui/FormDisclosure';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import type { CreationRole } from './desktopProjectCreationDraft';
import { dashboardTitle } from './desktopDashboardDisplay';
import { hasChildLanguage, parentMapFromNodes } from '../desktop/languageRoleNormalize';

const roles = ['object', 'working'] as const;

export function RoleChecks({
  checked,
  invalid,
  locked,
  change,
}: {
  checked: (role: CreationRole) => boolean;
  locked?: CreationRole | undefined;
  invalid?: (role: CreationRole) => boolean;
  change: (role: CreationRole, on: boolean) => void;
}) {
  const locale = useLocale();
  const id = useId();
  return (
    <div className="language-role-checks">
      {roles.map((role) => {
        const error = invalid?.(role);
        return (
          <div key={role}>
            <label className="panel-checkbox">
              <input
                type="checkbox"
                disabled={locked === role}
                name={role}
                checked={checked(role)}
                aria-invalid={!!error}
                aria-describedby={error ? id + role : undefined}
                onChange={(event) => change(role, event.target.checked)}
              />
              {t(locale, `app.workspace.${role}Languages`)}
            </label>
            {error && (
              <span id={id + role} className="dialog-field-error">
                {t(locale, `app.metadata.${role}Required`)}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

function RoleRemovalNotice({ context, role }: { context: DirectoryContext; role: CreationRole }) {
  const { host, sessionId, language, model } = context;
  const { snapshot } = model;
  const locale = useLocale();
  const [count, setCount] = useState<number>();
  useEffect(() => {
    if (!snapshot) return;
    let live = true;
    const client = createDesktopClient({ desktopCall: host.desktopCall });
    const members = (key: CreationRole) =>
      snapshot[key === 'object' ? 'objectLanguages' : 'workingLanguages'].filter(
        (row) => key !== role || row.languageId !== language.id,
      );
    void client
      .getMetadataLanguageUses(sessionId, 'project', {
        id: snapshot.id,
        objectLanguages: members('object'),
        workingLanguages: members('working'),
      })
      .then(
        (uses) => {
          if (live)
            setCount(
              uses.find((use) => use.role === role && use.languageId === language.id)
                ?.manuscriptCount ?? 0,
            );
        },
        () => {
          // The general notice stays visible if the optional count is unavailable.
        },
      );
    return () => {
      live = false;
    };
  }, [host.desktopCall, sessionId, language.id, role, snapshot]);
  const values = {
    name: model.catalog.find((entry) => entry.draftId === language.id)?.label ?? context.label,
    role: t(locale, `app.workspace.${role}Languages`),
  };
  return (
    <p role="status" className="language-binding-hint language-role-hint">
      <JieyuIcon name="Info" className={JIEYU_ICON_INLINE} />
      {count
        ? tf(locale, 'app.directory.roleRetained', { ...values, count })
        : tf(locale, 'app.directory.roleRemoved', values)}
    </p>
  );
}

export function LanguageBindings({ context }: { context: DirectoryContext; adding: boolean }) {
  const { language, model, manageSchemes } = context;
  const locale = useLocale();
  const removed = useRef<Partial<Record<CreationRole, string | null>>>({});
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!model.validationAttempt) return;
    const invalid = container.current?.querySelector<HTMLInputElement>('input[aria-invalid=true]');
    const group = invalid?.closest('details');
    if (group) group.open = true;
    invalid?.focus();
  }, [model.validationAttempt]);
  const entry = model.catalog.find((row) => row.draftId === language.id);
  if (!entry) return null;
  const choices = model.schemes.filter((s) => s.languageId === language.id);
  const member = (role: CreationRole) =>
    model.lists[role].find((row) => row.language.draftId === language.id);
  const active = roles.filter(member);
  const toggle = (role: CreationRole, on: boolean) => {
    if (!on) removed.current[role] = member(role)?.orthographyId ?? null;
    const restore = removed.current[role];
    model.setLists((previous) => {
      const rows = previous[role].filter((row) => row.language.draftId !== language.id);
      if (on) {
        const original = model.snapshot?.[`${role}Languages`] ?? [];
        const index = original.findIndex((row) => row.languageId === language.id);
        rows.splice(index < 0 ? rows.length : index, 0, {
          language: entry,
          orthographyId: restore === undefined ? (original[index]?.orthographyId ?? null) : restore,
        });
      }
      return { ...previous, [role]: rows };
    });
  };
  const subdivided =
    !member('object') && hasChildLanguage(language.id, parentMapFromNodes(model.nodes));
  return (
    <div ref={container} className="language-bindings">
      <FormDisclosure
        title={t(locale, 'app.directory.role')}
        initial={!featureFlags.desktopProjectInfoLayoutEnabled}
        caption={active.map((role) => t(locale, `app.workspace.${role}Languages`)).join(' · ')}
      >
        <RoleChecks
          checked={(role) => !!member(role)}
          change={toggle}
          locked={subdivided ? 'object' : undefined}
          invalid={(role) => model.validationAttempt > 0 && !model.lists[role].length}
        />
        {subdivided && (
          <p className="language-binding-hint language-role-hint">
            <JieyuIcon name="Info" className={JIEYU_ICON_INLINE} />
            {t(locale, 'app.directory.objectLowestOnly')}
          </p>
        )}
        {roles.map((role) =>
          !member(role) &&
          model.lists[role].length > 0 &&
          model.snapshot?.[role === 'object' ? 'objectLanguages' : 'workingLanguages'].some(
            (row) => row.languageId === language.id,
          ) ? (
            <RoleRemovalNotice key={role} context={context} role={role} />
          ) : null,
        )}
      </FormDisclosure>
      <div data-language-scheme-overview="">
        <FormDisclosure
          title={t(locale, 'app.directory.defaultOrthography')}
          initial={!featureFlags.desktopProjectInfoLayoutEnabled}
        >
          {!choices.length ? (
            <p className="language-binding-hint">{t(locale, 'app.directory.emptySchemes')}</p>
          ) : active.length > 0 ? (
            <div className="language-scheme-defaults">
              {active.map((role) => (
                <FormField key={role} label={t(locale, `app.directory.${role}Default`)}>
                  <select
                    name={role + 'Default'}
                    disabled={model.failed || !!model.conflict}
                    className="panel-input"
                    value={member(role)?.orthographyId ?? ''}
                    onChange={(event) => {
                      const orthographyId = event.target.value || null;
                      model.setLists((lists) => ({
                        ...lists,
                        [role]: lists[role].map((row) =>
                          row.language.draftId === language.id ? { ...row, orthographyId } : row,
                        ),
                      }));
                    }}
                  >
                    <option value="">{t(locale, 'workspace.orthography.notSet')}</option>
                    {choices.map((scheme) => (
                      <option key={scheme.id} value={scheme.id}>
                        {dashboardTitle(scheme.name, locale)} · {scheme.scriptTag}
                      </option>
                    ))}
                  </select>
                </FormField>
              ))}
            </div>
          ) : null}
          <div className="language-scheme-actions">
            <PanelButton variant="subtle" disabled={model.recordOpen} onClick={manageSchemes}>
              {t(locale, 'app.directory.manageSchemes')}
            </PanelButton>
          </div>
        </FormDisclosure>
      </div>
    </div>
  );
}

export function LanguageSummary({
  context,
  preview,
}: {
  context: DirectoryContext;
  preview: Record<string, string>;
}) {
  const { model, language } = context;
  const locale = useLocale();
  const roles = (['object', 'working'] as const)
    .filter((role) => model.lists[role].some((row) => row.language.draftId === language.id))
    .map((role) => t(locale, `app.workspace.${role}Languages`));
  const fields = language.profile?.fields ?? {};
  const classification = ['language_type', 'family', 'subfamily', 'branch']
    .map((key) => profileDisplayValue(locale, key, preview[key] ?? fields[key] ?? ''))
    .filter(Boolean);
  const count = model.schemes.filter((scheme) => scheme.languageId === language.id).length;
  if (featureFlags.desktopProjectInfoLayoutEnabled)
    return (
      <InfoSummary
        rows={[
          [t(locale, 'app.directory.role'), roles.join(' · ')],
          [t(locale, 'app.info.classification'), classification.join(' · ')],
          [t(locale, 'app.directory.orthographies'), tf(locale, 'app.info.schemes', { count })],
        ]}
      />
    );
  return (
    <div className="directory-language-summary">
      <span>{roles.join(' · ') || t(locale, 'app.directory.noRole')}</span>
      {classification.length > 0 && <span>{classification.join(' / ')}</span>}
      <span>{tf(locale, 'app.directory.schemeSummary', { count })}</span>
    </div>
  );
}
