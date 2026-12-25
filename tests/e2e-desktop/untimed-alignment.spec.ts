import { capturePanelThemes } from './panel-theme-capture';
import { completeProjectCreation } from './configured-creation.fixtures';
import { test, expect, type Locator, type Page, type ElectronApplication } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { openWaveformZoom,
  launch,
  desktopCall,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  documentAction,
  openLayerHeaderMenu,
  openInterlocutorAssignment,
  prepareManuscriptForm,
} from './project-flow.fixtures';
import { assetEmbeddedImportSubmit } from './asset-flags';
import { batchInterlocutorsEnabled } from './fieldwork-flags';
import type { Unit } from '../../src/db/desktop/units';
const openFolder = /^(Open folder|打开文件夹|Open project…|打开项目…)$/;
const transcription = /^(Transcription|转写)$/;
const confirm = /^(Confirm|确认|Create transcript|创建转写稿)$/;
async function fixture(
  locale: 'en-US' | 'zh-CN',
  run: (ctx: {
    page: Page;
    app: ElectronApplication;
    session: string;
    copy: string;
  }) => Promise<void>,
) {
  const source = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  if (!source) throw new Error('1b7 fixture missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-1b7-'));
  cpSync(source, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  let app = await launch('1b7', undefined, undefined, [], locale);
  try {
    let page = await app.firstWindow();
    await page.setViewportSize({ width: 1600, height: 1000 });
    await stubFolderDialog(app, copy);
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    let session = await chosenSessionId(app);
    const hash = (file: string) =>
      createHash('sha256')
        .update(readFileSync(join(copy, file)))
        .digest('hex');
    const audioHashes = [hash('clip.wav'), hash('take.wav')];
    await page.getByRole('link', { name: transcription }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    await run({ page, app, session, copy });
    async function state(p: Page, s: string) {
      const manuscripts = await desktopCall<{ id: string }[]>(p, s, 'manuscripts.list', {});
      return Promise.all(
        manuscripts.map(async (manuscript) => {
          const layers = await desktopCall<{ id: string }[]>(p, s, 'layers.list', {
            manuscriptId: manuscript.id,
          });
          return {
            manuscript,
            layers,
            units: await Promise.all(
              layers.map((layer) => desktopCall(p, s, 'units.list', { layerId: layer.id })),
            ),
            points: await desktopCall(p, s, 'points.list', { manuscriptId: manuscript.id }),
          };
        }),
      );
    }
    const before = await state(page, session);
    await app.close();
    app = await launch('1b7-reopen', undefined, undefined, [], locale);
    page = await app.firstWindow();
    await stubFolderDialog(app, copy);
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    session = await chosenSessionId(app);
    expect(await state(page, session)).toEqual(before);
    expect([hash('clip.wav'), hash('take.wav')]).toEqual(audioHashes);
  } finally {
    await app
      .evaluate((main) => {
        const windows = (
          main as unknown as { BrowserWindow: { getAllWindows: () => { destroy: () => void }[] } }
        ).BrowserWindow.getAllWindows();
        for (const win of windows) win.destroy();
      })
      .catch(() => {});
    await app.close();
    rmSync(copy, { recursive: true, force: true });
  }
}
async function loseReply(app: ElectronApplication, method: string, unknown = false) {
  await app.evaluate(
    (main, config) => {
      const host = main as unknown as {
        ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> };
      };
      const original = host.ipcMain._invokeHandlers.get('desktop:call');
      if (!original) throw new Error('desktop handler missing');
      const fault = {
        ids: [] as string[],
        inspections: 0,
        dropped: false,
        unknown: config.unknown,
      };
      (globalThis as unknown as { untimedFault: typeof fault }).untimedFault = fault;
      host.ipcMain._invokeHandlers.set('desktop:call', async (...args) => {
        if (args[2] === 'units.inspectEdit') {
          fault.inspections++;
          if (fault.unknown) throw new Error('injected receipt unavailable');
        }
        if (args[2] !== config.method) return original(...args);
        fault.ids.push((args[3] as { operationId: string }).operationId);
        const result = await original(...args);
        if (!fault.dropped) {
          fault.dropped = true;
          throw new Error('injected lost 1b7 committed reply');
        }
        return result;
      });
    },
    { method, unknown },
  );
}
async function faultState(app: ElectronApplication, release = false) {
  return app.evaluate((_main, release) => {
    const fault = (
      globalThis as unknown as {
        untimedFault: { ids: string[]; inspections: number; unknown: boolean };
      }
    ).untimedFault;
    if (release) fault.unknown = false;
    return fault;
  }, release);
}
for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1b7 detached mixed text scrolls at 100 percent ${locale}`, async () => {
    await fixture(locale, async ({ page, session }) => {
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const id = manuscripts.find((row) => row.title.und === 'Clip')!.id;
      const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId: id,
      });
      await documentAction(page, /^(Unlink recording|解除录音关联)$/);
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Confirm unlink|确认解除)$/ })
        .click();
      await desktopCall(page, session, 'units.createUntimed', {
        layerId: layers[0]!.id,
        texts: Array.from({ length: 10 }, (_, i) => `scroll paragraph ${i}`),
      });
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      await page.getByRole('link', { name: transcription }).click();
      const tier = page.locator('.desktop-tx-lane__body').first();
      await expect
        .poll(() => tier.evaluate((node) => node.scrollWidth - node.clientWidth))
        .toBeGreaterThan(100);
      const rect = await tier.boundingBox();
      await page.mouse.move(rect!.x + 180, rect!.y + 60);
      await page.mouse.wheel(900, 0);
      await expect.poll(() => tier.evaluate((node) => node.scrollLeft)).toBeGreaterThan(100);
      const firstUnit = (
        await desktopCall<Unit[]>(page, session, 'units.list', { layerId: layers[0]!.id })
      ).find((unit) => unit.text === 'scroll paragraph 0');
      if (!firstUnit) throw new Error('untimed scroll paragraph missing');
      const firstId = firstUnit.id;
      const first = page.locator(
        `.desktop-tx-addable-segment:has(.timeline-annotation[data-unit-id="${firstId}"])`,
      );
      // Virtualised rows may lag a scroll reset; keep resetting until the target row is mounted.
      await expect
        .poll(async () => {
          await tier.evaluate((node) => {
            node.scrollLeft = 0;
          });
          return first.count();
        })
        .toBe(1);
      await first.hover();
      const add = first.getByRole('button', {
        name: /^(Add paragraph after this one|在此段后添加句段)$/,
      });
      await add.hover();
      await expect(
        page.locator('.jieyu-icon-tip').filter({ hasText: /Add paragraph|在此段后/ }),
      ).toBeVisible();
      await page.getByRole('button', { name: /^(New transcript|新建转写稿)$/ }).focus();
      await expect(
        page.locator('.jieyu-icon-tip').filter({ hasText: /Add paragraph|在此段后/ }),
      ).toHaveCount(0);
    });
  });
  test(`manuscript toolbar contextual icons before and after audio attachment ${locale}`, async () => {
    await fixture(locale, async ({ page, session }) => {
      const toolbar = page.locator('.desktop-tx-bar');
      const actions = toolbar.getByRole('group', { name: /^(Transcript|转写稿)$/ });
      const attach = /^(Attach recording|关联录音)$/;
      const change = /^(Change recording|更换录音)$/;
      const unlink = /^(Unlink recording|解除录音关联)$/;
      const paste = /^(Paste text|粘贴文字)$/;
      const reorder = /^(Reorder paragraphs|调整语段顺序)$/;
      const manuscripts = page.getByRole('button', { name: /^(Transcripts|转写稿)$/ });
      if (await manuscripts.getAttribute('aria-expanded') === 'false') await manuscripts.click();
      await page.locator('.desktop-tx-context').getByRole('button', { name: /^Clip/ }).click();
      await expect(page.locator('.desktop-tx-source').getByRole('button')).toBeVisible();
      await expect(actions.getByRole('button', { name: change })).toHaveCount(0);
      await expect(actions.getByRole('button', { name: attach })).toHaveCount(0);
      await page.locator('.desktop-tx-context').getByRole('button', { name: /^Take/ }).click();
      await expect(page.locator('.desktop-tx-source').getByRole('button')).toBeVisible();
      await expect(actions.getByRole('button', { name: change })).toHaveCount(0);
      await expect(actions.getByRole('button', { name: paste })).toHaveCount(0);
      await expect(actions.getByRole('button', { name: unlink })).toHaveCount(0);
      await expect(page.locator('.desktop-tx-context').getByRole('button', { name: unlink })).toHaveCount(0);
      await page.locator('.timeline-annotation').filter({ hasText: 'three' }).first().click({ button: 'right' });
      await expect(page.getByRole('menuitem', { name: /^(Clear time alignment|解除时间对齐)$/ })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await page.locator('.desktop-tx-context').getByRole('button', { name: /^Clip/ }).click();

      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      await expect(page.locator('.desktop-tx-document-actions')).toHaveCount(0);
      await page.getByRole('link', { name: transcription }).click();
      await documentAction(page, /^(New transcript|新建转写稿)$/);
      await page
        .getByRole('dialog')
        .getByLabel(/^(Transcript name \(required\)|转写稿名称（必填）)$/)
        .fill('Toolbar text');
      await page.getByRole('dialog').getByRole('button', { name: confirm }).click();
      await expect(actions.getByRole('button', { name: attach })).toBeVisible();
      await expect(actions.getByRole('button', { name: change })).toHaveCount(0);
      await expect(actions.getByRole('button', { name: unlink })).toHaveCount(0);
      await expect(actions.getByRole('button', { name: paste })).toBeVisible();
      await expect(actions.getByRole('button', { name: reorder })).toHaveCount(0);
      await actions.getByRole('button', { name: paste }).focus();
      await expect(page.locator('.jieyu-icon-tip')).toHaveText(paste);
      expect(
        await actions
          .getByRole('button')
          .evaluateAll((buttons) =>
            buttons.every(
              (button) => button.textContent === '' && button.querySelector('svg') !== null,
            ),
          ),
      ).toBe(true);
      await actions.getByRole('button', { name: paste }).click();
      await page.getByRole('dialog').getByRole('textbox').fill('A manuscript starts with text.');
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Create 1 paragraphs|新建 1 段)$/ })
        .click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.locator('.desktop-tx-tiers')).toContainText(
        'A manuscript starts with text.',
      );
      await expect
        .poll(async () => {
          const first = await actions.getByRole('button').first().boundingBox();
          const pane = await page.locator('.app-side-pane').boundingBox();
          return Boolean(first && pane && first.x >= pane.x + pane.width);
        })
        .toBe(true);
      await page.screenshot({ path: test.info().outputPath(`toolbar-text-${locale}.png`) });
      await documentAction(page, attach);
      const mediaPicker = page.getByRole('dialog', {
        name: /^(Choose transcription media|选择转写媒体)$/,
      });
      await mediaPicker.getByRole('radio').first().check();
      await mediaPicker
        .getByRole('button', { name: /^(Use selected media|使用所选媒体)$/ })
        .click();
      await expect(mediaPicker).toHaveCount(0);
      await expect(page.getByTestId('desktop-playback-bar')).toBeVisible();
      await expect(actions.getByRole('button', { name: paste })).toBeVisible();
      await expect(page.locator('.desktop-tx-source').getByRole('button')).toBeVisible();
      await expect(actions.getByRole('button', { name: change })).toHaveCount(0);
      await expect(actions.getByRole('button', { name: unlink })).toBeVisible();
      await expect(actions.getByRole('button', { name: /^(Add paragraph|添加句段)$/ })).toBeVisible();
      await expect(actions.getByRole('button', { name: attach })).toHaveCount(0);
      await page.setViewportSize({ width: 960, height: 800 });
      expect(
        await actions.getByRole('button').evaluateAll((buttons) =>
          buttons.every((button) => {
            const box = button.getBoundingClientRect();
            return box.width >= 28 && box.height >= 28 && box.left >= 0 && box.right <= innerWidth;
          }),
        ),
      ).toBe(true);
      await page.screenshot({ path: test.info().outputPath(`toolbar-audio-narrow-${locale}.png`) });
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.screenshot({ path: test.info().outputPath(`toolbar-audio-dark-${locale}.png`) });
      const all = await desktopCall<{ id: string; title: Record<string, string> }[]>(page, session, 'manuscripts.list', {});
      const linked = all.find(row => row.title.und === 'Toolbar text')!;
      const [{ id: layerId }] = await desktopCall<[{ id: string }]>(page, session, 'layers.list', { manuscriptId: linked.id });
      const linkedUnits = () => desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      const [first] = await linkedUnits();
      await actions.getByRole('button', { name: /^(Add paragraph|添加句段)$/ }).click();
      await expect.poll(async () => (await linkedUnits()).length).toBe(2);
      const added = (await linkedUnits()).find(row => row.id !== first!.id)!;
      const editor = page.locator('.desktop-tx-alignment-editor');
      const addedEditor = page.locator(`.desktop-tx-alignment-list li[data-unit-id="${added.id}"] textarea`);
      await expect(addedEditor).toBeFocused();
      await addedEditor.fill('New paragraph while recording is linked.');
      await expect(addedEditor).toHaveValue('New paragraph while recording is linked.');
      await addedEditor.press('Enter');
      await expect.poll(async () => (await linkedUnits()).length).toBe(3);
      await expect.poll(async () => (await linkedUnits()).some(row => row.text === 'New paragraph while recording is linked.' && row.startMs === null)).toBe(true);
      await editor.press('Escape');
      const originalRow = page.locator(`.desktop-tx-alignment-list li[data-unit-id="${first!.id}"]`);
      await originalRow.locator('.desktop-tx-alignment-content').click();
      await originalRow.getByRole('button', { name: /^(Add paragraph after this one|在此段后添加句段)$/ }).click();
      await expect.poll(async () => (await linkedUnits()).length).toBe(4);
      await editor.press('Escape');

    });
  });
  test(`1b7 text manuscript paste multiline Enter and reopen ${locale}`, async () => {
    await fixture(locale, async ({ page, app, session }) => {
      await documentAction(page, /^(New transcript|新建转写稿)$/);
      await page
        .getByRole('dialog')
        .getByLabel(/^(Transcript name \(required\)|转写稿名称（必填）)$/)
        .fill('1b7 writing');
      await page.getByRole('dialog').getByRole('button', { name: confirm }).click();
      await expect(page.getByTestId('desktop-playback-bar')).toBeVisible();
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscripts.find((row) => row.title.und === '1b7 writing')!.id;
      const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId,
      });
      expect(layers).toHaveLength(1);
      const layerId = layers[0]!.id;
      const units = () => desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      expect(await units()).toEqual([]);
      // layers.list is the store. The lane is painted only after refresh() commits.
      await expect(page.locator(`.desktop-tx-lane[data-layer-id="${layerId}"]`)).toHaveCount(1);
      const emptyText = page.getByTestId('desktop-empty-text');
      await expect(emptyText).toHaveCount(1);
      await expect(page.getByTestId('desktop-no-audio')).toHaveCount(0);
      await page.getByRole('button', { name: /^(Add first paragraph|添加第一段)$/ }).click();
      await page.locator('.timeline-annotation textarea').fill('first paragraph\nkeep line');
      await page.locator('.timeline-annotation textarea').press('Tab');
      await page.getByRole('button', { name: /^(Paste text|粘贴文字)$/ }).click();
      const dialog = page.getByRole('dialog');
      await capturePanelThemes(dialog, 'untimed-paste');
      await dialog.getByRole('textbox').fill('second paragraph\n\nthird paragraph');
      await expect(dialog.locator('ol li')).toHaveCount(2);
      await loseReply(app, 'units.createUntimed');
      await dialog.getByRole('button', { name: /^(Create 2 paragraphs|新建 2 段)$/ }).click();
      await expect(dialog).toHaveCount(0);
      expect((await units()).map((row) => row.text)).toEqual([
        'first paragraph\nkeep line',
        'second paragraph',
        'third paragraph',
      ]);
      expect((await faultState(app)).inspections).toBe(1);
      const first = (await units())[0]!;
      const card = page.locator(`.timeline-annotation[data-unit-id="${first.id}"]`).first();
      await card.click();
      await card.click();
      const editor = card.locator('textarea');
      await expect(editor).toBeVisible();
      await app.evaluate((main) => {
        (
          main as unknown as { clipboard: { writeText: (value: string) => void } }
        ).clipboard.writeText('ordinary\n\npaste');
      });
      await editor.press('ControlOrMeta+a');
      await editor.press('ArrowRight');
      await editor.press('ControlOrMeta+v');
      await expect(editor).toHaveValue('first paragraph\nkeep lineordinary\n\npaste');
      expect(await units()).toHaveLength(3);
      await editor.press('Escape');
      await expect.poll(async () => (await units())[0]!.text).toBe('first paragraph\nkeep line');
      await card.click();
      await editor.fill('first paragraph\nchanged line');
      await editor.press('Shift+Enter');
      await editor.press('Q');
      await expect(editor).toHaveValue('first paragraph\nchanged line\nQ');
      await loseReply(app, 'units.saveAndNext', true);
      await editor.press('Enter');
      const nextNotice = page.getByRole('alert').filter({
        hasText: locale === 'en-US' ? 'The result is unknown.' : '提交结果待确认',
      });
      await expect(nextNotice).toBeVisible();
      await expect(editor).toBeDisabled();
      await faultState(app, true);
      await nextNotice.getByRole('button', { name: /^(Retry save|重试保存)$/ }).click();
      await expect.poll(async () => (await units()).length).toBe(4);
      const fault = await faultState(app);
      expect(fault.ids).toHaveLength(2);
      expect(new Set(fault.ids).size).toBe(1);
      const after = await units();
      expect(after[0]!.text).toBe('first paragraph\nchanged line\nQ');
      expect(after[1]).toMatchObject({ text: '', startMs: null, endMs: null });
      const blank = page
        .locator(`.timeline-annotation[data-unit-id="${after[1]!.id}"] textarea`)
        .first();
      await expect(blank).toBeFocused();
      await blank.press('Enter');
      expect(await units()).toHaveLength(4);
      await page.screenshot({ path: test.info().outputPath(`1b7-multiline-${locale}.png`) });
      await desktopCall(page, session, 'units.undo', { manuscriptId });
      expect((await units()).map((row) => row.text)).toEqual([
        'first paragraph\nkeep line',
        'second paragraph',
        'third paragraph',
      ]);
      await desktopCall(page, session, 'units.redo', { manuscriptId });
      expect(await units()).toHaveLength(4);
      await page.getByRole('button', { name: /^(Transcripts|转写稿)$/ }).click();
      await page.getByRole('button', { name: /^1b7 writing/ }).click();
      for (const theme of ['light', 'dark']) {
        await page.evaluate((mode) => {
          document.documentElement.dataset.theme = mode;
        }, theme);
        await page.setViewportSize({ width: theme === 'dark' ? 900 : 1600, height: 900 });
        await page.screenshot({
          path: test.info().outputPath(`1b7-writing-${locale}-${theme}.png`),
        });
      }
    });
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1b7 pending group drag preview clear descendants assignment cancel and undo ${locale}`, async () => {
    await fixture(locale, async ({ page, app, session }) => {
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscripts.find((row) => row.title.und === 'Clip')!.id;
      const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
          manuscriptId,
        }),
        layerId = layers[0]!.id;
      const original = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      const pending = (
        await desktopCall<Unit[]>(page, session, 'units.createUntimed', {
          layerId,
          afterIds: [original[0]!.id],
          texts: ['pending paragraph for alignment'],
        })
      )[0]!;
      const sub = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId,
        key: 'child',
        name: { und: 'Child' },
        tierType: 'time-subdivision',
        contentType: 'transcription',
        hosts: [{ hostLayerId: layerId }],
      });
      const child = await desktopCall<Unit>(page, session, 'units.create', {
        layerId: sub.id,
        parentUnitId: original[1]!.id,
        startMs: 450,
        endMs: 700,
        text: 'child retained',
      });
      const packedLayer = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId,
        key: 'packed',
        name: { und: 'Packed untimed' },
        tierType: 'time-subdivision',
        contentType: 'transcription',
        hosts: [{ hostLayerId: layerId }],
      });
      const packed = await desktopCall<Unit[]>(page, session, 'units.createUntimed', {
        layerId: packedLayer.id,
        parentUnitId: original[0]!.id,
        texts: Array.from({ length: 30 }, (_, i) => `packed ${i}`),
      });
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      await page.getByRole('link', { name: transcription }).click();
      await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
      await expect(
        page.locator('.desktop-tx-alignment-list').filter({ hasText: 'packed 0' }),
      ).toBeVisible();
      await expect(page.getByRole('button', { name: 'packed 0', exact: true })).toBeVisible();
      expect(
        await desktopCall<Unit[]>(page, session, 'units.list', { layerId: packedLayer.id }),
      ).toEqual(packed);

      await page.getByRole('button', { name: pending.text, exact: true }).click();
      await page
        .locator('.desktop-tx-pending-group')
        .filter({ has: page.getByRole('button', { name: pending.text, exact: true }) })
        .getByRole('button', { name: /^(Assign time|补时间)$/ })
        .click();
      const mode = page.getByRole('region', { name: /^(Assign time|补时间)$/ });
      await expect(mode).toBeVisible();
      const before = await desktopCall(page, session, 'units.list', { layerId });
      const wave = page.locator('.desktop-tx-wave-stage'),
        box = await wave.boundingBox();
      if (!box) throw new Error('wave missing');
      await page.mouse.move(box.x + box.width * 0.2, box.y + 40);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.35, box.y + 40, { steps: 8 });
      const previewBox = await page
        .locator('.desktop-tx-wave-stage')
        .getByTestId('desktop-tx-create-preview')
        .boundingBox();
      if (!previewBox) throw new Error('alignment preview missing');
      expect(previewBox.y).toBeGreaterThanOrEqual(box.y);
      expect(previewBox.y + previewBox.height).toBeLessThanOrEqual(box.y + box.height + 1);
      const layerRanges = page.locator('.desktop-tx-alignment-layer-preview');
      expect(await layerRanges.count()).toBeGreaterThan(0);
      for (const frame of await layerRanges.all()) {
        const bounds = await frame.evaluate((node) => ({
          preview: node.getBoundingClientRect().toJSON(),
          lane: node.closest('.desktop-tx-lane')!.getBoundingClientRect().toJSON(),
        }));
        expect(bounds.preview.y).toBeGreaterThanOrEqual(bounds.lane.y);
        expect(bounds.preview.bottom).toBeLessThanOrEqual(bounds.lane.bottom);
      }
      await page.screenshot({ path: test.info().outputPath(`1b7-drag-preview-${locale}.png`) });
      await page.mouse.up();
      await expect(mode.getByLabel(/^(Start|开始)$/)).not.toHaveValue('');
      expect(await desktopCall(page, session, 'units.list', { layerId })).toEqual(before);
      await mode.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
      await expect(mode).toHaveCount(0);
      const card = (id: string) =>
        page
          .locator(
            `.timeline-annotation[data-unit-id="${id}"], .desktop-tx-alignment-list li[data-unit-id="${id}"]`,
          )
          .first();
      await card(original[1]!.id).click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Clear time alignment|解除时间对齐)$/ }).click();
      const clear = page.getByRole('dialog');
      await capturePanelThemes(clear, 'clear-alignment');
      await expect(clear).toContainText(child.text);
      await loseReply(app, 'units.clearAlignment');
      await clear.getByRole('button', { name: /^(Clear time alignment|解除时间对齐)$/ }).click();
      await expect(clear).toHaveCount(0);
      expect(await desktopCall(page, session, 'units.get', { id: child.id })).toMatchObject({
        startMs: null,
        endMs: null,
        text: 'child retained',
      });
      await card(pending.id).click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Assign time|补时间)$/ }).click();
      await mode.getByLabel(/^(Start|开始)$/).fill('0.9');
      await mode.getByLabel(/^(End|结束)$/).fill('0.909');
      await mode.getByRole('button', { name: /^(Save time|保存时间)$/ }).click();
      const shortRange = locale === 'en-US'
        ? 'The segment must be at least 10 milliseconds long.'
        : '句段时长不能少于 10 毫秒。';
      await expect(mode.getByRole('alert')).toHaveText(shortRange);
      await expect(page.locator('.transcription-toast').filter({ hasText: shortRange })).toHaveCount(0);
      if (process.env.JIEYU_PANEL_THEME_AUDIT === '1') {
        const end = mode.getByLabel(/^(End|结束)$/);
        await mode.getByLabel(/^(Start|开始)$/).focus();
        await page.keyboard.press('Tab');
        await expect(end).toBeFocused();
        await expect(end).toHaveCSS('box-shadow', /0px 0px 0px 3px$/);
      }
      await capturePanelThemes(mode, 'inline-assign-time-error');
      await expect(mode.getByLabel(/^(End|结束)$/)).toHaveValue('0.909');
      expect(await desktopCall(page, session, 'units.get', { id: pending.id })).toMatchObject({
        startMs: null,
        endMs: null,
      });
      await mode.getByLabel(/^(End|结束)$/).fill('9');
      await mode.getByRole('button', { name: /^(Save time|保存时间)$/ }).click();
      await expect(mode.getByRole('alert')).toContainText(locale === 'en-US' ? 'recording' : '录音');
      await expect(mode.getByLabel(/^(End|结束)$/)).toHaveValue('9');
      expect(await desktopCall(page, session, 'units.get', { id: pending.id })).toMatchObject({
        startMs: null,
        endMs: null,
      });
      await mode.getByLabel(/^(End|结束)$/).fill('1.1');
      await mode.getByRole('button', { name: /^(Save time|保存时间)$/ }).click();
      await expect(mode).toHaveCount(0);
      expect(await desktopCall(page, session, 'units.get', { id: pending.id })).toMatchObject({
        startMs: 900,
        endMs: 1100,
      });
      await card(pending.id).focus();
      await page.keyboard.press('ControlOrMeta+z');
      await expect
        .poll(() => desktopCall<Unit>(page, session, 'units.get', { id: pending.id }))
        .toMatchObject({ startMs: null, endMs: null });
      await page.screenshot({ path: test.info().outputPath(`1b7-alignment-${locale}.png`) });
      // Media-backed pending rows use their own editor; both entry points ignore the caret.
      const pendingRow = page.locator(
        `.desktop-tx-alignment-list li[data-unit-id="${pending.id}"]`,
      );
      await pendingRow.getByRole('button', { name: pending.text, exact: true }).click();
      const pendingEditor = pendingRow.locator('textarea');
      await pendingEditor.evaluate((field: HTMLTextAreaElement) => field.setSelectionRange(7, 7));
      await expect(pendingEditor).toHaveJSProperty('selectionStart', 7);
      const beforeSplit = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      const checkSplit = async () => {
        await expect
          .poll(() => desktopCall<Unit[]>(page, session, 'units.list', { layerId }))
          .toHaveLength(beforeSplit.length + 1);
        await expect(page.getByRole('dialog')).toHaveCount(0);
      };
      await pendingEditor.press('ControlOrMeta+Shift+s');
      await checkSplit();
      await page.getByRole('button', { name: /^(New transcript|新建转写稿)$/ }).focus();
      await page.keyboard.press('ControlOrMeta+z');
      await expect
        .poll(() => desktopCall<Unit[]>(page, session, 'units.list', { layerId }))
        .toHaveLength(beforeSplit.length);
      await pendingRow.click({ button: 'right', position: { x: 10, y: 10 } });
      await page.getByRole('menuitem', { name: /^(Split segment|拆分句段)$/ }).click();
      await checkSplit();
      const afterSplit = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      const oldIds = new Set(beforeSplit.map((unit) => unit.id));
      expect(
        afterSplit
          .filter((unit) => !oldIds.has(unit.id))
          .map((unit) => ({
            text: unit.text,
            startMs: unit.startMs,
            endMs: unit.endMs,
          })),
      ).toEqual([
        { text: pending.text, startMs: null, endMs: null },
        { text: '', startMs: null, endMs: null },
      ]);
    });
  });
  test(`1b7 recording bounds retained point list native import unlink undo and reopen ${locale}`, async () => {
    await fixture(locale, async ({ page, app, session, copy }) => {
      const manuscripts = await desktopCall<
        { id: string; title: Record<string, string>; mediaId: string | null }[]
      >(page, session, 'manuscripts.list', {});
      const manuscript = manuscripts.find((row) => row.title.und === 'Clip')!;
      const layer = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId: manuscript.id,
        key: 'kept-points',
        name: { und: 'Kept points' },
        tierType: 'time-aligned',
        contentType: 'point',
      });
      const point = await desktopCall<{ id: string }>(page, session, 'points.create', {
        layerId: layer.id,
        timeMs: 1500,
        label: 'retained point',
      });
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      await page.getByRole('link', { name: transcription }).click();
      await page.getByRole('button', { name: /^(Transcripts|转写稿)$/ }).click();
      await page
        .locator('.desktop-tx-context')
        .getByRole('button', { name: /^(Unlink recording|解除录音关联)$/ })
        .click();
      await capturePanelThemes(page.getByRole('dialog'), 'unlink-manuscript-media');
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Confirm unlink|确认解除)$/ })
        .click();
      await expect(page.locator('.desktop-tx-workspace')).toHaveClass(/is-no-audio/);
      const row = page
        .locator('.desktop-tx-retained-points')
        .locator(`[data-point-id="${point.id}"]`);
      await expect(row).toBeVisible();
      await expect(row.getByRole('spinbutton')).toHaveValue('1500');
      await expect(row.getByRole('button', { name: 'retained point', exact: true })).toBeVisible();
      const pointTime = row.getByRole('spinbutton');
      await capturePanelThemes(row, 'retained-point');
      await pointTime.fill('-1');
      await pointTime.press('Enter');
      await expect(pointTime).toHaveAttribute('aria-invalid', 'true');
      await expect(pointTime).toHaveAccessibleDescription(/milliseconds|毫秒/);
      await capturePanelThemes(row, 'retained-point-invalid');
      await pointTime.press('Escape');
      await expect(pointTime).toHaveValue('1500');
      await expect(pointTime).toHaveAttribute('aria-invalid', 'false');
      await expect(row.getByRole('alert')).toHaveCount(0);
      await row.getByRole('button', { name: 'retained point', exact: true }).click();
      const pointLabel = row.getByRole('textbox');
      await expect(pointLabel).toBeFocused();
      await expect(pointLabel).toHaveClass(/input/);
      await pointLabel.press('Escape');
      await expect(row.getByRole('button', {name:'retained point',exact:true})).toBeVisible();
      await documentAction(page, /^(Attach recording|关联录音)$/);
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      const mediaPicker = page.getByRole('dialog', {
        name: /^(Choose transcription media|选择转写媒体)$/,
      });
      await mediaPicker
        .getByRole('radio', { name: /take\.wav/ })
        .check();
      const useSelected = mediaPicker.getByRole('button', {
        name: /^(Use selected media|使用所选媒体)$/,
      });
      await useSelected.click();
      const alignment = page.getByTestId('source-alignment-bar');
      await expect(alignment.getByTestId('source-alignment-chip-danger')).toBeVisible();
      await alignment.getByTestId('source-alignment-end-check').check();
      await alignment.getByTestId('source-alignment-complete').click();
      await expect(page.getByTestId('source-alignment-delete-count')).toContainText(
        /(?:Delete|删除) 1$/,
      );
      await page.getByTestId('source-alignment-confirm-back').click();
      await alignment.getByRole('button', { name: /^(Cancel alignment|取消对齐)$/ }).click();
      await page.getByRole('button', { name: /^(Confirm cancel|确认取消对齐)$/ }).click();
      await expect(alignment).toHaveCount(0);
      await expect(page.locator('.desktop-tx-workspace')).toHaveClass(/is-no-audio/);
      expect(await desktopCall(page, session, 'points.get', { id: point.id })).toMatchObject({
        timeMs: 1500,
        label: 'retained point',
      });
      await documentAction(page, /^(Attach recording|关联录音)$/);
      await stubFolderDialog(app, join(copy, 'clip.wav'));
      await mediaPicker.getByRole('button', { name: /^(Import asset|导入资料)$/ }).click();
      const importDialog = page.getByRole('dialog', {
        name: /^(Import project asset|导入项目资料)$/,
      });
      const reuseExisting = importDialog.getByRole('radio', {
        name: /Reuse existing asset|复用已有资料/,
      });
      await expect(reuseExisting).toBeVisible();
      await reuseExisting.check();
      await expect(
        importDialog.getByRole('button', { name: assetEmbeddedImportSubmit }),
      ).toBeEnabled();
      await importDialog.getByRole('button', { name: assetEmbeddedImportSubmit }).click();
      await expect(mediaPicker.getByRole('radio', { name: /clip\.wav/ })).toBeChecked();
      await expect(useSelected).toBeEnabled();
      await mediaPicker.getByRole('button', { name: /^(Cancel|取消)$/ }).last().click();
      await page
        .locator('.desktop-tx-bar')
        .getByRole('button', { name: /^(New transcript|新建转写稿)$/ })
        .focus();
      await page.keyboard.press('ControlOrMeta+z');
      await expect
        .poll(() =>
          desktopCall<{ id: string; mediaId: string | null }[]>(
            page,
            session,
            'manuscripts.list',
            {},
          ),
        )
        .toContainEqual(
          expect.objectContaining({ id: manuscript.id, mediaId: manuscript.mediaId }),
        );
      await expect(page.locator('.desktop-tx-workspace')).not.toHaveClass(/is-no-audio/);
      expect(await desktopCall(page, session, 'points.get', { id: point.id })).toMatchObject({
        timeMs: 1500,
        label: 'retained point',
      });
      await page.screenshot({ path: test.info().outputPath(`1b7-retained-points-${locale}.png`) });
    });
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1b7 flag false keeps timed editing playback and undo ${locale}`, async () => {
    await fixture(locale, async ({ page, session }) => {
      await page.evaluate(async (path) => {
        const module = await import(path);
        Reflect.set(module.featureFlags, 'desktopTranscriptionUntimedEnabled', false);
      }, '/src/ai/config/featureFlags.ts');
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      const workspace = page.getByTestId('desktop-transcription-workspace');
      await expect(workspace).toHaveCount(0);
      await page.getByRole('link', { name: transcription }).click();
      await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
      // The context toggle and document menu share the Chinese label 转写稿.
      await expect(
        page.locator('.desktop-tx-context').getByRole('button', { name: /^(Transcripts|转写稿)$/ }),
      ).toBeVisible();
      await expect(workspace.locator('.desktop-tx-document-actions')).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^(Paste text|粘贴文字)$/ })).toHaveCount(0);
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const id = manuscripts.find((row) => row.title.und === 'Clip')!.id;
      const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId: id,
      });
      const layerId = layers[0]!.id,
        before = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      const first = page.locator(`.timeline-annotation[data-unit-id="${before[0]!.id}"]`).first();
      await first.click();
      await first.click();
      await first.locator('input').fill('flag-off edit');
      const second = page.locator(`.timeline-annotation[data-unit-id="${before[1]!.id}"]`).first();
      await second.click();
      await expect
        .poll(() => desktopCall<Unit>(page, session, 'units.get', { id: before[0]!.id }))
        .toMatchObject({
          text: 'flag-off edit',
          startMs: before[0]!.startMs,
          endMs: before[0]!.endMs,
        });
      await second.focus();
      await page.keyboard.press('ControlOrMeta+z');
      await expect
        .poll(() => desktopCall<Unit>(page, session, 'units.get', { id: before[0]!.id }))
        .toMatchObject({ text: before[0]!.text });
    });
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1b7 direct split keeps untimed children on the left and restores all children on undo ${locale}`, async () => {
    await fixture(locale, async ({ page, app, session }) => {
      const ms = await desktopCall<{ id: string }>(page, session, 'manuscripts.createText', {
        title: { und: '1b7 split tree' },
      });
      const rootLayer = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId: ms.id,
        key: 'root',
        name: { und: 'Root text' },
        tierType: 'time-aligned',
        contentType: 'transcription',
      });
      const root = await desktopCall<Unit>(page, session, 'units.create', {
        layerId: rootLayer.id,
        text: 'abcd',
      });
      const sub = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId: ms.id,
        key: 'child',
        name: { und: 'Child text' },
        tierType: 'time-subdivision',
        contentType: 'transcription',
        hosts: [{ hostLayerId: rootLayer.id }],
      });
      const children = [];
      for (const text of ['child left', 'child right'])
        children.push(
          await desktopCall<Unit>(page, session, 'units.create', {
            layerId: sub.id,
            parentUnitId: root.id,
            text,
          }),
        );
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      await page.getByRole('link', { name: transcription }).click();
      await page.getByRole('button', { name: /^(Transcripts|转写稿)$/ }).click();
      await page.getByRole('button', { name: /^1b7 split tree/ }).click();
      const card = page.locator(`.timeline-annotation[data-unit-id="${root.id}"]`).first();
      await card.click();
      await card.click();
      const editor = card.locator('textarea');
      await editor.press('Home');
      await editor.press('ArrowRight');
      await editor.press('ArrowRight');
      await loseReply(app, 'units.split', true);
      await editor.press('ControlOrMeta+Shift+s');
      const retry = page.getByRole('button', { name: /^(Retry save|重试保存)$/ });
      await expect(retry).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await faultState(app, true);
      await retry.click();
      await expect(retry).toHaveCount(0);
      const split = await desktopCall<Unit[]>(page, session, 'units.list', {
        layerId: rootLayer.id,
      });
      expect(split.map((row) => row.text)).toEqual(['abcd', '']);
      expect(split.every((row) => row.startMs === null && row.endMs === null)).toBe(true);
      for (const child of children)
        expect(await desktopCall(page, session, 'units.get', { id: child.id })).toMatchObject({
          parentUnitId: split[0]!.id,
        });
      await page
        .locator('.desktop-tx-bar')
        .getByRole('button', { name: /^(New transcript|新建转写稿)$/ })
        .focus();
      await page.keyboard.press('ControlOrMeta+z');
      await expect
        .poll(() => desktopCall<Unit[]>(page, session, 'units.list', { layerId: rootLayer.id }))
        .toHaveLength(1);
      for (const child of children)
        expect(await desktopCall(page, session, 'units.get', { id: child.id })).toMatchObject({
          parentUnitId: root.id,
        });
      const childCard = page
        .locator(`.timeline-annotation[data-unit-id="${children[0]!.id}"]`)
        .first();
      await childCard.click();
      await childCard.click();
      await childCard.locator('textarea').press('Enter');
      await expect
        .poll(() => desktopCall<Unit[]>(page, session, 'units.list', { layerId: sub.id }))
        .toHaveLength(3);
      const childRows = await desktopCall<Unit[]>(page, session, 'units.list', { layerId: sub.id });
      const blank = childRows[1]!;
      expect(blank).toMatchObject({ text: '', parentUnitId: root.id, startMs: null, endMs: null });
      await expect(
        page.locator(`.timeline-annotation[data-unit-id="${blank.id}"] textarea`).first(),
      ).toBeFocused();
      await page.getByRole('button', { name: /^(Paste text|粘贴文字)$/ }).click();
      await page.getByRole('dialog').getByRole('textbox').fill('pasted child');
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Create 1 paragraphs|新建 1 段)$/ })
        .click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(
        (await desktopCall<Unit[]>(page, session, 'units.list', { layerId: sub.id })).map((row) => [
          row.text,
          row.parentUnitId,
        ]),
      ).toEqual([
        ['child left', root.id],
        ['', root.id],
        ['pasted child', root.id],
        ['child right', root.id],
      ]);
      expect(
        await desktopCall<Unit[]>(page, session, 'units.list', { layerId: rootLayer.id }),
      ).toHaveLength(1);
      const pasted = (
        await desktopCall<Unit[]>(page, session, 'units.list', { layerId: sub.id })
      ).find((row) => row.text === 'pasted child')!;
      const pastedEditor = page
        .locator(`.timeline-annotation[data-unit-id="${pasted.id}"] textarea`)
        .first();
      await expect(pastedEditor).toBeFocused();
      await pastedEditor.press('Home');
      for (let i = 0; i < 6; i++) await pastedEditor.press('ArrowRight');
      await pastedEditor.press('ControlOrMeta+Shift+s');
      await expect
        .poll(() => desktopCall<Unit[]>(page, session, 'units.list', { layerId: sub.id }))
        .toHaveLength(5);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(
        (await desktopCall<Unit[]>(page, session, 'units.list', { layerId: sub.id })).map((row) => [
          row.text,
          row.parentUnitId,
        ]),
      ).toEqual([
        ['child left', root.id],
        ['', root.id],
        ['pasted child', root.id],
        ['', root.id],
        ['child right', root.id],
      ]);
    });
  });
}

test('1b7 compact editor and wheel reach later text paragraphs', async () => {
  await fixture('zh-CN', async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 1000 });
    await documentAction(page, /^(New transcript|新建转写稿)$/);
    await page
      .getByRole('dialog')
      .getByLabel(/^(Transcript name \(required\)|转写稿名称（必填）)$/)
      .fill('scroll draft');
    await page.getByRole('dialog').getByRole('button', { name: confirm }).click();
    await page.getByRole('button', { name: /^(Add first paragraph|添加第一段)$/ }).click();
    await page
      .locator('.timeline-annotation textarea')
      .fill('旁支：Tana、Capacities、Reflect、Logseq、Roam（结构／双向链接强）。'.repeat(4));
    await page.locator('.timeline-annotation textarea').press('Tab');
    await page.getByRole('button', { name: /^(Paste text|粘贴文字)$/ }).click();
    await page.getByRole('dialog').getByRole('textbox').fill('后面的语段也要能编辑\n\n最后一段');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^(Create 2 paragraphs|新建 2 段)$/ })
      .click();
    const firstCard = page.locator('.desktop-tx-lane .timeline-annotation').first();
    await firstCard.click();
    await firstCard.click();
    const editor = firstCard.locator('textarea');
    await expect(editor).toBeVisible();
    expect((await editor.boundingBox())!.height).toBeLessThan(100);
    const body = page.locator('.desktop-tx-lane__body').first();
    await editor.hover();
    await page.keyboard.down('Control');
    const zoom = page.locator('.desktop-tx-zoom-pct');
    for (let step = 0; step < 5; step++) {
      const before = await zoom.innerText();
      await page.mouse.wheel(0, -900);
      await expect.poll(() => zoom.innerText()).not.toBe(before);
    }
    await page.keyboard.up('Control');
    await expect(zoom).toHaveText('200%');
    await expect
      .poll(() => body.evaluate((el) => el.scrollWidth - el.clientWidth))
      .toBeGreaterThan(100);
    await body.evaluate((el) => {
      el.scrollLeft = 0;
    });
    await editor.hover();
    await page.mouse.wheel(500, 0);
    await expect.poll(() => body.evaluate((el) => el.scrollLeft)).toBeGreaterThan(100);
    await editor.fill(Array.from({ length: 20 }, (_, i) => `line ${i}`).join('\n'));
    await editor.hover();
    const before = await body.evaluate((el) => el.scrollLeft);
    await page.mouse.wheel(0, 200);
    await expect.poll(() => editor.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    expect(await body.evaluate((el) => el.scrollLeft)).toBe(before);
    await editor.press('Escape');
    await body.hover();
    await page.mouse.wheel(2000, 0);
    // desktop-selector-data: pasted paragraph text identifies the last synthetic segment.
    const later = page
      .locator('.desktop-tx-lane .timeline-annotation')
      .filter({ hasText: '最后一段' });
    await later.click();
    await later.click();
    await expect(later.locator('textarea')).toBeFocused();
    await page.screenshot({ path: test.info().outputPath('1b7-compact-editor-scroll.png') });
  });
});

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1b7 start empty without a recording creates a text manuscript ${locale}`, async () => {
    const title = `jieyu-1b7-empty-${crypto.randomUUID()}`;
    let folder = '';
    let app = await launch('1b7-empty', undefined, undefined, [], locale);
    try {
      const parent = mkdtempSync(join(tmpdir(), 'jieyu-1b7-empty-'));
      folder = join(parent, title);
      let page = await app.firstWindow();
      await page.setViewportSize({ width: 1600, height: 1000 });
      await page.getByRole('link', { name: transcription }).click();
      const empty = page.getByTestId('desktop-no-audio');
      await expect(page.getByTestId('desktop-text-axis-status')).toHaveCount(0);
      await expect(page.getByTestId('desktop-zoom')).toHaveCount(0);
      await expect(page.locator('.desktop-tx-document-actions')).toHaveCount(0);
      await expect(
        empty.getByRole('heading', { name: /^(Start transcribing|开始转写)$/ }),
      ).toBeVisible();
      await expect(
        empty.getByRole('button', { name: /^(Import recording…|导入录音…)$/ }),
      ).toBeVisible();
      await empty.getByRole('button', { name: /^(New transcript|新建转写稿)$/ }).click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Cancel|取消)$/ })
        .filter({ hasText: /^(Cancel|取消)$/ })
        .click();
      await expect(empty).toBeVisible();
      await empty.getByRole('button', { name: /^(New transcript|新建转写稿)$/ }).click();
      await completeProjectCreation(page, app, folder.slice(0, folder.lastIndexOf('/')), title);
      await prepareManuscriptForm(page);
      await loseReply(app, 'manuscripts.createConfigured', true);
      await page
        .getByRole('dialog')
        .getByLabel(/^(Transcript name \(required\)|转写稿名称（必填）)$/)
        .fill(title);
      await page.getByRole('dialog').getByRole('button', { name: confirm }).click();
      const checkCreation=page.getByRole('button',{name:/^(Check save result|查询保存结果)$/});
      await expect(checkCreation).toBeEnabled();
      await app.evaluate(main=>{
        const host=main as unknown as {ipcMain:{on(name:string,callback:(event:unknown,result:unknown)=>void):void}};
        (globalThis as {unknownCreationClose?:string[]}).unknownCreationClose=[];
        host.ipcMain.on('desktop:flush-close-result',(_event,result)=>(globalThis as {unknownCreationClose?:string[]}).unknownCreationClose?.push(String(result)));
      });
      const window=await app.browserWindow(page);
      await window.evaluate(win=>win.close());
      await expect.poll(()=>app.evaluate(()=>(globalThis as {unknownCreationClose?:string[]}).unknownCreationClose ?? [])).toContain('stay');
      expect(await window.evaluate(win=>win.isDestroyed())).toBe(false);
      await expect(checkCreation).toBeEnabled();
      await faultState(app,true);
      await checkCreation.click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      const session = await chosenSessionId(app);
      const manuscripts = await desktopCall<{ id: string; mediaId: string | null }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      expect(manuscripts).toHaveLength(1);
      expect(manuscripts[0]!.mediaId).toBeNull();
      expect(await desktopCall(page, session, 'layers.list', {manuscriptId: manuscripts[0]!.id})).toHaveLength(1);
      expect(await desktopCall(page, session, 'media.list', {})).toEqual([]);
      await expect(page.getByTestId('desktop-playback-bar')).toBeVisible();
      await expect(page.getByTestId('desktop-text-axis-status')).toHaveCount(0);
      await expect(page.getByTestId('desktop-zoom')).toHaveCount(0);
      await page.screenshot({ path: test.info().outputPath(`1b7-empty-start-${locale}.png`) });
      const emptyText = page.getByTestId('desktop-empty-text');
      await expect(emptyText).toBeVisible();
      await expect(page.getByTestId('desktop-playback-bar')).toBeVisible();
      await expect(page.getByTestId('desktop-text-axis-status')).toHaveCount(0);
      await expect(page.getByTestId('desktop-zoom')).toHaveCount(0);
      await expect(page.locator('.desktop-tx-lane__track')).toBeVisible();
      await expect(page.locator('.desktop-tx-layer-label .desktop-tx-layer-name')).toHaveText(
        /^(Transcription|转写)$/,
      );
      await expect
        .poll(async () => {
          const label = await page.locator('.desktop-tx-layer-label').boundingBox();
          const pane = await page.locator('.app-side-pane').boundingBox();
          return label !== null && pane !== null && label.x >= pane.x + pane.width - 1;
        })
        .toBe(true);
      await page.screenshot({ path: test.info().outputPath(`1b7-empty-layer-${locale}.png`) });
      await page.getByRole('button', { name: /^(Add first paragraph|添加第一段)$/ }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      const editor = page.locator('.timeline-annotation textarea');
      await expect(editor).toBeFocused();
      await expect(page.getByTestId('desktop-zoom')).toBeVisible();
      await editor.fill('first drafted paragraph');
      await editor.press('Tab');
      await expect(emptyText).toHaveCount(0);
      const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId: manuscripts[0]!.id,
      });
      const units = await desktopCall<Unit[]>(page, session, 'units.list', {
        layerId: layers[0]!.id,
      });
      expect(units).toHaveLength(1);
      expect(units[0]).toMatchObject({
        text: 'first drafted paragraph',
        startMs: null,
        endMs: null,
      });
      const savedManuscripts = await desktopCall(page, session, 'manuscripts.list', {});
      await app.close();
      app = await launch('1b7-empty-reopen', undefined, undefined, [], locale);
      page = await app.firstWindow();
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      await page.locator('main').getByRole('button', { name: openFolder }).click();
      const reopened = await chosenSessionId(app);
      expect(await desktopCall(page, reopened, 'manuscripts.list', {})).toEqual(savedManuscripts);
      expect(await desktopCall(page, reopened, 'media.list', {})).toEqual([]);
      expect(await desktopCall(page, reopened, 'units.list', { layerId: layers[0]!.id })).toEqual(
        units,
      );
    } finally {
      await app.close();
      if (folder) rmSync(folder, { recursive: true, force: true });
    }
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1b7 outside plus inserts at its own segment and header keeps batch controls ${locale}`, async () => {
    await fixture(locale, async ({ page, session }) => {
      await documentAction(page, /^(New transcript|新建转写稿)$/);
      await page
        .getByRole('dialog')
        .getByLabel(/^(Transcript name \(required\)|转写稿名称（必填）)$/)
        .fill('outside add');
      await page.getByRole('dialog').getByRole('button', { name: confirm }).click();
      await expect(page.getByTestId('desktop-playback-bar')).toBeVisible();
      await page.getByRole('button', { name: /^(Add first paragraph|添加第一段)$/ }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.locator('.timeline-annotation textarea').fill('alpha');
      await page.locator('.timeline-annotation textarea').press('Tab');
      const header = page.getByTestId('desktop-playback-bar');
      await expect(header.getByRole('button', { name: /^(Play|播放)$/ })).toHaveCount(0);
      await expect(header.getByRole('button', { name: /^(Paste text|粘贴文字)$/ })).toBeVisible();
      await expect(
        header.getByRole('button', { name: /^(Reorder paragraphs|调整语段顺序)$/ }),
      ).toHaveCount(0);
      await expect(
        header.getByRole('button', { name: /^(Add paragraph|添加句段)$/ }),
      ).toBeVisible();
      await header.getByRole('button', { name: /^(Paste text|粘贴文字)$/ }).click();
      await page.getByRole('dialog').getByRole('textbox').fill('bravo\n\ncharlie');
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Create 2 paragraphs|新建 2 段)$/ })
        .click();
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscripts.find((row) => row.title.und === 'outside add')!.id;
      const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId,
      });
      const units = () =>
        desktopCall<Unit[]>(page, session, 'units.list', { layerId: layers[0]!.id });
      const before = await units();
      await expect(
        desktopCall(page, session, 'units.reorder', {
          unitIds: [before[0]!.id],
          afterId: before[1]!.id,
          operationId: crypto.randomUUID(),
        }),
      ).rejects.toThrow('paragraph reordering has been removed');
      expect(await units()).toEqual(before);
      const card = (id: string) =>
        page
          .locator(
            `.timeline-annotation[data-unit-id="${id}"], .desktop-tx-alignment-list li[data-unit-id="${id}"]`,
          )
          .first();
      const add = (id: string) =>
        card(id)
          .locator('..')
          .getByRole('button', { name: /^(Add paragraph after this one|在此段后添加句段)$/ });
      const nextLeft = (await card(before[2]!.id).boundingBox())!.x;
      await card(before[1]!.id).hover();
      const button = add(before[1]!.id);
      await expect(button).toBeInViewport();
      const fieldBox = (await card(before[1]!.id).boundingBox())!;
      const addBox = (await button.boundingBox())!;
      expect(addBox.x - fieldBox.x - fieldBox.width).toBeGreaterThanOrEqual(7);
      expect((await card(before[2]!.id).boundingBox())!.x).toBe(nextLeft);
      await page.screenshot({ path: test.info().outputPath(`1b7-add-default-${locale}.png`) });
      await button.hover();
      await page.screenshot({ path: test.info().outputPath(`1b7-add-hover-${locale}.png`) });
      await card(before[0]!.id).click();
      await card(before[0]!.id).click();
      await card(before[0]!.id).locator('textarea').fill('alpha edited');
      await card(before[1]!.id).hover();
      await button.click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect.poll(async () => (await units()).length).toBe(before.length + 1);
      const created = (await units()).find((row) => !before.some((old) => old.id === row.id))!;
      expect(created).toMatchObject({ text: '', startMs: null, endMs: null });
      const editor = card(created.id).locator('textarea');
      await expect(editor).toBeFocused();
      await expect(editor).toHaveAttribute('rows', '1');
      const lineBox = (await editor.boundingBox())!;
      const editBox = (await card(created.id).boundingBox())!;
      expect(lineBox.height).toBeLessThan(35);
      expect(
        Math.abs(lineBox.y + lineBox.height / 2 - editBox.y - editBox.height / 2),
      ).toBeLessThan(2);
      const blankBox = (await card(created.id).boundingBox())!;
      expect(blankBox.width).toBeGreaterThanOrEqual(200);
      expect(blankBox.width).toBeLessThanOrEqual(360);
      await editor.fill('你好');
      await editor.press('Tab');
      await expect
        .poll(async () => (await units()).map((row) => row.text))
        .toEqual(['alpha edited', 'bravo', '你好', 'charlie']);
      expect((await card(created.id).boundingBox())!.width).toBeLessThanOrEqual(360);
      await card(before[0]!.id).press('Tab');
      const keyboardAdd = add(before[0]!.id);
      await expect(keyboardAdd).toBeFocused();
      await keyboardAdd.press('Space');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect.poll(async () => (await units()).length).toBe(5);
      const keyboardCreated = (await units())[1]!;
      await expect(card(keyboardCreated.id).locator('textarea')).toBeFocused();
      await card(keyboardCreated.id).locator('textarea').fill('after alpha');
      await card(keyboardCreated.id).locator('textarea').press('Tab');
      await expect
        .poll(async () => (await units()).map((row) => row.text))
        .toEqual(['alpha edited', 'after alpha', 'bravo', '你好', 'charlie']);
      expect((await units()).every((row) => row.startMs === null && row.endMs === null)).toBe(true);
      const scroller = page.locator('.desktop-tx-lane__body').first();
      await expect
        .poll(() => scroller.evaluate((el) => el.scrollWidth > el.clientWidth))
        .toBe(false);
      await page.setViewportSize({ width: 600, height: 1000 });
      await expect
        .poll(() => scroller.evaluate((el) => el.scrollWidth > el.clientWidth))
        .toBe(true);
      await scroller.hover();
      await page.mouse.wheel(800, 0);
      await expect.poll(() => scroller.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
      await expect(card(before[2]!.id)).toBeInViewport();
      await page.setViewportSize({ width: 1600, height: 1000 });
      if (locale === 'zh-CN') {
        await page.setViewportSize({ width: 900, height: 900 });
        await page.evaluate(() => {
          document.documentElement.dataset.theme = 'dark';
        });
      }
      const headerBox = (await header.boundingBox())!;
      for (const label of [/^(Paste text|粘贴文字)$/]) {
        const box = (await header.getByRole('button', { name: label }).boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(headerBox.y + headerBox.height);
      }
      await page.screenshot({ path: test.info().outputPath(`1b7-outside-add-${locale}.png`) });
    });
  });
}

async function cancelBeforeAutosave(
  page: Page,
  editor: Locator,
  readDraft: () => Promise<unknown>,
  text: string,
) {
  // Pause renderer time while IPC still writes and reads the real SQLite draft.
  const now = new Date();
  await page.clock.install({ time: now });
  await page.clock.pauseAt(new Date(now.getTime() + 1000));
  try {
    await editor.fill(text);
    await expect.poll(readDraft).toMatchObject({ rawInput: text });
    await editor.press('Escape');
    await expect.poll(readDraft).toBeNull();
  } finally {
    await page.clock.resume();
  }
}

test('1b7 Escape discards pending input while saved text is reverted by undo', async () => {
  await fixture('en-US', async ({ page, session }) => {
    await documentAction(page, /^(New transcript|新建转写稿)$/);
    await page.getByRole('dialog').getByLabel('Transcript name (required)').fill('Escape save boundary');
    await page.getByRole('dialog').getByRole('button', { name: confirm }).click();
    await page.getByRole('button', { name: 'Add first paragraph' }).click();
    const editor = page.locator('.timeline-annotation textarea');
    await editor.fill('original');
    await editor.press('Tab');
    const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
      page,
      session,
      'manuscripts.list',
      {},
    );
    const manuscriptId = manuscripts.find((row) => row.title.und === 'Escape save boundary')!.id;
    const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
      manuscriptId,
    });
    const units = () =>
      desktopCall<Unit[]>(page, session, 'units.list', { layerId: layers[0]!.id });
    await expect.poll(async () => (await units())[0]?.text).toBe('original');
    const id = (await units())[0]!.id;
    const card = page
      .locator(
        `.timeline-annotation[data-unit-id="${id}"], .desktop-tx-alignment-list li[data-unit-id="${id}"]`,
      )
      .first();
    await cancelBeforeAutosave(
      page,
      editor,
      () => desktopCall(page, session, 'units.readTextDraft', { unitId: id, textLayerId: layers[0]!.id }),
      'original temporary',
    );
    await expect(card).toHaveText('original');
    expect((await units())[0]!.text).toBe('original');
    await card.click();
    await editor.fill('original automatically saved');
    await expect.poll(async () => (await units())[0]?.text).toBe('original automatically saved');
    await editor.press('Escape');
    await expect(card).toHaveText('original automatically saved');
    expect((await units())[0]!.text).toBe('original automatically saved');
    await page.getByRole('button', { name: 'New transcript', exact: true }).focus();
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(async () => (await units())[0]?.text).toBe('original');
    expect(await units()).toHaveLength(1);
  });
});

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1b7 selected untimed paragraphs merge in order cancel undo redo and reopen ${locale}`, async () => {
    await fixture(locale, async ({ page, session }) => {
      await documentAction(page, /^(New transcript|新建转写稿)$/);
      await page
        .getByRole('dialog')
        .getByLabel(/^(Transcript name \(required\)|转写稿名称（必填）)$/)
        .fill('selected untimed merge');
      await page.getByRole('dialog').getByRole('button', { name: confirm }).click();
      await page.getByRole('button', { name: /^(Paste text|粘贴文字)$/ }).click();
      await page.getByRole('dialog').getByRole('textbox').fill('left\n\nmiddle\n\nright\n\ntail');
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Create 4 paragraphs|新建 4 段)$/ })
        .click();
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscripts.find(
        (row) => row.title.und === 'selected untimed merge',
      )!.id;
      const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId,
      });
      const units = () =>
        desktopCall<Unit[]>(page, session, 'units.list', { layerId: layers[0]!.id });
      const before = await units();
      const card = (id: string) =>
        page
          .locator(
            `.timeline-annotation[data-unit-id="${id}"], .desktop-tx-alignment-list li[data-unit-id="${id}"]`,
          )
          .first();
      await page.locator('.timeline-annotation textarea').press('Escape');
      await card(before[1]!.id).click();
      await card(before[0]!.id).click({ modifiers: ['ControlOrMeta'] });
      await card(before[0]!.id).click({ button: 'right' });
      const action = page.getByRole('menuitem', { name: /^(Merge 2 segments|合并 2 个句段)/ });
      await expect(action).toBeEnabled();
      await action.click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Cancel|取消)$/ })
        .last()
        .click();
      expect(await units()).toEqual(before);
      await card(before[0]!.id).click({ button: 'right' });
      await action.click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Merge|合并)$/ })
        .click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect
        .poll(async () => (await units()).map((row) => row.text))
        .toEqual(['left middle', 'right', 'tail']);
      expect((await units()).every((row) => row.startMs === null && row.endMs === null)).toBe(true);
      const unchanged = (rows: Unit[]) => rows.map(({ sortOrder: _order, ...row }) => row);
      expect(unchanged((await units()).slice(1))).toEqual(unchanged(before.slice(2)));
      await page
        .getByRole('button', { name: /^(New transcript|新建转写稿)$/, exact: true })
        .focus();
      await page.keyboard.press('ControlOrMeta+z');
      await expect.poll(units).toEqual(before);
      await page.keyboard.press('ControlOrMeta+Shift+z');
      await expect
        .poll(async () => (await units()).map((row) => row.text))
        .toEqual(['left middle', 'right', 'tail']);
    });
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1b7 approved recording dialog and mixed alignment queue ${locale}`, async () => {
    await fixture(locale, async ({ page, session }) => {
      await documentAction(page, /^(New transcript|新建转写稿)$/);
      await page
        .getByRole('dialog')
        .getByLabel(/^(Transcript name \(required\)|转写稿名称（必填）)$/)
        .fill('Mixed alignment layout');
      await page.getByRole('dialog').getByRole('button', { name: confirm }).click();
      const manuscript = (
        await desktopCall<{ id: string; title: Record<string, string> }[]>(
          page,
          session,
          'manuscripts.list',
          {},
        )
      ).find((item) => item.title.und === 'Mixed alignment layout')!;
      const owner = (
        await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
          manuscriptId: manuscript.id,
        })
      )[0]!;
      const units = await desktopCall<Unit[]>(page, session, 'units.createUntimed', {
        layerId: owner.id,
        texts: Array.from({ length: 11 }, (_, i) => `synthetic paragraph ${i + 1}`),
      });
      const translation = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId: manuscript.id,
        key: 'mixed-translation',
        name: { und: 'Translation' },
        tierType: 'symbolic-association',
        contentType: 'translation',
        hosts: [{ hostLayerId: owner.id }],
      });
      await desktopCall(page, session, 'units.updateText', {
        unitId: units[0]!.id,
        textLayerId: translation.id,
        text: 'synthetic translation',
      });
      await desktopCall(page, session, 'recordings.createPair', {
        hostLayerId: owner.id,
        kind: 'oral',
        audioName: { und: 'Oral translation' },
        textName: { und: 'Oral text' },
      });
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      await page.getByRole('link', { name: transcription }).click();
      await page.getByRole('button', { name: /^(Transcripts|转写稿)$/ }).click();
      await page.getByRole('button', { name: /^Mixed alignment layout/ }).click();
      await documentAction(page, /^(Attach recording|关联录音)$/);
      const dialog = page.getByRole('dialog', {
        name: /^(Choose transcription media|选择转写媒体)$/,
      });
      const attach = dialog.getByRole('button', { name: /^(Use selected media|使用所选媒体)$/ });
      await expect(attach).toBeDisabled();
      await page.screenshot({
        path: test.info().outputPath(`approved-recording-dialog-${locale}.png`),
      });
      await dialog.getByRole('radio', { name: /clip.wav/ }).check();
      await attach.click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
      const list = page.locator('.desktop-tx-alignment-list');
      await expect(list).toHaveCount(1);
      await expect(list.locator('ol > li')).toHaveCount(11);
      await page
        .locator(`[data-layer-id="${owner.id}"] > .desktop-tx-layer-label`)
        .click({ button: 'right' });
      await expect(page.locator('.desktop-tx-layer-menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('.timeline-annotation')).toHaveCount(0);
      await expect(list.locator('.desktop-tx-alignment-list__head')).toHaveCount(0);
      await expect(list.getByRole('button', { name: /^(Assign time|补时间)$/ })).toHaveCount(0);
      const wave = page.locator('.desktop-tx-waveband');
      await expect(wave).toHaveCSS('height', '224px');
      await expect(wave.locator('.desktop-tx-wave-host')).toHaveCSS('height', '224px');
      await list.getByRole('button', { name: 'synthetic paragraph 1', exact: true }).click();
      await expect(
        list.getByRole('button', { name: 'synthetic translation', exact: true }),
      ).toBeVisible();
      await expect(list.locator('[data-related-layer]')).toHaveCount(2);
      await list.getByRole('button', { name: 'synthetic translation', exact: true }).click();
      const editor = list.getByRole('textbox', { name: 'Translation' });
      await editor.fill('edited synthetic translation');
      await editor.press('Tab');
      await expect
        .poll(
          async () =>
            (
              await desktopCall<Unit[]>(page, session, 'units.list', { layerId: translation.id })
            ).find((unit) => unit.id === units[0]!.id)?.text,
        )
        .toBe('edited synthetic translation');
      await editor.press('Escape');
      await expect(editor).toHaveCount(0);
      await expect(list.getByRole('button', { name: 'edited synthetic translation', exact: true })).toBeVisible();
      await page.screenshot({ path: test.info().outputPath(`approved-all-pending-${locale}.png`) });
      // Wheel must scroll this list while the waveform stays fixed.
      const rows = list.locator('ol');
      const waveTop = (await wave.boundingBox())!.y;
      await expect.poll(() => rows.evaluate((node) => node.scrollHeight - node.clientHeight)).toBeGreaterThan(0);
      await rows.hover({ position: { x: 8, y: 8 } });
      await page.mouse.wheel(0, 800);
      await expect.poll(() => rows.evaluate((node) => node.scrollTop)).toBeGreaterThan(0);
      expect((await wave.boundingBox())!.y).toBe(waveTop);
      for (let i = 0; i < 3; i++) {
        const button = list.getByRole('button', { name: units[i]!.text, exact: true });
        await button.scrollIntoViewIfNeeded();
        if ((await button.getAttribute('aria-pressed')) !== 'true') await button.click();
        if (i === 0) await capturePanelThemes(list.locator(`li[data-unit-id="${units[i]!.id}"]`), 'pending-assign');
        await list.getByRole('button', { name: /^(Assign time|补时间)$/ }).click();
        const mode = page.getByRole('region', { name: /^(Assign time|补时间)$/ });
        await expect(
          list
            .locator(`li[data-unit-id="${units[i]!.id}"]`)
            .getByRole('region', { name: /^(Assign time|补时间)$/ }),
        ).toBeVisible();
        if (i === 0) await capturePanelThemes(mode, 'pending-time-fields');
        const controls = await mode
          .locator('input, button')
          .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().y));
        expect(Math.max(...controls) - Math.min(...controls)).toBeLessThan(2);
        await mode.getByLabel(/^(Start|开始)$/).fill(String(i * 0.2));
        await mode.getByLabel(/^(End|结束)$/).fill(String(i * 0.2 + 0.1));
        if (i === 0) {
          await page.setViewportSize({ width: 900, height: 800 });
          const narrowY = await mode
            .locator('input, button')
            .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().y));
          expect(Math.max(...narrowY) - Math.min(...narrowY)).toBeLessThan(2);
          await page.setViewportSize({ width: 1600, height: 1000 });
          await page.screenshot({
            path: test.info().outputPath(`approved-inline-assignment-${locale}.png`),
          });
        }
        await mode.getByRole('button', { name: /^(Save time|保存时间)$/ }).click();
        await expect(mode).toHaveCount(0);
        await expect(list.locator('ol > li')).toHaveCount(10 - i);
        await expect(page.locator('.timeline-annotation')).toHaveCount((i + 1) * 3);
      }
      await list.getByRole('button', { name: units[3]!.text, exact: true }).click();
      const expandPanel = page.getByRole('button', {
        name: /^(Expand feature panel|展开功能面板)$/,
      });
      if (await expandPanel.isVisible()) await expandPanel.click();
      await expect(page.getByRole('progressbar')).toHaveAttribute('value', '3');
      await expect
        .poll(async () => (await page.locator('.desktop-tx-context').boundingBox())?.width ?? 0)
        .toBeGreaterThanOrEqual(200);
      await page.screenshot({
        path: test.info().outputPath(`approved-mixed-alignment-${locale}.png`),
      });
      await expect(page.locator('.desktop-tx-aligned-time')).toHaveCount(0);
      await expect(page.locator('.desktop-tx-lane > .desktop-tx-layer-label')).toHaveCount(3);
      const stored = await desktopCall<Unit[]>(page, session, 'units.list', { layerId: owner.id });
      expect(stored.slice(0, 3).map((unit) => [unit.startMs, unit.endMs])).toEqual([
        [0, 100],
        [200, 300],
        [400, 500],
      ]);
      expect(stored.slice(3).every((unit) => unit.startMs === null && unit.endMs === null)).toBe(
        true,
      );
      await page.getByRole('button', { name: /^(New transcript|新建转写稿)$/ }).focus();
      await page.keyboard.press('ControlOrMeta+z');
      await expect(list.locator('ol > li')).toHaveCount(9);
      await expect(page.locator('.timeline-annotation')).toHaveCount(6);
      await page.keyboard.press('ControlOrMeta+Shift+z');
      await expect(list.locator('ol > li')).toHaveCount(8);
      await expect(page.locator('.timeline-annotation')).toHaveCount(9);
      await page.setViewportSize({ width: 900, height: 800 });
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'dark';
      });
      await page.screenshot({
        path: test.info().outputPath(`approved-mixed-alignment-narrow-dark-${locale}.png`),
      });
      expect(
        await page
          .locator('.desktop-tx-workspace')
          .evaluate((node) => node.scrollWidth <= node.clientWidth),
      ).toBe(true);
    });
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1b7 centered paragraphs show metadata immediately after editing ${locale}`, async () => {
    await fixture(locale, async ({ page, session }) => {
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscripts.find((m) => m.title.und === 'Clip')!.id;
      const [layer] = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId,
      });
      const layerId = layer!.id;
      const [unit] = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      const speaker = await desktopCall<{ id: string }>(page, session, 'speakers.create', {
        operationId: globalThis.crypto.randomUUID(),
        name: '张三',
      });
      await desktopCall(page, session, 'speakers.assign', {
        unitIds: [unit!.id],
        speakerId: speaker.id,
      });
      await desktopCall(page, session, 'units.updateText', {
        unitId: unit!.id,
        textLayerId: layerId,
        text: '继续测试',
      });
      await desktopCall(page, session, 'layers.setHeight', { id: layerId, laneHeight: 150 });
      await documentAction(page, /^(Unlink recording|解除录音关联)$/);
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Confirm unlink|确认解除)$/ })
        .click();
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      await page.getByRole('link', { name: transcription }).click();
      const card = page.locator(`.timeline-annotation[data-unit-id="${unit!.id}"]`).first();
      const centered = async (selector: string) => {
        await expect
          .poll(() =>
            card.evaluate((n, sel) => {
              const field = n.querySelector(sel)!.getBoundingClientRect(),
                box = n.getBoundingClientRect();
              return Math.abs(field.y + field.height / 2 - box.y - box.height / 2);
            }, selector),
          )
          .toBeLessThan(2);
      };
      await centered('.timeline-annotation-text');
      expect(
        await card.evaluate(
          (n) =>
            n.querySelector('[data-testid="speaker-name"]')!.getBoundingClientRect().left -
            n.getBoundingClientRect().left -
            parseFloat(getComputedStyle(n).borderLeftWidth),
        ),
      ).toBeCloseTo(4, 0);
      const editor = card.locator('textarea');
      const openEditor = async () => {
        await card.click();
        await expect(card).toHaveClass(/timeline-annotation-selected/);
        if (!(await editor.isVisible())) await card.click();
        await expect(editor).toBeFocused();
      };
      await openEditor();
      await centered('textarea');
      await card.click({ button: 'right', position: { x: 4, y: 4 } });
      await page.getByRole('menuitem', { name: /^(Certainty|确信程度)$/ }).hover();
      await page.getByRole('menuitemradio', { name: /^Certain|^确定/ }).click();
      await expect(card.locator('textarea')).toHaveCount(0);
      await expect(card.locator('.timeline-annotation-self-certainty--certain')).toBeVisible();
      await centered('.timeline-annotation-text');
      await openEditor();
      await editor.fill('安全保存后添加备注');
      await card.click({ button: 'right', position: { x: 4, y: 4 } });
      await page.getByRole('menuitem', { name: /^(Add note|添加备注)$/ }).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByRole('textbox', { name: /Content|内容/ }).fill('立即显示备注');
      await dialog.getByRole('button', { name: /^(Save note|保存备注)$/ }).click();
      await expect(card.locator('.timeline-annotation-note-icon')).toBeAttached();
      await expect(card.locator('textarea')).toHaveCount(0);
      const saved = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      expect(saved.find((u) => u.id === unit!.id)?.text).toBe('安全保存后添加备注');
      await page.screenshot({ path: test.info().outputPath(`centered-feedback-${locale}.png`) });
    });
  });

  test(`1b7 shared paragraph chrome and zoom stay consistent across media modes ${locale}`, async () => {
    await fixture(locale, async ({ page, session }) => {
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscripts.find((m) => m.title.und === 'Clip')!.id;
      const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId,
      });
      const layerId = layers[0]!.id;
      const before = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      const first = before[0]!,
        second = before[1]!;
      for (const [index, unit] of [first, second].entries()) {
        const speaker = await desktopCall<{ id: string }>(page, session, 'speakers.create', {
          operationId: globalThis.crypto.randomUUID(),
          name: index ? 'A long speaker name with several words' : '张三',
        });
        await desktopCall(page, session, 'speakers.assign', {
          unitIds: [unit.id],
          speakerId: speaker.id,
        });
        await desktopCall(page, session, 'units.updateText', {
          unitId: unit.id,
          textLayerId: layerId,
          text: `paragraph ${index} ${'这是长文测试。'.repeat(30)}`,
        });
      }
      await desktopCall(page, session, 'units.setCertainty', {
        unitIds: [first.id],
        textLayerId: layerId,
        value: 'certain',
      });
      await desktopCall(page, session, 'notes.editUnits', {
        unitIds: [first.id],
        textLayerId: layerId,
        action: 'add',
        content: { und: 'coexisting note' },
      });
      const modeKey = `jieyu.desktop.laneMode.${manuscriptId}`;
      await page.evaluate(
        ({ key, id }) => localStorage.setItem(key, JSON.stringify({ [id]: 'one-per-speaker' })),
        { key: modeKey, id: layerId },
      );
      const refresh = async () => {
        await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
        await page.getByRole('link', { name: transcription }).click();
      };
      await refresh();
      const card = (id: string) =>
        page.locator(`.timeline-annotation[data-unit-id="${id}"]`).first();
      const lane = page.locator(`.desktop-tx-lane[data-layer-id="${layerId}"]`);
      const speakerLaneGap = async () => {
        const top = await card(first.id).boundingBox();
        const bottom = await card(second.id).boundingBox();
        if (!top || !bottom) return 0;
        return Math.abs(top.y - bottom.y);
      };
      const checkBadges = async () => {
        const boxes = await card(first.id).evaluate((n) =>
          [
            ...n.querySelectorAll(
              '.timeline-annotation-note-icon,.timeline-annotation-self-certainty',
            ),
          ]
            .filter((e) => getComputedStyle(e).display !== 'none')
            .map((e) => {
              const r = e.getBoundingClientRect();
              return { x: r.x, y: r.y, right: r.right, bottom: r.bottom };
            }),
        );
        if (boxes.length === 2)
          expect(
            boxes[0]!.right <= boxes[1]!.x ||
              boxes[1]!.right <= boxes[0]!.x ||
              boxes[0]!.bottom <= boxes[1]!.y ||
              boxes[1]!.bottom <= boxes[0]!.y,
          ).toBe(true);
      };
      await expect.poll(speakerLaneGap).toBeGreaterThan(20);
      await checkBadges();
      await documentAction(page, /^(Unlink recording|解除录音关联)$/);
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Confirm unlink|确认解除)$/ })
        .click();
      for (const height of [28, 54, 80, 160]) {
        await desktopCall(page, session, 'layers.setHeight', { id: layerId, laneHeight: height });
        await refresh();
        await expect.poll(async () => (await lane.boundingBox())!.height).toBe(height);
        expect(
          Math.abs(
            (await card(first.id).boundingBox())!.y - (await card(second.id).boundingBox())!.y,
          ),
        ).toBeLessThan(1);
        await checkBadges();
        const strip = card(first.id).getByTestId('speaker-name');
        const identity = await strip
          .locator('.timeline-annotation-speaker-name-text')
          .evaluate((n) => ({ width: n.clientWidth, scroll: n.scrollWidth }));
        expect(identity.scroll).toBeLessThanOrEqual(identity.width + 1);
        const longStrip = card(second.id).getByTestId('speaker-name');
        await expect(longStrip).toContainText('A long speaker name');
        // Read both boxes in one frame while the lane finishes reflowing.
        await expect
          .poll(() =>
            card(second.id).evaluate((node) => {
              const text = node.querySelector('.timeline-annotation-text')!.getBoundingClientRect();
              const name = node
                .querySelector('[data-testid="speaker-name"]')!
                .getBoundingClientRect();
              return text.left - name.right;
            }),
          )
          .toBeGreaterThanOrEqual(0);
        await page.screenshot({
          path: test.info().outputPath(`shared-badges-${height}-${locale}.png`),
        });
      }
      await page.setViewportSize({ width: 900, height: 900 });
      await card(second.id).locator('.timeline-annotation-text').click();
      await openWaveformZoom(page);
      const slider = page.getByTestId('desktop-zoom').getByRole('slider');
      await slider.fill('1000');
      await page
        .getByTestId('desktop-zoom')
        .getByRole('button', { name: /Fit selection|适应选区/ })
        .click();
      const viewport = page.locator('.desktop-tx-lane__body').first();
      const selected = (await card(second.id).boundingBox())!,
        view = (await viewport.boundingBox())!;
      expect(selected.x).toBeGreaterThanOrEqual(view.x - 1);
      expect(selected.x + selected.width).toBeLessThanOrEqual(view.x + view.width + 1);
      expect(
        Number(
          (
            await page.getByTestId('desktop-zoom').locator('.desktop-tx-zoom-pct').innerText()
          ).replace('%', ''),
        ),
      ).toBeLessThan(200);
      await page.setViewportSize({ width: 1600, height: 1000 });
      expect(await page.evaluate((key) => localStorage.getItem(key), modeKey)).toContain(
        'one-per-speaker',
      );
      const after = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      expect(after.map((u) => [u.id, u.startMs, u.endMs])).toEqual(
        before.map((u) => [u.id, u.startMs, u.endMs]),
      );
    });
  });

  test(`1b7 untimed speaker create assign shows identity and styled focus ${locale}`, async () => {
    await fixture(locale, async ({ page, session }) => {
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscripts.find((m) => m.title.und === 'Clip')!.id;
      const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId,
      });
      const layerId = layers[0]!.id;
      await documentAction(page, /^(Unlink recording|解除录音关联)$/);
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Confirm unlink|确认解除)$/ })
        .click();
      const [unit] = await desktopCall<Unit[]>(page, session, 'units.createUntimed', {
        layerId,
        texts: ['无时间说话人测试'],
      });
      const refresh = async () => {
        await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
        await page.getByRole('link', { name: transcription }).click();
      };
      await refresh();
      const card = page.locator(`.timeline-annotation[data-unit-id="${unit!.id}"]`).first();
      await card.click({ button: 'right' });
      await openInterlocutorAssignment(page, 'speaker');
      if (batchInterlocutorsEnabled) {
        await page.keyboard.press('Escape');
        await desktopCall(page, session, 'speakers.createAndAssign', {
          name: '掌声',
          unitIds: [unit!.id],
          operationId: crypto.randomUUID(),
        });
        await refresh();
      } else {
        await page.getByRole('menuitem', { name: /Create and assign|新建并指派/ }).click();
        const dialog = page.getByRole('dialog');
        const name = dialog.getByRole('textbox', { name: /Name|姓名/ });
        await expect(name).toBeFocused();
        await name.fill('掌声');
        const geometry = await name.evaluate((n) => {
          const c = getComputedStyle(n),
            r = n.getBoundingClientRect(),
            label = n.closest('label')!.getBoundingClientRect();
          return {
            outline: c.outlineStyle,
            border: c.borderTopWidth,
            shadow: c.boxShadow,
            width: r.width,
            labelWidth: label.width,
            top: r.y - label.y,
          };
        });
        expect(geometry.outline).toBe('none');
        expect(geometry.border).toBe('1px');
        expect(geometry.shadow).not.toBe('none');
        expect(geometry.width).toBeCloseTo(geometry.labelWidth, 0);
        expect(geometry.top).toBeGreaterThan(20);
        await capturePanelThemes(dialog, 'create-and-assign-speaker');
        await page.screenshot({ path: test.info().outputPath(`speaker-create-focus-${locale}.png`) });
        await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
        await page.screenshot({
          path: test.info().outputPath(`speaker-create-focus-dark-${locale}.png`),
        });
        await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
        await dialog.getByRole('button', { name: /Create and assign|新建并指派/ }).click();
        await expect(dialog).toHaveCount(0);
      }
      await expect(card.getByTestId('speaker-name')).toHaveText('掌声');
      const speakers = await desktopCall<{ id: string; name: string }[]>(
        page,
        session,
        'speakers.list',
        {},
      );
      const saved = (await desktopCall<Unit[]>(page, session, 'units.list', { layerId })).find(
        (row) => row.id === unit!.id,
      )!;
      expect(saved.speakerId).toBe(speakers.find((row) => row.name === '掌声')!.id);
      expect(saved.startMs).toBeNull();
      expect(saved.endMs).toBeNull();
      await refresh();
      await expect(card.getByTestId('speaker-name')).toHaveText('掌声');
      for (const height of [28, 80, 150]) {
        await desktopCall(page, session, 'layers.setHeight', { id: layerId, laneHeight: height });
        await refresh();
        const identity = card.getByTestId('speaker-name');
        const fits = await identity
          .locator('.timeline-annotation-speaker-name-text')
          .evaluate((n) => ({ width: n.clientWidth, scroll: n.scrollWidth }));
        expect(fits.scroll).toBeLessThanOrEqual(fits.width + 1);
        // Measure visible text separation, including padding inside the identity chip.
        const gap = await card.evaluate((element) => {
          const name = element.querySelector('.timeline-annotation-person-name')!;
          const body = element.querySelector('.timeline-annotation-text')!;
          const range = document.createRange();
          range.selectNodeContents(name);
          const nameEdge = range.getBoundingClientRect().right;
          range.selectNodeContents(body);
          return range.getBoundingClientRect().left - nameEdge;
        });
        expect(gap).toBeGreaterThanOrEqual(4);
      }
      await page.screenshot({
        path: test.info().outputPath(`untimed-speaker-assigned-${locale}.png`),
      });
    });
  });

  test(`1b7 text lane resize follows saved height for main and linked layers ${locale}`, async () => {
    await fixture(locale, async ({ page, session }) => {
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscripts.find((m) => m.title.und === 'Clip')!.id;
      const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId,
      });
      await documentAction(page, /^(Unlink recording|解除录音关联)$/);
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Confirm unlink|确认解除)$/ })
        .click();
      const linked = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId,
        key: 'resize-translation',
        name: { und: 'Resize translation' },
        tierType: 'symbolic-association',
        contentType: 'translation',
        hosts: [{ hostLayerId: layers[0]!.id }],
      });
      const [firstUnit] = await desktopCall<Unit[]>(page, session, 'units.list', {
        layerId: layers[0]!.id,
      });
      await desktopCall(page, session, 'units.updateText', {
        unitId: firstUnit!.id,
        textLayerId: linked.id,
        text: 'translation resize sample',
      });
      const refresh = async () => {
        await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
        await expect(page.getByTestId('desktop-transcription-workspace')).toHaveCount(0);
        await page.getByRole('link', { name: transcription }).click();
        await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
      };
      await refresh();
      for (const id of [layers[0]!.id, linked.id]) {
        const lane = page.locator(`.desktop-tx-lane[data-layer-id="${id}"]`);
        const before = (await lane.boundingBox())!.height;
        const grip = (await lane.locator('.desktop-tx-lane-resize').boundingBox())!;
        await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
        await page.mouse.down();
        await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 + 100, {
          steps: 4,
        });
        await expect.poll(async () => (await lane.boundingBox())!.height).toBe(before + 100);
        await expect(lane.locator('.timeline-annotation').first()).toHaveCSS('font-size', '36px');
        await page.keyboard.press('Escape');
        await page.mouse.up();
        await expect.poll(async () => (await lane.boundingBox())!.height).toBe(before);
        const next = (await lane.locator('.desktop-tx-lane-resize').boundingBox())!;
        await page.mouse.move(next.x + next.width / 2, next.y + next.height / 2);
        await page.mouse.down();
        await page.mouse.move(next.x + next.width / 2, next.y + next.height / 2 + 100, {
          steps: 4,
        });
        await page.mouse.up();
        await expect
          .poll(async () => {
            const rows = await desktopCall<{ id: string; laneHeight: number }[]>(
              page,
              session,
              'layers.list',
              { manuscriptId },
            );
            return rows.find((row) => row.id === id)!.laneHeight;
          })
          .toBe(before + 100);
        await refresh();
        await expect.poll(async () => (await lane.boundingBox())!.height).toBe(before + 100);
        const card = lane.locator('.timeline-annotation').first();
        expect((await card.boundingBox())!.height).toBeGreaterThan(108);
        const savedFont = await card.evaluate((n) => getComputedStyle(n).fontSize);
        expect(savedFont).toBe('36px');
        const lowered = await desktopCall<{ laneHeight: number; displayFontSize: number }>(
          page,
          session,
          'layers.setHeight',
          { id, laneHeight: 28 },
        );
        expect(lowered).toMatchObject({ laneHeight: 28, displayFontSize: 8 });
        await refresh();
        await expect(card).toHaveCSS('font-size', '8px');
        const line = card.locator('.timeline-annotation-text');
        const fits = await line.evaluate((n) => ({
          height: n.getBoundingClientRect().height,
          line: parseFloat(getComputedStyle(n).lineHeight),
        }));
        expect(fits.height).toBeGreaterThanOrEqual(fits.line - 0.1);
        const tinyGrip = (await lane.locator('.desktop-tx-lane-resize').boundingBox())!;
        await page.mouse.move(tinyGrip.x + tinyGrip.width / 2, tinyGrip.y + tinyGrip.height / 2);
        await page.mouse.down();
        await page.mouse.move(
          tinyGrip.x + tinyGrip.width / 2,
          tinyGrip.y + tinyGrip.height / 2 + 52,
          { steps: 4 },
        );
        await expect(card).toHaveCSS('font-size', '19px');
        await page.keyboard.press('Escape');
        await page.mouse.up();
        await expect(card).toHaveCSS('font-size', '8px');
      }
      await page.screenshot({ path: test.info().outputPath(`text-lane-resize-${locale}.png`) });
    });
  });

  test(`1b7 pixel text layout retained timing and 500 segment input ${locale}`, async () => {
    await fixture(locale, async ({ page, session }) => {
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscripts.find((m) => m.title.und === 'Clip')!.id;
      const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId,
      });
      const layerId = layers[0]!.id;
      const before = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      await documentAction(page, /^(Unlink recording|解除录音关联)$/);
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Confirm unlink|确认解除)$/ })
        .click();
      await desktopCall(page, session, 'units.createUntimed', {
        layerId,
        texts: Array.from(
          { length: 510 },
          (_, i) => `测试 ${i} aku · kami lumampah ka huma. ${'长文'.repeat((i % 7) * 8)}`,
        ),
      });
      for (const [index, size] of [24, 36].entries()) {
        const linked = await desktopCall<{ id: string }>(page, session, 'layers.create', {
          manuscriptId,
          key: `pixel-translation-${index}`,
          name: { und: `Pixel translation ${index}` },
          tierType: 'symbolic-association',
          contentType: 'translation',
          hosts: [{ hostLayerId: layerId }],
        });
        await desktopCall(page, session, 'layers.setStyle', {
          id: linked.id,
          orthographyId: null,
          displayFont: null,
          displayFontSize: size,
          displayBold: false,
          displayItalic: false,
        });
        await desktopCall(page, session, 'units.updateText', {
          unitId: before[0]!.id,
          textLayerId: linked.id,
          text: '我沿着小路走回田边。 aku kami lumampah.',
        });
      }
      const speaker = await desktopCall<{ id: string }>(page, session, 'speakers.create', {
        operationId: globalThis.crypto.randomUUID(),
        name: '阿岚',
      });
      await desktopCall(page, session, 'speakers.assign', {
        unitIds: [before[0]!.id],
        speakerId: speaker.id,
      });
      await desktopCall(page, session, 'units.setCertainty', {
        unitIds: [before[0]!.id],
        textLayerId: layerId,
        value: 'certain',
      });
      await desktopCall(page, session, 'notes.editUnits', {
        unitIds: [before[0]!.id],
        textLayerId: layerId,
        action: 'add',
        content: { und: 'Synthetic retained timing note' },
      });
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      await page.getByRole('link', { name: transcription }).click();
      const tier = page.locator('.desktop-tx-lane__body').first();
      await expect(page.locator('.desktop-tx-lane').first()).toHaveCSS('height', '96px');
      const first = page.locator(`.timeline-annotation[data-unit-id="${before[0]!.id}"]`).first();
      await expect(first.getByRole('button', { name: /Retained timing|保留时间/ })).toBeVisible();
      await expect.poll(() => page.locator('.timeline-annotation').count()).toBeLessThan(30);
      // The sidebar can still be moving the whole card. Compare all edges in one frame.
      const gaps = await first.evaluate((card) => {
        const visibleBox = (selector: string) => {
          const element = card.querySelector(selector);
          if (!element?.checkVisibility({ visibilityProperty: true }))
            throw new Error(`Missing or hidden layout element: ${selector}`);
          const box = element.getBoundingClientRect();
          if (!box.width || !box.height) throw new Error(`Empty layout box: ${selector}`);
          return box;
        };
        const speaker = visibleBox('[data-testid="speaker-name"]');
        const clock = visibleBox('.desktop-tx-retained-time-icon svg');
        const text = visibleBox('.timeline-annotation-text');
        return { before: clock.left - speaker.right, after: text.left - clock.right };
      });
      expect(gaps.before).toBeGreaterThanOrEqual(0);
      expect(gaps.after).toBeGreaterThanOrEqual(0);
      await expect(first.locator('.timeline-annotation-note-icon')).toBeVisible();
      await expect(first.locator('.timeline-annotation-self-certainty')).toBeVisible();
      const sizes = await first.evaluate((card) => {
        const original = card.getAttribute('style');
        const read = () => {
          const time = card.querySelector('.desktop-tx-retained-time-icon svg')!;
          const target = card.querySelector('.desktop-tx-retained-time-icon')!;
          const certainty = card.querySelector('.timeline-annotation-self-certainty')!;
          const note = card.querySelector('.timeline-annotation-note-icon')!;
          const text = card.querySelector('.timeline-annotation-text')!;
          const timeBox = time.getBoundingClientRect(),
            textBox = text.getBoundingClientRect();
          return {
            icon: timeBox.width,
            certainty: certainty.getBoundingClientRect().width,
            target: target.getBoundingClientRect().width,
            note: note.getBoundingClientRect().width,
            noteIcon:
              note.getBoundingClientRect().width -
              parseFloat(getComputedStyle(note).paddingLeft) -
              parseFloat(getComputedStyle(note).paddingRight),
            gap: textBox.left - timeBox.right,
            firstLineCenter: Math.abs(
              timeBox.y +
                timeBox.height / 2 -
                textBox.y -
                parseFloat(getComputedStyle(text).lineHeight) / 2,
            ),
          };
        };
        try {
          card.style.fontSize = '14px';
          const small = read();
          card.style.fontSize = '36px';
          return { small, large: read() };
        } finally {
          if (original === null) card.removeAttribute('style');
          else card.setAttribute('style', original);
        }
      });
      for (const size of [sizes.small, sizes.large]) {
        expect(size.gap).toBeGreaterThanOrEqual(8);
        expect(size.certainty).toBeLessThan(size.icon);
        expect(size.certainty).toBeGreaterThanOrEqual(10);
        expect(size.certainty).toBeLessThanOrEqual(18);
        expect(Math.abs(size.noteIcon - size.certainty)).toBeLessThan(1);
        expect(Math.abs(size.target - size.note)).toBeLessThan(1);
        expect(size.firstLineCenter).toBeLessThan(2);
      }
      expect(sizes.large.icon).toBeGreaterThan(sizes.small.icon);
      expect(sizes.large.gap).toBeGreaterThan(sizes.small.gap);

      await page.screenshot({ path: test.info().outputPath(`text-status-speaker-${locale}.png`) });

      await first.click();
      await first.click();
      const editor = first.locator('textarea');
      await expect(editor).toBeFocused();
      await page.evaluate(() => {
        const samples: number[] = [];
        const tasks: number[] = [];
        (window as unknown as { textPerf: unknown }).textPerf = { samples, tasks };
        const observer = new PerformanceObserver((list) =>
          tasks.push(...list.getEntries().map((e) => e.duration)),
        );
        observer.observe({ type: 'longtask', buffered: false });
        let start = performance.now();
        document.addEventListener(
          'keydown',
          () => {
            start = performance.now();
          },
          true,
        );
        document.addEventListener('input', () => {
          const keyStart = start;
          requestAnimationFrame(() =>
            setTimeout(() => samples.push(performance.now() - keyStart), 0),
          );
        });
      });
      await editor.press('End');
      for (const char of 'abcdefghijklmnopqrstuvwxyz0123456789') await editor.press(char);
      const perf = await page.evaluate(
        () => (window as unknown as { textPerf: { samples: number[]; tasks: number[] } }).textPerf,
      );
      const sorted = [...perf.samples].sort((a, b) => a - b);
      console.log(
        'TEXT-PERF',
        JSON.stringify({
          locale,
          segments: 512,
          viewport: '1600x1000',
          layers: 3,
          font: '14px / 24px / 36px',
          p50: sorted[Math.floor(sorted.length * 0.5)],
          p95: sorted[Math.floor(sorted.length * 0.95)],
          longTasks: perf.tasks,
          mounted: await page.locator('.timeline-annotation').count(),
        }),
      );
      expect(sorted.length).toBeGreaterThan(20);
      expect(sorted[Math.floor(sorted.length * 0.95)]).toBeLessThanOrEqual(50);
      // Blur commits the final draft even if the idle/cap timer saved an earlier prefix.
      await editor.press('Tab');
      await expect
        .poll(async () => {
          const after = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
          return after.slice(0, 2).map((u) => [u.startMs, u.endMs, u.text]);
        })
        .toEqual(
          before.map((u, index) => [
            u.startMs,
            u.endMs,
            index === 0 ? `${u.text}abcdefghijklmnopqrstuvwxyz0123456789` : u.text,
          ]),
        );
      // Install the test clock after measuring input on the native clock.
      if (!(await editor.isVisible())) await first.click();
      await cancelBeforeAutosave(
        page,
        editor,
        () =>
          desktopCall(page, session, 'units.readTextDraft', { unitId: before[0]!.id, textLayerId: layerId }),
        'cancel this pending edit',
      );
      expect(await desktopCall<Unit>(page, session, 'units.get', { id: before[0]!.id }))
        .toMatchObject({
          startMs: before[0]!.startMs,
          endMs: before[0]!.endMs,
          text: `${before[0]!.text}abcdefghijklmnopqrstuvwxyz0123456789`,
        });
      await openWaveformZoom(page);
      await page.getByRole('button', { name: /^(Fit all|适应全部)$/ }).click();
      await expect(
        page.getByText(/Using the most compact layout|已调整为最紧凑布局/),
      ).toBeVisible();
      await expect(page.locator('.desktop-tx-text-zoom input')).toHaveAttribute(
        'aria-label',
        /25%/,
      );
      expect(await first.evaluate((el) => getComputedStyle(el).fontSize)).toBe('14px');
      await tier.evaluate((el) => {
        el.scrollLeft = el.scrollWidth;
      });
      const after = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      const last = after.at(-1)!;
      await expect(
        page.locator(`.timeline-annotation[data-unit-id="${last.id}"]`).first(),
      ).toBeVisible();
      const longText = page
        .locator(`.timeline-annotation[data-unit-id="${last.id}"]`)
        .first()
        .locator('.timeline-annotation-text');
      expect(await longText.evaluate((el) => getComputedStyle(el).whiteSpace)).toBe('pre-wrap');
      expect(await longText.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
      await longText.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      expect(await longText.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      await page.screenshot({ path: test.info().outputPath(`text-layout-500-${locale}.png`) });
    });
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1b7 retained timing caret split clears once and restores once ${locale}`, async () => {
    await fixture(locale, async ({ page, app, session }) => {
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscripts.find((m) => m.title.und === 'Clip')!.id;
      const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId,
      });
      const layerId = layers[0]!.id;
      const before = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      await documentAction(page, /^(Unlink recording|解除录音关联)$/);
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Confirm unlink|确认解除)$/ })
        .click();
      const card = page.locator(`.timeline-annotation[data-unit-id="${before[0]!.id}"]`).first();
      await card.click();
      await card.click();
      const editor = card.locator('textarea');
      await editor.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(1, 1));
      await editor.press('ControlOrMeta+Shift+s');
      const dialog = page.getByRole('dialog');
      await expect(dialog).toContainText(/00:00:00.000/);
      await expect(dialog).toContainText(/00:00:00.400/);
      await dialog
        .getByRole('button', { name: /^(Cancel|取消)$/ })
        .last()
        .click();
      expect(
        (await desktopCall<Unit[]>(page, session, 'units.list', { layerId })).map((u) => [
          u.startMs,
          u.endMs,
          u.text,
        ]),
      ).toEqual(before.map((u) => [u.startMs, u.endMs, u.text]));
      await card.click();
      await editor.evaluate((el: HTMLTextAreaElement) => el.setSelectionRange(1, 1));
      await editor.press('ControlOrMeta+Shift+s');
      await loseReply(app, 'units.split', true);
      const action = dialog.getByRole('button', {
        name: /^(Clear timing and split|解除时间并拆分)$/,
      });
      await action.click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      await faultState(app, true);
      await dialog.getByRole('button', { name: /^(Retry save|重试保存)$/ }).click();
      await expect(dialog).toHaveCount(0);
      const split = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      expect(split.slice(0, 2).map((u) => [u.text, u.startMs, u.endMs])).toEqual([
        [before[0]!.text, null, null],
        ['', null, null],
      ]);
      await page.getByRole('button', { name: /^(New transcript|新建转写稿)$/ }).focus();
      await page.keyboard.press('ControlOrMeta+z');
      await expect
        .poll(async () =>
          (await desktopCall<Unit[]>(page, session, 'units.list', { layerId })).map((u) => [
            u.startMs,
            u.endMs,
            u.text,
          ]),
        )
        .toEqual(before.map((u) => [u.startMs, u.endMs, u.text]));
      await page.screenshot({ path: test.info().outputPath(`text-retained-split-${locale}.png`) });
    });
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1b7 fresh empty layer attaches text scrolling without reopening ${locale}`, async () => {
    await fixture(locale, async ({ page }) => {
      await documentAction(page, /^(New transcript|新建转写稿)$/);
      await page
        .getByRole('dialog')
        .getByLabel(/^(Transcript name \(required\)|转写稿名称（必填）)$/)
        .fill('Fresh text scroll');
      await page.getByRole('dialog').getByRole('button', { name: confirm }).click();
      await page.getByRole('button', { name: /^(Paste text|粘贴文字)$/ }).click();
      const dialog = page.getByRole('dialog');
      await dialog
        .getByRole('textbox')
        .fill(
          Array.from({ length: 40 }, (_, i) => `Fresh paragraph ${i} · 新建文字稿连续排版`).join(
            '\n\n',
          ),
        );
      await dialog.getByRole('button', { name: /^(Create 40 paragraphs|新建 40 段)$/ }).click();
      await expect(dialog).toHaveCount(0);
      const body = page.locator('.desktop-tx-lane__body').first();
      await expect
        .poll(() => body.evaluate((el) => el.scrollWidth - el.clientWidth))
        .toBeGreaterThan(1000);
      await body.evaluate((el) => {
        el.scrollLeft = el.scrollWidth;
      });
      await expect(
        page.locator('.timeline-annotation').filter({ hasText: 'Fresh paragraph 39' }),
      ).toBeVisible();
      await expect.poll(() => page.locator('.timeline-annotation').count()).toBeLessThan(20);
      await openWaveformZoom(page);
      await page.getByRole('button', { name: /^(Fit all|适应全部)$/ }).click();
      await expect(page.locator('.desktop-tx-text-zoom input')).toHaveAttribute(
        'aria-label',
        /25%/,
      );
    });
  });
}

test('desktop empty layer actions through the layer menu', async () => {
  await fixture('en-US', async ({ page }) => {
    for (const audio of [true, false]) {
      if (!audio) {
        await documentAction(page, /^New transcript$/);
        const form = page.getByRole('dialog');
        await form.getByLabel('Transcript name (required)').fill('No layers');
        await form.getByRole('button', { name: confirm }).click();
        await expect(form).toHaveCount(0);
      }
      if (!audio) await expect(page.getByText('Add first paragraph', {exact:true}).first()).toBeVisible();
      const menu = await openLayerHeaderMenu(page, /Transcription/);
      await menu.getByRole('button', { name: 'Layer', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
      // Only the seeded recording has content. Empty layers are soft-deleted immediately.
      if (audio) await page.getByRole('dialog', { name: /^Delete “/ }).getByRole('button', { name: 'Delete', exact: true }).click();
      const empty = page.locator(audio ? '.desktop-tx-no-layers__body' : '.desktop-tx-no-audio');
      await expect(empty).toBeVisible({timeout:5000});
      if (audio) await capturePanelThemes(empty, 'audio-no-layers');
      else await capturePanelThemes(empty, 'text-no-layers');
      const original = await empty.innerText();
      await page.evaluate(() => {
        localStorage.setItem('jieyu-desktop-appearance-v1', 'ink');
        window.dispatchEvent(new CustomEvent('jieyu-preferences-restored'));
      });
      await expect(empty.locator('img')).toHaveCount(0);
      await expect(empty).toHaveText(original, { useInnerText: true });
      if (audio) await capturePanelThemes(empty, 'ink-audio-no-layers');
      else await capturePanelThemes(empty, 'ink-text-no-layers');
      await empty.getByRole('button').click();
      await expect(page.locator('.desktop-tx-layer-name').first()).toBeVisible();
      await page.evaluate(() => {
        localStorage.setItem('jieyu-desktop-appearance-v1', 'qing');
        window.dispatchEvent(new CustomEvent('jieyu-preferences-restored'));
      });
    }
  });
});
