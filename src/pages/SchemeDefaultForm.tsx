import { useState } from 'react';
import { FormActionBar, FormSaveStatus, FormSectionHeading } from '../components/ui/FormLayout';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { t, useLocale } from '../i18n';

export function SchemeDefaultForm({
  schemeId,
  name,
  roles,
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
}: Pick<
  DirectoryContext,
  | 'language'
  | 'label'
  | 'client'
  | 'sessionId'
  | 'model'
  | 'edit'
  | 'run'
  | 'clearFailure'
  | 'failure'
  | 'saving'
> & {
  schemeId: string | null;
  name: string;
  roles: Array<'objectLanguages' | 'workingLanguages'>;
}) {
  const locale = useLocale();
  const roleLabel = t(
    locale,
    schemeId === null ? 'app.directory.clearDefault' : 'app.directory.schemeDefaultFor',
  );
  const snapshot = model.snapshot!;
  const [missingRole, setMissingRole] = useState(false);
  return (
    <form
      className="scheme-editor"
      onChange={clearFailure}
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
              ? { ...row, orthographyId: schemeId }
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
      <header className="directory-language-heading">
        <h2>{name}</h2>
        <span className="directory-language-summary">{label}</span>
      </header>
      <FormSectionHeading>{roleLabel}</FormSectionHeading>
      <div className="language-role-checks" role="radiogroup" aria-label={roleLabel}>
        {roles.map((r) => (
          <label className="panel-radio" key={r}>
            <input
              type="radio"
              name="role"
              value={r}
              onChange={() => setMissingRole(false)}
              defaultChecked={roles.length === 1}
            />
            {t(locale, `app.workspace.${r}`)}
          </label>
        ))}
        {roles.length === 2 && (
          <label className="panel-radio">
            <input type="radio" name="role" value="both" onChange={() => setMissingRole(false)} />
            {t(locale, 'app.directory.both')}
          </label>
        )}
      </div>
      <p>{t(locale, 'app.directory.scopeDefault')}</p>
      <FormActionBar
        disabled={false}
        status={
          <FormSaveStatus
            error={failure || (missingRole ? t(locale, 'app.directory.roleError') : undefined)}
            message={saving ? t(locale, 'app.directory.saving') : undefined}
          />
        }
        title={t(
          locale,
          schemeId === null ? 'app.directory.clearDefault' : 'app.directory.default',
        )}
        cancel={() => {
          setMissingRole(false);
          edit('');
        }}
      />
    </form>
  );
}
