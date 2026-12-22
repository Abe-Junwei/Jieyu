import { CreationLanguageMember } from '../components/desktop/CreationLanguageMember';
import { t, useLocale } from '../i18n';
import { ProjectLanguagePicker } from './ProjectLanguagePicker';
import type { CreationLanguageLists } from './desktopProjectCreationDraft';

export function TranscriptLanguageFields({
  allowed,
  lists,
  change,
  disabled,
  validate,
}: {
  allowed: CreationLanguageLists;
  lists: CreationLanguageLists;
  change: (lists: CreationLanguageLists) => void;
  disabled: boolean;
  validate: boolean;
}) {
  const locale = useLocale();
  return (
    <>
      {(['object', 'working'] as const).map((role) => {
        const label = t(locale, `app.creation.${role}`);
        const rows = lists[role];
        const options = allowed[role];
        const selected = rows.map((row) => row.language.draftId);
        return (
          <section
            key={role}
            className="creation-languages"
            data-metadata-role={role}
            aria-label={label}
          >
            <span className="dialog-field-label">{label}</span>
            {rows.map((row) => (
              <CreationLanguageMember
                key={row.language.draftId}
                label={row.language.label}
                row={row}
                varieties={undefined}
                disabled={disabled}
                onRemove={() => change({ ...lists, [role]: rows.filter((r) => r !== row) })}
                onOrthography={(orthographyId) =>
                  change({
                    ...lists,
                    [role]: rows.map((r) => (r === row ? { ...row, orthographyId } : r)),
                  })
                }
              />
            ))}
            <ProjectLanguagePicker
              title={t(
                locale,
                role === 'object' ? 'app.metadata.chooseObject' : 'app.metadata.chooseWorking',
              )}
              disabled={disabled}
              selected={selected}
              error={
                validate && !rows.length ? t(locale, `app.metadata.${role}Required`) : undefined
              }
              options={options.map(({ language }) => ({
                id: language.draftId,
                label: language.label,
              }))}
              apply={(ids) => {
                // Existing rows keep their order and orthography, including legacy bindings outside the current project defaults.
                const kept = rows.filter(
                  ({ language }) =>
                    ids.includes(language.draftId) ||
                    !options.some((r) => r.language.draftId === language.draftId),
                );
                const added = options.filter(
                  ({ language }) =>
                    ids.includes(language.draftId) && !selected.includes(language.draftId),
                );
                change({ ...lists, [role]: [...kept, ...added] });
              }}
            />
          </section>
        );
      })}
    </>
  );
}
