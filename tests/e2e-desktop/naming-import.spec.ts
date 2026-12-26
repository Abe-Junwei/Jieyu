import { test, expect, type Locator } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NamingPreset } from '../../src/db/desktop/namingPresets';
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

async function capture(panel: Locator, scope: string) {
  const root = panel.page().locator('html');
  const previous = await root.getAttribute('data-appearance');
  const palette = (value: string | null) =>
    root.evaluate(
      (el, v) =>
        v ? el.setAttribute('data-appearance', v) : el.removeAttribute('data-appearance'),
      value,
    );
  await expect(panel.locator('.dialog-footer')).toHaveCSS('border-top-width', '1px');
  for (const name of ['qing', 'ink']) {
    await palette(name === 'qing' ? name : null);
    const measurements = await panel.evaluate((d) => {
      const title = getComputedStyle(d.querySelector('.dialog-shell__title')!);
      const footer = getComputedStyle(d.querySelector('.dialog-footer')!);
      const button = getComputedStyle(d.querySelector('.dialog-footer .panel-button')!);
      return [
        title.fontSize,
        title.lineHeight,
        title.fontWeight,
        footer.paddingTop,
        footer.paddingBottom,
        footer.paddingLeft,
        footer.paddingRight,
        button.fontSize,
        button.lineHeight,
      ];
    });
    // Automatic script scaling also applies to ordinary dialog titles and actions.
    const scale = await root.evaluate(
      (el) => Number(getComputedStyle(el).getPropertyValue('--ui-font-scale')) || 1,
    );
    const px = (base: number) => Number((base * scale).toFixed(2)) + 'px';
    expect(measurements).toEqual([
      px(16),
      px(24),
      '600',
      '12px',
      '12px',
      '24px',
      '24px',
      px(13),
      px(20),
    ]);
    if (scope === 'import-name' && name === 'qing')
      await capturePanelThemes(panel, 'import-name-qing');
    if (scope === 'import-name' && name === 'ink')
      await capturePanelThemes(panel, 'import-name-ink');
    if (scope === 'import-preset' && name === 'qing')
      await capturePanelThemes(panel, 'import-preset-qing');
    if (scope === 'import-preset' && name === 'ink')
      await capturePanelThemes(panel, 'import-preset-ink');
    if (scope === 'preset-manager' && name === 'qing')
      await capturePanelThemes(panel, 'preset-manager-qing');
    if (scope === 'preset-manager' && name === 'ink')
      await capturePanelThemes(panel, 'preset-manager-ink');
    if (scope === 'preset-editor' && name === 'qing')
      await capturePanelThemes(panel, 'preset-editor-qing');
    if (scope === 'preset-editor' && name === 'ink')
      await capturePanelThemes(panel, 'preset-editor-ink');
  }
  await palette(previous);
}
for (const locale of ['en-US', 'zh-CN'] as const)
  test(`1d6b naming form previews, keeps capture, rechecks a race and reuses without charging ${locale}`, async () => {
    const label = (en: string, zh: string) => (locale === 'zh-CN' ? zh : en);
    const root = mkdtempSync(join(tmpdir(), 'jieyu-import-naming-'));
    const folder = join(root, 'project'),
      source = join(root, 'private.TxT'),
      profile = join(root, 'profile');
    cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
    writeFileSync(source, 'Synthetic text');
    let app = await launch('naming-form', profile, undefined, undefined, locale);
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
      const more = page.locator('.preset-overflow');
      await more.click();
      await more.click();
      await expect(page.getByRole('menu')).toHaveCount(0);
      await more.click();
      await page
        .getByRole('menuitem', { name: label('Manage naming presets…', '管理命名预设…') })
        .click();
      await button(label('New preset…', '新建预设…')).click();
      await page.locator('#preset-name').fill('Test');
      await page.locator('#preset-prefix').fill('TEST');
      await expect(page.locator('.preset-preview output')).toHaveText('test0001');
      await button(label('Cancel', '取消')).click();
      await expect(page.locator('#preset-name')).toHaveCount(0);
      await button(label('Done', '完成')).click();
      await expect(more).toBeFocused();
      await more.click();
      await page
        .getByRole('menuitem', { name: label('Manage naming presets…', '管理命名预设…') })
        .click();
      const independent = page.getByRole('dialog', {
        name: label('Manage naming presets', '管理命名预设'),
      });
      await independent.getByRole('button', { name: label('New preset…', '新建预设…') }).click();
      await page.locator('#preset-name').fill('Independent');
      await page.locator('#preset-prefix').fill('TMP');
      await page
        .locator('.naming-preset-manager')
        .getByRole('button', { name: label('Save', '保存'), exact: true })
        .click();
      await expect(independent.getByText('tmp0001', { exact: true })).toBeVisible();
      await independent
        .getByRole('button', { name: /Delete.*Independent|删除.*Independent/ })
        .click();
      await page
        .locator('.naming-preset-manager')
        .getByRole('button', { name: label('Delete', '删除'), exact: true })
        .click();
      await expect(
        independent.getByText(label('No naming presets yet', '还没有命名预设')),
      ).toBeVisible();
      await independent.locator('[data-dialog-close]').click();
      await expect(more).toBeFocused();
      await button(label('Import asset', '导入资料')).click();
      const panel = page.getByRole('dialog', {
        name: label('Import project asset', '导入项目资料'),
      });
      const mode = panel.getByRole('button', { name: /File name preset|文件名预设/ });
      const submit = panel.getByRole('button', {
        name: label('Import', '导入'),
        exact: true,
      });
      const stem = page.locator('#import-file-name');
      await expect(stem).toHaveValue('private');
      await expect(submit).toBeEnabled();
      await expect(panel.locator('#import-suffix')).toHaveText('.txt');
      await capture(panel, 'import-name');
      const scaleBefore = await page.evaluate(() =>
        document.documentElement.style.getPropertyValue('--ui-font-scale'),
      );
      await page.setViewportSize({ width: 720, height: 640 });
      await page.evaluate(() =>
        document.documentElement.style.setProperty('--ui-font-scale', '1.4'),
      );
      await stem.fill('访谈'.repeat(100));
      await expect
        .poll(
          () =>
            stem.evaluate(
              (el) =>
                parseFloat(getComputedStyle(el).paddingInlineEnd) -
                document.getElementById('import-suffix')!.offsetWidth,
            ),
          { timeout: 3000 },
        )
        .toBeGreaterThanOrEqual(8);
      await expect(submit).toBeEnabled();
      expect(
        await panel.locator('.dialog-body').evaluate((el) => el.scrollWidth - el.clientWidth),
      ).toBe(0);
      await page.screenshot({ path: test.info().outputPath('narrow.png') });
      await stem.fill('private');
      await page.evaluate(
        (v) => document.documentElement.style.setProperty('--ui-font-scale', v),
        scaleBefore,
      );
      await page.setViewportSize({ width: 1280, height: 800 });
      await mode.click();
      const choices = page.getByRole('menu');
      await expect(choices).toBeVisible();
      await choices.screenshot({
        path: test.info().outputPath('preset-menu.png'),
        animations: 'disabled',
      });
      await expect(
        choices.locator('.context-menu-item-separator-before, [role=separator]'),
      ).toHaveCount(0);
      await expect(
        page.getByRole('menuitem', { name: label('New preset…', '新建预设…') }),
      ).toHaveCount(0);
      await panel.locator('.creation-dialog-title').click();
      await expect(page.getByRole('menu')).toHaveCount(0);
      await mode.press('Enter');
      await page.keyboard.press('ArrowDown');
      await expect(
        page.getByRole('menuitem', { name: label('Manage naming presets…', '管理命名预设…') }),
      ).toBeFocused({
        timeout: 3000,
      });
      await page.keyboard.press('Escape');
      await expect(mode).toBeFocused({ timeout: 3000 });
      await mode.press('Enter');
      await expect(page.getByRole('menu')).toBeVisible({ timeout: 3000 });
      await page
        .getByRole('menuitem', { name: label('Manage naming presets…', '管理命名预设…') })
        .click({ timeout: 5000 });
      await button(label('New preset…', '新建预设…')).click();
      const editor = page.getByRole('dialog', { name: label('New naming preset', '新建命名预设') });
      await expect(editor).toBeVisible({ timeout: 4000 });
      await editor.locator('#preset-name').fill('Stories');
      await editor.locator('#preset-prefix').fill('STORY');
      await editor.locator('#preset-number').fill('39');
      await capture(editor, 'preset-editor');
      await button(label('Save and use', '保存并使用')).click();
      await expect(stem).toHaveText('story0039.txt');
      const description = page.locator('#import-naming-description');
      await description.fill('Three Children');
      await expect(stem).toHaveText('story0039_three_children.txt');
      await panel.getByRole('checkbox', { name: /Keep using|继续使用此预设/ }).check();
      await capture(panel, 'import-preset');
      await mode.click();
      await expect(choices.getByRole('menuitemradio', { name: /Stories/ })).toBeVisible();
      await expect(
        choices.locator('.context-menu-item-separator-before, [role=separator]'),
      ).toHaveCount(0);
      await choices.screenshot({
        path: test.info().outputPath('preset-list.png'),
        animations: 'disabled',
      });
      await page
        .getByRole('menuitem', { name: label('Manage naming presets…', '管理命名预设…') })
        .click();
      const list = page.getByRole('dialog', {
        name: label('Manage naming presets', '管理命名预设'),
      });
      await expect(list.getByText('Stories', { exact: true })).toBeVisible();
      await capture(list, 'preset-manager');
      await button(label('Done', '完成')).click();
      await panel.getByText(label('Capture', '采集信息'), { exact: true }).click();
      await panel
        .getByRole('textbox', { name: label('Location', '地点描述'), exact: true })
        .fill('Village gate');
      const [preset] = await desktopCall<NamingPreset[]>(page, id, 'naming.list', {});
      await desktopCall(page, id, 'naming.edit', {
        action: 'update',
        id: preset!.id,
        expectedRevision: preset!.revision,
        name: 'Stories',
        prefix: 'story',
        nextNumber: 45,
        operationId: 'external-adjust',
      });
      await submit.click();
      await expect(stem).toHaveText('story0045_three_children.txt');
      // Retain the actual host-issued ticket to simulate a window closing before acknowledgement.
      await page.evaluate(() => {
        const original = Storage.prototype.setItem;
        Storage.prototype.setItem = function (key, value) {
          original.call(this, key, value);
          if (key.startsWith('jieyu.pending-import.v1/')) {
            original.call(this, 'test-ticket', JSON.stringify([key, value]));
            Storage.prototype.setItem = original;
          }
        };
      });
      await expect(button(label('Confirm and import', '确认并导入'))).toBeEnabled();
      await stubFolderDialog(app, source);
      await button(label('Import and continue', '导入并继续')).click();
      await expect(stem).toHaveCount(0);
      await panel.getByRole('radio', { name: /independent|独立资料记录/ }).check();
      await expect(description).toHaveValue('');
      await expect(stem).toHaveText('story0046.txt');
      await panel.getByRole('radio', { name: /Reuse existing|复用已有资料/ }).check();
      await button(label('Reuse asset', '复用资料')).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(
        page.getByText(
          label(
            'Reused the existing asset without using another number.',
            '已复用已有资料，未占用新序号。',
          ),
          { exact: true },
        ),
      ).toBeVisible();
      await expect(button('story0045_three_children.txt')).toBeVisible();
      const third = join(root, 'different.txt');
      writeFileSync(third, 'A second text');
      await stubFolderDialog(app, third);
      await button(label('Import asset', '导入资料')).click();
      await expect(stem).toHaveValue('different');
      await stem.fill('STORY0045_THREE_CHILDREN');
      await expect(panel.getByRole('alert')).toContainText(label('taken', '同名文件'));
      await expect(submit).toBeDisabled();
      await stem.fill('Appendix');
      await expect(submit).toBeEnabled();
      await submit.click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(
        page.locator('.toast-success:not(.transcription-toast-exiting) .transcription-toast-text'),
      ).toHaveText([label('Project asset imported', '已导入项目资料')]);
      await expect(
        page.locator('[data-asset-id]').filter({ has: button('Appendix.txt') }),
      ).toBeFocused();
      // Hover or focus can pause the import toast. End that verified success
      // before checking that cancel and a rejected rename produce no success.
      await page.locator('.toast-success .transcription-toast-close').evaluateAll((buttons) => {
        for (const close of buttons) (close as HTMLButtonElement).click();
      });
      await expect(page.locator('.toast-success')).toHaveCount(0);
      await stubFolderDialog(app, third);
      await button(label('Import asset', '导入资料')).click();
      await panel.getByRole('radio', { name: /independent|独立资料记录/ }).check();
      await expect(stem).toHaveValue('different');
      await panel.getByRole('button', { name: label('Cancel', '取消'), exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await button('Appendix.txt').click();
      await button(label('Asset information', '资料信息')).click();
      const info = page.getByRole('dialog', { name: label('Asset information', '资料信息') });
      const rename = info.locator('#asset-displayName');
      await rename.fill('STORY0045_THREE_CHILDREN');
      await info.getByRole('button', { name: label('Save', '保存'), exact: true }).click();
      const conflict = info.locator('#asset-name-error');
      await expect(conflict).toContainText(label('taken', '同名文件'));
      await expect(rename).toHaveAttribute('aria-invalid', 'true');
      await expect(info.getByRole('alert')).toHaveCount(1);
      const box = (await rename.boundingBox())!;
      const hint = (await conflict.boundingBox())!;
      expect(hint.y).toBeGreaterThanOrEqual(box.y + box.height - 1);
      expect(hint.y - box.y - box.height).toBeLessThan(16);
      await expect(page.locator('.toast-success')).toHaveCount(0);
      await info.screenshot({
        path: test.info().outputPath('rename-error.png'),
        animations: 'disabled',
      });
      await rename.fill('Appendix');
      await expect(conflict).toHaveCount(0);
      await info.getByRole('button', { name: label('Cancel', '取消'), exact: true }).click();
      await page.keyboard.press('Escape');
      await page.evaluate(() => {
        const [key, data] = JSON.parse(localStorage.getItem('test-ticket')!);
        localStorage.setItem(key, data);
      });
      await app.close();
      app = await launch('naming-form-reopen', profile, undefined, undefined, locale);
      const reopened = await app.firstWindow();
      const session = await restoreStartupSession(reopened);
      await reopened.getByRole('tab', { name: label('Project materials', '项目资料') }).click();
      await expect(
        reopened.getByText(label('Import confirmed', '已确认导入'), { exact: true }),
      ).toBeVisible();
      await expect(reopened.getByRole('dialog')).toHaveCount(0);
      expect(
        await reopened.evaluate(() =>
          localStorage.getItem(JSON.parse(localStorage.getItem('test-ticket')!)[0]),
        ),
      ).toBeNull();
      const rows = await desktopCall<AssetSnapshot['asset'][]>(
        reopened,
        session,
        'assets.list',
        {},
      );
      const named = rows.filter((row) => row.display_name.startsWith('story00'));
      expect(rows.some((row) => row.display_name === 'Appendix.txt')).toBe(true);
      expect(named.map((row) => row.display_name)).toEqual(['story0045_three_children.txt']);
      expect(
        await desktopCall(reopened, session, 'assets.get', { assetId: named[0]!.id }),
      ).toMatchObject({ capture: { locationText: 'Village gate' } });
      expect(await desktopCall(reopened, session, 'naming.list', {})).toMatchObject([
        { nextNumber: 46, usedHigh: 45 },
      ]);
      // An occupied last name is recoverable by description. A consumed
      // number is not, even when the next candidate is entirely different.
      const appendix = rows.find((row) => row.display_name === 'Appendix.txt')!;
      await desktopCall(reopened, session, 'assets.patch', {
        assetId: appendix.id,
        assetExpectedRevision: appendix.metadata_revision,
        assetExpectedGeneration: appendix.lifecycle_generation,
        operationId: 'occupy-last',
        patch: { displayName: 'LAST999999999.txt' },
      });
      await desktopCall(reopened, session, 'naming.edit', {
        action: 'create',
        operationId: 'last-preset',
        name: 'Final',
        prefix: 'last',
        nextNumber: 999999999,
      });
      const last = join(root, 'last.txt');
      writeFileSync(last, 'last synthetic');
      await stubFolderDialog(app, last);
      const importButton = label('Import asset', '导入资料');
      await reopened.getByRole('button', { name: importButton, exact: true }).click();
      const dialog = reopened.getByRole('dialog', {
        name: label('Import project asset', '导入项目资料'),
      });
      const save = dialog.getByRole('button', { name: label('Import', '导入'), exact: true });
      const menu = dialog.getByRole('button', { name: /File name preset|文件名预设/ });
      await menu.click();
      await reopened.getByRole('menuitemradio', { name: /Final/ }).click();
      const alert = dialog.locator('#import-name-error');
      await expect(alert).toContainText(label('last number is taken', '末号已被占用'));
      await expect(save).toBeDisabled();
      await dialog.locator('#import-naming-description').fill('New');
      await expect(dialog.locator('#import-file-name')).toHaveText('last999999999_new.txt');
      await dialog.getByRole('checkbox', { name: /Keep using|继续使用此预设/ }).check();
      const after = join(root, 'after.txt');
      writeFileSync(after, 'after synthetic');
      await stubFolderDialog(app, after);
      await dialog
        .getByRole('button', { name: label('Import and continue', '导入并继续') })
        .click();
      await expect(alert).toContainText(label('No numbers left', '序号已用完'));
      await expect(save).toBeDisabled();
      await menu.click();
      await reopened
        .getByRole('menuitemradio', { name: label('Use original name', '沿用原名') })
        .click();
      await expect(dialog.locator('#import-file-name')).toHaveValue('after');
      await expect(save).toBeEnabled();
      await dialog.getByRole('button', { name: label('Cancel', '取消'), exact: true }).click();
      await expect(reopened.getByRole('dialog')).toHaveCount(0);
      await reopened.evaluate(() => {
        const [, data] = JSON.parse(localStorage.getItem('test-ticket')!);
        const ticket = { ...JSON.parse(data), operationId: crypto.randomUUID() };
        localStorage.setItem(
          'jieyu.pending-import.v1/' + JSON.stringify([ticket.projectId, ticket.operationId]),
          JSON.stringify(ticket),
        );
      });
      await app.close();
      app = await launch('naming-missing-ticket', profile, undefined, undefined, locale);
      const recovered = await app.firstWindow();
      await restoreStartupSession(recovered);
      await recovered.getByRole('tab', { name: label('Project materials', '项目资料') }).click();
      const status = recovered.locator('.asset-import-status');
      await expect(status.getByRole('button')).toBeVisible();
      await expect(
        recovered.getByRole('button', { name: importButton, exact: true }),
      ).toBeEnabled();
      await capturePanelThemes(status, 'import-status');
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
