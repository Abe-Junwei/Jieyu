import { RoleChecks } from './LanguageBindings';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { useState } from 'react';
import { DirectoryFooter } from './DirectoryFooter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { DesktopCreationLanguageField } from '../components/desktop/DesktopCreationLanguageField';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import { FormField } from '../components/ui/FormField';
import { useLocale, t } from '../i18n';

export function DesktopLanguageRegistration({
  context,
  options,
}: {
  context: DirectoryContext;
  options: { id: string; path: string }[];
}) {
  const { host, model, run, edit, client, sessionId } = context;
  const locale = useLocale();
  const [name, setName] = useState('');
  const [catalogLanguage, setCatalogLanguage] = useState<CreationCatalogLanguage | null>(null);
  const [code, setCode] = useState('');
  const [reuse, setReuse] = useState('');
  const [roles, setRoles] = useState({ object: true, working: false });
  const snapshot = model.snapshot!;
  const matches = code
    ? options.filter((option) =>
        model.nodes.some((node) => node.id === option.id && node.iso6393 === code),
      )
    : [];
  return (
    <form
      data-project-close-draft={true}
      onKeyDownCapture={protectCompositionEnter}
      onSubmit={(e) => {
        e.preventDefault();
        if (!roles.object && !roles.working) return;
        const draftId = reuse || crypto.randomUUID();
        const members = (k: 'objectLanguages' | 'workingLanguages') => {
          const rows = snapshot[k];
          if (
            !(k === 'objectLanguages' ? roles.object : roles.working) ||
            rows.some((r) => r.languageId === draftId)
          )
            return rows;
          return [...rows, { languageId: draftId, orthographyId: null }];
        };
        run(async (operationId) => {
          const result = await client.updateProjectMetadata(
            sessionId,
            {
              id: snapshot.id,
              expectedRevision: snapshot.revision,
              patch: {
                objectLanguages: members('objectLanguages'),
                workingLanguages: members('workingLanguages'),
                newLanguages: reuse
                  ? []
                  : [
                      {
                        draftId,
                        definition: catalogLanguage?.definition ?? {
                          name: { und: name.trim() },
                          sourceType: 'user-custom',
                          ...(code ? { iso6393: code } : {}),
                        },
                      },
                    ],
              },
            },
            operationId,
          );
          const select =
            reuse ||
            (roles.object ? result.objectLanguages : result.workingLanguages).at(-1)!.languageId;
          return { select, revision: result.revision };
        });
      }}
    >
      <h2>{t(locale, 'app.directory.add')}</h2>
      <DesktopCreationLanguageField
        host={host}
        label={t(locale, 'app.directory.lookupLanguage')}
        selected={[]}
        local={[]}
        disabled={model.busy || model.unknown}
        closeOnSelect
        onChange={(rows) => {
          const picked = rows[0]?.language;
          if (!picked) return;
          setCatalogLanguage(picked);
          setName(picked.label);
          setCode(picked.iso6393 ?? '');
          setReuse('');
        }}
      />
      <FormField label={t(locale, 'app.directory.iso6393')}>
        <DirectoryInput
          value={code}
          pattern="[a-z]{3}"
          maxLength={3}
          onChange={(e) => {
            setCatalogLanguage(null);
            setCode(e.target.value.toLowerCase());
            setReuse('');
          }}
        />
      </FormField>
      {matches.length > 0 && (
        <>
          <p>{t(locale, 'app.directory.nameConflict')}</p>
          <FormField label={t(locale, 'app.directory.select')}>
            <select value={reuse} onChange={(e) => setReuse(e.target.value)}>
              <option value="">{t(locale, 'app.directory.add')}</option>
              {matches.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.path}
                </option>
              ))}
            </select>
          </FormField>
        </>
      )}
      <FormField label={t(locale, 'app.directory.name')}>
        <DirectoryInput
          name="name"
          required
          disabled={!!reuse}
          pattern=".*\S.*"
          value={name}
          onChange={(event) => {
            setCatalogLanguage(null);
            setName(event.target.value);
          }}
        />
      </FormField>
      <div role="group" aria-label={t(locale, 'app.directory.role')}>
        <h3>{t(locale, 'app.directory.role')}</h3>
        <RoleChecks
          checked={(role) => roles[role]}
          change={(role, on) => setRoles((prev) => ({ ...prev, [role]: on }))}
        />
      </div>
      <DirectoryFooter
        saveDisabled={!roles.object && !roles.working}
        title={t(locale, 'app.directory.saveLanguage')}
        cancel={() => edit('')}
      />
    </form>
  );
}
