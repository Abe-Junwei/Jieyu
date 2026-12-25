import { capturePanelThemes } from './panel-theme-capture';
import type { UnitRecord } from '../../src/db/desktop/unitRecords';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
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
import type { MetadataSnapshot } from '../../src/db/desktop/metadataSnapshot';
/** New citations must hold a current project role. */
async function addObjectLanguage(page: Page, sessionId: string, languageId: string) {
  const { id } = await desktopCall<{ id: string }>(page, sessionId, 'project.get', {});
  const current = await desktopCall<MetadataSnapshot>(page, sessionId, 'project.metadata.get', {
    id,
  });
  await desktopCall(page, sessionId, 'project.metadata.update', {
    id,
    operationId: crypto.randomUUID(),
    expectedRevision: current.revision,
    patch: {
      objectLanguages: [...current.objectLanguages, { languageId, orthographyId: null }],
      workingLanguages: current.workingLanguages,
    },
  });
}
async function selectCharacter(editor: Locator, start: number) {
  await editor.focus();
  await editor.evaluate((field: HTMLTextAreaElement, offset) => {
    field.setSelectionRange(offset, offset + 1);
    field.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
  }, start);
}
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
const openProject = /^(Open folder|打开文件夹|Open project…|打开项目…)$/;
const enabled = !/^(0|false)$/i.test(process.env.VITE_DESKTOP_TEXT_LANGUAGES_ENABLED?.trim() ?? '');
for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`text languages ${locale}`, async () => {
    const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!folder) throw new Error('desktop flow fixture is missing');
    const project = mkdtempSync(join(tmpdir(), 'jieyu-text-languages-'));
    cpSync(folder, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { force: true, recursive: true });
    let app = await launch('text-languages', undefined, undefined, undefined, locale);
    try {
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 950, height: 680 });
      await page.locator('main').getByRole('button', { name: openProject }).click();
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
      await addObjectLanguage(page, sessionId, 'field-language-no-iso');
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
        await capturePanelThemes(dialog, 'text-language-mark');
        await expect(dialog).toBeVisible();
        await dialog
          .getByLabel(/^(Set language|设置语言)$/, { exact: true })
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
        await desktopCall(page, sessionId, 'units.updateText', {
          unitId: unit.id,
          textLayerId: layerId,
          text: 'X' + unit.text,
          operationId: 'change-before-mark',
        });
        await dialog.getByRole('button', { name: /^(Save|保存)$/ }).click();
        await dialog
          .getByRole('button', { name: /^(Reload and confirm selection|重读并确认选区)$/ })
          .click();
        const recheck = page.getByRole('dialog', { name: /^(Review text languages|语言待复核)$/ });
        await capturePanelThemes(recheck, 'text-language-review');
        const save = recheck.getByRole('button', { name: /^(Save|保存)$/ });
        await expect(save).toBeDisabled();
        const edit = recheck.getByRole('textbox');
        await selectCharacter(edit, 1);
        await recheck.getByRole('combobox').selectOption((await state()).defaultId);
        await save.click();
        await expect(recheck).toBeHidden();
        const marked = await state();
        expect(marked.ranges).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ start: 1, end: 2, languageId: marked.defaultId }),
          ]),
        );
        await desktopCall(page, sessionId, 'units.updateText', {
          unitId: unit.id,
          textLayerId: layerId,
          text: unit.text,
          replacement: { start: 0, end: 1, text: '' },
          operationId: 'restore-body-after-mark',
        });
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
      await expect(card.locator('[data-language-state="confirmed"]').first()).toHaveCSS(
        'text-decoration-style',
        'solid',
      );
      await expect(card.locator('[data-language-state="pending"]').first()).toHaveCSS(
        'text-decoration-style',
        'dashed',
      );
      await card.screenshot({ path: test.info().outputPath('language-ranges.png') });
      await review.click();
      const dialog = page.getByRole('dialog', { name: /^(Review text languages|语言待复核)$/ });
      await expect(dialog).toBeVisible();
      const evidence = dialog.locator('.desktop-tx-language-evidence');
      const language = dialog.getByRole('combobox', { name: /^(Set language|设置语言)$/ });
      const useDefault = dialog.getByRole('button', { name: /^(Use layer default|使用层默认)$/ });
      await expect(evidence).toBeVisible();
      await expect(evidence.locator('bdi').first()).not.toBeEmpty();
      await expect(evidence.locator('strong').first()).not.toBeEmpty();
      if (locale === 'en-US') {
        await page.setViewportSize({ width: 486, height: 790 });
        await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      }
      expect((await evidence.boundingBox())!.y).toBeLessThan((await language.boundingBox())!.y);
      const footer = await useDefault.locator('..').boundingBox();
      const defaultBox = await useDefault.boundingBox();
      const saveBox = await dialog.getByRole('button', { name: /^(Save|保存)$/ }).boundingBox();
      expect(defaultBox!.x - footer!.x).toBeLessThanOrEqual(24);
      expect(saveBox!.x - (defaultBox!.x + defaultBox!.width)).toBeGreaterThan(24);
      await dialog.screenshot({ path: test.info().outputPath('language-review.png') });
      if (locale === 'en-US') {
        await page.setViewportSize({ width: 950, height: 680 });
        await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
      }
      if (!enabled) {
        const selection = dialog.getByRole('textbox');
        await selectCharacter(selection, 0);
        await expect(dialog.getByRole('button', { name: /^(Save|保存)$/ })).toBeDisabled();
        await selectCharacter(selection, 1);
        await expect(dialog.getByRole('button', { name: /^(Save|保存)$/ })).toBeEnabled();
      }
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
      await page.context().setOffline(true);
      await expect(page.getByTestId('app-offline-status')).toBeVisible();
      const menu = await openLayerHeaderMenu(page);
      await menu.getByRole('button', { name: /^(Layer|层)$/ }).click();
      await menu.getByRole('menuitem', { name: /^(Layer properties|层属性)$/ }).click();
      const properties = page.getByRole('dialog', { name: /^(Layer properties|层属性)$/ });
      await expect(properties).toHaveCSS('scale', 'none');
      await expect(
        properties.locator('.desktop-tx-language-member').filter({ hasText: 'River language' }),
      ).toBeVisible();
      await capturePanelThemes(properties, 'layer-properties-languages');
      await expect(
        properties.getByText(/^(Layer languages and orthographies|本层语言与正字法)$/),
      ).toBeVisible();
      const rename = properties.getByRole('textbox', { name: /^(Rename|改名)$/ });
      const defaultLanguage = properties.getByRole('combobox', {
        name: /^(Default language|默认语言)$/,
      });
      for (const theme of ['light', 'dark']) {
        await page.evaluate(
          (value) => document.documentElement.setAttribute('data-theme', value),
          theme,
        );
        await expect(rename).toHaveCSS('padding-left', '10px');
        await expect(defaultLanguage).toHaveCSS('padding-left', '10px');
        await expect(defaultLanguage).toHaveCSS('padding-right', '34px');
        await expect(defaultLanguage).toHaveCSS('background-image', /url/);
        const inputBox = (await rename.boundingBox())!;
        const selectBox = (await defaultLanguage.boundingBox())!;
        expect(inputBox.x).toBeCloseTo(selectBox.x);
        expect(inputBox.width).toBeCloseTo(selectBox.width);
        await defaultLanguage.focus();
        await expect(defaultLanguage).toHaveCSS('box-shadow', /0px 0px 0px 3px/);
      }
      const tabs = properties.getByRole('tab');
      await expect(tabs).toHaveCount(3);
      await tabs.first().press('ArrowLeft');
      await expect(tabs.last()).toBeFocused();
      await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
      await tabs.last().press('Home');
      await expect(tabs.first()).toBeFocused();
      await expect(properties.getByRole('tabpanel')).toHaveAccessibleName(/^(General|常规)$/);
      await expect(properties.getByRole('tab').first()).toHaveCSS('border-radius', '0px');
      await expect(properties.getByRole('tab').nth(1)).toHaveCSS(
        'border-bottom-color',
        'rgba(0, 0, 0, 0)',
      );
      await page.screenshot({ path: `/tmp/jieyu-1d4-${locale}-${enabled ? 'on' : 'off'}.png` });
      if (process.env.JIEYU_PANEL_THEME_AUDIT === '1') {
        for (const [name, scope] of [
          [/^(Structure|结构)$/, 'layer-properties-structure'],
          [/^(Interchange|互通)$/, 'layer-properties-interchange'],
        ] as const) {
          await properties.getByRole('tab', { name }).click();
          await capturePanelThemes(properties, scope);
        }
      }
      view = await desktopCall<LayerMetadataView>(page, sessionId, 'layers.metadata.get', {
        id: layerId,
      });
      expect(view.members.map((m) => m.languageId)).toContain('field-language-no-iso');
      const expected = await state();
      await app.close();
      app = await launch('language-reopen', undefined, undefined, undefined, locale);
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      const reopened = await app.firstWindow();
      await reopened.locator('main').getByRole('button', { name: openProject }).click();
      expect(
        await desktopCall(reopened, await chosenSessionId(app), 'units.language.get', {
          unitId: unit.id,
          textLayerId: layerId,
        }),
      ).toEqual(expected);
    } finally {
      await app.close();
      rmSync(project, { recursive: true, force: true });
    }
  });
}

test('text languages edit preparation retries from both views and preserves the newer body on reopen', async () => {
  const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER!;
  const project = mkdtempSync(join(tmpdir(), 'jieyu-editor-prepare-'));
  cpSync(folder, project, { recursive: true });
  rmSync(join(project, '.jieyu.lock'), { force: true, recursive: true });
  let app = await launch('prepare-edit');
  try {
    await stubFolderDialog(app, project);
    await rememberChosenSession(app);
    const page = await app.firstWindow();
    await page.locator('main').getByRole('button', { name: openProject }).click();
    const session = await chosenSessionId(app);
    const { layerId } = await clipLayer(page, session);
    const units = await desktopCall<{ id: string; text: string }[]>(page, session, 'units.list', {
      layerId,
    });
    const unit = units.find((u) => u.text === 'two')!;
    await page.getByRole('link', { name: 'Transcription', exact: true }).click();
    const card = page
      .locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${unit.id}"]`)
      .first();
    await expect(card.locator('.timeline-annotation-text')).toHaveText('two');
    await card.locator('.timeline-annotation-text').click();
    await expect(card).toHaveClass(/timeline-annotation-selected/);
    // Commit after the card renders and before preparation reads the edit basis.
    await desktopCall(page, session, 'units.updateText', {
      unitId: unit.id,
      textLayerId: layerId,
      text: 'new body',
    });
    await card.locator('.timeline-annotation-text').click();
    const failure = page
      .getByText('Could not open this text for editing. Check the refreshed text and try again.')
      .last();
    await expect(
      page.getByText('The text has changed. Check the refreshed text before editing.'),
    ).toBeVisible();
    await expect(card.locator('.timeline-annotation-input')).toHaveCount(0);
    await expect(card.locator('.timeline-annotation-text')).toHaveText('new body');
    await card.locator('.timeline-annotation-text').click();
    await expect(card.locator('.timeline-annotation-input')).toHaveValue('new body');
    await card.locator('.timeline-annotation-input').press('Escape');
    await page.getByRole('button', { name: 'Parallel view' }).click();
    const view = page.locator('.desktop-paired-reading');
    await view.locator('.desktop-paired-reading__source-header summary').click();
    await view.getByRole('menuitemradio', { name: 'Transcription', exact: true }).click();
    const cell = view.getByRole('button', { name: 'new body', exact: true });
    await expect(failure).toBeHidden();
    await app.evaluate((main) => {
      type Handler = (...args: unknown[]) => Promise<unknown>;
      const handlers = (main as unknown as { ipcMain: { _invokeHandlers: Map<string, Handler> } })
        .ipcMain._invokeHandlers;
      const original = handlers.get('desktop:call')!;
      handlers.set('desktop:call', async (...args) => {
        if (args.includes('units.prepareTextEdit')) {
          handlers.set('desktop:call', original);
          throw new Error('test interrupted text preparation');
        }
        return original(...args);
      });
    });
    // Keyboard activation sends a single request regardless of row selection.
    await cell.focus();
    await cell.press('F2');
    await expect(failure).toBeVisible();
    await expect(view.locator('textarea')).toHaveCount(0);
    await cell.focus();
    await cell.press('F2');
    await expect(view.locator('textarea')).toHaveValue('new body');
    await app.close();
    app = await launch('prepare-edit-reopen');
    await stubFolderDialog(app, project);
    await rememberChosenSession(app);
    const reopened = await app.firstWindow();
    await reopened.locator('main').getByRole('button', { name: openProject }).click();
    const state = await desktopCall<TextLanguageState>(
      reopened,
      await chosenSessionId(app),
      'units.language.get',
      { unitId: unit.id, textLayerId: layerId },
    );
    expect(state.basis.baseBody).toBe('new body');
  } finally {
    await app.close();
    rmSync(project, { recursive: true, force: true });
  }
});

test('text languages keep IPA, form backgrounds and pending marks in all three views', async () => {
  const project = mkdtempSync(join(tmpdir(), 'jieyu-ipa-'));
  cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, project, { recursive: true });
  rmSync(join(project, '.jieyu.lock'), { force: true, recursive: true });
  const app = await launch('ipa');
  try {
    await stubFolderDialog(app, project);
    await rememberChosenSession(app);
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 950, height: 680 });
    await page.locator('main').getByRole('button', { name: openProject }).click();
    const session = await chosenSessionId(app);
    const { layerId } = await clipLayer(page, session);
    const call = <T>(method: string, args: unknown) => desktopCall<T>(page, session, method, args);
    type Unit = { id: string; text: string };
    const timed = (await call<Unit[]>('units.list', { layerId })).find((u) => u.text === 'two')!;
    const prefix = 't͡ʃãː ';
    const text = (prefix + 'ŋ̊ɑ́ ɲɛ̃ ɬu̥ ɡʷiː tə̆ n̩ ə˞ ').repeat(4).trim();
    // Keep the combining ring so the replacement ends inside a grapheme and requires review.
    const edited = text.replace('ŋ', 'ɑ̃ɬu̥');
    const [untimed] = await call<Unit[]>('units.createUntimed', { layerId, texts: [text] });
    await call('units.updateText', { unitId: timed.id, textLayerId: layerId, text });
    for (const unit of [timed, untimed!]) {
      const target = { unitId: unit.id, textLayerId: layerId };
      const { basis, defaultId } = await call<TextLanguageState>('units.language.get', target);
      await call('units.language.mark', {
        ...target,
        basis,
        start: 0,
        end: text.length,
        languageId: defaultId,
        operationId: crypto.randomUUID(),
      });
      await call('units.updateText', { ...target, text: edited });
      const baseline = await call<UnitRecord>('units.record.get', {
        ...target,
        includeForms: true,
      });
      if (!baseline.forms?.textId) throw new Error('Missing IPA text');
      await call('units.record.update', {
        ...target,
        baseline,
        operationId: crypto.randomUUID(),
        patch: {},
        formEdit: {
          type: 'save',
          id: crypto.randomUUID(),
          textId: baseline.forms.textId,
          revision: baseline.forms.revision,
          start: 0,
          end: prefix.trim().length,
          side: 'target',
          counterpart: 'te',
        },
      });
    }
    async function check(container: Locator) {
      const overlap = container.locator(
        'mark[data-form-side="target"] [data-language-state="confirmed"]',
      );
      await expect(overlap).toHaveText(prefix.trim());
      await expect(overlap).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(container.locator('mark[data-form-side="target"]')).not.toHaveCSS(
        'background-color',
        'rgba(0, 0, 0, 0)',
      );
      await expect(overlap).toHaveCSS('text-decoration-style', 'solid');
      await expect(container.locator('[data-language-state="pending"]')).toHaveCSS(
        'text-decoration-style',
        'dashed',
      );
    }
    await page.getByRole('link', { name: 'Transcription', exact: true }).click();
    await check(page.locator(`.timeline-annotation[data-unit-id="${timed.id}"]`).first());
    const pendingRow = page.locator('.desktop-tx-alignment-row');
    await check(pendingRow);
    async function checkReviewAtStart(row: Locator, body: Locator) {
      const review = row.getByRole('button', { name: 'Review text languages · 1' });
      await expect(review).toBeVisible();
      const badgeBox = (await review.boundingBox())!;
      const bodyBox = (await body.boundingBox())!;
      expect(badgeBox.x + badgeBox.width).toBeLessThanOrEqual(bodyBox.x);
      expect(Math.abs(badgeBox.y - bodyBox.y)).toBeLessThanOrEqual(12);
      await review.click();
      const dialog = page.getByRole('dialog', { name: 'Review text languages' });
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: 'Cancel' }).click();
      await expect(dialog).toBeHidden();
    }
    const pendingBody = pendingRow.locator('.desktop-tx-alignment-content');
    await checkReviewAtStart(pendingRow, pendingBody);
    if (enabled) {
      const formMark = pendingRow.locator('mark [data-language-state="confirmed"]');
      const point = await formMark.evaluate((node) => {
        const text = node.firstChild!;
        const span = document.createRange();
        span.setStart(text, text.textContent!.length - 1);
        span.setEnd(text, text.textContent!.length);
        document.getSelection()!.removeAllRanges();
        document.getSelection()!.addRange(span);
        const rect = span.getBoundingClientRect();
        return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
      });
      await page.mouse.click(point.x, point.y, { button: 'right' });
      await page.getByRole('menuitem', { name: 'Mark language…' }).click();
      const mark = page.getByRole('dialog', { name: 'Mark language', exact: true });
      await expect(mark.getByRole('textbox', { name: 'Selected text' })).toHaveValue('ː');
      await expect(mark.getByRole('listitem')).toHaveText('ː · Synthetic language');
      await mark.screenshot({ path: test.info().outputPath('clipped-language-preview.png') });
      await mark.getByRole('button', { name: 'Cancel' }).click();
      await expect(mark).toBeHidden();
    }
    await page.getByRole('button', { name: 'Parallel view' }).click();
    const view = page.locator('.desktop-paired-reading');
    await view.locator('.desktop-paired-reading__source-header summary').click();
    await view.getByRole('menuitemradio', { name: 'Transcription', exact: true }).click();
    const cells = view.locator('.desktop-paired-reading__cell').filter({ hasText: edited });
    await expect(cells).toHaveCount(2);
    for (const cell of await cells.all()) {
      await check(cell);
      const mark = cell.locator('[data-language-state="confirmed"]').last();
      expect(await mark.evaluate((node) => node.getClientRects().length)).toBeGreaterThan(1);
    }
    const untimedRow = view.locator(`[data-paired-unit="${untimed!.id}"]`);
    await checkReviewAtStart(untimedRow, untimedRow.locator('.desktop-paired-reading__cell'));
  } finally {
    await app.close();
    rmSync(project, { recursive: true, force: true });
  }
});

if (enabled) {
  test('drag-selects and marks translation text without changing the paired source on reopen', async () => {
    const project = mkdtempSync(join(tmpdir(), 'jieyu-translation-language-'));
    cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { force: true, recursive: true });
    let app = await launch('translation-language');
    try {
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      const page = await app.firstWindow();
      await page.locator('main').getByRole('button', { name: openProject }).click();
      const session = await chosenSessionId(app);
      const call = <T>(method: string, args: unknown) =>
        desktopCall<T>(page, session, method, args);
      const { layerId } = await clipLayer(page, session);
      const layer = await call<LayerMetadataView>('layers.metadata.get', { id: layerId });
      const { id: unitId } = (
        await call<{ id: string; text: string }[]>('units.list', { layerId })
      ).find((unit) => unit.text === 'two')!;
      const translation = await call<{ id: string }>('layers.create', {
        manuscriptId: layer.metadata.manuscriptId,
        key: 'language-test-translation',
        name: { und: 'Translation for language test' },
        tierType: 'symbolic-association',
        contentType: 'translation',
        languageId: layer.metadata.languageId,
        hosts: [{ hostLayerId: layerId }],
      });
      const river = 'field-language-no-iso';
      await call('catalog.ensureProjectDefinition', {
        id: river,
        name: { und: 'River language' },
        sourceType: 'user-custom',
      });
      await addObjectLanguage(page, session, river);
      for (const id of [layerId, translation.id]) {
        const view = await call<LayerMetadataView>('layers.metadata.get', { id });
        await call('layers.metadata.update', {
          id,
          baseline: view.baseline,
          operationId: crypto.randomUUID(),
          patch: { languages: [...view.members, { languageId: river, orthographyId: null }] },
        });
      }
      const source = { unitId, textLayerId: layerId };
      const translated = { unitId, textLayerId: translation.id };
      const { basis } = await call<TextLanguageState>('units.language.get', source);
      await call('units.language.mark', {
        ...source,
        basis,
        start: 0,
        end: 1,
        languageId: river,
        operationId: crypto.randomUUID(),
      });
      const original = await call<TextLanguageState>('units.language.get', source);
      await call('units.updateText', { ...translated, text: 'riverbank field notes' });
      await page.getByRole('link', { name: 'Transcription', exact: true }).click();
      await page.getByRole('button', { name: 'Parallel view' }).click();
      const view = page.locator('.desktop-paired-reading');
      await view.locator('.desktop-paired-reading__source-header summary').click();
      await view.getByRole('menuitemradio', { name: 'Transcription', exact: true }).click();
      const row = view.locator(`[data-paired-unit="${unitId}"]`);
      const target = row.locator(
        '.desktop-paired-reading__translation .desktop-paired-reading__cell',
      );
      await expect(target).toHaveText('riverbank field notes');
      if ((await row.getAttribute('data-selected')) !== 'true') {
        await row.locator('.desktop-paired-reading__source .desktop-paired-reading__cell').click();
      }
      await expect(row).toHaveAttribute('data-selected', 'true');
      const box = await target.evaluate((node) => {
        const text = node.querySelector('span')!.firstChild!;
        const range = document.createRange();
        range.setStart(text, 0);
        range.setEnd(text, 9);
        const rect = range.getBoundingClientRect();
        return { x: rect.left, right: rect.right, y: rect.top + rect.height / 2 };
      });
      await page.mouse.move(box.x + 1, box.y);
      await page.mouse.down();
      await page.mouse.move(box.right - 1, box.y, { steps: 10 });
      await page.mouse.up();
      expect(await page.evaluate(() => document.getSelection()?.toString())).toBe('riverbank');
      await expect(row.locator('.desktop-paired-reading__input')).toHaveCount(0);
      await page.mouse.click((box.x + box.right) / 2, box.y, { button: 'right' });
      await page.getByRole('menuitem', { name: 'Mark language…' }).click();
      const mark = page.getByRole('dialog', { name: 'Mark language', exact: true });
      await expect(mark.getByRole('textbox', { name: 'Selected text' })).toHaveValue('riverbank');
      await mark.getByRole('combobox', { name: 'Set language' }).selectOption(river);
      await mark.getByRole('button', { name: 'Save' }).click();
      await expect(mark).toBeHidden();
      await expect(target.locator('[data-language-state="confirmed"]')).toHaveText('riverbank');
      expect(await call('units.language.get', source)).toEqual(original);
      const saved = await call<TextLanguageState>('units.language.get', translated);
      expect(saved.ranges).toMatchObject([
        { start: 0, end: 9, languageId: river, state: 'confirmed' },
      ]);
      await app.close();
      app = await launch('translation-language-reopen');
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      const reopened = await app.firstWindow();
      await reopened.locator('main').getByRole('button', { name: openProject }).click();
      const reopenedSession = await chosenSessionId(app);
      expect(await desktopCall(reopened, reopenedSession, 'units.language.get', source)).toEqual(
        original,
      );
      expect(
        await desktopCall(reopened, reopenedSession, 'units.language.get', translated),
      ).toEqual(saved);
    } finally {
      await app.close();
      rmSync(project, { recursive: true, force: true });
    }
  });
}

test('mixed spellings retain exact text and one orthography through undo, redo and reopen', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-spellings-'));
  cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
  rmSync(join(folder, '.jieyu.lock'), { force: true, recursive: true });
  let app = await launch('mixed-spellings');
  try {
    const open = async () => {
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      const page = await app.firstWindow();
      await page.locator('main').getByRole('button', { name: openProject }).click();
      return { page, session: await chosenSessionId(app) };
    };
    const { page, session } = await open();
    const { layerId } = await clipLayer(page, session);
    const layer = await desktopCall<LayerMetadataView>(page, session, 'layers.metadata.get', {
      id: layerId,
    });
    const scheme = await desktopCall<{ id: string }>(page, session, 'orthographies.create', {
      languageId: layer.metadata.languageId,
      name: { und: 'Field notation' },
      scriptTag: 'Latn',
      sourceType: 'user-custom',
      fields: { normalization: 'NFC', font: 'Courier New', variantGroups: 'a ɑ' },
    });
    await desktopCall(page, session, 'layers.metadata.update', {
      id: layerId,
      baseline: layer.baseline,
      operationId: 'bind-field-script',
      patch: { orthographyId: scheme.id },
    });
    const units = await desktopCall<{ id: string; text: string }[]>(page, session, 'units.list', {
      layerId,
    });
    const unitId = units.find((u) => u.text === 'two')!.id;
    await page.getByRole('link', { name: 'Transcription', exact: true }).click();
    const card = page.locator(`.timeline-annotation[data-unit-id="${unitId}"]`).first();
    const label = card.locator('.timeline-annotation-text');
    await expect(label).toHaveCSS('font-family', /Courier New/);
    await label.click();
    const editor = card.locator('.timeline-annotation-input');
    if (!(await editor.isVisible())) await label.click();
    const mixed = 'a ɑ e\u0301 é';
    await editor.selectText();
    await page.keyboard.insertText(mixed);
    const read = async () =>
      (await desktopCall<{ text: string }>(page, session, 'units.get', { id: unitId })).text;
    await expect.poll(read).toBe(mixed);
    await editor.press('ControlOrMeta+z');
    await expect.poll(read).toBe('two');
    await editor.press('ControlOrMeta+Shift+z');
    await expect.poll(read).toBe(mixed);
    await app.close();
    app = await launch('mixed-reopen');
    const next = await open();
    expect(await desktopCall(next.page, next.session, 'units.get', { id: unitId })).toMatchObject({
      text: mixed,
    });
    expect(
      await desktopCall(next.page, next.session, 'layers.metadata.get', { id: layerId }),
    ).toMatchObject({
      members: [{ languageId: layer.metadata.languageId, orthographyId: scheme.id }],
    });
    expect(
      await desktopCall(next.page, next.session, 'units.language.get', {
        unitId,
        textLayerId: layerId,
      }),
    ).toMatchObject({ ranges: [] });
  } finally {
    await app.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
