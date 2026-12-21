import { useEffect, useId, useRef, useState } from 'react';
import type { MaterialTerm } from '../app/desktopProjectReadPageAccess';
import { FormField } from '../components/ui/FormField';
import { PanelButton } from '../components/ui/PanelButton';
import { codeKey } from '../desktop/personCodeKey';
import { t, tf, useLocale } from '../i18n';
import '../styles/foundation/token-field.css';

type Props = {
  terms: MaterialTerm[];
  kind: 'genre' | 'keyword';
  ids: string[];
  change: (ids: string[], created?: MaterialTerm) => void;
  disabled: boolean;
};

export function MaterialTermField({ terms, kind, ids, disabled, change }: Props) {
  const locale = useLocale();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const composing = useRef(false);
  const [query, type] = useState('');
  const [open, show] = useState(false);
  const [active, highlight] = useState(0);
  const [marked, mark] = useState<number | null>(null);
  const title = t(locale, `app.material.${kind}`);
  const choices = terms.filter((term) => term.kind === kind);
  const label = query.trim();
  const normalized = label.normalize('NFKC').trim();
  const key = normalized && !normalized.includes('\0') ? codeKey(normalized) : '';
  const exact = key && choices.find((term) => codeKey(term.label) === key);
  const selected = !!exact && ids.includes(exact.id);
  const matches = selected
    ? []
    : choices.filter(
        (term) => !ids.includes(term.id) && (!key || codeKey(term.label).includes(key)),
      );
  const options = matches.map((row) => ({ id: row.id, label: row.label }));
  if (exact && !ids.includes(exact.id))
    options.sort((a, b) => Number(b.id === exact.id) - Number(a.id === exact.id));
  if (key && !exact)
    options.push({ id: '', label: tf(locale, 'app.material.createNamed', { name: label }) });
  const expanded = open && !disabled && options.length > 0;
  const index = options[active] ? active : 0;
  useEffect(() => {
    if (!expanded) return;
    const frame = requestAnimationFrame(() =>
      document.getElementById(id + '-' + index)?.scrollIntoView?.({ block: 'nearest' }),
    );
    return () => cancelAnimationFrame(frame);
  }, [expanded, index, id, query]);
  function reset() {
    type('');
    show(false);
    mark(null);
    highlight(0);
  }
  function choose(i: number) {
    const choice = options[i];
    if (!choice || disabled) return;
    if (choice.id) change([...ids, choice.id]);
    else {
      const termId = crypto.randomUUID();
      change([...ids, termId], { id: termId, kind, label, builtin: false, revision: 0 });
    }
    input.current?.focus();
    reset();
  }
  function remove(termId: string) {
    change(ids.filter((v) => v !== termId));
    input.current?.focus();
    reset();
  }
  return (
    <FormField label={title} htmlFor={id}>
      <div className="token-field material-term-field">
        {ids.map((termId, i) => {
          const name =
            choices.find((term) => term.id === termId)?.label ??
            t(locale, 'app.material.unavailable');
          return (
            <span key={termId} className="token-item" data-selected={marked === i}>
              <span>{name}</span>
              <PanelButton
                variant="ghost"
                size="compact"
                disabled={disabled}
                aria-label={tf(locale, 'app.material.remove', { name })}
                onClick={() => remove(termId)}
              >
                ×
              </PanelButton>
            </span>
          );
        })}
        <input
          id={id}
          ref={input}
          className="input token-editor"
          role="combobox"
          autoComplete="off"
          aria-autocomplete="list"
          aria-expanded={expanded}
          aria-controls={expanded ? id + '-list' : undefined}
          aria-activedescendant={expanded ? id + '-' + index : undefined}
          value={query}
          disabled={disabled}
          onCompositionStart={() => {
            composing.current = true;
          }}
          onCompositionEnd={() => {
            setTimeout(() => {
              composing.current = false;
            }, 0);
          }}
          onChange={(e) => {
            type(e.target.value);
            mark(null);
            highlight(0);
            show(true);
          }}
          onFocus={() => show(true)}
          onClick={() => show(true)}
          onBlur={() => {
            show(false);
            mark(null);
          }}
          onKeyDown={(event) => {
            const k = event.key;
            if (
              composing.current ||
              event.nativeEvent.isComposing ||
              event.nativeEvent.keyCode === 229
            ) {
              event.stopPropagation();
              if (k === 'Enter') event.preventDefault();
              return;
            }
            if (k === 'Escape' && (expanded || query || marked != null)) reset();
            else if (k === 'Enter') {
              if (expanded) choose(index);
              else show(true);
            } else if ((k === 'ArrowDown' || k === 'ArrowUp') && options.length) {
              const next = expanded
                ? (index + (k === 'ArrowDown' ? 1 : -1) + options.length) % options.length
                : k === 'ArrowDown'
                  ? 0
                  : options.length - 1;
              show(true);
              highlight(next);
              mark(null);
            } else if (
              !query &&
              ids.length &&
              ['ArrowLeft', 'ArrowRight', 'Backspace', 'Delete'].includes(k)
            ) {
              show(false);
              if (k === 'ArrowLeft') mark(Math.max(0, (marked ?? ids.length) - 1));
              else if (k === 'ArrowRight')
                mark(marked == null || marked === ids.length - 1 ? null : marked + 1);
              else if (!event.repeat) {
                if (marked != null) remove(ids[marked]!);
                else if (k === 'Backspace') mark(ids.length - 1);
              }
            } else return;
            event.preventDefault();
            event.stopPropagation();
          }}
        />
      </div>
      {expanded && (
        <div className="material-term-options" role="listbox" id={id + '-list'} aria-label={title}>
          {options.map((row, i) => (
            <div
              key={row.id}
              role="option"
              id={id + '-' + i}
              aria-selected={index === i}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(i)}
            >
              {row.label}
            </div>
          ))}
        </div>
      )}
      {open && selected && <span role="status">{t(locale, 'app.material.selected')}</span>}
    </FormField>
  );
}
