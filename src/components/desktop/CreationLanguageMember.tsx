import { createElement, useId, useState } from 'react';
import type {
  CreationVarieties,
  CreationVariety,
  SelectedCreationLanguage,
} from '../../pages/desktopProjectCreationDraft';
import { JieyuIcon } from '../ui/JieyuIcon';
import { PanelButton } from '../ui/PanelButton';
import { t, tf, useLocale } from '../../i18n';
import {
  creationVarietyGroups,
  DesktopCreationVarietyFields,
} from './DesktopCreationVarietyFields';

export type VarietyEditor = {
  newScheme: (language: SelectedCreationLanguage['language']) => void;
  entries: CreationVarieties;
  add: (languageId: string, kind: CreationVariety['kind'], value: string) => void;
  remove: (languageId: string, draftId: string) => void;
};

export function CreationLanguageMember({
  row,
  disabled,
  varieties,
  onRemove,
  onOrthography,
}: {
  row: SelectedCreationLanguage;
  disabled: boolean;
  varieties: VarietyEditor | undefined;
  onRemove: () => void;
  onOrthography: (orthographyId: string | null) => void;
}) {
  const locale = useLocale();
  const [expanded, setExpanded] = useState(false);
  const varietyId = useId();
  const languageId = row.language.draftId;
  const emptyLabel = t(
    locale,
    varieties ? 'app.creation.chooseOrthography' : 'app.creation.noOrthography',
  );
  const removeLabel = t(locale, 'app.creation.remove');
  const entries = varieties?.entries[languageId] ?? [];
  const summary = expanded
    ? []
    : creationVarietyGroups.flatMap(([kind, label]) => {
        const names = entries.filter((entry) => entry.kind === kind).map((entry) => entry.name);
        return names.length
          ? [
              tf(locale, 'app.creation.varietySummary', {
                kind: t(locale, label),
                names: new Intl.ListFormat(locale).format(names),
              }),
            ]
          : [];
      });
  return (
    <div
      className={
        varieties ? 'creation-language-member creation-language-card' : 'creation-language-member'
      }
    >
      <div className="creation-language-row">
        {varieties && (
          <button
            type="button"
            className="icon-btn"
            disabled={disabled}
            aria-label={`${row.language.label} · ${t(locale, 'app.directory.varieties')}`}
            aria-expanded={expanded}
            aria-controls={expanded ? varietyId : undefined}
            onClick={() => setExpanded(!expanded)}
          >
            <JieyuIcon name={expanded ? 'ChevronDown' : 'ChevronRight'} />
          </button>
        )}
        <div className="creation-language-description">
          <span className="creation-language-name">
            <span>{row.language.label}</span>
            <small>{row.language.iso6393 ?? t(locale, 'app.creation.noIso')}</small>
          </span>
        </div>

        <select
          className="select-caret"
          value={row.orthographyId ?? ''}
          data-language-id={languageId}
          disabled={disabled || (!varieties && row.language.orthographies.length === 0)}
          aria-label={`${row.language.label} ${t(locale, 'app.creation.orthography')}`}
          title={
            row.language.orthographies.find((item) => item.draftId === row.orthographyId)?.label ??
            emptyLabel
          }
          onChange={(event) => {
            if (varieties && event.target.value === 'new-scheme') varieties.newScheme(row.language);
            else onOrthography(event.target.value || null);
          }}
        >
          <button type="button">{createElement('selectedcontent')}</button>
          <option value="">{emptyLabel}</option>
          {row.language.orthographies.map((item) => (
            <option key={item.draftId} value={item.draftId}>
              {item.label}
            </option>
          ))}
          {varieties && <option value="new-scheme">{t(locale, 'app.directory.newScheme')}…</option>}
        </select>
        {varieties ? (
          <PanelButton
            variant="ghost"
            size="compact"
            disabled={disabled}
            aria-label={`${removeLabel} ${row.language.label}`}
            onClick={onRemove}
          >
            {removeLabel}
          </PanelButton>
        ) : (
          <button
            type="button"
            className="icon-btn"
            disabled={disabled}
            aria-label={`${removeLabel} ${row.language.label}`}
            onClick={onRemove}
          >
            <JieyuIcon name="X" />
          </button>
        )}
      </div>
      {summary.length > 0 && (
        <small className="creation-language-summary">{summary.join(' · ')}</small>
      )}
      {varieties && expanded && (
        <DesktopCreationVarietyFields
          id={varietyId}
          entries={entries}
          disabled={disabled}
          onAdd={(kind, value) => varieties.add(languageId, kind, value)}
          onRemove={(draftId) => varieties.remove(languageId, draftId)}
        />
      )}
    </div>
  );
}
