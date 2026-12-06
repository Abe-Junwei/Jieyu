import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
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
        ['0', 'false'].includes(
          process.env.VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED?.trim().toLowerCase() ?? '',
        ),
      'Requires the project home harness and the asset UI',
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
      await page.locator('main').getByRole('button', { name: /^(Open project…|打开项目…)$/ }).click();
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
        /^(Transcript|转写稿)$/,
        /^(Segment|句段)$/,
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
        // Acknowledge the public bottom Toast before the next footer action.
        await page.locator('.transcription-toast-close').evaluateAll((buttons) => {
          for (const button of buttons) (button as HTMLButtonElement).click();
        });
        await expect(page.locator('.transcription-toast-close')).toHaveCount(0);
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
      const located = page.locator(`.timeline-annotation[data-unit-id="${unitUse.location!.target.id}"]`).first();
      await expect(located).toHaveClass(/timeline-annotation-selected/);
      await expect(located).toContainText(unitUse.location!.label.und!);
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
      const readSession = await page.evaluate(async () => {
        const result = await (
          window as unknown as {
            jieyuDesktop: { restoreStartupProject(): Promise<{ sessionId: string }> };
          }
        ).jieyuDesktop.restoreStartupProject();
        return result.sessionId;
      });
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
      await expect(uses.getByText(/^(Transcript recording|转写稿原录音)$/)).toBeVisible();
      await uses
        .getByRole('button', { name: /^(Close|关闭)$/ })
        .last()
        .click();
      const selectExisting = /^(Select existing asset|选择已有资料)$/;
      const associateFromObject = async (note: string) => {
        const picker = page.getByRole('dialog', { name: selectExisting });
        const row = picker
          .locator('li')
          .filter({ has: page.getByRole('radio', { name: asset.display_name, exact: true }) });
        await row.getByRole('button', { name: /^(Asset information|资料信息)$/ }).click();
        const information = page.getByRole('dialog', { name: /^(Asset information|资料信息)$/ });
        await information
          .getByRole('textbox', { name: /^(Description \(optional\)|说明（可选）)$/ })
          .fill(`${note} details`);
        await information.getByRole('button', { name: /^(Save|保存)$/ }).click();
        await expect(information).toHaveCount(0);
        await picker.getByRole('radio', { name: asset.display_name, exact: true }).check();
        await picker.getByRole('button', { name: /^(Create association|建立关联)$/ }).click();
        const fixed = page.getByRole('dialog', { name: /^(Associate asset|关联资料)$/ });
        await expect(
          fixed.getByRole('textbox', {
            name: /^(Search names or text in this target type|按当前类型搜索名称或正文)$/,
          }),
        ).toHaveCount(0);
        await fixed
          .getByRole('textbox', { name: /^(Purpose note \(optional\)|用途备注（可选）)$/ })
          .fill(note);
        await fixed.getByRole('button', { name: /^(Create association|建立关联)$/ }).click();
        await expect(fixed).toHaveCount(0);
        await page
          .locator('.transcription-toast-close')
          .evaluateAll((buttons) =>
            buttons.forEach((button) => (button as HTMLButtonElement).click()),
          );
      };
      await page.getByRole('link', { name: /^(Home|首页)$/ }).click();
      await page.getByRole('button', { name: selectExisting }).first().click();
      await associateFromObject('Project object context');
      const objectSource = join(root, 'object-note.txt');
      writeFileSync(objectSource, 'Synthetic object-specific import');
      await stubFolderDialog(app, objectSource);
      await page.getByRole('button', { name: selectExisting }).first().click();
      await page
        .getByRole('dialog', { name: selectExisting })
        .getByRole('button', { name: /^(Import asset|导入资料)$/ })
        .click();
      const objectImport = page.getByRole('dialog', {
        name: /^(Import project asset|导入项目资料)$/,
      });
      await objectImport
        .getByRole('textbox', { name: /^(Asset name \(required\)|资料名称（必填）)$/ })
        .fill('Object import note');
      await objectImport
        .getByRole('textbox', { name: /^(Purpose note \(optional\)|用途备注（可选）)$/ })
        .fill('Atomic object import');
      await objectImport
        .getByRole('textbox', { name: /^(Additional restriction \(optional\)|追加限制（可选）)$/ })
        .fill('No redistribution');
      await page.screenshot({
        path: test.info().outputPath(`${locale}-object-import.png`),
        animations: 'disabled',
      });
      await objectImport.getByRole('button', { name: /^(Import asset|导入资料)$/ }).click();
      await expect(objectImport).toHaveCount(0);
      const imported = (
        await desktopCall<AssetSnapshot['asset'][]>(page, readSession, 'assets.list', {
          query: 'Object import note',
        })
      )[0]!;
      const importedReadback = await desktopCall<AssetSnapshot>(page, readSession, 'assets.get', {
        assetId: imported.id,
      });
      expect(importedReadback.links).toMatchObject([
        { purpose_note: 'Atomic object import', additional_restriction: 'No redistribution' },
      ]);
      await page.getByRole('tab', { name: /^(Transcripts|转写稿)$/ }).click();
      await page
        .locator('.dashboard-item')
        .first()
        .getByRole('button', { name: /^(Project actions|项目操作)/ })
        .click();
      await page.getByRole('menuitem', { name: selectExisting }).click();
      await associateFromObject('Manuscript object context');
      await page.getByRole('link', { name: /^(Lexicon|词典)$/ }).click();
      await page.getByRole('button', { name: 'Association lexeme', exact: true }).click();
      await page.getByRole('button', { name: selectExisting }).click();
      await associateFromObject('Lexeme object context');
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const segment = page.locator('.timeline-annotation', { hasText: 'two' }).first();
      const unitId = await segment.getAttribute('data-unit-id');
      expect(unitId).toBeTruthy();
      await segment.click();
      await expect(segment).toHaveClass(/timeline-annotation-selected/);
      await expect(page.getByRole('link', { name: selectExisting })).toHaveCount(0, {
        timeout: 1000,
      });
      await segment.click({ button: 'right', position: { x: 5, y: 5 } });
      const associateSegment = page.getByRole('menuitem', { name: /^(Associate asset|关联资料)$/ });
      await expect(associateSegment).toBeVisible();
      await page.screenshot({
        path: test.info().outputPath(`${locale}-segment-asset-menu.png`),
        animations: 'disabled',
      });
      await associateSegment.click();
      await associateFromObject('Unit object context');
      await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
      const objectReadback = await desktopCall<AssetSnapshot>(page, readSession, 'assets.get', {
        assetId: asset.id,
      });
      expect(objectReadback.links).toHaveLength(4);
      expect(objectReadback.asset.description).toBe('Unit object context details');
      expect(objectReadback.links.map((link) => link.purpose_note).sort()).toEqual(
        [
          'Project object context',
          'Manuscript object context',
          'Lexeme object context',
          'Unit object context',
        ].sort(),
      );
      const targetId = objectReadback.links.find((link) => link.unit_id)!.unit_id!;
      expect(targetId).toBe(unitId);
      const wave = page.locator(`[data-wave-unit="${targetId}"]`).first();
      await wave.click();
      await wave.getByTestId('desktop-wave-body').click();
      await page
        .locator(`.timeline-annotation[data-unit-id="${targetId}"]`)
        .first()
        .click({ button: 'right', position: { x: 5, y: 5 } });
      await page.getByRole('menuitem', { name: /^(Split segment|拆分句段)$/ }).click();
      const split = page.getByRole('dialog', { name: /^(Split shared segment|拆分共享句段)$/ });
      const both = split.getByRole('radio', { name: /^(Associate with both parts|关联到两段)$/ });
      await both.check();
      await expect
        .poll(() => both.evaluate((element) => element.getBoundingClientRect().width))
        .toBeLessThan(24);
      await both.press('ArrowLeft');
      await expect(
        split.getByRole('radio', { name: /^(Associate with right part|关联到右段)$/ }),
      ).toBeChecked();
      await both.check();
      await page.setViewportSize({ width: 720, height: 640 });
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'dark';
        document.documentElement.style.setProperty('--ui-font-scale', '1.4');
      });
      await page.screenshot({
        path: test.info().outputPath(`${locale}-split-allocation.png`),
        animations: 'disabled',
      });
      await split.getByRole('button', { name: /^(Split shared segment|拆分共享句段)$/ }).click();
      await expect(split).toHaveCount(0);
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'light';
        document.documentElement.style.removeProperty('--ui-font-scale');
      });
      const allocated = await desktopCall<AssetSnapshot>(page, readSession, 'assets.get', {
        assetId: asset.id,
      });
      expect(allocated.links.filter((link) => link.unit_id)).toHaveLength(2);
      const parts = await Promise.all(
        allocated.links
          .filter((link) => link.unit_id)
          .map((link) =>
            desktopCall<{ id: string; startMs: number }>(page, readSession, 'units.get', {
              id: link.unit_id!,
            }),
          ),
      );
      parts.sort((a, b) => a.startMs - b.startMs);
      const restricted = allocated.links.find((link) => link.unit_id === parts[1]!.id)!;
      await desktopCall(page, readSession, 'assets.linkPatch', {
        assetId: asset.id,
        assetExpectedRevision: allocated.asset.metadata_revision,
        linkId: restricted.id,
        linkExpectedRevision: restricted.revision,
        patch: { additionalRestriction: 'Ask first' },
        operationId: crypto.randomUUID(),
      });
      await page
        .locator(`.timeline-annotation[data-unit-id="${parts[0]!.id}"]`)
        .first()
        .click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Merge with the next|向后合并)$/ }).click();
      const merge = page.getByRole('dialog', {
        name: /^(Merge with the next segment|合并下一段)$/,
      });
      const confirmMerge = merge.getByRole('button', { name: /^(Merge|合并)$/ });
      await expect(confirmMerge).toBeDisabled();
      await expect(
        merge.getByRole('textbox', {
          name: /^(Additional restriction [(]optional[)]|追加限制（可选）)$/,
        }),
      ).toHaveValue('Ask first');
      await merge
        .getByRole('textbox', { name: /^(Purpose note \(optional\)|用途备注（可选）)$/ })
        .fill('Reconciled object context');
      await expect(confirmMerge).toBeDisabled();
      await merge
        .getByRole('checkbox', {
          name: /^(Confirm these association details|确认这组用途和限制)$/,
        })
        .check();
      await page.screenshot({
        path: test.info().outputPath(`${locale}-merge-allocation.png`),
        animations: 'disabled',
      });
      await confirmMerge.click();
      await expect(merge).toHaveCount(0);
      await desktopCall(page, readSession, 'reopen', {});
      const merged = await desktopCall<AssetSnapshot>(page, readSession, 'assets.get', {
        assetId: asset.id,
      });
      expect(merged.links.filter((link) => link.unit_id)).toMatchObject([
        { purpose_note: 'Reconciled object context', additional_restriction: 'Ask first' },
      ]);
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
