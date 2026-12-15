import { DeleteLanguage } from './LanguageDirectoryRowActions';
import { useLanguageDraft } from './useLanguageDraft';
import { LanguageBindings } from './LanguageBindings';
import { PanelButton } from '../components/ui/PanelButton';
import { dashboardTitle } from './desktopDashboardDisplay';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { FormDisclosure, useFormErrorCount } from '../components/ui/FormDisclosure';
import { FormActionBar, FormGrid } from '../components/ui/FormLayout';
import { DesktopLanguageChildren } from './DesktopLanguageChildren';
import { DesktopLanguageRegistration } from './DesktopLanguageRegistration';
import { useId, useRef } from 'react';
import { DirectoryFooter } from './DirectoryFooter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { FormField } from '../components/ui/FormField';
import { t, tf, useLocale } from '../i18n';
import { ProfileField, profileDisplayValue } from './LanguageProfileField';

const main = [
  'autonym',
  'iso6393',
  'glottocode',
  'language_type',
  'scope',
  'modality',
  'family',
  'subfamily',
  'branch',
  'macroarea',
  'macrolanguage',
  'language_code',
  'canonical_tag',
  'iso6391',
  'iso6392b',
  'iso6392t',
  'wikidata_id',
];
const usage = [
  'domains_json',
  'official_status',
  'countries_official_json',
  'documentation_level',
  'writing_systems_json',
  'notes_json',
];
export function ProfileFields({
  context,
  research = false,
}: {
  context: DirectoryContext;
  research?: boolean;
}) {
  const { language, editing, edit, label } = context;
  const { save, dirty, local, setProfileDirty, childrenDraft } = useLanguageDraft(
    context,
    research,
  );
  const locale = useLocale();
  const formId = useId();
  const profile = useRef<HTMLDivElement>(null);
  const errors = useFormErrorCount(profile);
  const fields = language.profile?.fields ?? {};
  const keys = research ? usage : main;
  const notes = JSON.parse(fields.notes_json ?? '{}') as Record<string, string>;
  const noteLocale = Object.hasOwn(notes, locale) ? locale : 'und';
  const nameLocale = Object.hasOwn(language.name, locale)
    ? locale
    : Object.hasOwn(language.name, 'und')
      ? 'und'
      : locale;
  const valueFor = (field: string) => {
    if (field === 'abbreviation') return language.profile?.abbreviation ?? '';
    if (field === 'notes_json') return notes[noteLocale] ?? '';
    if (field.endsWith('_json')) return (JSON.parse(fields[field] ?? '[]') as string[]).join('\n');
    return fields[field] ?? '';
  };
  const fieldRow = (field: string, associatedForm?: string) => (
    <ProfileField
      key={field}
      field={field}
      read={research && !editing}
      value={valueFor(field)}
      {...(associatedForm ? { form: associatedForm } : {})}
    />
  );
  const base = ['abbreviation', 'autonym', 'iso6393', 'glottocode'];
  const classification = main.slice(main.indexOf('language_type'), main.indexOf('language_code'));
  const codes = main.slice(main.indexOf('language_code'));
  if (research && !editing)
    return <dl className="directory-properties">{usage.map((field) => fieldRow(field))}</dl>;
  const form = (
    <form
      id={formId}
      onKeyDownCapture={protectCompositionEnter}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const updated: Record<string, string | null> = {};
        for (const key of keys) {
          const value = String(data.get(key) ?? '').trim();
          if (key === 'notes_json') {
            if (value === (notes[noteLocale] ?? '')) continue;
            if (value) notes[noteLocale] = value;
            else delete notes[noteLocale];
            updated[key] = JSON.stringify(notes);
          } else
            updated[key] = key.endsWith('_json')
              ? JSON.stringify(
                  value
                    .split('\n')
                    .map((x) => x.trim())
                    .filter(Boolean),
                )
              : value || null;
        }
        const name = String(data.get('name') ?? '').trim();
        save({
          action: 'profile',
          fields: updated,
          ...(!research
            ? { abbreviation: String(data.get('abbreviation') ?? '').trim() || null }
            : {}),
          ...(!research && name !== label ? { rename: { locale: nameLocale, value: name } } : {}),
        });
      }}
    >
      {research ? (
        <>
          <div className="directory-grid">{usage.map((field) => fieldRow(field))}</div>
          <DirectoryFooter cancel={() => edit('')} title={t(locale, 'app.directory.save')} />
        </>
      ) : (
        <>
          <FormDisclosure title={t(locale, 'app.metadata.basic')} initial>
            <FormGrid>
              <FormField label={t(locale, 'app.directory.name')}>
                <DirectoryInput name="name" defaultValue={label} required pattern=".*\S.*" />
              </FormField>
              {base.map((field) => fieldRow(field))}
            </FormGrid>
          </FormDisclosure>
          <FormDisclosure title={t(locale, 'app.info.classification')} initial>
            <FormGrid>{classification.map((field) => fieldRow(field))}</FormGrid>
          </FormDisclosure>
        </>
      )}
    </form>
  );
  if (research) return form;

  const parent = context.model.nodes.find((node) => node.id === language.parentId);
  return (
    <div
      className="directory-language-profile"
      ref={profile}
      onChange={(event) => {
        const target = event.target;
        if (
          !(target instanceof HTMLInputElement || target instanceof HTMLSelectElement) ||
          target.form?.id !== formId
        )
          return;
        const data = new FormData(target.form);
        const changed =
          String(data.get('name')).trim() !== label ||
          ['abbreviation', ...main].some((key) => String(data.get(key)).trim() !== valueFor(key));
        setProfileDirty(changed);
      }}
    >
      {parent && (
        <PanelButton
          className="language-parent"
          variant="ghost"
          disabled={dirty}
          onClick={() => context.chooseLanguage(parent.id)}
        >
          ‹ {dashboardTitle(parent.name, locale)}
        </PanelButton>
      )}
      <div className="directory-language-heading">
        <h2>{label}</h2>
        <LanguageSummary context={local} />
      </div>
      {form}
      <DesktopLanguageChildren context={local} formId={formId} {...childrenDraft} />
      <LanguageBindings context={local} adding={!!childrenDraft.drafts.length} />
      <div onKeyDownCapture={protectCompositionEnter}>
        <FormDisclosure title={t(locale, 'app.info.codes')}>
          <FormGrid>{codes.map((field) => fieldRow(field, formId))}</FormGrid>
        </FormDisclosure>
      </div>
      {!dirty && context.projectActions ? (
        <footer className="form-action-bar">{context.projectActions}</footer>
      ) : (
        <FormActionBar
          form={formId}
          cancel={() => {
            const kind = childrenDraft.drafts.at(-1)?.kind;
            const parent = profile.current?.parentElement;
            edit('');
            if (kind)
              requestAnimationFrame(() =>
                parent?.querySelector<HTMLElement>(`button[name="${kind}"]`)?.focus(),
              );
          }}
          disabled={!dirty}
          title={t(locale, 'app.directory.saveLanguage')}
          status={
            errors ? (
              <span className="dialog-field-error">
                {tf(locale, 'app.directory.errors', { count: errors })}
              </span>
            ) : dirty ? (
              t(locale, 'app.directory.stay')
            ) : null
          }
        />
      )}
    </div>
  );
}

export function DesktopLanguageDetails(
  props: DirectoryContext & { options: { id: string; path: string }[] },
) {
  if (props.editing.startsWith('delete/')) return <DeleteLanguage context={props} />;
  if (props.editing === 'register')
    return <DesktopLanguageRegistration context={props} options={props.options} />;
  return <ProfileFields context={props} />;
}

function LanguageSummary({ context }: { context: DirectoryContext }) {
  const { model, language } = context;
  const locale = useLocale();
  const roles = (['object', 'working'] as const)
    .filter((role) => model.lists[role].some((row) => row.language.draftId === language.id))
    .map((role) => t(locale, `app.workspace.${role}Languages`));
  const fields = language.profile?.fields ?? {};
  const classification = ['language_type', 'family', 'subfamily', 'branch']
    .map((key) => profileDisplayValue(locale, key, fields[key] ?? ''))
    .filter(Boolean);
  const children = model.nodes.filter((node) => node.parentId === language.id);
  const dialects = new Set(
    children.filter((node) => node.varietyKind === 'dialect').map((node) => node.id),
  );
  const varieties = model.nodes.filter(
    (node) =>
      node.varietyKind === 'vernacular' &&
      (node.parentId === language.id || (node.parentId && dialects.has(node.parentId))),
  );
  const count = model.schemes.filter((scheme) => scheme.languageId === language.id).length;
  return (
    <div className="directory-language-summary">
      <span>{roles.join(' · ') || t(locale, 'app.directory.noRole')}</span>
      {classification.length > 0 && <span>{classification.join(' / ')}</span>}
      {(dialects.size > 0 || varieties.length > 0) && (
        <span>
          {tf(locale, 'app.directory.varietySummary', {
            dialects: dialects.size,
            varieties: varieties.length,
          })}
        </span>
      )}
      <span>{tf(locale, 'app.directory.schemeSummary', { count })}</span>
    </div>
  );
}
