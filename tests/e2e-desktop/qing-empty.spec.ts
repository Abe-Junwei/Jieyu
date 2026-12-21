import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { mkdirSync, renameSync } from 'node:fs';
import { capturePanelThemes } from './panel-theme-capture';
import { launch, stubFolderDialog } from './project-flow.fixtures';
import { createParticipantProject } from './participant-project';
import { projectInfoLayout, participantsEnabled } from './fieldwork-flags';

if (process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1' && projectInfoLayout) {
  for (const locale of ['zh-CN', 'en-US'] as const)
    test(`Qing empty project artwork follows desktop state ${locale}`, async () => {
      const zh = locale === 'zh-CN';
      const parent = test.info().outputPath('projects');
      mkdirSync(parent, { recursive: true });
      const app = await launch('qing-empty', undefined, undefined, undefined, locale);
      try {
        const page = await app.firstWindow();
        const win = await app.browserWindow(page);
        await win.evaluate((w) => w.setContentSize(1420, 900));
        const panel = page.locator('body');
        const scene = async (name: string) => {
          const art = panel.locator(`img[data-qing-empty="${name}"]:visible`);
          await expect(art).toBeVisible();
          await expect(art).toHaveAttribute('alt', '');
          await art.evaluate((img: HTMLImageElement) => img.decode());
        };
        const go = async (path: string) =>
          page.evaluate((route) => {
            history.pushState({}, '', route);
            window.dispatchEvent(new PopStateEvent('popstate'));
          }, path);
        await scene('welcome');
        await capturePanelThemes(panel, 'qing-welcome');
        await go('/annotation');
        await scene('closed');
        await capturePanelThemes(panel, 'qing-closed');
        await go('/?center=backups');
        await scene('backup');
        await capturePanelThemes(panel, 'qing-backup');
        await go('/?center=recycle');
        await scene('trash');
        await capturePanelThemes(panel, 'qing-trash');
        await go('/');
        await createParticipantProject(app, page, parent, zh);
        await scene('project');
        await capturePanelThemes(panel, 'qing-project');
        await page
          .getByRole('tab', { name: zh ? '项目资料' : 'Project materials', exact: true })
          .click();
        await scene('assets');
        await capturePanelThemes(panel, 'qing-assets');
        // Move only the synthetic test project's copy, keeping the original for recovery.
        const source = test.info().outputPath('sample.png');
        const bytes = await page.locator('[data-qing-empty="assets"]').screenshot({ path: source });
        await stubFolderDialog(app, source);
        await page
          .getByRole('button', { name: zh ? '导入资料' : 'Import asset', exact: true })
          .click();
        const dialog = page.getByRole('dialog');
        await dialog.getByLabel(zh ? '资料名称（必填）' : 'Asset name (required)').fill('Sample');
        await dialog
          .getByRole('button', { name: zh ? '导入资料' : 'Import asset', exact: true })
          .click();
        const card = page.getByRole('button', { name: 'Sample', exact: true });
        await expect(card).toBeVisible();
        const object = join(
          parent,
          'Fieldwork',
          'attachments',
          'objects',
          createHash('sha256').update(bytes).digest('hex'),
        );
        const moved = test.info().outputPath('moved.png');
        renameSync(object, moved);
        try {
          await card.press('Enter');
          await scene('missing');
          await expect(dialog.getByRole('alert')).toBeVisible();
          await expect(
            dialog.getByRole('button', { name: zh ? '重连原内容文件' : 'Reconnect original file' }),
          ).toBeEnabled();
          await capturePanelThemes(dialog, 'qing-missing');
          await page.keyboard.press('Escape');
          await expect(dialog).toHaveCount(0);
        } finally {
          renameSync(moved, object);
        }
        await page
          .getByRole('button', { name: zh ? '项目信息' : 'Project details', exact: true })
          .click();
        const chooseTab = async (id: 'orthographies' | 'people') => {
          const nav = page.locator(`.info-heading select:visible, #project-info-${id}-tab:visible`);
          await expect(nav).toBeVisible();
          if (await nav.evaluate((element) => element.tagName === 'SELECT'))
            await nav.selectOption(id);
          else await nav.click();
        };
        await chooseTab('orthographies');
        await scene('orthography');
        await capturePanelThemes(panel, 'qing-orthography');
        await chooseTab('people');
        await scene('people');
        if (participantsEnabled) {
          await expect(
            page
              .locator('.participant-directory')
              .getByRole('button', { name: zh ? '新建' : 'New', exact: true }),
          ).toBeVisible();
          await capturePanelThemes(panel, 'qing-people');
        } else {
          await expect(
            page.getByRole('button', { name: zh ? '新建' : 'New', exact: true }),
          ).toHaveCount(0);
          await capturePanelThemes(panel, 'qing-readonly');
        }
        await go('/lexicon');
        await scene('dictionary');
        await capturePanelThemes(panel, 'qing-dictionary');
        await go('/annotation');
        await scene('transcript');
        await capturePanelThemes(panel, 'qing-annotation');
        await go('/analysis');
        await expect(
          page.getByRole('heading', { name: zh ? '分析' : 'Analysis', exact: true }).first(),
        ).toBeVisible();
        await scene('transcript');
        await capturePanelThemes(panel, 'qing-analysis');
        await go('/corpus');
        await expect(panel.locator('[data-qing-empty="search"]')).toHaveCount(0);
        await page.getByRole('button', { name: zh ? '查询语料' : 'Search corpus' }).click();
        await scene('search');
        await capturePanelThemes(panel, 'qing-query');
        await go('/assets/orthography-bridges');
        await scene('bridge');
        await capturePanelThemes(panel, 'qing-bridge');
        await go('/transcription');
        if (
          /^(0|false)$/i.test(process.env.VITE_DESKTOP_TRANSCRIPTION_UNTIMED_ENABLED?.trim() ?? '')
        ) {
          await scene('recording');
          await capturePanelThemes(panel, 'qing-recording');
          return;
        }
        await scene('transcript');
        await capturePanelThemes(panel, 'qing-transcription');
        await page
          .getByTestId('desktop-no-audio')
          .getByRole('button', { name: zh ? '新建转写稿' : 'New transcript', exact: true })
          .click();
        await dialog
          .getByLabel(zh ? '转写稿名称（必填）' : 'Transcript name (required)')
          .fill('Sample transcript');
        await dialog
          .getByRole('button', { name: zh ? '创建转写稿' : 'Create transcript', exact: true })
          .click();
        await expect(dialog).toHaveCount(0);
        await go('/annotation');
        await scene('segments');
        await capturePanelThemes(panel, 'qing-segments');
      } finally {
        await app.close();
      }
    });
}
