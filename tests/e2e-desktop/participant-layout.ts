import { expect, type Locator, type Page } from '@playwright/test';
import { capturePanelThemes } from './panel-theme-capture';

export async function setFontScale(page: Page, scale: 100 | 125 | 140) {
  await page.getByRole('button', { name: /^(Settings|设置)$/ }).click();
  await page.getByRole('tab', { name: /^(Appearance|外观)$/ }).click();
  const slider = page.locator('.settings-font-scale-row input');
  if (await slider.isDisabled())
    await page.getByRole('button', { name: /^(Manual|手动)$/ }).click();
  await slider.press('End');
  for (let i = 140; i > scale; i -= 5) await slider.press('ArrowLeft');
  await expect(page.locator('.settings-font-scale-value')).toHaveText(scale + '%');
  await page.keyboard.press('Escape');
  await expect(slider).toBeHidden();
  await expect(page.locator('html')).toHaveCSS('--ui-font-scale', String(scale / 100));
}

async function checkSearchBounds(search: Locator) {
  for (const query of [null, 'Nima', '']) {
    if (query !== null) await search.fill(query);
    await expect(search).toHaveValue(query ?? '');
    const bounds = await search.evaluate((el: HTMLInputElement) => {
      const style = getComputedStyle(el);
      const text = document.createElement('canvas').getContext('2d')!;
      text.font = getComputedStyle(el, '::placeholder').font || style.font;
      const available =
        el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      // The native search field reserves room for its clear button even when empty.
      const fits = text.measureText(el.placeholder).width + parseFloat(style.fontSize) <= available;
      const side = el.closest('aside')!;
      const area = side.getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return {
        fits,
        contained: box.left >= area.left && box.right <= area.right,
        overflow: side.scrollWidth - side.clientWidth,
        rightEdge: document.elementFromPoint(box.right - 2, box.y + box.height / 2) === el,
      };
    });
    expect(bounds).toEqual({ fits: true, contained: true, overflow: 0, rightEdge: true });
  }
}

export async function checkDirectory(page: Page, resize: (width: number) => Promise<void>) {
  const search = page.locator('.participant-directory input[type=search]');
  const split = page.locator('.info-workspace .directory-split');
  const alias = page.getByLabel(/^(Pseudonym|化名)$/);
  const height = () => alias.evaluate((el) => el.getBoundingClientRect().height);
  await expect(alias).toHaveCSS('font-size', '19.6px');
  const enlarged = await height();
  for (const scale of [140, 100] as const) {
    if (scale === 100) {
      await setFontScale(page, 100);
      await expect(alias).toHaveCSS('font-size', '14px');
      expect(await height()).toBeLessThan(enlarged);
    }
    await expect(search).toHaveCSS('font-size', scale === 100 ? '14px' : '19.6px');
    for (const width of [720, 780, 900, 1560]) {
      await resize(width);
      await expect.poll(() => page.evaluate(() => innerWidth)).toBe(width);
      await expect(search).toBeVisible();
      await page.locator('.info-workspace').evaluate(async (el) => {
        await Promise.allSettled(
          el
            .getAnimations({ subtree: true })
            .filter((a) => a instanceof CSSTransition)
            .map((a) => a.finished),
        );
      });
      if (await split.isVisible()) await split.dblclick();
      await checkSearchBounds(search);
      // Narrow windows show only the catalog until the user opens a profile.
      if (!(await split.isVisible())) {
        expect(width).toBeLessThan(900);
        if (scale === 140 && width === 720)
          await capturePanelThemes(search.locator('..'), 'search-single');
        continue;
      }
      for (const [key, bound] of [
        ['Home', 'aria-valuemin'],
        ['End', 'aria-valuemax'],
      ] as const) {
        await split.press(key);
        await expect(split).toHaveAttribute('aria-valuenow', (await split.getAttribute(bound))!);
        await checkSearchBounds(search);
        if (scale === 140 && key === 'Home')
          await capturePanelThemes(search.locator('..'), 'search-min-' + width);
      }
      await split.dblclick();
    }
  }
}

export async function checkConsentPicker(control: Locator) {
  // Preserve Chromium's own picker and measure actual option positions in the top layer.
  for (const room of [300, 100, 120]) {
    await control.focus();
    await control.evaluate(async (el, room) => {
      const panel = el.closest('.participant-content')!;
      await Promise.allSettled(panel.getAnimations({ subtree: true }).map((a) => a.finished));
      panel.scrollBy({
        top: el.getBoundingClientRect().bottom + room - innerHeight,
        behavior: 'instant',
      });
    }, room);
    await control.click();
    const position = await control.evaluate((node) => {
      const el = node as HTMLSelectElement;
      const box = el.getBoundingClientRect();
      const first = el.options[0]!.getBoundingClientRect();
      const last = el.options[el.options.length - 1]!.getBoundingClientRect();
      return {
        open: el.matches(':open'),
        above: last.bottom <= box.top,
        below: first.top >= box.bottom,
        clipped: last.bottom > innerHeight,
      };
    });
    expect(position).toEqual({
      open: true,
      above: room === 100,
      below: room !== 100,
      clipped: room === 120,
    });
    if (room === 120) {
      await control.page().keyboard.press('End');
      await expect
        .poll(() =>
          control.evaluate(
            (el) => el.lastElementChild!.getBoundingClientRect().bottom - innerHeight,
          ),
        )
        .toBeLessThanOrEqual(0);
    }
    await control.page().keyboard.press('Escape');
  }
}
