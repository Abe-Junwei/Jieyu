// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import * as i18n from '../i18n';
import { afterEach, expect, it, vi } from 'vitest';
import { APPEARANCE_KEY, type Appearance } from '../utils/desktopAppearance';
import { persistUiFontScalePreference } from '../utils/panelAdaptiveLayout';
import { useDesktopShellPreferences } from './useDesktopShellPreferences';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  i18n.clearStoredLocalePreference();
  persistUiFontScalePreference({ mode: 'auto', manualScale: 1 });
  localStorage.clear();
  document.documentElement.removeAttribute('style');
  document.documentElement.removeAttribute('data-appearance');
});
it.each(['ink', 'qing'] as Appearance[])(
  'shares one manual scale with portals and restores auto in %s',
  (appearance) => {
    localStorage.setItem(APPEARANCE_KEY, appearance);
    const style = document.documentElement.style;
    const value = () => style.getPropertyValue('--ui-font-scale');
    style.setProperty('--ui-font-scale', '1.05');
    const { result, unmount } = renderHook(useDesktopShellPreferences);
    expect(value()).toBe('1.05');
    act(() => result.current.handleFontScaleChange(1.4));
    expect(value()).toBe('1.4');
    act(() => result.current.appearanceControl.select(appearance === 'ink' ? 'qing' : 'ink'));
    expect(value()).toBe('1.4');
    act(() => result.current.handleFontScaleModeChange('auto'));
    expect(value()).toBe('1.05');
    act(() => result.current.handleFontScaleChange(1.25));
    expect(value()).toBe('1.25');
    unmount();
    expect(value()).toBe('1.05');
  },
);

it('keeps the last language choice after a slower dictionary finishes and the shell reopens', async () => {
  i18n.setStoredLocalePreference('zh-CN');
  let finishEnglish!: () => void;
  const english = new Promise<void>((resolve) => {
    finishEnglish = resolve;
  });
  vi.spyOn(i18n, 'preloadLocaleDictionary').mockImplementation((locale) =>
    locale === 'en-US' ? english : Promise.resolve(),
  );
  const shell = renderHook(useDesktopShellPreferences);
  const first = shell.result.current.handleLocaleChange('en-US');
  await act(() => shell.result.current.handleLocaleChange('zh-CN'));
  await act(async () => {
    finishEnglish();
    await first;
  });
  expect(shell.result.current.locale).toBe('zh-CN');
  expect(i18n.getStoredLocalePreference()).toBe('zh-CN');
  shell.unmount();
  const reopened = renderHook(useDesktopShellPreferences);
  expect(reopened.result.current.locale).toBe('zh-CN');
  await act(() => reopened.result.current.handleLocaleChange('en-US'));
  expect(reopened.result.current.locale).toBe('en-US');
  expect(i18n.getStoredLocalePreference()).toBe('en-US');
});
