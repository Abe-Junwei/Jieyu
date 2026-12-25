import { capturePanelThemes } from './panel-theme-capture';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import {
  chosenSessionId,
  clipLayer,
  desktopCall,
  launch,
  interlocutorPerson,
  openInterlocutorAssignment,
  openLayerHeaderMenu,
  rememberChosenSession,
  stubFolderDialog,
  waitForAudio,
} from './project-flow.fixtures';
import { batchInterlocutorsEnabled } from './fieldwork-flags';

const enabled = !['false', '0'].includes(
  (process.env.VITE_DESKTOP_LAYER_RECORDS_ENABLED ?? '').trim().toLowerCase(),
);
const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
const openFolder = /^(Open folder|打开文件夹|Open project…|打开项目…)$/;
const properties = /^(Layer properties|层属性)$/;
const segmentRecord = /^(Segment record|语段记录)$/;
const addressee = /^(Addressee|受话人)$/;
const approvedName = 'Field transcription';
const saved = { ungrammatical: true };

async function interruptRecordSave(app: ElectronApplication, committed: boolean) {
  await app.evaluate((main, shouldCommit) => {
    type Handler = (...args: unknown[]) => Promise<unknown>;
    const { ipcMain } = main as unknown as { ipcMain: { _invokeHandlers: Map<string, Handler> } };
    const handlers = ipcMain._invokeHandlers;
    const original = handlers.get('desktop:call')!;
    handlers.set('desktop:call', async (...args: unknown[]) => {
      if (args.includes('units.record.update')) {
        if (shouldCommit) await original(...args);
        else handlers.set('desktop:call', original);
        throw new Error('test interrupted the record save');
      }
      if (args.includes('units.inspectEdit')) {
        handlers.set('desktop:call', original);
        throw new Error('test suppressed the first receipt reply');
      }
      return original(...args);
    });
  }, committed);
}

async function mergeRecordInWorkspace(page: Page, sessionId: string, layerId: string) {
  const units = () =>
    desktopCall<{ id: string; text: string; recipientIds: string[] }[]>(
      page,
      sessionId,
      'units.list',
      { layerId },
    );
  const before = await units();
  const left = before.find((row) => row.text === 'one');
  if (!left) throw new Error('first seeded segment is missing');
  const card = page
    .locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${left.id}"]`)
    .first();
  await card.click({ button: 'right', position: { x: 5, y: 5 } });
  await page.getByRole('menuitem', { name: /^(Merge with the next|向后合并)$/ }).click();
  const modal = page.getByRole('dialog', { name: /^(Merge with the next segment|合并下一段)$/ });
  await capturePanelThemes(modal, 'merge');
  const recordChoices = modal.locator('.desktop-tx-record-fields select');
  await expect(recordChoices.first()).toHaveCSS('padding-inline-start', '10px');
  await expect(recordChoices.first()).toHaveCSS('padding-right', '34px');
  await expect(recordChoices.first()).toHaveCSS('background-image', /url/);
  const confirm = modal.getByRole('button', { name: /^(Merge|合并)$/ });
  await expect(confirm).toBeDisabled();
  await expect(
    modal.getByRole('textbox', { name: /Saved text after merge|合并后正式正文/ }),
  ).toHaveValue('one two');
  const right = before.find((row) => row.text === 'two')!;
  expect(right.recipientIds).toHaveLength(1);
  await modal.getByRole('combobox', { name: /Addressee|受话人/ }).selectOption(right.id);
  await modal.getByRole('combobox', { name: /Grammar mark|语法标记/ }).selectOption('yes');
  await confirm.click();
  await expect(modal).toBeHidden();
  const merged = (await units()).find((row) => row.text === 'one two');
  expect(merged).toBeDefined();
  expect(merged!.recipientIds).toEqual(right.recipientIds);
  expect(
    await desktopCall(page, sessionId, 'units.record.get', {
      unitId: merged!.id,
      textLayerId: layerId,
    }),
  ).toMatchObject(saved);
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
  await expect
    .poll(units)
    .toMatchObject(before.map(({ id, text, recipientIds }) => ({ id, text, recipientIds })));
}

async function seedReviewLayers(page: Page, sessionId: string, hostId: string) {
  const host = await desktopCall<{ metadata: { manuscriptId: string } }>(
    page,
    sessionId,
    'layers.metadata.get',
    { id: hostId },
  );
  const manuscriptId = host.metadata.manuscriptId;
  const second = await desktopCall<{ id: string }>(page, sessionId, 'layers.create', {
    manuscriptId,
    key: 'review-host',
    name: { und: 'Review host' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  const translation = await desktopCall<{ id: string }>(page, sessionId, 'layers.create', {
    manuscriptId,
    key: 'review-translation',
    name: { und: 'Review translation' },
    tierType: 'symbolic-association',
    contentType: 'translation',
    hosts: [{ hostLayerId: hostId, preferred: true, linkType: 'direct' }],
  });
  return { second: second.id, translation: translation.id };
}

async function verifyHostPreview(
  page: Page,
  sessionId: string,
  original: string,
  ids: {
    second: string;
    translation: string;
  },
) {
  const menu = await openLayerHeaderMenu(page, /^Review translation$/);
  await menu.getByRole('button', { name: /^(Layer|层)$/ }).click();
  await menu.getByRole('menuitem', { name: properties }).click();
  const modal = page.getByRole('dialog', { name: properties });
  await capturePanelThemes(modal, 'layer-properties');
  const preview = modal.getByRole('button', { name: /^(Preview changes|预览变更)$/ });
  const save = modal.getByRole('button', { name: /^(Save|保存)$/ });
  const read = () =>
    desktopCall<{ hosts: unknown[] }>(page, sessionId, 'layers.metadata.get', {
      id: ids.translation,
    });
  const before = (await read()).hosts;
  await modal.getByRole('tab', { name: /^(Structure|结构)$/ }).click();
  await modal.getByRole('checkbox', { name: 'Review host', exact: true }).check();
  await preview.click();
  await expect(modal.getByRole('listitem').filter({ hasText: 'Review host' })).toBeVisible();
  await desktopCall(page, sessionId, 'layers.rename', {
    id: ids.second,
    name: { und: 'Updated host' },
    operationId: 'rename-during-host-preview',
  });
  await save.click();
  await expect(modal.getByText(/The layer changed|层已更改/)).toBeVisible();
  expect((await read()).hosts).toEqual(before);
  await expect(modal.getByRole('checkbox', { name: 'Updated host', exact: true })).toBeChecked();
  await preview.click();
  await expect(modal.getByRole('listitem').filter({ hasText: 'Updated host' })).toBeVisible();
  await save.click();
  await expect(modal).toBeHidden();
  expect((await read()).hosts).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ hostLayerId: original, isPreferred: true, linkType: 'direct' }),
      expect.objectContaining({ hostLayerId: ids.second, isPreferred: false, linkType: 'free' }),
    ]),
  );
}

async function verifyDirectSplit(
  page: Page,
  sessionId: string,
  target: {
    unitId: string;
    textLayerId: string;
  },
) {
  // With video sync the same WAV is loaded into the workspace's video element.
  const media = page.locator('audio, video[data-testid="desktop-sync-video"]');
  await waitForAudio(page, media);
  await media.evaluate((el) => {
    (el as HTMLMediaElement).currentTime = 0.6;
  });
  await expect(page.getByText('00:00:00.600', { exact: true }).first()).toBeVisible();
  const rows = () =>
    desktopCall<{ id: string; text: string }[]>(page, sessionId, 'units.list', {
      layerId: target.textLayerId,
    });
  const before = await rows();
  const original = before.findIndex((row) => row.id === target.unitId);
  const people = await desktopCall<{ recipientIds: string[] }>(page, sessionId, 'units.get', {
    id: target.unitId,
  });
  await page
    .locator(
      `[data-layer-id="${target.textLayerId}"] .timeline-annotation[data-unit-id="${target.unitId}"]`,
    )
    .first()
    .click({ button: 'right', position: { x: 5, y: 5 } });
  await page.getByRole('menuitem', { name: /^(Split segment|拆分句段)$/ }).click();
  await expect.poll(rows).toHaveLength(before.length + 1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const pair = (await rows()).slice(original, original + 2);
  expect(pair.map((row) => row.text)).toEqual([before[original]!.text, '']);
  for (const [index, row] of pair.entries()) {
    expect(await desktopCall(page, sessionId, 'units.get', { id: row.id })).toMatchObject({
      recipientIds: people.recipientIds,
    });
    expect(
      await desktopCall(page, sessionId, 'units.record.get', { ...target, unitId: row.id }),
    ).toMatchObject({ ungrammatical: index === 0 });
  }
  await page.keyboard.press('ControlOrMeta+z');
  await expect
    .poll(async () => (await rows()).map((row) => row.id))
    .toEqual(before.map((row) => row.id));
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`layer records slice ${locale}`, async () => {
    if (!folder) throw new Error('desktop flow fixture is missing');
    const project = mkdtempSync(join(tmpdir(), 'jieyu-layer-records-'));
    cpSync(folder, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
    let app: ElectronApplication | undefined;
    const start = async () => {
      app = await launch('layer-records', undefined, undefined, undefined, locale);
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 950, height: 680 });
      await page.locator('main').getByRole('button', { name: openFolder }).click();
      const sessionId = await chosenSessionId(app);
      const { layerId } = await clipLayer(page, sessionId);
      const units = await desktopCall<{ id: string; text: string }[]>(
        page,
        sessionId,
        'units.list',
        {
          layerId,
        },
      );
      const unit = units.find((row) => row.text === 'two') ?? units[0];
      if (!unit) throw new Error('seeded unit is missing');
      return {
        page,
        sessionId,
        layerId,
        target: { unitId: unit.id, textLayerId: layerId },
        read: () =>
          desktopCall(page, sessionId, 'units.record.get', {
            unitId: unit.id,
            textLayerId: layerId,
          }),
      };
    };
    try {
      const { page, sessionId, layerId, target, read } = await start();
      const { id: personId } = await desktopCall<{ id: string }>(
        page,
        sessionId,
        'speakers.create',
        { name: 'Ada', operationId: crypto.randomUUID() },
      );
      const readPeople = () => desktopCall(page, sessionId, 'units.get', { id: target.unitId });
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
      const bar = page.getByTestId('desktop-playback-bar');
      const icon = bar.locator('.desktop-tx-icon').first();
      await expect(icon).toBeEnabled();
      await icon.hover();
      await expect(icon).toHaveCSS('padding', '0px');
      await expect(icon).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await capturePanelThemes(bar, 'playback-actions');
      const rate = bar.getByTestId('desktop-rate');
      await rate.locator('summary').click();
      const rates = rate.getByRole('menu');
      const firstRate = rates.getByRole('menuitemradio').first();
      await firstRate.click({ trial: true, position: { x: 8, y: 16 } });
      await firstRate.focus();
      await capturePanelThemes(rates, 'playback-rates');
      await page.keyboard.press('Escape');
      await expect(rates).toBeHidden();
      await expect(rate.locator('summary')).toBeFocused();
      const layerMenu = await openLayerHeaderMenu(page);
      await layerMenu.getByRole('button', { name: /^(Layer|层)$/ }).click();
      await capturePanelThemes(layerMenu, 'layer-actions');
      const propertiesEntry = layerMenu.getByRole('menuitem', { name: properties });
      if (enabled) {
        await propertiesEntry.click();
        const modal = page.getByRole('dialog', { name: properties });
        await capturePanelThemes(modal, 'layer-properties-general');
        await expect(modal).toBeVisible();
        await expect(modal.getByLabel(/^(Access marking|访问标记)$/)).toHaveCount(0);
        await modal.getByRole('tab', { name: /^(Interchange|互通)$/ }).click();
        await expect(
          modal.getByRole('combobox', { name: /Orthography bridge|正字法转换桥/ }),
        ).toBeVisible();
        await expect(modal.getByRole('textbox')).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(modal).toBeHidden();
        const reopenedMenu = await openLayerHeaderMenu(page);
        await reopenedMenu.getByRole('button', { name: /^(Layer|层)$/ }).click();
        await reopenedMenu.getByRole('menuitem', { name: properties }).click();
        await modal.getByRole('textbox', { name: /^(Rename|改名)$/ }).fill(approvedName);
        await modal.getByRole('button', { name: /^(Save|保存)$/ }).click();
        await expect(modal).toBeHidden();
        await expect(page.locator('.desktop-tx-layer-name').getByText(approvedName)).toBeVisible();
      } else {
        await expect(propertiesEntry).toHaveCount(0);
        await page.keyboard.press('Escape');
      }
      const card = page
        .locator(
          `[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${target.unitId}"]`,
        )
        .first();
      await card.click({ button: 'right' });
      const entry = page.getByRole('menuitem', { name: /^(Enter text…|自由输入…)$/ });
      await expect(page.getByRole('menuitem', { name: segmentRecord })).toHaveCount(0);
      await expect(page.getByRole('menuitem', { name: addressee })).toHaveCount(0);
      if (!enabled) {
        await expect(page.getByRole('menuitem', { name: /^(Interlocutor|会话人)$/ })).toHaveCount(
          0,
        );
        await desktopCall(page, sessionId, 'speakers.assign', {
          unitIds: [target.unitId],
          recipientIds: [personId],
          audience: null,
        });
        const baseline = await read();
        await desktopCall(page, sessionId, 'units.record.update', {
          ...target,
          baseline,
          patch: saved,
          operationId: 'flag-off-domain-write',
        });
      } else {
        await openInterlocutorAssignment(page, 'addressee');
        await expect(entry).toHaveCount(0);
        const ada = interlocutorPerson(page, 'Ada');
        await expect(ada).not.toBeChecked();
        for (let depth = 0; depth < 4; depth++) await page.keyboard.press('Escape');
        expect(await readPeople()).toMatchObject({ recipientIds: [], audience: null });
        await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
        await card.click({ button: 'right' });
        await openInterlocutorAssignment(page, 'addressee');
        await ada.press('Enter');
        await expect.poll(readPeople).toMatchObject({ recipientIds: [personId], audience: null });
        if (batchInterlocutorsEnabled) {
          await page.keyboard.press('Escape');
          const chipName = /^(Addressee|受话人) · Ada(?: · P\d+)?$/;
          let chip = card.getByRole('button', { name: chipName });
          await expect
            .poll(async () => {
              if (await chip.isVisible()) return 'visible';
              return (await card.getAttribute('data-speaker-hidden')) ?? '';
            })
            .toMatch(/^(visible|true)$/);
          if (!(await chip.isVisible())) {
            if (await card.evaluate((node) => node.classList.contains('timeline-annotation-active'))) {
              await page.keyboard.press('Escape');
              await expect(card).not.toHaveClass(/timeline-annotation-active/);
            }
            await expect(card).toHaveAttribute('tabindex', '0');
            await page.mouse.move(2, 2);
            await card.evaluate((node) => (node as HTMLElement).blur());
            await card.hover();
            const preview = page.locator('.desktop-tx-people-preview');
            await expect(preview).toBeVisible();
            chip = preview.getByRole('button', { name: chipName });
          }
          await chip.click();
          const picker = page.locator('.interlocutor-picker').last();
          await expect(picker).toBeVisible();
          await capturePanelThemes(picker, 'unit-record');
          await expect(interlocutorPerson(page, 'Ada')).toBeChecked();
          await page.keyboard.press('Escape');
          await expect(picker).toBeHidden();
        } else {
          const chip = card.getByRole('button', { name: /^(Addressee|受话人) · Ada$/ });
          await chip.click();
          const modal = page.getByRole('dialog', { name: /^(Interlocutor|会话人)$/ });
          await capturePanelThemes(modal, 'unit-record');
          await expect(modal.getByRole('button', { name: 'Ada', exact: true })).toHaveAttribute(
            'aria-pressed',
            'true',
          );
          await page.keyboard.press('Escape');
          await expect(modal).toBeHidden();
        }
        await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
        await expect.poll(readPeople).toMatchObject({ recipientIds: [], audience: null });
        await page.keyboard.press(
          process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+Shift+z',
        );
        await expect.poll(readPeople).toMatchObject({ recipientIds: [personId], audience: null });
        await expect.poll(read).toMatchObject({ ungrammatical: false });
        const openGrammar = async () => {
          await card.click({ button: 'right' });
          await page.getByRole('menuitem', { name: /^(Acceptability|合法性)$/ }).hover();
        };
        const setGrammar = async (label: RegExp) => {
          await openGrammar();
          await page.getByRole('menuitemradio', { name: label, exact: true }).click();
        };
        const clearGrammar = page.getByRole('menuitem', {
          name: /^(Clear acceptability mark|清除合法性标记)$/,
        });
        await openGrammar();
        await expect(clearGrammar).toBeDisabled();
        await expect(
          page.getByRole('menuitemradio', { name: /^(No grammar mark|无语法标记)$/ }),
        ).toHaveCount(0);
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');

        const mark = card.locator('.timeline-annotation-text > .timeline-annotation-grammar-mark');
        await setGrammar(/^(Questionable|可疑)$/);
        await expect(mark).toHaveAttribute('data-mark', '?');
        await openGrammar();
        await expect(clearGrammar).toBeEnabled();
        await clearGrammar.click();
        await expect(mark).toHaveCount(0);
        await expect.poll(read).toMatchObject({ ungrammatical: false });
        await expect.poll(readPeople).toMatchObject({ recipientIds: [personId] });
        await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
        await expect(mark).toHaveAttribute('data-mark', '?');
        await setGrammar(/^(Ungrammatical|不合语法)$/);
        await expect(mark).toHaveAttribute('data-mark', '*');
        await expect.poll(read).toMatchObject(saved);
        const body = card.locator('.timeline-annotation-text');
        await expect(body).toHaveText('two');
        await body.scrollIntoViewIfNeeded();
        const hit = await body.evaluate((node) => {
          const range = document.createRange();
          const text = document.createTreeWalker(node, NodeFilter.SHOW_TEXT).nextNode()!;
          range.setStart(text, 0);
          range.setEnd(text, 2);
          const selected = window.getSelection()!;
          selected.removeAllRanges();
          selected.addRange(range);
          const rect = range.getBoundingClientRect();
          return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
        });
        await page.mouse.click(hit.x, hit.y, { button: 'right' });
        await page.getByRole('menuitem', { name: /^(Set as actual form|设为实际形式)$/ }).click();
        const form = page.getByRole('dialog', { name: /^(Form comparison|形式对照)$/ });
        await capturePanelThemes(form, 'form-comparison');
        await expect(form.getByLabel(/^(Actual form|实际形式)$/)).toHaveValue('tw');
        await form.getByLabel(/^(Target form|目标形式)$/).fill('tu');
        if (!app) throw Error('test Electron instance is missing');
        const save = form.getByRole('button', { name: /^(Save|保存)$/ });
        await interruptRecordSave(app, false);
        await save.click();
        await expect(form.getByRole('status')).toBeVisible();
        await expect(form.getByLabel(/^(Target form|目标形式)$/)).toHaveValue('tu');
        expect(
          await desktopCall(page, sessionId, 'units.record.get', { ...target, includeForms: true }),
        ).toMatchObject({ forms: { ranges: [] } });
        await interruptRecordSave(app, true);
        await save.click();
        const check = form.getByRole('button', { name: /^(Check save result|检查保存结果)$/ });
        await expect(check).toBeVisible();
        await expect(form.getByLabel(/^(Target form|目标形式)$/)).toBeDisabled();
        await check.click();
        await expect(form).toBeHidden();
        await expect(body).toHaveText('two');
        const formMark = card.locator('.timeline-segment-form-mark');
        await expect(formMark).toHaveText('tw');
        await expect(formMark).toHaveCSS('border-bottom-width', '0px');
        await formMark.hover();
        await expect(page.locator('.jieyu-icon-tip').filter({ hasText: /tu/ })).toBeVisible({
          timeout: 5_000,
        });
        await formMark.press('Enter');
        await expect(form.getByLabel(/^(Target form|目标形式)$/)).toHaveValue('tu');
        await page.keyboard.press('Escape');
        await expect(form).toBeHidden();
        const paired = page.getByRole('button', { name: /^(Parallel view|对读视图)$/ });
        if (await paired.count()) {
          await paired.click();
          const pairedMark = page
            .locator(`[data-paired-unit="${target.unitId}"]`)
            .locator('.timeline-segment-form-mark');
          await expect(pairedMark).toHaveText('tw');
          await pairedMark.click();
          await expect(form.getByLabel(/^(Target form|目标形式)$/)).toHaveValue('tu');
          await page.keyboard.press('Escape');
          await page.getByRole('button', { name: /^(Timeline view|时间轴视图)$/ }).click();
        }
        await mergeRecordInWorkspace(page, sessionId, layerId);
        await verifyDirectSplit(page, sessionId, target);
        const formState = () =>
          desktopCall(page, sessionId, 'units.record.get', { ...target, includeForms: true });
        // A blank body still offers the review action through the segment's context menu.
        await card.click({ position: { x: 20, y: 3 } });
        const editor = card.locator('.timeline-annotation-input');
        if (!(await editor.isVisible())) await card.click({ position: { x: 20, y: 3 } });
        await editor.fill('');
        await page.locator('.timeline-annotation', { hasText: 'one' }).first().click();
        await expect
          .poll(formState)
          .toMatchObject({ forms: { body: '', ranges: [{ needsReview: true }] } });
        await expect(
          card.getByRole('button', { name: /^(Review form comparison|形式待复核) · tw$/ }),
        ).toBeVisible();
        await card.click({ button: 'right' });
        await page.getByRole('menuitem', { name: /^(Review form comparison|形式待复核)$/ }).hover();
        await page
          .getByRole('menuitem', { name: /^(Review form comparison|形式待复核) · tw$/ })
          .click();
        const review = page.getByRole('dialog', { name: /^(Review form comparison|形式待复核)$/ });
        await capturePanelThemes(review, 'form-review');
        await review.getByRole('button', { name: /^(Clear|清空)$/ }).click();
        await expect.poll(formState).toMatchObject({ forms: { body: '', ranges: [] } });
        await desktopCall(page, sessionId, 'units.updateText', { ...target, text: 'two' });
      }
      expect(await read()).toMatchObject(saved);
      await app?.close();
      app = undefined;
      const reopened = await start();
      expect(await reopened.read()).toMatchObject(saved);
      expect(
        await desktopCall(reopened.page, reopened.sessionId, 'units.get', { id: target.unitId }),
      ).toMatchObject({ recipientIds: [personId], audience: null });
      if (enabled) {
        const persisted = await desktopCall(
          reopened.page,
          reopened.sessionId,
          'layers.metadata.get',
          { id: reopened.layerId },
        );
        expect(persisted).toMatchObject({
          metadata: { name: { [locale === 'zh-CN' ? 'zh' : 'en']: approvedName } },
        });
        const reviewLayers = await seedReviewLayers(
          reopened.page,
          reopened.sessionId,
          reopened.layerId,
        );
        await reopened.page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
        await verifyHostPreview(reopened.page, reopened.sessionId, reopened.layerId, reviewLayers);
      }
    } finally {
      await app?.close();
      rmSync(project, { recursive: true, force: true });
    }
  });
}
