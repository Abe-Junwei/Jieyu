/**
 * @vitest-environment jsdom
 */

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { MemoryRouter } from 'react-router-dom';
import type { ProjectCenterResult } from '../desktop/projectCenterTypes';
import { LocaleProvider } from '../i18n';
import { DesktopSettingsDialog } from './DesktopSettingsDialog';

afterEach(() => {
  cleanup();

  delete (globalThis as { jieyuDesktop?: unknown }).jieyuDesktop;
});

function renderDialog(onClose = () => {}) {
  return render(
    <LocaleProvider locale="zh-CN">
      <MemoryRouter>
        <DesktopSettingsDialog
          isOpen
          onClose={onClose}
          locale="zh-CN"
          themeMode="light"
          onThemeChange={() => undefined}
          onLocaleChange={() => undefined}
          fontScale={1}
          fontScaleMode="auto"
          onFontScaleChange={() => undefined}
          onFontScaleModeChange={() => undefined}
        />
      </MemoryRouter>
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

it('allows leaving a slow backup list, ignores stale replies and closes during the next load', async () => {
  const replies: Array<(result: ProjectCenterResult) => void> = [];
  const projectCenter = vi.fn(
    () => new Promise<ProjectCenterResult>((resolve) => replies.push(resolve)),
  );
  Object.assign(globalThis, {
    jieyuDesktop: {
      projectReadEnabled: true,
      chooseDesktopFolder: vi.fn(),
      desktopCall: vi.fn(),
      desktopMediaUrl: vi.fn(),
      projectCenter,
    },
  });
  const close = vi.fn();
  const view = renderDialog(close);
  const tab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
  expect(projectCenter).not.toHaveBeenCalled();
  tab('备份');
  expect(projectCenter).toHaveBeenCalledWith({ action: 'list', scope: 'backups' });
  tab('界面');
  expect(screen.getByRole('tab', { name: '界面' })).toHaveAttribute('aria-selected', 'true');
  tab('备份');
  expect(projectCenter).toHaveBeenCalledTimes(2);
  const reply = (folder: string): ProjectCenterResult => ({
    status: 'listed',
    snapshot: {
      projects: [],
      lastRestore: { folder, token: folder, projectKey: 'example', backupId: '1' },
    },
  });
  await act(async () => replies[1]!(reply('/current')));
  await act(async () => replies[0]!(reply('/obsolete')));
  expect(screen.getByText(/current/)).toBeVisible();
  expect(screen.queryByText(/obsolete/)).toBeNull();
  tab('界面');
  tab('备份');
  expect(projectCenter).toHaveBeenCalledTimes(3);
  fireEvent.click(screen.getByRole('button', { name: '关闭' }));
  expect(close).toHaveBeenCalledOnce();
  view.unmount();
  await act(async () => replies[2]!(reply('/closed')));
  expect(screen.queryByRole('dialog')).toBeNull();
});
