import { videoProxy } from './video-flags';
import { preferenceWindow } from './wave-scale-window';
import { capturePanelThemes } from './panel-theme-capture';
import { test, expect } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import type { AssetSnapshot } from '../../src/db/desktop/projectAssets';
import { dashboardEnabled } from './desktop-flags';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  restoreStartupSession,
  desktopCall,
  expandContextPane,
} from './project-flow.fixtures';

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`video sync V2 real frames controls layouts fullscreen and manuscript switch ${locale}`, async ({}, info) => {
    test.setTimeout(180000);
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    const decoder = process.env.JIEYU_DESKTOP_TEST_FFMPEG_PATH;
    const generator = process.env.JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH ?? decoder;
    if (!seed || !generator || !decoder) throw new Error('Desktop seed and FFmpeg required');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-video-sync-')),
      project = join(root, 'project'),
      profile = join(root, 'profile');
    cpSync(seed, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { force: true, recursive: true });
    const files = [
      join(root, 'landscape.mp4'),
      join(root, 'portrait.mp4'),
      join(root, 'audio.wav'),
      join(root, 'unsupported-picture.mp4'),
    ];
    for (const [index, file] of files.entries())
      execFileSync(
        generator,
        [
          '-nostdin',
          '-v',
          'error',
          ...(index !== 2
            ? [
                '-f',
                'lavfi',
                '-i',
                `testsrc2=size=${index === 1 ? '180x320' : '320x180'}:rate=25:duration=12`,
              ]
            : []),
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:duration=12',
          ...(index !== 2
            ? ['-c:v', index === 3 ? 'mpeg4' : 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac']
            : ['-c:a', 'pcm_s16le']),
          '-t',
          '12',
          file,
        ],
        { timeout: 20000 },
      );
    let app = await launch(
      'video-sync',
      profile,
      { JIEYU_DESKTOP_FFMPEG_PATH: decoder },
      ['--autoplay-policy=no-user-gesture-required'],
      locale,
    );
    let page = await app.firstWindow();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      const openProject = async () => {
        await stubFolderDialog(app, project);
        await rememberChosenSession(app);
        await page
          .locator('main')
          .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
          .click();
        return chosenSessionId(app);
      };
      let session = await openProject();
      const manuscripts: { id: string; title: string; layerId: string }[] = [];
      for (const [index, file] of files.entries()) {
        await stubFolderDialog(app, file);
        const asset = (await page.evaluate(async (session) => {
          const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
            .jieyuDesktop;
          const candidate = await host.chooseProjectAsset(session);
          if ('cancelled' in candidate) throw new Error('cancelled');
          return host.desktopCall(session, 'assets.import', {
            candidateId: candidate.candidateId,
            operationId: crypto.randomUUID(),
            choice: { kind: 'new', information: { displayName: candidate.filename } },
            association: null,
          });
        }, session)) as AssetSnapshot;
        const title = `Video test ${index}`;
        const manuscript = await desktopCall<{ id: string }>(page, session, 'manuscripts.create', {
          title: { und: title },
          mediaId: asset.asset.media_id,
        });
        const layer = await desktopCall<{ id: string }>(page, session, 'layers.create', {
          manuscriptId: manuscript.id,
          key: 'tx',
          name: { und: 'Video transcript' },
          tierType: 'time-aligned',
          contentType: 'transcription',
        });
        await desktopCall(page, session, 'units.create', {
          layerId: layer.id,
          startMs: 1000,
          endMs: 2000,
          text: 'Frame target',
        });
        manuscripts.push({ id: manuscript.id, title, layerId: layer.id });
      }
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const select = async (index: number) => {
        await expandContextPane(page);
        const heading = page.getByRole('button', { name: /^(Transcripts|转写稿)$/ });
        if ((await heading.getAttribute('aria-expanded')) === 'false') await heading.click();
        await page
          .getByRole('button', { name: new RegExp(`^${manuscripts[index]!.title}`) })
          .click();
      };
      await select(0);
      const panel = () => page.getByRole('region', { name: /^(Synchronized video|同步画面)$/ });
      const video = () => page.getByTestId('desktop-sync-video');
      const transport = () => page.getByTestId('desktop-video-transport');
      await expect(panel()).toBeVisible();
      await expect.poll(() => video().evaluate((v: HTMLVideoElement) => v.videoWidth)).toBe(320);
      await expect(transport().getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
      await expect(page.getByTestId('desktop-video-frame-controls')).toHaveCount(
        1,
      );
      if (!videoProxy) await expect(page.getByTestId('desktop-video-proxy')).toHaveCount(0);
      await video().evaluate((v: HTMLVideoElement) => {
        (window as unknown as { oldVideo: HTMLVideoElement }).oldVideo = v;
      });
      await transport()
        .getByRole('button', { name: /^(Play|播放)$/ })
        .click();
      await expect
        .poll(() => video().evaluate((v: HTMLVideoElement) => v.currentTime))
        .toBeGreaterThan(0.3);
      await expect(
        page.getByTestId('desktop-playback-bar').getByRole('button', { name: /^(Pause|暂停)$/ }),
      ).toBeVisible();
      const frame = await video().evaluate(
        async (v: HTMLVideoElement) =>
          new Promise<{ delta: number; frames: number }>((resolve) =>
            v.requestVideoFrameCallback((_now, data) =>
              resolve({
                delta: Math.abs(v.currentTime - data.mediaTime),
                frames: data.presentedFrames,
              }),
            ),
          ),
      );
      expect(frame.delta).toBeLessThan(0.15);
      expect(frame.frames).toBeGreaterThan(0);
      await transport()
        .getByRole('button', { name: /^(Pause|暂停)$/ })
        .click();
      const pausedAt = await video().evaluate((v: HTMLVideoElement) => v.currentTime);
      const remote = await preferenceWindow(app, page);
      await remote.scale(1.4);
      await expect(video()).toBeVisible();
      expect(await video().evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(
        pausedAt,
        3,
      );
      await remote.scale(null);
      await remote.close();
      await page.waitForTimeout(150);
      expect(await video().evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(
        pausedAt,
        2,
      );
      await transport()
        .getByRole('slider', { name: /^(Video playback position|视频播放位置)$/ })
        .fill('4');
      await expect
        .poll(() => video().evaluate((v: HTMLVideoElement) => v.currentTime))
        .toBeCloseTo(4, 1);
      const choose = async (mode: 'top' | 'left' | 'right') => {
        if (
          !(await panel()
            .locator('.desktop-video-layout')
            .evaluate((node: HTMLDetailsElement) => node.open))
        )
          await panel().locator('.desktop-video-layout summary').click();
        await panel()
          .getByRole('radio', {
            name:
              mode === 'top'
                ? /^(Video above|视频在上)$/
                : mode === 'left'
                  ? /^(Video on left|视频在左)$/
                  : /^(Video on right|视频在右)$/,
          })
          .click();
      };
      for (const mode of ['left', 'right', 'top', 'right'] as const) {
        await choose(mode);
        await expect(page.getByTestId('desktop-video-workspace')).toHaveClass(
          new RegExp(`is-${mode}`),
        );
        expect(
          await video().evaluate(
            (v) => v === (window as unknown as { oldVideo: HTMLVideoElement }).oldVideo,
          ),
        ).toBe(true);
        expect(await video().evaluate((v: HTMLVideoElement) => v.currentTime)).toBeCloseTo(4, 1);
        const separator = page.getByRole('separator', {
          name: /^(Resize video and transcript|调整视频与转写区比例)$/,
        });
        await page.keyboard.press('Shift');
        await separator.focus();
        await capturePanelThemes(
          page.getByTestId('desktop-video-workspace'),
          'video-resize-' + mode,
          {
            target: separator,
            inset: true,
          },
        );
        const previous = await separator.getAttribute('aria-valuenow');
        await separator.press(mode === 'top' ? 'ArrowDown' : 'ArrowLeft');
        await expect(separator).not.toHaveAttribute('aria-valuenow', previous!);
        if (mode === 'top') {
          const bounds = (await separator.boundingBox())!;
          const before = await separator.getAttribute('aria-valuenow');
          await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 4);
          await page.mouse.down();
          await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + 44);
          await page.mouse.up();
          await expect(separator).not.toHaveAttribute('aria-valuenow', before!);
          await separator.press('Home');
          const minimum = await separator.getAttribute('aria-valuenow');
          await separator.press('End');
          await expect(separator).not.toHaveAttribute('aria-valuenow', minimum!);
          await expect
            .poll(() => page.locator('.desktop-video-editor').evaluate((node) => node.clientHeight))
            .toBe(320);
          await panel().locator('.desktop-video-layout summary').click();
          await panel()
            .getByRole('button', { name: /^(Reset proportions|重置比例)$/ })
            .click();
          await expect(separator).toHaveAttribute('aria-valuenow', '42');
        }
      }
      const separator = page.getByRole('separator', {
        name: /^(Resize video and transcript|调整视频与转写区比例)$/,
      });
      const beforeDrag = await separator.getAttribute('aria-valuenow');
      const box = (await separator.boundingBox())!;
      await page.mouse.move(box.x + 4, box.y + 100);
      await page.mouse.down();
      await page.mouse.move(box.x - 70, box.y + 100);
      await page.mouse.up();
      await expect(separator).not.toHaveAttribute('aria-valuenow', beforeDrag!);
      const beforeCancel = await separator.getAttribute('aria-valuenow');
      const dragBox = (await separator.boundingBox())!;
      await page.mouse.move(dragBox.x + 4, dragBox.y + 100);
      await page.mouse.down();
      await page.mouse.move(dragBox.x - 40, dragBox.y + 100);
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await expect(separator).toHaveAttribute('aria-valuenow', beforeCancel!);
      await panel().locator('.desktop-video-layout summary').focus();
      await page.keyboard.press('Enter');
      await page.keyboard.press('Tab');
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('Enter');
      await expect(page.getByTestId('desktop-video-workspace')).toHaveClass(/is-top/);
      await panel().locator('.desktop-video-layout summary').press('Enter');
      await expect(panel().locator('.desktop-video-layout')).toHaveJSProperty('open', true);
      const choices = panel().locator('.desktop-video-layout__choices');
      await expect(choices).toHaveCSS('border-radius', '8px');
      await capturePanelThemes(choices, 'video-layout');
      await page.keyboard.press('Escape');
      await expect(panel().locator('.desktop-video-layout')).toHaveJSProperty('open', false);
      await expect(panel().locator('.desktop-video-layout summary')).toBeFocused();
      await capturePanelThemes(panel().locator('header'), 'video-layout-return', {
        target: panel().locator('.desktop-video-layout summary'),
        inset: true,
        video: true,
      });
      await choose('right');
      const centered = await video().evaluate((v: HTMLVideoElement) => {
        const frame = v.parentElement!.getBoundingClientRect(),
          bounds = v.getBoundingClientRect();
        return Math.abs((bounds.top + bounds.bottom) / 2 - (frame.top + frame.bottom) / 2);
      });
      expect(centered).toBeLessThan(1);
      await panel()
        .getByRole('button', { name: /^(Hide video|关闭视频画面)$/ })
        .click();
      await expect(panel()).toBeHidden();
      await page.getByRole('button', { name: /^(Show video|显示视频画面)$/ }).click();
      await expect(panel()).toBeVisible();
      const rate = transport().locator('.desktop-tx-rate-trigger');
      await expect(rate).toHaveCSS('background-color', 'rgb(25, 27, 32)');
      await rate.click();
      const rateBox = (await transport().locator('summary').boundingBox())!;
      const rateMenu = (await transport().getByRole('menu').boundingBox())!;
      expect(rateMenu.y + rateMenu.height).toBeLessThanOrEqual(rateBox.y);
      await page.screenshot({ path: info.outputPath('video-rate-popup.png') });
      await transport().getByRole('menuitemradio', { name: '0.75×', exact: true }).click();
      await expect.poll(() => video().evaluate((v: HTMLVideoElement) => v.playbackRate)).toBe(0.75);
      expect(await video().evaluate((v: HTMLVideoElement) => v.preservesPitch)).toBe(true);
      const pausedTime = await video().evaluate((v: HTMLVideoElement) => v.currentTime);
      await transport()
        .getByRole('button', { name: /^(Play|播放)$/ })
        .click();
      await expect
        .poll(() => video().evaluate((v: HTMLVideoElement) => v.currentTime))
        .toBeGreaterThan(pausedTime + 0.02);
      const measuredRate = await video().evaluate(async (v: HTMLVideoElement) => {
        const wall = performance.now(),
          start = v.currentTime;
        await new Promise((resolve) => setTimeout(resolve, 1_200));
        return (v.currentTime - start) / ((performance.now() - wall) / 1000);
      });
      expect(measuredRate).toBeGreaterThan(0.55);
      expect(measuredRate).toBeLessThan(0.95);
      await page
        .getByTestId('desktop-playback-bar')
        .getByRole('button', { name: /^(Pause|暂停)$/ })
        .click();
      await expect(transport().getByRole('button', { name: /^(Play|播放)$/ })).toBeVisible();

      await transport()
        .getByRole('slider', { name: /^(Volume|音量)$/ })
        .fill('0.3');
      await expect
        .poll(() => video().evaluate((v: HTMLVideoElement) => v.volume))
        .toBeCloseTo(0.3, 1);
      // Capability loss is reflected by the same standard fullscreen control.
      await panel().evaluate((node) =>
        Object.defineProperty(node, 'requestFullscreen', { value: undefined, configurable: true }),
      );
      await choose('left');
      await expect(
        transport().getByRole('button', { name: /^(Full screen|全屏)$/ }),
      ).toBeDisabled();
      await panel().evaluate((node) => {
        Reflect.deleteProperty(node, 'requestFullscreen');
      });
      await choose('right');
      await page.screenshot({ path: info.outputPath('video-before-fullscreen.png') });
      const fullscreen = transport().getByRole('button', { name: /^(Full screen|全屏)$/ });
      await expect(fullscreen).toBeEnabled();
      await panel().evaluate((node) => {
        Object.defineProperty(node, 'requestFullscreen', {
          value: () => Promise.reject(new Error('fullscreen request failed')),
          configurable: true,
        });
      });
      await fullscreen.click();
      const fullscreenToast = page.locator('.transcription-toast.toast-error');
      await expect(fullscreenToast).toContainText(/Could not enter full screen|无法进入全屏/);
      await expect(panel().getByRole('alert')).toHaveCount(0);
      await panel().evaluate((node) => {
        Reflect.deleteProperty(node, 'requestFullscreen');
      });
      const browserWindow = await app.browserWindow(page);
      await fullscreen.click();
      // macOS animates the native window after the DOM fullscreen event.
      await page.waitForTimeout(1000);
      await expect.poll(() => page.evaluate(() => !!document.fullscreenElement)).toBe(true);
      await transport()
        .getByRole('button', { name: /^(Exit full screen|退出全屏)$/ })
        .click();
      await expect
        .poll(() =>
          page.evaluate(() => ({
            active: !!document.fullscreenElement,
            error: document.querySelector('[role=alert]')?.textContent,
          })),
        )
        .toMatchObject({ active: false });
      await expect(transport().getByRole('button', { name: /^(Full screen|全屏)$/ })).toBeFocused();
      if (process.platform === 'darwin' && process.env.JIEYU_DESKTOP_HIDE_WINDOW === '1') {
        expect(await browserWindow.evaluate((win) => win.isVisible())).toBe(false);
      }
      await page.screenshot({ path: info.outputPath('video-right.png') });
      await page
        .locator('.timeline-annotation')
        .filter({ hasText: 'Frame target' })
        .first()
        .click();
      await expect
        .poll(() => video().evaluate((v: HTMLVideoElement) => v.currentTime))
        .toBeCloseTo(1, 1);
      await transport()
        .getByRole('button', { name: /^(Loop selected range|循环播放选中范围)$/ })
        .click();
      await expect(
        transport().getByRole('button', { name: /^(Loop selected range|循环播放选中范围)$/ }),
      ).toHaveAttribute('aria-pressed', 'true');
      // Observe repeated backward seeks rather than checking only the selected button.
      await video().evaluate((v: HTMLVideoElement) => {
        let last = v.currentTime;
        (window as unknown as { loops: number }).loops = 0;
        v.addEventListener('timeupdate', () => {
          if (last - v.currentTime > 0.4) (window as unknown as { loops: number }).loops++;
          last = v.currentTime;
        });
      });
      await expect
        .poll(() => page.evaluate(() => (window as unknown as { loops: number }).loops), {
          timeout: 10000,
        })
        .toBeGreaterThanOrEqual(3);
      await select(1);
      await expect.poll(() => video().evaluate((v: HTMLVideoElement) => v.videoHeight)).toBe(320);
      expect(
        await page.evaluate(
          () => (window as unknown as { oldVideo: HTMLVideoElement }).oldVideo.paused,
        ),
      ).toBe(true);
      expect(
        await page.evaluate(() =>
          (window as unknown as { oldVideo: HTMLVideoElement }).oldVideo.hasAttribute('src'),
        ),
      ).toBe(false);
      // Video dimensions can arrive before the new manuscript's transport is ready.
      await expect(rate).toHaveAttribute('aria-disabled', 'false');
      await rate.click();
      await transport().getByRole('menuitemradio', { name: '1.5×', exact: true }).click();
      await expect.poll(() => video().evaluate((v: HTMLVideoElement) => v.playbackRate)).toBe(1.5);
      await video().evaluate((v: HTMLVideoElement) => {
        const state = window as unknown as { lastPortraitFrame: number };
        state.lastPortraitFrame = -1;
        const observe: VideoFrameRequestCallback = (_now, frame) => {
          state.lastPortraitFrame = frame.mediaTime;
          if (v.isConnected) v.requestVideoFrameCallback(observe);
        };
        v.requestVideoFrameCallback(observe);
      });

      const portraitPausedTime = await video().evaluate((v: HTMLVideoElement) => v.currentTime);
      await transport()
        .getByRole('button', { name: /^(Play|播放)$/ })
        .click();
      await expect
        .poll(() => video().evaluate((v: HTMLVideoElement) => v.currentTime))
        .toBeGreaterThan(portraitPausedTime + 0.02);
      const fastRate = await video().evaluate(async (v: HTMLVideoElement) => {
        const wall = performance.now(),
          start = v.currentTime;
        await new Promise((resolve) => setTimeout(resolve, 1_200));
        return (v.currentTime - start) / ((performance.now() - wall) / 1000);
      });
      expect(fastRate).toBeGreaterThan(1.3);
      expect(fastRate).toBeLessThan(1.7);
      await transport()
        .getByRole('button', { name: /^(Pause|暂停)$/ })
        .click();
      await expect
        .poll(
          () =>
            video().evaluate((v: HTMLVideoElement) =>
              Math.abs(
                v.currentTime -
                  (window as unknown as { lastPortraitFrame: number }).lastPortraitFrame,
              ),
            ),
          { timeout: 5000 },
        )
        .toBeLessThan(0.15);

      await choose('left');
      await page.setViewportSize({ width: 960, height: 760 });
      await page.emulateMedia({ colorScheme: 'dark' });
      const transportLayout = () =>
        transport().evaluate((node) => {
          const row = node.querySelector('.desktop-video-transport__row')!;
          const playback = row.firstElementChild!.getBoundingClientRect();
          const options = row.lastElementChild!.getBoundingClientRect();
          return {
            sameRow: Math.abs(playback.top - options.top) < 2,
            overflows: node.scrollWidth > node.clientWidth,
          };
        });
      // The affected 416 px pane fits the controls. Wrap only after the groups cease to fit.
      await panel().evaluate((node) => (node.style.inlineSize = '416px'));
      await expect.poll(transportLayout).toEqual({ sameRow: true, overflows: false });
      await panel().evaluate((node) => (node.style.inlineSize = '260px'));
      await expect.poll(transportLayout).toEqual({ sameRow: false, overflows: false });
      await panel().evaluate((node) => node.style.removeProperty('inline-size'));
      // A paused video may not paint again after the viewport changes. Subscribe
      // before requesting a repaint so the hidden window supplies a full frame.
      const capturePortrait = () =>
        browserWindow.evaluate(async (win) => {
          const contents = win.webContents;
          let timeout: ReturnType<typeof setTimeout> | undefined;
          try {
            return await new Promise<string>((resolve, reject) => {
              timeout = setTimeout(
                () => reject(new Error('Video workspace did not repaint')),
                5000,
              );
              contents.beginFrameSubscription(false, (image: { toPNG(): Buffer }) => {
                resolve(image.toPNG().toString('base64'));
              });
              contents.invalidate();
            });
          } finally {
            clearTimeout(timeout);
            contents.endFrameSubscription();
          }
        });
      const paneToggle = page.locator('.app-left-rail-pane-toggle');
      await expect(paneToggle).toHaveAttribute('aria-expanded', 'true');
      const portrait = await capturePortrait();
      expect(portrait.length).toBeGreaterThan(0);
      writeFileSync(info.outputPath('video-portrait-narrow.png'), Buffer.from(portrait, 'base64'));
      await browserWindow.evaluate((win) => win.webContents.setZoomFactor(1.4));
      await expect.poll(() => page.evaluate(() => innerWidth)).toBeLessThan(700);
      await expect(paneToggle).toHaveAttribute('aria-expanded', 'false');
      // Present a new frame after the zoom so the native snapshot reflects the
      // scaled controls. At 25 fps the frame containing 1.21 s begins at 1.20 s.
      await transport()
        .getByRole('slider', { name: /^(Video playback position|视频播放位置)$/ })
        .fill('1.21');
      await expect
        .poll(() => video().evaluate((v: HTMLVideoElement) => v.currentTime))
        .toBeCloseTo(1.21, 2);
      const controls = page.getByTestId('desktop-video-frame-controls');
      const timestamp = controls.getByTestId('desktop-video-frame-time');
      await expect(timestamp).toHaveText('00:00:01.200');
      await expect(timestamp).toHaveCSS('white-space', 'nowrap');
      expect(await controls.evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(false);
      const zoomed = await capturePortrait();
      expect(zoomed.length).toBeGreaterThan(0);
      expect(zoomed === portrait).toBe(false);
      writeFileSync(
        info.outputPath('video-portrait-narrow-140.png'),
        Buffer.from(zoomed, 'base64'),
      );
      expect(await transport().evaluate((node) => node.scrollWidth > node.clientWidth)).toBe(false);
      await browserWindow.evaluate((win) => win.webContents.setZoomFactor(1));
      await expect.poll(() => page.evaluate(() => innerWidth)).toBe(960);
      await page.setViewportSize({ width: 1440, height: 900 });
      // The media query restores the docked pane after innerWidth changes.
      // A toggle click based on the old overlay state would close it again.
      await expect(paneToggle).toHaveAttribute('aria-expanded', 'true');
      await select(3);
      await expect(panel().getByRole('alert')).toBeVisible();
      await video().evaluate((v: HTMLVideoElement) => {
        v.currentTime = 3;
      });
      await panel()
        .getByRole('button', { name: /^(Continue with audio|继续使用音轨)$/ })
        .click();
      await expect(panel()).toBeHidden();
      await expect
        .poll(() =>
          page
            .locator('audio')
            .first()
            .evaluate((v: HTMLAudioElement) => v.currentTime),
        )
        .toBeCloseTo(3, 1);
      await select(2);
      await expect(panel()).toBeHidden();
      const units = await desktopCall(page, session, 'units.list', {
        layerId: manuscripts[0]!.layerId,
      });
      await app.close();
      const dashboard = dashboardEnabled;
      app = await launch(
        'video-sync-reopen',
        dashboard ? profile : join(root, 'legacy-reopen'),
        { JIEYU_DESKTOP_FFMPEG_PATH: decoder },
        undefined,
        locale,
      );
      page = await app.firstWindow();
      session = dashboard ? await restoreStartupSession(page) : await openProject();
      expect(
        await desktopCall(page, session, 'units.list', { layerId: manuscripts[0]!.layerId }),
      ).toEqual(units);
      if (dashboard) {
        await page
          .locator('.dashboard-item-title')
          .filter({ hasText: /^Video test 0$/ })
          .click();
      } else {
        await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
        await select(0);
      }
      await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
      await expect(panel()).toBeVisible();
      await expect.poll(() => video().evaluate((v: HTMLVideoElement) => v.videoWidth)).toBe(320);
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
