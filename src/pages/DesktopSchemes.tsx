import { bindingChanges } from './languageDirectoryOptions';
import { SchemeDefaultForm } from './SchemeDefaultForm';
import { SchemeEditor, schemeCaption } from './SchemeEditor';
import { CharacterList } from './OrthographyCharacterList';
import { FormGrid, FormDeleteConfirmation, FormSectionHeading } from '../components/ui/FormLayout';
import { FormDisclosure } from '../components/ui/FormDisclosure';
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
  failure,
  clearFailure,
  saving,
}: DirectoryContext & { selected: string }) {
  const locale = useLocale();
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
        blocked={!!inUse}
        onCancel={() => edit('scheme', '[data-remove-scheme]')}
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
  if (editing)
    return (
      <SchemeEditor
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
          scheme && (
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
    return (
      <div className="scheme-empty">
        <h2 tabIndex={-1}>{label}</h2>
        <p>{t(locale, 'app.directory.schemeEmpty')}</p>
      </div>
    );
  const fields = scheme.fields ?? {};
  const property = (title: string, value: string) => (
    <dl key={title}>
      <dt>{title}</dt>
      <dd>{value}</dd>
    </dl>
  );
  const show = (key: keyof typeof fields) =>
    fields[key] ? property(fieldLabel(locale, key), caption(key, fields[key])) : null;
  const reason = bindings.defaultsChanged
    ? 'app.directory.saveBindingsFirst'
    : !roles.length
      ? 'app.directory.schemeNeedsRole'
      : null;
  return (
    <div className="scheme-profile">
      <header className="directory-language-heading">
        <div className="scheme-title">
          <h2>{name}</h2>
          <p>{label}</p>
        </div>
        <PanelButton
          variant="ghost"
          data-scheme-default
          disabled={!!reason || defaults.length === roles.length}
          onClick={() => edit('default')}
        >
          {t(locale, 'app.directory.default')}
        </PanelButton>
        {defaults.length > 0 && (
          <PanelButton
            variant="ghost"
            data-clear-default
            disabled={!!reason}
            onClick={() => edit('clearDefault')}
          >
            {t(locale, 'app.directory.clearDefault')}
          </PanelButton>
        )}
        <PanelButton variant="ghost" data-scheme-edit onClick={() => edit('scheme')}>
          {t(locale, 'app.directory.edit')}
        </PanelButton>
      </header>
      {reason && <p>{t(locale, reason)}</p>}
      {fields.characters && (
        <div className="scheme-example">
          <FormSectionHeading>{t(locale, 'app.info.example')}</FormSectionHeading>
          <CharacterList
            key={scheme.id}
            characters={fields.characters}
            order={fields.collation ?? ''}
            variants={fields.variantGroups ?? ''}
          />
        </div>
      )}
      <FormDisclosure title={t(locale, 'app.metadata.basic')} initial>
        <FormGrid>
          {property(t(locale, 'app.directory.script'), scheme.scriptTag)}
          {property(
            t(locale, 'app.directory.schemeDefaultFor'),
            defaults.map(roleLabel).join(' · ') || '—',
          )}
          {show('abbreviation')}
          {show('type')}
          {show('font')}
        </FormGrid>
      </FormDisclosure>
      {(fields.direction || fields.normalization) && (
        <FormDisclosure title={t(locale, 'app.info.schemeSettings')} initial>
          <FormGrid>
            {show('direction')}
            {show('normalization')}
          </FormGrid>
        </FormDisclosure>
      )}
      {(fields.variantGroups || fields.collation) && (
        <FormDisclosure title={t(locale, 'app.directory.schemeCharacters')}>
          <FormGrid>
            {show('variantGroups')}
            {show('collation')}
          </FormGrid>
        </FormDisclosure>
      )}
      {(fields.locale_tag || fields.region_tag || fields.variant_tag) && (
        <FormDisclosure title={t(locale, 'app.directory.schemeTags')}>
          <FormGrid>
            {show('locale_tag')}
            {show('region_tag')}
            {show('variant_tag')}
          </FormGrid>
        </FormDisclosure>
      )}
      {fields.notes && (
        <FormDisclosure title={t(locale, 'app.directory.notes')} initial>
          <p className="scheme-notes">{fields.notes}</p>
        </FormDisclosure>
      )}
    </div>
  );
}
