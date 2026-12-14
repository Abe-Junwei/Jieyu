import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { dashboardTitle } from './desktopDashboardDisplay';
import { DirectoryDisclosure } from './DirectoryDisclosure';
import { DesktopLanguageRegistration } from './DesktopLanguageRegistration';
import { useState } from 'react';
import { DirectoryFooter } from './DirectoryFooter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { t, tf, useLocale } from '../i18n';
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
  const fieldRow = (field: string) => (
    <ProfileField key={field} field={field} read={!editing} value={valueFor(field)} />
  );
  const base = ['abbreviation', 'autonym', 'iso6393', 'glottocode'];
  const classification = main.slice(main.indexOf('language_type'), main.indexOf('language_code'));
  const codes = main.slice(main.indexOf('language_code'));
  if (!editing) {
    const parent = context.model.nodes.find((n) => n.id === language.parentId);
    return (
      <dl className="directory-properties">
        {research ? (
          usage.map(fieldRow)
        ) : (
          <>
            {base.filter((field) => field !== 'glottocode' || valueFor(field)).map(fieldRow)}
            <div>
              <dt>{t(locale, 'app.directory.parent')}</dt>
              <dd>
                {parent ? dashboardTitle(parent.name, locale) : t(locale, 'app.directory.root')}
              </dd>
            </div>
            <div>
              <dt>{t(locale, 'app.directory.orthographies')}</dt>
              <dd>
                {context.model.schemes
                  .filter((s) => s.languageId === language.id)
                  .map((s) => dashboardTitle(s.name, locale))
                  .join(' · ') || '—'}
              </dd>
            </div>
            {[...classification, ...codes].filter(valueFor).map(fieldRow)}
          </>
        )}
      </dl>
    );
  }
  return (
    <form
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
        {(research ? usage : base).map(fieldRow)}
      </div>
      {!research && (
        <div className="directory-groups">
          <DirectoryDisclosure title={t(locale, 'app.info.classification')}>
            <div className="directory-grid">{classification.map(fieldRow)}</div>
          </DirectoryDisclosure>
          <DirectoryDisclosure title={t(locale, 'app.info.codes')}>
            <div className="directory-grid">{codes.map(fieldRow)}</div>
          </DirectoryDisclosure>
        </div>
      )}
      {research && (
        <DirectoryFooter cancel={() => edit('')} title={t(locale, 'app.directory.save')} />
      )}
    </form>
  );
}
export function DesktopLanguageDetails(
  props: DirectoryContext & { options: { id: string; path: string }[] },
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
      {editing !== 'profile' && (
        <header>
          <h2>{label}</h2>
          {!editing && (
            <>
              <PanelButton
                variant="ghost"
                onClick={() => {
                  setParent(language.parentId ?? '');
                  edit('move');
                }}
              >
                {t(locale, 'app.directory.move')}
              </PanelButton>
              <PanelButton variant="ghost" onClick={() => edit('profile')}>
                {t(locale, 'app.directory.edit')}
              </PanelButton>
            </>
          )}
        </header>
      )}
      {!editing && <p>{roles.map((r) => t(locale, `app.workspace.${r}`)).join(' · ')}</p>}
      {editing === 'move' ? (
        <form
          onKeyDownCapture={protectCompositionEnter}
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
    </>
  );
}
