import { comparableForm } from './annotation/annotationCharacterVariants';
import { RemoveRecord } from './DesktopLanguageRecords';
import { useState } from 'react';
import { DirectoryFooter, type DirectoryContext } from './DesktopLanguageDirectory';
import { fieldLabel } from './DesktopLanguageDetails';
import { PanelButton } from '../components/ui/PanelButton';
import { FormField } from '../components/ui/FormField';
import { t, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
const options: Record<string, string[]> = {
  type: ['phonemic', 'phonetic', 'practical', 'historical', 'other'],
  direction: ['ltr', 'rtl', 'ttb', 'btt'],
  normalization: ['NFC', 'NFD', 'NFKC', 'NFKD', 'none'],
};
const keys = [
  'abbreviation',
  'type',
  'direction',
  'locale_tag',
  'region_tag',
  'variant_tag',
  'characters',
  'variantGroups',
  'normalization',
  'collation',
  'font',
  'notes',
] as const;
function CharacterList({
  characters,
  order,
  variants,
}: {
  characters: string;
  order: string;
  variants: string;
}) {
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const groups = variants
    .split('\n')
    .map((line) => line.trim().split(/\s+/))
    .filter((g): g is [string, ...string[]] => g.length > 1);
  const rank = new Map(order.split(/\s+/).map((ch, i) => [ch.normalize('NFC'), i]));
  const position = (ch: string) => rank.get(ch.normalize('NFC')) ?? rank.size;
  const term = comparableForm(query.trim(), groups);
  const values = characters
    .split(/\s+/)
    .filter((ch) => comparableForm(ch, groups).includes(term))
    .sort((a, b) => position(a) - position(b));
  return (
    <>
      <input
        className="panel-input"
        type="search"
        aria-label={t(locale, 'app.directory.findCharacter')}
        placeholder={t(locale, 'app.directory.findCharacter')}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <p aria-live="polite">{values.join(' ') || t(locale, 'app.directory.empty')}</p>
    </>
  );
}
export function DesktopSchemes({
  language,
  label,
  editing,
  edit,
  client,
  sessionId,
  model,
  run,
}: DirectoryContext) {
  const locale = useLocale();
  const [selected, select] = useState('');
  const snapshot = model.snapshot!;
  const schemes = model.schemes.filter((s) => s.languageId === language.id);
  const current = schemes.find((s) => s.id === selected) ?? schemes[0];
  const scheme = editing === 'new' ? undefined : current;
  const name = scheme ? dashboardTitle(scheme.name, locale) : '';
  const roles = (['objectLanguages', 'workingLanguages'] as const).filter((k) =>
    snapshot[k].some((row) => row.languageId === language.id),
  );
  const roleLabel = (r: (typeof roles)[number]) => t(locale, `app.workspace.${r}`);
  const caption = (key: string, value: string) =>
    key === 'normalization' && value !== 'none'
      ? value
      : options[key]?.includes(value)
        ? fieldLabel(locale, value)
        : value;
  if (editing === 'default' && scheme)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const role = new FormData(e.currentTarget).get('role');
          const apply = (k: (typeof roles)[number]) =>
            snapshot[k].map((row) =>
              row.languageId === language.id && (role === 'both' || role === k)
                ? { ...row, orthographyId: scheme.id }
                : row,
            );
          run(async (operationId) =>
            client.updateProjectMetadata(
              sessionId,
              {
                id: snapshot.id,
                expectedRevision: snapshot.revision,
                patch: {
                  newLanguages: [],
                  objectLanguages: apply('objectLanguages'),
                  workingLanguages: apply('workingLanguages'),
                },
              },
              operationId,
            ),
          );
        }}
      >
        <h2>
          {name} · {t(locale, 'app.directory.default')}
        </h2>
        <p>{t(locale, 'app.directory.scopeDefault')}</p>
        {roles.map((r) => (
          <label className="panel-radio" key={r}>
            <input
              type="radio"
              name="role"
              value={r}
              required
              defaultChecked={roles.length === 1}
            />
            {roleLabel(r)}
          </label>
        ))}
        {roles.length === 2 && (
          <label className="panel-radio">
            <input type="radio" name="role" value="both" />
            {t(locale, 'app.directory.both')}
          </label>
        )}
        <DirectoryFooter title={t(locale, 'app.directory.default')} cancel={() => edit('')} />
      </form>
    );
  if (editing)
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const data = new FormData(e.currentTarget);
          const get = (key: string) => String(data.get(key) ?? '').trim();
          const fields = Object.fromEntries(
            keys
              .filter((k) => get(k) !== (scheme?.fields?.[k] ?? ''))
              .map((k) => [k, get(k) || null]),
          );
          const version = scheme && Object.hasOwn(scheme.name, locale) ? locale : 'und';
          const input = { name: { [version]: get('name') }, scriptTag: get('script'), fields };
          run(async (operationId) => {
            if (scheme)
              await client.updateOrthography(
                sessionId,
                {
                  ...input,
                  id: scheme.id,
                  expectedRevision: scheme.revision!,
                },
                operationId,
              );
            else
              select(
                (
                  await client.createOrthography(
                    sessionId,
                    {
                      ...input,
                      languageId: language.id,
                      sourceType: 'user-custom',
                    },
                    operationId,
                  )
                ).id,
              );
          });
        }}
      >
        <h2>
          {name || t(locale, 'app.directory.newScheme')} · {label}
        </h2>
        <div className="directory-grid">
          <FormField label={t(locale, 'app.directory.name')}>
            <input required name="name" defaultValue={name} />
          </FormField>
          <FormField label={t(locale, 'app.directory.script')}>
            <input required name="script" defaultValue={scheme?.scriptTag ?? ''} />
          </FormField>
          {keys.map((key) => {
            const props = { name: key, defaultValue: scheme?.fields?.[key] ?? '' };
            return (
              <FormField
                key={key}
                label={
                  key === 'collation'
                    ? t(locale, 'app.directory.characterOrder')
                    : fieldLabel(locale, key)
                }
              >
                {options[key] ? (
                  <select {...props}>
                    <option value="">—</option>
                    {options[key].map((v) => (
                      <option key={v} value={v}>
                        {caption(key, v)}
                      </option>
                    ))}
                  </select>
                ) : ['notes', 'variantGroups', 'characters', 'collation'].includes(key) ? (
                  <textarea {...props} />
                ) : (
                  <input {...props} />
                )}
              </FormField>
            );
          })}
        </div>
        {scheme &&
          (scheme.references?.length ? (
            <p>
              {t(locale, 'app.directory.schemeInUse')}{' '}
              {scheme.references.map((k) => fieldLabel(locale, k)).join(' · ')}
            </p>
          ) : (
            <RemoveRecord
              remove={() =>
                run(async (operationId) => {
                  await client.updateOrthography(
                    sessionId,
                    {
                      id: scheme.id,
                      scriptTag: scheme.scriptTag,
                      expectedRevision: scheme.revision!,
                      remove: true,
                    },
                    operationId,
                  );
                  select('');
                })
              }
            />
          ))}
        <DirectoryFooter cancel={() => edit('')} title={t(locale, 'app.directory.saveScheme')} />
      </form>
    );
  return (
    <>
      <header>
        <h2>{label}</h2>
        <PanelButton onClick={() => edit('new')}>
          {t(locale, 'app.directory.newScheme')}
        </PanelButton>
      </header>
      {!scheme ? (
        <p>{t(locale, 'app.directory.empty')}</p>
      ) : (
        <>
          <FormField label={t(locale, 'app.directory.current')}>
            <select value={scheme.id} onChange={(e) => select(e.target.value)}>
              {schemes.map((s) => (
                <option key={s.id} value={s.id}>
                  {dashboardTitle(s.name, locale)} · {s.scriptTag}
                </option>
              ))}
            </select>
          </FormField>
          <header>
            <h2>{name}</h2>
            <PanelButton onClick={() => edit('default')}>
              {t(locale, 'app.directory.default')}
            </PanelButton>
            <PanelButton onClick={() => edit('scheme')}>
              {t(locale, 'app.directory.edit')}
            </PanelButton>
          </header>
          <dl className="directory-grid">
            <div>
              <dt>{t(locale, 'app.directory.script')}</dt>
              <dd>{scheme.scriptTag}</dd>
            </div>
            <div>
              <dt>{t(locale, 'app.directory.role')}</dt>
              <dd>
                {roles
                  .filter((k) =>
                    snapshot[k].some(
                      (x) => x.languageId === language.id && x.orthographyId === scheme.id,
                    ),
                  )
                  .map(roleLabel)
                  .join(' · ') || '—'}
              </dd>
            </div>
            {keys.map((k) => (
              <div key={k}>
                <dt>{fieldLabel(locale, k)}</dt>
                <dd>
                  {k === 'characters' && scheme.fields?.characters ? (
                    <CharacterList
                      key={scheme.id}
                      characters={scheme.fields.characters}
                      order={scheme.fields.collation ?? ''}
                      variants={scheme.fields.variantGroups ?? ''}
                    />
                  ) : (
                    caption(k, scheme.fields?.[k] ?? '—')
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
    </>
  );
}
