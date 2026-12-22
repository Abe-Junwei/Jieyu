import { featureFlags } from '../ai/config/featureFlags';
import { SchemeDefaultSwitch } from './SchemeDefaultSwitch';
import { bindingChanges } from './languageDirectoryOptions';
import { SchemeDefaultForm } from './SchemeDefaultForm';
import { SchemeEditor, schemeCaption } from './SchemeEditor';
import { CharacterList } from './OrthographyCharacterList';
import { FormGrid, FormDeleteConfirmation } from '../components/ui/FormLayout';
import { FormDisclosure, FormDisclosureState } from '../components/ui/FormDisclosure';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { fieldLabel } from './LanguageProfileField';
import { PanelButton } from '../components/ui/PanelButton';

import { t, tf, useLocale } from '../i18n';
import { dashboardTitle } from './desktopDashboardDisplay';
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
  failure,
  clearFailure,
  saving,
}: DirectoryContext & { selected: string; select: (id: string) => void }) {
  const locale = useLocale();
  const modern = featureFlags.desktopProjectInfoLayoutEnabled;
  const snapshot = model.snapshot!;
  const bindings = bindingChanges(model, language.id);
  const schemes = model.schemes.filter((s) => s.languageId === language.id);
  const current = schemes.find((s) => s.id === selected) ?? schemes[0];
  const scheme = editing === 'new' ? undefined : current;
  const name = scheme ? dashboardTitle(scheme.name, locale) : '';
  const roles = (['objectLanguages', 'workingLanguages'] as const).filter((k) =>
    snapshot[k].some((row) => row.languageId === language.id),
  );
  const roleLabel = (r: (typeof roles)[number]) => t(locale, `app.workspace.${r}`);
  const caption = schemeCaption(locale);
  const inUse = scheme && (scheme.references?.length || bindings.uses(scheme.id));
  const defaults = roles.filter((k) =>
    snapshot[k].some((row) => row.languageId === language.id && row.orthographyId === scheme?.id),
  );
  if (editing === 'removeScheme' && scheme)
    return (
      <FormDeleteConfirmation
        title={tf(locale, 'app.directory.removeSchemeTitle', { name })}
        description={t(
          locale,
          inUse ? 'app.directory.schemeInUse' : 'app.directory.removeSchemeHint',
        )}
        confirm={t(locale, 'app.directory.removeScheme')}
        blocked={inUse && modern ? 'referenced' : !!inUse}
        onCancel={() => edit('', '[data-remove-scheme]')}
        onConfirm={() =>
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
            const index = schemes.indexOf(scheme);
            return { schemeId: schemes[index + 1]?.id ?? schemes[index - 1]?.id ?? '' };
          })
        }
      />
    );
  if ((editing === 'default' || editing === 'clearDefault') && scheme)
    return (
      <SchemeDefaultForm
        schemeId={editing === 'clearDefault' ? null : scheme.id}
        {...{
          name,
          roles: editing === 'clearDefault' ? defaults : roles,
          language,
          label,
          client,
          sessionId,
          model,
          edit,
          run,
          clearFailure,
          failure,
          saving,
        }}
      />
    );
  if (!scheme && editing !== 'new') return null;
  const editor = (
    <SchemeEditor
      compact={modern && !!scheme}
      key={scheme?.id ?? 'new'}
      {...(scheme ? { onDirty: model.setRecordOpen } : {})}
      label={label}
      scheme={scheme}
      failure={failure}
      saving={saving}
      clearFailure={clearFailure}
      cancel={() => edit('')}
      save={(input) => {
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
          else {
            const created = await client.createOrthography(
              sessionId,
              { ...input, languageId: language.id, sourceType: 'user-custom' },
              operationId,
            );
            return { schemeId: created.id };
          }
          return { schemeId: scheme.id };
        });
      }}
      removal={(dirty) =>
        scheme &&
        !modern && (
          <div className="scheme-removal">
            {inUse ? (
              <p>{t(locale, 'app.directory.schemeInUse')}</p>
            ) : (
              <>
                {dirty && <p>{t(locale, 'app.directory.schemeSaveBeforeRemove')}</p>}
                <PanelButton
                  variant="ghost"
                  data-remove-scheme
                  disabled={dirty}
                  onClick={() => edit('removeScheme')}
                >
                  {t(locale, 'app.directory.delete')}
                </PanelButton>
              </>
            )}
          </div>
        )
      }
    />
  );
  if (!scheme)
    return modern ? (
      <FormDisclosureState.Provider value={null}>{editor}</FormDisclosureState.Provider>
    ) : (
      editor
    );
  const fields = scheme.fields ?? {};
  const property = (title: string, value: string) => (
    <dl key={title}>
      <dt>{title}</dt>
      <dd>{value}</dd>
    </dl>
  );
  const show = (key: keyof typeof fields) =>
    fields[key]
      ? property(fieldLabel(locale, key), caption(key, fields[key]))
      : modern
        ? property(fieldLabel(locale, key), '—')
        : null;
  const example = fields.characters && (
    <FormDisclosure title={t(locale, 'app.info.example')} initial={modern}>
      <div className="scheme-example">
        <CharacterList
          key={scheme.id}
          characters={fields.characters}
          order={fields.collation ?? ''}
          variants={fields.variantGroups ?? ''}
          font={featureFlags.desktopOrthographyRulesEnabled ? (fields.font ?? '') : ''}
        />
      </div>
    </FormDisclosure>
  );
  const reason = bindings.defaultsChanged
    ? 'app.directory.saveBindingsFirst'
    : !roles.length
      ? 'app.directory.schemeNeedsRole'
      : null;
  return (
    <>
      <div className="scheme-profile">
        <header className="directory-language-heading">
          <div className="scheme-title">
            {schemes.length === 1 ? (
              <h2>{name}</h2>
            ) : (
              <select
                className="select-caret"
                aria-label={t(locale, 'app.directory.orthographies')}
                value={scheme.id}
                disabled={model.recordOpen}
                onChange={(event) => select(event.target.value)}
              >
                {schemes.map((item) => (
                  <option key={item.id} value={item.id}>
                    {dashboardTitle(item.name, locale)} · {item.scriptTag}
                  </option>
                ))}
              </select>
            )}
          </div>
          {modern ? (
            <SchemeDefaultSwitch
              {...{ roles, defaults, language, model, client, sessionId, run }}
              schemeId={scheme.id}
              blocked={model.recordOpen || !!reason}
            />
          ) : (
            <>
              <PanelButton
                variant="ghost"
                data-scheme-default
                disabled={model.recordOpen || !!reason || defaults.length === roles.length}
                onClick={() => edit('default')}
              >
                {t(locale, 'app.directory.default')}
              </PanelButton>
              {defaults.length > 0 && (
                <PanelButton
                  variant="ghost"
                  data-clear-default
                  disabled={model.recordOpen || !!reason}
                  onClick={() => edit('clearDefault')}
                >
                  {t(locale, 'app.directory.clearDefault')}
                </PanelButton>
              )}
            </>
          )}
        </header>
        {reason && <p>{t(locale, reason)}</p>}
        <FormGrid>
          {property(t(locale, 'app.directory.script'), scheme.scriptTag)}
          {property(
            t(locale, 'app.directory.schemeDefaultFor'),
            defaults.map(roleLabel).join(' · ') || '—',
          )}
          {show('type')}
          {show('direction')}
          {show('normalization')}
          {show('font')}
        </FormGrid>
        {!modern && example}
      </div>
      {editor}
      {modern && example}
      {modern && !featureFlags.desktopOrthographyRulesEnabled && scheme && !editing && (
        <PanelButton
          className="detail-end-action"
          variant="danger-subtle"
          data-remove-scheme
          disabled={model.recordOpen}
          onClick={() => edit('removeScheme')}
        >
          {t(locale, 'app.directory.removeScheme')}
        </PanelButton>
      )}
    </>
  );
}
