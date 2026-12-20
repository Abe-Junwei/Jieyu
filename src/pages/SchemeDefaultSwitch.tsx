import { useState } from 'react';
import { FormSwitch } from '../components/ui/FormSwitch';
import { t, useLocale } from '../i18n';
import type { DirectoryContext } from './projectDirectoryTypes';
type Role = 'objectLanguages' | 'workingLanguages';

export function SchemeDefaultSwitch({
  roles,
  defaults,
  schemeId,
  language,
  model,
  client,
  sessionId,
  run,
  blocked,
}: Pick<DirectoryContext, 'model' | 'language' | 'client' | 'sessionId' | 'run'> & {
  roles: Role[];
  defaults: Role[];
  schemeId: string;
  blocked: boolean;
}) {
  const locale = useLocale();
  const [selected, setSelected] = useState<Role>('objectLanguages');
  const role = roles.includes(selected) ? selected : roles[0];
  const snapshot = model.snapshot!;
  return (
    <>
      {roles.length > 1 && (
        <select
          className="select-caret"
          aria-label={t(locale, 'app.directory.role')}
          value={role}
          disabled={blocked}
          onChange={(e) => setSelected(e.target.value as Role)}
        >
          {roles.map((key) => (
            <option key={key} value={key}>
              {t(locale, `app.workspace.${key}`)}
            </option>
          ))}
        </select>
      )}
      <FormSwitch
        label={t(locale, 'app.projectInfo.default')}
        checked={!!role && defaults.includes(role)}
        disabled={blocked || !role || !!model.conflict || model.failed}
        onChange={(checked) => {
          if (!role) return;
          const update = (key: Role) =>
            snapshot[key].map((row) =>
              key === role && row.languageId === language.id
                ? { ...row, orthographyId: checked ? schemeId : null }
                : row,
            );
          run(async (operationId) => {
            const result = await client
              .updateProjectMetadata(
                sessionId,
                {
                  id: snapshot.id,
                  expectedRevision: snapshot.revision,
                  patch: {
                    newLanguages: [],
                    objectLanguages: update('objectLanguages'),
                    workingLanguages: update('workingLanguages'),
                  },
                },
                operationId,
              )
              .catch((error: unknown) => {
                if (
                  error instanceof Error &&
                  error.message.includes('metadata revision conflict')
                ) {
                  // Refresh against the original baseline to show the existing conflict UI.
                  return snapshot;
                }
                throw error;
              });
            return { revision: result.revision, switched: true };
          });
        }}
      />
    </>
  );
}
