import {
  applyDataThemeAttribute,
  readStoredColorSchemePreference,
  resolveColorScheme,
} from './theme';

export const APPEARANCE_KEY = 'jieyu-desktop-appearance-v1';
export type Appearance = 'ink' | 'qing';
export function isAppearance(value: unknown): value is Appearance {
  return value === 'ink' || value === 'qing';
}

// Device-local default, deliberately absent from the JYB preference allowlist.
const DEFAULT_KEY = 'jieyu-desktop-appearance-default-v1';

export function initializeDesktopPalette() {
  const host = (globalThis as { jieyuDesktop?: { freshProfile?: boolean } }).jieyuDesktop;
  if (host?.freshProfile === true) {
    try {
      if (
        localStorage.getItem(DEFAULT_KEY) === null &&
        localStorage.getItem(APPEARANCE_KEY) === null
      ) {
        localStorage.setItem(DEFAULT_KEY, 'qing');
      }
    } catch {
      // If the default cannot be recorded, keep Ink across restarts.
    }
  }
  applyDesktopPalette(readDesktopPalette());
}

export function readAppearance(): Appearance {
  try {
    const value = localStorage.getItem(APPEARANCE_KEY);
    if (isAppearance(value)) return value;
    if (value === null && localStorage.getItem(DEFAULT_KEY) === 'qing') return 'qing';
  } catch {
    // Unknown profiles and unreadable preferences retain the original palette.
  }
  return 'ink';
}

export function readDesktopPalette() {
  return { appearance: readAppearance(), themeMode: readStoredColorSchemePreference() };
}

export function applyDesktopPalette({
  appearance,
  themeMode,
}: ReturnType<typeof readDesktopPalette>) {
  const root = document.documentElement;
  if (appearance === 'qing') root.dataset.appearance = 'qing';
  else root.removeAttribute('data-appearance');
  applyDataThemeAttribute(resolveColorScheme(themeMode));
}
