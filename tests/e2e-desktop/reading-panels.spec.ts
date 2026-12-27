import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capturePanelThemes } from './panel-theme-capture';
import { expandContextPane, launch, stubFolderDialog } from './project-flow.fixtures';

test('reading panels retain scaled text, focus and local feedback', async () => {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-reading-'));
  const folder = join(root, 'project');
  cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
  rmSync(join(folder, '.jieyu.lock'), { force: true, recursive: true });
  const app = await launch('reading-panels', join(root, 'profile'), undefined, undefined, 'zh-CN');
  try {
    const page = await app.firstWindow();
    const win = await app.browserWindow(page);
    await win.evaluate((w) => w.setContentSize(1360, 860));
    await stubFolderDialog(app, folder);
    const main = page.locator('main');
    await main.getByRole('button', { name: /^(打开项目…|Open project…)$/ }).click();
    await expect(main.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const go = async (path: string) =>
      page.evaluate((p) => {
        history.pushState(null, '', p);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }, path);
    const scale = async (manualScale: number) =>
      page.evaluate((value) => {
        const detail = { mode: 'manual', manualScale: value };
        localStorage.setItem('jieyu:ui-font-scale', JSON.stringify(detail));
        window.dispatchEvent(new CustomEvent('jieyu:ui-font-scale-changed', { detail }));
      }, manualScale);
    const read = page.locator('.desktop-project-read');
    await go('/assets/language-metadata');
    await expect(read.getByRole('textbox', { name: /^(语言名|Language name)$/ })).toBeVisible();
    await capturePanelThemes(read, 'reading-language');
    for (const phase of ['before', 'after']) {
      for (const path of ['orthographies', 'orthography-bridges']) {
        await go('/assets/' + path);
        await expect(read.locator('.qing-empty-title')).toContainText(
          path === 'orthographies' ? '没有正字法' : '桥接规则',
        );
        await expect(read.locator('.qing-empty-hint')).toBeInViewport();
        await expect.poll(() => read.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
      }
      if (phase === 'after') break;
      await go('/annotation');
      await expect(
        read.getByRole('heading', { name: /^(标注工作台|Annotation workspace)$/ }),
      ).toBeVisible();
      await expect(read.locator('.desktop-project-read-manuscripts button').first()).toBeVisible();
      await capturePanelThemes(read, 'reading-annotation');
      await go('/corpus');
      await expect(read.locator('.desktop-project-read-query')).toBeVisible();
      await capturePanelThemes(read, 'reading-query');
      await go('/analysis');
      await expect(read.locator('.desktop-project-read-manuscripts button').first()).toBeVisible();
      await capturePanelThemes(read, 'reading-analysis');
      await go('/lexicon');
      await read.getByRole('button', { name: /^(新建词条|New lexeme)$/ }).click();
      await read.getByRole('button', { name: /^(创建词条|Create lexeme)$/ }).click();
      await expect(read.getByRole('textbox', { name: /^(词头|Headword)$/ })).toBeFocused();
      await expect(read.getByRole('alert')).toHaveCount(2);
      await capturePanelThemes(read, 'reading-lexicon');
    }
    await go('/');
    await main.getByRole('tab', { name: /^(项目资料|Project materials)$/ }).click();
    await scale(0.85);
    await expect(main.locator('.desktop-asset-group-title').first()).toHaveCSS('font-size', '12px');
    await scale(1);
    // The picker returns the project directory, which cannot be imported as a file.
    await main.getByRole('button', { name: /^(导入资料|Import asset)$/ }).click();
    await expect(main.getByRole('alert')).toHaveCSS('padding', '8px 12px');
    await capturePanelThemes(main, 'reading-assets');
    await go('/transcription');
    const first = page.locator('.timeline-annotation').filter({ hasText: 'one' }).first();
    await expect(first).toBeVisible();
    await capturePanelThemes(main, 'reading-timeline');
    await first.click({ button: 'right', position: { x: 5, y: 5 } });
    await page.getByRole('menuitem', { name: /^(向后合并|Merge with the next)$/ }).click();
    const modal = page.getByRole('dialog', { name: /^(合并下一段|Merge with the next segment)$/ });
    await expect(
      modal.getByRole('textbox', { name: /^(合并后正式正文|Saved text after merge)$/ }),
    ).toHaveValue('one two');
    await capturePanelThemes(modal, 'reading-merge');
    await page.keyboard.press('Escape');
    await expect(first).toBeFocused();
    await expandContextPane(page);
    await page.getByRole('button', { name: /^(对读视图|Parallel view)$/ }).click();
    for (const value of [0.85, 1.2, 1.4, 1]) {
      await scale(value);
      await expect(page.locator('.desktop-paired-reading__cell').first()).toHaveCSS(
        'font-size',
        16 * value + 'px',
      );
      await expect(page.locator('.desktop-paired-reading__time').first()).toHaveCSS(
        'font-size',
        Math.max(12, Math.round(120 * value) / 10) + 'px',
      );
    }
    await capturePanelThemes(main, 'reading-paired');
    await page.getByRole('button', { name: /^(关联新录音…|Link new recording…)$/ }).click();
    const picker = page.getByRole('dialog', { name: /^(关联新录音…|Link new recording…)$/ });
    await picker.getByRole('radio', { name: /take\.wav/ }).click();
    await capturePanelThemes(picker, 'reading-picker');
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
