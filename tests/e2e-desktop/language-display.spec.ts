import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { buildCreationTestApp } from './creation-test-app';
import { capturePanelThemes } from './panel-theme-capture';
import {
  desktopCall,
  launch,
  restoreStartupSession,
  stubFolderDialog,
} from './project-flow.fixtures';
import type { ProjectOverview } from '../../src/db/desktop/projectOverview';

const enabled =
  process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1' &&
  process.env.VITE_DESKTOP_LANGUAGE_DISPLAY_ENABLED === '1';

test('language display names persist after reopening', async () => {
  test.skip(!enabled, 'Language display entry is off');
  test.setTimeout(120_000);
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(tmpdir(), 'jieyu-display-')));
  const output = path.resolve('tmp', `language-display-${randomUUID()}`);
  const profile = path.join(root, 'profile');
  const parent = path.join(root, 'projects');
  fs.mkdirSync(parent);
  const entry = await buildCreationTestApp(output);
  let app = await launch('language-display', profile, undefined, undefined, 'zh-CN', entry);
  try {
    let page = await app.firstWindow();
    await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 960));
    await stubFolderDialog(app, parent);
    // desktop-selector-locale: this flow runs in zh-CN.
    await page
      .locator('.desktop-recent-projects')
      .getByRole('button', { name: '新建项目' })
      .click();
    // desktop-selector-locale: zh-CN dialog name.
    const dialog = page.getByRole('dialog', { name: '新建项目', exact: true });
    const name = 'Display names';
    await dialog.getByLabel('项目名称（必填）').fill(name); // desktop-selector-locale: zh-CN run.
    await dialog.getByRole('button', { name: '选择位置…', exact: true }).click();
    for (const role of ['对象语言（至少一种）', '工作语言（至少一种）']) {
      await dialog.getByRole('combobox', { name: role, exact: true }).fill('eng');
      // desktop-selector-locale: zh-CN catalog language name.
      await dialog.getByRole('option', { name: '英语', exact: true }).click();
      await dialog.locator('.creation-candidate-confirm').click();
    }
    // desktop-selector-locale: zh-CN role group.
    const object = dialog.getByRole('region', { name: '对象语言（至少一种）', exact: true });
    await object.locator('.creation-display-menu summary').click();
    // desktop-selector-locale: zh-CN menu item.
    await object.getByRole('menuitem', { name: '添加方言', exact: true }).click();
    // desktop-selector-locale: zh-CN field name with fixture language.
    await object.getByRole('textbox', { name: '为「英语」添加方言' }).fill('河谷话');
    // desktop-selector-locale: zh-CN confirm button.
    await object.getByRole('button', { name: '添加', exact: true }).click();
    // desktop-selector-locale: zh-CN field label.
    const display = object.getByRole('textbox', { name: '展示名', exact: true });
    await expect(display).toHaveValue('河谷话');
    await display.fill('英语（河谷话）');
    await capturePanelThemes(dialog, 'creation-display');
    await dialog.screenshot({ path: path.resolve('test-results/language-display-create.png') });
    // desktop-selector-locale: zh-CN submit button.
    await dialog.getByRole('button', { name: '创建项目', exact: true }).click();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();

    await app.close();
    app = await launch('language-display-reopen', profile, undefined, undefined, 'zh-CN', entry);
    page = await app.firstWindow();
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    // desktop-selector-data: the saved custom display name.
    await expect(page.getByText('英语（河谷话）').first()).toBeVisible();
    const session = await restoreStartupSession(page);
    const overview = await desktopCall<ProjectOverview>(page, session, 'project.overview', {});
    expect(overview.languageDirectory!.displays).toEqual([
      expect.objectContaining({ mode: 'custom', customValue: '英语（河谷话）' }),
    ]);
    await page.screenshot({ path: path.resolve('test-results/language-display-overview.png') });
  } finally {
    await app.close();
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(output, { recursive: true, force: true });
  }
});
