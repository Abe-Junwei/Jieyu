import { useId, useRef, useState } from 'react';
import { t, tf, type Locale } from '../../i18n';
import { keyEventToCombo } from './settingsHelpers';
import {
  formatKeyComboForDisplay,
  loadUserOverrides,
  removeUserOverride,
  saveUserOverride,
} from '../../services/KeybindingService';
import {
  desktopShortcutEntries,
  sameShortcut,
  shortcutConflict,
  shortcutLabel,
} from './DesktopShortcutSettings.helpers';
import { DesktopShortcutRecorder } from './DesktopShortcutRecorder';
import '../../styles/panels/desktop-shortcut-settings.css';

export function DesktopShortcutSettings({ locale }: { locale: Locale }) {
  const [overrides, setOverrides] = useState(loadUserOverrides);
  const [selectedId, setSelectedId] = useState('playPause');
  const [query, setQuery] = useState('');
  const [finding, setFinding] = useState(false);
  const [keyFilter, setKeyFilter] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const search = useRef<HTMLInputElement>(null);
  const modify = useRef<HTMLButtonElement>(null);
  const listId = useId();
  const visible = desktopShortcutEntries.filter((entry) => {
    const combo = overrides.get(entry.id) ?? entry.defaultKey;
    if (keyFilter !== null) return sameShortcut(combo, keyFilter);
    const term = query.trim().toLocaleLowerCase();
    return (
      shortcutLabel(locale, entry).toLocaleLowerCase().includes(term) ||
      formatKeyComboForDisplay(combo, locale)
        .toLocaleLowerCase()
        .replace(/\s/g, '')
        .includes(term.replace(/\s/g, ''))
    );
  });
  const selected = visible.find((entry) => entry.id === selectedId) ?? visible[0];
  const reset = () => {
    if (!selected) return;
    const conflict = shortcutConflict(selected.id, selected.defaultKey, overrides);
    if (conflict) {
      setError(
        tf(locale, 'app.shortcutSettings.conflict', { action: shortcutLabel(locale, conflict) }),
      );
      return;
    }
    try {
      removeUserOverride(selected.id);
      setOverrides(loadUserOverrides());
      setError('');
    } catch {
      setError(t(locale, 'app.shortcutSettings.saveFailed'));
    }
  };

  return (
    <section
      className="pnl-desktop-shortcuts-panel"
      aria-label={t(locale, 'app.shortcutSettings.title')}
    >
      <h3>{t(locale, 'app.shortcutSettings.title')}</h3>
      <div className="pnl-desktop-shortcuts-panel__search">
        <label>
          {t(locale, 'app.shortcutSettings.search')}
          <input
            ref={search}
            className="input"
            value={query}
            readOnly={finding}
            placeholder={t(
              locale,
              finding ? 'app.shortcutSettings.pressKey' : 'app.shortcutSettings.searchPlaceholder',
            )}
            onChange={(event) => {
              setQuery(event.target.value);
              setKeyFilter(null);
            }}
            onKeyDown={(event) => {
              if (!finding || event.nativeEvent.isComposing || event.key === 'Tab') return;
              event.preventDefault();
              event.stopPropagation();
              if (event.key === 'Escape') {
                setFinding(false);
                setKeyFilter(null);
                setQuery('');
                return;
              }
              const combo = keyEventToCombo(event.nativeEvent);
              if (!combo || ['Fn', 'Unidentified', 'Dead', 'Process'].includes(event.key)) return;
              setKeyFilter(combo);
              setQuery(formatKeyComboForDisplay(combo, locale));
            }}
          />
        </label>
        <button
          type="button"
          className="btn btn-ghost"
          aria-pressed={finding}
          onClick={() => {
            setFinding(!finding);
            search.current?.focus();
          }}
        >
          {t(locale, finding ? 'app.shortcutSettings.stopFinding' : 'app.shortcutSettings.findKey')}
        </button>
      </div>
      <div
        className="pnl-desktop-shortcuts-panel__list"
        role="listbox"
        aria-label={t(locale, 'app.shortcutSettings.list')}
        onKeyDown={(event) => {
          if (!selected || event.nativeEvent.isComposing) return;
          if (event.key === 'Enter') {
            event.preventDefault();
            setEditing(true);
            return;
          }
          const index = visible.indexOf(selected);
          const next =
            event.key === 'ArrowDown'
              ? Math.min(index + 1, visible.length - 1)
              : event.key === 'ArrowUp'
                ? Math.max(index - 1, 0)
                : event.key === 'Home'
                  ? 0
                  : event.key === 'End'
                    ? visible.length - 1
                    : -1;
          if (next < 0) return;
          event.preventDefault();
          setSelectedId(visible[next]!.id);
          event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]')[next]?.focus();
        }}
      >
        {visible.map((entry) => (
          <div
            key={entry.id}
            id={`${listId}-${entry.id}`}
            role="option"
            aria-selected={selected?.id === entry.id}
            tabIndex={selected?.id === entry.id ? 0 : -1}
            className="pnl-desktop-shortcuts-panel__row"
            onClick={() => {
              setSelectedId(entry.id);
              setError('');
            }}
            onDoubleClick={() => {
              setSelectedId(entry.id);
              setEditing(true);
            }}
          >
            <span>{shortcutLabel(locale, entry)}</span>
            <kbd>
              {formatKeyComboForDisplay(overrides.get(entry.id) ?? entry.defaultKey, locale)}
            </kbd>
            <span className="pnl-desktop-shortcuts-panel__custom">
              {overrides.has(entry.id) ? t(locale, 'app.shortcutSettings.custom') : ''}
            </span>
          </div>
        ))}
        {visible.length === 0 && (
          <div className="pnl-desktop-shortcuts-panel__empty">
            <p>{t(locale, 'app.shortcutSettings.empty')}</p>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                setQuery('');
                setKeyFilter(null);
                setFinding(false);
                search.current?.focus();
              }}
            >
              {t(locale, 'app.shortcutSettings.clear')}
            </button>
          </div>
        )}
      </div>
      <div className="pnl-desktop-shortcuts-panel__selection">
        <div>
          {selected && (
            <>
              <div>{shortcutLabel(locale, selected)}</div>
              <small>
                {tf(locale, 'app.shortcutSettings.default', {
                  key: formatKeyComboForDisplay(selected.defaultKey, locale),
                })}
              </small>
            </>
          )}
        </div>
        <button
          ref={modify}
          type="button"
          className="btn btn-ghost"
          disabled={!selected}
          onClick={() => setEditing(true)}
        >
          {t(locale, 'app.shortcutSettings.modify')}
        </button>
        {selected && overrides.has(selected.id) && (
          <button type="button" className="btn btn-ghost" onClick={reset}>
            {t(locale, 'app.shortcutSettings.reset')}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="pnl-desktop-shortcuts-panel__error">
          {error}
        </p>
      )}
      {editing && selected && (
        <DesktopShortcutRecorder
          entry={selected}
          overrides={overrides}
          locale={locale}
          onClose={() => {
            setEditing(false);
            modify.current?.focus();
          }}
          onSave={(combo) => {
            saveUserOverride(selected.id, combo);
            setOverrides(loadUserOverrides());
            setError('');
          }}
        />
      )}
    </section>
  );
}
