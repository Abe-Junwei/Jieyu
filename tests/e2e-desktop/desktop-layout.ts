import { expect, type Page } from '@playwright/test';

// Pixel contracts use the design scale. Auto scaling depends on the script.
export async function useDesignScale(page: Page) {
  await page.evaluate(() => {
    const detail = { mode: 'manual', manualScale: 1 };
    localStorage.setItem('jieyu:ui-font-scale', JSON.stringify(detail));
    window.dispatchEvent(new CustomEvent('jieyu:ui-font-scale-changed', { detail }));
  });
  await expect(page.locator('html')).toHaveCSS('--ui-font-scale', '1');
}

export async function openRailRoute(page: Page, route: string) {
  const link = page.locator(`.app-left-rail-primary a[href="/${route}"]`);
  await expect(link).toBeAttached();
  if (!(await link.isVisible()))
    await page.locator('button[aria-controls="desktop-rail-extra"]').click();
  await link.click();
}
