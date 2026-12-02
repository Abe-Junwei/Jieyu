import { expect, test } from '@playwright/test';
import { launchManualApp } from './manual-support';

test('manual: visual guide images open at original pixels offline and keep static diagrams', async ({}, info) => {
  const app = await launchManualApp('zh-CN');
  try {
    const main = await app.firstWindow();
    const bounds = { x: 52, y: 0, width: 1180, height: 840 };
    await main.evaluate(bounds => (window as unknown as { jieyuDesktop: { openHelp(topic: string, theme: string, bounds: object): Promise<void> } }).jieyuDesktop.openHelp('home', 'light', bounds), bounds);
    await expect.poll(() => app.context().pages().some(page => page.url().startsWith('jieyu-help:'))).toBe(true);
    const help = app.context().pages().find(page => page.url().startsWith('jieyu-help:'))!;
    await help.route(/^https?:/, route => route.abort());
    await help.goto('jieyu-help://local/transcription-workspace.html');
    // desktop-selector-locale: the user guide is intentionally Chinese in both app locales.
    await expect(help.locator('.vp-doc h1')).toHaveText('转写工作区');
    const prose = help.locator('.vp-doc > div > p').first();
    await expect(prose).toHaveCSS('font-size', '16px');
    await expect(prose).toHaveCSS('line-height', '28px');
    await expect(prose).toHaveCSS('color', 'rgb(69, 90, 100)');
    await expect(help.locator('.vp-doc h1')).toHaveCSS('color', 'rgb(17, 17, 17)');
    await help.evaluate(() => document.documentElement.classList.add('dark'));
    await expect(prose).toHaveCSS('color', 'rgb(200, 196, 186)');
    await help.screenshot({ path: info.outputPath('visual-guide-article-dark.png') });
    await help.evaluate(() => document.documentElement.classList.remove('dark'));
    await expect(help.locator('.guide-teaching-figure')).toHaveCount(1);
    expect(await help.locator('.guide-image-frame > img').evaluateAll(images => images.every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
    await help.screenshot({ path: info.outputPath('visual-guide-article.png') });
    // desktop-selector-locale: Chinese teaching image caption and controls.
    const trigger = help.getByRole('button', { name: '放大：转写工作区总览', exact: true });
    await expect(trigger.locator('svg[aria-hidden="true"]')).toBeAttached();
    await expect(trigger).toHaveCSS('width', '32px');
    await expect(trigger).toHaveCSS('height', '32px');
    await expect(trigger).toHaveCSS('opacity', '0');
    await help.locator('.guide-image-frame').first().hover();
    await expect(trigger).toHaveCSS('opacity', '1');
    const imageBox = await help.locator('.guide-image-frame > img').first().boundingBox();
    const buttonBox = await trigger.boundingBox();
    if (!imageBox || !buttonBox) throw new Error('Image preview geometry missing');
    expect(buttonBox.x).toBeGreaterThanOrEqual(imageBox.x);
    expect(buttonBox.y).toBeGreaterThanOrEqual(imageBox.y);
    expect(buttonBox.x + buttonBox.width).toBeLessThanOrEqual(imageBox.x + imageBox.width);
    expect(buttonBox.y + buttonBox.height).toBeLessThanOrEqual(imageBox.y + imageBox.height);
    await help.screenshot({ path: info.outputPath('visual-guide-hover.png') });
    await help.locator('.vp-doc h1').hover();
    await expect(trigger).toHaveCSS('opacity', '0');
    await trigger.focus();
    await expect(trigger).toHaveCSS('opacity', '1');
    await expect(trigger.locator('.guide-image-tip')).toBeVisible();
    await help.keyboard.press('Enter');
    // desktop-selector-locale: Chinese teaching dialog name.
    const dialog = help.getByRole('dialog', { name: '转写工作区总览', exact: true });
    await expect(dialog).toBeVisible();
    await help.screenshot({ path: info.outputPath('visual-guide-preview.png') });
    // desktop-selector-locale: Chinese image preview checkbox.
    await dialog.getByRole('checkbox', { name: '按原始像素查看', exact: true }).check();
    const dimensions = await dialog.locator('img').evaluate(image => {
      if (!(image instanceof HTMLImageElement)) throw new Error('Image preview missing');
      return { natural: image.naturalWidth, shown: image.width };
    });
    expect(dimensions.natural).toBeGreaterThan(2000);
    expect(dimensions.shown).toBe(dimensions.natural);
    await help.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await main.evaluate(() => (window as unknown as { jieyuDesktop: { setHelpBounds(bounds: object): void } }).jieyuDesktop.setHelpBounds({ x: 52, y: 0, width: 480, height: 840 }));
    await expect.poll(() => help.evaluate(() => innerWidth)).toBe(480);
    expect(await help.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await help.screenshot({ path: info.outputPath('visual-guide-narrow.png') });
    for (const page of [
      { path: 'transcription-segments.html', heading: '句段：调整、拆分与合并', figures: 4 },
      { path: 'transcription-extended.html', heading: '扩展编辑', figures: 4 },
    ]) {
      await help.goto(`jieyu-help://local/${page.path}`);
      await expect(help.locator('.vp-doc h1')).toHaveText(page.heading);
      await expect(help.locator('.guide-teaching-figure')).toHaveCount(page.figures);
      expect(await help.locator('.guide-image-frame > img').evaluateAll(images => images.every(image => (image as HTMLImageElement).complete && (image as HTMLImageElement).naturalWidth > 0))).toBe(true);
      expect(await help.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    }
    await help.goto('jieyu-help://local/save-recovery.html');
    // desktop-selector-locale: accessible name of the static Chinese decision diagram.
    await expect(help.getByRole('img', { name: '根据保存状态选择下一步' })).toBeVisible();
  } finally {
    await app.close();
  }
});
