import { useDesignScale } from './desktop-layout';
import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { openWaveformZoom, launch, stubFolderDialog, transcriptionMedia } from './project-flow.fixtures';

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`long recording loads spectral tiles only in spectrum modes: ${locale}`, async () => {
    const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!folder) throw new Error('desktop flow folder missing');
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-peak-modes-'));
    cpSync(folder, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { force: true });
    const audio = join(copy, 'clip.wav');
    const ffmpeg =
      process.env.JIEYU_DESKTOP_TEST_FFMPEG_PATH ??
      process.env.JIEYU_DESKTOP_FFMPEG_PATH ??
      '/usr/bin/ffmpeg';
    execFileSync(
      ffmpeg,
      [
        '-y',
        '-f',
        'lavfi',
        '-i',
        'aevalsrc=0.35*sin(2*PI*if(gte(t\\,120)\\,125*t\\,440*mod(t\\,1)+1600*mod(t\\,1)*mod(t\\,1))):s=16000',
        '-t',
        '121',
        audio,
      ],
      { stdio: 'ignore' },
    );
    const db = new Database(join(copy, 'project.sqlite'));
    try {
      const hash = createHash('sha256').update(readFileSync(audio)).digest('hex');
      db.prepare("UPDATE media SET duration = 121, sha256 = ? WHERE relpath = 'clip.wav'").run(
        hash,
      );
    } finally {
      db.close();
    }
    const app = await launch(
      `peak-mode-${locale}`,
      undefined,
      { JIEYU_DESKTOP_FFMPEG_PATH: process.env.JIEYU_DESKTOP_FFMPEG_PATH ?? ffmpeg },
      undefined,
      locale,
    );
    try {
      await stubFolderDialog(app, copy);
      const page = await app.firstWindow();
      await page.locator('main').getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…)$/ }).click();
      await useDesignScale(page);
      await page.getByRole('button', { name: 'Clip', exact: true }).click();
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await expect(page.getByRole('button', { name: /^(Play|播放)$/, exact: true })).toBeEnabled();
      expect(await transcriptionMedia(page).getAttribute('src')).toContain('precomputed-waveform=1');
      const spectrum = page.locator('.desktop-tx-spectrogram');
      await expect(spectrum.locator('img')).toHaveCount(0);
      const samples = page.locator('canvas.desktop-tx-wave-samples');
      await expect(samples).toHaveCount(0);
      const controls = page.getByTestId('desktop-wave-left-controls');
      const view = controls.getByTestId('desktop-view');
      const menu = view.locator('summary');
      const gainTrigger = controls.getByTestId('desktop-wave-gain').locator('summary');
      await expect(
        page.getByTestId('desktop-playback-bar').getByTestId('desktop-view'),
      ).toHaveCount(0);
      await expect(menu.locator('svg.lucide-audio-waveform')).toBeVisible();
      for (const [mode, hasGain] of [
        [/^(Spectrogram|语谱)$/, false],
        [/^(Split view|分屏)$/, true],
      ] as const) {
        await menu.click();
        await expect(view.getByRole('menu')).toHaveCSS('display', 'grid');
        await view.getByRole('menuitemradio', { name: mode }).click();
        await expect(menu).toBeFocused();
        await expect(gainTrigger).toHaveCount(hasGain ? 1 : 0);
        await expect
          .poll(() =>
            spectrum
              .locator('img')
              .first()
              .evaluate(
                (img) => img instanceof HTMLImageElement && img.complete && img.naturalWidth >= 16,
              ),
          )
          .toBe(true);
      }
      await openWaveformZoom(page);
      const slider = page.locator('.desktop-tx-zoom-slider');
      const zoomBox = await slider.boundingBox();
      if (!zoomBox) throw new Error('zoom slider missing');
      await slider.click({ position: { x: zoomBox.width * 0.52, y: zoomBox.height / 2 } });
      await expect(samples).toHaveAttribute('data-ready', 'true');
      await expect(samples).toHaveCSS('opacity', '1');
      await expect(page.getByTestId('desktop-waveform').locator('[part="canvases"]')).toHaveCSS(
        'opacity',
        '0',
      );
      await page.screenshot({ path: test.info().outputPath(`mid-zoom-waveform-${locale}.png`) });
      const zoomTile = page.waitForResponse((response) => {
        const url = new URL(response.url());
        return (
          response.ok() &&
          url.searchParams.has('spectrogram-tile') &&
          Number(url.searchParams.get('length')) < 1
        );
      });
      await slider.press('End');
      await expect(slider).toHaveValue('1000');
      await zoomTile;
      await expect(samples).toHaveAttribute('data-ready', 'true');
      const scroll = page.getByTestId('desktop-waveform').locator('[part="scroll"]');
      const expectSharpViewport = async () => {
        await expect
          .poll(() =>
            spectrum.evaluate((host) => {
              const viewport = host.getBoundingClientRect();
              let covered = viewport.left;
              for (const img of host.querySelectorAll('img')) {
                const bounds = img.getBoundingClientRect();
                if (bounds.right <= viewport.left || bounds.left >= viewport.right) continue;
                if (!img.complete || img.naturalWidth + 1 < bounds.width * devicePixelRatio)
                  return false;
                if (bounds.left > covered + 1) return false;
                covered = Math.max(covered, bounds.right);
              }
              return covered >= viewport.right - 2;
            }),
          )
          .toBe(true);
      };
      await expectSharpViewport();
      const initialScroll = await scroll.evaluate((el) => el.scrollLeft);
      const spectralBounds = await spectrum.boundingBox();
      if (!spectralBounds) throw new Error('spectrogram viewport missing');
      await page.mouse.move(
        spectralBounds.x + spectralBounds.width / 2,
        spectralBounds.y + spectralBounds.height / 2,
      );
      await page.mouse.wheel(600, 0);
      await expect
        .poll(() => scroll.evaluate((el) => el.scrollLeft))
        .toBeGreaterThan(initialScroll);
      const audioElement = transcriptionMedia(page);
      await audioElement.evaluate((audio) => {
        (audio as HTMLMediaElement).currentTime = 30;
      });
      await page.getByRole('button', { name: /^(Play|播放)$/, exact: true }).click();
      await expect
        .poll(() => audioElement.evaluate((audio) => (audio as HTMLMediaElement).currentTime))
        .toBeGreaterThan(30.15);
      const cursorGap = await page
        .getByTestId('desktop-waveform')
        .locator('[part="cursor"]')
        .evaluate(
          (cursor) =>
            new Promise<number>((resolve) => {
              const ruler = document.querySelector('.time-ruler-cursor-line');
              if (!ruler) throw new Error('ruler playhead missing');
              let frame = 0;
              let largestGap = 0;
              const sample = () => {
                const rect = cursor.getBoundingClientRect();
                largestGap = Math.max(
                  largestGap,
                  Math.abs(rect.left + rect.width / 2 - ruler.getBoundingClientRect().left),
                );
                if (++frame >= 24) resolve(largestGap);
                else requestAnimationFrame(sample);
              };
              requestAnimationFrame(sample);
            }),
        );
      await page.getByRole('button', { name: /^(Pause|暂停)$/, exact: true }).click();
      expect(cursorGap).toBeLessThanOrEqual(2);
      await expectSharpViewport();
      await page.screenshot({ path: test.info().outputPath(`max-zoom-spectrum-${locale}.png`) });
      const laterTile = page.waitForRequest((request) => {
        const url = new URL(request.url());
        return (
          url.searchParams.has('spectrogram-tile') && Number(url.searchParams.get('start')) > 80
        );
      });
      await scroll.evaluate((el) => {
        el.scrollLeft = el.scrollWidth;
      });
      await laterTile;
      await expectSharpViewport();
      await expect(samples).toHaveAttribute('data-ready', 'true');
      await expect(page.getByTestId('desktop-waveform').locator('[part="canvases"]')).toHaveCSS(
        'opacity',
        '0',
      );
      expect(
        await samples.evaluate((canvas) => {
          const wave = canvas as HTMLCanvasElement;
          const row = wave
            .getContext('2d')
            ?.getImageData(0, Math.floor(wave.height / 2), wave.width, 1).data;
          return (
            row && Array.from(row).filter((alpha, index) => index % 4 === 3 && alpha > 0).length
          );
        }),
      ).toBeGreaterThan(10);
      expect(
        await samples.evaluate((canvas) => {
          const wave = canvas as HTMLCanvasElement;
          const row = wave
            .getContext('2d')
            ?.getImageData(0, Math.floor(wave.height * 0.15), wave.width, 1).data;
          return row?.some((alpha, index) => index % 4 === 3 && alpha > 0);
        }),
      ).toBe(true);
      await page.screenshot({ path: test.info().outputPath(`max-zoom-waveform-${locale}.png`) });
      await menu.click();
      await page.getByRole('menuitemradio', { name: /^(Waveform|波形)$/ }).click();
      await expect(spectrum.locator('img')).toHaveCount(0);
      const snap = controls.getByRole('button', { name: /^(Disable snap|关闭吸附)$/ });
      await expect(snap).toHaveAttribute('aria-pressed', 'true');
      await snap.click();
      await expect(
        controls.getByRole('button', { name: /^(Enable snap|开启吸附)$/ }),
      ).toHaveAttribute('aria-pressed', 'false');
      await page.locator('.desktop-tx-header-fold').click();
      await expect(controls.locator('.desktop-tx-wave-control-label')).toHaveCount(0);
      await expect(menu).toHaveCSS('height', '32px');
      await expect(gainTrigger).toHaveCSS('height', '32px');
      await gainTrigger.click();
      await expect(controls).toHaveCSS('width', '48px');
      const band = page.locator('.desktop-tx-wave-host');
      const gainOutput = controls.locator('output');
      const triggerBounds = await gainTrigger.boundingBox();
      const outputBounds = await gainOutput.boundingBox();
      const bandBounds = await band.boundingBox();
      expect(
        triggerBounds &&
          outputBounds &&
          bandBounds &&
          triggerBounds.x + triggerBounds.width < outputBounds.x &&
          outputBounds.x > bandBounds.x,
      ).toBe(true);
      const baseVolume = await audioElement.evaluate((audio) => (audio as HTMLAudioElement).volume);
      const gain = controls.getByTestId('desktop-wave-gain').locator('input[type="range"]');
      await expect(samples).toHaveAttribute('data-ready', 'true');
      const visibleInUpperBand = () =>
        samples.evaluate((canvas) => {
          const wave = canvas as HTMLCanvasElement;
          const row = wave
            .getContext('2d')
            ?.getImageData(0, Math.floor(wave.height * 0.15), wave.width, 1).data;
          return row?.some((alpha, index) => index % 4 === 3 && alpha > 0);
        });
      await expect.poll(visibleInUpperBand).toBe(true);
      await expect(gain).toHaveCSS('writing-mode', 'horizontal-tb');
      await gain.press('Home');
      await expect(gain).toHaveValue('0.25');
      await expect.poll(visibleInUpperBand).toBe(false);
      await gain.press('ArrowUp');
      await expect(gain).toHaveValue('0.3');
      await gain.press('End');
      await expect(gain).toHaveValue('4');
      expect(await audioElement.evaluate((audio) => (audio as HTMLAudioElement).volume)).toBe(
        baseVolume,
      );
      await controls.getByRole('button', { name: /^(Reset gain to 1x|重置增益为 1x)$/ }).click();
      await expect(gain).toHaveValue('1');
      await gain.press('Escape');
      await expect(gainTrigger).toBeFocused();
      await expect(controls).toHaveCSS('width', '48px');
      await expect(gain).toBeHidden();
    } finally {
      await app.close();
      rmSync(copy, { recursive: true, force: true });
    }
  });
}
