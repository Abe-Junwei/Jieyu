import { useEffect, type RefObject } from 'react';
export function usePlaceToolFocus({
  picking,
  settings,
  results,
  root,
  restore,
  setSettings,
  setItems,
  setPicking,
}: {
  picking: boolean;
  settings: boolean;
  results: boolean;
  root: RefObject<HTMLDivElement | null>;
  restore: RefObject<boolean>;
  setSettings: (v: boolean) => void;
  setItems: (v: null) => void;
  setPicking: (v: boolean) => void;
}) {
  useEffect(() => {
    if (!picking && !results && !settings) return;
    function escape(e: KeyboardEvent) {
      if (e.key !== 'Escape' || root.current?.closest('[inert]')) return;
      e.preventDefault();
      e.stopPropagation();
      if (settings || results) {
        if (root.current?.querySelector('.place-provider select:disabled')) return;
        setSettings(false);
        setItems(null);
        root.current?.querySelector<HTMLInputElement>('[name=query]')?.focus();
      } else {
        setPicking(false);
        root.current?.querySelector<HTMLButtonElement>('[aria-pressed]')?.focus();
      }
    }
    document.addEventListener('keydown', escape, true);
    return () => document.removeEventListener('keydown', escape, true);
  }, [picking, settings, results, root, setSettings, setItems, setPicking]);
  useEffect(() => {
    if (restore.current && !settings) {
      restore.current = false;
      root.current?.querySelector<HTMLInputElement>('[name=query]')?.focus();
    }
  }, [settings, restore, root]);
}
