import { test, expect, type Locator } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, stubFolderDialog } from './project-flow.fixtures';
import { capturePanelThemes } from './panel-theme-capture';
import { dashboardEnabled } from './desktop-flags';

async function fits(scope: Locator) {
  const clipped = await scope.evaluate((root) => {
    const outer = root.getBoundingClientRect();
    const nodes = [
      root,
      ...root.querySelectorAll<HTMLElement>(
        '.dashboard-toolbar, .dashboard-grid, .dashboard-item-title, .desktop-page-title, button, [role=tablist]',
      ),
    ];
    return nodes
      .filter((node) => {
        const box = node.getBoundingClientRect();
        return (
          box.width &&
          (box.left < outer.left - 1 ||
            box.right > outer.right + 1 ||
            node.scrollWidth > node.clientWidth + 1 ||
            (node.matches('.dashboard-item-title, button') &&
              node.scrollHeight > node.clientHeight + 1))
        );
      })
      .map((node) => [
        node.className,
        node.clientWidth,
        node.scrollWidth,
        node.clientHeight,
        node.scrollHeight,
      ]);
  });
  expect(clipped).toEqual([]);
}

for (const locale of ['zh-CN', 'en-US'] as const) {
  test(`desktop dashboard boundary ${locale}`, async () => {
    test.skip(!dashboardEnabled, 'Desktop home entry');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-boundaries-'));
    const folder = join(root, 'project');
    cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { force: true });
    const app = await launch(
      'dashboard-boundary',
      join(root, 'profile'),
      undefined,
      undefined,
      locale,
    );
    try {
      const page = await app.firstWindow();
      await stubFolderDialog(app, folder);
      await page
        .getByRole('main')
        .getByRole('button', { name: /^(Open project…|打开项目…)$/ })
        .click();
      const dashboard = page.locator('.desktop-dashboard');
      await expect(dashboard.locator('.dashboard-item')).toHaveCount(2);
      await page.setViewportSize({ width: 800, height: 600 });
      await page.evaluate(() =>
        document.documentElement.style.setProperty('--ui-font-scale', '1.4'),
      );
      await dashboard.getByRole('button', { name: /^(New transcript|新建文稿)$/ }).click();
      const form = page.getByRole('dialog');
      const title = (
        locale === 'zh-CN' ? '长标题测试·田野录音转写稿' : 'FieldRecordingTranscript'
      ).repeat(4);
      await form.getByLabel(/^(Transcript name \(required\)|转写稿名称（必填）)$/).fill(title);
      await form.getByRole('radio', { name: /^(No recording|暂不选择)$/ }).check();
      await capturePanelThemes(form, 'boundary-create');
      await fits(form);
      await form.getByRole('button', { name: /^(Create transcript|创建转写稿)$/ }).click();
      await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      const name = dashboard.locator('.dashboard-item-title').filter({ hasText: title });
      await expect(name).toBeVisible();
      await name.focus();
      await capturePanelThemes(dashboard, 'boundary-grid');
      await name.focus();
      await fits(dashboard);
      await dashboard.getByRole('button', { name: /^(List|列表)$/ }).click();
      await expect(name).toHaveText(title);
      await name.focus();
      await capturePanelThemes(dashboard, 'boundary-list');
      await name.focus();
      await fits(dashboard);
      await name.click();
      await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
