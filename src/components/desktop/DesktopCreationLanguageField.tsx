import { createElement, useEffect, useId, useRef, useState } from 'react';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import type { CreationCatalogLanguage } from '../../desktop/creationCatalogTypes';
import type {
  CreationVarieties,
  CreationVariety,
  SelectedCreationLanguage,
} from '../../pages/desktopProjectCreationDraft';
import { useDesktopCreationCatalogController } from '../../pages/useDesktopCreationCatalogController';
import { JieyuIcon } from '../ui/JieyuIcon';
import { PanelButton } from '../ui/PanelButton';
import { t, tf, useLocale } from '../../i18n';
import {
  creationVarietyGroups,
  DesktopCreationVarietyFields,
} from './DesktopCreationVarietyFields';

type VarietyEditor = {
  entries: CreationVarieties;
  add: (languageId: string, kind: CreationVariety['kind'], value: string) => void;
  remove: (languageId: string, draftId: string) => void;
};

function CreationLanguageMember({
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
        {(!varieties || row.language.orthographies.length > 0) && (
          <select
            className="select-caret"
            value={row.orthographyId ?? ''}
            disabled={disabled || row.language.orthographies.length === 0}
            aria-label={`${row.language.label} ${t(locale, 'app.creation.orthography')}`}
            title={
              row.language.orthographies.find((item) => item.draftId === row.orthographyId)
                ?.label ?? emptyLabel
            }
            onChange={(event) => onOrthography(event.target.value || null)}
          >
            <button type="button">{createElement('selectedcontent')}</button>
            <option value="">{emptyLabel}</option>
            {row.language.orthographies.map((item) => (
              <option key={item.draftId} value={item.draftId}>
                {item.label}
              </option>
            ))}
          </select>
        )}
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

export function DesktopCreationLanguageField({
  host,
  label,
  selected,
  local,
  disabled,
  error,
  multipleSelection = false,
  closeOnSelect = false,
  inlineOptions = false,
  varieties,
  addLabel,
  onChange,
  onRegister,
}: {
  host: DesktopReadHost;
  label: string;
  selected: SelectedCreationLanguage[];
  local: CreationCatalogLanguage[];
  disabled: boolean;
  error?: string | undefined;
  multipleSelection?: boolean;
  closeOnSelect?: boolean;
  inlineOptions?: boolean;
  varieties?: VarietyEditor;
  /** When set, languages are chosen from `local` and the catalog search box is not shown. */
  addLabel?: string;
  onChange: (next: SelectedCreationLanguage[]) => void;
  onRegister?: () => void;
}) {
  const locale = useLocale();
  const id = useId();
  const combobox = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const dismissAfterPointer = useRef(false);
  const catalog = useDesktopCreationCatalogController(host, locale, selected, local);
  const { setOpen } = catalog;
  const resultCount = catalog.entries.length;
  const [active, setActive] = useState(0);
  const [pending, setPending] = useState<CreationCatalogLanguage[]>([]);
  const nativePopover =
    !inlineOptions &&
    typeof CSS !== 'undefined' &&
    typeof CSS.supports === 'function' &&
    CSS.supports('anchor-scope: --creation-language-anchor') &&
    'showPopover' in HTMLElement.prototype;
  useEffect(() => {
    if (catalog.open && nativePopover) popover.current?.showPopover();
  }, [catalog.open, nativePopover]);
  useEffect(() => {
    if (catalog.open && inlineOptions) popover.current?.scrollIntoView?.({ block: 'nearest' });
  }, [catalog.open, catalog.busy, resultCount, inlineOptions]);
  useEffect(() => {
    if (!catalog.open || !inlineOptions) return;
    let frame = 0;
    const start = (event: PointerEvent) => {
      dismissAfterPointer.current = !combobox.current?.contains(event.target as Node);
    };
    const finish = () => {
      if (!dismissAfterPointer.current) return;
      dismissAfterPointer.current = false;
      // In-flow options would shift the outside click target if removed on pointerdown blur.
      frame = requestAnimationFrame(() => {
        setOpen(false);
        setPending([]);
        setActive(0);
      });
    };
    document.addEventListener('pointerdown', start, true);
    document.addEventListener('pointerup', finish, true);
    document.addEventListener('pointercancel', finish, true);
    return () => {
      dismissAfterPointer.current = false;
      cancelAnimationFrame(frame);
      document.removeEventListener('pointerdown', start, true);
      document.removeEventListener('pointerup', finish, true);
      document.removeEventListener('pointercancel', finish, true);
    };
  }, [catalog.open, inlineOptions, setOpen]);
  useEffect(() => {
    if (!catalog.open) return;
    const row = document.getElementById(`${id}-option-${active}`);
    const list = document.getElementById(`${id}-list`);
    if (row && list) {
      const item = row.getBoundingClientRect();
      const box = list.getBoundingClientRect();
      if (item.top < box.top) list.scrollTop -= box.top - item.top;
      else if (item.bottom > box.bottom) list.scrollTop += item.bottom - box.bottom;
    }
  }, [active, catalog.open, catalog.entries, id]);
  const toggle = (language: CreationCatalogLanguage) => {
    setPending((current) =>
      current.some((item) => item.draftId === language.draftId)
        ? current.filter((item) => item.draftId !== language.draftId)
        : [...current, language],
    );
  };
  const multiple = multipleSelection;
  const selectCandidate = (language: CreationCatalogLanguage) => {
    if (multiple) {
      toggle(language);
      return;
    }
    onChange([...selected, { language, orthographyId: null }]);
    catalog.setQuery('');
    if (closeOnSelect) close();
  };
  const close = () => {
    catalog.setOpen(false);
    setPending([]);
    setActive(0);
  };
  const candidates = local.filter(
    (item) => !selected.some((row) => row.language.draftId === item.draftId),
  );
  const confirm = () => {
    if (pending.length > 0) {
      onChange([...selected, ...pending.map((language) => ({ language, orthographyId: null }))]);
      catalog.setQuery('');
    }
    input.current?.focus({ preventScroll: true });
    close();
  };
  return (
    <section className="creation-languages" aria-label={label}>
      <label
        className="dialog-field-label"
        htmlFor={addLabel ? (candidates.length > 0 ? `${id}-add` : undefined) : `${id}-input`}
      >
        {label}
      </label>
      {selected.map((row, index) => (
        <CreationLanguageMember
          key={row.language.draftId}
          row={row}
          disabled={disabled}
          varieties={varieties}
          onRemove={() => onChange(selected.filter((_, at) => at !== index))}
          onOrthography={(orthographyId) =>
            onChange(
              selected.map((value, at) => (at === index ? { ...value, orthographyId } : value)),
            )
          }
        />
      ))}
      {addLabel ? (
        candidates.length > 0 && (
          <select
            className="select-caret"
            id={`${id}-add`}
            value=""
            disabled={disabled}
            aria-invalid={!!error}
            aria-describedby={error ? `${id}-error` : undefined}
            onChange={(event) => {
              const language = candidates.find((item) => item.draftId === event.target.value);
              if (language) onChange([...selected, { language, orthographyId: null }]);
            }}
          >
            <option value="">{addLabel}</option>
            {candidates.map((item) => (
              <option key={item.draftId} value={item.draftId}>
                {item.label}
              </option>
            ))}
          </select>
        )
      ) : (
        <div
          className="creation-combobox"
          ref={combobox}
          onBlur={(event) => {
            if (!dismissAfterPointer.current && !event.currentTarget.contains(event.relatedTarget))
              close();
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || !catalog.open || event.nativeEvent.isComposing) return;
            event.preventDefault();
            event.stopPropagation();
            input.current?.focus({ preventScroll: true });
            close();
          }}
        >
          <div className="creation-combobox-input">
            {pending.map((language) => (
              <button
                key={language.draftId}
                type="button"
                className="creation-pending-language"
                disabled={disabled}
                aria-label={`${t(locale, 'app.creation.deselectLanguage')} ${language.label}`}
                onClick={() => {
                  toggle(language);
                  input.current?.focus({ preventScroll: true });
                }}
              >
                <span>{language.label}</span>
                <JieyuIcon name="X" />
              </button>
            ))}
            <input
              className="input"
              ref={input}
              id={`${id}-input`}
              role="combobox"
              aria-autocomplete="list"
              aria-expanded={catalog.open}
              aria-controls={`${id}-list`}
              aria-activedescendant={
                catalog.open && catalog.entries[active] ? `${id}-option-${active}` : undefined
              }
              disabled={disabled}
              aria-invalid={!!error}
              aria-describedby={error ? `${id}-error` : undefined}
              value={catalog.query}
              placeholder={t(
                locale,
                multiple ? 'app.creation.searchAndAdd' : 'app.creation.search',
              )}
              onFocus={() => {
                if (!error) catalog.setOpen(true);
              }}
              onClick={() => catalog.setOpen(true)}
              onChange={(event) => {
                catalog.setQuery(event.target.value);
                catalog.setOpen(true);
                setActive(0);
              }}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return;
                if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                  event.preventDefault();
                  catalog.setOpen(true);
                  setActive((value) =>
                    Math.max(
                      0,
                      Math.min(
                        catalog.entries.length - 1,
                        value + (event.key === 'ArrowDown' ? 1 : -1),
                      ),
                    ),
                  );
                }
                if (event.key === 'Enter') {
                  event.preventDefault();
                  if (catalog.open && catalog.entries[active])
                    selectCandidate(catalog.entries[active]);
                }
              }}
            />
            <JieyuIcon name="ChevronDown" />
          </div>
          {catalog.open && (
            <div
              className="creation-language-popover"
              ref={popover}
              popover={nativePopover ? 'manual' : undefined}
            >
              <div
                className="creation-language-options"
                id={`${id}-list`}
                role="listbox"
                aria-multiselectable={multiple || undefined}
                aria-label={label}
              >
                {catalog.entries.map((item, index) => (
                  <div
                    key={item.draftId}
                    id={`${id}-option-${index}`}
                    role="option"
                    aria-label={item.label}
                    aria-selected={pending.some((language) => language.draftId === item.draftId)}
                    data-active={active === index}
                    className="creation-language-option"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      setActive(index);
                      selectCandidate(item);
                    }}
                  >
                    <div>
                      <span>{item.label}</span>
                      {item.english !== item.label && <small>{item.english}</small>}
                    </div>
                    <small>{item.iso6393 ?? t(locale, 'app.creation.noIso')}</small>
                  </div>
                ))}
              </div>
              {catalog.busy && <p role="status">{t(locale, 'app.creation.loading')}</p>}
              {catalog.failed ? (
                <>
                  <p role="status">{t(locale, 'app.creation.catalogFailed')}</p>
                  <PanelButton onClick={catalog.retry}>
                    {t(locale, 'app.dashboard.retry')}
                  </PanelButton>
                </>
              ) : !catalog.busy && catalog.entries.length === 0 ? (
                <p role="status">{t(locale, 'app.creation.empty')}</p>
              ) : null}
              <div className="creation-candidate-actions">
                {onRegister && (
                  <PanelButton disabled={catalog.failed || catalog.busy} onClick={onRegister}>
                    {t(locale, 'app.creation.register')}
                  </PanelButton>
                )}
                {!catalog.busy && !catalog.failed && catalog.next !== null && (
                  <PanelButton
                    variant={multiple ? 'default' : 'primary'}
                    onClick={() => void catalog.more()}
                  >
                    {t(locale, 'app.creation.more')}
                  </PanelButton>
                )}
                {multiple && (
                  <PanelButton
                    className="creation-candidate-confirm"
                    variant="primary"
                    onClick={confirm}
                  >
                    {t(locale, 'app.creation.confirmLanguages')}
                  </PanelButton>
                )}
              </div>
            </div>
          )}
        </div>
      )}
      {error && (
        <span id={`${id}-error`} className="dialog-field-error">
          {error}
        </span>
      )}
    </section>
  );
}
