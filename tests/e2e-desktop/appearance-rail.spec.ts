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
    await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
    const rail = page.locator('.app-left-rail');
    const folds = await rail.evaluateHandle((el) => {
      const events: string[] = [];
      new MutationObserver((records) => {
        for (const record of records)
          for (const node of record.addedNodes) {
            if (!(node instanceof HTMLElement) || !node.matches('.desktop-rail-fold')) continue;
            for (const animation of node.getAnimations()) {
              const effect = animation.effect as KeyframeEffect;
              if (!effect.getKeyframes().some((frame) => frame.height)) continue;
              const { duration, easing } = effect.getTiming();
              events.push([node.inert ? 'close' : 'open', duration, easing].join(' '));
              if (node.inert) {
                // Force layout after the last keyframe, before the cleanup promise removes the copy.
                animation.finish();
                events.push('closed height ' + node.getBoundingClientRect().height);
              }
            }
          }
      }).observe(el, { childList: true, subtree: true });
      return events;
    });
    await parent.click();
    const group = page.locator('.desktop-rail-subnav-host:has(.desktop-rail-subnav)');
    const timeline = group.getByRole('button', { name: 'Timeline view', exact: true });
    const parallel = group.getByRole('button', { name: 'Parallel view', exact: true });
    await expect(group).toHaveCSS('height', '122px');
    await expect.poll(() => folds.jsonValue()).toContain('open 200 ease-out');
    await expect(parent.locator('svg')).toHaveCSS('width', '22px');
    await expect(timeline.locator('svg')).toHaveCSS('width', '16px');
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
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('tab', { name: 'Appearance', exact: true }).click();
    await page.locator('.desktop-palette input[value="ink"]').check();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    for (const colorScheme of ['dark', 'light'] as const) {
      const dark = colorScheme === 'dark';
      await page.emulateMedia({ colorScheme });
      await expect(group).toHaveCSS('height', '122px');
      await expect(group).toHaveCSS(
        'background-color',
        dark ? 'rgb(36, 35, 32)' : 'rgb(245, 245, 245)',
      );
      await expect(parent).toHaveCSS(
        'background-color',
        dark ? 'rgb(91, 91, 214)' : 'rgb(67, 56, 202)',
      );
      await expect(parent).toHaveCSS('border-radius', '12px 12px 9px 9px');
      await expect(parent.locator('svg')).toHaveCSS('width', '22px');
      await expect(timeline).toHaveCSS(
        'background-color',
        dark ? 'rgb(34, 32, 56)' : 'rgb(238, 237, 251)',
      );
      await expect(timeline).toHaveCSS('border-radius', '9px');
      await expect(timeline.locator('svg')).toHaveCSS('width', '16px');
      await rail.screenshot({
        path: test.info().outputPath('ink-' + colorScheme + '.png'),
        scale: 'css',
      });
    }
    const home = page.getByRole('link', { name: 'Project', exact: true });
    await home.click();
    await expect.poll(() => folds.jsonValue()).toContain('close 200 ease-out');
    await expect(rail.locator('[data-motion-exit]')).toHaveCount(0);
    expect(await folds.jsonValue()).toContain('closed height 0');
    await expect(home).toHaveAttribute('aria-current', 'page');
    await expect(group).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const before = await folds.jsonValue();
    await parent.click();
    await expect(timeline).toBeVisible();
    await expect(group).toHaveCSS('height', '122px');
    expect(await folds.jsonValue()).toEqual(before);
  } finally {
    await app.close();
    rmSync(copy, { recursive: true, force: true });
  }
});
