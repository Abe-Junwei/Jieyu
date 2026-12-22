import { useId, useLayoutEffect, useRef, useState } from 'react';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { PanelButton } from '../components/ui/PanelButton';
import { t, tf, useLocale } from '../i18n';

type Item = { id: string; label: string };
export function ProjectLanguagePicker({
  title,
  label,
  options,
  selected,
  disabled,
  required,
  error,
  apply,
}: {
  title: string;
  label: string;
  options: Item[];
  selected: Item[];
  disabled: boolean;
  required?: boolean;
  error?: string | undefined;
  apply: (ids: string[]) => void;
}) {
  const locale = useLocale();
  const id = useId();
  const [draft, setDraft] = useState<string[] | null>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const open = !!draft && !disabled;
  const ids = selected.map((item) => item.id);
  function close() {
    setDraft(null);
    anchor.current?.focus({ preventScroll: true });
  }
  useLayoutEffect(() => {
    if (!open) return;
    const panel = popup.current!;
    if (panel.hasAttribute('popover')) panel.showPopover?.();
    panel.querySelector('input')?.focus({ preventScroll: true });
    const outside = (event: Event) => {
      if (
        event.target instanceof Node &&
        !panel.contains(event.target) &&
        !anchor.current?.contains(event.target)
      )
        setDraft(null);
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside, true);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside, true);
    };
  }, [open]);
  return (
    <div className="material-combo language-multi">
      <label className="dialog-field-label" htmlFor={id}>
        {label}
      </label>
      <div className="token-field language-multi-field">
        <PanelButton
          variant="ghost"
          size="compact"
          className="language-multi-trigger"
          id={id}
          ref={anchor}
          disabled={disabled || !options.length}
          aria-label={title}
          aria-expanded={open}
          aria-haspopup="dialog"
          aria-controls={open ? id + '-panel' : undefined}
          aria-invalid={!!error}
          aria-describedby={error ? id + '-error' : undefined}
          onClick={() => setDraft(open ? null : ids)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') {
              event.preventDefault();
              setDraft(ids);
            }
          }}
        >
          <JieyuIcon name={open ? 'ChevronUp' : 'ChevronDown'} />
        </PanelButton>
        {!ids.length && (
          <span className="language-placeholder">
            {options.length ? title : t(locale, 'app.metadata.noProjectOptions')}
          </span>
        )}
        {selected.map(({ id: key, label: name }) => (
          <span className="token-item" key={key} data-language-id={key}>
            <span>{name}</span>
            <PanelButton
              className="token-remove"
              variant="ghost"
              size="compact"
              aria-label={t(locale, 'app.directory.delete') + ' · ' + name}
              disabled={disabled}
              onClick={() => {
                apply(ids.filter((k) => k !== key));
                close();
              }}
            >
              <JieyuIcon name="X" />
            </PanelButton>
          </span>
        ))}
      </div>
      {error && (
        <span role="alert" className="dialog-field-error" id={id + '-error'}>
          {error}
        </span>
      )}
      {open && (
        <div
          role="dialog"
          aria-label={title}
          id={id + '-panel'}
          className="material-term-options language-popup"
          ref={popup}
          popover={
            typeof CSS !== 'undefined' &&
            CSS.supports?.('anchor-scope: --material-terms') &&
            'showPopover' in HTMLElement.prototype
              ? 'manual'
              : undefined
          }
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              close();
            }
          }}
        >
          <div className="project-language-choices">
            {options.map(({ id: key, label: name }) => (
              <label className="panel-checkbox metadata-range language-choice" key={key}>
                <input
                  type="checkbox"
                  value={key}
                  checked={draft.includes(key)}
                  onChange={(e) =>
                    setDraft(e.target.checked ? [...draft, key] : draft.filter((k) => k !== key))
                  }
                />
                <span>{name}</span>
              </label>
            ))}
          </div>
          <div className="language-popup-actions">
            <span aria-live="polite">
              {tf(locale, 'app.metadata.languageCount', {
                count: draft.filter((key) => options.some((item) => item.id === key)).length,
              })}
            </span>
            <PanelButton variant="ghost" onClick={close}>
              {t(locale, 'app.dashboard.cancel')}
            </PanelButton>
            <PanelButton
              variant="primary"
              disabled={(required && !draft.length) || (!required && !draft.length && !ids.length)}
              onClick={() => {
                apply(draft);
                close();
              }}
            >
              {t(locale, 'app.creation.confirmLanguages')}
            </PanelButton>
          </div>
        </div>
      )}
    </div>
  );
}
