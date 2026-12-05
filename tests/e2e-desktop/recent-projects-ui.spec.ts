import { test, expect } from '@playwright/test';
import {
  cpSync,
  mkdtempSync,
  renameSync,
  rmSync,
  readFileSync,
  mkdirSync,
  existsSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, stubFolderDialog } from './project-flow.fixtures';

const enabled = process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1';
for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1d-1 recent projects page flow ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('project fixture missing');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-recent-page-'));
    let folder = join(root, 'project');
    const profile = join(root, 'profile');
    cpSync(seed, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
    let app = await launch(`recent-page-${locale}`, profile, undefined, undefined, locale);
    try {
      let page = await app.firstWindow();
      if (!enabled) {
        // desktop-selector-locale: confirm the default-off legacy home in both locales.
        await expect(
          page.getByRole('button', {
            name: locale === 'en-US' ? 'Open folder' : '打开文件夹',
            exact: true,
          }),
        ).toBeVisible();
        return;
      }
      await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 860));
      if (
        await page
          .locator('.app-side-pane')
          .evaluate((pane) => pane.classList.contains('app-side-pane-collapsed'))
      )
        await page.locator('.app-left-rail-pane-toggle').click();
      // desktop-selector-locale: locale-specific approved Dashboard controls.
      const recentTitle = locale === 'en-US' ? 'Recent projects' : '最近项目';
      // desktop-selector-locale: locale-specific approved Dashboard controls.
      const openFolder = locale === 'en-US' ? 'Open project…' : '打开项目…';
      // desktop-selector-locale: locale-specific approved Dashboard controls.
      const relocate = locale === 'en-US' ? 'Relocate…' : '重新定位…';
      // desktop-selector-locale: locale-specific approved Dashboard controls.
      const viewPath = locale === 'en-US' ? 'View saved location…' : '查看保存位置…';
      // desktop-selector-locale: locale-specific approved Dashboard controls.
      const close = locale === 'en-US' ? 'Close' : '关闭';
      // desktop-selector-locale: locale-specific approved Dashboard controls.
      const more = locale === 'en-US' ? 'Project actions' : '项目操作';
      // desktop-selector-locale: locale-specific approved Dashboard controls.
      const remove = locale === 'en-US' ? 'Remove from recent projects…' : '从最近项目移除…';
      // desktop-selector-locale: locale-specific approved Dashboard controls.
      const confirm = locale === 'en-US' ? 'Remove recent record' : '仅移除最近记录';
      await expect(page.getByRole('heading', { name: recentTitle, exact: true })).toBeVisible();
      await expect(
        page.locator('main').getByRole('button', { name: openFolder, exact: true }),
      ).toBeEnabled();
      const empty = join(root, 'empty');
      mkdirSync(empty);
      await stubFolderDialog(app, empty);
      await page.locator('main').getByRole('button', { name: openFolder, exact: true }).click();
      await expect(
        page.locator('main').getByRole('button', { name: openFolder, exact: true }),
      ).toBeEnabled();
      expect(existsSync(join(empty, 'project.sqlite'))).toBe(false);
      await expect(page.getByRole('heading', { name: recentTitle, exact: true })).toBeVisible();
      await stubFolderDialog(app, folder);
      await page.locator('main').getByRole('button', { name: openFolder, exact: true }).click();
      await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
      await app.close();
      const moved = join(root, 'moved');
      renameSync(folder, moved);
      folder = moved;
      const bytes = readFileSync(join(folder, 'project.sqlite'));
      app = await launch(`recent-page-reopen-${locale}`, profile, undefined, undefined, locale);
      page = await app.firstWindow();
      await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 860));
      if (
        await page
          .locator('.app-side-pane')
          .evaluate((pane) => pane.classList.contains('app-side-pane-collapsed'))
      )
        await page.locator('.app-left-rail-pane-toggle').click();
      await expect(page.getByRole('button', { name: relocate, exact: true })).toBeEnabled();
      await page.screenshot({
        animations: 'disabled',
        path: `/tmp/jieyu-recent-page-${locale}.png`,
      });
      await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
      await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(720, 800));
      await page.locator('.app-left-rail-pane-toggle').click();
      await expect
        .poll(() =>
          page
            .getByRole('button', { name: relocate, exact: true })
            .evaluate((button) => getComputedStyle(button).color),
        )
        .toBe('rgb(244, 242, 236)');
      const style = await page
        .getByRole('button', { name: relocate, exact: true })
        .evaluate((button) => ({
          disabled: (button as HTMLButtonElement).disabled,
          opacity: getComputedStyle(button).opacity,
          color: getComputedStyle(button).color,
          background: getComputedStyle(button).backgroundColor,
        }));
      expect(style.disabled).toBe(false);
      expect(style.opacity).toBe('1');
      writeFileSync(`/tmp/jieyu-recent-button-${locale}.json`, JSON.stringify(style));

      await page.screenshot({
        animations: 'disabled',
        path: `/tmp/jieyu-recent-page-dark-${locale}.png`,
      });
      const recentMore = page
        .locator('.dashboard-project-list')
        .getByRole('button', { name: new RegExp(`^${more}`) });
      await recentMore.click();
      await page.getByRole('menuitem', { name: viewPath, exact: true }).click();
      const dialog = page.getByRole('dialog', { name: viewPath, exact: true });
      await expect(dialog).toBeVisible();
      expect((await dialog.boundingBox())?.width).toBe(480);
      const modalStyle = await dialog.evaluate((element) => {
        const header = getComputedStyle(element.querySelector('.dialog-header')!);
        const body = getComputedStyle(element.querySelector('.dialog-body')!);
        const text = getComputedStyle(element.querySelector('.dialog-body p')!);
        return {
          top: header.paddingTop,
          side: body.paddingLeft,
          border: header.borderBottomWidth,
          font: text.fontSize,
          line: text.lineHeight,
        };
      });
      expect(modalStyle).toEqual({
        top: '24px',
        side: '24px',
        border: '0px',
        font: '14px',
        line: '22px',
      });
      await page.screenshot({
        animations: 'disabled',
        path: `/tmp/jieyu-recent-path-${locale}.png`,
      });
      await dialog.getByRole('button', { name: close, exact: true }).click();
      await stubFolderDialog(app, folder);
      await page.getByRole('button', { name: relocate, exact: true }).click();
      await expect(page.getByRole('button', { name: relocate, exact: true })).toHaveCount(0);
      await expect(page.locator('.transcription-toast')).toHaveCount(0);
      if (
        await page
          .locator('.app-side-pane')
          .evaluate((pane) => pane.classList.contains('app-side-pane-collapsed'))
      )
        await page.locator('.app-left-rail-pane-toggle').click();
      await recentMore.click();
      await expect(page.getByRole('menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
      await expect(recentMore).toBeFocused();
      await page.keyboard.press('Shift+F10');
      await expect(page.getByRole('menu')).toBeVisible();
      const removeItem = page.getByRole('menuitem', { name: remove, exact: true });
      await removeItem.hover();
      expect(await removeItem.evaluate((element) => getComputedStyle(element).borderWidth)).toBe(
        '0px',
      );
      await page.screenshot({
        animations: 'disabled',
        path: `/tmp/jieyu-recent-menu-${locale}.png`,
      });
      await page.getByRole('menuitem', { name: remove, exact: true }).click();
      const removal = page.getByRole('dialog', {
        name: locale === 'en-US' ? 'Remove from recent projects?' : '从最近项目移除？',
        exact: true,
      });
      await expect(removal).toBeVisible();
      await page.screenshot({
        animations: 'disabled',
        path: `/tmp/jieyu-recent-remove-${locale}.png`,
      });
      await removal.getByRole('button', { name: confirm, exact: true }).click();
      await expect(recentMore).toHaveCount(0);
      expect(readFileSync(join(folder, 'project.sqlite'))).toEqual(bytes);
      expect(
        JSON.parse(readFileSync(join(profile, 'preferences', 'recent-projects.json'), 'utf8'))
          .entries,
      ).toEqual([]);
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
