import { MotionFold } from '../ui/MotionFold';
import { createElement, useId, useState } from 'react';
import type {
  CreationVarieties,
  CreationVariety,
  SelectedCreationLanguage,
} from '../../pages/desktopProjectCreationDraft';
import { JieyuIcon } from '../ui/JieyuIcon';
import { PanelButton } from '../ui/PanelButton';
import { IconTipButton } from '../ui/IconTip';
import type { useCreationVarietyInput } from './useCreationVarietyInput';
import { t, tf, useLocale } from '../../i18n';
import { DesktopCreationVarietyFields } from './DesktopCreationVarietyFields';

export type VarietyEditor = {
  newScheme: (language: SelectedCreationLanguage['language']) => void;
  entries: CreationVarieties;
  input: ReturnType<typeof useCreationVarietyInput>;
  role: 'object' | 'working';
  other: SelectedCreationLanguage[];
  add: (
    languageId: string,
    item: Omit<CreationVariety, 'draftId'>,
    role: 'object' | 'working',
  ) => void;
  remove: (languageId: string, draftId: string) => void;
  members: string[];
};

export function CreationLanguageMember({
  row,
  label,
  disabled,
  varieties,
  onRemove,
  onOrthography,
}: {
  row: SelectedCreationLanguage;
  label: string;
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
  const shared = varieties?.other.some((item) => item.language.draftId === languageId) ?? false;
  const dialects = entries.filter((item) => !item.dialectId).length;
  const locals = entries.length - dialects;
  const summary =
    !expanded && entries.length > 0
      ? [
          tf(locale, dialects === 1 ? 'app.creation.dialectOne' : 'app.creation.dialectMany', {
            count: dialects,
          }),
          tf(locale, locals === 1 ? 'app.creation.localOne' : 'app.creation.localMany', {
            count: locals,
          }),
        ].join(' · ')
      : '';
  return (
    <div
      className={
        varieties ? 'creation-language-member creation-language-card' : 'creation-language-member'
      }
    >
      <div className="creation-language-row">
        {varieties && dialects === 0 && (
          <span className="creation-toggle-space" aria-hidden="true" />
        )}
        {varieties && dialects > 0 && (
          <button
            type="button"
            className="icon-btn"
            disabled={disabled}
            aria-label={`${label} · ${t(locale, 'app.directory.varieties')}`}
            aria-expanded={expanded}
            aria-controls={expanded ? varietyId : undefined}
            onClick={() => {
              if (!expanded || varieties.input.finish()) setExpanded(!expanded);
            }}
          >
            <JieyuIcon name="ChevronRight" />
          </button>
        )}
        <div className="creation-language-description">
          <span className="creation-language-name">
            <span>{label}</span>
            <small>{row.language.iso6393 ?? t(locale, 'app.creation.noIso')}</small>
          </span>
        </div>

        <select
          className="select-caret"
          value={row.orthographyId ?? ''}
          data-language-id={languageId}
          disabled={disabled || (!varieties && row.language.orthographies.length === 0)}
          aria-label={`${label} ${t(locale, 'app.creation.orthography')}`}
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
          <>
            <PanelButton
              id={varietyId + '-dialect'}
              className="creation-add-dialect"
              aria-label={tf(locale, 'app.creation.dialectFor', { name: label })}
              variant="subtle"
              size="compact"
              disabled={disabled}
              onClick={() => {
                setExpanded(true);
                varieties.input.start(varietyId + '-dialect');
              }}
            >
              {t(locale, 'app.directory.addDialect')}
            </PanelButton>
            <IconTipButton
              className="icon-btn creation-row-remove"
              label={`${removeLabel} ${label}`}
              disabled={disabled}
              onClick={() => {
                if (varieties.input.finish()) onRemove();
              }}
            >
              <JieyuIcon name="Trash" />
            </IconTipButton>
          </>
        ) : (
          <button
            type="button"
            className="icon-btn"
            disabled={disabled}
            aria-label={`${removeLabel} ${label}`}
            onClick={onRemove}
          >
            <JieyuIcon name="X" />
          </button>
        )}
      </div>
      {summary.length > 0 && <small className="creation-language-summary">{summary}</small>}
      <MotionFold open={expanded}>
        {varieties && (
          <DesktopCreationVarietyFields
            id={varietyId}
            entries={entries}
            disabled={disabled}
            shared={shared}
            language={label}
            input={varieties.input}
            members={varieties.members}
            role={varieties.role}
            onAdd={(item) => varieties.add(languageId, item, varieties.role)}
            onRemove={(draftId) => varieties.remove(languageId, draftId)}
          />
        )}
        {varieties?.role === 'object' && shared && dialects > 0 && (
          <p className="creation-hint">
            {tf(locale, 'app.creation.sharedVarieties', { name: label })}
          </p>
        )}
      </MotionFold>
    </div>
  );
}
