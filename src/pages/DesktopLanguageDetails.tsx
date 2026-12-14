import { DesktopLanguageRegistration } from './DesktopLanguageRegistration';
import { useState, type ReactNode } from 'react';
import { type DirectoryContext, DirectoryFooter } from './DesktopLanguageDirectory';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { t, tf, useLocale } from '../i18n';
import type { DictKey } from '../i18n/dictKeys';

const choices: Record<string, string[]> = {
  scope: ['individual', 'macrolanguage', 'collection', 'special', 'private-use'],
  language_type: ['living', 'historical', 'extinct', 'ancient', 'constructed', 'special'],
  modality: ['spoken', 'signed', 'written', 'mixed'],
  macroarea: ['Africa', 'Eurasia', 'Papunesia', 'Australia', 'North America', 'South America'],
  official_status: ['national', 'regional', 'recognized_minority', 'none'],
  documentation_level: ['undocumented', 'marginally', 'fragmentary', 'fair', 'well_documented'],
  speaker_trend: ['growing', 'stable', 'shrinking', 'unknown'],
  endangerment_level: [
    'safe',
    'vulnerable',
    'definitely_endangered',
    'severely_endangered',
    'critically_endangered',
    'extinct',
  ],
  aes_status: ['not_endangered', 'threatened', 'shifting', 'moribund', 'nearly_extinct', 'extinct'],
  intergenerational_transmission: ['all_ages', 'adults_only', 'elderly_only', 'very_few', 'none'],
};
export function fieldLabel(locale: ReturnType<typeof useLocale>, key: string) {
  return t(locale, `app.directory.${key}` as DictKey);
}
export function ProfileField({
  field,
  value,
  read = false,
}: {
  field: string;
  value: string;
  read?: boolean;
}) {
  const locale = useLocale();
  const options = choices[field];
  const label = fieldLabel(locale, field);
  if (read)
    return (
      <div>
        <dt>{label}</dt>
        <dd>{value ? (options?.includes(value) ? fieldLabel(locale, value) : value) : '—'}</dd>
      </div>
    );
  return (
    <FormField label={label}>
      {options ? (
        <select name={field} defaultValue={value}>
          <option value="">—</option>
          {options.map((o) => (
            <option key={o} value={o}>
              {fieldLabel(locale, o)}
            </option>
          ))}
        </select>
      ) : field.endsWith('_json') ? (
        <textarea
          name={field}
          defaultValue={value}
          placeholder={field === 'notes_json' ? '' : t(locale, 'app.directory.lines')}
        />
      ) : (
        <input
          name={field}
          defaultValue={value}
          pattern={field === 'iso6393' ? '[a-z]{3}' : undefined}
        />
      )}
    </FormField>
  );
}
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
  const fields = language.profile?.fields ?? {};
  const keys = research ? usage : main;
  const notes = JSON.parse(fields.notes_json ?? '{}') as Record<string, string>;
  const noteLocale = Object.hasOwn(notes, locale) ? locale : 'und';
  const nameLocale = Object.hasOwn(language.name, locale)
    ? locale
    : Object.hasOwn(language.name, 'und')
      ? 'und'
      : locale;
  const items = keys.map((field) => (
    <ProfileField
      key={field}
      field={field}
      read={!editing}
      value={
        field === 'notes_json'
          ? (notes[noteLocale] ?? '')
          : field.endsWith('_json')
            ? (JSON.parse(fields[field] ?? '[]') as string[]).join('\n')
            : (fields[field] ?? '')
      }
    />
  ));
  if (!research)
    items.unshift(
      <ProfileField
        key="abbreviation"
        field="abbreviation"
        read={!editing}
        value={language.profile?.abbreviation ?? ''}
      />,
    );
  if (!editing) return <dl className="directory-grid">{items}</dl>;
  return (
    <form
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
      <div className="directory-grid">
        {!research && (
          <FormField label={t(locale, 'app.directory.name')}>
            <input name="name" defaultValue={label} required pattern=".*\S.*" />
          </FormField>
        )}
        {items}
      </div>
      <DirectoryFooter
        cancel={() => edit('')}
        title={t(locale, research ? 'app.directory.save' : 'app.directory.saveLanguage')}
      />
    </form>
  );
}
export function DesktopLanguageDetails(
  props: DirectoryContext & { roles: ReactNode; options: { id: string; path: string }[] },
) {
  const { language, edit, editing, label, save, options, model } = props;
  const locale = useLocale();
  const [parent, setParent] = useState(language.parentId ?? '');
  const allowed = options.filter((o) => {
    let id: string | null | undefined = o.id;
    while (id) {
      if (id === language.id) return false;
      id = model.nodes.find((n) => n.id === id)?.parentId;
    }
    return true;
  });
  if (editing === 'register')
    return <DesktopLanguageRegistration context={props} options={options} />;
  const roles = (['objectLanguages', 'workingLanguages'] as const).filter((k) =>
    model.snapshot?.[k].some((r) => r.languageId === language.id),
  );
  return (
    <>
      <header>
        <h2>{label}</h2>
        {!editing && (
          <>
            <PanelButton onClick={() => edit('register')}>
              {t(locale, 'app.directory.add')}
            </PanelButton>
            <PanelButton
              onClick={() => {
                setParent(language.parentId ?? '');
                edit('move');
              }}
            >
              {t(locale, 'app.directory.move')}
            </PanelButton>
            <PanelButton onClick={() => edit('profile')}>
              {t(locale, 'app.directory.edit')}
            </PanelButton>
          </>
        )}
      </header>
      {!editing && <p>{roles.map((r) => t(locale, `app.workspace.${r}`)).join(' · ')}</p>}
      {editing === 'move' ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            save({
              action: 'move',
              parentId: parent || null,
              ...(parent
                ? { parentRevision: model.nodes.find((n) => n.id === parent)!.revision! }
                : {}),
            });
          }}
        >
          <FormField label={t(locale, 'app.directory.parent')}>
            <select value={parent} onChange={(e) => setParent(e.target.value)}>
              <option value="">{t(locale, 'app.directory.root')}</option>
              {allowed.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.path}
                </option>
              ))}
            </select>
          </FormField>
          <p>
            {t(locale, 'app.directory.priorPath')}　
            {options.find((o) => o.id === language.id)?.path}
          </p>
          <p>{language.profile && tf(locale, 'app.directory.impact', language.profile.impact)}</p>
          <p>
            {t(locale, 'app.directory.path')}　
            {[allowed.find((o) => o.id === parent)?.path, label].filter(Boolean).join(' / ')}
          </p>
          <DirectoryFooter cancel={() => edit('')} title={t(locale, 'app.directory.move')} />
        </form>
      ) : (
        <ProfileFields context={props} />
      )}
      {!editing && (
        <details>
          <summary>{t(locale, 'app.directory.role')}</summary>
          {props.roles}
        </details>
      )}
    </>
  );
}
