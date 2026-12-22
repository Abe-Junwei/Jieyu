import { expect, type ElectronApplication, type Page } from '@playwright/test';

// Use a real, same-origin renderer without opening a second project or acquiring a second lease.
export async function preferenceWindow(app: ElectronApplication, page: Page) {
  const url = new URL('/favicon.svg', page.url()).href;
  const opened = app.waitForEvent('window');
  await app.evaluate(async (electron, href) => {
    const { BrowserWindow } = electron as {
      BrowserWindow: new (options: { show: boolean }) => { loadURL(url: string): Promise<void> };
    };
    const peer = new BrowserWindow({ show: false });
    await peer.loadURL(href);
  }, url);
  const peer = await opened;
  await peer.waitForURL(url);
  return {
    peer,
    async scale(value: number | null) {
      await peer.evaluate((scale) => {
        localStorage.setItem(
          'jieyu:ui-font-scale',
          JSON.stringify({ mode: scale === null ? 'auto' : 'manual', manualScale: scale ?? 1 }),
        );
      }, value);
      if (value !== null)
        await expect
          .poll(() =>
            page.evaluate(() => document.documentElement.style.getPropertyValue('--ui-font-scale')),
          )
          .toBe(String(value));
      await page.evaluate(() =>
        Promise.all(
          document
            .getAnimations()
            .filter((a) => a instanceof CSSTransition)
            .map((a) => a.finished.catch(() => {})),
        ),
      );
    },
    close: () => peer.close(),
  };
}
