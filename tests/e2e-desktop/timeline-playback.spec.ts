import { test, expect as baseExpect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capturePanelThemes } from './panel-theme-capture';
import { keys, chooseAppearance } from './appearance-commands.fixtures';
import { hourClip } from './timeline-navigation.fixtures';
import { dashboardEnabled } from './desktop-flags';
import {
  chosenSessionId,
  clipLayer,
  desktopCall,
  launch,
  rememberChosenSession,
  stubFolderDialog,
  transcriptionMedia,
} from './project-flow.fixtures';

const expect = baseExpect.configure({ timeout: 3500 });
for (const theme of ['light', 'dark'] as const)
  for (const appearance of ['qing', 'ink'] as const) {
    for (const long of [false, true])
      test(
        (long ? 'timeline playback hour ' : 'timeline playback keys ') + appearance + ' ' + theme,
        async () => {
          test.skip(!dashboardEnabled, 'Dashboard harness');
          test.setTimeout(60000);
          const folder = mkdtempSync(join(tmpdir(), 'jy-nav-playback-'));
          const app = await launch('nav-playback', undefined, undefined, undefined, 'zh-CN');
          try {
            cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
            rmSync(join(folder, '.jieyu.lock'), { force: true });
            if (long) hourClip(folder);
            await stubFolderDialog(app, folder);
            await rememberChosenSession(app);
            const page = await app.firstWindow();
            await page.setViewportSize({ width: 1120, height: 820 });
            await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
            const { press, go, open, timeline, clip, shot } = keys(page);
            await open(
              page.locator('main').getByRole('button', { name: /^(Open project…|打开项目…)$/ }),
            );
            await expect(clip).toBeVisible();
            await chooseAppearance(page, appearance);
            if (long) {
              const session = await chosenSessionId(app);
              const { layerId } = await clipLayer(page, session);
              await desktopCall(page, session, 'units.create', {
                layerId,
                startMs: 3600000,
                endMs: 3601500,
                text: 'After one hour',
              });
            }
            await timeline();
            const cards = page.locator('.desktop-tx-lane .timeline-annotation[data-unit-id]');
            const first = cards.first(),
              second = cards.nth(1);
            const audio = transcriptionMedia(page);
            const time = () => audio.evaluate((el: HTMLMediaElement) => el.currentTime);
            const paused = () => audio.evaluate((el: HTMLMediaElement) => el.paused);
            const back = page.getByTestId('desktop-wave-scroll-return');
            await audio.evaluate((el: HTMLMediaElement) => {
              el.muted = true;
              el.playbackRate = 0.25;
            });
            if (long) {
              await open(page.getByTestId('desktop-wave-zoom').locator('summary'));
              await go(page.locator('.desktop-tx-zoom-slider'));
              await press('End');
              await press('Escape');
              await go(first);
              await open(back, 'Shift+Tab');
              await expect(first).toBeFocused();
              await press('Space');
              await expect.poll(paused).toBe(false);
              await press('End');
              await expect(cards.last()).toBeFocused();
              await expect(cards.last()).toBeInViewport();
              await expect(back).toBeVisible();
              await expect.poll(time).toBeGreaterThan(0.25);
              await expect(cards.last()).toBeInViewport();
              expect(await time()).toBeLessThan(3);
              await press('Space');
              await expect.poll(paused).toBe(true);
              await shot('hour');
              await press('Shift+Space');
              await expect.poll(time).toBeGreaterThanOrEqual(3600);
              await expect(cards.last()).toBeFocused();
              await expect(back).toBeVisible();
              await open(back, 'Shift+Tab');
              await expect(back).toHaveCount(0);
              await expect(cards.last()).toBeFocused();
              await shot('resume');
              return;
            }
            await go(first);
            await expect(back).toHaveCount(0);
            await press('Space');
            await expect.poll(paused).toBe(false);
            await press('ArrowRight');
            await expect(second).toBeFocused();
            await expect(back).toBeVisible();
            await press('Space');
            await expect.poll(paused).toBe(true);
            const before = await time();
            expect(before).toBeLessThan(0.4);
            await shot('browse');
            await open(back, 'Shift+Tab');
            await expect(first).toBeFocused();
            await expect(back).toHaveCount(0);
            expect(await time()).toBeCloseTo(before, 2);
            await shot('return');
            await capturePanelThemes(page.locator('.desktop-tx-workspace'), 'timeline-playback', {
              target: first,
              inset: false,
            });
            await press('ArrowRight');
            await press('Shift+Space');
            await expect.poll(paused).toBe(false);
            expect(await time()).toBeGreaterThanOrEqual(0.39);
            await expect.poll(paused).toBe(true);
            expect(await time()).toBeCloseTo(0.8, 1);
            await expect(second).toBeFocused();
            await shot('listen');
            await press('Shift+Home');
            await press('Shift+Space');
            await expect.poll(paused).toBe(false);
            expect(await time()).toBeLessThan(0.4);
            await press('Space');
            await expect.poll(paused).toBe(true);
            await expect(first).toBeFocused();
            await expect(first).toHaveAccessibleDescription(/2 个句段/);
            await shot('range');
            await press('Escape');
            await page.locator('.desktop-tx-wave-host').hover({ position: { x: 30, y: 30 } });
            const loop = page.locator('.desktop-tx-range-controls button[aria-pressed]');
            await loop.click();
            await expect(loop).toHaveAttribute('aria-pressed', 'true');
            await go(first);
            await press('ArrowRight');
            await expect(second).toBeFocused();
            await expect(loop).toHaveAttribute('aria-pressed', 'false');
            await expect.poll(paused).toBe(true);
            expect(await time()).toBeCloseTo(0.4, 1);
            await press('Shift+Space');
            await expect.poll(paused).toBe(false);
            await expect.poll(paused).toBe(true);
            expect(await time()).toBeCloseTo(0.8, 1);
            await open(back, 'Shift+Tab');
            await expect(page.locator('.desktop-wave-scroll__trigger')).toBeFocused();
            await expect(second).toHaveClass(/timeline-annotation-selected/);
            await shot('gap');
          } finally {
            await app.close();
            rmSync(folder, { recursive: true, force: true });
          }
        },
      );
  }
