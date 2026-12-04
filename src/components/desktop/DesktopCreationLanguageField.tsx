import { useEffect, useId, useRef, useState } from 'react';
import type { DesktopReadHost } from '../../desktop/projectReadHost';
import type { CreationCatalogLanguage } from '../../desktop/creationCatalogTypes';
import type { SelectedCreationLanguage } from '../../pages/desktopProjectCreationDraft';
import { useDesktopCreationCatalogController } from '../../pages/useDesktopCreationCatalogController';
import { JieyuIcon } from '../ui/JieyuIcon';
import { PanelButton } from '../ui/PanelButton';
import { t, useLocale } from '../../i18n';

export function DesktopCreationLanguageField({
  host,
  label,
  selected,
  local,
  disabled,
  invalid = false,
  onChange,
  onRegister,
}: {
  host: DesktopReadHost;
  label: string;
  selected: SelectedCreationLanguage[];
  local: CreationCatalogLanguage[];
  disabled: boolean;
  invalid?: boolean;
  onChange: (next: SelectedCreationLanguage[]) => void;
  onRegister?: () => void;
}) {
  const locale = useLocale();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const catalog = useDesktopCreationCatalogController(host, locale, selected, local);
  const [active, setActive] = useState(0);
  useEffect(() => {
    if (!catalog.open) return;
    const body = input.current?.closest('.creation-dialog-body');
    if (!body) return;
    const previous = body.scrollTop;
    return () => {
      body.scrollTop = previous;
    };
  }, [catalog.open]);
  useEffect(() => {
    if (!catalog.open) return;
    const frame = requestAnimationFrame(() => {
      const body = input.current?.closest('.creation-dialog-body');
      if (!body || !popover.current) return;
      const bottom = body.getBoundingClientRect().bottom;
      const popupBottom = popover.current.getBoundingClientRect().bottom;
      if (popupBottom > bottom) body.scrollTop += popupBottom - bottom;
    });
    return () => cancelAnimationFrame(frame);
  }, [catalog.open, catalog.busy, catalog.failed, catalog.entries.length]);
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
  const add = (language: CreationCatalogLanguage) => {
    onChange([...selected, { language, orthographyId: null }]);
    catalog.setQuery('');
    setActive(0);
    input.current?.focus();
  };
  return (
    <section className="creation-languages" aria-label={label}>
      <label className="creation-label" htmlFor={`${id}-input`}>
        {label}
      </label>
      {selected.map((row, index) => (
        <div className="creation-language-row" key={row.language.draftId}>
          <div className="creation-language-tag">
            <span>
              {row.language.label}
              {!row.language.iso6393 ? ` · ${t(locale, 'app.creation.noIso')}` : ''}
            </span>
            <button
              type="button"
              className="icon-btn"
              disabled={disabled}
              aria-label={`${t(locale, 'app.creation.remove')} ${row.language.label}`}
              onClick={() => onChange(selected.filter((_, at) => at !== index))}
            >
              <JieyuIcon name="X" />
            </button>
          </div>
          <select
            value={row.orthographyId ?? ''}
            disabled={disabled || row.language.orthographies.length === 0}
            aria-label={`${row.language.label} ${t(locale, 'app.creation.orthography')}`}
            title={
              row.language.orthographies.find((item) => item.draftId === row.orthographyId)
                ?.label ?? t(locale, 'app.creation.noOrthography')
            }
            onChange={(event) =>
              onChange(
                selected.map((value, at) =>
                  at === index ? { ...value, orthographyId: event.target.value || null } : value,
                ),
              )
            }
          >
            <option value="">{t(locale, 'app.creation.noOrthography')}</option>
            {row.language.orthographies.map((item) => (
              <option key={item.draftId} value={item.draftId}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
      ))}
      <div
        className="creation-combobox"
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) catalog.setOpen(false);
        }}
      >
        <div className="creation-combobox-input">
          <input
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
            aria-invalid={invalid}
            value={catalog.query}
            placeholder={t(locale, 'app.creation.search')}
            onFocus={() => catalog.setOpen(true)}
            onClick={() => catalog.setOpen(true)}
            onChange={(event) => {
              catalog.setQuery(event.target.value);
              catalog.setOpen(true);
              setActive(0);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'Escape' && catalog.open) {
                event.preventDefault();
                catalog.setOpen(false);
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
                if (catalog.open && catalog.entries[active]) add(catalog.entries[active]);
              }
            }}
          />
          <JieyuIcon name="ChevronDown" />
        </div>
        {catalog.open && (
          <div className="creation-language-popover" ref={popover}>
            <div
              className="creation-language-options"
              id={`${id}-list`}
              role="listbox"
              aria-label={label}
            >
              {catalog.entries.map((item, index) => (
                <div
                  key={item.draftId}
                  id={`${id}-option-${index}`}
                  role="option"
                  aria-label={item.label}
                  aria-selected={active === index}
                  className="creation-language-option"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => add(item)}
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
            {!catalog.busy && !catalog.failed && catalog.next !== null && (
              <PanelButton onClick={() => void catalog.more()}>
                {t(locale, 'app.creation.more')}
              </PanelButton>
            )}
            {onRegister && (
              <PanelButton
                disabled={catalog.failed || catalog.busy}
                className="creation-register"
                variant="ghost"
                onClick={onRegister}
              >
                {t(locale, 'app.creation.register')}
              </PanelButton>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
