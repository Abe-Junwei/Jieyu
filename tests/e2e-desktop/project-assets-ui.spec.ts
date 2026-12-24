import { silentVideo } from './video-flags';
import { capturePanelThemes } from './panel-theme-capture';
import { fieldwork } from './fieldwork-flags';
import type { MetadataSnapshot } from '../../src/db/desktop/metadataSnapshot';
import { randomUUID, createHash } from 'node:crypto';
import { test, expect, type Locator } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  desktopCall,
} from './project-flow.fixtures';
import type { AssetSnapshot } from '../../src/db/desktop/projectAssets';

// Keep the default audit captures and opt into both palettes for filename reviews.
async function captureFilenamePanel(panel: Locator, scope: string) {
  if (process.env.JIEYU_PANEL_THEME_AUDIT !== '1') return;
  const root = panel.page().locator('html');
  const previous = await root.getAttribute('data-appearance');
  const setAppearance = (value: string | null) =>
    root.evaluate((node, next) => {
      if (next === null) node.removeAttribute('data-appearance');
      else node.setAttribute('data-appearance', next);
    }, value);
  try {
    for (const palette of ['qing', 'ink']) {
      const key = scope + '-' + palette;
      if (!process.env.JIEYU_PANEL_THEME_SCOPE?.split(',').includes(key)) continue;
      await setAppearance(palette === 'qing' ? 'qing' : null);
      const input = panel.getByRole('textbox', {
        name: /^(File name \(required\)|文件名（必填）)$/,
      });
      await expect(input).toBeVisible();
      expect(
        await input.evaluate((node) => {
          const dialog = node.closest('[role="dialog"]')!;
          return (
            node.getBoundingClientRect().left -
            dialog.getBoundingClientRect().left -
            dialog.clientLeft
          );
        }),
      ).toBe(24);
      await expect(panel.locator('.creation-dialog-footer')).toHaveCSS('border-top-width', '1px');
      await capturePanelThemes(panel, key);
    }
  } finally {
    await setAppearance(previous);
  }
}

// Two seconds of generated VP8 frames, 64 × 36, with no audio track.
const silentVideoFixture = Buffer.from(
  'GkXfo59ChoEBQveBAULygQRC84EIQoKEd2VibUKHgQJChYECGFOAZwEAAAAAAALjEU2bdLpNu4tTq4QVSalmU6yBoU27i1OrhBZUrmtTrIHWTbuMU6uEElTDZ1OsggEyTbuMU6uEHFO7a1OsggLN7AEAAAAAAABZAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAVSalmsCrXsYMPQkBNgIxMYXZmNjMuMS4xMDJXQYxMYXZmNjMuMS4xMDJEiYhAn0AAAAAAABZUrmvXrgEAAAAAAABO14EBc8WIJI0JzkZ2rWWcgQAitZyDdW5kiIEAhoVWX1ZQOIOBASPjg4QL68IA4JCwgUC6gSSagQJVsIRVuYEBVe6BAOwBAAAAAAAAAgAAElTDZ/pzc59jwIBnyJlFo4dFTkNPREVSRIeMTGF2ZjYzLjEuMTAyc3PVY8CLY8WIJI0JzkZ2rWVnyKBFo4dFTkNPREVSRIeTTGF2YzYzLjEuMTAyIGxpYnZweGfIoUWjiERVUkFUSU9ORIeTMDA6MDA6MDIuMDAwMDAwMDAwAB9DtnVBFueBAKO6gQAAgNACAJ0BKkAAJAAARwiFhYiFhIgCAgJ08ma4vPMx5vpA/v6UgH/v2l//ftL/+/aX+vawwmB2AKOWgQDIANEBAAcQ7AAYABhYL/QACIwAAKOWgQGQANEBAAcQ7AAYABhYL/QACIwAAKOWgQJYANEBAAcQ7AAYABhYL/QACIwAAKOWgQMgANEBAAcQ7AAYABhYL/QACIwAAKOWgQPoANEBAAcQ7AAYABhYL/QACIwAAKOWgQSwANEBAAcQ7AAYABhYL/QACIwAAKOVgQV4ALEBAAcQEBRgAGFgv9AAIjAAo5aBBkAA0QEABxDsABgAGFgv9AAIjAAAo5aBBwgA0QEABxDsABgAGFgv9AAIjAAAHFO7a5G7j7OBALeK94EB8YIBsfCBAw==',
  'base64',
);

for (const locale of ['en-US', 'zh-CN'] as const)
  test(`1d2 asset library UI import duplicate edit preview and reopen ${locale}`, async () => {
    test.skip(
      process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED !== '1' ||
        ['0', 'false'].includes(
          process.env.VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED?.trim().toLowerCase() ?? '',
        ),
      'Requires the project home harness and the asset UI',
    );
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('project seed missing');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-assets-ui-flow-')),
      folder = join(root, 'project'),
      profile = join(root, 'profile'),
      source = join(root, `${'a'.repeat(196)}.png`);
    cpSync(seed, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
    let app = await launch('assets-ui', profile, undefined, undefined, locale);
    try {
      let page = await app.firstWindow();
      const syntheticImage = await page.evaluate(() => {
        const canvas = document.createElement('canvas');
        canvas.width = 512;
        canvas.height = 256;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('fixture canvas unavailable');
        context.fillStyle = '#eeeeee';
        context.fillRect(0, 0, 512, 256);
        context.fillStyle = '#111111';
        context.fillRect(0, 0, 256, 128);
        context.fillStyle = '#777777';
        context.fillRect(256, 0, 256, 128);
        context.fillStyle = '#111111';
        context.font = '24px sans-serif';
        context.fillText('Synthetic preview fixture', 28, 200);
        return canvas.toDataURL('image/png').split(',')[1]!;
      });
      writeFileSync(source, Buffer.from(syntheticImage, 'base64'));
      const dismissNotices = async () => {
        // Toasts may expire while Playwright waits for a moving close button.
        await page.locator('.transcription-toast-close').evaluateAll((buttons) => {
          for (const button of buttons) (button as HTMLButtonElement).click();
        });
        await expect(page.locator('.transcription-toast-close')).toHaveCount(0);
      };

      await page.setViewportSize({ width: 1280, height: 800 });
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…)$/ })
        .click();
      const sessionId = await chosenSessionId(app);
      const assetsTab = page.getByRole('tab', { name: /^(Project materials|项目资料)$/ });
      const failCatalogRead = async () => {
        await app.evaluate((main) => {
          type Handler = (...args: unknown[]) => Promise<unknown>;
          const { ipcMain } = main as unknown as {
            ipcMain: { _invokeHandlers: Map<string, Handler> };
          };
          const calls = ipcMain._invokeHandlers;
          const original = calls.get('desktop:call')!;
          const gate = new Promise<void>((resolve) => {
            (globalThis as { releaseCatalog?: () => void }).releaseCatalog = resolve;
          });
          calls.set('desktop:call', async (...args) => {
            if (!args.includes('assets.catalog')) return original(...args);
            calls.set('desktop:call', original);
            await gate;
            throw new Error('test interrupted catalog read');
          });
        });
      };
      const verifyRetry = async (cached: boolean) => {
        const panel = page.locator('#dashboard-assets');
        const state = panel.locator('.desktop-collection-state');
        try {
          await expect(state).toHaveText(/Reading project|Loading project|正在读取项目/);
          if (!cached)
            await capturePanelThemes(page.locator('.desktop-dashboard'), 'assets-loading');
        } finally {
          await app.evaluate(() => {
            const fixture = globalThis as { releaseCatalog?: () => void };
            fixture.releaseCatalog?.();
            delete fixture.releaseCatalog;
          });
        }
        const error = state.getByRole('alert');
        await expect(error).toBeVisible();
        if (cached) {
          await expect(panel.locator('.desktop-asset-item').first()).toBeVisible();
          await capturePanelThemes(page.locator('.desktop-dashboard'), 'assets-refresh-error');
        } else {
          await expect(panel.locator('.desktop-asset-item')).toHaveCount(0);
          await capturePanelThemes(page.locator('.desktop-dashboard'), 'assets-load-error');
        }
        const retry = state.getByRole('button', { name: /^(Retry|重试)$/ });
        await expect(retry).toHaveClass(/panel-button--subtle/);
        await retry.press('Enter');
        await expect(state).toHaveCount(0);
        await expect(panel.locator('.desktop-asset-item').first()).toBeVisible();
      };
      if (process.env.JIEYU_PANEL_THEME_AUDIT === '1') await failCatalogRead();
      // The tabs mount while the dashboard is still inert during a project switch.
      await expect(page.locator('.desktop-dashboard')).toHaveAttribute('aria-busy', 'false');
      await page.getByRole('tab', { name: /^(Transcripts|转写稿)$/ }).press('ArrowRight');
      await expect(assetsTab).toBeFocused();
      await expect(assetsTab).toHaveAttribute('aria-selected', 'true');
      await capturePanelThemes(page.locator('.dashboard-tabs'), 'dashboard-tabs', {
        target: assetsTab,
        inset: true,
      });
      if (process.env.JIEYU_PANEL_THEME_AUDIT === '1') await verifyRetry(false);
      const initial = await desktopCall<AssetSnapshot['asset'][]>(
        page,
        sessionId,
        'assets.list',
        {},
      );
      await expect(page.locator('.desktop-asset-item')).toHaveCount(initial.length);
      const recording = initial.find((asset) => asset.media_id !== null)!;
      const recordingTitle = page.getByRole('button', {
        name: recording.display_name,
        exact: true,
      });
      await recordingTitle.press('Space');
      await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1500 });
      await recordingTitle.press('Shift+F10');
      await expect(page.getByRole('menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(recordingTitle).toBeFocused();
      await recordingTitle.press('Enter');
      const audioPreview = page.getByRole('dialog', { name: /^(Audio preview|录音预览)$/ });
      await capturePanelThemes(audioPreview, 'asset-audio-preview');
      await expect(audioPreview.locator('audio')).toBeVisible();
      await expect
        .poll(() =>
          audioPreview
            .locator('audio')
            .evaluate((audio: HTMLAudioElement) => audio.readyState >= 1 && audio.duration > 0),
        )
        .toBe(true);
      await audioPreview.locator('audio').evaluate((audio: HTMLAudioElement) => {
        audio.muted = true;
      });
      await audioPreview.locator('audio').click({ position: { x: 25, y: 27 } });
      await expect
        .poll(() =>
          audioPreview.locator('audio').evaluate((audio: HTMLAudioElement) => !audio.paused),
        )
        .toBe(true);
      await audioPreview.locator('audio').evaluate((audio: HTMLAudioElement) => audio.pause());
      await page.screenshot({
        path: `/tmp/jieyu-assets-${locale}-audio.png`,
        animations: 'disabled',
      });
      await audioPreview
        .getByRole('button', { name: /^(Close|关闭)$/ })
        .last()
        .click();

      const importButton = page.getByRole('button', { name: /^(Import asset|导入资料)$/ });
      const saveImport =
        process.env.VITE_DESKTOP_ASSET_IMPORT_FIELDS_ENABLED === '1'
          ? /^(Save as project asset|保存为项目资料)$/
          : /^(Import asset|导入资料)$/;
      if (process.env.JIEYU_PANEL_THEME_AUDIT === '1') {
        await app.evaluate((main) => {
          const dialog = (main as unknown as { dialog: { showOpenDialog: () => Promise<unknown> } })
            .dialog;
          dialog.showOpenDialog = () =>
            new Promise((resolve) => {
              (
                globalThis as unknown as { finishAuditFilePicker: () => void }
              ).finishAuditFilePicker = () => resolve({ canceled: true, filePaths: [] });
            });
        });
        await importButton.click();
        await capturePanelThemes(
          page.getByRole('dialog', { name: /^(Import project asset|导入项目资料)$/ }),
          'asset-checking',
        );
        await app.evaluate(() => {
          (globalThis as unknown as { finishAuditFilePicker: () => void }).finishAuditFilePicker();
        });
      } else {
        await stubFolderDialog(app, null);
        await importButton.click();
      }
      await expect(importButton).toBeEnabled();
      await expect(importButton).toBeFocused();
      const importFile = async () => {
        await dismissNotices();
        await stubFolderDialog(app, source);
        await page.getByRole('button', { name: /^(Import asset|导入资料)$/ }).click();
        return page.getByRole('dialog', { name: /^(Import project asset|导入项目资料)$/ });
      };
      await page.setViewportSize({ width: 720, height: 640 });
      await page.evaluate(() =>
        document.documentElement.style.setProperty('--ui-font-scale', '1.4'),
      );
      let dialog = await importFile();
      const horizontalOverflow = await dialog
        .locator('.creation-dialog-body')
        .evaluate((body) => body.scrollWidth - body.clientWidth);
      await page.screenshot({
        path: test.info().outputPath(`${locale}-long-name-import.png`),
        animations: 'disabled',
      });
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.evaluate(() => document.documentElement.style.removeProperty('--ui-font-scale'));
      await capturePanelThemes(dialog, 'asset-import-fields');
      await dialog
        .getByRole('textbox', { name: /^(File name \(required\)|文件名（必填）)$/ })
        .fill('Synthetic plate');
      if (process.env.VITE_DESKTOP_ASSET_IMPORT_FIELDS_ENABLED === '1') {
        await dialog.getByText(/^(Basic information|基本信息)$/).click();
        await dialog.getByText(/^(License and access|许可与访问)$/).click();
      }
      await dialog
        .getByRole('textbox', { name: /^(Source \(optional\)|来源（可选）)$/ })
        .fill('Synthetic field visit');
      await dialog
        .getByRole('textbox', { name: /^(License \(optional\)|许可（可选）)$/ })
        .fill('Research example');
      await dialog.getByRole('button', { name: saveImport }).click();
      await expect(dialog).toHaveCount(0);
      expect(horizontalOverflow).toBe(0);
      await expect(
        page.getByRole('button', { name: 'Synthetic plate', exact: true }),
      ).toBeVisible();
      await dismissNotices();
      await page.screenshot({
        path: `/tmp/jieyu-assets-${locale}-cards.png`,
        animations: 'disabled',
      });
      const original = (
        await desktopCall<AssetSnapshot['asset'][]>(page, sessionId, 'assets.list', {})
      ).find((asset) => asset.display_name === 'Synthetic plate')!;
      expect(original.source_text).toBe('Synthetic field visit');
      expect(original.access_text).toBeNull();
      dialog = await importFile();
      if (process.env.VITE_DESKTOP_ASSET_IMPORT_FIELDS_ENABLED === '1') {
        await expect(
          dialog.getByRole('radio', { name: /^(Reuse existing asset|复用已有资料)/ }),
        ).not.toBeChecked();
        await expect(dialog.getByRole('button', { name: saveImport })).toBeDisabled();
        await dialog.getByRole('radio', { name: /^(Reuse existing asset|复用已有资料)/ }).check();
      } else
        await expect(
          dialog.getByRole('radio', { name: /^(Reuse existing asset|复用已有资料)/ }),
        ).toBeChecked();
      await dialog.getByRole('button', { name: saveImport }).click();
      await expect(dialog).toHaveCount(0);
      expect(
        await desktopCall<AssetSnapshot['asset'][]>(page, sessionId, 'assets.list', {}),
      ).toHaveLength(initial.length + 1);
      await expect(
        page.getByText(
          /^(Reused the existing asset and kept its information\.|已复用已有资料，保留原有信息。)$/,
        ),
      ).toBeVisible();
      expect(
        (await desktopCall<AssetSnapshot>(page, sessionId, 'assets.get', { assetId: original.id }))
          .asset,
      ).toEqual(original);

      dialog = await importFile();
      await dialog
        .getByRole('radio', { name: /^(Create an independent asset record|建立独立资料记录)$/ })
        .check();
      await dialog
        .getByRole('textbox', { name: /^(File name \(required\)|文件名（必填）)$/ })
        .fill('Independent provenance');
      await dialog.getByRole('button', { name: saveImport }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.locator('.desktop-asset-item')).toHaveCount(initial.length + 2);
      const listView = page.getByRole('button', { name: /^(List|列表)$/ });
      await listView.hover();
      await expect(listView).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await capturePanelThemes(page.locator('.dashboard-toolbar'), 'asset-toolbar');
      const assetCard = page.locator('.desktop-asset-item').first();
      await assetCard.click({ position: { x: 4, y: 4 } });
      await expect(assetCard).toBeFocused();
      const entryMenu = assetCard.locator('.dashboard-entry-menu');
      const tip = page
        .locator('.jieyu-icon-tip')
        .filter({ hasText: /^(Project actions|项目操作)$/ });
      // Re-enter from the focused card if the native pointer left during the hover delay.
      await expect(async () => {
        await assetCard.hover({ position: { x: 4, y: 4 } });
        await entryMenu.hover();
        await expect(entryMenu).toHaveCSS('opacity', '1');
        await expect(tip).toBeVisible({ timeout: 2500 });
      }).toPass({ timeout: 10000 });
      await expect(assetCard).toBeFocused();
      await expect(assetCard).toHaveCSS('box-shadow', 'none');
      await capturePanelThemes(assetCard, 'asset-card-actions');
      await entryMenu.press('Enter');
      const actions = page.getByRole('menu');
      await expect(actions.getByRole('menuitem').nth(3)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(entryMenu).toBeFocused();
      const filter = page.getByRole('combobox', { name: /^(Asset type|资料类型)$/ });
      await filter.selectOption('image');
      await expect(page.locator('.desktop-asset-item')).toHaveCount(2);
      const sort = page.getByRole('button', { name: /^(Sort,|排序，)/ });
      await sort.press('Enter');
      await capturePanelThemes(page.getByRole('menu'), 'asset-sort-menu');
      await page.keyboard.press('Escape');
      await expect(sort).toBeFocused();
      await sort.click();
      await page.getByRole('menuitemradio', { name: /^(Name|名称)$/ }).click();
      await sort.click();
      await page.getByRole('menuitemradio', { name: /^(Ascending|升序)$/ }).click();
      await expect(page.locator('.desktop-asset-item .dashboard-item-title')).toHaveText([
        'Independent provenance',
        'Synthetic plate',
      ]);
      await page.getByRole('button', { name: /^(List|列表)$/ }).click();
      await expect(page.locator('.desktop-asset-items').first()).toHaveAttribute(
        'data-view',
        'list',
      );
      await expect(page.locator('.desktop-asset-item .dashboard-item-title')).toHaveText([
        'Independent provenance',
        'Synthetic plate',
      ]);
      await filter.selectOption('');
      await page.getByRole('tab', { name: /^(Transcripts|转写稿)$/ }).click();
      await expect(
        page.getByRole('button', {
          name: /^(Sort, Recent activity: Descending|排序，最近活动：降序)$/,
        }),
      ).toBeVisible();
      if (process.env.JIEYU_PANEL_THEME_AUDIT === '1') await failCatalogRead();
      await assetsTab.click();
      if (process.env.JIEYU_PANEL_THEME_AUDIT === '1') await verifyRetry(true);
      await expect(
        page.getByRole('button', { name: /^(Sort, Name: Ascending|排序，名称：升序)$/ }),
      ).toBeVisible();
      const search = page.getByRole('textbox', { name: /^(Search file names|搜索文件名)$/ });
      await search.fill('no-such-material-072');
      await expect(
        page
          .locator('#dashboard-assets')
          .getByRole('status')
          .getByRole('heading', {
            name: /^(No matching project materials|没有匹配的项目资料)$/,
          }),
      ).toBeVisible();
      await capturePanelThemes(page.locator('.desktop-dashboard'), 'asset-no-results');
      await search.press('Escape');
      await expect(search).toHaveValue('');
      await search.dispatchEvent('compositionstart');
      await search.fill('Synthetic plate');
      await expect(page.locator('.desktop-asset-item')).toHaveCount(initial.length + 2);
      await search.dispatchEvent('compositionend', { data: 'Synthetic plate' });
      await expect(page.locator('.desktop-asset-item')).toHaveCount(1);
      await page.evaluate(() => {
        window.addEventListener(
          'keydown',
          (event) => {
            if (event.key === 'Escape') {
              (window as Window & { __escapeIsComposing?: boolean }).__escapeIsComposing =
                event.isComposing;
            }
          },
          { capture: true, once: true },
        );
      });
      await search.press('Escape');
      const composingAtEscape = await page.evaluate(
        () => (window as Window & { __escapeIsComposing?: boolean }).__escapeIsComposing ?? false,
      );
      if (composingAtEscape) await search.press('Escape');
      await expect(page.locator('.desktop-asset-item')).toHaveCount(initial.length + 2);
      await page.getByRole('button', { name: 'Synthetic plate', exact: true }).click();
      const preview = page.getByRole('dialog', { name: /^(Image preview|图片预览)$/ });
      await capturePanelThemes(preview, 'asset-image-preview');
      await expect(preview.getByRole('img')).toBeVisible();
      expect(
        await preview
          .getByRole('img')
          .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth === 512),
      ).toBe(true);
      await dismissNotices();
      await page.screenshot({
        path: `/tmp/jieyu-assets-${locale}-preview.png`,
        animations: 'disabled',
      });
      await preview.getByRole('button', { name: /^(Asset information|资料信息)$/ }).click();
      const info = page.getByRole('dialog', { name: /^(Asset information|资料信息)$/ });
      await capturePanelThemes(info, 'asset-information');
      await captureFilenamePanel(info, 'asset-information');
      await info
        .getByRole('textbox', { name: /^(File name \(required\)|文件名（必填）)$/ })
        .fill('Reviewed plate');
      if (fieldwork) {
        const access = info.locator('#asset-accessText');
        await expect(access).toBeHidden();
        await access.locator('xpath=ancestor::details').locator('summary').press('Enter');
        await expect(access).toBeVisible();
        await expect(info.locator('#asset-licenseText')).toHaveValue('Research example');
      }
      await info
        .getByRole('textbox', { name: /^(Access restriction \(optional\)|访问限制（可选）)$/ })
        .fill('Project only');
      await info.getByRole('button', { name: /^(Save|保存)$/ }).click();
      await expect(info).toHaveCount(0);
      await expect(page.getByRole('button', { name: 'Reviewed plate', exact: true })).toBeVisible();
      await page.setViewportSize({ width: 960, height: 720 });
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'dark';
      });
      await page.getByRole('button', { name: /^(Grid|网格)$/ }).click();
      await dismissNotices();
      await page.screenshot({
        path: `/tmp/jieyu-assets-${locale}-dark.png`,
        animations: 'disabled',
      });
      await page.setViewportSize({ width: 720, height: 640 });
      await page.evaluate(() =>
        document.documentElement.style.setProperty('--ui-font-scale', '1.4'),
      );
      await page.getByRole('button', { name: 'Reviewed plate', exact: true }).click();
      await page
        .getByRole('dialog', { name: /^(Image preview|图片预览)$/ })
        .getByRole('button', { name: /^(Asset information|资料信息)$/ })
        .click();
      await expect(info).toBeVisible();
      if (fieldwork) {
        await expect(info.locator('#asset-accessText')).toBeVisible();
        await expect(info.locator('#asset-accessText')).toHaveValue('Project only');
      }
      const bounds = await info.boundingBox();
      expect(bounds!.height).toBeLessThanOrEqual(640 * 0.85 + 1);
      await expect(
        info.getByRole('textbox', { name: /^(File name \(required\)|文件名（必填）)$/ }),
      ).toHaveValue('Reviewed plate');
      await expect
        .poll(() =>
          info.locator('.dialog-body').evaluate((body) => body.scrollHeight > body.clientHeight),
        )
        .toBe(true);
      const footer = await info.locator('.dialog-footer').boundingBox();
      expect(footer!.y + footer!.height).toBeLessThanOrEqual(640);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
        true,
      );
      await dismissNotices();
      await page.screenshot({
        path: `/tmp/jieyu-assets-${locale}-narrow-140.png`,
        animations: 'disabled',
      });
      await info.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
      await expect(info).toHaveCount(0);
      await app.close();
      app = await launch('assets-ui-reopen', profile, undefined, undefined, locale);
      page = await app.firstWindow();
      await page.getByRole('tab', { name: /^(Project materials|项目资料)$/ }).click();
      await expect(page.getByRole('button', { name: 'Reviewed plate', exact: true })).toBeVisible();
      const sessionAfter = await page.evaluate(async () => {
        const host = (
          window as unknown as {
            jieyuDesktop: { restoreStartupProject(): Promise<{ sessionId?: string }> };
          }
        ).jieyuDesktop;
        const result = await host.restoreStartupProject();
        if (!result.sessionId) throw new Error('missing reopened session');
        return result.sessionId;
      });
      const readback = await desktopCall<AssetSnapshot>(page, sessionAfter, 'assets.get', {
        assetId: original.id,
      });
      expect(readback.asset).toMatchObject({
        display_name: 'Reviewed plate',
        source_text: 'Synthetic field visit',
        license_text: 'Research example',
        access_text: 'Project only',
      });
      const note = join(root, 'synthetic.txt');
      writeFileSync(note, 'Synthetic document content');
      await stubFolderDialog(app, note);
      await page.getByRole('button', { name: /^(Import asset|导入资料)$/ }).click();
      const documentImport = page.getByRole('dialog', {
        name: /^(Import project asset|导入项目资料)$/,
      });
      await capturePanelThemes(documentImport, 'asset-document-import');
      await captureFilenamePanel(documentImport, 'asset-document-import');
      await documentImport
        .getByRole('textbox', { name: /^(File name \(required\)|文件名（必填）)$/ })
        .fill('Synthetic document');
      await documentImport.getByRole('button', { name: saveImport }).click();
      await expect(documentImport).toHaveCount(0);
      await page.getByRole('button', { name: 'Synthetic document', exact: true }).click();
      const documentPreview = page.getByRole('dialog', { name: /^(Preview asset|预览资料)$/ });
      await capturePanelThemes(documentPreview, 'asset-document-preview');
      if (fieldwork) {
        await documentPreview
          .getByRole('button', { name: /^(Asset information|资料信息)$/ })
          .click();
        const otherInfo = page.getByRole('dialog', { name: /^(Asset information|资料信息)$/ });
        const otherAccess = otherInfo.locator('#asset-accessText');
        await expect(otherAccess).toBeVisible();
        await expect(otherAccess).toHaveValue('');
        await expect(otherInfo.locator('#asset-description')).toBeHidden();
        await otherInfo.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
        await expect(otherInfo).toHaveCount(0);
        await page.getByRole('button', { name: 'Synthetic document', exact: true }).click();
      }
      await expect(
        documentPreview.getByText(
          /^(This file type has no embedded preview\.|此文件类型不支持内嵌预览)/,
        ),
      ).toBeVisible();
      await expect(documentPreview.locator('img, audio, iframe, embed')).toHaveCount(0);
      await documentPreview
        .getByRole('button', { name: /^(Close|关闭)$/ })
        .last()
        .click();
      const documentAsset = (
        await desktopCall<AssetSnapshot['asset'][]>(page, sessionAfter, 'assets.list', {
          query: 'Synthetic document',
        })
      )[0]!;
      const managed = join(
        folder,
        'attachments',
        'objects',
        createHash('sha256').update('Synthetic document content').digest('hex'),
      );
      rmSync(managed);
      await page.getByRole('button', { name: 'Synthetic document', exact: true }).click();
      await stubFolderDialog(app, note);
      await documentPreview
        .getByRole('button', { name: /^(Reconnect original file|重连原内容文件)$/ })
        .click();
      const reconnect = page.getByRole('dialog', {
        name: /^(Reconnect original file|重连原内容文件)$/,
      });
      await capturePanelThemes(reconnect, 'asset-reconnect');
      await expect(reconnect.locator('.transcription-toast')).toHaveCount(0);
      await expect(reconnect.getByText('Synthetic document', { exact: true })).toBeVisible();
      await dismissNotices();
      await page.screenshot({
        path: test.info().outputPath(`${locale}-reconnect.png`),
        animations: 'disabled',
      });
      await reconnect
        .getByRole('button', { name: /^(Reconnect original file|重连原内容文件)$/ })
        .click();
      await expect(reconnect).toHaveCount(0);
      expect(readFileSync(managed, 'utf8')).toBe('Synthetic document content');
      const documentCard = () =>
        page
          .locator('.desktop-asset-item')
          .filter({ has: page.getByRole('button', { name: 'Synthetic document', exact: true }) });
      const menu = async (name: RegExp) => {
        await dismissNotices();
        await page.mouse.move(0, 0);
        const actions = documentCard().getByRole('button', {
          name: /^(Asset actions:|资料操作：)/,
        });
        await expect(actions).toHaveCSS('opacity', '1');
        await actions.click();
        await page.getByRole('menuitem', { name }).click();
      };
      if (process.env.JIEYU_PANEL_THEME_AUDIT === '1') {
        await menu(/^(Usage locations|使用位置)$/);
        const uses = page.getByRole('dialog', { name: /^(Usage locations|使用位置)$/ });
        await expect(uses.getByTestId('asset-use-total')).toBeVisible();
        await capturePanelThemes(uses, 'asset-usage-locations');
        await uses
          .getByRole('button', { name: /^(Close|关闭)$/ })
          .last()
          .click();
      }
      await menu(/^(Move to deleted|移入已删除)$/);
      const deletion = page.getByRole('dialog', { name: /^(Move to deleted|移入已删除)$/ });
      await capturePanelThemes(deletion, 'asset-delete');
      await expect(deletion.getByText('Synthetic document', { exact: true })).toBeVisible();
      await dismissNotices();
      await page.screenshot({
        path: test.info().outputPath(`${locale}-delete.png`),
        animations: 'disabled',
      });
      await deletion.getByRole('button', { name: /^(Move to deleted|移入已删除)$/ }).click();
      await expect(deletion).toHaveCount(0);
      await expect(documentCard()).toHaveCount(0);
      // Reopening can restore the narrow window used for the 140% layout check.
      // Use the docked project pane for the recycle-bin round trip.
      await page.setViewportSize({ width: 1280, height: 800 });
      const paneToggle = page.locator('.app-left-rail-pane-toggle');
      if ((await paneToggle.getAttribute('aria-expanded')) === 'false') await paneToggle.click();
      await expect(paneToggle).toHaveAttribute('aria-expanded', 'true');
      const projects = page.locator('.dashboard-projects');
      await expect(projects).toHaveAttribute('aria-busy', 'false');
      const recycle = projects.getByRole('button', { name: /^(Recycle bin|回收站)$/, exact: true });
      await expect(recycle).toBeVisible();
      // The trailing actions move while the pane grows, even after aria-expanded changes.
      await projects.evaluate(async (node) => {
        const pane = node.closest('.app-side-pane')!;
        await Promise.allSettled(pane.getAnimations().map((animation) => animation.finished));
      });
      if (locale === 'zh-CN') {
        await recycle.focus();
        await expect(recycle).toBeFocused();
        await recycle.press('Enter');
      } else {
        await recycle.click();
      }
      const restoreLabel = /^(Restore…|恢复…)$/;
      const center = page.locator('.desktop-project-center');
      await expect(center).toBeVisible();
      const deletedDocument = center
        .locator('.project-center-item')
        .filter({ hasText: 'Synthetic document' });
      await deletedDocument.hover();
      await deletedDocument.getByRole('button', { name: restoreLabel }).click();
      await page.getByRole('dialog').getByRole('button', { name: restoreLabel }).click();
      await page.getByRole('button', { name: /^(Back to project|返回项目)$/ }).click();
      await page.getByRole('tab', { name: /^(Project materials|项目资料)$/ }).click();
      await expect(documentCard()).toBeVisible();
      expect(
        (
          await desktopCall<AssetSnapshot>(page, sessionAfter, 'assets.get', {
            assetId: documentAsset.id,
          })
        ).asset,
      ).toMatchObject({ deleted_at: null, updated_at: documentAsset.updated_at });
      if (process.env.JIEYU_PANEL_THEME_AUDIT === '1') {
        await desktopCall(page, sessionAfter, 'lexicon.saveEntry', {
          id: 'asset-audit-entry',
          entry: { headword: 'Synthetic asset entry', senses: [] },
        });
        const read = page.locator('.desktop-project-read');
        await page.locator('a[href^="/analysis"]').click();
        await expect(read.locator('h1')).toHaveText(/^(Analysis|分析)$/);
        await expect(read.locator('[aria-current=true]')).toBeVisible();
        await read.locator('.desktop-project-read-units button').first().click();
        await expect(read.locator('[aria-pressed=true]').first()).toBeVisible();
        await capturePanelThemes(read, 'analysis-header');
        await page.locator('a[href^="/annotation"]').click();
        await expect(read.locator('h1')).toHaveText(/^(Annotation workspace|标注工作台)$/);
        await expect(read.locator('[aria-current=true]')).toBeVisible();
        await read.locator('.desktop-project-read-units button').first().click();
        await expect(read.locator('[aria-pressed=true]').first()).toBeVisible();
        await capturePanelThemes(read, 'annotation-header');
        await page.getByRole('link', { name: /^(Lexicon|词典)$/ }).click();
        await expect(read.getByRole('button', { name: 'Synthetic asset entry' })).toBeVisible();
        await capturePanelThemes(read, 'lexicon-header');
        await page.getByRole('button', { name: 'Synthetic asset entry', exact: true }).click();
        await page.getByRole('button', { name: /^(Select existing asset|选择已有资料)$/ }).click();
        const picker = page.getByRole('dialog');
        const query = picker.locator('#object-asset-search');
        await query.fill('no-such-material-072');
        await expect(picker.getByRole('status')).toHaveText(
          /No matching project materials|没有匹配的项目资料/,
        );
        await capturePanelThemes(picker, 'lexicon-asset-no-results');
        await query.clear();
        await picker.getByRole('radio', { name: 'Synthetic document', exact: true }).check();
        await capturePanelThemes(picker, 'lexicon-asset-picker');
        const createAssociation = /^(Create association|建立关联)$/;
        await picker.getByRole('button', { name: createAssociation }).click();
        const association = page.getByRole('dialog', { name: /^(Associate asset|关联资料)$/ });
        await capturePanelThemes(association, 'lexicon-asset-association');
        await association.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
        await expect(association).toHaveCount(0);
        const discard = page.getByRole('button', { name: /^(Discard changes|丢弃修改)$/ });
        await expect(discard).toHaveCount(0);
        await expect(
          page.getByRole('button', { name: /^(Select existing asset|选择已有资料)$/ }),
        ).toBeFocused();
        await read.locator('input[type=file]').setInputFiles({
          name: 'lexicon-audit.txt',
          mimeType: 'text/plain',
          buffer: Buffer.from('Synthetic lexical attachment'),
        });
        const removeAttachment = read.getByRole('button', {
          name: /^(Remove attachment|移除附件)$/,
        });
        await expect(removeAttachment).toBeVisible();
        await capturePanelThemes(read, 'lexicon-attachment');
        await removeAttachment.click();
        await page.getByRole('button', { name: /^(Confirm removal|确认解除)$/ }).click();
        await expect(removeAttachment).toHaveCount(0);
        // Exit explicitly so the
        // audit can tear down even if a hidden native window delays app.quit().
        await app.evaluate((main) => {
          const electron = main as unknown as { app: { exit(code: number): void } };
          setTimeout(() => electron.app.exit(0), 50);
        });
      }
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

test('project assets filters and plays an imported silent video after reopening', async () => {
  test.skip(
    process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED !== '1',
    'requires the project home harness',
  );
  const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  if (!seed) throw new Error('project seed missing');
  const root = mkdtempSync(join(tmpdir(), 'jieyu-video-preview-'));
  const folder = join(root, 'project');
  const profile = join(root, 'profile');
  const source = join(root, 'Silent field clip.webm');
  cpSync(seed, folder, { recursive: true });
  rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
  writeFileSync(source, silentVideoFixture);
  let app = await launch('video-preview', profile);
  async function open() {
    const page = await app.firstWindow();
    await stubFolderDialog(app, folder);
    await rememberChosenSession(app);
    await page.getByRole('button', { name: /^(Open project…|Open folder)$/ }).click();
    await chosenSessionId(app);
    await page.getByRole('tab', { name: 'Project materials', exact: true }).click();
    return page;
  }
  try {
    const page = await open();
    await stubFolderDialog(app, source);
    await page.getByRole('button', { name: 'Import asset', exact: true }).click();
    const importer = page.getByRole('dialog', { name: 'Import project asset' });
    await importer.getByRole('button', { name: 'Import asset', exact: true }).click();
    await expect(importer).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Silent field clip.webm', exact: true }),
    ).toBeVisible();
    let chosen = '',
      original = '';
    if (fieldwork) {
      const session = await chosenSessionId(app);
      const { id } = await desktopCall<{ id: string }>(page, session, 'project.get', {});
      const current = await desktopCall<MetadataSnapshot>(page, session, 'project.metadata.get', {
        id,
      });
      const draftId = randomUUID();
      const result = await desktopCall<MetadataSnapshot>(page, session, 'project.metadata.update', {
        id,
        expectedRevision: current.revision,
        operationId: randomUUID(),
        patch: {
          objectLanguages: [
            ...current.objectLanguages,
            { languageId: draftId, orthographyId: null },
          ],
          workingLanguages: current.workingLanguages,
          newLanguages: [
            { draftId, definition: { name: { und: 'Valley / Field' }, sourceType: 'user-custom' } },
          ],
        },
      });
      chosen = result.objectLanguages.at(-1)!.languageId;
      await page.getByRole('button', { name: 'Silent field clip.webm', exact: true }).click();
      await page.getByRole('button', { name: 'Asset information', exact: true }).click();
      const info = page.getByRole('dialog', { name: 'Asset information' });
      const languages = info.locator('[data-asset-language-fields]');
      original = current.objectLanguages[0]!.languageId;
      const addLanguage = info.getByRole('button', { name: 'Select project languages' });
      await addLanguage.click();
      const picker = page.getByRole('dialog', { name: 'Select project languages' });
      const choices = picker.getByRole('checkbox');
      for (const id of [original, chosen]) {
        const index = await choices.evaluateAll(
          (nodes, wanted) => nodes.findIndex((n) => (n as HTMLInputElement).value === wanted),
          id,
        );
        expect(index).toBeGreaterThanOrEqual(0);
        await choices.nth(index).check();
      }
      await picker.getByRole('button', { name: 'Confirm' }).click();
      const tags = languages.locator('.token-item');
      await expect(tags).toHaveCount(2);
      const bound = tags.filter({ hasText: 'Valley / Field' });
      await expect(bound).toHaveAttribute('data-language-id', chosen);
      await expect(info.getByRole('heading', { name: 'Languages' })).toHaveCount(0);
      await expect(languages.getByRole('searchbox')).toHaveCount(0);
      await expect(languages.getByRole('combobox', { name: /Orthograph/ })).toHaveCount(0);
      await addLanguage.focus();
      await capturePanelThemes(info, 'media-language-video');
      await info.getByRole('button', { name: 'Save', exact: true }).click();
      await expect(info).toHaveCount(0);
    }
    await app.close();
    app = await launch('video-preview-reopen', profile);
    const reopened = await app.firstWindow();
    await reopened.getByRole('tab', { name: 'Project materials', exact: true }).click();
    const filter = reopened.getByRole('combobox', { name: 'Asset type' });
    await filter.selectOption('video');
    await expect(reopened.locator('.desktop-asset-item')).toHaveCount(1);
    await reopened.getByRole('button', { name: 'Silent field clip.webm', exact: true }).click();
    if (fieldwork) {
      await reopened.getByRole('button', { name: 'Asset information', exact: true }).click();
      const info = reopened.getByRole('dialog', { name: 'Asset information' });
      const restored = info.locator('[data-asset-language-fields] .token-item');
      await expect(restored.filter({ hasText: 'Valley / Field' })).toHaveAttribute(
        'data-language-id',
        chosen,
      );
      await expect(restored).toHaveCount(2);
      expect(
        await restored.evaluateAll((nodes) =>
          nodes.map((n) => n.getAttribute('data-language-id')).sort(),
        ),
      ).toEqual([original, chosen].sort());
      await expect(
        info.locator('[data-asset-language-fields]').getByRole('combobox', { name: /Orthograph/ }),
      ).toHaveCount(0);
      await info.getByRole('button', { name: 'Cancel', exact: true }).click();
      if (!(await reopened.getByRole('dialog', { name: 'Video preview' }).isVisible()))
        await reopened.getByRole('button', { name: 'Silent field clip.webm', exact: true }).click();
    }
    const dialog = reopened.getByRole('dialog', { name: 'Video preview' });
    const video = dialog.locator('video');
    await expect(dialog.getByText(/0:02.*64 × 36/)).toBeVisible();
    await expect(dialog.locator('.dialog-header')).toHaveCSS('border-bottom-width', '0px');
    await expect(dialog.locator('.dialog-footer')).toHaveCSS('border-top-width', '1px');
    await expect(
      dialog.getByRole('button', { name: 'Create manuscript from this asset…' }),
    ).toHaveCount(silentVideo ? 1 : 0);
    await video.evaluate((element: HTMLVideoElement) => {
      element.muted = true;
      return element.play();
    });
    await expect
      .poll(() => video.evaluate((element) => (element as HTMLVideoElement).currentTime))
      .toBeGreaterThan(0);
    await reopened.screenshot({
      path: test.info().outputPath('silent-video-preview.png'),
      animations: 'disabled',
    });
    await dialog.getByRole('button', { name: 'Close', exact: true }).last().click();
    await filter.selectOption('audio');
    await expect(
      reopened.getByRole('button', { name: 'Silent field clip.webm', exact: true }),
    ).toHaveCount(0);
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('silent video transcript saves and reopens from both creation entries', async () => {
  test.skip(
    !silentVideo || process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED !== '1',
    'requires video annotation and the project home harness',
  );
  const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  if (!seed) throw new Error('project seed missing');
  const root = mkdtempSync(join(tmpdir(), 'jieyu-video-transcript-'));
  const folder = join(root, 'project');
  const profile = join(root, 'profile');
  const source = join(root, 'Silent clip.webm');
  cpSync(seed, folder, { recursive: true });
  rmSync(join(folder, '.jieyu.lock'), { force: true });
  writeFileSync(source, silentVideoFixture);
  let app = await launch('silent-video-create', profile);
  try {
    await stubFolderDialog(app, folder);
    await rememberChosenSession(app);
    let page = await app.firstWindow();
    await page.getByRole('button', { name: /^(Open project…|Open folder)$/ }).click();
    const session = await chosenSessionId(app);
    await page.getByRole('button', { name: 'New transcript', exact: true }).click();
    let form = page.getByRole('dialog', { name: 'New transcript', exact: true });
    await form.getByRole('radio', { name: 'Import recording' }).check();
    await stubFolderDialog(app, source);
    await form.getByRole('button', { name: 'Import asset', exact: true }).click();
    const importForm = page.getByRole('dialog', { name: 'Import project asset' });
    await expect(importForm.getByText('Ready for video annotation')).toBeVisible();
    await capturePanelThemes(importForm, 'silent-import');
    await importForm.getByRole('button', { name: 'Import asset', exact: true }).click();
    await expect(form.getByRole('button', { name: 'Silent clip.webm' })).toBeVisible();
    await capturePanelThemes(form, 'silent-form');
    await form.getByLabel('Transcript name (required)').fill('Silent direct');
    await form.getByRole('button', { name: 'Create transcript', exact: true }).click();
    await expect(form).toHaveCount(0);
    await page.getByRole('link', { name: 'Project', exact: true }).click();
    await page.getByRole('tab', { name: 'Project materials', exact: true }).click();
    const silent = page.locator('.desktop-asset-item').filter({ hasText: 'Silent clip.webm' });
    await expect(silent.locator('[data-qualified=true]')).toHaveText('Ready for video annotation');
    await capturePanelThemes(silent, 'silent-card');
    await page.getByRole('button', { name: 'Silent clip.webm', exact: true }).click();
    await page
      .getByRole('dialog', { name: 'Video preview' })
      .getByRole('button', { name: 'Create manuscript from this asset…' })
      .click();
    form = page.getByRole('dialog', { name: 'New transcript', exact: true });
    await form.getByLabel('Transcript name (required)').fill('Silent library');
    await form.getByRole('button', { name: 'Create transcript', exact: true }).click();
    await expect(form).toHaveCount(0);

    const list = async (sessionId: string) =>
      await desktopCall<import('../../src/db/desktop/manuscripts').Manuscript[]>(
        page,
        sessionId,
        'manuscripts.list',
        {},
      );
    const before = (await list(session)).filter((row) => row.title.und?.startsWith('Silent '));
    expect(before).toHaveLength(2);
    expect(before[0]!.assetId).not.toBeNull();
    expect(before[0]!.assetId).toBe(before[1]!.assetId);
    const savedUnits = new Map<string, { layerId: string; text: string }>();
    for (const manuscript of before) {
      expect(manuscript.videoOnly).toBe(true);
      const layers = await desktopCall<{ id: string; tierType: string }[]>(
        page,
        session,
        'layers.list',
        { manuscriptId: manuscript.id },
      );
      const layer = layers.find((item) => item.tierType === 'time-aligned');
      expect(layer).toBeDefined();
      const text = `End of the clip for ${manuscript.title.und}`;
      await desktopCall(page, session, 'units.create', {
        layerId: layer!.id,
        startMs: 1750,
        endMs: 1990,
        text,
      });
      savedUnits.set(manuscript.id, { layerId: layer!.id, text });
    }
    await app.close();
    app = await launch('silent-video-reopen', profile);
    page = await app.firstWindow();
    const restored = await page.evaluate(async () => {
      return (
        window as unknown as {
          jieyuDesktop: {
            restoreStartupProject(): Promise<{ sessionId?: string }>;
          };
        }
      ).jieyuDesktop.restoreStartupProject();
    });
    expect(restored.sessionId).toBeTruthy();
    const after = await list(restored.sessionId!);
    for (const manuscript of before) {
      expect(after.find((row) => row.id === manuscript.id)).toMatchObject({
        assetId: manuscript.assetId,
        mediaId: manuscript.mediaId,
        videoOnly: true,
      });
      await page.setViewportSize(
        manuscript.title.und === 'Silent direct'
          ? { width: 1440, height: 900 }
          : { width: 800, height: 568 },
      );
      await page.getByRole('link', { name: 'Project', exact: true }).click();
      await page.getByRole('tab', { name: 'Transcripts', exact: true }).click();
      await page
        .getByRole('button', { name: new RegExp(manuscript.title.und!) })
        .first()
        .click();
      const video = page.getByTestId('desktop-sync-video');
      await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.videoWidth)).toBe(64);
      await expect(page.getByTestId('desktop-wave-left-controls')).toBeVisible();
      await expect(page.getByTestId('desktop-view')).toBeVisible();
      const waveform = page.getByTestId('desktop-waveform');
      await expect(waveform).toBeVisible();
      await expect(page.locator('.desktop-tx-ruler')).toBeVisible();
      const canvases = waveform.locator('canvas');
      await expect.poll(() => canvases.count()).toBeGreaterThan(0);
      await expect
        .poll(() =>
          canvases.evaluateAll((nodes) =>
            nodes.every((node) => {
              const canvas = node as HTMLCanvasElement;
              const context = canvas.getContext('2d');
              if (!context || !canvas.width || !canvas.height) return false;
              const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
              return pixels.every((value, index) => index % 4 !== 3 || value === 0);
            }),
          ),
        )
        .toBe(true);
      const saved = savedUnits.get(manuscript.id)!;
      expect(
        await desktopCall(page, restored.sessionId!, 'units.list', { layerId: saved.layerId }),
      ).toEqual([expect.objectContaining({ text: saved.text, startMs: 1750, endMs: 1990 })]);
      await expect(page.getByText(saved.text, { exact: true })).toBeVisible();
      const play = page
        .getByTestId('desktop-playback-bar')
        .getByRole('button', { name: 'Play', exact: true });
      await expect(play).toBeEnabled();
      await play.click();
      await expect
        .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
        .toBeGreaterThan(0);
      await page
        .getByTestId('desktop-playback-bar')
        .getByRole('button', { name: 'Pause', exact: true })
        .click();
      const seek = page.getByRole('slider', { name: 'Video playback position' });
      await seek.fill('1.9');
      await expect
        .poll(() => video.evaluate((v: HTMLVideoElement) => v.currentTime))
        .toBeGreaterThan(1.8);
      await page.screenshot({
        path: test
          .info()
          .outputPath(`${manuscript.title.und!.toLowerCase().replace(' ', '-')}-reopened.png`),
        animations: 'disabled',
      });
    }
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});

for (const locale of ['en-US', 'zh-CN'] as const)
  test(`1d2 asset library UI recent list recovery ${locale}`, async () => {
    test.skip(process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED !== '1', 'Requires project home');
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('project seed missing');
    const app = await launch('recent-retry', undefined, undefined, undefined, locale);
    try {
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 1280, height: 800 });
      const open = page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…)$/ });
      await expect(open).toBeEnabled();
      await stubFolderDialog(app, seed);
      await app.evaluate((main) => {
        type Handler = (...args: unknown[]) => Promise<unknown>;
        const { ipcMain } = main as unknown as {
          ipcMain: { _invokeHandlers: Map<string, Handler> };
        };
        const handlers = ipcMain._invokeHandlers;
        const channel = 'desktop:list-recent-projects';
        const original = handlers.get(channel)!;
        (globalThis as { restoreRecent?: () => void }).restoreRecent = () =>
          handlers.set(channel, original);
        handlers.set(channel, async () => ({ status: 'unavailable' }));
      });
      await open.click();
      const section = page.locator('.dashboard-recent-section');
      const retry = section.getByRole('button', { name: /^(Retry|重试)$/ });
      await expect(section.getByRole('alert')).toBeVisible();
      await expect(retry).toHaveClass(/panel-button--subtle/);
      await page.keyboard.press('Shift');
      await retry.focus();
      await capturePanelThemes(section, 'recent-lookup-error', { target: retry, inset: false });
      await app.evaluate(() => {
        const fixture = globalThis as { restoreRecent?: () => void };
        fixture.restoreRecent?.();
        delete fixture.restoreRecent;
      });
      await retry.press('Enter');
      await expect(section.getByRole('alert')).toHaveCount(0);
      await expect(section.locator('.dashboard-project-name').first()).toBeFocused();
    } finally {
      await app.close();
    }
  });
