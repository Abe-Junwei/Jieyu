// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import * as i18n from '../i18n';
import { useDesktopShellPreferences } from './useDesktopShellPreferences';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  i18n.clearStoredLocalePreference();
});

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
