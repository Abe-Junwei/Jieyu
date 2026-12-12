import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type ElectronApplication } from '@playwright/test';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  clipLayer,
  desktopCall,
  openLayerHeaderMenu,
} from './project-flow.fixtures';
import type { LayerMetadataView } from '../../src/db/desktop/layerMetadata';
import type { TextLanguageState } from '../../src/db/desktop/textLanguageWrite';
async function interruptLanguageSave(app: ElectronApplication, committed: boolean) {
  await app.evaluate((main, shouldCommit) => {
    type Handler = (...args: unknown[]) => Promise<unknown>;
    const { ipcMain } = main as unknown as { ipcMain: { _invokeHandlers: Map<string, Handler> } };
    const handlers = ipcMain._invokeHandlers;
    const original = handlers.get('desktop:call')!;
    let attempts = 0;
    handlers.set('desktop:call', async (...args: unknown[]) => {
      if (args.includes('units.language.mark')) {
        if (shouldCommit) await original(...args);
        else attempts++;
        throw new Error('test interrupted language save');
      }
      if (args.includes('units.inspectEdit')) {
        if (!shouldCommit) {
          if (attempts >= 2) handlers.set('desktop:call', original);
          return original(...args);
        }
        handlers.set('desktop:call', original);
        throw new Error('test suppressed receipt');
      }
      return original(...args);
    });
  }, committed);
}
const enabled = ['true', '1'].includes(process.env.VITE_DESKTOP_TEXT_LANGUAGES_ENABLED ?? '');
for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`text languages ${locale}`, async () => {
    const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!folder) throw new Error('desktop flow fixture is missing');
    const project = mkdtempSync(join(tmpdir(), 'jieyu-text-languages-'));
    cpSync(folder, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { force: true, recursive: true });
    const app = await launch('text-languages', undefined, undefined, undefined, locale);
    try {
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 950, height: 680 });
      await page.getByRole('button', { name: /^(Open folder|打开文件夹)$/ }).click();
      const sessionId = await chosenSessionId(app);
      const { layerId } = await clipLayer(page, sessionId);
      const units = await desktopCall<{ id: string; text: string }[]>(
        page,
        sessionId,
        'units.list',
        { layerId },
      );
      const unit = units.find((u) => u.text === 'two') ?? units[0]!;
      await desktopCall(page, sessionId, 'catalog.ensureProjectDefinition', {
        id: 'field-language-no-iso',
        name: { und: 'River language' },
        sourceType: 'user-custom',
      });
      let view = await desktopCall<LayerMetadataView>(page, sessionId, 'layers.metadata.get', {
        id: layerId,
      });
      await desktopCall(page, sessionId, 'layers.metadata.update', {
        id: layerId,
        baseline: view.baseline,
        operationId: 'language-members',
        patch: {
          languages: [
            ...view.members,
            { languageId: 'field-language-no-iso', orthographyId: null },
          ],
        },
      });
      const state = () =>
        desktopCall<TextLanguageState>(page, sessionId, 'units.language.get', {
          unitId: unit.id,
          textLayerId: layerId,
        });
      await desktopCall(page, sessionId, 'units.language.mark', {
        unitId: unit.id,
        textLayerId: layerId,
        basis: (await state()).basis,
        start: 0,
        end: 1,
        languageId: 'field-language-no-iso',
        operationId: 'seed-language',
      });
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
      const card = page
        .locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${unit.id}"]`)
        .first();
      await expect(card.locator('.timeline-segment-language-mark')).toHaveText(
        unit.text.slice(0, 1),
      );
      await card.locator('.timeline-annotation-text').evaluate((node) => {
        const walk = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
        let first = walk.nextNode();
        while (first && !first.textContent?.trim()) first = walk.nextNode();
        if (!first) throw new Error('text node missing');
        const range = document.createRange();
        range.setStart(first, 0);
        range.setEnd(first, 1);
        const selected = document.getSelection()!;
        selected.removeAllRanges();
        selected.addRange(range);
      });
      await card.click({ button: 'right', position: { x: 8, y: 8 } });
      const mark = page.getByRole('menuitem', { name: /^(Mark language…|标记语言…)$/ });
      if (enabled) {
        await expect(mark).toBeVisible();
        await mark.click();
        const dialog = page.getByRole('dialog', { name: /^(Mark language|标记语言)$/ });
        await expect(dialog).toBeVisible();
        await dialog
          .getByLabel(/^(Language|语言)$/, { exact: true })
          .selectOption('field-language-no-iso');
        await dialog.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
        await expect(dialog).toBeHidden();
        expect((await state()).ranges).toHaveLength(1);
        // Keep the native selection and exercise an actual explicit-default write.
        await card.locator('.timeline-annotation-text').evaluate((node) => {
          const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode()!;
          const range = document.createRange();
          range.setStart(text, 0);
          range.setEnd(text, 1);
          document.getSelection()!.removeAllRanges();
          document.getSelection()!.addRange(range);
        });
        await card.click({ button: 'right', position: { x: 8, y: 8 } });
        await mark.click();
        await dialog
          .getByLabel(/^(Language|语言)$/, { exact: true })
          .selectOption((await state()).defaultId);
        await dialog.getByRole('button', { name: /^(Save|保存)$/ }).click();
        await expect(dialog).toBeHidden();
        expect((await state()).ranges[0]?.languageId).toBe((await state()).defaultId);
      } else {
        await expect(mark).toHaveCount(0);
        await page.keyboard.press('Escape');
      }
      const languageState = await state();
      await desktopCall(page, sessionId, 'units.updateText', {
        unitId: unit.id,
        textLayerId: layerId,
        text: unit.text[0] + 'X' + unit.text.slice(1),
        draftBasis: languageState.basis,
        operationId: 'language-boundary',
      });
      // Refresh via a real route round trip so the pending reminder is read from committed SQLite.
      await page.locator('a[href="/"]').click();
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
      const review = card.getByRole('button', { name: /^(Review text languages|语言待复核) · 1$/ });
      await expect(review).toBeVisible();
      await review.click();
      const dialog = page.getByRole('dialog', { name: /^(Review text languages|语言待复核)$/ });
      await expect(dialog).toBeVisible();
      await interruptLanguageSave(app, locale === 'en-US');
      await dialog.getByRole('button', { name: /^(Save|保存)$/ }).click();
      if (locale === 'en-US') {
        await expect(
          dialog.getByRole('button', { name: /^(Check save result|检查保存结果)$/ }),
        ).toBeVisible();
        await dialog.getByRole('button', { name: /^(Check save result|检查保存结果)$/ }).click();
      } else {
        await expect(
          dialog.getByRole('button', { name: /^(Reload and confirm selection|重读并确认选区)$/ }),
        ).toBeVisible();
        await dialog.getByRole('button', { name: /^(Save|保存)$/ }).click();
      }
      await expect(dialog).toBeHidden();
      expect((await state()).ranges.some((r) => r.state === 'pending')).toBe(false);
      if (!enabled) {
        await card.click({ button: 'right', position: { x: 8, y: 8 } });
        await page
          .getByRole('menuitem', { name: /^(Language marking details|语言标记详情)$/ })
          .click();
        const details = page.getByRole('dialog', {
          name: /^(Language marking details|语言标记详情)$/,
        });
        await expect(details).toBeVisible();
        await expect(details.getByRole('button', { name: /^(Save|保存)$/ })).toHaveCount(0);
        await expect(details.getByRole('combobox')).toHaveCount(0);
        await expect(details.getByRole('textbox')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(details).toBeHidden();
      }
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.setViewportSize({ width: 760, height: 680 });
      const menu = await openLayerHeaderMenu(page);
      await menu.getByRole('button', { name: /^(Layer|层)$/ }).click();
      await menu.getByRole('menuitem', { name: /^(Layer properties|层属性)$/ }).click();
      const properties = page.getByRole('dialog', { name: /^(Layer properties|层属性)$/ });
      await expect(
        properties.getByText(/^(Layer languages and orthographies|本层语言与正字法)$/),
      ).toBeVisible();
      await expect(properties.locator('nav button')).toHaveCount(3);
      await expect(properties.locator('nav button').first()).toHaveCSS('border-radius', '0px');
      await expect(properties.locator('nav button').nth(1)).toHaveCSS(
        'border-bottom-color',
        'rgba(0, 0, 0, 0)',
      );
      await page.screenshot({ path: `/tmp/jieyu-1d4-${locale}-${enabled ? 'on' : 'off'}.png` });
      view = await desktopCall<LayerMetadataView>(page, sessionId, 'layers.metadata.get', {
        id: layerId,
      });
      expect(view.members.map((m) => m.languageId)).toContain('field-language-no-iso');
    } finally {
      await app.close();
      rmSync(project, { recursive: true, force: true });
    }
  });
}
