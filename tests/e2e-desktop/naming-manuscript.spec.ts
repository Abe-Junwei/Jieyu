import { test, expect, type Locator } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Manuscript } from '../../src/db/desktop/manuscripts';
import { writeSilenceWav } from './manual-support';
import type { AssetSnapshot } from '../../src/db/desktop/projectAssets';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  restoreStartupSession,
  desktopCall,
} from './project-flow.fixtures';
import { capturePanelThemes } from './panel-theme-capture';
import { assetNamingEnabled } from './asset-flags';

async function capture(panel: Locator) {
  const root = panel.page().locator('html');
  const prev = await root.getAttribute('data-appearance');
  for (const palette of ['qing', 'ink', prev]) {
    await root.evaluate(
      (el, v) =>
        v && v !== 'ink'
          ? el.setAttribute('data-appearance', v)
          : el.removeAttribute('data-appearance'),
      palette,
    );
    const scale = await root.evaluate(
      (el) => Number(getComputedStyle(el).getPropertyValue('--ui-font-scale')) || 1,
    );
    const px = (base: number) => Number((base * scale).toFixed(2)) + 'px';
    const footer = panel.locator('.creation-dialog-footer');
    await expect(footer).toHaveCSS('border-top-width', '1px');
    expect(await footer.evaluate((el) => getComputedStyle(el).padding)).toBe('16px 24px 24px');
    for (const [selector, size, line] of [
      ['.creation-dialog-title', 16, 24],
      ['.creation-dialog-footer button', 14, 22],
    ] as const) {
      const el = panel.locator(selector).first();
      await expect(el).toHaveCSS('font-size', px(size));
      await expect(el).toHaveCSS('line-height', px(line));
    }
    await expect(panel.locator('.creation-dialog-title')).toHaveCSS('font-weight', '600');
    if (palette === 'qing') await capturePanelThemes(panel, 'manuscript-naming-qing');
    if (palette === 'ink') await capturePanelThemes(panel, 'manuscript-naming-ink');
  }
}
for (const locale of ['en-US', 'zh-CN'] as const)
  test(`1d6b same-source transcript names survive rename, conflict and reopen ${locale}`, async () => {
    const label = (en: string, zh: string) => (locale === 'zh-CN' ? zh : en);
    test.skip(!assetNamingEnabled, 'Requires naming');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-import-naming-'));
    const folder = join(root, 'project'),
      source = join(root, 'Story.wav'),
      profile = join(root, 'profile');
    cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
    writeSilenceWav(source, 3);
    let app = await launch('naming-manuscript', profile, undefined, undefined, locale);
    try {
      const page = await app.firstWindow();
      page.setDefaultTimeout(8000);
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      await page
        .locator('main')
        .getByRole('button', { name: label('Open project…', '打开项目…') })
        .click();
      const id = await chosenSessionId(app);
      await page.getByRole('tab', { name: label('Project materials', '项目资料') }).click();
      await stubFolderDialog(app, source);
      const button = (name: string) => page.getByRole('button', { name, exact: true });
      await button(label('Import asset', '导入资料')).click();
      const panel = page.getByRole('dialog', {
        name: label('Import project asset', '导入项目资料'),
      });
      const mode = panel.getByRole('button', { name: /File name preset|文件名预设/ });
      const submit = panel.getByRole('button', {
        name: label('Import', '导入'),
        exact: true,
      });
      await expect(submit).toBeEnabled();

      await mode.click();
      await page
        .getByRole('menuitem', { name: label('Manage naming presets…', '管理命名预设…') })
        .click();
      await button(label('New preset…', '新建预设…')).click();
      await page.locator('#preset-name').fill('Stories');
      await page.locator('#preset-prefix').fill('STORY');
      await page.locator('#preset-number').fill('39');
      await button(label('Save and use', '保存并使用')).click();
      await panel.locator('#import-naming-description').fill('Three Children');
      const stem = 'story0039_three_children';
      await expect(panel.getByText(stem + '.wav', { exact: true })).toBeVisible();
      await submit.click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await button(stem + '.wav').click();
      await button(label('Create manuscript from this asset…', '用此资料新建转写稿…')).click();
      const form = page.getByRole('dialog', {
        name: label('New transcript', '新建转写稿'),
        exact: true,
      });
      const name = form.locator('#manuscript-name');
      const create = form.getByRole('button', {
        name: label('Create transcript', '创建转写稿'),
        exact: true,
      });
      await expect(name).toHaveValue(stem);
      await create.click();
      await expect(form).toHaveCount(0);
      await page.getByRole('link', { name: label('Project', '项目'), exact: true }).click();
      await page.getByRole('tab', { name: label('Project materials', '项目资料') }).click();
      await button(stem + '.wav').click();
      await button(label('Create manuscript from this asset…', '用此资料新建转写稿…')).click();
      await expect(name).toHaveValue(stem + '-01');
      await capture(form);
      const asset = (await desktopCall<AssetSnapshot['asset'][]>(page, id, 'assets.list', {})).find(
        (a) => a.display_name === stem + '.wav',
      )!;
      await desktopCall(page, id, 'assets.patch', {
        operationId: 'rename-before-create',
        assetId: asset.id,
        assetExpectedRevision: asset.metadata_revision,
        assetExpectedGeneration: asset.lifecycle_generation,
        patch: { displayName: 'Village.wav' },
      });
      await create.click();
      await expect(name).toHaveValue('Village-01');
      await expect(form.getByRole('button', { name: 'Village.wav' })).toBeVisible();
      await name.fill(stem.toUpperCase());
      await expect(form.locator('#manuscript-name-error')).toBeVisible();
      await expect(create).toBeDisabled();
      await expect(form.getByRole('button', { name: 'Village.wav' })).toBeVisible();
      await name.clear();
      await expect(form.getByRole('button', { name: 'Village.wav' })).toBeVisible();
      const oldScale = await page.evaluate(() =>
        document.documentElement.style.getPropertyValue('--ui-font-scale'),
      );
      await page.setViewportSize({ width: 720, height: 640 });
      await page.evaluate(() =>
        document.documentElement.style.setProperty('--ui-font-scale', '1.4'),
      );
      await name.fill('访谈'.repeat(100));
      await expect(create).toBeEnabled();
      expect(
        await form
          .locator('.creation-dialog-body')
          .evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBe(0);
      await form.screenshot({ path: test.info().outputPath('transcript-narrow.png') });
      await page.evaluate(
        (v) => document.documentElement.style.setProperty('--ui-font-scale', v),
        oldScale,
      );
      await name.fill('Manual story');
      await form.getByRole('radio', { name: label('No recording', '暂不选择') }).check();
      await expect(name).toHaveValue('Manual story');
      await form.getByRole('radio', { name: label('Project assets', '项目资料') }).check();
      await button(label('Choose transcription media', '选择转写媒体')).click();
      await page.locator('input[value="' + asset.id + '"]').check();
      await button(label('Use selected media', '使用所选媒体')).click();
      await expect(name).toHaveValue('Manual story');
      await create.click();
      await expect(form).toHaveCount(0);
      await page.getByRole('link', { name: label('Project', '项目'), exact: true }).click();
      await expect(
        page.getByRole('tab', { name: label('Project materials', '项目资料') }),
      ).toBeVisible();
      await button(label('New transcript', '新建文稿')).click();
      await form.getByRole('radio', { name: label('Import recording', '从本机导入') }).check();
      const direct = join(root, 'Village.visit.wav');
      writeSilenceWav(direct, 2);
      await stubFolderDialog(app, direct);
      await form
        .getByRole('button', { name: label('Import asset', '导入资料'), exact: true })
        .click();
      await panel.getByRole('radio', { name: /independent|独立资料记录/ }).check();
      await panel
        .getByRole('button', {
          name: /^(Import|导入|Save as project asset|保存为项目资料|Import asset|导入资料)$/,
        })
        .click();
      await expect(name).toHaveValue('Village.visit');
      await name.press('Escape');
      await expect(form).toHaveCount(0);
      await app.close();
      app = await launch('naming-reopen', profile, undefined, undefined, locale);
      const reopened = await app.firstWindow();
      const session = await restoreStartupSession(reopened);
      const drafts = await desktopCall<Manuscript[]>(reopened, session, 'manuscripts.list', {});
      expect(
        drafts
          .filter((row) => row.assetId === asset.id)
          .map((row) => row.title.und)
          .sort(),
      ).toEqual(['Manual story', stem]);
      expect(await desktopCall(reopened, session, 'naming.list', {})).toMatchObject([
        { nextNumber: 40, usedHigh: 39 },
      ]);
    } catch (error) {
      await app
        .firstWindow()
        .then((page) => page.screenshot({ path: test.info().outputPath('failure.png') }))
        .catch(() => {});
      await app
        .evaluate((main) => {
          const { BrowserWindow } = main as unknown as {
            BrowserWindow: { getAllWindows(): Array<{ destroy(): void }> };
          };
          BrowserWindow.getAllWindows().forEach((w) => w.destroy());
        })
        .catch(() => {});
      throw error;
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
