import { capturePanelThemes } from './panel-theme-capture';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import type { Manuscript } from '../../src/db/desktop/manuscripts';
import type { readManuscriptAttachments } from '../../src/db/desktop/projectAssetContent';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  desktopCall,
} from './project-flow.fixtures';
import { assetEmbeddedImportSubmit } from './asset-flags';
import { dashboardEnabled } from './desktop-flags';

for (const locale of ['en-US', 'zh-CN'] as const) {
  for (const readback of ['attached', 'removed'] as const) {
    test(`manuscript attachments: add remove history usage and process readback ${locale} ${readback}`, async ({}, info) => {
      test.skip(!dashboardEnabled, 'Dashboard defaults off');
      const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
      if (!seed) throw new Error('Desktop seed required');
      const root = mkdtempSync(join(tmpdir(), 'jieyu-manuscript-attachments-'));
      const folder = join(root, 'project'),
        profile = join(root, 'profile');
      cpSync(seed, folder, { recursive: true });
      rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
      const originalPath = join(root, 'Interview outline.txt');
      writeFileSync(originalPath, 'Field interview outline');
      let app = await launch('manuscript-attachments', profile, undefined, undefined, locale);
      let page = await app.firstWindow();
      const zh = locale === 'zh-CN';
      const label = (en: string, cn: string) => (zh ? cn : en);
      let session = '';
      try {
        await page.setViewportSize({ width: 1280, height: 800 });
        await stubFolderDialog(app, folder);
        await rememberChosenSession(app);
        await page
          .locator('main')
          .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
          .click();
        session = await chosenSessionId(app);
        const manuscript = (
          await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {})
        ).find((m) => m.title.und === 'Clip')!;
        const source = manuscript.assetId;
        const read = () =>
          desktopCall<ReturnType<typeof readManuscriptAttachments>>(
            page,
            session,
            'assets.manuscriptAttachments',
            { manuscriptId: manuscript.id },
          );
        const home = async () => {
          await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
          await expect(page.locator('.desktop-dashboard')).toBeVisible();
        };
        await home();
        const marker = () =>
          page
            .locator(`[data-manuscript-id="${manuscript.id}"]`)
            .getByRole('img', { name: label('Has attachments', '有附件'), exact: true });
        await expect(marker()).toHaveCount(0);
        const openAttachments = async () => {
          const card = page.locator(`[data-manuscript-id="${manuscript.id}"]`);
          await card.hover();
          await card.getByRole('button', { name: /^(Project actions|项目操作)/ }).click();
          await page
            .getByRole('menuitem', { name: label('Attachments…', '附件…'), exact: true })
            .click();
          await expect(
            page.getByRole('dialog', {
              name: label('Manuscript attachments', '稿件附件'),
              exact: true,
            }),
          ).toBeVisible();
        };
        const close = async () => {
          await page
            .getByRole('dialog')
            .getByRole('button', { name: label('Close', '关闭'), exact: true })
            .last()
            .click();
          await expect(page.getByRole('dialog')).toHaveCount(0);
        };
        const history = async (redo: boolean, count: number) => {
          await page.keyboard.press(
            `${process.platform === 'darwin' ? 'Meta' : 'Control'}+${redo ? 'Shift+' : ''}z`,
          );
          await expect.poll(async () => (await read()).entries.length).toBe(count);
          await expect(marker()).toHaveCount(count > 0 ? 1 : 0);
        };
        await openAttachments();
        await page
          .getByRole('button', { name: label('Add attachment…', '添加附件…'), exact: true })
          .click();
        const picker = page.getByRole('dialog').filter({ has: page.locator('.desktop-media-options') });
        await capturePanelThemes(picker, 'manuscript-attachment-picker');
        const query = picker.getByRole('searchbox');
        await query.fill('no-such-material-072');
        await expect(picker.getByRole('status')).toHaveText(/No matching project materials|没有匹配的项目资料/);
        await capturePanelThemes(picker, 'attachment-no-results');
        await query.clear();
        await stubFolderDialog(app, originalPath);
        await page
          .getByRole('dialog')
          .getByRole('button', { name: label('Import asset', '导入资料'), exact: true })
          .click();
        const form = page.getByRole('dialog', {
          name: label('Import project asset', '导入项目资料'), exact: true,
        });
        await expect(form.locator('#asset-displayName')).toHaveValue('Interview outline.txt');
        await capturePanelThemes(form, 'attachment-details');
        await expect(
          form.getByRole('textbox', { name: label('Purpose note (optional)', '用途说明（可选）') }),
        ).toHaveCount(0);
        await form.getByRole('button', { name: assetEmbeddedImportSubmit }).click();
        await expect.poll(async () => (await read()).entries.length).toBe(1);
        let saved = (await read()).entries[0]!;
        const assetId = saved.item.asset.id,
          linkId = saved.link.id,
          joined = saved.link.created_at;
        await expect(page.locator('.desktop-attachment-list')).toContainText(
          'Interview outline.txt',
        );
        await close();
        await expect(marker()).toHaveCount(1);
        await page.getByRole('button', { name: label('List', '列表'), exact: true }).click();
        await expect(marker()).toHaveCount(1);
        await page.screenshot({ path: info.outputPath('attachment-marker-list.png') });
        await page.getByRole('button', { name: label('Grid', '网格'), exact: true }).click();
        await history(false, 0);
        await history(true, 1);
        await page
          .getByRole('tab', { name: label('Project materials', '项目资料'), exact: true })
          .click();
        const assetCard = page.locator(`[data-asset-id="${assetId}"]`);
        await assetCard.hover();
        await assetCard
          .getByRole('button', {
            name: label('Asset actions: Interview outline.txt', '资料操作：Interview outline.txt'),
            exact: true,
          })
          .click();
        await expect(
          page.getByRole('menuitem', {
            name: label('Associate with object…', '关联到对象…'),
            exact: true,
          }),
        ).toHaveCount(0);
        await page
          .getByRole('menuitem', { name: label('Usage locations', '使用位置'), exact: true })
          .click();
        await expect(page.getByTestId('asset-use-total')).toHaveText(
          label('Total usage locations · 1', '使用位置总数 · 1'),
        );
        await expect(
          page.getByRole('heading', {
            name: label('Manuscript attachment · 1', '稿件附件 · 1'),
          }),
        ).toBeVisible();
        await expect(
          page.getByRole('button', { name: label('Manage associations', '管理关联'), exact: true }),
        ).toHaveCount(0);
        await page.screenshot({ path: info.outputPath('asset-usage-groups.png') });
        await page
          .getByRole('button', { name: label('View attachments', '查看附件'), exact: true })
          .click();
        const linkedRow = page.locator(`[id="manuscript-attachment-${assetId}"]`);
        await expect(linkedRow).toBeFocused();
        await page.keyboard.press('Shift');
        await capturePanelThemes(page.getByRole('dialog').filter({ has: linkedRow }), 'attachment-return', {
          target: linkedRow, inset: false,
        });
        await close();
        await page.getByRole('tab', { name: label('Transcripts', '转写稿'), exact: true }).click();
        await openAttachments();
        await page
          .getByRole('button', { name: label('Add attachment…', '添加附件…'), exact: true })
          .click();
        await expect(page.getByRole('radio', { name: /Interview outline/ })).toBeDisabled();
        await page.getByRole('button', { name: label('Cancel', '取消'), exact: true }).click();
        await page
          .locator('.desktop-attachment-list')
          .getByRole('button', { name: label('Remove', '移除'), exact: true })
          .click();
        await page
          .getByRole('button', { name: label('Remove attachment', '移除附件'), exact: true })
          .click();
        await expect.poll(async () => (await read()).entries.length).toBe(0);
        await close();
        await history(false, 1);
        saved = (await read()).entries[0]!;
        expect([saved.link.id, saved.link.created_at]).toEqual([linkId, joined]);
        await history(true, 0);
        if (readback === 'attached') await history(false, 1);
        await app.close();
        app = await launch('manuscript-attachments-reopen', profile, undefined, undefined, locale);
        page = await app.firstWindow();
        const restored = await page.evaluate(async () =>
          (
            window as unknown as { jieyuDesktop: Required<DesktopReadHost> }
          ).jieyuDesktop.restoreStartupProject(),
        );
        if (!('sessionId' in restored) || !restored.sessionId)
          throw new Error('Project did not restore');
        session = restored.sessionId;
        expect((await read()).entries.length).toBe(readback === 'attached' ? 1 : 0);
        await expect(marker()).toHaveCount(readback === 'attached' ? 1 : 0);
        expect(
          (await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {})).find(
            (m) => m.id === manuscript.id,
          )?.assetId,
        ).toBe(source);
        const uses = await desktopCall<{
          entries: { origin: string; link: { manuscript_id: string } | null }[];
        }>(page, session, 'assets.uses', { assetId });
        expect(
          uses.entries.some((e) => e.origin === 'link' && e.link?.manuscript_id === manuscript.id),
        ).toBe(readback === 'attached');
        const content = await desktopCall<{ status: string }>(page, session, 'assets.inspect', {
          assetId,
        });
        expect(content.status).toBe('ready');
        await home();
        await openAttachments();
        if (readback === 'attached') {
          await page.setViewportSize({ width: 960, height: 900 });
          await page.evaluate(() => {
            document.documentElement.dataset.theme = 'dark';
            document.documentElement.style.setProperty('--ui-font-scale', '1.4');
          });
          await expect(page.locator('.desktop-attachment-list')).toContainText(
            'Interview outline.txt',
          );
          const button = await page
            .getByRole('button', { name: label('Add attachment…', '添加附件…'), exact: true })
            .evaluate((el) => ({
              height: el.getBoundingClientRect().height,
              size: parseFloat(getComputedStyle(el).fontSize),
            }));
          expect(button.height).toBeCloseTo(44.8, 0);
          expect(button.size).toBeCloseTo(18.2, 1);

          expect(
            await page.getByRole('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth),
          ).toBe(true);
        }
        if (readback === 'attached') {
          for (const width of [1440, 960]) {
            for (const scale of [1, 1.4]) {
              for (const theme of ['light', 'dark']) {
                await page.setViewportSize({ width, height: 1000 });
                await page.evaluate(
                  ({ scale, theme }) => {
                    document.documentElement.dataset.theme = theme;
                    document.documentElement.style.setProperty('--ui-font-scale', String(scale));
                  },
                  { scale, theme },
                );
                const dialog = page.getByRole('dialog');
                await capturePanelThemes(dialog, 'manuscript-attachments');
                await expect(dialog).toBeVisible();
                expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
                const add = dialog.getByRole('button', {
                  name: label('Add attachment…', '添加附件…'),
                  exact: true,
                });
                await add.focus();
                await page.keyboard.press('Enter');
                const search = page.getByRole('searchbox', {
                  name: label('Search file names', '搜索文件名'),
                  exact: true,
                });
                await expect(search).toBeFocused();
                await search.fill('no-such-attachment-unique');
                await expect(page.getByRole('radio')).toHaveCount(0);
                await page.keyboard.press('Tab');
                expect(
                  await page
                    .getByRole('dialog')
                    .evaluate((el) => el.contains(document.activeElement)),
                ).toBe(true);
                await page.keyboard.press('Escape');
                await expect(page.locator('.desktop-attachment-list')).toContainText(
                  'Interview outline.txt',
                );
                expect((await read()).entries[0]!.link.id).toBe(linkId);
                await page.screenshot({
                  path: info.outputPath(`attachments-${width}-${scale}-${theme}.png`),
                });
              }
            }
          }
        }
        await page.screenshot({ path: info.outputPath('attachments-reopened.png') });
      } finally {
        await app.close();
        rmSync(root, { recursive: true, force: true });
      }
    });
  }
}
