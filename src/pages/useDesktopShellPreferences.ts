import { readDesktopProjectHost } from '../desktop/projectReadHost';
import { desktopReadAnchor } from './desktopReadAnchor';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  LOCALE_PREFERENCE_STORAGE_KEY,
  detectLocale,
  getStoredLocalePreference,
  preloadLocaleDictionary,
  setStoredLocalePreference,
  type Locale,
} from '../i18n';
import {
  persistUiFontScalePreference,
  readPersistedUiFontScalePreference,
  type UiFontScaleMode,
} from '../utils/panelAdaptiveLayout';
import { useUiFontScaleRuntime } from '../hooks/ui/useUiFontScaleRuntime';
import { useDesktopPalette } from './useDesktopPalette';

export function useDesktopShellPreferences() {
  const [locale, setLocale] = useState<Locale>(() => detectLocale());
  useEffect(() => {
    readDesktopProjectHost()?.syncCliLocale?.(locale);
  }, [locale]);
  const localeRequest = useRef(0);
  const [fontSaved, setFontSaved] = useState(true);
  const palette = useDesktopPalette();
  const [settingsTab, setSettingsTab] = useState<'appearance' | 'backup' | null>(null);
  const { uiFontScale, uiFontScaleMode } = useUiFontScaleRuntime(locale);

  const restoreReadAnchor = useRef<ReturnType<typeof desktopReadAnchor>>(undefined);
  // Root tokens and portaled dialogs must see the same effective scale.
  useLayoutEffect(() => {
    const style = document.documentElement.style;
    const previous = style.getPropertyValue('--ui-font-scale');
    style.setProperty('--ui-font-scale', String(uiFontScale));
    restoreReadAnchor.current?.();
    restoreReadAnchor.current = undefined;
    return () => {
      restoreReadAnchor.current = desktopReadAnchor();
      if (previous) style.setProperty('--ui-font-scale', previous);
      else style.removeProperty('--ui-font-scale');
    };
  }, [uiFontScale]);

  useEffect(() => {
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        document.documentElement.setAttribute('data-motion-ready', '');
      });
    });
  }, []);

  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === null || event.key === LOCALE_PREFERENCE_STORAGE_KEY) {
        localeRequest.current += 1;
        setLocale(detectLocale());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => {
      localeRequest.current += 1;
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const handleLocaleChange = useCallback(async (nextLocale: Locale) => {
    const request = ++localeRequest.current;
    await preloadLocaleDictionary(nextLocale);
    if (request !== localeRequest.current) return;
    setLocale(nextLocale);
    setStoredLocalePreference(nextLocale);
    if (getStoredLocalePreference() !== nextLocale)
      throw new Error('Language preference not saved');
  }, []);

  const handleFontScaleChange = useCallback((scale: number) => {
    persistUiFontScalePreference({ mode: 'manual', manualScale: scale }, setFontSaved);
  }, []);

  const handleFontScaleModeChange = useCallback(
    (mode: UiFontScaleMode) => {
      const current = readPersistedUiFontScalePreference();
      persistUiFontScalePreference(
        {
          mode,
          manualScale: mode === 'manual' ? Math.round(uiFontScale * 20) / 20 : current.manualScale,
        },
        setFontSaved,
      );
    },
    [uiFontScale],
  );

  return {
    locale,
    ...palette,
    fontSaved,
    isSettingsOpen: settingsTab !== null,
    initialTab: settingsTab ?? 'appearance',
    openBackups: useCallback(() => setSettingsTab('backup'), []),
    openSettings: useCallback(() => setSettingsTab('appearance'), []),
    closeSettings: useCallback(() => setSettingsTab(null), []),
    uiFontScale,
    uiFontScaleMode,
    handleLocaleChange,
    handleFontScaleChange,
    handleFontScaleModeChange,
  };
}
