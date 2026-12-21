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
          if (name === 'missing') {
            await expect(page.getByRole('dialog').locator('.qing-empty')).toHaveCount(0);
            return;
          }
          const layout = await art.evaluate((img) => {
            const region = img.closest('.qing-empty')!;
            const box = region.getBoundingClientRect();
            const picture = img.getBoundingClientRect();
            const title = region.querySelector('.qing-empty-title')!.getBoundingClientRect();
            const hint = region.querySelector('.qing-empty-hint');
            const actions = region.querySelector('.qing-empty-actions:not(:empty)');
            return {
              horizontal: picture.left + picture.width / 2 - box.left - box.width / 2,
              vertical: title.top + title.height / 2 - box.top - box.height * 0.45,
              gap: title.top - picture.bottom,
              hint: hint && getComputedStyle(hint).paddingTop,
              actions: actions && getComputedStyle(actions).marginTop,
              overflow: region.scrollWidth - region.clientWidth,
              height: box.height,
            };
          });
          expect(Math.abs(layout.horizontal), name).toBeLessThan(1);
          expect(Math.abs(layout.vertical), JSON.stringify(layout)).toBeLessThan(2);
          expect(layout.gap).toBeCloseTo(12, 0);
          if (layout.hint) expect(layout.hint).toBe('6px');
          if (layout.actions) expect(layout.actions).toBe('20px');
          expect(layout.overflow).toBe(0);
          expect(layout.height).toBeGreaterThan(250);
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
          await win.evaluate((w) => w.setContentSize(740, 770));
          await page.evaluate(() =>
            document.documentElement.style.setProperty('--ui-font-scale', '1.4'),
          );
          await expect(page.locator('.participant-empty-single')).toBeVisible();
          await scene('people');
          await capturePanelThemes(panel, 'qing-people-narrow');
          await page.evaluate(() =>
            document.documentElement.style.removeProperty('--ui-font-scale'),
          );
          await win.evaluate((w) => w.setContentSize(1420, 900));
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
