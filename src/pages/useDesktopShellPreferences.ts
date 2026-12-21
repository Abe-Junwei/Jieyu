import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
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
  const localeRequest = useRef(0);
  const palette = useDesktopPalette();
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const { uiFontScale, uiFontScaleMode } = useUiFontScaleRuntime(locale);

  // Root tokens and portaled dialogs must see the same manual scale.
  useLayoutEffect(() => {
    if (palette.appearanceControl.value !== 'qing' || uiFontScaleMode !== 'manual') return;
    const style = document.documentElement.style;
    const previous = style.getPropertyValue('--ui-font-scale');
    style.setProperty('--ui-font-scale', String(uiFontScale));
    return () => {
      if (previous) style.setProperty('--ui-font-scale', previous);
      else style.removeProperty('--ui-font-scale');
    };
  }, [palette.appearanceControl.value, uiFontScale, uiFontScaleMode]);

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
