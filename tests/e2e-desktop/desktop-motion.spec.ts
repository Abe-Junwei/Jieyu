import { expectDirectionalMotion } from './motion-frames';
import { capturePanelThemes } from './panel-theme-capture';
import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, stubFolderDialog } from './project-flow.fixtures';
import { dashboardEnabled } from './desktop-flags';

test('desktop motion keeps focus, tab identity and reversible folds', async ({}, info) => {
  const source = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  if (!source) throw new Error('missing project fixture');
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-motion-'));
  cpSync(source, folder, { recursive: true });
  rmSync(join(folder, '.jieyu.lock'), { force: true, recursive: true });
  const app = await launch('motion');
  try {
    const page = await app.firstWindow();
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.setViewportSize({ width: 1280, height: 820 });
    const settings = page.getByRole('button', { name: 'Settings', exact: true });
    await settings.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(page.locator('.dialog-overlay')).toHaveCSS('animation-duration', '0.2s');
    await page.screenshot({ path: info.outputPath('settings.png'), animations: 'disabled' });
    await page.getByRole('tab', { name: 'Shortcuts', exact: true }).click();
    await expect(dialog.getByRole('tabpanel')).toHaveCSS('animation-duration', '0.16s');
    await page.getByRole('tab', { name: 'Interface', exact: true }).click();
    await page.evaluate(() => {
      const observer = new MutationObserver(() => {
        const copy = document.querySelector<HTMLElement>('[data-motion-exit]');
        if (!copy) return;
        observer.disconnect();
        const fade = copy.getAnimations()[0]!;
        fade.finish();
        document.body.dataset.observedExit = JSON.stringify([
          copy.inert,
          copy.getAnimations({ subtree: true }).some((a) => a instanceof CSSAnimation),
          fade.effect?.getTiming().duration,
          getComputedStyle(copy).opacity,
          copy.querySelectorAll('[id],[role=dialog]').length,
        ]);
      });
      observer.observe(document.body, { childList: true });
    });
    await page.keyboard.press('Escape');
    await expect
      .soft(page.locator('body'))
      .toHaveAttribute('data-observed-exit', '[true,false,160,"0",0]', {
        timeout: 3000,
      });
    await expect(dialog).toHaveCount(0);
    await expect(settings).toBeFocused();
    await expect(page.locator('[data-motion-exit]')).toHaveCount(0);
    await stubFolderDialog(app, folder);
    await page
      .locator('main')
      .getByRole('button', { name: /^(Open project…|Open folder)$/ })
      .click();
    const dashboard = dashboardEnabled;
    if (
      dashboard &&
      !['false', '0'].includes(process.env.VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED ?? '')
    ) {
      const assets = page.locator('#dashboard-assets-tab');
      await expect(assets).toBeVisible();
      await capturePanelThemes(page.locator('.desktop-dashboard'), 'motion-transcripts');
      const first = await assets.elementHandle();
      await assets.click();
      await expect(page.locator('.dashboard-tabs')).toHaveAttribute('data-indicator', '');
      await expect(assets).toHaveAttribute('aria-selected', 'true');
      expect(await first.evaluate((el) => el.isConnected)).toBe(true);
      await expect(page.locator('#dashboard-assets')).toBeVisible();
      await page.screenshot({ path: info.outputPath('assets.png'), animations: 'disabled' });
      expect(
        await assets.evaluate((el) => {
          const style = getComputedStyle(el.parentElement!, '::before');
          return [
            style.transitionDuration,
            new DOMMatrix(style.transform).m41,
            parseFloat(style.width),
          ];
        }),
      ).toEqual(
        await assets.evaluate((el: HTMLElement) => ['0.16s, 0.16s', el.offsetLeft, el.offsetWidth]),
      );
      // Reverse a real indicator transition halfway through, without waiting for a timer.
      const reversal = await assets.evaluate(async (tab: HTMLElement) => {
        const bar = tab.parentElement!;
        const position = () => new DOMMatrix(getComputedStyle(bar, '::before').transform).m41;
        const firstTab = bar.querySelector<HTMLElement>('[role=tab]')!;
        firstTab.click();
        await Promise.resolve();
        const slide = bar
          .getAnimations({ subtree: true })
          .find((a) => a instanceof CSSTransition && a.transitionProperty === 'transform');
        if (!slide) throw new Error('Missing tab indicator transition');
        slide.currentTime = 80;
        const mid = position();
        tab.click();
        await Promise.resolve();
        const samples = [position()];
        for (let i = 0; i < 60 && Math.abs(samples.at(-1)! - tab.offsetLeft) > 0.01; i++) {
          await new Promise(requestAnimationFrame);
          samples.push(position());
        }
        return { mid, samples, start: firstTab.offsetLeft, end: tab.offsetLeft };
      });
      expect(reversal.mid).toBeGreaterThan(reversal.start);
      expect(reversal.mid).toBeLessThan(reversal.end);
      expect(reversal.samples[0]).toBeCloseTo(reversal.mid, 0);
      expectDirectionalMotion(reversal.samples, true, 'dashboard indicator');
      expect(reversal.samples.at(-1)).toBeCloseTo(reversal.end, 0);
      await assets.press('ArrowLeft');
      await expect(page.locator('#dashboard-manuscripts-tab')).toBeFocused();
    }
    await page.getByRole('button', { name: 'Clip', exact: true }).click();
    if (!dashboard) await page.getByRole('link', { name: 'Transcription', exact: true }).click();
    await expect(
      page.getByTestId('desktop-playback-bar').locator('.desktop-tx-rate-trigger'),
    ).toBeVisible();
    await expect(page.getByTestId('desktop-wave-gain')).toBeVisible();
    await expect(page.getByTestId('desktop-wave-zoom')).toBeVisible();
    // Native details must remain painted during the fade, even when the menu has display:none.
    const closingMenus = await page.evaluate(async () => {
      const results = [];
      for (const menu of document.querySelectorAll<HTMLElement>(
        '.desktop-tx-wave-controls details > :is(.desktop-action-menu, .desktop-popover), [data-testid="desktop-playback-bar"] .desktop-tx-rate > .desktop-action-menu',
      )) {
        const details = menu.closest('details')!;
        details.open = true;
        await new Promise(requestAnimationFrame);
        const width = menu.offsetWidth;
        details.open = false;
        const closing = menu
          .getAnimations()
          .find(
            (animation) =>
              animation instanceof CSSTransition && animation.transitionProperty === 'display',
          );
        const painted = width > 0 && menu.offsetWidth === width;
        // Chromium can stop ticking the child's transition once its disclosure is hidden.
        for (let i = 0; menu.offsetWidth && i < 60; i++) await new Promise(requestAnimationFrame);
        const hidden = menu.offsetWidth === 0;
        details.open = true;
        const reopens = menu
          .getAnimations()
          .some((a) => a instanceof CSSAnimation && a.animationName === 'desktop-menu-in');
        results.push([painted, closing?.effect?.getTiming().duration, hidden, reopens]);
        details.open = false;
      }
      return results;
    });
    expect.soft(closingMenus).toEqual(Array(5).fill([true, 160, true, true]));

    // A menu copy loses its interactive role. Its surface must still match the original.
    await page.locator('.timeline-annotation').first().click({ button: 'right' });
    const menu = page.locator('.context-menu.desktop-tx-context-menu').first();
    await capturePanelThemes(menu, 'motion-context-menu');
    const surface = await menu.evaluate((el) => {
      const read = (node: Element) => {
        const style = getComputedStyle(node);
        return [style.padding, style.backgroundColor, style.scrollbarGutter, node.scrollTop];
      };
      el.style.maxHeight = '160px';
      el.scrollTop = 80;
      const before = read(el);
      const observer = new MutationObserver(() => {
        const copy = document.querySelector('.desktop-tx-context-menu[data-motion-exit]');
        if (!copy) return;
        observer.disconnect();
        document.body.dataset.menuExit = JSON.stringify(read(copy));
        copy.getAnimations()[0]!.finish();
        document.body.dataset.menuEndOpacity = getComputedStyle(copy).opacity;
      });
      observer.observe(document.body, { childList: true });
      return before;
    });
    expect(surface[3]).toBe(80);
    await page.keyboard.press('Escape');
    await expect
      .soft(page.locator('body'))
      .toHaveAttribute('data-menu-end-opacity', '0', { timeout: 2000 });
    await expect
      .soft(page.locator('body'))
      .toHaveAttribute('data-menu-exit', JSON.stringify(surface), { timeout: 2000 });
    await expect(page.locator('[data-motion-exit]')).toHaveCount(0);
    const toggle = page.locator('[data-section="layers"] .desktop-tx-context__toggle');
    await expect(toggle).toBeVisible();
    const rows = page.locator('.desktop-tx-layer-list');
    if ((await toggle.getAttribute('aria-expanded')) === 'true') await toggle.click();
    await expect(rows).toHaveCount(0);
    const durations = await toggle.evaluate(async (el: HTMLElement) => {
      const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const fold = () => el.closest('section')?.querySelector<HTMLElement>('.motion-fold');
      el.click();
      await frame();
      const result = fold()
        ?.getAnimations()
        .map((a) => a.effect?.getTiming().duration)
        .sort();
      el.click();
      await frame();
      const closing = fold()?.inert;
      el.click();
      await frame();
      return [result, closing, fold()?.inert];
    });
    expect(durations).toEqual([[160, 200], true, false]);
    await expect(rows).toBeVisible();
    await expect(page.locator('.motion-fold[data-moving]')).toHaveCount(0);
    await page.screenshot({ path: info.outputPath('layers.png'), animations: 'disabled' });
    await capturePanelThemes(page.locator('.desktop-tx-context'), 'motion-context');
    await capturePanelThemes(page.locator('.desktop-tx-workspace'), 'motion-workspace');
    const segments = page.locator('[data-section="segments"] .desktop-tx-context__toggle');
    // Scrub the short list in both directions. Empty sidebar space must not consume the reveal.
    for (const opening of [true, false]) {
      const fraction = await segments.evaluate(async (button: HTMLElement) => {
        button.click();
        await new Promise(requestAnimationFrame);
        const fold = button.closest('section')!.querySelector<HTMLElement>('.motion-fold')!;
        const list = fold.querySelector('.desktop-tx-segment__list')!;
        const animations = fold.getAnimations();
        for (const animation of animations) {
          animation.pause();
          animation.currentTime = 80;
        }
        const { top, height } = fold.getBoundingClientRect();
        const content = list.lastElementChild!.getBoundingClientRect().bottom - top;
        for (const animation of animations) animation.finish();
        return height / content;
      });
      expect(fraction).toBeGreaterThan(0.25);
      expect(fraction).toBeLessThan(0.75);
      await expect(page.locator('.motion-fold[data-moving]')).toHaveCount(0);
      await expect(segments).toHaveAttribute('aria-expanded', String(opening));
    }
    // Sample through the frame after WAAPI ends, including the gap before React unmounts.
    const frames = await page.locator('.desktop-tx-context').evaluate(async (root) => {
      const frame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      const result = [];
      for (const id of ['manuscripts', 'manuscripts', 'layers', 'layers', 'segments', 'segments']) {
        const section = root.querySelector<HTMLElement>(`[data-section="${id}"]`)!;
        const button = section.querySelector<HTMLButtonElement>('.desktop-tx-context__toggle')!;
        const height = () => section.getBoundingClientRect().height;
        const heights = [height()];
        const opening = button.getAttribute('aria-expanded') === 'false';
        button.click();
        await frame();
        const fold = section.querySelector<HTMLElement>('.motion-fold')!;
        const animations = fold.getAnimations();
        while (animations.some((a) => a.playState === 'running')) {
          heights.push(height());
          await frame();
        }
        heights.push(height());
        await frame();
        heights.push(height());
        result.push({ id, opening, heights });
      }
      return result;
    });
    for (const { id, opening, heights } of frames) {
      expectDirectionalMotion(heights, opening, id, 1);
    }
    await expect(page.locator('.motion-fold[data-moving]')).toHaveCount(0);
    await segments.click();
    await expect(page.locator('.desktop-tx-segment__list')).toBeVisible();
    await expect(page.locator('.motion-fold[data-moving]')).toHaveCount(0);
    // Force overflow without changing the project fixture. The first closing frame must
    // still show the same rows, including when the user immediately reverses direction.
    const offsets = await segments.evaluate(async (button: HTMLElement) => {
      const list = button
        .closest('section')!
        .querySelector<HTMLElement>('.desktop-tx-segment__list')!;
      (list.firstElementChild as HTMLElement).style.minHeight = '200vh';
      list.scrollTop = 240;
      const result = [list.scrollTop];
      for (let i = 0; i < 2; i++) {
        button.click();
        await new Promise(requestAnimationFrame);
        result.push(list.scrollTop);
      }
      // Force layout between the final height sample and the finished promise callback.
      const fold = list.closest('.motion-fold')!;
      for (const animation of fold.getAnimations()) animation.finish();
      result.push(list.scrollTop);
      await new Promise(requestAnimationFrame);
      result.push(list.scrollTop);
      return result;
    });
    expect(offsets).toEqual([240, 240, 240, 240, 240]);
    await segments.click();
    await expect(page.locator('.desktop-tx-segment__list')).toHaveCount(0);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await toggle.click();
    await expect(rows).toHaveCount(0);
    await toggle.click();
    await expect(rows).toBeVisible();
    await expect(page.locator('.motion-fold[data-moving]')).toHaveCount(0);
    await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  } finally {
    await app.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
