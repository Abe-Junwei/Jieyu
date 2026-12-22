import { preferenceWindow } from './wave-scale-window';
import { capturePanelThemes } from './panel-theme-capture';
import { expect, test } from '@playwright/test';
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import {
  openWaveformZoom,
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  desktopCall,
} from './project-flow.fixtures';

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`waveform playback scroll modes, manual suspension and readback ${locale}`, async () => {
    const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!folder) throw Error('desktop fixture missing');
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-scroll-'));
    const userData = mkdtempSync(join(tmpdir(), 'jieyu-scroll-user-'));
    cpSync(folder, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { force: true, recursive: true });
    const wav = Buffer.alloc(44 + 16000 * 30);
    readFileSync(join(copy, 'clip.wav')).copy(wav, 0, 0, 44);
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.writeUInt32LE(wav.length - 44, 40);
    for (let sample = 0; sample < 8000 * 30; sample++) {
      wav.writeInt16LE(
        Math.round(
          6000 *
            Math.sin((sample / 8000) * 2 * Math.PI * 220) *
            Math.sin((sample / 8000) * 2 * Math.PI * 1.3),
        ),
        44 + sample * 2,
      );
    }
    writeFileSync(join(copy, 'scroll.wav'), wav);
    let app = await launch('waveform-scroll', userData, undefined, undefined, locale);
    try {
      let page = await app.firstWindow();
      page.setDefaultTimeout(10000);
      await page.setViewportSize({ width: 1600, height: 1000 });
      await stubFolderDialog(app, copy);
      await rememberChosenSession(app);
      await page.getByRole('button', { name: /^(Open folder|打开文件夹)$/ }).click();
      await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
      let session = await chosenSessionId(app);
      const media = await desktopCall<{ id: string }>(page, session, 'media.create', {
        relpath: 'scroll.wav',
        duration: 30,
        sha256: createHash('sha256').update(wav).digest('hex'),
      });
      const manuscript = await desktopCall<{ id: string }>(page, session, 'manuscripts.create', {
        title: { und: 'Scroll fixture' },
        mediaId: media.id,
      });
      const layer = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId: manuscript.id,
        key: 'tx',
        name: { und: 'Scroll layer' },
        tierType: 'time-aligned',
        contentType: 'transcription',
      });
      await desktopCall(page, session, 'units.create', {
        layerId: layer.id,
        startMs: 10000,
        endMs: 12000,
        text: 'Scroll target',
      });
      const before = await desktopCall<{ id: string; startMs: number; endMs: number }[]>(
        page,
        session,
        'units.list',
        { layerId: layer.id },
      );
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const manuscripts = page.getByRole('button', { name: /^(Transcripts|转写稿)$/ });
      if ((await manuscripts.getAttribute('aria-expanded')) === 'false') await manuscripts.click();
      await page.getByRole('button', { name: /^Scroll fixture/ }).click();
      const play = () => page.getByRole('button', { name: /^(Play|播放)$/ });
      const pause = () => page.getByRole('button', { name: /^(Pause|暂停)$/ });
      await expect
        .poll(() =>
          page
            .locator('audio')
            .first()
            .evaluate((a: HTMLAudioElement) => a.duration),
        )
        .toBe(30);
      await expect(play()).toBeEnabled();
      const menu = () => page.getByTestId('desktop-wave-scroll');
      const scrollOverride = process.env.VITE_DESKTOP_WAVEFORM_PLAYBACK_SCROLL_V1_ENABLED;
      if (['0', 'false'].includes(scrollOverride?.trim().toLowerCase() ?? '')) {
        await expect(menu()).toHaveCount(0);
        await expect(page.getByTestId('desktop-wave-scroll-return')).toHaveCount(0);
        await play().click();
        await expect
          .poll(() =>
            page
              .locator('audio')
              .first()
              .evaluate((a: HTMLAudioElement) => a.currentTime),
          )
          .toBeGreaterThan(0.2);
        return;
      }
      const factor = locale === 'zh-CN' ? 1.02 : 1;
      const status = () => page.getByTestId('desktop-wave-scroll-status');
      const wave = () => page.getByTestId('desktop-waveform');
      const scroll = () => wave().locator('[part="scroll"]');
      const audio = () => page.locator('audio').first();
      const viewMenu = page.locator('.desktop-tx-wave-view-options');
      const display = viewMenu.locator('..').locator('summary');
      await display.click();
      await capturePanelThemes(viewMenu, 'wave-view-menu');
      await display.click();
      let checkedMenu = false;
      const choose = async (mode: 'off' | 'page' | 'center') => {
        await menu().locator('summary').click();
        if (!checkedMenu) {
          const options = menu().getByRole('menu');
          const row = options.getByRole('menuitemradio').first();
          await expect(row).toHaveCSS('height', Math.round(32 * factor) + 'px');
          await expect(row).toHaveCSS(
            'font-size',
            (14 * factor).toFixed(2).replace(/\.00$/, '') + 'px',
          );
          await capturePanelThemes(options, 'wave-scroll-menu');
          checkedMenu = true;
        }
        const names = { off: /^(Off|关闭)$/, page: /^(Page|翻页)$/, center: /^(Centered|居中)$/ };
        await menu().getByRole('menuitemradio', { name: names[mode] }).click();
        const icons = {
          off: 'circle-off',
          page: 'arrow-right-to-line',
          center: 'arrows-to-axis-dashed-vertical',
        };
        await expect(menu().locator(`summary .lucide-${icons[mode]}`)).toBeVisible();
      };
      const assertReturnPlacement = async () => {
        await exposeReturn();
        const geometry = await page.getByTestId('desktop-wave-scroll-return').evaluate((n) => {
          const host = n.closest('.desktop-tx-wave-host')!.getBoundingClientRect();
          const button = n.getBoundingClientRect();
          return {
            top: button.top - host.top,
            right: host.right - button.right,
            width: button.width,
            height: button.height,
            background: getComputedStyle(n).backgroundColor,
          };
        });
        expect(geometry.top).toBeCloseTo(8, 0);
        expect(geometry.right).toBeCloseTo(12, 0);
        expect(geometry.width).toBe(Math.round(28 * factor));
        expect(geometry.height).toBe(Math.round(28 * factor));
        expect(geometry.background).not.toBe('rgba(0, 0, 0, 0)');
        const label = menu().locator('summary .desktop-tx-wave-control-value');
        if (await label.count()) {
          await expect(label).not.toBeEmpty();
          await expect(label).toHaveCSS('text-overflow', 'ellipsis');
        }
        await expect(
          page.getByTestId('desktop-wave-scroll-return').locator('.lucide-locate-fixed'),
        ).toBeVisible();
      };
      const frames = (count: number) =>
        page.evaluate(
          (c) =>
            new Promise<void>((resolve) => {
              const tick = () => (--c <= 0 ? resolve() : requestAnimationFrame(tick));
              requestAnimationFrame(tick);
            }),
          count,
        );
      const sample = () =>
        scroll().evaluate((n) => {
          const root = n.getRootNode() as ShadowRoot;
          const a = root.querySelector('audio') ?? document.querySelector('audio');
          return {
            left: n.scrollLeft,
            width: n.clientWidth,
            total: n.scrollWidth,
            time: (a as HTMLAudioElement | null)?.currentTime,
          };
        });
      const seek = (time: number) =>
        audio().evaluate((a: HTMLAudioElement, t) => {
          a.currentTime = t;
        }, time);
      const headFraction = () =>
        scroll().evaluate((n) => {
          const cursor = (n.getRootNode() as ShadowRoot).querySelector('[part="cursor"]')!;
          return (cursor.getBoundingClientRect().x - n.getBoundingClientRect().x) / n.clientWidth;
        });
      const wheel = async (delta: number) => {
        const box = await wave().boundingBox();
        if (!box) throw Error('wave missing');
        await page.mouse.move(box.x + box.width / 2, box.y + 70);
        await page.mouse.wheel(delta, 0);
        await frames(3);
      };
      const exposeReturn = async () => {
        const button = page.getByTestId('desktop-wave-scroll-return');
        // A late media/scope settle can clear a suspension that was just made; re-suspend until the button holds.
        await expect
          .poll(
            async () => {
              if (await button.isVisible()) return true;
              const { left } = await sample();
              await wheel(left > 100 ? -80 : 80);
              await frames(5);
              return button.isVisible();
            },
            { timeout: 15_000 },
          )
          .toBe(true);
      };
      const returnToPlayhead = async () => {
        const button = page.getByTestId('desktop-wave-scroll-return');
        // A scope settle can remove the button after it was visible and before the click attaches.
        await expect
          .poll(
            async () => {
              if (!(await button.isVisible())) {
                const { left } = await sample();
                await wheel(left > 100 ? -80 : 80);
                await frames(5);
                return false;
              }
              try {
                await button.click({ timeout: 1000 });
                return true;
              } catch {
                return false;
              }
            },
            { timeout: 20_000 },
          )
          .toBe(true);
      };
      // A view switch rebuilds the waveform; wait for the rebuilt, zoomed scroller before reading offsets or clicking.
      const waveSettled = async () => {
        await expect(menu().locator('summary')).toHaveAttribute('aria-disabled', 'false', {
          timeout: 30_000,
        });
        await expect
          .poll(() => scroll().evaluate((n) => n.scrollWidth / n.clientWidth), { timeout: 30_000 })
          .toBeGreaterThan(4);
        await frames(5);
      };
      await expect(menu().locator('summary')).toHaveAccessibleName(/Centered|居中/);
      await expect(menu().locator('summary .lucide-arrows-to-axis-dashed-vertical')).toBeVisible();
      await expect(page.getByTestId('desktop-wave-scroll-return')).toHaveCount(0);
      await openWaveformZoom(page);
      await page.locator('.desktop-tx-zoom-slider').fill('600');
      await expect(status()).toContainText(/Suspended|已暂挂/);
      await expect
        .poll(() => scroll().evaluate((n) => n.scrollWidth / n.clientWidth))
        .toBeGreaterThan(4);
      const remote = await preferenceWindow(app, page);
      const key = 'jieyu:waveform-playback-scroll-mode';
      for (const [mode, icon] of [
        ['off', 'circle-off'],
        ['page', 'arrow-right-to-line'],
        ['center', 'arrows-to-axis-dashed-vertical'],
      ] as const) {
        await remote.peer.evaluate(([key, mode]) => localStorage.setItem(key!, mode!), [key, mode]);
        await expect(menu().locator(`summary .lucide-${icon}`)).toBeVisible();
        if (mode !== 'off') await expect(status()).toContainText(/Suspended|已暂挂/);
      }
      const metrics: number[][] = [];
      const scaleTrack = async (scale: number | null, anchor: boolean) => {
        const old = await sample();
        await remote.scale(scale);
        await frames(18);
        const next = await sample();
        expect(Math.abs(next.total - old.total)).toBeLessThanOrEqual(1);
        if (anchor) expect(Math.abs(next.left - old.left)).toBeLessThanOrEqual(1);
        const delta = await scroll().evaluate((n) => {
          const cursor = (n.getRootNode() as ShadowRoot)
            .querySelector('[part="cursor"]')!
            .getBoundingClientRect();
          const ruler = document
            .querySelector('.desktop-tx-ruler .time-ruler-cursor-line')!
            .getBoundingClientRect();
          return Math.abs(cursor.x + cursor.width / 2 - ruler.x);
        });
        metrics.push([scale ?? factor, next.total - old.total, next.left - old.left, delta]);
        writeFileSync(test.info().outputPath('scale-track.json'), JSON.stringify(metrics));
        expect(delta).toBeLessThanOrEqual(1);
      };
      await seek(10);
      await returnToPlayhead();
      await play().click();
      await frames(30);
      await scaleTrack(1.4, false);
      await scaleTrack(null, false);
      await frames(54);
      expect(await headFraction()).toBeCloseTo(0.5, 1);
      await expect(page.getByTestId('desktop-wave-scroll-return')).toHaveCount(0);
      const alignment = await wave()
        .locator('[part="cursor"]')
        .evaluate(
          (n) =>
            new Promise<number[]>((resolve) => {
              const samples: number[] = [];
              const tick = () => {
                const ruler = document.querySelector('.desktop-tx-ruler .time-ruler-cursor-line')!;
                samples.push(
                  Math.abs(
                    n.getBoundingClientRect().x +
                      n.getBoundingClientRect().width / 2 -
                      ruler.getBoundingClientRect().x,
                  ),
                );
                if (samples.length === 30) resolve(samples);
                else requestAnimationFrame(tick);
              };
              requestAnimationFrame(tick);
            }),
        );
      writeFileSync(test.info().outputPath('alignment.json'), JSON.stringify(alignment));
      expect(Math.max(...alignment)).toBeLessThanOrEqual(1);
      await wheel(-80);
      await expect(status()).toContainText(/Suspended|已暂挂/);
      const suspended = (await sample()).left;
      // #711: rebuilding the renderer while suspended must preserve browsing, not just playback.
      expect(suspended).toBeGreaterThan(0);
      for (const mode of [/^(Spectrogram|语谱)$/, /^(Split view|分屏)$/, /^(Waveform|波形)$/]) {
        const timeBefore = await audio().evaluate((a: HTMLAudioElement) => a.currentTime);
        await page.getByTestId('desktop-view').locator('summary').click();
        await page.getByRole('menuitemradio', { name: mode }).click();
        await expect(pause()).toBeEnabled();
        await frames(10);
        await expect(status()).toContainText(/Suspended|已暂挂/);
        expect((await sample()).left).toBeCloseTo(suspended, 0);
        await expect
          .poll(() => audio().evaluate((a: HTMLAudioElement) => a.currentTime))
          .toBeGreaterThan(timeBefore);
      }
      await frames(310);
      expect((await sample()).left).toBeCloseTo(suspended, 0);
      await pause().click();
      await play().click();
      await frames(12);
      expect((await sample()).left).toBeCloseTo(suspended, 0);
      const back = page.getByRole('button', {
        name: /^(Back 10 seconds|后退 10 秒|Replay 3 seconds.*|回听 3 秒.*)$/,
      });
      await back.click();
      await frames(10);
      expect((await sample()).left).toBeCloseTo(suspended, 0);
      await returnToPlayhead();
      await expect(status()).toContainText(/Following|跟随中/);
      await frames(15);
      expect(await headFraction()).toBeCloseTo(0.5, 1);
      await wheel(800);
      const afterForward = (await sample()).left;
      await seek(1);
      await frames(12);
      expect((await sample()).left).toBeCloseTo(afterForward, 0);
      await choose('page');
      await seek(20);
      await frames(4);
      expect(await headFraction()).toBeGreaterThan(0.1);
      expect(await headFraction()).toBeLessThan(0.22);
      await pause().click();
      await seek(8);
      await frames(4);
      expect(await headFraction()).toBeGreaterThan(0.78);
      expect(await headFraction()).toBeLessThan(0.95);
      await play().click();
      await choose('off');
      const off = (await sample()).left;
      await seek(22);
      await frames(120);
      expect((await sample()).left).toBeCloseTo(off, 0);
      // Off mode locates once; freeze the playhead for geometry, then verify playback does not scroll.
      await pause().click();
      await returnToPlayhead();
      await frames(2);
      expect(await headFraction()).toBeCloseTo(0.5, 1);
      const once = (await sample()).left;
      await play().click();
      await frames(15);
      expect((await sample()).left).toBeCloseTo(once, 0);
      await expect(status()).toContainText(/off|关闭/);
      await choose('center');
      await pause().click();
      // Native scroll remains where the user leaves it while paused; replay cannot clear suspension.
      await wheel(-400);
      const paused = (await sample()).left;
      await play().click();
      await frames(12);
      expect((await sample()).left).toBeCloseTo(paused, 0);
      await pause().click();
      await returnToPlayhead();
      const playbackOverride = process.env.VITE_DESKTOP_PLAYBACK_CONTROLS_V1_ENABLED;
      if (!['0', 'false'].includes(playbackOverride?.trim().toLowerCase() ?? '')) {
        await seek(11);
        await frames(3);
        await page
          .locator('.timeline-annotation')
          .filter({ hasText: 'Scroll target' })
          .first()
          .click({ position: { x: 8, y: 36 } });
        await wave().hover({ position: { x: 30, y: 30 } });
        await page
          .locator('.desktop-tx-range-controls')
          .getByRole('button', { name: /Loop selection|循环选区/ })
          .click();
        await wheel(-100);
        const loopingLeft = (await sample()).left;
        await frames(160);
        const loopingTime = await audio().evaluate((a: HTMLAudioElement) => a.currentTime);
        expect(loopingTime).toBeGreaterThanOrEqual(10);
        expect(loopingTime).toBeLessThan(12);
        expect((await sample()).left).toBeCloseTo(loopingLeft, 0);
        await wave().hover({ position: { x: 30, y: 30 } });
        await page
          .locator('.desktop-tx-range-controls')
          .getByRole('button', { name: /Stop looping selection|关闭选区循环/ })
          .click();
      } else {
        await page
          .getByRole('button', { name: /Enable global loop playback|开启全局循环播放/ })
          .click();
        await seek(29.5);
        await play().click();
        await wheel(-100);
        const loopingLeft = (await sample()).left;
        await frames(90);
        expect(await audio().evaluate((a: HTMLAudioElement) => a.currentTime)).toBeLessThan(2);
        expect((await sample()).left).toBeCloseTo(loopingLeft, 0);
        await page
          .getByRole('button', { name: /Disable global loop playback|关闭全局循环播放/ })
          .click();
        await pause().click();
      }
      await returnToPlayhead();
      for (const mode of [/^(Spectrogram|语谱)$/, /^(Split view|分屏)$/, /^(Waveform|波形)$/]) {
        await page.getByTestId('desktop-view').locator('summary').click();
        await page.getByRole('menuitemradio', { name: mode }).click();
        await expect(menu()).toBeVisible();
        await expect(menu().locator('summary')).toHaveAttribute('aria-disabled', 'false');
        await assertReturnPlacement();
        await waveSettled();
      }
      await seek(11);
      await returnToPlayhead();
      await menu().locator('summary').focus();
      await page.keyboard.press('ArrowRight');
      await expect(menu()).toHaveAttribute('open', '');
      await page.keyboard.press('Escape');
      await expect(menu().locator('summary')).toBeFocused();
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.screenshot({ path: test.info().outputPath(`scroll-${locale}-dark.png`) });
      await page.locator('.desktop-tx-header-fold').click();
      await expect(menu().locator('summary .desktop-tx-wave-control-value')).toHaveCount(0);
      await expect
        .poll(() =>
          menu()
            .locator('summary')
            .evaluate((n) => n.getBoundingClientRect().width),
        )
        .toBe(Math.round(32 * factor));
      await choose('page');
      await assertReturnPlacement();
      await page.screenshot({ path: test.info().outputPath(`scroll-${locale}-folded.png`) });
      await page.locator('.desktop-tx-header-fold').click();
      await choose('center');
      await page.setViewportSize({ width: 1000, height: 760 });
      await frames(10);
      const waveCursorX = await wave()
        .locator('[part="cursor"]')
        .evaluate((n) => n.getBoundingClientRect().x);
      const rulerCursorX = await page
        .locator('.desktop-tx-ruler .time-ruler-cursor-line')
        .evaluate((n) => n.getBoundingClientRect().x);
      expect(Math.abs(waveCursorX - rulerCursorX)).toBeLessThanOrEqual(2);
      await assertReturnPlacement();
      await expect(status()).toBeVisible();
      await page.screenshot({ path: test.info().outputPath(`scroll-${locale}-narrow.png`) });
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
      await page.setViewportSize({ width: 1600, height: 1000 });
      await frames(10);
      await menu().locator('summary').click();
      await page.screenshot({ path: test.info().outputPath(`scroll-${locale}-light-menu.png`) });
      await page.keyboard.press('Escape');
      // Real settings entry, then application restart: verify both stored choice and live behavior.
      for (const [position, speed] of [
        [200, '2'],
        [850, '0.75'],
      ] as const) {
        await openWaveformZoom(page);
        await page.locator('.desktop-tx-zoom-slider').fill(String(position));
        await expect(status()).toContainText(/Suspended|已暂挂/);
        await seek(11);
        await returnToPlayhead();
        const rate = page.getByTestId('desktop-rate');
        await rate.locator('summary').click();
        await rate
          .getByRole('menuitemradio', { name: speed === '2' ? /^2(?:\.0)?×$/ : /^0\.75×$/ })
          .click();
        await play().click();
        await frames(30);
        expect(await headFraction()).toBeCloseTo(0.5, 1);
        await pause().click();
      }
      await page
        .locator('.timeline-annotation')
        .filter({ hasText: 'Scroll target' })
        .first()
        .click({ position: { x: 8, y: 36 } });
      await returnToPlayhead();
      await openWaveformZoom(page);
      await page.getByRole('button', { name: /^(Fit selection|适应选区)$/ }).click();
      await expect(status()).toContainText(/Suspended|已暂挂/);
      await returnToPlayhead();
      await openWaveformZoom(page);
      await page.getByRole('button', { name: /^(Fit all|适应全部)$/ }).click();
      await expect(status()).toContainText(/Suspended|已暂挂/);
      expect((await sample()).total / (await sample()).width).toBeLessThan(1.01);
      await openWaveformZoom(page);
      await page.locator('.desktop-tx-zoom-slider').fill('600');
      await expect
        .poll(() => scroll().evaluate((n) => n.scrollWidth / n.clientWidth))
        .toBeGreaterThan(4);
      await frames(5);
      await returnToPlayhead();
      await frames(3);
      // The shell collapses its side pane on ruler pointerdown; settle that layout before measuring the drag.
      const shellPane = page.locator('.app-left-rail-pane-toggle');
      if ((await shellPane.getAttribute('aria-expanded')) === 'true') await shellPane.click();
      await frames(5);
      await returnToPlayhead();
      await expect.poll(headFraction).toBeCloseTo(0.5, 1);
      const rulerBox = await page.locator('.desktop-tx-ruler .time-ruler-inner').boundingBox();
      if (!rulerBox) throw Error('ruler missing');
      const beforeRulerTime = await audio().evaluate((a: HTMLAudioElement) => a.currentTime);
      await page.mouse.move(rulerBox.x + rulerBox.width / 2, rulerBox.y + 10);
      await page.mouse.down();
      const beforeRulerPan = (await sample()).left;
      await scaleTrack(1.4, true);
      await scaleTrack(null, true);
      await page.mouse.move(rulerBox.x + rulerBox.width / 2 + 80, rulerBox.y + 10, { steps: 4 });
      await page.mouse.up();
      await expect(status()).toContainText(/Suspended|已暂挂/);
      expect((await sample()).left).toBeLessThan(beforeRulerPan);
      expect(await audio().evaluate((a: HTMLAudioElement) => a.currentTime)).toBeCloseTo(
        beforeRulerTime,
        2,
      );
      if (await pause().isVisible()) await pause().click();
      await openWaveformZoom(page);
      await page.locator('.desktop-tx-zoom-slider').fill('100');
      await page.mouse.click(10, 500);
      const target = page.locator(`[data-wave-unit="${before[0]!.id}"]`).first();
      await target.dblclick({ position: { x: 15, y: 60 } });
      await expect(status()).toContainText(/Suspended|已暂挂/);
      await expect
        .poll(async () => {
          const unit = await target.boundingBox();
          const viewport = await scroll().boundingBox();
          return unit && viewport ? unit.width / viewport.width : 0;
        })
        .toBeCloseTo(0.7, 1);
      // The fit may still be settling; measure only once the offset stops changing.
      let fitted = (await sample()).left;
      await expect
        .poll(async () => {
          await frames(5);
          const next = (await sample()).left;
          const stable = Math.abs(next - fitted) < 0.5;
          fitted = next;
          return stable;
        })
        .toBe(true);
      for (const name of [/^(Spectrogram|语谱)$/, /^(Split view|分屏)$/, /^(Waveform|波形)$/]) {
        await page.getByTestId('desktop-view').locator('summary').click();
        await page.getByTestId('desktop-view').getByRole('menuitemradio', { name }).click();
        await expect(status()).toContainText(/Suspended|已暂挂/);
        await waveSettled();
        await expect.poll(async () => (await sample()).left).toBeCloseTo(fitted, 0);
        const selectedWidth = (await target.boundingBox())!.width;
        await scaleTrack(1.4, true);
        expect(Math.abs((await target.boundingBox())!.width - selectedWidth)).toBeLessThanOrEqual(
          1,
        );
        await scaleTrack(null, true);
      }
      await remote.close();
      await target.dblclick({ position: { x: 100, y: 60 } });
      await expect.poll(async () => (await sample()).left).toBeCloseTo(fitted, 0);
      await expect(play()).toBeVisible();
      await page.screenshot({ path: test.info().outputPath(`wave-fit-${locale}.png`) });
      await choose('off');
      await expect
        .poll(() =>
          page.evaluate(() => localStorage.getItem('jieyu:waveform-playback-scroll-mode')),
        )
        .toBe('off');
      expect(await desktopCall(page, session, 'units.list', { layerId: layer.id })).toEqual(before);
      await app.close();
      app = await launch('waveform-scroll-reopen', userData, undefined, undefined, locale);
      page = await app.firstWindow();
      await page.setViewportSize({ width: 1600, height: 1000 });
      await stubFolderDialog(app, copy);
      await rememberChosenSession(app);
      await page.getByRole('button', { name: /^(Open folder|打开文件夹)$/ }).click();
      await expect(page.getByRole('button', { name: /^Scroll fixture/ })).toBeVisible();
      session = await chosenSessionId(app);
      expect(await desktopCall(page, session, 'units.list', { layerId: layer.id })).toEqual(before);
      expect(
        await page.evaluate(() => localStorage.getItem('jieyu:waveform-playback-scroll-mode')),
      ).toBe('off');
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const paneToggle = page.locator('.app-left-rail-pane-toggle');
      if ((await paneToggle.getAttribute('aria-expanded')) === 'false') await paneToggle.click();
      const reopenedManuscripts = page.getByRole('button', { name: /^(Transcripts|转写稿)$/ });
      if ((await reopenedManuscripts.getAttribute('aria-expanded')) === 'false')
        await reopenedManuscripts.click();
      await page.getByRole('button', { name: /^Scroll fixture/ }).click();
      await expect.poll(() => audio().evaluate((a: HTMLAudioElement) => a.duration)).toBe(30);
      await expect(menu().locator('summary')).toHaveAccessibleName(/Off|关闭/);
      await expect(play()).toBeEnabled();
      await play().click();
      await frames(15);
      await expect(status()).toContainText(/off|关闭/);
      expect(readFileSync(join(copy, 'scroll.wav')).equals(wav)).toBe(true);
    } finally {
      await app.close();
      rmSync(copy, { recursive: true, force: true });
      rmSync(userData, { recursive: true, force: true });
    }
  });
}
