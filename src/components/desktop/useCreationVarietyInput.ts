import { useState } from 'react';
import { t, useLocale } from '../../i18n';

type Entry = { id: string; value: string; error: string; dialectId?: string | undefined };

export function useCreationVarietyInput() {
  const [entry, set] = useState<Entry | null>(null);
  const locale = useLocale();
  const focus = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());
  const close = () => {
    if (entry) focus(entry.id);
    set(null);
  };
  function error(message: string) {
    if (!entry) return;
    set({ ...entry, error: message });
    document.getElementById(entry.id + '-input')?.focus();
  }
  function finish() {
    if (entry?.value.trim()) {
      if (!entry.error) error(t(locale, 'app.creation.pendingVariety'));
      else document.getElementById(entry.id + '-input')?.focus();
      return false;
    }
    set(null);
    return true;
  }
  return {
    entry,
    finish,
    error,
    close,
    focus,
    start(id: string, dialectId?: string) {
      if (finish()) set({ id, value: '', error: '', dialectId });
    },
    change(value: string) {
      if (entry) set({ ...entry, value, error: '' });
    },
  };
}
