import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { t, tf, useLocale } from '../../i18n';
import { FormField } from './FormField';
import { PanelButton } from './PanelButton';
import '../../styles/foundation/token-field.css';

type Item = { key: string; text: string };
type Props = {
  label: string;
  initial: Item[];
  name?: string;
  form?: string | undefined;
  onValue?: (items: Item[]) => void;
};
export function TokenList({ values }: { values: string[] }) {
  return (
    <span className="token-list">
      {values.map((text, i) => (
        <span className="token-item" key={i}>
          {text}
        </span>
      ))}
    </span>
  );
}

// The parent owns the form draft (including pending text). Keep a committed
// baseline here so Escape can restore the edited token without changing its ID.
export function TokenField({ label, initial, name, form, onValue }: Props) {
  const locale = useLocale();
  const id = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const [items, setItems] = useState(initial);
  const [editing, edit] = useState<number | null>(null);
  const [selected, select] = useState<number | null>(null);
  const [raw, type] = useState('');
  const [key, newKey] = useState(() => crypto.randomUUID());
  const composing = useRef(false);
  const finishing = useRef(false);
  function project(value: string) {
    const text = value.trim();
    if (editing != null && items[editing]?.text === value) return items;
    if (!text) return items;
    if (editing == null) return [...items, { key, text }];
    return items.map((row, i) => (i === editing ? { ...row, text } : row));
  }
  function commit(rows: Item[]) {
    setItems(rows);
    select(null);
    edit(null);
    type('');
    newKey(crypto.randomUUID());
    onValue?.(rows);
  }
  function start(index: number) {
    const row = items[index]!;
    edit(index);
    type(row.text);
    select(null);
    input.current?.focus();
    requestAnimationFrame(() => input.current?.select());
  }
  function remove(index: number) {
    commit(items.filter((_, i) => i !== index));
    input.current?.focus();
  }
  function keyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      composing.current ||
      finishing.current ||
      event.nativeEvent.isComposing ||
      event.nativeEvent.keyCode === 229
    ) {
      event.stopPropagation();
      if (event.key === 'Enter') event.preventDefault();
      return;
    }
    const k = event.key;
    if (k === 'Escape' && (editing != null || selected != null || raw)) {
      event.preventDefault();
      event.stopPropagation();
      commit(items);
    } else if (k === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      if (selected != null) start(selected);
      else if (raw || editing != null) commit(project(raw));
    } else if (
      !raw &&
      editing == null &&
      items.length &&
      ['ArrowLeft', 'ArrowRight', 'Backspace', 'Delete'].includes(k)
    ) {
      event.preventDefault();
      event.stopPropagation();
      if (k === 'ArrowRight')
        select(selected == null || selected === items.length - 1 ? null : selected + 1);
      else if (k === 'ArrowLeft') select(Math.max(0, (selected ?? items.length) - 1));
      else if (!event.repeat) {
        if (selected != null) remove(selected);
        else if (k === 'Backspace') select(items.length - 1);
      }
    }
  }
  const editor = (
    <textarea
      rows={1}
      key="editor"
      id={id}
      ref={input}
      className="input token-editor"
      value={raw}
      autoComplete="off"
      placeholder={!items.length ? t(locale, 'app.token.placeholder') : undefined}
      aria-describedby={selected == null ? undefined : id + '-' + selected}
      onCompositionStart={() => {
        composing.current = true;
      }}
      onCompositionEnd={() => {
        composing.current = false;
        finishing.current = true;
        requestAnimationFrame(() => {
          finishing.current = false;
        });
      }}
      onKeyUp={() => {
        finishing.current = false;
      }}
      onKeyDown={keyDown}
      onChange={(e) => {
        select(null);
        type(e.target.value);
        onValue?.(project(e.target.value));
      }}
      onBlur={() => {
        select(null);
        if (raw || editing != null) commit(project(raw));
      }}
      onPaste={(e) => {
        const content = e.clipboardData.getData('text/plain');
        if (!/[\r\n]/.test(content) || composing.current) return;
        e.preventDefault();
        const node = e.currentTarget;
        const lines = (
          node.value.slice(0, node.selectionStart) +
          content +
          node.value.slice(node.selectionEnd)
        )
          .split(/\r\n?|\n/)
          .map((s) => s.trim())
          .filter(Boolean);
        if (!lines.length) return;
        const rows = [...items];
        rows.splice(
          editing ?? rows.length,
          editing == null ? 0 : 1,
          ...lines.map((text, i) => ({
            key: i === 0 && editing != null ? items[editing]!.key : crypto.randomUUID(),
            text,
          })),
        );
        commit(rows);
      }}
    />
  );
  return (
    <FormField label={label} htmlFor={id}>
      {name && (
        <input
          type="hidden"
          form={form}
          name={name}
          value={JSON.stringify(project(raw).map((row) => row.text))}
        />
      )}
      <div
        className="token-field"
        onMouseDown={(event) => {
          if (event.currentTarget === event.target) {
            event.preventDefault();
            input.current?.focus();
          }
        }}
      >
        {[...items, null].map((row, i) => {
          if (i === (editing ?? items.length)) return editor;
          if (!row) return null;
          return (
            <span className="token-item" data-selected={selected === i} key={row.key}>
              <PanelButton
                variant="ghost"
                size="compact"
                id={id + '-' + i}
                aria-label={tf(locale, 'app.token.edit', { value: row.text })}
                onClick={() => start(i)}
              >
                {row.text}
              </PanelButton>
              <PanelButton
                variant="ghost"
                size="compact"
                aria-label={tf(locale, 'app.token.remove', { value: row.text })}
                onClick={() => remove(i)}
              >
                ×
              </PanelButton>
            </span>
          );
        })}
      </div>
    </FormField>
  );
}
