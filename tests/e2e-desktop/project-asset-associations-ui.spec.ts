import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  desktopCall,
} from './project-flow.fixtures';
import type { AssetSnapshot } from '../../src/db/desktop/projectAssets';
import type { readAssetUses } from '../../src/db/desktop/projectAssetAssociations';
for (const locale of ['en-US', 'zh-CN'] as const)
  test(`1d2 asset associations UI four targets notes unlink locate and reopen ${locale}`, async () => {
    test.skip(
      process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED !== '1' ||
        process.env.VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED !== '1',
      'Asset UI defaults off',
    );
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('missing flow seed');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-association-flow-')),
      folder = join(root, 'project'),
      profile = join(root, 'profile');
    cpSync(seed, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { force: true, recursive: true });
    let app = await launch('asset-associations', profile, undefined, undefined, locale);
    try {
      let page = await app.firstWindow();
      await page.setViewportSize({ width: 1280, height: 800 });
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      await page.getByRole('button', { name: /^(Open project…|打开项目…)$/ }).click();
      const sessionId = await chosenSessionId(app);
      await desktopCall(page, sessionId, 'lexicon.saveEntry', {
        id: 'association-target',
        entry: { headword: 'Association lexeme', senses: [] },
      });
      const initial = await desktopCall<AssetSnapshot['asset'][]>(
        page,
        sessionId,
        'assets.list',
        {},
      );
      const asset = initial.find((row) => row.media_id !== null)!;
      const openAssets = async () => {
        await page.getByRole('link', { name: /^(Home|首页)$/ }).click();
        await page.getByRole('tab', { name: /^(Project materials|项目资料)$/ }).click();
      };
      const assetMenu = async (label: RegExp) => {
        const card = page
          .locator('.desktop-asset-item')
          .filter({ has: page.getByRole('button', { name: asset.display_name, exact: true }) });
        await card.getByRole('button', { name: /^(Asset actions:|资料操作：)/ }).click();
        await page.getByRole('menuitem', { name: label }).click();
      };
      await openAssets();
      await assetMenu(/^(Associate with object…|关联到对象…)$/);
      const editor = page.getByRole('dialog', { name: /^(Associate asset|关联资料)$/ });
      let uses = page.getByRole('dialog', { name: /^(Usage locations|使用位置)$/ });
      const kinds = [
        /^(Project|项目)$/,
        /^(Manuscript|文稿)$/,
        /^(Segment|语段)$/,
        /^(Lexeme|词条)$/,
      ];
      for (const [index, kind] of kinds.entries()) {
        if (index > 0)
          await uses.getByRole('button', { name: /^(Associate asset|关联资料)$/ }).click();
        await editor.getByRole('button', { name: kind }).click();
        if (index === 3)
          await editor
            .getByRole('textbox', {
              name: /^(Search names or text in this target type|按当前类型搜索名称或正文)$/,
            })
            .fill('Association lexeme');
        await editor.getByRole('radio').first().check();
        await editor
          .getByRole('textbox', { name: /^(Purpose note \(optional\)|用途备注（可选）)$/ })
          .fill(`Purpose ${index}`);
        await editor
          .getByRole('textbox', {
            name: /^(Additional restriction \(optional\)|追加限制（可选）)$/,
          })
          .fill('Keep participants anonymous');
        await editor.getByRole('button', { name: /^(Create association|建立关联)$/ }).click();
        await expect(uses).toBeVisible();
      }
      let view = await desktopCall<ReturnType<typeof readAssetUses>>(
        page,
        sessionId,
        'assets.uses',
        { assetId: asset.id },
      );
      expect(view.snapshot.links).toHaveLength(4);
      expect(view.snapshot.links.some((link) => link.project_id !== null)).toBe(true);
      expect(view.snapshot.links.some((link) => link.manuscript_id !== null)).toBe(true);
      expect(view.snapshot.links.some((link) => link.unit_id !== null)).toBe(true);
      expect(view.snapshot.links.some((link) => link.lexeme_id === 'association-target')).toBe(
        true,
      );
      expect(view.entries.some((entry) => entry.origin === 'recording')).toBe(true);
      expect(view.snapshot.asset.updated_at).toBe(asset.updated_at);
      const projectRow = uses
        .locator('li')
        .filter({ has: page.getByText('Purpose 0', { exact: true }) });
      await projectRow.getByRole('button', { name: /^(Edit association|编辑关联)$/ }).click();
      const edit = page.getByRole('dialog', { name: /^(Edit association|编辑关联)$/ });
      await edit
        .getByRole('textbox', { name: /^(Purpose note \(optional\)|用途备注（可选）)$/ })
        .fill('Revised project context');
      await edit.getByRole('button', { name: /^(Save|保存)$/ }).click();
      await expect(uses.getByText('Revised project context')).toBeVisible();
      await page.locator('.transcription-toast-close').evaluateAll((buttons) => {
        for (const button of buttons) (button as HTMLButtonElement).click();
      });
      await expect(page.locator('.transcription-toast-close')).toHaveCount(0);
      await page.screenshot({
        path: `/tmp/jieyu-associations-${locale}-uses.png`,
        animations: 'disabled',
      });
      await page.setViewportSize({ width: 720, height: 640 });
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'dark';
        document.documentElement.style.setProperty('--ui-font-scale', '1.4');
      });
      await uses.getByRole('button', { name: /^(Associate asset|关联资料)$/ }).click();
      await expect(editor.getByRole('radio')).toBeDisabled();
      await expect(
        editor.getByRole('button', { name: /^(Create association|建立关联)$/ }),
      ).toBeDisabled();
      const bounds = await editor.boundingBox();
      expect(bounds!.height).toBeLessThanOrEqual(545);
      const footer = await editor.locator('.dialog-footer').boundingBox();
      expect(footer!.y + footer!.height).toBeLessThanOrEqual(640);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await page.screenshot({
        path: `/tmp/jieyu-associations-${locale}-narrow.png`,
        animations: 'disabled',
      });
      await editor.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
      await uses.getByRole('button', { name: 'Association lexeme', exact: true }).click();
      await expect(page.getByRole('textbox', { name: /^(Headword|词头)$/ })).toHaveValue(
        'Association lexeme',
      );
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'light';
        document.documentElement.style.removeProperty('--ui-font-scale');
      });
      await openAssets();
      await assetMenu(/^(Usage locations|使用位置)$/);
      await page.screenshot({
        path: `/tmp/jieyu-associations-${locale}-readonly.png`,
        animations: 'disabled',
      });
      const unitUse = view.entries.find(
        (entry) => entry.origin === 'link' && entry.location?.target.kind === 'unit',
      )!;
      await uses.getByRole('button').filter({ hasText: unitUse.location!.label.und! }).click();
      await expect
        .poll(() => new URL(page.url()).searchParams.get('unitId'))
        .toBe(unitUse.location!.target.id);
      await expect(page.getByRole('textbox', { name: /^(Text|正文)$/ })).toHaveValue(
        unitUse.location!.label.und!,
      );
      await openAssets();
      await assetMenu(/^(Edit associations…|编辑关联…)$/);
      for (let count = 4; count > 0; count--) {
        await uses
          .getByRole('button', { name: /^(Unlink|解除关联)$/ })
          .first()
          .click();
        const confirm = page.getByRole('dialog', {
          name: /^(Unlink this location\?|解除此处关联？)$/,
        });
        await confirm.getByRole('button', { name: /^(Unlink|解除关联)$/ }).click();
        await expect(uses.getByRole('button', { name: /^(Unlink|解除关联)$/ })).toHaveCount(
          count - 1,
        );
      }
      view = await desktopCall<ReturnType<typeof readAssetUses>>(page, sessionId, 'assets.uses', {
        assetId: asset.id,
      });
      expect(view.snapshot.links).toEqual([]);
      expect(view.entries.some((entry) => entry.origin === 'recording')).toBe(true);
      await uses
        .getByRole('button', { name: /^(Close|关闭)$/ })
        .last()
        .click();
      await app.close();
      app = await launch('asset-associations-reopen', profile, undefined, undefined, locale);
      page = await app.firstWindow();
      uses = page.getByRole('dialog', { name: /^(Usage locations|使用位置)$/ });
      await openAssets();
      await expect(
        page.getByRole('button', { name: asset.display_name, exact: true }),
      ).toBeVisible();
      await assetMenu(/^(Usage locations|使用位置)$/);
      await expect(
        uses.getByRole('button', { name: /^(Manage associations|管理关联)$/ }),
      ).toBeVisible();
      await expect(uses.getByText(/0 asset associations|0 处资料关联/)).toBeVisible();
      await expect(uses.getByText(/^(Manuscript recording|文稿原录音)$/)).toBeVisible();
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
