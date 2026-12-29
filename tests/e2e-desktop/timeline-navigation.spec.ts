import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capturePanelThemes } from './panel-theme-capture';
import { keys, chooseAppearance } from './appearance-commands.fixtures';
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

for (const theme of ['light', 'dark'] as const)
  for (const appearance of ['qing', 'ink'] as const) {
    test('timeline keyboard ' + appearance + ' ' + theme, async () => {
      test.skip(!dashboardEnabled, 'Dashboard harness');
      test.setTimeout(55000);
      const folder = mkdtempSync(join(tmpdir(), 'jy-nav-'));
      let app = await launch('timeline-nav', undefined, undefined, undefined, 'zh-CN');
      try {
        cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
        rmSync(join(folder, '.jieyu.lock'), { force: true });
        await stubFolderDialog(app, folder);
        await rememberChosenSession(app);
        const page = await app.firstWindow();
        await page.setViewportSize({ width: 1120, height: 760 });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        const { press, go, open, timeline, shot, clip } = keys(page);
        await open(
          page.locator('main').getByRole('button', { name: /^(Open project…|打开项目…)$/ }),
        );
        await expect(clip).toBeVisible();
        await chooseAppearance(page, appearance);
        const session = await chosenSessionId(app);
        const { layerId } = await clipLayer(page, session);
        const manuscripts = await desktopCall<{ id: string; title: { und: string } }[]>(
          page,
          session,
          'manuscripts.list',
          {},
        );
        const manuscriptId = manuscripts.find((m) => m.title.und === 'Clip')!.id;
        const translation = await desktopCall<{ id: string }>(page, session, 'layers.create', {
          manuscriptId,
          key: 'nav-translation',
          name: { und: 'Translation' },
          tierType: 'symbolic-association',
          contentType: 'translation',
          hosts: [{ hostLayerId: layerId }],
        });
        for (let i = 0; i < 8; i++)
          await desktopCall(page, session, 'layers.create', {
            manuscriptId,
            key: 'nav-extra-' + i,
            name: { und: 'Notes ' + i },
            tierType: 'symbolic-association',
            contentType: 'translation',
            hosts: [{ hostLayerId: layerId }],
          });
        const read = (id: string) =>
          desktopCall<{ id: string; text: string }[]>(page, session, 'units.list', { layerId: id });
        const first = (await read(layerId)).find((u) => u.text === 'one')!;
        await desktopCall(page, session, 'units.updateText', {
          unitId: first.id,
          textLayerId: translation.id,
          text: 'Translated one',
        });
        await timeline();
        const cards = page.locator('.desktop-tx-lane .timeline-annotation[data-unit-id]');
        const stops = page.locator('.desktop-tx-lane .timeline-annotation[tabindex="0"]');
        await expect(cards).toHaveCount(20, { timeout: 4000 });
        await expect(stops).toHaveCount(1, { timeout: 2000 });
        const one = cards.nth(0),
          two = cards.nth(1),
          translated = cards.nth(2);
        const time = () =>
          transcriptionMedia(page).evaluate((el: HTMLMediaElement) => el.currentTime);
        const initial = await time();
        await go(one);
        await expect(one).toHaveCSS('outline-style', 'solid', { timeout: 1500 });
        await expect(one).toHaveClass(/timeline-annotation-selected/, { timeout: 2000 });
        await press('ArrowRight');
        await expect(two).toBeFocused({ timeout: 2000 });
        await expect(two).toHaveClass(/timeline-annotation-selected/, { timeout: 2000 });
        await shot('navigate');
        await capturePanelThemes(page.locator('.desktop-tx-workspace'), 'timeline-keyboard', {
          target: two,
          inset: false,
        });
        await press('ArrowDown');
        await expect(cards.nth(3)).toBeFocused({ timeout: 2000 });
        await press('Home');
        await expect(translated).toBeFocused({ timeout: 2000 });
        await expect(translated).toHaveClass(/timeline-annotation-selected/, { timeout: 2000 });
        expect(await time()).toBe(initial);
        await expect(translated).toHaveAttribute('tabindex', '0', { timeout: 2000 });
        await shot('translation');
        await press('F2');
        const editor = page.locator('.timeline-annotation-input:focus');
        await expect(editor).toHaveValue('Translated one', { timeout: 2500 });
        await press('ControlOrMeta+a');
        await editor.evaluate((el) =>
          el.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'Escape',
              keyCode: 229,
              bubbles: true,
              cancelable: true,
            }),
          ),
        );
        await expect(editor).toBeFocused({ timeout: 1200 });
        await page.keyboard.type('discard');
        await press('Escape');
        await expect(translated).toBeFocused({ timeout: 2500 });
        await expect(translated).toHaveText('Translated one', { timeout: 2000 });
        await press('ArrowUp');
        await expect(one).toBeFocused({ timeout: 2000 });
        await expect(one).toHaveAttribute('tabindex', '0', { timeout: 2000 });
        // Hold the original layer's prepare reply until focus moves to its linked translation.
        await app.evaluate((main) => {
          type Handler = (...args: unknown[]) => Promise<unknown>;
          const handlers = (
            main as unknown as { ipcMain: { _invokeHandlers: Map<string, Handler> } }
          ).ipcMain._invokeHandlers;
          const original = handlers.get('desktop:call')!;
          handlers.set('desktop:call', async (...args) => {
            if (!args.includes('units.prepareTextEdit')) return original(...args);
            handlers.set('desktop:call', original);
            const result = await original(...args);
            await new Promise<void>((resolve) => {
              (globalThis as { releaseNav?: () => void }).releaseNav = resolve;
            });
            return result;
          });
        });
        await press('F2');
        await expect
          .poll(
            () => app.evaluate(() => !!(globalThis as { releaseNav?: () => void }).releaseNav),
            { timeout: 2500 },
          )
          .toBe(true);
        await press('ArrowDown');
        await expect(translated).toBeFocused({ timeout: 1500 });
        await expect(translated).toHaveAttribute('tabindex', '0', { timeout: 2000 });
        await press('ArrowUp');
        await expect(one).toBeFocused({ timeout: 1500 });
        await expect(one).toHaveAttribute('tabindex', '0', { timeout: 2000 });
        await app.evaluate(() => (globalThis as { releaseNav?: () => void }).releaseNav?.());
        await read(layerId);
        await page.evaluate(
          () =>
            new Promise<void>((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            ),
        );
        await expect(one).toBeFocused({ timeout: 1500 });
        await expect(page.locator('.timeline-annotation-input')).toHaveCount(0, { timeout: 1200 });
        await press('Enter');
        await expect(editor).toHaveValue('one', { timeout: 2500 });
        await press('ControlOrMeta+a');
        await page.keyboard.type('Revised');
        await press('Enter');
        await expect(one).toBeFocused({ timeout: 2500 });
        await expect(one).toHaveCSS('outline-style', 'solid');
        await expect
          .poll(async () => (await read(layerId)).find((u) => u.id === first.id)?.text, {
            timeout: 4000,
          })
          .toBe('Revised');
        expect((await read(translation.id)).find((u) => u.id === first.id)?.text).toBe(
          'Translated one',
        );
        await shot('saved');
        const start = page.getByTestId('desktop-edge-status').locator('input').first();
        const before = await start.inputValue({ timeout: 2000 });
        await press('e');
        await press('ArrowRight');
        await expect(start).not.toHaveValue(before, { timeout: 2500 });
        await expect(one).toBeFocused();
        await shot('edge');
        await press('ArrowLeft');
        await expect(start).toHaveValue(before, { timeout: 2500 });
        await press('Escape');
        await press('ArrowRight');
        await expect(two).toBeFocused({ timeout: 2000 });
        await press('Tab');
        await expect(two).not.toBeFocused();
        await press('Shift+Tab');
        await expect(two).toBeFocused({ timeout: 2000 });
        await press('Shift+F10');
        await expect(page.getByRole('menuitem').first()).toBeVisible({ timeout: 2000 });
        await press('Escape');
        await expect(two).toBeFocused({ timeout: 2000 });
        const last = cards.last();
        await expect(last).not.toBeInViewport({ timeout: 2000 });
        for (let i = 0; i < 9; i++) await press('ArrowDown');
        await expect(last).toBeFocused({ timeout: 2000 });
        await expect(last).toBeInViewport({ timeout: 2000 });
        await shot('vertical');
        await capturePanelThemes(page.locator('.desktop-tx-tiers'), 'timeline-keyboard-scroll', {
          target: last,
          inset: false,
        });
        for (let i = 0; i < 9; i++) await press('ArrowUp');
        await press('Home');
        await expect(one).toBeFocused({ timeout: 2000 });
        await expect(one).toBeInViewport({ timeout: 2000 });
        await open(page.getByTestId('desktop-wave-zoom').locator('summary'));
        const slider = page.locator('.desktop-tx-zoom-slider');
        await go(slider);
        await press('End');
        await press('Escape');
        await go(one);
        await expect(two).not.toBeInViewport({ timeout: 2000 });
        const beforeZoomNav = await time();
        await press('End');
        await expect(two).toBeFocused({ timeout: 2000 });
        await expect(two).toBeInViewport({ timeout: 3000 });
        expect(await time()).toBe(beforeZoomNav);
        await expect
          .poll(
            () =>
              two.evaluate(
                (el) =>
                  el.getBoundingClientRect().left >=
                  el.closest('.desktop-tx-lane__body')!.getBoundingClientRect().left,
              ),
            { timeout: 2500 },
          )
          .toBe(true);
        await shot('zoom');
        await app.close();
        app = await launch('timeline-nav-reopen', undefined, undefined, undefined, 'zh-CN');
        await stubFolderDialog(app, folder);
        const reopened = await app.firstWindow();
        await reopened.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        const after = keys(reopened);
        await after.open(
          reopened.locator('main').getByRole('button', { name: /^(Open project…|打开项目…)$/ }),
        );
        await expect(after.clip).toBeVisible();
        await chooseAppearance(reopened, appearance);
        await after.timeline();
        const restored = reopened.locator('.desktop-tx-lane .timeline-annotation[data-unit-id]');
        await expect(restored.first()).toHaveText('Revised', { timeout: 4000 });
        await expect(restored.nth(2)).toHaveText('Translated one');
        await after.go(restored.first());
        const audio = transcriptionMedia(reopened);
        await audio.evaluate((el: HTMLMediaElement) => {
          el.muted = true;
          el.playbackRate = 0.25;
        });
        await after.press('Space');
        await expect
          .poll(() => audio.evaluate((el: HTMLMediaElement) => !el.paused), { timeout: 1500 })
          .toBe(true);
        await after.press('ArrowRight');
        await expect(restored.nth(1)).toBeFocused({ timeout: 1500 });
        expect(
          await audio.evaluate((el: HTMLAudioElement) => !el.paused && el.currentTime < 0.44),
        ).toBe(true);
        await after.press('Space');
        await expect
          .poll(() => audio.evaluate((el: HTMLAudioElement) => el.paused), { timeout: 1500 })
          .toBe(true);
      } finally {
        await app.close();
        rmSync(folder, { recursive: true, force: true });
      }
    });
  }
