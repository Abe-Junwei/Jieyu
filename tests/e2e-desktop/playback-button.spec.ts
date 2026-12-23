import { useDesignScale } from './desktop-layout';
import { themeColor } from './appearance-color';
import { expect, test } from '@playwright/test';
import {
  launch,
  stubFolderDialog,
  transcriptionMedia,
  waitForAudio,
} from './project-flow.fixtures';
import { capturePanelThemes } from './panel-theme-capture';
import { setFontScale } from './participant-layout';

for (const locale of ['zh-CN', 'en-US'] as const) {
  test(`transcription playback button ${locale}`, async ({}, info) => {
    const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!folder) throw Error('missing fixture');
    const app = await launch('playback-button', undefined, undefined, undefined, locale);
    try {
      await stubFolderDialog(app, folder);
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 1440, height: 900 });
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
        .click();
      await expect(page.getByText('Clip', { exact: true }).first()).toBeVisible();
      await useDesignScale(page);
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await waitForAudio(page);
      const bar = page.getByTestId('desktop-playback-bar');
      const play = bar.locator('.desktop-tx-play');
      const jump = bar.locator('.desktop-tx-icon').nth(1);
      const icon = play.locator('svg');
      const root = page.locator('html');
      const audio = transcriptionMedia(page);
      const transparent = 'rgba(0, 0, 0, 0)';
      for (const theme of ['light', 'dark'] as const) {
        await root.evaluate((el, value) => el.setAttribute('data-theme', value), theme);
        const color = theme === 'light' ? 'rgb(0, 0, 0)' : await themeColor(icon, '--text-primary');
        await page.mouse.move(1, 1);
        await play.blur();
        await expect(play).toHaveAccessibleName(/^(Play|播放)$/);
        await expect(play).toHaveCSS('width', '28px');
        await expect(play).toHaveCSS('height', '28px');
        await expect(icon).toHaveCSS('width', '16px');
        await expect(icon).toHaveCSS('fill', color);
        await expect(jump.locator('svg')).toHaveCSS('fill', 'none');
        await expect(play).toHaveCSS('background-color', transparent);
        const shot = async (state: string) => {
          if (process.env.JIEYU_PANEL_THEME_AUDIT === '1')
            await bar.screenshot({ path: info.outputPath(theme + '-' + state + '.png') });
        };
        await shot('default');
        await jump.hover();
        const hover = await jump.evaluate((el) => getComputedStyle(el).backgroundColor);
        await play.hover();
        await expect(play).toHaveCSS('background-color', hover);
        await expect(play).not.toHaveCSS('background-color', transparent);
        await shot('hover');
        await page.mouse.down();
        await expect(play).not.toHaveCSS('background-color', hover);
        await shot('pressed');
        await page.mouse.up();
        await expect(play).toHaveAccessibleName(/^(Pause|暂停)$/);
        await expect(icon).toHaveCSS('fill', color);
        await expect(audio).toHaveJSProperty('paused', false);
        await page.mouse.move(1, 1);
        await shot('playing');
        await play.click();
        await expect(audio).toHaveJSProperty('paused', true);
        await page.mouse.move(1, 1);
        await jump.focus();
        await page.keyboard.press('Shift+Tab');
        await expect(play).toBeFocused();
        await expect(play).toHaveCSS('outline-style', 'solid');
        await shot('focus');
        if (theme === 'dark')
          await capturePanelThemes(bar, 'playback-button', { target: play, inset: false });
        // Exercise native disabled styling independently of media startup timing.
        await play.blur();
        await play.evaluate((el) => el.setAttribute('disabled', ''));
        await expect(play).toHaveCSS('opacity', '0.4');
        await shot('disabled');
        await play.evaluate((el) => el.removeAttribute('disabled'));
      }
      await setFontScale(page, 140);
      await page.setViewportSize({ width: 800, height: 600 });
      await expect(play).toBeInViewport({ ratio: 1 });
      await expect(play).toBeEnabled();
      await play.click({ trial: true });
      await expect(icon).toHaveCSS('fill', await themeColor(icon, '--text-primary'));
    } finally {
      await app.close();
    }
  });
}
