import { capturePanelThemes } from './panel-theme-capture';
import { expect, test } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, stubFolderDialog } from './project-flow.fixtures';

test('desktop palette D1 navigation keeps a shared track and separate current states', async () => {
  const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  if (!folder) throw new Error('desktop flow fixture missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-rail-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('rail');
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1100, height: 780 });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.getByRole('button', { name: 'Open folder', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const parent = page.getByRole('link', { name: 'Transcription', exact: true });
    await parent.click();
    const group = page.locator('.desktop-rail-subnav-host:has(.desktop-rail-subnav)');
    const timeline = group.getByRole('button', { name: 'Timeline view', exact: true });
    const parallel = group.getByRole('button', { name: 'Parallel view', exact: true });
    await expect(group).toHaveCSS('height', '122px');
    await expect(group).toHaveCSS('width', '44px');
    await expect(parent).toHaveCSS('background-color', 'rgb(245, 243, 233)');
    await expect(timeline).toHaveCSS('width', '32px');
    await expect(timeline).toHaveCSS('background-color', 'rgb(73, 119, 123)');
    await capturePanelThemes(page.locator('.app-left-rail'), 'palette-d1');
    await parallel.hover();
    await expect(parallel).toHaveCSS('background-color', 'rgb(33, 81, 88)');
    await page.mouse.move(500, 400);
    await timeline.focus();
    await page.keyboard.press('Tab');
    await expect(parallel).toBeFocused();
    await expect(parallel).toHaveCSS('outline-style', 'solid');
    await expect(timeline).toHaveAttribute('aria-current', 'page');
    await page.keyboard.press('Enter');
    await expect(parallel).toHaveAttribute('aria-current', 'page');
    await page.emulateMedia({ colorScheme: 'dark' });
    await expect(group).toHaveCSS('background-color', 'rgb(39, 73, 74)');
    await expect(parent).toHaveCSS('background-color', 'rgb(214, 230, 225)');
    await expect(parallel).toHaveCSS('background-color', 'rgb(74, 112, 113)');
    await timeline.click();
    await expect(timeline).toHaveAttribute('aria-current', 'page');
  } finally {
    await app.close();
    rmSync(copy, { recursive: true, force: true });
  }
});
