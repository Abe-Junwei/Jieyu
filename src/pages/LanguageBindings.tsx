import { profileDisplayValue } from './LanguageProfileField';
import type { useLanguageDraft } from './useLanguageDraft';
import { useId, useRef, useLayoutEffect } from 'react';
import { FormInlineRow, FormSectionHeading } from '../components/ui/FormLayout';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import type { CreationRole } from './desktopProjectCreationDraft';
import { dashboardTitle } from './desktopDashboardDisplay';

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

export function LanguageBindings({
  context,
  adding,
}: {
  context: DirectoryContext;
  adding: boolean;
}) {
  const { language, model, manageSchemes } = context;
  const locale = useLocale();
  const removed = useRef<Partial<Record<CreationRole, string | null>>>({});
  const container = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (model.validationAttempt)
      container.current?.querySelector<HTMLInputElement>('input[aria-invalid=true]')?.focus();
  }, [model.validationAttempt]);
  const entry = model.catalog.find((row) => row.draftId === language.id);
  if (!entry) return null;
  const choices = model.schemes.filter((s) => s.languageId === language.id);
  const member = (role: CreationRole) =>
    model.lists[role].find((row) => row.language.draftId === language.id);
  const active = roles.filter(member);
  const locked =
    active.length === 1 &&
    (adding || language.parentId || model.nodes.some((n) => n.parentId === language.id))
      ? active[0]
      : undefined;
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
  const manage = (
    <PanelButton
      variant="ghost"
      disabled={model.recordOpen}
      onClick={() => manageSchemes(language.id)}
    >
      {t(locale, 'app.directory.manageSchemes')}
    </PanelButton>
  );
  return (
    <div ref={container} className="language-bindings">
      <FormSectionHeading>{t(locale, 'app.directory.role')}</FormSectionHeading>
      <RoleChecks
        checked={(role) => !!member(role)}
        change={toggle}
        locked={locked}
        invalid={(role) => model.validationAttempt > 0 && !model.lists[role].length}
      />
      {locked && <p>{t(locale, 'app.directory.hierarchyRole')}</p>}
      <FormSectionHeading>{t(locale, 'app.directory.orthographies')}</FormSectionHeading>
      {!choices.length && (
        <p className="language-binding-hint">{t(locale, 'app.directory.emptySchemes')}</p>
      )}
      {active.length === 0 && (
        <FormInlineRow title={t(locale, 'app.directory.noRole')} actions={manage}>
          {choices.map((s) => dashboardTitle(s.name, locale)).join(' · ') || '—'}
        </FormInlineRow>
      )}
      {active.map((role, index) => {
        const label = t(locale, `app.workspace.${role}Languages`);
        return (
          <FormInlineRow title={label} key={role} actions={index === 0 && manage}>
            <select
              name={role + '-orthography'}
              className="select-caret"
              aria-label={label + ' · ' + t(locale, 'app.directory.orthographies')}
              disabled={!choices.length}
              value={member(role)?.orthographyId ?? ''}
              onChange={(event) => {
                const orthographyId = event.target.value || null;
                model.setLists((previous) => ({
                  ...previous,
                  [role]: previous[role].map((row) =>
                    row.language.draftId === language.id ? { ...row, orthographyId } : row,
                  ),
                }));
              }}
            >
              <option value="">—</option>
              {choices.map((s) => (
                <option key={s.id} value={s.id}>
                  {dashboardTitle(s.name, locale)} · {s.scriptTag}
                </option>
              ))}
            </select>
          </FormInlineRow>
        );
      })}
    </div>
  );
}

export function LanguageSummary({
  context,
  preview,
  draft,
}: {
  context: DirectoryContext;
  preview: Record<string, string>;
  draft: ReturnType<typeof useLanguageDraft>['childrenDraft'];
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
  const nodes = model.nodes.filter((node) => !draft.removed.includes(node.id));
  const children = nodes.filter((node) => node.parentId === language.id);
  const dialects = new Set(
    children.filter((node) => node.varietyKind === 'dialect').map((node) => node.id),
  );
  const dialectCount =
    dialects.size + draft.drafts.filter((item) => item.kind === 'dialect').length;
  const varieties = nodes.filter(
    (node) =>
      node.varietyKind === 'vernacular' &&
      (node.parentId === language.id || (node.parentId && dialects.has(node.parentId))),
  );
  const varietyCount =
    varieties.length + draft.drafts.filter((item) => item.kind === 'vernacular').length;
  const count = model.schemes.filter((scheme) => scheme.languageId === language.id).length;
  return (
    <div className="directory-language-summary">
      <span>{roles.join(' · ') || t(locale, 'app.directory.noRole')}</span>
      {classification.length > 0 && <span>{classification.join(' / ')}</span>}
      {(dialectCount > 0 || varietyCount > 0 || draft.removed.length > 0) && (
        <span>
          {tf(locale, 'app.directory.varietySummary', {
            dialects: dialectCount,
            varieties: varietyCount,
          })}
        </span>
      )}
      <span>{tf(locale, 'app.directory.schemeSummary', { count })}</span>
    </div>
  );
}
