import {
  LanguageIdentityChoice,
  identityMatches,
  newLanguageDefinition,
} from '../components/desktop/LanguageIdentityChoice';
import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { validDesktopFields } from './desktopCustomFieldDraft';
import { RoleChecks } from './LanguageBindings';
import { hasChildLanguage, parentMapFromNodes } from '../desktop/languageRoleNormalize';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { useState } from 'react';
import { DirectoryFooter } from './DirectoryFooter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { DesktopCreationLanguageField } from '../components/desktop/DesktopCreationLanguageField';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import { FormField } from '../components/ui/FormField';
import { useLocale, t } from '../i18n';

export function DesktopLanguageRegistration({ context }: { context: DirectoryContext }) {
  const { host, model, run, edit, client, sessionId } = context;
  const locale = useLocale();
  const [name, setName] = useState('');
  const [catalogLanguage, setCatalogLanguage] = useState<CreationCatalogLanguage | null>(null);
  const [code, setCode] = useState('');
  const [glotto, setGlotto] = useState('');
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [attempt, setAttempt] = useState(0);
  const required = model.languageDefinitions.filter((field) => field.required);
  const [selection, setReuse] = useState('');
  const [roles, setRoles] = useState({ object: true, working: false });
  const snapshot = model.snapshot!;
  const conflict = identityMatches(model.catalog, name, code, glotto);
  const reuse = conflict.matches.find((row) => row.draftId === selection)?.draftId;
  const subdivided = !!reuse && hasChildLanguage(reuse, parentMapFromNodes(model.nodes));
  const asObject = roles.object && !subdivided;
  const blocked = (!asObject && !roles.working) || (!!conflict.occupied && !reuse);
  return (
    <form
      data-project-close-draft={true}
      onKeyDownCapture={protectCompositionEnter}
      onSubmit={(e) => {
        e.preventDefault();
        if (blocked) return;
        if (!reuse && !validDesktopFields(required, values)) {
          setAttempt((value) => value + 1);
          return;
        }
        const draftId = reuse || crypto.randomUUID();
        const members = (k: 'objectLanguages' | 'workingLanguages') => {
          const rows = snapshot[k];
          if (
            !(k === 'objectLanguages' ? asObject : roles.working) ||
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
                        definition: newLanguageDefinition(
                          catalogLanguage ?? undefined,
                          name.trim().normalize(),
                          code,
                          glotto,
                          values,
                        ),
                      },
                    ],
              },
            },
            operationId,
          );
          const select =
            reuse ||
            (asObject ? result.objectLanguages : result.workingLanguages).at(-1)!.languageId;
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
          setGlotto(picked.definition.glottocode ?? '');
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
      <FormField label={t(locale, 'app.directory.glottocode')}>
        <DirectoryInput
          name="glottocode"
          pattern="[a-z]{4}[0-9]{4}"
          value={glotto}
          onChange={(e) => {
            setGlotto(e.target.value.trim().toLowerCase());
            setReuse('');
            context.clearFailure();
          }}
        />
      </FormField>
      <LanguageIdentityChoice conflict={conflict} reuse={reuse ?? ''} onReuse={setReuse} />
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
      {!reuse && (
        <DesktopCustomFields
          host={host}
          sessionId={sessionId}
          definitions={required}
          values={values}
          onChange={setValues}
          disabled={context.saving}
          inlineErrors
          validationAttempt={attempt}
        />
      )}
      <div role="group" aria-label={t(locale, 'app.directory.role')}>
        <h3>{t(locale, 'app.directory.role')}</h3>
        <RoleChecks
          checked={(role) => (role === 'object' ? asObject : roles.working)}
          locked={subdivided ? 'object' : undefined}
          change={(role, on) => setRoles((prev) => ({ ...prev, [role]: on }))}
        />
        {subdivided && (
          <p className="language-binding-hint">{t(locale, 'app.directory.objectLowestOnly')}</p>
        )}
      </div>
      <DirectoryFooter
        saveDisabled={blocked}
        title={t(locale, 'app.directory.saveLanguage')}
        cancel={() => edit('')}
      />
    </form>
  );
}
