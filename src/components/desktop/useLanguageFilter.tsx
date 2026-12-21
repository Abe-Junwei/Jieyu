import { useState } from 'react';
import { matchesLanguage } from '../../desktop/languagePaths';
import { t, useLocale } from '../../i18n';

export type LanguageChoice = {
  id: string;
  label: string;
  path?: string;
  aliases?: readonly string[];
};

/** Keep the current value visible while filtering. Only offer a search field
 * when project search aliases can actually be used. */
export function useLanguageFilter(rows: readonly LanguageChoice[], disabled = false) {
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const searchable = rows.length > 1 && rows.some((row) => row.aliases?.length);
  const matches =
    searchable && query.trim()
      ? new Set(
          rows
            .filter((row) =>
              matchesLanguage(query, [row.path ?? row.label, ...(row.aliases ?? [])]),
            )
            .map((row) => row.id),
        )
      : null;
  const label = t(locale, 'app.directory.search');
  return {
    search: searchable && (
      <>
        <input
          className="input"
          type="search"
          aria-label={label}
          placeholder={label}
          disabled={disabled}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        {matches?.size === 0 && <span role="status">{t(locale, 'app.creation.empty')}</span>}
      </>
    ),
    visible: (id: string, selected?: string | null) =>
      !matches || selected === id || matches.has(id),
  };
}
