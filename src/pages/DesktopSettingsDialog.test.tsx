/**
 * @vitest-environment jsdom
 */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  forgetOpenProjectSession,
  rememberOpenProjectSession,
} from '../desktop/openProjectSession';
import { LocaleProvider } from '../i18n';
import { DesktopSettingsDialog } from './DesktopSettingsDialog';

afterEach(() => {
  cleanup();
  forgetOpenProjectSession();
  delete (globalThis as { jieyuDesktop?: unknown }).jieyuDesktop;
});

function renderDialog() {
  return render(
    <LocaleProvider locale="zh-CN">
      <DesktopSettingsDialog
        isOpen
        onClose={() => undefined}
        locale="zh-CN"
        themeMode="light"
        onThemeChange={() => undefined}
        onLocaleChange={() => undefined}
        fontScale={1}
        fontScaleMode="auto"
        onFontScaleChange={() => undefined}
        onFontScaleModeChange={() => undefined}
      />
    </LocaleProvider>,
  );
}

describe('DesktopSettingsDialog backups', () => {
  it('lists backups for the open project and hides the tab without one', async () => {
    const listSourceAlignmentBackups = vi.fn().mockResolvedValue({
      backups: [{ operationId: 'op-1', publishedAt: '2026-12-08T01:00:00Z' }],
    });
    (globalThis as { jieyuDesktop?: unknown }).jieyuDesktop = {
      projectReadEnabled: true,
      chooseDesktopFolder: vi.fn(),
      desktopCall: vi.fn(),
      desktopMediaUrl: vi.fn(),
      listDailyBackups: vi.fn().mockResolvedValue({ days: [] }),
      restoreDailyBackup: vi.fn(),
      listSourceAlignmentBackups,
      restoreSourceAlignmentBackup: vi.fn(),
    };
    renderDialog();
    expect(screen.queryByRole('tab', { name: '备份' })).toBeNull();

    act(() => rememberOpenProjectSession('session-1'));
    fireEvent.click(await screen.findByRole('tab', { name: '备份' }));
    expect(await screen.findByText('每日备份')).toBeTruthy();
    expect(listSourceAlignmentBackups).toHaveBeenCalledWith('session-1');
  });
});
