import { createElement } from 'react';
import { t, tf, useLocale } from '../i18n';
import { MetadataDisclosure } from './MetadataDisclosure';
import { ProjectLanguagePicker } from './ProjectLanguagePicker';
import type { CreationLanguageLists } from './desktopProjectCreationDraft';

const roles = ['object', 'working'] as const;
const item = ({ language }: CreationLanguageLists['object'][number]) => ({
  id: language.draftId,
  label: language.label,
});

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
  const assigned = roles.flatMap((role) => lists[role]).filter((row) => row.orthographyId).length;
  return (
    <>
      {roles.map((role) => {
        const rows = lists[role];
        const options = allowed[role];
        return (
          <div key={role} data-metadata-role={role}>
            <ProjectLanguagePicker
              label={t(locale, `app.creation.${role}`)}
              title={t(
                locale,
                role === 'object' ? 'app.metadata.chooseObject' : 'app.metadata.chooseWorking',
              )}
              disabled={disabled}
              required
              selected={rows.map(item)}
              options={options.map(item)}
              error={
                validate && !rows.length ? t(locale, `app.metadata.${role}Required`) : undefined
              }
              apply={(ids) => {
                // Preserve current order, schemes and legacy associations until explicitly removed.
                const kept = rows.filter((row) => ids.includes(row.language.draftId));
                const added = options.filter(
                  (row) =>
                    ids.includes(row.language.draftId) &&
                    !rows.some((r) => r.language.draftId === row.language.draftId),
                );
                change({ ...lists, [role]: [...kept, ...added] });
              }}
            />
          </div>
        );
      })}
      <div className="language-orthography">
        <MetadataDisclosure
          page="manuscript"
          group="orthography"
          title={t(locale, 'app.metadata.optionalSchemes')}
          caption={tf(locale, 'app.metadata.schemeCount', { count: assigned })}
        >
          {roles.map(
            (role) =>
              lists[role].length > 0 && (
                <div className="language-schemes" key={role}>
                  <span className="dialog-field-label">
                    {t(locale, `app.creation.${role}Title`)}
                  </span>
                  {lists[role].map((row) => {
                    const { language } = row;
                    return (
                      <div key={language.draftId} className="language-scheme-row">
                        <span>{language.label}</span>
                        {language.orthographies.length ? (
                          <select
                            className="select-caret"
                            value={row.orthographyId ?? ''}
                            disabled={disabled}
                            aria-label={[
                              t(locale, `app.creation.${role}Title`),
                              language.label,
                              t(locale, 'app.creation.orthography'),
                            ].join(' · ')}
                            onChange={(e) =>
                              change({
                                ...lists,
                                [role]: lists[role].map((r) =>
                                  r === row ? { ...r, orthographyId: e.target.value || null } : r,
                                ),
                              })
                            }
                          >
                            <button type="button">{createElement('selectedcontent')}</button>
                            <option value="">{t(locale, 'app.creation.noOrthography')}</option>
                            {language.orthographies.map((s) => (
                              <option key={s.draftId} value={s.draftId}>
                                {s.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <span className="metadata-stamp">
                            {t(locale, 'app.metadata.noSchemeOptions')}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ),
          )}
        </MetadataDisclosure>
      </div>
    </>
  );
}
