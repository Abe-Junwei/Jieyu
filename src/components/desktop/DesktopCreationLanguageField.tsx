import { useCreationCandidates } from '../../hooks/desktop/useCreationCandidates';
import { creationLabels } from './LanguageIdentityChoice';
import {
  DesktopCreationLanguageRegistration,
  type RequiredLanguageFields,
} from './DesktopCreationLanguageRegistration';
import { CreationInputTag } from './CreationInputTag';
import { useEffect, useLayoutEffect, useId, useRef, useState } from 'react';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import type { CreationCatalogLanguage } from '../../desktop/creationCatalogTypes';
import type { SelectedCreationLanguage } from '../../pages/desktopProjectCreationDraft';
import { useDesktopCreationCatalogController } from '../../pages/useDesktopCreationCatalogController';
import { JieyuIcon } from '../ui/JieyuIcon';
import { PanelButton } from '../ui/PanelButton';
import { t, tf, useLocale } from '../../i18n';
import { CreationLanguageMember, type VarietyEditor } from './CreationLanguageMember';

export function DesktopCreationLanguageField({
  host,
  label,
  groupTitle,
  selected,
  local,
  fields,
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
  groupTitle?: string;
  selected: SelectedCreationLanguage[];
  local: CreationCatalogLanguage[];
  fields?: RequiredLanguageFields;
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
  const trigger = useRef<HTMLButtonElement>(null);
  const append = !!groupTitle && selected.length > 0;
  const { setOpen, setQuery } = catalog;
  const restoreTrigger = useRef(false);
  useEffect(() => {
    if (append && catalog.open) input.current?.focus({ preventScroll: true });
    if (restoreTrigger.current) {
      restoreTrigger.current = false;
      trigger.current?.focus({ preventScroll: true });
      trigger.current?.scrollIntoView?.({ block: 'nearest' });
    }
  }, [append, catalog.open]);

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
  // The centered dialog must not resize or clamp its scroll range on every
  // query. Reserve room on the form, not on the result list itself.
  useLayoutEffect(() => {
    const menu = popover.current;
    const form = menu?.closest('form');
    if (!inlineOptions || !catalog.open || !menu || !form) return;
    menu.dataset.measureLanguageMenu = '';
    const previous = form.style.minHeight;
    form.style.minHeight = `${form.getBoundingClientRect().height}px`;
    menu.scrollIntoView?.({ block: 'nearest' });
    delete menu.dataset.measureLanguageMenu;
    return () => {
      form.style.minHeight = previous;
    };
  }, [inlineOptions, catalog.open]);

  const lastMenuHeight = useRef(0);
  useLayoutEffect(() => {
    const menu = popover.current;
    if (!inlineOptions || !catalog.open || !menu) {
      lastMenuHeight.current = 0;
      return;
    }
    // Keep the action row in place while the next query is debounced.
    menu.style.minHeight =
      catalog.busy && lastMenuHeight.current ? `${lastMenuHeight.current}px` : '';
    if (!catalog.busy) lastMenuHeight.current = menu.getBoundingClientRect().height;
  }, [inlineOptions, catalog.open, catalog.busy]);
  useEffect(() => {
    if (!catalog.open || !inlineOptions) return;
    let frame = 0;
    const start = (event: PointerEvent) => {
      dismissAfterPointer.current =
        !combobox.current?.contains(event.target as Node) &&
        !trigger.current?.contains(event.target as Node);
    };
    const finish = () => {
      if (!dismissAfterPointer.current) return;
      dismissAfterPointer.current = false;
      // In-flow options would shift the outside click target if removed on pointerdown blur.
      frame = requestAnimationFrame(() => {
        if (groupTitle) setQuery('');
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
  }, [catalog.open, inlineOptions, setOpen, groupTitle, setQuery]);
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
  }, [active, catalog.open, catalog.busy, id]);
  const autoPage =
    !!groupTitle &&
    catalog.open &&
    !catalog.failed &&
    !catalog.busy &&
    catalog.next !== null &&
    catalog.paging === 'idle';
  useEffect(() => {
    if (!autoPage) return;
    const list = document.getElementById(`${id}-list`);
    if (list && list.clientHeight > 0 && list.scrollHeight <= list.clientHeight) {
      void catalog.more();
    }
  }, [autoPage, catalog, id]);
  const toggle = (language: CreationCatalogLanguage) => {
    setPending((current) =>
      current.some((item) => item.draftId === language.draftId)
        ? current.filter((item) => item.draftId !== language.draftId)
        : [...current, language],
    );
  };
  const { accept, prompt } = useCreationCandidates(local, selected, fields, onChange);
  const labels = creationLabels([...local, ...selected.map((row) => row.language)]);
  const options = catalog.open
    ? creationLabels([...local, ...pending, ...catalog.entries])
    : labels;
  const multiple = multipleSelection;
  const selectCandidate = (language: CreationCatalogLanguage) => {
    if (multiple) {
      toggle(language);
      return;
    }
    accept([language]);
    setQuery('');
    if (closeOnSelect) close();
  };
  const close = () => {
    if (groupTitle) setQuery('');
    catalog.setOpen(false);
    setPending([]);
    setActive(0);
  };
  const candidates = local.filter(
    (item) => !selected.some((row) => row.language.draftId === item.draftId),
  );
  const confirm = () => {
    if (pending.length > 0) {
      accept(pending);
      setQuery('');
    }
    if (groupTitle && pending.length) restoreTrigger.current = true;
    else input.current?.focus({ preventScroll: true });
    close();
  };
  const more = !groupTitle &&
    !catalog.busy &&
    !catalog.failed &&
    catalog.paging === 'idle' &&
    catalog.next !== null && (
      <PanelButton variant={multiple ? 'default' : 'primary'} onClick={() => void catalog.more()}>
        {t(locale, 'app.creation.more')}
      </PanelButton>
    );
  const members = selected.map((row, index) => (
    <CreationLanguageMember
      key={row.language.draftId}
      row={row}
      label={labels.get(row.language.draftId)!.path}
      disabled={disabled}
      varieties={varieties}
      onRemove={() => onChange(selected.filter((_, at) => at !== index))}
      onOrthography={(orthographyId) =>
        onChange(selected.map((value, at) => (at === index ? { ...value, orthographyId } : value)))
      }
    />
  ));
  return (
    <section className="creation-languages" aria-label={label}>
      {prompt && <DesktopCreationLanguageRegistration key={prompt.candidate.draftId} {...prompt} />}
      {groupTitle ? (
        <div className="creation-language-heading">
          <span className="dialog-field-label">{groupTitle}</span>
          <small>{t(locale, 'app.creation.minimum')}</small>
          {append && (
            <PanelButton
              ref={trigger}
              className="creation-add-language"
              variant="subtle"
              size="compact"
              disabled={disabled}
              aria-expanded={catalog.open}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && catalog.open) {
                  event.stopPropagation();
                  event.preventDefault();
                  close();
                }
              }}
              onBlur={(event) => {
                if (
                  catalog.open &&
                  event.relatedTarget &&
                  !combobox.current?.contains(event.relatedTarget)
                )
                  close();
              }}
              onClick={() => {
                if (catalog.open) {
                  close();
                  restoreTrigger.current = true;
                } else setOpen(true);
              }}
            >
              {t(locale, catalog.open ? 'app.creation.cancelAppend' : 'app.creation.append')}
            </PanelButton>
          )}
        </div>
      ) : (
        <label
          className="dialog-field-label"
          htmlFor={addLabel ? (candidates.length > 0 ? `${id}-add` : undefined) : `${id}-input`}
        >
          {label}
        </label>
      )}
      {!groupTitle && members}
      {(!append || catalog.open) &&
        (addLabel ? (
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
                  {options.get(item.draftId)!.path}
                </option>
              ))}
            </select>
          )
        ) : (
          <div
            className="creation-combobox"
            ref={combobox}
            onBlur={(event) => {
              if (
                // Switching search fields transfers the form height in the same commit.
                (!dismissAfterPointer.current ||
                  event.relatedTarget?.matches('input[role="combobox"]')) &&
                !trigger.current?.contains(event.relatedTarget) &&
                !event.currentTarget.contains(event.relatedTarget)
              )
                close();
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape' || !catalog.open || event.nativeEvent.isComposing) return;
              event.preventDefault();
              event.stopPropagation();
              if (append) restoreTrigger.current = true;
              else input.current?.focus({ preventScroll: true });
              close();
            }}
          >
            <div className="creation-combobox-input">
              {pending.map((language) => (
                <CreationInputTag
                  pending
                  key={language.draftId}
                  name={options.get(language.draftId)?.path ?? language.label}
                  disabled={disabled}
                  removeLabel={t(locale, 'app.creation.deselectLanguage')}
                  onRemove={() => {
                    toggle(language);
                    input.current?.focus({ preventScroll: true });
                  }}
                />
              ))}
              <input
                className="input"
                ref={input}
                id={`${id}-input`}
                aria-label={label}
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
                  groupTitle && pending.length
                    ? 'app.creation.continueSearch'
                    : multiple
                      ? 'app.creation.searchAndAdd'
                      : 'app.creation.search',
                )}
                onFocus={() => {
                  if (!error) catalog.setOpen(true);
                }}
                onClick={() => catalog.setOpen(true)}
                onChange={(event) => {
                  setQuery(event.target.value);
                  catalog.setOpen(true);
                  setActive(0);
                }}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return;
                  if (event.key === 'Backspace' && !event.currentTarget.value && pending.length) {
                    event.preventDefault();
                    if (!event.repeat)
                      event.currentTarget.previousElementSibling?.querySelector('button')?.focus();
                    return;
                  }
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
              {!groupTitle && <JieyuIcon name="ChevronDown" />}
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
                  aria-busy={catalog.busy || catalog.paging === 'loading'}
                  onScroll={(event) => {
                    const list = event.currentTarget;
                    if (autoPage && list.scrollTop + list.clientHeight >= list.scrollHeight - 1)
                      void catalog.more();
                  }}
                  aria-multiselectable={multiple || undefined}
                  aria-label={label}
                >
                  {catalog.entries.map((item, index) => (
                    <div
                      key={item.draftId}
                      id={`${id}-option-${index}`}
                      role="option"
                      aria-label={options.get(item.draftId)!.path}
                      aria-selected={pending.some((language) => language.draftId === item.draftId)}
                      data-active={active === index}
                      className="creation-language-option"
                      onMouseDown={(event) => event.preventDefault()}
                      onClick={() => {
                        setActive(index);
                        selectCandidate(item);
                      }}
                    >
                      {groupTitle && (
                        <span className="creation-language-check">
                          {pending.some((p) => p.draftId === item.draftId) && (
                            <JieyuIcon name="Check" />
                          )}
                        </span>
                      )}
                      <div>
                        <span>{options.get(item.draftId)!.path}</span>
                        {item.english !== item.label && <small>{item.english}</small>}
                      </div>
                      <small>{item.iso6393 ?? t(locale, 'app.creation.noIso')}</small>
                    </div>
                  ))}
                </div>
                {catalog.busy && <p role="status">{t(locale, 'app.creation.loading')}</p>}
                {catalog.failed || catalog.paging === 'failed' ? (
                  <>
                    <p role="status">{t(locale, 'app.creation.catalogFailed')}</p>
                    <PanelButton
                      variant="subtle"
                      icon="RotateCcw"
                      onClick={() => {
                        input.current?.focus({ preventScroll: true });
                        if (catalog.paging === 'failed') void catalog.more();
                        else catalog.retry();
                      }}
                    >
                      {t(locale, 'app.dashboard.retry')}
                    </PanelButton>
                  </>
                ) : !catalog.busy && catalog.entries.length === 0 ? (
                  <p role="status">{t(locale, 'app.creation.empty')}</p>
                ) : null}

                <div className="creation-candidate-actions">
                  {onRegister && (
                    <PanelButton
                      variant={groupTitle ? 'ghost' : 'default'}
                      size={groupTitle ? 'compact' : 'default'}
                      disabled={catalog.failed || catalog.busy}
                      onClick={onRegister}
                    >
                      {t(locale, 'app.creation.register')}
                    </PanelButton>
                  )}
                  {more}
                  {catalog.paging === 'loading' && (
                    <span role="status">{t(locale, 'app.creation.loading')}</span>
                  )}
                  {multiple && (!groupTitle || pending.length > 0) && (
                    <PanelButton
                      className="creation-candidate-confirm"
                      variant={groupTitle ? 'default' : 'primary'}
                      onClick={confirm}
                    >
                      {groupTitle
                        ? pending.length === 1
                          ? t(locale, 'app.creation.addOne')
                          : tf(locale, 'app.creation.addMany', { count: String(pending.length) })
                        : t(locale, 'app.creation.confirmLanguages')}
                    </PanelButton>
                  )}
                </div>
              </div>
            )}
          </div>
        ))}
      {groupTitle && selected.length > 0 && (
        <div className="creation-language-group">{members}</div>
      )}
      {error && (
        <span id={`${id}-error`} className="dialog-field-error">
          {error}
        </span>
      )}
    </section>
  );
}
