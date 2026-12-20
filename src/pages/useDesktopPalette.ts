import { useEffect, useLayoutEffect, useState } from 'react';
import {
  APPEARANCE_KEY,
  applyDesktopPalette,
  readDesktopPalette,
  type Appearance,
} from '../utils/desktopAppearance';
import { THEME_MODE_STORAGE_KEY } from '../utils/theme';
import type { ThemeMode } from '../components/settings/settingsConstants';

export function useDesktopPalette() {
  const [palette, setPalette] = useState(readDesktopPalette);
  const [failed, setFailed] = useState(new Set<string>());

  useLayoutEffect(() => {
    applyDesktopPalette(palette);
    if (palette.themeMode !== 'system') return;
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const update = () => applyDesktopPalette(palette);
    media?.addEventListener('change', update);
    return () => media?.removeEventListener('change', update);
  }, [palette]);

  useEffect(() => {
    function reload(event: Event) {
      const key =
        event instanceof StorageEvent
          ? event.key
          : event instanceof CustomEvent
            ? event.detail
            : null;
      if (key && key !== APPEARANCE_KEY && key !== THEME_MODE_STORAGE_KEY) return;
      const next = readDesktopPalette();
      setPalette((old) => ({
        appearance: key === THEME_MODE_STORAGE_KEY ? old.appearance : next.appearance,
        themeMode: key === APPEARANCE_KEY ? old.themeMode : next.themeMode,
      }));
      setFailed((old) => new Set([...old].filter((item) => key && item !== key)));
    }
    window.addEventListener('storage', reload);
    window.addEventListener('jieyu-preferences-restored', reload);
    return () => {
      window.removeEventListener('storage', reload);
      window.removeEventListener('jieyu-preferences-restored', reload);
    };
  }, []);

  function persist(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
      setFailed((old) => {
        const next = new Set(old);
        next.delete(key);
        return next;
      });
    } catch {
      setFailed((old) => new Set(old).add(key));
    }
  }

  return {
    themeMode: palette.themeMode,
    setThemeMode(themeMode: ThemeMode) {
      setPalette((old) => ({ ...old, themeMode }));
      persist(THEME_MODE_STORAGE_KEY, themeMode);
    },
    appearanceControl: {
      value: palette.appearance,
      failed: failed.size > 0,
      select(appearance: Appearance) {
        setPalette((old) => ({ ...old, appearance }));
        persist(APPEARANCE_KEY, appearance);
      },
    },
  };
}
