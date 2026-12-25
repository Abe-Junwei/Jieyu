import { preferenceWindow } from './wave-scale-window';
import { expectThemeColor } from './appearance-color';
import { capturePanelThemes } from './panel-theme-capture';
import { expect, test } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  chosenSessionId,
  expandContextPane,
  clipLayer,
  desktopCall,
  launch,
  rememberChosenSession,
  stubFolderDialog,
  transcriptionMedia,
} from './project-flow.fixtures';

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1c-4a paired reading and 1c-4b dual editing ${locale}`, async () => {
    test.skip(
      /^(?:0|false)$/i.test(process.env.VITE_DESKTOP_PAIRED_READING_V1_ENABLED?.trim() ?? ''),
      'paired reading explicitly disabled',
    );
    const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!folder) throw new Error('desktop flow fixture missing');
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-paired-reading-'));
    cpSync(folder, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
    let app = await launch('paired-reading', undefined, undefined, undefined, locale);
    try {
      await stubFolderDialog(app, copy);
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 1440, height: 850 });
      await rememberChosenSession(app);
      await page.locator('main').getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…)$/ }).click();
      await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
      const session = await chosenSessionId(app);
      const { layerId } = await clipLayer(page, session);
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscripts.find((item) => item.title.und === 'Clip')?.id;
      if (!manuscriptId) throw new Error('clip manuscript missing');
      const source = await desktopCall<{ id: string; text: string }[]>(
        page,
        session,
        'units.list',
        {
          layerId,
        },
      );
      const first = source.find((unit) => unit.text === 'one');
      if (!first) throw new Error('source fixture missing');
      const translation = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId,
        key: 'paired-translation',
        name: { und: 'Paired translation' },
        tierType: 'symbolic-association',
        contentType: 'translation',
        hosts: [{ hostLayerId: layerId }],
      });
      for (const [id, displayFontSize] of [
        [layerId, 18],
        [translation.id, 20],
      ] as const) {
        await desktopCall(page, session, 'layers.setStyle', {
          id,
          orthographyId: null,
          displayFont: null,
          displayFontSize,
          displayBold: false,
          displayItalic: false,
        });
      }
      await desktopCall(page, session, 'units.updateText', {
        unitId: first.id,
        textLayerId: translation.id,
        text: 'Translated one',
      });
      await desktopCall(page, session, 'units.setCertainty', {
        unitIds: [first.id],
        textLayerId: layerId,
        value: 'certain',
      });
      await desktopCall(page, session, 'notes.editUnits', {
        unitIds: [first.id],
        textLayerId: translation.id,
        action: 'add',
        content: { und: 'Review note' },
      });
      for (let i = 0; i < 10; i++) {
        await desktopCall(page, session, 'units.create', {
          layerId,
          startMs: null,
          endMs: null,
          text: `Untimed sample ${i}`,
        });
      }
      const variantName =
        'Alternate spelling · Community edition for the northern dialect and field transcription'.repeat(
          2,
        );
      const variant = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId,
        key: 'alternate-spelling',
        name: { und: variantName },
        tierType: 'symbolic-association',
        contentType: 'transcription',
        hosts: [{ hostLayerId: layerId }],
      });
      await desktopCall(page, session, 'units.updateText', {
        unitId: first.id,
        textLayerId: variant.id,
        text: 'Alternate one',
      });
      const otherSource = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId,
        key: 'second-source',
        name: { und: 'Second source' },
        tierType: 'time-aligned',
        contentType: 'transcription',
      });
      const otherUnit = await desktopCall<{ id: string }>(page, session, 'units.create', {
        layerId: otherSource.id,
        startMs: 100,
        endMs: 400,
        text: 'Independent sentence',
      });
      const otherTranslation = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId,
        key: 'second-source-translation',
        name: { und: 'Second translation' },
        tierType: 'symbolic-association',
        contentType: 'translation',
        hosts: [{ hostLayerId: otherSource.id }],
      });
      await desktopCall(page, session, 'units.updateText', {
        unitId: otherUnit.id,
        textLayerId: otherTranslation.id,
        text: 'Independent translation',
      });
      const pointLayer = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId,
        key: 'paired-point',
        name: { und: 'Reading test point' },
        tierType: 'time-aligned',
        contentType: 'point',
      });
      const point = await desktopCall<{ id: string }>(page, session, 'points.create', {
        layerId: pointLayer.id,
        timeMs: 350,
        label: 'Keep this point',
      });
      const textManuscript = await desktopCall<{ id: string }>(
        page,
        session,
        'manuscripts.createText',
        {
          title: { und: 'Paired text workflow' },
        },
      );
      const textLayer = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId: textManuscript.id,
        key: 'paired-text',
        name: { und: 'Text source' },
        tierType: 'time-aligned',
        contentType: 'transcription',
      });
      await desktopCall(page, session, 'units.createUntimed', {
        layerId: textLayer.id,
        texts: ['Text first paragraph'],
      });
      const originals = await desktopCall(page, session, 'units.list', { layerId });
      const pairedButton = page.getByRole('button', { name: /^(对读视图|Parallel view)$/ });
      const timelineButton = page.getByRole('button', { name: /^(时间轴视图|Timeline view)$/ });
      await expect(pairedButton).toHaveCount(0);
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const bar = page.getByTestId('desktop-playback-bar');
      await expect(bar.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
      const audio = transcriptionMedia(page);
      await audio.evaluate((el) => el.setAttribute('data-paired-same-audio', 'true'));
      await pairedButton.click();
      const view = page.locator('.desktop-paired-reading');
      // Check the initial mode on entry, before menu focus can scroll the reading pane.
      const follow = bar.locator('.desktop-paired-follow');
      await expect(follow).toHaveAttribute('aria-pressed', 'true');
      await view.locator('.desktop-paired-reading__source-header summary').click();
      await view.getByRole('menuitemradio', { name: 'Transcription', exact: true }).click();
      await view.locator('.desktop-paired-reading__target-header summary').click();
      const menu = view.getByRole('menu', { name: /^(Translation|译文)$/ });
      await capturePanelThemes(menu, 'paired-reading-menu');
      await expect(menu.getByRole('menuitemradio', { name: 'Paired translation' })).toHaveAttribute(
        'aria-checked',
        'true',
      );
      await expectThemeColor(menu, 'background-color', '--surface-panel');
      await page.keyboard.press('Escape');
      await expect(view.getByRole('button', { name: 'one', exact: true })).toHaveCSS(
        'font-size',
        '18px',
      );
      await expect(view.getByRole('button', { name: 'Translated one', exact: true })).toHaveCSS(
        'font-size',
        '20px',
      );
      const sourceHeader = view.locator('.desktop-paired-reading__source-header');
      const sourceSelect = sourceHeader.locator('summary');
      const originalSourceName = (await sourceSelect.innerText()).trim();
      await sourceSelect.click();
      await view.getByRole('menuitemradio', { name: variantName }).click();
      await expect(view.getByRole('button', { name: 'Alternate one', exact: true })).toBeVisible();
      const layerName = sourceSelect.locator('.desktop-paired-reading__layer-name');
      await expect(layerName).toHaveText(variantName);
      await expect
        .poll(() => layerName.evaluate((el) => el.scrollWidth > el.clientWidth))
        .toBe(true);
      await sourceSelect.press('Tab');
      await page.keyboard.press('Shift+Tab');
      await expect(sourceSelect).toBeFocused();
      await expect(sourceSelect).toHaveCSS('outline-style', 'solid');
      await expect(view.getByRole('button', { name: 'Translated one', exact: true })).toBeVisible();
      await sourceSelect.click();
      await view.getByRole('menuitemradio', { name: 'Second source' }).click();
      await expect(
        view.getByRole('button', { name: 'Independent sentence', exact: true }),
      ).toBeVisible();
      await expect(page.locator(`[data-wave-unit="${otherUnit.id}"]`).first()).toBeVisible();
      await expect(
        view.getByRole('button', { name: 'Independent translation', exact: true }),
      ).toBeVisible();
      await expect(audio).toHaveAttribute('data-paired-same-audio', 'true');
      await sourceSelect.click();
      await view.getByRole('menuitemradio', { name: originalSourceName, exact: true }).click();
      await expect(view.getByRole('button', { name: 'Translated one', exact: true })).toBeVisible();
      await sourceHeader.click({ button: 'right' });
      await expect(page.locator('.desktop-tx-layer-menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.locator('.desktop-tx-layer-menu')).toHaveCount(0);
      const divider = view.getByRole('separator');
      await divider.focus();
      await page.keyboard.press('ArrowRight');
      await expect(divider).toHaveAttribute('aria-valuenow', '51');
      await expect
        .poll(() => page.evaluate(() => localStorage.getItem('jieyu:desktop-paired-source-width')))
        .toBe('51');
      await divider.hover();
      const bounds = await divider.boundingBox();
      if (!bounds) throw new Error('Column divider is outside the viewport');
      await page.mouse.down();
      await page.mouse.move(bounds.x + bounds.width / 2 + 60, bounds.y + bounds.height / 2, {
        steps: 5,
      });
      await page.mouse.up();
      expect(Number(await divider.getAttribute('aria-valuenow'))).toBeGreaterThan(51);
      await divider.dblclick();
      await expect(divider).toHaveAttribute('aria-valuenow', '50');
      await divider.press('ArrowRight');
      if ((await follow.getAttribute('aria-pressed')) === 'false') await follow.click();
      await expect(follow).toHaveAttribute('aria-pressed', 'true');
      await view.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      await expect(follow).toHaveAttribute('aria-pressed', 'false');
      const media = transcriptionMedia(page);
      await media.evaluate((node) => {
        (node as HTMLMediaElement).playbackRate = 0.25;
      });
      await bar.getByRole('button', { name: /^(Play|播放)$/ }).click();
      await follow.click();
      await expect(follow).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => view.evaluate((el) => el.scrollTop)).toBe(0);
      const selected = view.getByRole('button', { name: 'two', exact: true });
      await selected.click();
      await expect(selected).toHaveAttribute('aria-pressed', 'true');
      const playingRow = view.locator('[data-playing="true"]');
      await expect
        .poll(async () => {
          if (await playingRow.getByRole('button', { name: 'one', exact: true }).count()) return true;
          await media.evaluate((node) => {
            const el = node as HTMLMediaElement;
            el.playbackRate = 0.25;
            el.currentTime = 0.02;
          });
          const play = bar.getByRole('button', { name: /^(Play|播放)$/ });
          if (await play.isVisible()) await play.click();
          return false;
        })
        .toBe(true);
      await expect(playingRow).toBeVisible();
      await expect(playingRow.getByRole('button', { name: 'one', exact: true })).toBeVisible();
      await expect(playingRow).toHaveAttribute('data-selected', 'false');
      await expect(playingRow.getByRole('button', { name: /^(Play|播放)$/ })).toBeVisible();
      await expect(bar.locator('.desktop-tx-compact')).toHaveCount(0);
      await expect(page.locator('button.desktop-tx-header-fold')).toHaveCount(0);
      await expectThemeColor(
        playingRow.locator('.desktop-paired-reading__time'),
        'color',
        '--mark-secondary',
      );
      await page.screenshot({ path: test.info().outputPath('paired-reading-wide-playing.png') });
      await expect(audio).toHaveAttribute('data-paired-same-audio', 'true');
      await bar.getByRole('button', { name: /^(Pause|暂停)$/ }).click();
      const waveSelection = page.locator('.desktop-tx-wave-seg.is-selected');
      const second = source.find((unit) => unit.text === 'two');
      if (!second) throw new Error('second source fixture missing');
      await expect(waveSelection).toHaveAttribute('data-wave-unit', second.id);
      await view.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      await expect(follow).toHaveAttribute('aria-pressed', 'false');
      const firstGrip = page
        .locator(`[data-wave-unit="${first.id}"]`)
        .getByTestId('desktop-wave-grip');
      await firstGrip.click();
      await expect(view.getByRole('button', { name: 'one', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(waveSelection).toHaveAttribute('data-wave-unit', first.id);
      await expect.poll(() => view.evaluate((el) => el.scrollTop)).toBe(0);
      const secondRegion = page
        .getByTestId('desktop-waveform')
        .locator(`[part~="region"][part~="${second.id}"]`);
      const regionBounds = await secondRegion.boundingBox();
      if (!regionBounds) throw new Error('second waveform region missing');
      await page.mouse.click(
        regionBounds.x + regionBounds.width / 2,
        regionBounds.y + regionBounds.height / 2,
      );
      await expect(selected).toHaveAttribute('aria-pressed', 'true');
      await expect(waveSelection).toHaveAttribute('data-wave-unit', second.id);
      const remote = await preferenceWindow(app, page);
      await remote.scale(1.4);
      await expect(pairedButton).toHaveCSS('width', '45px');
      await expect(page.locator('.desktop-paired-reading')).toBeVisible();
      await remote.scale(null);
      await remote.close();
      await page.setViewportSize({ width: 880, height: 760 });
      expect(await view.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.screenshot({ path: test.info().outputPath('paired-reading-narrow-dark.png') });
      await timelineButton.click();
      await expect(view).toHaveCount(0);
      await expect(page.locator('.desktop-tx-tiers')).toBeVisible();
      await expect(audio).toHaveAttribute('data-paired-same-audio', 'true');
      expect(await desktopCall(page, session, 'units.list', { layerId })).toEqual(originals);
      const linkBoundary = /^(Link the shared boundary|联动共用边界)$/;
      const splitSegment = /^(Split segment|拆分句段)$/;
      await page
        .locator(`.timeline-annotation[data-unit-id="${first.id}"]`)
        .first()
        .click({ button: 'right' });
      await expect(page.getByRole('menuitem', { name: linkBoundary })).toBeVisible();
      await page.keyboard.press('Escape');
      await page.setViewportSize({ width: 1440, height: 850 });
      const pointPin = page.locator(`[data-point-id="${point.id}"] button[aria-pressed]`);
      await pointPin.click();
      await expect(pointPin).toHaveAttribute('aria-pressed', 'true');
      await pairedButton.click();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Delete');
      await page.keyboard.press('Control+Enter');
      expect(await desktopCall(page, session, 'points.list', { layerId: pointLayer.id })).toEqual([
        expect.objectContaining({ id: point.id, timeMs: 350 }),
      ]);
      await expect(divider).toHaveAttribute('aria-valuenow', '51');
      await divider.dblclick();
      const editor = view.getByRole('textbox');
      const deleteSegment = /^(Delete segment|删除句段)$/;
      const clearAlignment = /^(Clear time alignment|解除时间对齐)$/;
      await audio.evaluate((el) => {
        (el as HTMLAudioElement).currentTime = 0.15;
      });
      await view.getByRole('button', { name: 'two', exact: true }).click({ button: 'right' });
      await expect(page.getByRole('menuitem', { name: deleteSegment })).toBeVisible();
      expect(await audio.evaluate((el) => (el as HTMLAudioElement).currentTime)).toBeCloseTo(0.15);
      await expect(page.getByRole('menuitem', { name: linkBoundary })).toHaveCount(0);
      await expect(page.getByRole('menuitem', { name: splitSegment })).toHaveCount(0);
      await page.keyboard.press('Escape');
      const initialRow = view.locator(`[data-paired-unit="${first.id}"]`);
      await expect(
        initialRow.locator('.desktop-paired-reading__source .self-certainty-badge'),
      ).toBeVisible();
      await expect(
        initialRow.locator(
          '.desktop-paired-reading__translation .desktop-paired-reading__note-mark',
        ),
      ).toBeVisible();
      await expect(
        initialRow.locator('.desktop-paired-reading__translation .self-certainty-badge'),
      ).toHaveCount(0);
      const style = view.getByRole('button', { name: /^Paired translation · (Style|样式)$/ });
      await expect(style).toHaveCount(0);
      await view.locator('.desktop-paired-reading__target-header').click({ button: 'right' });
      const dialog = page.getByRole('dialog', { name: /^(Layer style|层样式)$/ });
      await dialog.getByRole('button', { name: /^(Style|样式)$/ }).click();
      await dialog.getByRole('spinbutton', { name: /^(Size|字号)$/ }).fill('21');
      await expect(view.getByRole('button', { name: 'Translated one', exact: true })).toHaveCSS(
        'font-size',
        '21px',
      );
      await expect(view.getByRole('button', { name: 'one', exact: true })).toHaveCSS(
        'font-size',
        '18px',
      );
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
      await view.getByRole('button', { name: 'one', exact: true }).click({ button: 'right' });
      await expect(page.getByRole('menuitem', { name: deleteSegment })).toBeVisible();
      await expect(page.getByRole('menuitem', { name: clearAlignment })).toBeVisible();
      await page.keyboard.press('Escape');
      await view
        .getByRole('button', { name: 'Translated one', exact: true })
        .click({ button: 'right' });
      await expect(page.getByRole('menuitem', { name: /^(清空「|Clear “)/ })).toBeVisible();
      await expect(page.getByRole('menuitem', { name: linkBoundary })).toHaveCount(0);
      await expect(page.getByRole('menuitem', { name: deleteSegment })).toHaveCount(0);
      await expect(page.getByRole('menuitem', { name: clearAlignment })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await selected.click();
      const originalCell = view.getByRole('button', { name: 'one', exact: true });
      await originalCell.click();
      await expect(originalCell).toHaveAttribute('aria-pressed', 'true');
      await expect(editor).toHaveCount(0);
      await originalCell.click();
      await expect(editor).toHaveValue('one');
      await expect(follow).toHaveAttribute('aria-pressed', 'false');
      await editor.fill('Edited original');
      await editor.press('Enter');
      await expect(
        view.getByRole('button', { name: 'Edited original', exact: true }),
      ).toBeVisible();
      const firstRow = view.locator(`[data-paired-unit="${first.id}"]`);
      await selected.click();
      const translationCell = firstRow.getByRole('button', { name: 'Translated one', exact: true });
      await translationCell.click();
      await expect(translationCell).toHaveCSS('outline-style', 'none');
      const sharedDelete = page.getByRole('dialog', { name: deleteSegment });
      for (const key of ['Delete', 'Backspace']) {
        await page.keyboard.press(key);
        await expect(sharedDelete).toBeVisible();
        await expect(sharedDelete).toContainText(/关联层文本|linked-layer texts/i);
        await expect(sharedDelete.getByRole('button', { name: /^(Cancel|取消)$/ })).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(sharedDelete).toHaveCount(0);
      }
      await expect(translationCell).toHaveText('Translated one');
      await expect(
        firstRow.getByRole('button', { name: 'Edited original', exact: true }),
      ).toBeVisible();
      await expect(page.getByTestId('desktop-edge-status')).toBeVisible();
      await expect(page.getByTestId('desktop-edge-status').locator('input')).toHaveCount(0);
      await expect(translationCell).toHaveAttribute('aria-pressed', 'true');
      await expect(editor).toHaveCount(0);
      await translationCell.click();
      await editor.fill('Cancelled translation');
      await editor.press('Escape');
      await expect(
        firstRow.getByRole('button', { name: 'Translated one', exact: true }),
      ).toBeVisible();

      await expect(
        firstRow.getByRole('button', { name: 'Translated one', exact: true }),
      ).toBeFocused();
      await expect(firstRow.getByRole('button', { name: 'Translated one', exact: true })).toHaveCSS(
        'outline-style',
        'solid',
      );
      const translatedBody = async () =>
        (
          await desktopCall<{ id: string; text: string }[]>(page, session, 'units.list', {
            layerId: translation.id,
          })
        ).find((unit) => unit.id === first.id)?.text;
      expect(await translatedBody()).toBe('Translated one');

      await app.evaluate((main) => {
        const { ipcMain } = main as unknown as {
          ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => Promise<unknown>> };
        };
        const original = ipcMain._invokeHandlers.get('desktop:call');
        if (!original) throw new Error('desktop call handler missing');
        let failOnce = true;
        ipcMain._invokeHandlers.set('desktop:call', async (...args) => {
          if (failOnce && args[2] === 'units.updateText') {
            failOnce = false;
            throw new Error('injected precommit text write failure');
          }
          return original(...args);
        });
      });
      await firstRow.getByRole('button', { name: 'Translated one', exact: true }).dblclick();
      await editor.fill('Edited translation');
      await editor.press('Enter');
      const toast = page
        .locator('.transcription-toast')
        .filter({ hasText: /修改已保留|Your changes were kept/ });
      await expect(toast).toBeVisible();
      await expect(toast).toHaveCSS('opacity', '1');
      await expect(editor).toHaveValue('Edited translation');
      expect(await translatedBody()).toBe('Translated one');
      await page.screenshot({ path: test.info().outputPath('paired-edit-save-toast.png') });
      await toast.getByRole('button', { name: /重试|Retry/ }).click();
      await expect(toast).toBeHidden();
      await editor.press('Enter');
      const savedTranslation = firstRow.getByRole('button', {
        name: 'Edited translation',
        exact: true,
      });
      await expect(savedTranslation).toBeFocused();
      await expect(savedTranslation).toHaveCSS('outline-style', 'solid');
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(savedTranslation).toBeFocused();
      await expect(savedTranslation).toHaveCSS('outline-style', 'solid');
      await savedTranslation.press('Control+z');
      await expect(
        firstRow.getByRole('button', { name: 'Translated one', exact: true }),
      ).toBeVisible();
      await expect(
        firstRow.getByRole('button', { name: 'Edited original', exact: true }),
      ).toBeVisible();
      const secondRow = view.locator(`[data-paired-unit="${second.id}"]`);
      const emptyTranslation = secondRow.getByRole('button', {
        name: /^(填写译文|Add translation)$/,
      });
      await expect(emptyTranslation).toHaveText('');
      await emptyTranslation.click();
      await editor.fill('New translation');
      await editor.press('Enter');
      await expect(
        secondRow.getByRole('button', { name: 'New translation', exact: true }),
      ).toBeVisible();
      await timelineButton.click();
      await expect(view).toHaveCount(0);
      await app.close();

      app = await launch('paired-reading-reopen', undefined, undefined, undefined, locale);
      const reopened = await app.firstWindow();
      await stubFolderDialog(app, copy);
      await reopened.locator('main').getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…)$/ }).click();
      await expect(reopened.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
      await reopened.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await reopened.getByRole('button', { name: /^(对读视图|Parallel view)$/ }).click();
      const reopenedView = reopened.locator('.desktop-paired-reading');
      await reopenedView.locator('.desktop-paired-reading__source-header summary').click();
      await reopenedView.getByRole('menuitemradio', { name: 'Transcription', exact: true }).click();
      await expect(
        reopenedView.getByRole('button', { name: 'Edited original', exact: true }),
      ).toBeVisible();
      await expect(
        reopenedView.getByRole('button', { name: 'New translation', exact: true }),
      ).toBeVisible();
      await expect(
        reopenedView.getByRole('button', { name: 'Translated one', exact: true }),
      ).toBeVisible();
      await reopenedView
        .getByRole('button', { name: 'Translated one', exact: true })
        .click({ button: 'right' });
      await reopened.getByRole('menuitem', { name: /^(清空「|Clear “)/ }).click();
      await reopened
        .getByRole('button', { name: /^(清空本层正文与草稿|Clear this layer’s text and drafts)$/ })
        .click();
      await expect(
        reopenedView.getByRole('button', { name: 'Translated one', exact: true }),
      ).toHaveCount(0);
      await expect(
        reopenedView.getByRole('button', { name: 'Edited original', exact: true }),
      ).toBeVisible();
      await expect(
        reopenedView.getByRole('button', { name: 'New translation', exact: true }),
      ).toBeVisible();
      const attachedText = reopenedView.getByRole('button', {
        name: 'Untimed sample 0',
        exact: true,
      });
      await attachedText.click();
      if ((await reopenedView.getByRole('textbox').count()) === 0) await attachedText.click();
      const attachedEditor = reopenedView.getByRole('textbox');
      await expect(attachedEditor).toHaveValue('Untimed sample 0');
      await attachedEditor.fill('Continued with recording');
      await attachedEditor.press('Enter');
      await expect(attachedEditor).toHaveValue('');
      await expect(
        reopenedView.getByRole('button', { name: 'Continued with recording', exact: true }),
      ).toBeVisible();
      await attachedEditor.press('Escape');
      await expandContextPane(reopened);
      const manuscriptsMenu = reopened.getByRole('button', { name: /^(Transcripts|转写稿)$/ });
      if ((await manuscriptsMenu.getAttribute('aria-expanded')) === 'false')
        await manuscriptsMenu.click();
      await reopened.getByRole('button', { name: /^Take(?:$|\s)/ }).click();
      await reopenedView
        .getByRole('button', { name: 'three', exact: true })
        .click({ button: 'right' });
      await expect(reopened.getByRole('menuitem', { name: deleteSegment })).toBeVisible();
      await expect(reopened.getByRole('menuitem', { name: clearAlignment })).toHaveCount(0);
      await reopened.keyboard.press('Escape');
      await app.evaluate((main) => {
        const { ipcMain } = main as unknown as {
          ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => Promise<unknown>> };
        };
        const original = ipcMain._invokeHandlers.get('desktop:call');
        if (!original) throw new Error('desktop call handler missing');
        ipcMain._invokeHandlers.set('desktop:call', async (...args) => {
          if (args[2] === 'units.undo' || args[2] === 'units.redo') {
            const input = args[3] as { manuscriptId: string };
            return {
              stale: {
                scopeId: 'manuscript/' + input.manuscriptId,
                direction: args[2] === 'units.undo' ? 'undo' : 'redo',
                frameId: 'synthetic-stale-step',
                epoch: 1,
                revisions: {},
              },
            };
          }
          if (args[2] === 'history.drop') return { dropped: true };
          return original(...args);
        });
      });
      const stale = reopened.getByTestId('desktop-edge-stale');
      for (const [key, button] of [
        ['Control+z', /放弃这一步撤销|Drop this undo step/],
        ['Control+Shift+z', /放弃这一步重做|Drop this redo step/],
      ] as const) {
        await reopened.keyboard.press(key);
        await expect(stale).toBeVisible();
        await stale.getByRole('button', { name: button }).click();
        await expect(stale).toHaveCount(0);
      }
      if ((await manuscriptsMenu.getAttribute('aria-expanded')) === 'false')
        await manuscriptsMenu.click();
      await reopened.getByRole('button', { name: /^Paired text workflow/ }).click();
      const paragraph = reopenedView.getByRole('button', {
        name: 'Text first paragraph',
        exact: true,
      });
      await paragraph.click();
      await paragraph.click();
      const textEditor = reopenedView.getByRole('textbox');
      await expect(textEditor).toHaveValue('Text first paragraph');
      await textEditor.fill('Text saved and continued');
      await textEditor.press('Enter');
      await expect(textEditor).toHaveValue('');
      await expect(
        reopenedView.getByRole('button', { name: 'Text saved and continued', exact: true }),
      ).toBeVisible();
      await textEditor.press('Escape');
      await reopenedView
        .getByRole('button', { name: /在此段后|Add paragraph after|Add after/i })
        .first()
        .click();
      await expect(textEditor).toHaveValue('');
      await textEditor.press('Escape');
      await reopened.getByRole('button', { name: /^Take(?:$|\s)/ }).click();
      await reopenedView
        .locator('.desktop-paired-reading__source-header')
        .click({ button: 'right' });
      const layerMenu = reopened.getByRole('dialog', { name: /^(Layer style|层样式)$/ });
      await layerMenu.getByRole('button', { name: /^(New layer|新建层)$/ }).click();
      await layerMenu.getByRole('menuitem', { name: /^(New careful speech|新建语音转写)/ }).click();
      await expect(reopenedView).toHaveCount(0);
      await expect(reopened.locator('.desktop-tx-tiers')).toBeVisible();
    } finally {
      await app.close();
      rmSync(copy, { recursive: true, force: true });
    }
  });
}
