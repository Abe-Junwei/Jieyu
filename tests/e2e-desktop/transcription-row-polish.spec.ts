import { expectThemeColor, themeColor } from './appearance-color';
import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  launch,
  desktopCall,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  clipLayer,
} from './project-flow.fixtures';
import { batchInterlocutorsEnabled } from './fieldwork-flags';

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`row polish typography, speaker capacity and editing readback ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('desktop seed missing');
    const folder = mkdtempSync(join(tmpdir(), 'jieyu-row-polish-'));
    cpSync(seed, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { force: true });
    const app = await launch('row-polish', undefined, undefined, undefined, locale);
    try {
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 1600, height: 1000 });
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      await page.locator('main').getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…)$/ }).click();
      await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
      const session = await chosenSessionId(app);
      const { layerId } = await clipLayer(page, session);
      const units = await desktopCall<{ id: string; text: string }[]>(page, session, 'units.list', {
        layerId,
      });
      const unit = units[0]!;
      const speaker = await desktopCall<{ id: string }>(page, session, 'speakers.create', {
        operationId: globalThis.crypto.randomUUID(),
        name: 'Kala',
      });
      await desktopCall(page, session, 'speakers.assign', {
        speakerId: speaker.id,
        unitIds: [unit.id],
      });
      await desktopCall(page, session, 'layers.setStyle', {
        id: layerId,
        orthographyId: null,
        displayFont: null,
        displayFontSize: null,
        displayBold: false,
        displayItalic: false,
      });
      await desktopCall(page, session, 'units.setCertainty', {
        unitIds: [unit.id],
        textLayerId: layerId,
        value: 'certain',
      });
      await desktopCall(page, session, 'notes.editUnits', {
        unitIds: [unit.id],
        textLayerId: layerId,
        action: 'add',
        content: { und: 'Synthetic row note' },
      });
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const card = page
        .locator(
          `.desktop-tx-lane[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${unit.id}"]`,
        )
        .first();
      await expect(card).toBeVisible();
      // The pixel samples below target 100%, independent of automatic locale scaling.
      await page.evaluate(() => document.documentElement.style.setProperty('--ui-font-scale', '1'));
      const body = card.locator('.timeline-annotation-text');
      const name = card.getByTestId('speaker-name');
      const note = card.locator('.timeline-annotation-note-icon');
      const certainty = card.locator('.timeline-annotation-self-certainty');
      // Real component, fixed geometry samples independent of waveform zoom/time edits.
      const size = async (width: number, height: number, compact = false, font?: number) => {
        const compactButton = page.locator('.desktop-tx-compact');
        if ((await compactButton.getAttribute('aria-pressed')) !== String(compact)) {
          await compactButton.click();
          await expect(compactButton).toHaveAttribute('aria-pressed', String(compact));
        }
        await card.evaluate(
          (node, value) => {
            const el = node as HTMLElement;
            el.style.width = `${value.width}px`;
            el.style.height = `${value.height}px`;
            el.style.bottom = 'auto';
            const wrapper = el.closest<HTMLElement>('.desktop-tx-addable-segment');
            if (wrapper) wrapper.style.width = `${value.width}px`;
            const lane = el.closest<HTMLElement>('.desktop-tx-lane');
            if (lane) {
              lane.style.height = `${value.height + 8}px`;
              lane.style.minHeight = `${value.height + 8}px`;
            }

            if (value.font) el.style.fontSize = `${value.font}px`;
            else el.style.removeProperty('font-size');
          },
          { width, height, compact, font },
        );
      };
      for (const [palette, theme] of [
        ['ink', 'light'],
        ['ink', 'dark'],
        ['qing', 'light'],
        ['qing', 'dark'],
      ] as const) {
        await page.evaluate(
          ([appearance, mode]) => {
            const root = document.documentElement;
            if (appearance === 'qing') root.dataset.appearance = appearance;
            else root.removeAttribute('data-appearance');
            root.dataset.theme = mode;
          },
          [palette, theme] as const,
        );
        await size(400, 46);
        await card.click({ button: 'right', position: { x: 100, y: 10 } });
        await page.keyboard.press('Escape');
        const selectionColor = await themeColor(card, '--tx-selection-anchor');
        await expect
          .poll(() => card.evaluate((el) => getComputedStyle(el, '::after').backgroundColor))
          .toBe(selectionColor);
        await expect(card).toHaveCSS('border-top-width', '1px');
        await expect(body).toHaveCSS('font-size', '13px');
        await expect(body).toHaveCSS('line-height', '18px');
        await expect(name).toBeVisible();
        await expect(name.locator('[data-person-role="speaker"] svg')).toBeVisible();
        await expect(note).toBeVisible();
        await expect(certainty).toBeVisible();
        const boxes = await card.evaluate((el) => {
          const a = el.querySelector('.timeline-annotation-note-icon')!.getBoundingClientRect();
          const b = el
            .querySelector('.timeline-annotation-self-certainty')!
            .getBoundingClientRect();
          return {
            target: a.width,
            apart: a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
          };
        });
        expect(boxes.target).toBeGreaterThanOrEqual(24);
        expect(boxes.apart).toBe(true);
        const read = await body.evaluate((el) => ({
          x: el.getBoundingClientRect().x + parseFloat(getComputedStyle(el).paddingInlineStart),
          font: getComputedStyle(el).font,
          start: getComputedStyle(el).paddingInlineStart,
          end: getComputedStyle(el).paddingInlineEnd,
        }));
        await page.screenshot({
          path: test.info().outputPath(`row-${locale}-${palette}-${theme}-read.png`),
        });
        await card.locator('.timeline-annotation-text').dblclick();
        const editor = card.locator('.timeline-annotation-input');
        await expect(editor).toBeVisible();
        await expectThemeColor(card, 'border-top-color', '--tx-edit-border');
        await expect(card).toHaveCSS('outline-style', palette === 'qing' ? 'solid' : 'none');
        if (palette === 'qing') {
          await expectThemeColor(card, 'outline-color', '--focus-color');
          await expect(card).toHaveCSS('outline-offset', '1px');
        }
        await expect
          .poll(() => card.evaluate((el) => getComputedStyle(el).boxShadow))
          .toContain('inset');
        await expect(editor).toHaveCSS('font-size', '13px');
        await expect(editor).toHaveCSS('line-height', '18px');
        await expect(note).toHaveCount(0);
        await expect(certainty).toHaveCount(0);
        const edit = await editor.evaluate((el) => ({
          x: el.getBoundingClientRect().x + parseFloat(getComputedStyle(el).paddingInlineStart),
          font: getComputedStyle(el).font,
          start: getComputedStyle(el).paddingInlineStart,
          end: getComputedStyle(el).paddingInlineEnd,
        }));
        expect(edit.start).toBe(read.start);
        expect(edit.end).toBe(read.end);
        expect(Math.abs(edit.x - read.x)).toBeLessThanOrEqual(1);
        const text = `naŋ kʰa ə̃ ${theme} edited`;
        await editor.fill(text);
        await page.screenshot({
          path: test.info().outputPath(`row-${locale}-${palette}-${theme}-edit.png`),
        });
        await editor.press('Tab');
        await expect
          .poll(
            async () =>
              (
                await desktopCall<{ id: string; text: string }[]>(page, session, 'units.list', {
                  layerId,
                })
              ).find((u) => u.id === unit.id)?.text,
          )
          .toBe(text);
        await editor.press('Escape');
        await expect(body).toHaveText(text);
        await expect(certainty).toBeVisible();
        await expect(note).toBeVisible();
        await size(72, 28, true);
        await expect(body).toHaveCSS('font-size', '12px');
        await expect(body).toHaveCSS('line-height', '16px');
        await expect(name).toBeHidden();
        await expect(card).toHaveAttribute('data-speaker-hidden', 'true');
        await expect(body).toHaveCSS('text-overflow', 'clip');
        await expect(note).toBeHidden();
        await expect(card).toHaveAttribute(
          'aria-label',
          batchInterlocutorsEnabled
            ? `${locale === 'zh-CN' ? '说话人' : 'Speaker'} · Kala · P001\n${text}`
            : `Kala\n${text}`,
        );
        await page.screenshot({
          path: test.info().outputPath(`row-${locale}-${palette}-${theme}-compact.png`),
        });
        // 40 ms and 10 ms at 600 px/s, matching the adjacent short-card samples.
        for (const width of [24, 6]) {
          await size(width, 28, true);
          const mark = card.locator('.timeline-annotation-content-mark');
          await expect(mark).toBeVisible();
          await expect(mark.locator('i').first()).toHaveCSS(
            'display',
            width === 6 ? 'none' : 'block',
          );
          const slot = (await card.boundingBox())!;
          const ink = (await mark.boundingBox())!;
          expect(ink.x).toBeGreaterThanOrEqual(slot.x);
          expect(ink.x + ink.width).toBeLessThanOrEqual(slot.x + slot.width);
        }
        await size(14, 28, true);
        await expect(card.locator('.timeline-annotation-content-mark')).toBeVisible();
        await expect(card).toHaveCSS('border-top-color', selectionColor);
        await expect
          .poll(() => card.evaluate((el) => getComputedStyle(el, '::after').width))
          .toBe('0px');
        await size(400, 80, false, 24);
        await expect(body).toHaveCSS('font-size', '24px');
        await expect(name).toBeVisible();
        await page.screenshot({
          path: test.info().outputPath(`row-${locale}-${palette}-${theme}-large.png`),
        });
      }
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await expect(body).toHaveText('naŋ kʰa ə̃ dark edited');
      const metadata = await desktopCall<{ id: string; speakerId: string }[]>(
        page,
        session,
        'units.list',
        { layerId },
      );
      expect(metadata.find((u) => u.id === unit.id)?.speakerId).toBe(speaker.id);
    } finally {
      await app.close();
      rmSync(folder, { recursive: true, force: true });
    }
  });
}
