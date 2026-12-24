import {
  LanguageIdentityChoice,
  identityMatches,
  newLanguageDefinition,
} from '../components/desktop/LanguageIdentityChoice';
import { DesktopCustomFields } from '../components/desktop/DesktopCustomFields';
import { validDesktopFields } from './desktopCustomFieldDraft';
import { RoleChecks } from './LanguageBindings';
import {
  hasChildLanguage,
  languageAncestors,
  parentMapFromNodes,
} from '../desktop/languageRoleNormalize';
import { languageVarietyPatch } from './languageVarietyRegistration';
import { languageDirectoryOptions } from './languageDirectoryOptions';
import { dashboardTitle } from './desktopDashboardDisplay';
import { protectCompositionEnter } from '../hooks/ui/protectCompositionEnter';
import { DirectoryInput } from './DirectoryInput';
import { useState } from 'react';
import { DirectoryFooter } from './DirectoryFooter';
import type { DirectoryContext } from './DesktopLanguageDirectory';
import { DesktopCreationLanguageField } from '../components/desktop/DesktopCreationLanguageField';
import type { CreationCatalogLanguage } from '../desktop/creationCatalogTypes';
import { FormField } from '../components/ui/FormField';
import { useLocale, t, tf } from '../i18n';

export function DesktopLanguageRegistration({ context }: { context: DirectoryContext }) {
  const { host, model, run, edit, client, sessionId } = context;
  const locale = useLocale();
  const parentById = parentMapFromNodes(model.nodes);
  const options = languageDirectoryOptions(model.nodes, model.snapshot, '', false, locale).options;
  const current = model.nodes.find((node) => node.id === context.language.id);
  // Candidate parents for a dialect are languages; for a local variety, dialects.
  const parents = {
    dialect: options.filter((o) => !languageAncestors(o.id, parentById).length),
    vernacular: options.filter((o) => languageAncestors(o.id, parentById).length === 1),
  };
  const [level, setLevel] = useState<'' | 'dialect' | 'vernacular'>(current?.varietyKind ?? '');
  const chain = current ? [current.id, ...languageAncestors(current.id, parentById)] : [];
  const [chosen, setParent] = useState('');
  const candidates = level ? parents[level] : [];
  const parentId = level
    ? ((
        candidates.find((o) => o.id === chosen) ??
        candidates.find((o) => chain.includes(o.id)) ??
        candidates.find((o) =>
          languageAncestors(o.id, parentById).some((id) => chain.includes(id)),
        ) ??
        candidates[0]
      )?.id ?? '')
    : '';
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
  const conflict = identityMatches(model.catalog, name, level ? '' : code, level ? '' : glotto);
  const reuse = level
    ? undefined
    : conflict.matches.find((row) => row.draftId === selection)?.draftId;
  const subdivided = !!reuse && hasChildLanguage(reuse, parentById);
  const inherits = !!level && snapshot.objectLanguages.some((row) => row.languageId === parentId);
  const asObject = inherits || (roles.object && !subdivided);
  const duplicate =
    !!level &&
    model.nodes.find(
      (node) =>
        node.parentId === parentId &&
        dashboardTitle(node.name, locale).trim().normalize() === name.trim().normalize(),
    );
  const blocked =
    (!asObject && !roles.working) ||
    (level ? !parentId || !!duplicate : !!conflict.occupied && !reuse);
  const saveVariety = (kind: 'dialect' | 'vernacular') => {
    const patch = languageVarietyPatch({
      snapshot,
      nodes: model.nodes,
      parentId,
      kind,
      name: name.trim().normalize(),
      fieldValues: required.length ? values : undefined,
      roles: { object: asObject, working: roles.working },
    });
    run(async (operationId) => {
      const result = await client.updateProjectMetadata(
        sessionId,
        { id: snapshot.id, expectedRevision: snapshot.revision, patch },
        operationId,
      );
      const known = new Set(
        [...snapshot.objectLanguages, ...snapshot.workingLanguages].map((row) => row.languageId),
      );
      const created = [...result.objectLanguages, ...result.workingLanguages].find(
        (row) => !known.has(row.languageId),
      );
      return { select: created!.languageId, revision: result.revision };
    });
  };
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
        if (level) {
          saveVariety(level);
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
      <FormField label={t(locale, 'app.directory.level')}>
        <select
          name="level"
          className="panel-input"
          value={level}
          onChange={(event) => {
            setLevel(event.target.value as typeof level);
            setReuse('');
          }}
        >
          <option value="">{t(locale, 'app.directory.levelLanguage')}</option>
          <option value="dialect" disabled={!parents.dialect.length}>
            {t(locale, 'app.creation.dialect')}
          </option>
          <option value="vernacular" disabled={!parents.vernacular.length}>
            {t(locale, 'app.creation.local')}
          </option>
        </select>
      </FormField>
      {level ? (
        <FormField
          label={t(
            locale,
            level === 'dialect' ? 'app.directory.parentLanguage' : 'app.directory.parentDialect',
          )}
        >
          <select
            name="parent"
            className="panel-input"
            value={parentId}
            onChange={(event) => setParent(event.target.value)}
          >
            {candidates.map((o) => (
              <option key={o.id} value={o.id}>
                {o.path}
              </option>
            ))}
          </select>
        </FormField>
      ) : (
        <>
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
      {duplicate && (
        <p role="alert">
          {tf(locale, 'app.creation.duplicateVariety', {
            parent: candidates.find((o) => o.id === parentId)!.path,
            name: name.trim(),
          })}
        </p>
      )}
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
          locked={inherits || subdivided ? 'object' : undefined}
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
