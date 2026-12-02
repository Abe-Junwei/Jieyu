import { test, expect } from '@playwright/test';
import { launch, stubFolderDialog } from './project-flow.fixtures';

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`transcription toolbar groups controls and refreshes shortcut hints: ${locale}`, async () => {
    const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!folder) throw new Error('desktop flow folder missing');
    const app = await launch(`toolbar-${locale}`, undefined, undefined, undefined, locale);
    try {
      await stubFolderDialog(app, folder);
      const page = await app.firstWindow();
      await app.evaluate((main) => {
        const electron = main as unknown as {
          BrowserWindow: {
            getAllWindows(): Array<{ setSize(width: number, height: number): void }>;
          };
        };
        electron.BrowserWindow.getAllWindows()[0]?.setSize(1440, 900);
      });
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(1440);
      await page.getByRole('button', { name: /^(Open folder|打开文件夹)$/ }).click();
      await page.getByRole('button', { name: 'Clip', exact: true }).click();
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const bar = page.getByTestId('desktop-playback-bar');
      await expect(
        bar.getByRole('group', { name: /^(Playback|播放)$/, exact: true }),
      ).toBeVisible();
      await expect(bar.getByRole('group', { name: /^(View|视图)$/, exact: true })).toBeVisible();
      const play = bar.getByRole('button', { name: /^(Play|播放)$/, exact: true });
      await expect(play).toBeEnabled();
      await play.focus();
      await expect(play).toHaveAttribute('aria-description', /Space|空格/);
      await page.getByRole('button', { name: /^(Settings|设置)$/, exact: true }).click();
      await page.getByRole('tab', { name: /^(Shortcuts|快捷键)$/, exact: true }).click();
      await page.getByRole('option', { name: /Play\/Pause|播放\s*\/\s*暂停/ }).click();
      await page.getByRole('button', { name: /^(Modify shortcut|修改按键)$/, exact: true }).click();
      await page.getByLabel(/^(New shortcut|新的快捷键)$/, { exact: true }).press('p');
      await page
        .getByRole('dialog')
        .last()
        .getByRole('button', { name: /^(Save|保存)$/, exact: true })
        .click();
      await page.getByRole('button', { name: /^(Close|关闭)$/, exact: true }).click();
      await play.focus();
      await expect(play).toHaveAttribute('aria-description', / · P$/);
      await page.locator('.timeline-annotation').first().click();
      await page.keyboard.press('p');
      await expect
        .poll(() => page.locator('audio').evaluate((el) => (el as HTMLAudioElement).paused))
        .toBe(false);
      await page.keyboard.press('p');
      await expect
        .poll(() => page.locator('audio').evaluate((el) => (el as HTMLAudioElement).paused))
        .toBe(true);
      await page.screenshot({ path: test.info().outputPath(`toolbar-${locale}-light.png`) });
      await page.getByRole('button', { name: /^(Settings|设置)$/, exact: true }).click();
      await page.getByRole('tab', { name: /^(Appearance|外观)$/, exact: true }).click();
      await page.getByRole('button', { name: /^(Dark|深色)$/, exact: true }).click();
      await page.getByRole('button', { name: /^(Close|关闭)$/, exact: true }).click();
      await page.screenshot({ path: test.info().outputPath(`toolbar-${locale}-dark.png`) });
      await app.evaluate(async (main) => {
        const electron = main as unknown as {
          BrowserWindow: {
            getAllWindows(): Array<{ setSize(width: number, height: number): void }>;
          };
        };
        electron.BrowserWindow.getAllWindows()[0]?.setSize(1040, 780);
      });
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(1040);
      const fit = await bar.evaluate((el) => {
        const box = el.getBoundingClientRect();
        return [...el.querySelectorAll('button, summary, input')]
          .filter((node) => node.checkVisibility())
          .every((node) => {
            const item = node.getBoundingClientRect();
            return item.left >= box.left && item.right <= box.right && item.bottom <= box.bottom;
          });
      });
      expect(fit).toBe(true);
      await page.screenshot({ path: test.info().outputPath(`toolbar-${locale}-narrow.png`) });
    } finally {
      await app.close();
    }
  });
}
