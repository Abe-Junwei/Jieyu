import { capturePanelThemes } from './panel-theme-capture';
import { test, expect, type Page } from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchManualApp } from './manual-support';

async function openShortcuts(page: Page) {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('tab', { name: 'Shortcuts', exact: true }).click();
  return page.getByRole('listbox', { name: 'Keyboard shortcuts', exact: true });
}

test('settings shortcuts save, reopen, restart and reset the effective binding', async () => {
  const userData = mkdtempSync(join(tmpdir(), 'jieyu-shortcuts-'));
  let app = await launchManualApp('en-US', userData);
  try {
    let page = await app.firstWindow();
    let list = await openShortcuts(page);
    let play = list.getByRole('option', { name: /Play\/Pause/ });
    const defaultKey = await play.locator('kbd').innerText();
    await play.click();
    await page.getByRole('button', { name: 'Modify shortcut', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Change shortcut: Play/Pause', exact: true });
    const recordingInput = editor.getByLabel('New shortcut', { exact: true });
    await expect(recordingInput).toBeFocused();
    await expect(recordingInput).toHaveCSS('box-shadow', /0px 0px 0px 3px$/);
    await capturePanelThemes(editor, 'shortcut-recorder');
    expect(
      await editor.evaluate((dialog) => {
        const title = dialog.querySelector('.dialog-shell__title')!.getBoundingClientRect();
        const current = dialog
          .querySelector('.pnl-shortcut-recorder-dialog__current')!
          .getBoundingClientRect();
        const next = dialog
          .querySelector('.pnl-shortcut-recorder-dialog__input')!
          .getBoundingClientRect();
        return [current.top - title.bottom, next.top - current.bottom].map((value) =>
          Math.round(value),
        );
      }),
    ).toEqual([16, 12]);
    await editor.getByLabel('New shortcut', { exact: true }).press('p');
    await editor.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(editor).toBeHidden();
    await expect(play.locator('kbd')).toHaveText('P');

    await page.getByRole('button', { name: 'Close', exact: true }).click();
    list = await openShortcuts(page);
    await expect(list.getByRole('option', { name: /Play\/Pause/ }).locator('kbd')).toHaveText('P');

    await app.close();
    app = await launchManualApp('en-US', userData);
    page = await app.firstWindow();
    list = await openShortcuts(page);
    play = list.getByRole('option', { name: /Play\/Pause/ });
    await expect(play.locator('kbd')).toHaveText('P');
    await play.click();
    await page.getByRole('button', { name: 'Reset', exact: true }).click();
    await expect(play.locator('kbd')).toHaveText(defaultKey);
    await expect(page.getByRole('button', { name: 'Reset', exact: true })).toHaveCount(0);

    await page.getByRole('button', { name: 'Close', exact: true }).click();
    list = await openShortcuts(page);
    await expect(list.getByRole('option', { name: /Play\/Pause/ }).locator('kbd')).toHaveText(
      defaultKey,
    );
  } finally {
    await app.close();
    rmSync(userData, { recursive: true, force: true });
  }
});

test('settings shortcuts search, cancel and reject conflicting bindings', async () => {
  const app = await launchManualApp('en-US');
  try {
    const page = await app.firstWindow();
    const list = await openShortcuts(page);
    const search = page.getByLabel('Search shortcuts', { exact: true });
    await search.fill('Play/Pause');
    await expect(list.getByRole('option')).toHaveCount(1);
    await search.fill('');

    const play = list.getByRole('option', { name: /Play\/Pause/ });
    const defaultKey = await play.locator('kbd').innerText();
    await play.click();
    await page.getByRole('button', { name: 'Modify shortcut', exact: true }).click();
    let editor = page.getByRole('dialog', { name: 'Change shortcut: Play/Pause', exact: true });
    await editor.getByLabel('New shortcut', { exact: true }).press('p');
    await editor.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(play.locator('kbd')).toHaveText(defaultKey);

    await page.getByRole('button', { name: 'Modify shortcut', exact: true }).click();
    editor = page.getByRole('dialog', { name: 'Change shortcut: Play/Pause', exact: true });
    await editor.getByLabel('New shortcut', { exact: true }).press('p');
    await editor.getByRole('button', { name: 'Save', exact: true }).click();

    const segment = list.getByRole('option', { name: /Play this segment/ });
    const segmentDefault = await segment.locator('kbd').innerText();
    await segment.click();
    await page.getByRole('button', { name: 'Modify shortcut', exact: true }).click();
    editor = page.getByRole('dialog', { name: 'Change shortcut: Play this segment', exact: true });
    await editor.getByLabel('New shortcut', { exact: true }).press('p');
    await expect(editor.getByText(/Already used by/)).toBeVisible();
    await expect(editor.getByLabel('New shortcut', { exact: true })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await capturePanelThemes(editor, 'shortcut-recorder-conflict');
    await expect(editor.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
    await editor.getByLabel('New shortcut', { exact: true }).press('Escape');
    await expect(editor).toBeHidden();
    await expect(page.getByRole('dialog', { name: 'Settings', exact: true })).toBeVisible();
    await expect(segment.locator('kbd')).toHaveText(segmentDefault);
  } finally {
    await app.close();
  }
});

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`settings shortcuts ${locale} layout and theme smoke`, async () => {
    const app = await launchManualApp(locale);
    try {
      const page = await app.firstWindow();
      await app.evaluate((main) => {
        const host = main as unknown as {
          BrowserWindow: { getAllWindows(): { setContentSize(w: number, h: number): void }[] };
        };
        host.BrowserWindow.getAllWindows()[0]!.setContentSize(1440, 888);
      });
      // desktop-selector-locale: this smoke explicitly checks the selected UI locale.
      await page
        .getByRole('button', { name: locale === 'zh-CN' ? '设置' : 'Settings', exact: true })
        .click();
      // desktop-selector-locale: this smoke explicitly checks the selected UI locale.
      await page
        .getByRole('tab', { name: locale === 'zh-CN' ? '快捷键' : 'Shortcuts', exact: true })
        .click();
      // desktop-selector-locale: the search label must follow the selected UI locale.
      await expect(
        page.getByLabel(locale === 'zh-CN' ? '搜索快捷键' : 'Search shortcuts', { exact: true }),
      ).toBeVisible();
      await expect(page.getByRole('option')).toHaveCount(10);
      const settings = page.locator('.pnl-desktop-settings-dialog');
      await capturePanelThemes(settings, 'settings-shortcuts');
      await expect
        .poll(() =>
          settings.evaluate((element) => Math.round(element.getBoundingClientRect().width)),
        )
        .toBe(
          await page.evaluate(() =>
            Math.round(
              720 +
                480 *
                  (Math.max(
                    1,
                    Number(document.documentElement.style.getPropertyValue('--ui-font-scale')),
                  ) -
                    1),
            ),
          ),
        );
      await expect(
        settings.getByText(
          /^(全部操作|All actions|已修改 ?\d+|Modified ?\d+|恢复全部默认|Reset all)$/,
        ),
      ).toHaveCount(0);
      const selected = page.getByRole('option', { selected: true });
      await expect
        .poll(() => selected.evaluate((element) => getComputedStyle(element).backgroundColor))
        .not.toMatch(/^(transparent|rgba\(0,\s*0,\s*0,\s*0\))$/);
      await page.screenshot({
        path: test.info().outputPath(`settings-shortcuts-${locale}-light.png`),
        animations: 'disabled',
        scale: 'css',
      });
      // desktop-selector-locale: appearance navigation must follow the selected UI locale.
      await page
        .getByRole('tab', { name: locale === 'zh-CN' ? '界面' : 'Interface', exact: true })
        .click();
      await capturePanelThemes(settings, 'settings-appearance');
      // desktop-selector-locale: theme selection must follow the selected UI locale.
      await page
        .getByRole('button', { name: locale === 'zh-CN' ? '深色' : 'Dark', exact: true })
        .click();
      // desktop-selector-locale: return to the same selected-language shortcuts tab.
      await page
        .getByRole('tab', { name: locale === 'zh-CN' ? '快捷键' : 'Shortcuts', exact: true })
        .click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
      await expect
        .poll(() => selected.evaluate((element) => getComputedStyle(element).backgroundColor))
        .not.toMatch(/^(transparent|rgba\(0,\s*0,\s*0,\s*0\))$/);
      await page.screenshot({
        path: test.info().outputPath(`settings-shortcuts-${locale}-dark.png`),
        animations: 'disabled',
        scale: 'css',
      });
      if (process.env.JIEYU_PANEL_THEME_AUDIT === '1') {
        await page.getByRole('tab', { name: /^(Interface|界面)$/ }).click();
        await capturePanelThemes(settings, 'settings-language');
      }
      await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(800, 600));
      await page.locator('html').evaluate((el) => el.style.setProperty('--ui-font-scale', '1.4'));
      await expect(settings).toBeVisible();
      expect(await settings.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await page.screenshot({ path: test.info().outputPath(`settings-${locale}-800-140.png`) });
      await settings.getByRole('button', { name: /^(Close|关闭)$/, exact: true }).click();
      await expect(settings).toBeHidden();
    } finally {
      await app.close();
    }
  });
}
