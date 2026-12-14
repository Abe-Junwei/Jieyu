import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { useState } from 'react';
import { CharacterList } from './OrthographyCharacterList';
import { RemoveRecord } from './DesktopLanguageRecords';
import { DirectoryFooter } from './DirectoryFooter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { fieldLabel } from './LanguageProfileField';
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
export function DesktopSchemes({
  language,
  label,
  editing,
  edit,
  client,
  sessionId,
  model,
  run,
  selected,
  select,
}: DirectoryContext & { selected: string; select: (id: string) => void }) {
  const locale = useLocale();
  const [missingRole, setMissingRole] = useState(false);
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
        onKeyDownCapture={protectCompositionEnter}
        onSubmit={(e) => {
          e.preventDefault();
          const role = new FormData(e.currentTarget).get('role');
          if (!role) {
            setMissingRole(true);
            e.currentTarget.querySelector('input')?.focus();
            return;
          }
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
        {missingRole && (
          <span role="alert" className="dialog-field-error">
            {t(locale, 'app.directory.roleError')}
          </span>
        )}
        {roles.map((r) => (
          <label className="panel-radio" key={r}>
            <input
              type="radio"
              name="role"
              value={r}
              onChange={() => setMissingRole(false)}
              defaultChecked={roles.length === 1}
            />
            {roleLabel(r)}
          </label>
        ))}
        {roles.length === 2 && (
          <label className="panel-radio">
            <input type="radio" name="role" value="both" onChange={() => setMissingRole(false)} />
            {t(locale, 'app.directory.both')}
          </label>
        )}
        <DirectoryFooter
          title={t(locale, 'app.directory.default')}
          cancel={() => {
            setMissingRole(false);
            edit('');
          }}
        />
      </form>
    );
  if (editing)
    return (
      <form
        onKeyDownCapture={protectCompositionEnter}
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
        <DirectoryFooter
          heading={name || t(locale, 'app.directory.newScheme')}
          cancel={() => edit('')}
          title={t(locale, 'app.directory.saveScheme')}
        />
        <p>{label}</p>
        <div className="directory-grid">
          <FormField label={t(locale, 'app.directory.name')}>
            <DirectoryInput required pattern=".*\S.*" name="name" defaultValue={name} />
          </FormField>
          <FormField label={t(locale, 'app.directory.script')}>
            <DirectoryInput
              required
              pattern=".*\S.*"
              name="script"
              defaultValue={scheme?.scriptTag ?? ''}
            />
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
      </form>
    );
  return (
    <>
      {!scheme ? (
        <p>{t(locale, 'app.directory.empty')}</p>
      ) : (
        <>
          <header>
            <h2>{name}</h2>
            <PanelButton variant="ghost" onClick={() => edit('default')}>
              {t(locale, 'app.directory.default')}
            </PanelButton>
            <PanelButton variant="ghost" onClick={() => edit('scheme')}>
              {t(locale, 'app.directory.edit')}
            </PanelButton>
          </header>
          <p>
            {label} · {scheme.scriptTag}
          </p>
          {scheme.fields?.characters && (
            <div className="scheme-example">
              <h3>{t(locale, 'app.info.example')}</h3>
              <CharacterList
                key={scheme.id}
                characters={scheme.fields.characters}
                order={scheme.fields.collation ?? ''}
                variants={scheme.fields.variantGroups ?? ''}
              />
            </div>
          )}
          <h3>{t(locale, 'app.info.schemeSettings')}</h3>
          <dl className="directory-properties">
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
            {keys
              .filter((k) => k !== 'characters' && scheme.fields?.[k])
              .map((k) => (
                <div key={k}>
                  <dt>{fieldLabel(locale, k)}</dt>
                  <dd>{caption(k, scheme.fields?.[k] ?? '')}</dd>
                </div>
              ))}
          </dl>
        </>
      )}
    </>
  );
}
