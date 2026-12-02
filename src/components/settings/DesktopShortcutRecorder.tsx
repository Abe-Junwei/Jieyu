import { useEffect, useRef, useState } from 'react';
import { t, tf, type Locale } from '../../i18n';
import { ModalPanel } from '../ui/ModalPanel';
import { keyEventToCombo } from './settingsHelpers';
import { formatKeyComboForDisplay, type KeybindingEntry } from '../../services/KeybindingService';
import { shortcutConflict, shortcutLabel } from './DesktopShortcutSettings.helpers';

export function DesktopShortcutRecorder(props: {
  entry: KeybindingEntry;
  overrides: ReadonlyMap<string, string>;
  locale: Locale;
  onClose: () => void;
  onSave: (combo: string) => void;
}) {
  const { entry, overrides, locale, onClose, onSave } = props;
  const [combo, setCombo] = useState('');
  const [error, setError] = useState('');
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const title = tf(locale, 'app.shortcutSettings.changeTitle', {
    action: shortcutLabel(locale, entry),
  });
  const conflict = combo ? shortcutConflict(entry.id, combo, overrides) : undefined;

  useEffect(() => {
    const capture = (event: KeyboardEvent) => {
      if (!root.current?.contains(event.target as Node)) return;
      if (event.isComposing || event.key === 'Process' || event.key === 'Dead') return;
      if (event.key === 'Tab') return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        onClose();
        return;
      }
      if (event.target !== input.current) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const next = keyEventToCombo(event);
      if (!next || ['Fn', 'Unidentified'].includes(event.key)) {
        setCombo('');
        setError(t(locale, 'app.shortcutSettings.invalid'));
        return;
      }
      setCombo(next);
      setError('');
    };
    document.addEventListener('keydown', capture, true);
    return () => document.removeEventListener('keydown', capture, true);
  }, [locale, onClose]);

  const save = () => {
    try {
      onSave(combo);
      onClose();
    } catch {
      setError(t(locale, 'app.shortcutSettings.saveFailed'));
    }
  };

  return (
    <ModalPanel
      isOpen
      onClose={onClose}
      title={title}
      ariaLabel={title}
      closeLabel={t(locale, 'app.shortcutSettings.close')}
      className="pnl-shortcut-recorder-dialog"
      containerRef={root}
      footer={
        <>
          <label className="pnl-shortcut-recorder-dialog__special">
            {t(locale, 'app.shortcutSettings.special')}
            <select
              className="input"
              value=""
              onChange={(event) => {
                setCombo(event.target.value);
                setError('');
                input.current?.focus();
              }}
            >
              <option value="">{t(locale, 'app.shortcutSettings.choose')}</option>
              <option value="enter">Enter</option>
              <option value="tab">Tab</option>
              <option value="escape">Esc</option>
            </select>
          </label>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            {t(locale, 'app.shortcutSettings.cancel')}
          </button>
          <button type="button" className="btn" disabled={!combo || !!conflict} onClick={save}>
            {t(locale, 'app.shortcutSettings.save')}
          </button>
        </>
      }
    >
      <p className="pnl-shortcut-recorder-dialog__current">
        {tf(locale, 'app.shortcutSettings.current', {
          key: formatKeyComboForDisplay(overrides.get(entry.id) ?? entry.defaultKey, locale),
        })}
      </p>
      <label className="pnl-shortcut-recorder-dialog__input">
        {t(locale, 'app.shortcutSettings.newKey')}
        <input
          ref={input}
          className="input"
          readOnly
          autoFocus
          value={combo ? formatKeyComboForDisplay(combo, locale) : ''}
          placeholder={t(locale, 'app.shortcutSettings.pressKey')}
        />
      </label>
      <p role="status" className={error || conflict ? 'pnl-shortcut-recorder-dialog__error' : ''}>
        {error ||
          (conflict
            ? tf(locale, 'app.shortcutSettings.conflict', {
                action: shortcutLabel(locale, conflict),
              })
            : t(locale, combo ? 'app.shortcutSettings.valid' : 'app.shortcutSettings.recording'))}
      </p>
    </ModalPanel>
  );
}
