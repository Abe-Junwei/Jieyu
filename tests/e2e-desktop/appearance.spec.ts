import { capturePanelThemes } from './panel-theme-capture';
import { test, expect, type ElectronApplication } from '@playwright/test';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchManualApp } from './manual-support';

async function settings(app: ElectronApplication) {
  const page = await app.firstWindow();
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Appearance', exact: true }).click();
  await expect(page.locator('.desktop-palette')).toBeVisible();
  return page;
}

for (const existing of [false, true]) {
  test('desktop palette restart ' + (existing ? 'upgrade' : 'new profile'), async () => {
    const dir = mkdtempSync(join(tmpdir(), 'jieyu-palette-'));
    if (existing) mkdirSync(join(dir, 'preferences'));
    let app = await launchManualApp('en-US', dir);
    try {
      let page = await settings(app);
      const initial = existing ? 'ink' : 'qing';
      const picked = existing ? 'qing' : 'ink';
      await expect(page.locator('input[value="' + initial + '"]')).toBeChecked();
      await expect(
        page.evaluate(() => localStorage.getItem('jieyu-desktop-appearance-v1')),
      ).resolves.toBeNull();
      await app.close();
      app = await launchManualApp('en-US', dir);
      page = await settings(app);
      const defaultChoice = page.locator('input[value="' + initial + '"]');
      await expect(defaultChoice).toBeChecked();
      if (!existing) await capturePanelThemes(page.locator('.pnl-desktop-settings-dialog'), 'palette-settings');
      await defaultChoice.click();
      expect(await page.evaluate(() => localStorage.getItem('jieyu-desktop-appearance-v1'))).toBe(
        initial,
      );
      await page.getByRole('button', { name: 'Dark', exact: true }).click();
      await page.locator('input[value="' + initial + '"]').focus();
      await page.keyboard.press(existing ? 'ArrowRight' : 'ArrowLeft');
      await expect(page.locator('input[value="' + picked + '"]')).toBeChecked();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await app.close();
      app = await launchManualApp('en-US', dir);
      page = await settings(app);
      await expect(page.locator('input[value="' + picked + '"]')).toBeChecked();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect(page.locator('.app-left-rail')).toHaveCSS(
        'background-color',
        existing ? 'rgb(25, 56, 58)' : 'rgb(12, 12, 9)',
      );
      await page.screenshot({
        animations: 'disabled',
        scale: 'css',
        path: test.info().outputPath(picked + '-dark.png'),
      });
      await page.getByRole('button', { name: 'Light', exact: true }).click();
      await expect(page.locator('.app-left-rail')).toHaveCSS(
        'background-color',
        existing ? 'rgb(8, 61, 68)' : 'rgb(255, 255, 255)',
      );
      await page.screenshot({
        animations: 'disabled',
        scale: 'css',
        path: test.info().outputPath(picked + '-light.png'),
      });
    } finally {
      await app.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
}
