// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { t } from '../i18n';
import { useDesktopHelpController } from './useDesktopHelpController';

function rejectWith(message: string) {
  (globalThis as { jieyuDesktop?: unknown }).jieyuDesktop = {
    openHelp: () =>
      Promise.reject(
        new Error(`Error invoking remote method 'desktop:open-help': Error: ${message}`),
      ),
  };
}

describe('useDesktopHelpController', () => {
  afterEach(() => {
    delete (globalThis as { jieyuDesktop?: unknown }).jieyuDesktop;
  });

  it.each([
    ['HELP_CONTENT_MISSING', 'app.help.missing'],
    ['HELP_TOPIC_UNKNOWN', 'app.help.topicMissing'],
    ['load failed', 'app.help.failed'],
  ] as const)('explains %s from the main process', async (code, key) => {
    rejectWith(code);
    const { result } = renderHook(() => useDesktopHelpController('zh-CN'));
    await act(() => result.current.open('home'));
    expect(result.current.error).toBe(t('zh-CN', key));
    expect(result.current.opening).toBe(false);
  });
});
