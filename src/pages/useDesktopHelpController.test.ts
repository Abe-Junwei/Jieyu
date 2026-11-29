// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
    document.body.innerHTML = '<main data-help-host></main>';
    document.querySelector('main')!.getBoundingClientRect = () =>
      ({ left: 0, top: 0, width: 800, height: 600 }) as DOMRect;
    rejectWith(code);
    const { result } = renderHook(() => useDesktopHelpController('zh-CN'));
    await act(() => result.current.open('home'));
    expect(result.current.error).toBe(t('zh-CN', key));
    expect(result.current.opening).toBe(false);
  });

  it('opens into the measured main area and leaves again', async () => {
    document.body.innerHTML = '<main data-help-host></main>';
    const main = document.querySelector('main')!;
    main.getBoundingClientRect = () => ({ left: 72, top: 8, width: 900, height: 600 }) as DOMRect;
    const openHelp = vi.fn(() => Promise.resolve());
    const closeHelp = vi.fn();
    (globalThis as { jieyuDesktop?: unknown }).jieyuDesktop = { openHelp, closeHelp };
    const { result } = renderHook(() => useDesktopHelpController('zh-CN'));
    await act(() => result.current.open('home'));
    expect(openHelp).toHaveBeenCalledWith('home', 'light', {
      x: 72,
      y: 8,
      width: 900,
      height: 600,
    });
    expect(result.current.active).toBe(true);
    act(() => result.current.close());
    expect(closeHelp).toHaveBeenCalled();
    expect(result.current.active).toBe(false);
  });
});
