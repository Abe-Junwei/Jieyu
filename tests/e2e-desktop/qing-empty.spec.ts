import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { mkdirSync, renameSync } from 'node:fs';
import { capturePanelThemes } from './panel-theme-capture';
import { launch, stubFolderDialog } from './project-flow.fixtures';
import { createParticipantProject } from './participant-project';
import { projectInfoLayout, participantsEnabled } from './fieldwork-flags';
import { assetImportedName, assetImportNameField, assetImportSubmit } from './asset-flags';
import { dashboardEnabled } from './desktop-flags';

if (dashboardEnabled && projectInfoLayout) {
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
        const appearance = async (value: 'ink' | 'qing') => {
          await page.evaluate((next) => {
            localStorage.setItem('jieyu-desktop-appearance-v1', next);
            window.dispatchEvent(new CustomEvent('jieyu-preferences-restored'));
          }, value);
          await expect(page.locator('html[data-appearance="qing"]')).toHaveCount(
            value === 'qing' ? 1 : 0,
          );
        };
        const scene = async (name: string, scope = name) => {
          const art = panel.locator(`img[data-qing-empty="${name}"]:visible`);
          await expect(art).toBeVisible();
          await expect(art).toHaveAttribute('alt', '');
          await art.evaluate((img: HTMLImageElement) => img.decode());
          if (name === 'missing') {
            await expect(page.getByRole('dialog').locator('.qing-empty')).toHaveCount(0);
            await appearance('ink');
            await expect(art).toHaveCount(0);
            await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
            await capturePanelThemes(page.getByRole('dialog'), 'ink-missing');
            await appearance('qing');
            return;
          }
          const empty =
            name === 'backup'
              ? page.getByRole('dialog').locator('.qing-empty:visible')
              : panel.locator('.qing-empty:visible');
          const measure = () =>
            empty.evaluate((region) => {
              const box = region.getBoundingClientRect();
              const picture = region.querySelector('img')?.getBoundingClientRect();
              const title = region.querySelector('.qing-empty-title')!.getBoundingClientRect();
              const hint = region.querySelector('.qing-empty-hint');
              const actions = region.querySelector('.qing-empty-actions:not(:empty)');
              return {
                copy: region.textContent,
                center: getComputedStyle(region).textAlign,
                horizontal: picture
                  ? picture.left + picture.width / 2 - box.left - box.width / 2
                  : 0,
                vertical: title.top + title.height / 2 - box.top - box.height * 0.45,
                gap: picture ? title.top - picture.bottom : null,
                hint: hint && getComputedStyle(hint).paddingTop,
                actions: actions && getComputedStyle(actions).marginTop,
                overflow: region.scrollWidth - region.clientWidth,
                height: box.height,
              };
            });
          if (name === 'backup')
            await page.getByRole('dialog').evaluate(async (element) => {
              await Promise.allSettled(
                element.getAnimations().map((animation) => animation.finished),
              );
            });
          const layout = await measure();
          expect(Math.abs(layout.horizontal), name).toBeLessThan(1);
          expect(Math.abs(layout.vertical), JSON.stringify(layout)).toBeLessThan(2);
          expect(layout.gap).toBeCloseTo(12, 0);
          if (layout.hint) expect(layout.hint).toBe('6px');
          if (layout.actions) expect(layout.actions).toBe('20px');
          expect(layout.overflow).toBe(0);
          expect(layout.height).toBeGreaterThan(250);
          await appearance('ink');
          await expect(panel.locator('img[data-qing-empty]')).toHaveCount(0);
          const ink = await measure();
          expect(ink.copy).toBe(layout.copy);
          expect(ink.center).toBe('center');
          expect(ink.hint).toBe(layout.hint);
          expect(ink.actions).toBe(layout.actions);
          expect(ink.overflow).toBe(0);
          expect(Math.abs(ink.vertical), JSON.stringify(ink)).toBeLessThan(2);
          await capturePanelThemes(panel, 'ink-' + scope);
          await appearance('qing');
          await expect(art).toBeVisible();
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
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(page.getByRole('button', { name: /^(Settings|设置)$/ })).toBeFocused();
        const settings = page.getByRole('button', { name: /^(Settings|设置)$/ });
        const backup = page.getByRole('tab', { name: /^(Backups|备份)$/ });
        await go('/desktop-project?center=backups&from=project#notes');
        await expect(backup).toHaveAttribute('aria-selected', 'true');
        await expect.poll(() => page.evaluate(() => location.pathname + location.search + location.hash))
          .toBe('/?from=project#notes');
        const closeSettings = page.getByRole('dialog').getByRole('button', { name: /^(Close|关闭)$/ });
        await closeSettings.click();
        await expect(settings).toBeFocused();
        await settings.press('Enter');
        await expect(backup).toHaveAttribute('aria-selected', 'false');
        await backup.click();
        await expect(page.locator('.settings-backups')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(settings).toBeFocused();
        await expect(page.getByRole('button', { name: /^(Backup center|备份中心)$/ })).toHaveCount(0);
        await go('/?center=recycle');
        await scene('trash');
        await capturePanelThemes(panel, 'qing-trash');
        await go('/');
        await createParticipantProject(app, page, parent, zh);
        await scene('project');
        const createLabel = zh ? '新建文稿' : 'New transcript';
        await expect(page.getByRole('button', { name: createLabel, exact: true })).toBeVisible();
        await expect(panel.locator('.qing-empty-hint:visible')).toContainText(createLabel);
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
        await dialog.getByRole('textbox', { name: assetImportNameField }).fill('Sample');
        await dialog.getByRole('button', { name: assetImportSubmit }).click();
        const card = page.getByRole('button', {
          name: assetImportedName('Sample', '.png'),
          exact: true,
        });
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
        await scene('people', participantsEnabled ? 'people' : 'readonly');
        if (participantsEnabled) {
          await expect(
            page
              .locator('.participant-empty-detail')
              .getByRole('button', { name: zh ? '新建参与者' : 'New participant', exact: true }),
          ).toBeVisible();
          await capturePanelThemes(panel, 'qing-people');
          await win.evaluate((w) => w.setContentSize(740, 770));
          await page.evaluate(() =>
            document.documentElement.style.setProperty('--ui-font-scale', '1.4'),
          );
          await expect(page.locator('.participant-empty-single')).toBeVisible();
          await scene('people', 'people-narrow');
          await capturePanelThemes(panel, 'qing-people-narrow');
          await page
            .getByRole('button', { name: zh ? '新建参与者' : 'New participant', exact: true })
            .click();
          await page.locator('.participant-content [data-form-command=cancel]').click();
          await page.evaluate(() =>
            document.documentElement.style.removeProperty('--ui-font-scale'),
          );
          await win.evaluate((w) => w.setContentSize(1420, 900));
        } else {
          await expect(
            page.getByRole('button', { name: zh ? '新建参与者' : 'New participant', exact: true }),
          ).toHaveCount(0);
          await capturePanelThemes(panel, 'qing-readonly');
        }
        await go('/lexicon');
        await scene('dictionary');
        await capturePanelThemes(panel, 'qing-dictionary');
        await go('/annotation');
        await scene('transcript', 'annotation');
        await capturePanelThemes(panel, 'qing-annotation');
        await go('/analysis');
        await expect(
          page.getByRole('heading', { name: zh ? '分析' : 'Analysis', exact: true }).first(),
        ).toBeVisible();
        await scene('transcript', 'analysis');
        await capturePanelThemes(panel, 'qing-analysis');
        await go('/corpus');
        await expect(panel.locator('[data-qing-empty="search"]')).toHaveCount(0);
        await page.getByRole('button', { name: zh ? '查询语料' : 'Search corpus' }).click();
        await scene('search', 'query');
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
        await scene('transcript', 'transcription');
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
