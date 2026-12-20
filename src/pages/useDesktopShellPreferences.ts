import { useCallback, useEffect, useState } from 'react';
import {
  LOCALE_PREFERENCE_STORAGE_KEY,
  detectLocale,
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
  const palette = useDesktopPalette();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const { uiFontScale, uiFontScaleMode } = useUiFontScaleRuntime(locale);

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
        setLocale(detectLocale());
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const handleLocaleChange = useCallback(async (nextLocale: Locale) => {
    await preloadLocaleDictionary(nextLocale);
    setStoredLocalePreference(nextLocale);
    setLocale(nextLocale);
  }, []);

  const handleFontScaleChange = useCallback((scale: number) => {
    persistUiFontScalePreference({ mode: 'manual', manualScale: scale });
  }, []);

  const handleFontScaleModeChange = useCallback(
    (mode: UiFontScaleMode) => {
      const current = readPersistedUiFontScalePreference();
      persistUiFontScalePreference({
        mode,
        manualScale: mode === 'manual' ? uiFontScale : current.manualScale,
      });
    },
    [uiFontScale],
  );

  return {
    locale,
    ...palette,
    isSettingsOpen,
    openSettings: useCallback(() => setIsSettingsOpen(true), []),
    closeSettings: useCallback(() => setIsSettingsOpen(false), []),
    uiFontScale,
    uiFontScaleMode,
    handleLocaleChange,
    handleFontScaleChange,
    handleFontScaleModeChange,
  };
}
