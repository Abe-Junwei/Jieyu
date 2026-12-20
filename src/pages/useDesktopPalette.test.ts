// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import {
  APPEARANCE_KEY,
  initializeDesktopPalette,
  readAppearance,
} from '../utils/desktopAppearance';
import { initTheme, THEME_MODE_STORAGE_KEY } from '../utils/theme';
import { useDesktopPalette } from './useDesktopPalette';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  initTheme();
});

it('preserves explicit values through legacy initialization, falling back conservatively', () => {
  vi.stubGlobal('jieyuDesktop', { freshProfile: true });
  initializeDesktopPalette();
  expect(readAppearance()).toBe('qing');
  localStorage.setItem(APPEARANCE_KEY, 'unknown');
  expect(readAppearance()).toBe('ink');
  localStorage.setItem(APPEARANCE_KEY, 'qing');
  initTheme();
  expect(document.documentElement.dataset.appearance).toBeUndefined();
  expect(readAppearance()).toBe('qing');
  vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
    throw Error();
  });
  expect(readAppearance()).toBe('ink');
});

it('applies choices despite failed writes and retries the current selection', () => {
  const { result } = renderHook(useDesktopPalette);
  const fail = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
    throw Error();
  });
  act(() => {
    result.current.appearanceControl.select('qing');
    result.current.setThemeMode('dark');
  });
  expect(document.documentElement.dataset).toMatchObject({ appearance: 'qing', theme: 'dark' });
  expect(result.current.appearanceControl.failed).toBe(true);
  fail.mockRestore();
  act(() => result.current.appearanceControl.select('qing'));
  expect(localStorage.getItem(APPEARANCE_KEY)).toBe('qing');
  expect(result.current.appearanceControl.failed).toBe(true);
  act(() => result.current.setThemeMode('dark'));
  expect(result.current.appearanceControl.failed).toBe(false);
});

it('follows system changes only in system mode and reads restored or cleared values without writes', () => {
  const media = Object.assign(new EventTarget(), { matches: true });
  vi.stubGlobal('matchMedia', () => media);
  const { result } = renderHook(useDesktopPalette);
  const root = document.documentElement;
  expect(root.dataset.theme).toBe('dark');
  media.matches = false;
  act(() => {
    media.dispatchEvent(new Event('change'));
  });
  expect(root.dataset.theme).toBeUndefined();
  act(() => result.current.setThemeMode('dark'));
  act(() => {
    media.dispatchEvent(new Event('change'));
  });
  expect(root.dataset.theme).toBe('dark');
  localStorage.setItem(APPEARANCE_KEY, 'qing');
  act(() => {
    window.dispatchEvent(new CustomEvent('jieyu-preferences-restored', { detail: APPEARANCE_KEY }));
  });
  expect(root.dataset.appearance).toBe('qing');
  localStorage.clear();
  act(() => {
    window.dispatchEvent(new StorageEvent('storage'));
  });
  expect(root.dataset.appearance).toBeUndefined();
  expect(localStorage.getItem(THEME_MODE_STORAGE_KEY)).toBeNull();
  expect(localStorage.getItem(APPEARANCE_KEY)).toBeNull();
});

it('restores an absent explicit key to the local default through the real preference service', async () => {
  const {
    applyUserPreferences,
    restoreRecordedUserPreferences,
    readCurrentUserPreferences,
    collectUserPreferences,
  } = await import('../services/userPreferencesBackup');
  vi.stubGlobal('jieyuDesktop', { freshProfile: true });
  initializeDesktopPalette();
  const { result, unmount } = renderHook(useDesktopPalette);
  expect(result.current.appearanceControl.value).toBe('qing');
  expect(
    (await collectUserPreferences()).entries.some((item) =>
      item.key.includes('desktop-appearance'),
    ),
  ).toBe(false);
  const before = await readCurrentUserPreferences([APPEARANCE_KEY]);
  expect(before).toEqual([{ key: APPEARANCE_KEY, value: null }]);
  await act(async () => {
    await applyUserPreferences([{ key: APPEARANCE_KEY, value: 'ink' }]);
  });
  expect(result.current.appearanceControl.value).toBe('ink');
  await act(async () => {
    await restoreRecordedUserPreferences(before);
  });
  expect(result.current.appearanceControl.value).toBe('qing');
  unmount();
  vi.stubGlobal('jieyuDesktop', { freshProfile: false });
  expect(renderHook(useDesktopPalette).result.current.appearanceControl.value).toBe('qing');
});
