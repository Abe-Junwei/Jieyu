import type { CreationLanguageLists } from '../../pages/desktopProjectCreationDraft';
import { useState, type ComponentProps } from 'react';
import { DesktopCustomFields } from './DesktopCustomFields';
import { validDesktopFields } from '../../pages/desktopCustomFieldDraft';
import {
  LanguageIdentityChoice,
  uniqueLanguages,
  identityMatches,
  newLanguageDefinition,
} from './LanguageIdentityChoice';

import { newCatalogUuid as uuid } from '../../services/projectCatalogScope';
import { ModalPanel } from '../ui/ModalPanel';
import { FormField } from '../ui/FormField';
import { PanelButton } from '../ui/PanelButton';
import { t, tf, useLocale } from '../../i18n';
import type { CreationCatalogLanguage } from '../../desktop/creationCatalogTypes';

export type RequiredLanguageFields = Pick<
  ComponentProps<typeof DesktopCustomFields>,
  'host' | 'sessionId' | 'definitions'
>;

export function DesktopCreationLanguageRegistration({
  catalog,
  candidate,
  fields,
  onClose,
  onSave,
}: {
  catalog: CreationCatalogLanguage[];
  candidate?: CreationCatalogLanguage;
  fields?: RequiredLanguageFields | undefined;
  onClose: () => void;
  onSave: (language: CreationCatalogLanguage) => void;
}) {
  const locale = useLocale();
  const [attempted, setAttempted] = useState(false);
  const [name, setName] = useState(candidate?.label ?? '');
  const [iso, setIso] = useState(candidate?.iso6393 ?? '');
  const [glotto, setGlotto] = useState(candidate?.definition.glottocode ?? '');
  const [values, setValues] = useState<Record<string, unknown>>(
    candidate?.definition.fieldValues ?? {},
  );
  const [reuse, setReuse] = useState('');
  const conflict = identityMatches(catalog, name, iso.trim().toLowerCase(), glotto);
  const existing = conflict.matches.find((entry) => entry.draftId === reuse);
  const glottoInvalid = !!glotto && !/^[a-z]{4}[0-9]{4}$/.test(glotto);
  const nameInvalid = attempted && !name.trim();
  const isoInvalid = attempted && !!iso.trim() && !/^[a-z]{3}$/i.test(iso.trim());
  const save = () => {
    const label = name.trim().normalize('NFC');
    const code = iso.trim().toLowerCase();
    if (existing) return onSave(existing);
    if (
      !label ||
      (code && !/^[a-z]{3}$/.test(code)) ||
      glottoInvalid ||
      conflict.occupied ||
      (fields && !validDesktopFields(fields.definitions, values))
    ) {
      setAttempted(true);
      return;
    }
    const draftId = uuid();
    onSave({
      draftId,
      label,
      english: candidate?.label === label ? candidate.english : label,
      iso6393: code || null,
      orthographies: (candidate?.orthographies ?? []).map((item) => ({
        ...item,
        draftId: uuid(),
        definition: { ...item.definition, languageId: draftId },
      })),
      definition: newLanguageDefinition(candidate, label, code, glotto, values),
    });
  };
  return (
    <ModalPanel
      hideCloseButton
      isOpen
      topmost
      onClose={onClose}
      title={t(locale, 'app.creation.registerTitle')}
      closeLabel={t(locale, 'app.dashboard.close')}
      className="desktop-creation-dialog"
      titleClassName="creation-dialog-title"
      headerClassName="creation-dialog-header"
      bodyClassName="creation-dialog-body"
      footerClassName="creation-dialog-footer"
      footer={
        <>
          <PanelButton variant="ghost" onClick={onClose}>
            {t(locale, 'app.dashboard.cancel')}
          </PanelButton>
          <PanelButton variant="primary" disabled={!!conflict.occupied && !existing} onClick={save}>
            {t(
              locale,
              existing
                ? 'app.directory.select'
                : conflict.matches.length
                  ? 'app.creation.newIdentity'
                  : 'app.creation.registerTitle',
            )}
          </PanelButton>
        </>
      }
    >
      <FormField
        label={t(locale, 'app.creation.languageName')}
        htmlFor="creation-language-name"
        error={
          nameInvalid ? (
            <span id="creation-language-name-error" role="alert">
              {t(locale, 'app.creation.registerNameRequired')}
            </span>
          ) : undefined
        }
      >
        <input
          id="creation-language-name"
          aria-invalid={nameInvalid}
          aria-describedby={nameInvalid ? 'creation-language-name-error' : undefined}
          autoFocus
          value={name}
          onChange={(event) => {
            setReuse('');
            setName(event.target.value);
          }}
        />
      </FormField>
      <FormField
        label={t(locale, 'app.creation.iso')}
        htmlFor="creation-language-iso"
        error={
          isoInvalid ? (
            <span id="creation-language-iso-error" role="alert">
              {t(locale, 'app.creation.registerIsoInvalid')}
            </span>
          ) : undefined
        }
      >
        <input
          id="creation-language-iso"
          aria-invalid={isoInvalid}
          aria-describedby={isoInvalid ? 'creation-language-iso-error' : undefined}
          value={iso}
          onChange={(event) => {
            setReuse('');
            setIso(event.target.value);
          }}
        />
      </FormField>
      <FormField
        label={t(locale, 'app.directory.glottocode')}
        htmlFor="creation-glottocode"
        error={
          attempted && glottoInvalid ? (
            <span role="alert">{t(locale, 'app.directory.glottoError')}</span>
          ) : undefined
        }
      >
        <input
          id="creation-glottocode"
          value={glotto}
          aria-invalid={attempted && glottoInvalid}
          onChange={(e) => {
            setReuse('');
            setGlotto(e.target.value.trim().toLowerCase());
          }}
        />
      </FormField>
      <LanguageIdentityChoice conflict={conflict} reuse={reuse} onReuse={setReuse} />
      {fields && !existing && (
        <DesktopCustomFields
          {...fields}
          inlineErrors
          disabled={false}
          validationAttempt={Number(attempted)}
          values={values}
          onChange={setValues}
        />
      )}
      <p className="creation-hint">{t(locale, 'app.creation.registerHint')}</p>
    </ModalPanel>
  );
}

/** A concurrent registration can claim a code after the draft was added. Resolve
 * both roles together, without inheriting the old node's scheme on reuse. */
export function LanguageDraftConflict({
  lists,
  onChange,
  catalog,
  fields,
  disabled,
}: {
  lists: CreationLanguageLists;
  onChange: (lists: CreationLanguageLists) => void;
  catalog: CreationCatalogLanguage[];
  fields: RequiredLanguageFields;
  disabled: boolean;
}) {
  const locale = useLocale();
  const [editing, setEditing] = useState('');
  const selected = [...lists.object, ...lists.working].map((row) => row.language);
  const owners = new Map(
    catalog
      .filter((row) => row.definition.glottocode)
      .map((row) => [row.definition.glottocode, row]),
  );
  const draft = selected.find((row) => {
    const owner = owners.get(row.definition.glottocode);
    return owner && row.draftId !== owner.draftId;
  });
  if (!draft) return null;
  const owner = owners.get(draft.definition.glottocode)!;
  const options = uniqueLanguages([...catalog, ...selected]).filter(
    (row) => row.draftId !== draft.draftId,
  );
  function replace(language: CreationCatalogLanguage) {
    const reused = options.some((row) => row.draftId === language.draftId);
    function role(rows: CreationLanguageLists['object']) {
      const assigned = rows.some((row) => row.language.draftId === language.draftId);
      return rows.flatMap((row) => {
        if (row.language.draftId !== draft!.draftId) return [row];
        if (assigned) return [];
        if (reused) return [{ language, orthographyId: null }];
        return [
          {
            ...row,
            language: {
              ...row.language,
              ...language,
              draftId: row.language.draftId,
              orthographies: row.language.orthographies,
            },
          },
        ];
      });
    }
    onChange({ object: role(lists.object), working: role(lists.working) });
    setEditing('');
  }
  return (
    <div>
      <p role="alert">{tf(locale, 'app.creation.glottoOccupied', { name: owner.label })}</p>
      <PanelButton variant="subtle" disabled={disabled} onClick={() => setEditing(draft.draftId)}>
        {t(locale, 'app.directory.edit')} {draft.label}
      </PanelButton>
      {editing === draft.draftId && (
        <DesktopCreationLanguageRegistration
          candidate={draft}
          catalog={options}
          fields={fields}
          onSave={replace}
          onClose={() => setEditing('')}
        />
      )}
    </div>
  );
}
