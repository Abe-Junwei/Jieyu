import { expect, test, type Locator } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, stubFolderDialog } from './project-flow.fixtures';
import { dashboardEnabled } from './desktop-flags';

for (const colorScheme of ['light', 'dark'] as const) {
  test('palette keyboard ' + colorScheme, async () => {
    test.skip(!dashboardEnabled, 'Dashboard harness');
    test.setTimeout(120000);
    const folder = mkdtempSync(join(tmpdir(), 'keyboard-'));
    const app = await launch('keyboard', undefined, undefined, undefined, 'zh-CN');
    try {
      cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
      rmSync(join(folder, '.jieyu.lock'), { force: true });
      await stubFolderDialog(app, folder);
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 1100, height: 760 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      const press = (key: string) => page.keyboard.press(key);
      const shot = async (name: string) =>
        page.screenshot({
          path: test.info().outputPath(name + '.png'),
          scale: 'css',
          animations: 'disabled',
        });
      const tab = async (target: Locator, reverse = false) => {
        await expect(target).toBeVisible();
        const visited: string[] = [];
        for (let i = 0; i < 90; i++) {
          if (await target.evaluate((el) => el === document.activeElement)) {
            await expect(target).toBeInViewport();
            await expect(target).toBeFocused();
            expect
              .soft(
                await target.evaluate((el) => {
                  const cs = getComputedStyle(el);
                  return (
                    el.matches(':focus-visible') &&
                    (cs.outlineStyle !== 'none' || cs.boxShadow !== 'none')
                  );
                }),
                String(target),
              )
              .toBe(true);
            return;
          }
          await press(reverse ? 'Shift+Tab' : 'Tab');
          visited.push(
            await page.evaluate(() => document.activeElement?.className?.toString() || '-'),
          );
        }
        throw Error('Unreachable ' + target + ' ' + visited.slice(-42).join('|'));
      };
      await tab(page.locator('main').getByRole('button', { name: /^(Open project…|打开项目…)$/ }));
      await press('Enter');
      const clip = page.getByRole('button', { name: 'Clip', exact: true });
      await expect(clip).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('data-appearance', 'qing');
      await tab(clip);
      await shot('home');
      await press('Shift+F10');
      await expect(page.getByRole('menuitem').first()).toBeVisible();
      await press('ArrowDown');
      await shot('menu');
      await press('Escape');
      await expect(clip).toBeFocused();
      await press('Enter');
      await expect(page.locator('.timeline-annotation').first()).toBeVisible();
      const snap = page.locator('.desktop-tx-wave-snap');
      await tab(snap);
      const initial = await snap.getAttribute('aria-pressed');
      await press('Space');
      await expect(snap).toHaveAttribute('aria-pressed', String(initial !== 'true'));
      await press('Space');
      await expect(snap).toHaveAttribute('aria-pressed', String(initial === 'true'));
      await shot('wave');
      const sub = page.locator('.desktop-rail-subnav__item');
      await tab(sub.last(), true);
      await press('Enter');
      await expect(sub.last()).toHaveAttribute('aria-current', 'page');
      await shot('parallel');
      await tab(sub.first(), true);
      await press('Enter');
      await expect(sub.first()).toHaveAttribute('aria-current', 'page');
      for (const route of ['annotation', 'lexicon', 'corpus', 'analysis']) {
        const link = page.locator('.app-left-rail-primary a[href*="' + route + '"]');
        if (!(await link.isVisible())) {
          const more = page.locator('button[aria-controls="desktop-rail-extra"]');
          await tab(more);
          await press('Enter');
          await expect(link).toBeVisible();
        }
        await tab(link);
        await press('Enter');
        await expect(link).toHaveAttribute('aria-current', 'page');
        const panel = page.locator('.desktop-project-read');
        if (route === 'analysis' || route === 'annotation') {
          await tab(
            panel
              .locator('.desktop-project-read-manuscripts button')
              .filter({ hasText: 'Clip' })
              .first(),
          );
          await press('Enter');
          const unit = panel.locator('.desktop-project-read-units button').first();
          await tab(unit);
          await press('Enter');
          await expect(unit).toHaveAttribute('aria-pressed', 'true');
        } else {
          await tab(panel.locator('input').first());
          await page.keyboard.type('one');
          if (route === 'corpus') {
            await tab(panel.locator('.desktop-project-read-query > button').first());
            await press('Enter');
            await tab(panel.locator('.desktop-project-read-units button').first());
          }
        }
        await shot(route);
      }
      const settings = page.getByRole('button', { name: /^(设置|Settings)$/, exact: true });
      await tab(settings, true);
      await press('Enter');
      await tab(page.locator('.desktop-palette input[value="qing"]'));
      await shot('settings');
      await press('Escape');
      await expect(settings).toBeFocused();
    } finally {
      await app.close();
      rmSync(folder, { recursive: true, force: true });
    }
  });
}
