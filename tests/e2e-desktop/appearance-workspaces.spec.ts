import { capturePanelThemes } from './panel-theme-capture';
import { expect, test, type Page } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, stubFolderDialog } from './project-flow.fixtures';

for (const palette of ['qing', 'ink'] as const) {
  const qing = palette === 'qing';
  async function pair(page: Page, name: string) {
    await page.mouse.move(0, 0);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      const dark = colorScheme === 'dark';
      await expect(page.locator('.app-left-rail')).toHaveCSS(
        'background-color',
        qing
          ? dark
            ? 'rgb(25, 56, 58)'
            : 'rgb(8, 61, 68)'
          : dark
            ? 'rgb(12, 12, 9)'
            : 'rgb(255, 255, 255)',
      );
      const context = page.locator('.desktop-tx-context:visible, .app-side-pane:visible').last();
      if (qing && (await context.count()))
        await expect
          .soft(context)
          .toHaveCSS('background-color', dark ? 'rgb(35, 40, 37)' : 'rgb(243, 245, 241)');
      if (name === '03-timeline' || name === '04-parallel') {
        const add = page.locator('.desktop-tx-add-paragraph').first();
        await expect(add).toHaveCSS(
          'background-color',
          qing
            ? dark
              ? 'rgb(40, 59, 59)'
              : 'rgb(230, 240, 238)'
            : dark
              ? 'rgb(36, 35, 32)'
              : 'rgb(245, 245, 245)',
        );
        if (qing)
          await expect(add).toHaveCSS('color', dark ? 'rgb(164, 217, 214)' : 'rgb(8, 86, 97)');
      }
      if (qing && name === 'corpus-hit') {
        const hit = page.locator('.desktop-project-read-query mark').first();
        await expect(hit).toHaveCSS('text-decoration-line', 'underline');
        await expect(hit).toHaveCSS('color', dark ? 'rgb(231, 235, 231)' : 'rgb(32, 44, 48)');
      }
      if (name === '01-home')
        await expect(page.locator('.dashboard-project-row.is-current').first()).toHaveCSS(
          'background-color',
          dark ? 'rgb(44, 43, 40)' : 'rgb(226, 226, 226)',
        );
      await page.evaluate(async () => {
        await document.fonts.ready;
        await new Promise(requestAnimationFrame);
      });
      await page.screenshot({
        path: test.info().outputPath(name + '-' + colorScheme + '.png'),
        scale: 'css',
        animations: 'disabled',
      });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect.soft(overflow).toBeLessThanOrEqual(0);
    }
  }

  test('palette workspace ' + palette + ' light and dark on all six primary routes', async () => {
    test.skip(process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED !== '1', 'Dashboard harness');
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-workspace-'));
    cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { force: true, recursive: true });
    const app = await launch('workspace', undefined, undefined, undefined, 'zh-CN');
    try {
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 1466, height: 888 });
      await stubFolderDialog(app, copy);
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…)$/ })
        .click();
      await expect(page.locator('.dashboard-item').first()).toBeVisible();
      const settings = page.getByRole('button', { name: /^(设置|Settings)$/, exact: true });
      await settings.click();
      await page.locator('.desktop-palette input[value="' + palette + '"]').check();
      await page.getByRole('tab', { name: /^(备份|Backup)$/, exact: true }).click();
      await pair(page, 'settings-backup');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await pair(page, '01-home');
      await page.getByRole('button', { name: /^(List|列表)$/, exact: true }).click();
      await expect(page.locator('.dashboard-items')).toHaveAttribute('data-view', 'list');
      await pair(page, '01-list');
      await page.locator('#dashboard-assets-tab').click();
      await expect(page.locator('#dashboard-assets-tab')).toHaveAttribute('aria-selected', 'true');
      await pair(page, '02-assets');
      await page.locator('#dashboard-manuscripts-tab').click();
      await page.getByRole('button', { name: 'Clip', exact: true }).click();
      await expect(page.locator('.timeline-annotation').first()).toBeVisible();
      await page.locator('.timeline-annotation').first().click();
      await pair(page, '03-timeline');
      await page.locator('.timeline-annotation').first().dblclick();
      await expect(page.locator('.timeline-annotation-input').first()).toBeVisible();
      await pair(page, '03-edit');
      await page.keyboard.press('Escape');
      await page.locator('.desktop-rail-subnav__item').last().click();
      await expect(page.locator('.desktop-rail-subnav__item').last()).toHaveAttribute(
        'aria-current',
        'page',
      );
      await pair(page, '04-parallel');
      await page.setViewportSize({ width: 1000, height: 720 });
      await pair(page, '04-narrow');
      await page.setViewportSize({ width: 1466, height: 888 });
      for (const route of ['annotation', 'lexicon', 'corpus', 'analysis']) {
        const link = page.locator('.app-left-rail-primary a[href*="' + route + '"]');
        await link.click();
        await expect(link).toHaveAttribute('aria-current', 'page');
        await expect(page.locator('.desktop-project-read')).toBeVisible();
        if (route === 'annotation' || route === 'analysis') {
          await page
            .locator('.desktop-project-read-manuscripts button')
            .filter({ hasText: 'Clip' })
            .first()
            .click();
          const unit = page.locator('.desktop-project-read-units button').first();
          await expect(unit).toBeVisible();
          await pair(page, route);
          await unit.click();
          await expect(unit).toHaveAttribute('aria-pressed', 'true');
          await pair(page, route + '-selected');
        } else {
          await expect(page.locator('.desktop-project-read input').first()).toBeVisible();
          await pair(page, route);
          if (route === 'corpus') {
            const query = page.locator('.desktop-project-read-query');
            await query.locator('input').first().fill('one');
            await query.locator(':scope > button').click();
            await expect(query.locator('.desktop-project-read-units button').first()).toBeVisible();
            await pair(page, 'corpus-hit');
            if (qing) await capturePanelThemes(query, 'workspace-query');
          }
        }
      }
      await page.locator('.app-left-rail-primary a').first().click();
      await page
        .getByRole('button', { name: /^(编辑项目|Edit project) Synthetic flow project$/ })
        .click();
      await expect(page.locator('.info-workspace #metadata-name')).toBeVisible();
      await pair(page, 'project-info');
      await page.locator('#project-info-languages-tab').click();
      await expect(page.locator('.directory-choice').first()).toBeEnabled();
      await pair(page, 'project-languages');
    } finally {
      await app.close();
      rmSync(copy, { force: true, recursive: true });
    }
  });
}
