import { useId, useState } from 'react';
import type { ParticipantRow } from '../app/desktopProjectReadPageAccess';
import { FormField } from '../components/ui/FormField';
import { t, useLocale } from '../i18n';
import { displayPerson } from './materialDraft';

export function MaterialPersonPicker({
  people,
  choose,
}: {
  people: ParticipantRow[];
  choose: (id: string) => void;
}) {
  const locale = useLocale();
  const id = useId();
  const [query, type] = useState('');
  const [active, set] = useState(0);
  const key = (s: string) => s.normalize('NFKC').toLowerCase().trim();
  const rows = people.filter((p) => key(displayPerson(p)).includes(key(query)));
  const index = rows[active] ? active : 0;
  const title = t(locale, 'app.material.addPerson');
  return (
    <FormField label={t(locale, 'app.material.lookup')} htmlFor={id}>
      <input
        autoFocus
        className="input"
        id={id}
        role="combobox"
        autoComplete="off"
        aria-expanded={!!rows.length}
        aria-autocomplete="list"
        aria-controls={rows.length ? id + '-list' : undefined}
        aria-activedescendant={rows.length ? id + '-' + index : undefined}
        placeholder={t(locale, 'app.material.lookupHint')}
        value={query}
        onChange={(e) => {
          type(e.target.value);
          set(0);
        }}
        onKeyDown={(e) => {
          if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) {
            e.stopPropagation();
            return;
          }
          if (e.key === 'Enter') {
            e.preventDefault();
            e.stopPropagation();
            if (rows[index]) choose(rows[index].id);
          }
          if (rows.length && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
            e.preventDefault();
            const next = (index + (e.key === 'ArrowDown' ? 1 : -1) + rows.length) % rows.length;
            set(next);
            document.getElementById(id + '-' + next)?.scrollIntoView?.({ block: 'nearest' });
          }
        }}
      />
      {rows.length ? (
        <div
          role="listbox"
          className="material-term-options material-person-options"
          id={id + '-list'}
          aria-label={title}
        >
          {rows.map((p, i) => (
            <div
              key={p.id}
              id={id + '-' + i}
              role="option"
              aria-selected={false}
              data-active={i === index}
              onMouseMove={() => set(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(p.id)}
            >
              <span>{p.pseudonym || (!p.restricted && p.name)}</span>
              <span className="material-code">{p.code}</span>
            </div>
          ))}
        </div>
      ) : (
        <span role="status">{t(locale, 'app.material.noMatch')}</span>
      )}
    </FormField>
  );
}
