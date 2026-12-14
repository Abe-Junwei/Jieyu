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
  asChild = false,
}: {
  context: DirectoryContext;
  options: { id: string; path: string }[];
  asChild?: boolean;
}) {
  const { host, model, run, edit, client, sessionId } = context;
  const locale = useLocale();
  const [name, setName] = useState('');
  const [catalogLanguage, setCatalogLanguage] = useState<CreationCatalogLanguage | null>(null);
  const [code, setCode] = useState('');
  const [reuse, setReuse] = useState('');
  const snapshot = model.snapshot!;
  const parentRole = snapshot.objectLanguages.some((row) => row.languageId === context.language.id)
    ? snapshot.workingLanguages.some((row) => row.languageId === context.language.id)
      ? 'both'
      : 'objectLanguages'
    : 'workingLanguages';
  const matches =
    code && !asChild
      ? options.filter((o) => model.nodes.some((n) => n.id === o.id && n.iso6393 === code))
      : [];
  return (
    <form
      onKeyDownCapture={protectCompositionEnter}
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        const role = data.get('role');
        const parentId = asChild ? context.language.id : String(data.get('parent') ?? '');
        const draftId = reuse || crypto.randomUUID();
        const members = (k: 'objectLanguages' | 'workingLanguages') => {
          const rows = snapshot[k];
          if ((role !== k && role !== 'both') || rows.some((r) => r.languageId === draftId))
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
                        ...(parentId ? { parentId } : {}),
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
          if (asChild) return { revision: result.revision };
          const select =
            reuse ||
            (role === 'workingLanguages' ? result.workingLanguages : result.objectLanguages).at(-1)!
              .languageId;
          return { select, revision: result.revision };
        });
      }}
    >
      <h2>{t(locale, asChild ? 'app.directory.addChild' : 'app.directory.add')}</h2>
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
      {asChild && (
        <FormField label={t(locale, 'app.directory.parent')}>
          <input readOnly value={context.label} />
        </FormField>
      )}
      {!asChild && !reuse && (
        <FormField label={t(locale, 'app.directory.parent')}>
          <select name="parent" defaultValue={context.language.parentId ?? ''}>
            <option value="">{t(locale, 'app.directory.root')}</option>
            {options.map((o) => (
              <option key={o.id} value={o.id}>
                {o.path}
              </option>
            ))}
          </select>
        </FormField>
      )}
      <FormField label={t(locale, 'app.directory.role')}>
        <select name="role" defaultValue={asChild ? parentRole : 'objectLanguages'}>
          <option value="objectLanguages">{t(locale, 'app.workspace.objectLanguages')}</option>
          <option value="workingLanguages">{t(locale, 'app.workspace.workingLanguages')}</option>
          <option value="both">{t(locale, 'app.directory.both')}</option>
        </select>
      </FormField>
      <DirectoryFooter title={t(locale, 'app.directory.saveLanguage')} cancel={() => edit('')} />
    </form>
  );
}
