import { test, expect } from '@playwright/test';
import { realpathSync, mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, stubFolderDialog } from './project-flow.fixtures';
import { dashboardEnabled } from './desktop-flags';

test('1d-1 retest refinement Chinese empty alignment house selects and copied project identity', async ({}, info) => {
  test.skip(!dashboardEnabled, 'Dashboard defaults off');
  test.setTimeout(100_000);
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'jieyu-r2-ui-')));
  const parent = join(root, 'projects');
  mkdirSync(parent);
  const app = await launch('r2-ui', join(root, 'profile'), undefined, undefined, 'zh-CN');
  try {
    const page = await app.firstWindow();
    await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 800));
    // desktop-selector-locale: zh-CN retest of the approved sidebar and feedback layout.
    const emptyTexts = ['尚未打开项目', '暂无最近项目'];
    for (const label of emptyTexts) {
      const item = page.locator('.dashboard-project-empty').filter({ hasText: label });
      await expect(item).toBeVisible();
      const delta = await item.evaluate((n) => {
        const a = n.getBoundingClientRect();
        const b = n.parentElement!.getBoundingClientRect();
        return {
          x: Math.abs(a.x + a.width / 2 - b.x - b.width / 2),
          y: Math.abs(a.y + a.height / 2 - b.y - b.height / 2),
        };
      });
      expect(delta.x).toBeLessThan(1);
      expect(delta.y).toBeLessThan(1);
    }
    await page.screenshot({ path: info.outputPath('sidebar-empty-zh.png') });
    // desktop-selector-locale: zh-CN form feedback and design-system picker coverage.
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    await page
      .locator('.dashboard-project-actions')
      .getByRole('button', { name: '新建项目', exact: true })
      .click();
    await expect(page.locator('.transcription-toast')).toHaveCount(0);
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    await page.getByRole('button', { name: '创建项目', exact: true }).click();
    // Validation belongs to the field, not the global notification stack.
    const invalidName = page.locator('#creation-project-name');
    await expect(invalidName).toBeFocused();
    await expect(invalidName).toHaveAttribute('aria-invalid', 'true');
    await expect(page.locator('#creation-project-name-error')).toBeVisible();
    await expect(page.locator('.transcription-toast')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('project-field-errors-zh.png') });
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    await page.getByLabel('项目名称（必填）', { exact: true }).fill('Karang retest');
    await expect(page.locator('#creation-project-name-error')).toHaveCount(0);
    await expect(page.locator('.transcription-toast')).toHaveCount(0);
    await stubFolderDialog(app, parent);
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    await page.getByRole('button', { name: '选择位置…', exact: true }).click();
    for (const name of ['对象语言（至少一种）', '工作语言（至少一种）']) {
      const input = page.getByRole('combobox', { name, exact: true });
      await input.click();
      // desktop-selector-locale: zh-CN retest of the approved sidebar and feedback layout.
      await page
        .getByRole('region', { name, exact: true })
        .getByRole('button', { name: '语言列表', exact: true })
        .click();
      const actions = page.locator('.creation-candidate-actions').filter({ visible: true });
      // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
      const register = actions.getByRole('button', { name: '登记新语言…', exact: true });
      // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
      await expect(page.getByRole('button', { name: /加载更多语言/ })).toHaveCount(0);
      const confirm = actions.locator('.creation-candidate-confirm');
      await expect(confirm).toHaveCount(0);
      const list = page.getByRole('listbox', { name, exact: true });
      const options = list.getByRole('option');
      await expect(options.nth(5)).toBeAttached();
      const initial = await options.count();
      const bottom = await list.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
        return el.scrollTop;
      });
      expect(bottom).toBeGreaterThan(0);
      await expect(options.nth(initial)).toBeAttached();
      expect(await list.evaluate((el) => el.scrollTop)).toBe(bottom);
      await expect(input).toBeFocused();
      await page.screenshot({
        path: info.outputPath(
          `language-actions-${name.startsWith('对象') ? 'object' : 'working'}-zh.png`,
        ),
      });
      await input.fill('eng');
      // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
      await page.getByRole('option', { name: '英语', exact: true }).click();
      await expect(confirm).toBeEnabled();
      const left = (await register.boundingBox())!;
      const right = (await confirm.boundingBox())!;
      expect(Math.abs(left.y + left.height / 2 - right.y - right.height / 2)).toBeLessThan(1);
      expect(right.x - (left.x + left.width)).toBeGreaterThan(8);
      await confirm.click();
    }
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    await page.getByRole('button', { name: '创建项目', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Karang retest', exact: true })).toBeVisible();
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    await page.getByRole('button', { name: '新建文稿', exact: true }).click();
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    const choices = page.getByRole('dialog').getByRole('group', { name: '对象语言（至少一种）' });
    await expect(choices).toHaveCount(1);
    await expect(choices).toContainText('英语');
    await page.screenshot({ path: info.outputPath('object-language-membership-zh.png') });
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    await page.getByRole('dialog').getByRole('button', { name: '取消', exact: true }).click();
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    await page.getByRole('button', { name: '设置', exact: true }).click();
    // desktop-selector-locale: explicit zh-CN design acceptance.
    await page.getByRole('tab', { name: '备份', exact: true }).click();
    await expect(page.locator('.settings-backup h3')).toHaveText('Karang retest');
    const originalTime = (await page.locator('.settings-backup time').getAttribute('title'))!;
    expect(originalTime).toMatch(/\d{1,2}:\d{2}:\d{2}/);
    // desktop-selector-locale: snapshot generation label must be explicit in zh-CN.
    expect(originalTime).toContain('快照产生时间：');
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    await page
      .locator('.settings-backup')
      .getByRole('button', { name: '恢复为副本', exact: true })
      .click();
    const destination = join(root, 'restored-copy');
    mkdirSync(destination);
    await stubFolderDialog(app, destination);
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    await page
      .getByRole('dialog')
      .getByRole('button', { name: '选择空文件夹…', exact: true })
      .click();
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    await expect(page.getByRole('heading', { name: '备份已恢复，副本已准备好' })).toBeVisible();
    await page.screenshot({ path: info.outputPath('backup-success-zh.png') });
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    await page.getByRole('button', { name: '打开恢复的副本', exact: true }).click();
    await expect(page.locator('.dashboard-current-project .dashboard-project-row')).toHaveCount(2);
    await expect(page.locator('.dashboard-current-project')).toContainText('恢复副本');
    await expect(page.locator('.dashboard-current-project')).toContainText('restored-copy');
    await page.screenshot({ path: info.outputPath('same-name-projects-zh.png') });
    const selectedRow = page.locator('.dashboard-current-project .is-current');
    const selectedColor = await selectedRow.evaluate((n) => getComputedStyle(n).backgroundColor);
    await selectedRow.hover();
    await expect.soft(selectedRow).toHaveCSS('background-color', selectedColor);
    const original = page
      .locator('.dashboard-current-project .dashboard-project-row')
      .filter({ hasText: 'projects / Karang retest' });
    const sidebarNode = await page.locator('.dashboard-projects').elementHandle();
    await page.evaluate(() => {
      const side = document.querySelector('.dashboard-projects')!;
      const rows = [...side.querySelectorAll('.dashboard-current-project .dashboard-project-row')];
      const main = document.querySelector('.desktop-dashboard')!;
      const selected: number[] = [];
      const missing: number[] = [];
      const faded: number[] = [];
      const observer = new MutationObserver(() => {
        if (!side.isConnected || rows.some((row) => !row.isConnected)) missing.push(1);
        selected.push(side.querySelectorAll('.dashboard-current-project .is-current').length);
        if (
          [...side.querySelectorAll('.icon-btn')].some(
            (n) => Number(getComputedStyle(n).opacity) < 1,
          )
        )
          faded.push(1);
        if (!document.querySelector('.desktop-dashboard .dashboard-summary')) missing.push(1);
      });
      observer.observe(document.querySelector('.app-shell') ?? document.body, {
        childList: true,
        subtree: true,
        attributes: true,
      });
      Object.assign(window, { switchProbe: { observer, selected, missing, faded, main } });
    });
    await original.getByRole('button', { name: 'Karang retest', exact: true }).click();
    await expect(page.locator('.dashboard-current-project .is-current')).toContainText(
      'projects / Karang retest',
    );
    expect(await sidebarNode!.evaluate((node) => node.isConnected)).toBe(true);
    const stable = await page.evaluate(() => {
      const probe = (
        window as unknown as {
          switchProbe: {
            observer: MutationObserver;
            selected: number[];
            missing: number[];
            faded: number[];
          };
        }
      ).switchProbe;
      probe.observer.disconnect();
      return (
        probe.missing.length === 0 &&
        probe.faded.length === 0 &&
        probe.selected.every((count) => count === 1)
      );
    });
    expect(stable).toBe(true);
    const sectionTitles = await page
      .locator('.dashboard-current-project > h2, .dashboard-recent-heading h2')
      .evaluateAll((nodes) =>
        nodes.map((n) => {
          const style = getComputedStyle(n);
          return [style.fontSize, style.lineHeight, style.fontWeight, style.color];
        }),
      );
    expect(sectionTitles[0]).toEqual(sectionTitles[1]);
    await page.screenshot({ path: info.outputPath('sidebar-stable-sections-zh.png') });
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    await page.getByRole('button', { name: '回收站', exact: true }).click();
    // desktop-selector-locale: explicit zh-CN design acceptance for the retest fixes.
    await expect(page.getByRole('heading', { name: '回收站是空的', exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath('recycle-all-empty-zh.png') });
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
