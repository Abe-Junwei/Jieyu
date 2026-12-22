/**
 * @vitest-environment jsdom
 */

import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { LocaleProvider } from '../i18n';
import { DesktopSettingsDialog } from './DesktopSettingsDialog';

afterEach(() => {
  cleanup();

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
  it('keeps all three categories without a project and supports keyboard navigation', () => {
    renderDialog();
    expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
      '界面',
      '快捷键',
      '备份',
    ]);
    expect(screen.getByRole('combobox')).toHaveProperty('value', 'zh-CN');
    const first = screen.getByRole('tab', { name: '界面' });
    fireEvent.keyDown(first, { key: 'End' });
    expect(document.activeElement).toBe(screen.getByRole('tab', { name: '备份' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Home' });
    expect(document.activeElement).toBe(first);
  });
});
