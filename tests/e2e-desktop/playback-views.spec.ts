import { expect, test } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  launch, stubFolderDialog, rememberChosenSession, chosenSessionId, clipLayer, desktopCall,
} from './project-flow.fixtures';

const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1c-3 existing spectrum views keep playback, selection and viewport ${locale}`, async () => {
    if (!folder) throw new Error('desktop flow fixture missing');
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-1c3-views-'));
    cpSync(folder, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
    const app = await launch('1c3-views', undefined, undefined, undefined, locale);
    try {
      await stubFolderDialog(app, copy);
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 1600, height: 1000 });
      await rememberChosenSession(app);
      await page.getByRole('button', { name: /^(Open folder|打开文件夹)$/ }).click();
      await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
      const session = await chosenSessionId(app);
      const { layerId } = await clipLayer(page, session);
      const before = await desktopCall<{ id: string; text: string }[]>(page, session, 'units.list', { layerId });
      const selected = before.find(unit => unit.text === 'two');
      if (!selected) throw new Error('selection fixture missing');
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const play = page.getByRole('button', { name: /^(Play|播放)$/ });
      await expect(play).toBeEnabled();
      const card = page.locator(`.desktop-tx-lane[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${selected.id}"]`).first();
      await card.click({ position: { x: 8, y: 36 } });
      const wave = page.getByTestId('desktop-waveform');
      const wrapper = wave.locator('[part="wrapper"]');
      const scroll = wave.locator('[part="scroll"]');
      const audio = page.locator('audio').first();
      const frameSnapshot = () => wave.evaluate(node => ({
        width: node.clientWidth, parent: node.parentElement?.clientWidth,
        host: node.closest('.desktop-tx-wave-host')?.getBoundingClientRect().width,
        window: innerWidth, zoom: document.querySelector('.desktop-tx-zoom-pct')?.textContent,
      }));
      const stableWidth = () => wrapper.evaluate(node => new Promise<number>(resolve => {
        let last = node.scrollWidth;
        let settled = 0;
        const frame = () => {
          const width = node.scrollWidth;
          settled = width === last ? settled + 1 : 0;
          last = width;
          if (settled >= 3) resolve(width);
          else requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
      }));
      for (const [size, width, height] of [['wide', 1600, 1000], ['narrow', 1000, 760]] as const) {
        await page.setViewportSize({ width, height });
        await page.locator('.desktop-tx-zoom-dock').hover({ force: true });
        const slider = page.locator('.desktop-tx-zoom-slider');
        const sliderBox = await slider.boundingBox();
        if (!sliderBox) throw new Error('zoom control missing');
        await slider.click({ position: { x: sliderBox.width * 0.95, y: sliderBox.height / 2 } });
        await expect.poll(() => wrapper.evaluate(node => node.scrollWidth)).toBeGreaterThan(2000);
        for (const theme of ['light', 'dark'] as const) {
          await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
          const playContrast = await play.evaluate(node => {
            const style = getComputedStyle(node);
            const luminance = (color: string) => {
              const rgb = color.match(/[\d.]+/g)!.slice(0, 3).map(Number).map(value => {
                const normalized = value / 255;
                return normalized <= 0.04045 ? normalized / 12.92 : ((normalized + 0.055) / 1.055) ** 2.4;
              });
              return rgb[0]! * 0.2126 + rgb[1]! * 0.7152 + rgb[2]! * 0.0722;
            };
            const ink = luminance(style.color), paper = luminance(style.backgroundColor);
            return (Math.max(ink, paper) + 0.05) / (Math.min(ink, paper) + 0.05);
          });
          expect(playContrast).toBeGreaterThanOrEqual(4.5);
          for (const [mode, label] of [
            ['spectrogram', /^(Spectrogram|语谱)$/], ['split', /^(Split view|分屏)$/],
          ] as const) {
            const zoom = await page.locator('.desktop-tx-zoom-pct').textContent();
            const contentWidth = await stableWidth();
            const beforeFrame = await frameSnapshot();
            await page.getByTestId('desktop-view').locator('summary').click();
            await page.getByRole('menuitemradio', { name: label }).click();
            await expect(page.locator(`.desktop-tx-wave-host-${mode}`)).toBeVisible();
            await expect(page.locator('.desktop-tx-spectrogram').locator('canvas').first()).toBeVisible();
            await expect(card).toHaveClass(/timeline-annotation-selected/);
            await expect(page.locator('.desktop-tx-ruler')).toBeVisible();
            await expect(page.locator('.desktop-tx-zoom-pct')).toHaveText(zoom!);
            expect(await stableWidth(), JSON.stringify({ beforeFrame, afterFrame: await frameSnapshot() })).toBe(contentWidth);
            await page.getByRole('button', { name: /^(Back 10 seconds|后退 10 秒)$/ }).click();
            await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).currentTime)).toBeLessThan(0.1);
            await play.click();
            await expect.poll(() => audio.evaluate(node => (node as HTMLAudioElement).currentTime)).toBeGreaterThan(0.15);
            await page.getByRole('button', { name: /^(Pause|暂停)$/ }).click();
            const left = await scroll.evaluate(node => node.scrollLeft);
            const specBox = await page.locator('.desktop-tx-spectrogram').boundingBox();
            if (!specBox) throw new Error('spectrum viewport missing');
            await page.mouse.move(specBox.x + specBox.width / 2, specBox.y + specBox.height / 2);
            await page.mouse.wheel(left > 50 ? -200 : 200, 0);
            await expect.poll(() => scroll.evaluate(node => node.scrollLeft)).not.toBe(left);
            await expect(card).toHaveClass(/timeline-annotation-selected/);
            await page.screenshot({ path: test.info().outputPath(`1c3-${locale}-${theme}-${size}-${mode}.png`) });
          }
        }
      }
      expect(await desktopCall(page, session, 'units.list', { layerId })).toEqual(before);
    } finally {
      await app.close();
      rmSync(copy, { recursive: true, force: true });
    }
  });
}
