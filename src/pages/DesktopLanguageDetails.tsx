import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { DirectoryDisclosure } from './DirectoryDisclosure';
import { DesktopLanguageChildren } from './DesktopLanguageChildren';
import { DesktopLanguageRegistration } from './DesktopLanguageRegistration';
import { useId } from 'react';
import { DirectoryFooter } from './DirectoryFooter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { FormField } from '../components/ui/FormField';
import { t, useLocale } from '../i18n';
import { ProfileField } from './LanguageProfileField';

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
  'classification_path',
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
  const { language, editing, edit, label, save } = context;
  const locale = useLocale();
  const formId = useId();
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
  return (
    <>
      <form
        id={formId}
        className={research ? undefined : 'directory-language-profile'}
        inert={editing === 'child'}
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
        {!research && (
          <DirectoryFooter
            heading={label}
            cancelDisabled={editing === 'child'}
            saveDisabled={editing === 'child' || !context.model.recordOpen}
            cancel={() => edit('')}
            title={t(locale, 'app.directory.saveLanguage')}
          />
        )}
        <div className="directory-grid">
          {!research && (
            <FormField label={t(locale, 'app.directory.name')}>
              <DirectoryInput name="name" defaultValue={label} required pattern=".*\S.*" />
            </FormField>
          )}
          {(research ? usage : base).map((field) => fieldRow(field))}
        </div>
        {research && (
          <DirectoryFooter cancel={() => edit('')} title={t(locale, 'app.directory.save')} />
        )}
      </form>
      {/* The profile fields below use formId so the dialect form can save independently. */}
      {!research && (
        <div className="directory-groups">
          <DesktopLanguageChildren context={context} />
          <div inert={editing === 'child'} onKeyDownCapture={protectCompositionEnter}>
            <DirectoryDisclosure title={t(locale, 'app.info.classification')}>
              <div className="directory-grid">
                {classification.map((field) => fieldRow(field, formId))}
              </div>
            </DirectoryDisclosure>
            <DirectoryDisclosure title={t(locale, 'app.info.codes')}>
              <div className="directory-grid">{codes.map((field) => fieldRow(field, formId))}</div>
            </DirectoryDisclosure>
          </div>
        </div>
      )}
    </>
  );
}

export function DesktopLanguageDetails(
  props: DirectoryContext & { options: { id: string; path: string }[] },
) {
  if (props.editing === 'register')
    return <DesktopLanguageRegistration context={props} options={props.options} />;
  return <ProfileFields context={props} />;
}
