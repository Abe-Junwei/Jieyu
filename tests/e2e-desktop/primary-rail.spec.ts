import { expect, test } from '@playwright/test';
import { launch } from './project-flow.fixtures';

test('primary rail collects secondary destinations and restores keyboard focus on resize', async () => {
  const app = await launch('primary-rail');
  try {
    const page = await app.firstWindow();
    const wide = { width: 1440, height: 888 };
    await page.setViewportSize(wide);
    const rail = page.locator('.app-left-rail-primary');
    const lexicon = rail.getByRole('link', { name: 'Lexicon', exact: true });
    const corpus = rail.getByRole('link', { name: 'Corpus', exact: true });
    const analysis = rail.getByRole('link', { name: 'Analysis', exact: true });
    const more = rail.getByRole('button', { name: /^More/ });
    await lexicon.focus();
    await page.setViewportSize({ width: 800, height: 600 });
    await expect(more).toBeFocused();
    await expect(lexicon).toBeHidden();
    await page.keyboard.press('Enter');
    await expect(lexicon).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(corpus).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(analysis).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();
    await expect(more).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Space');
    await expect(lexicon).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(more).toHaveAccessibleName('More · Lexicon');
    await more.focus();
    await page.setViewportSize(wide);
    await expect(lexicon).toBeFocused();
    await expect(lexicon).toHaveAttribute('aria-current', 'page');
    await expect(more).toHaveCount(0);
  } finally {
    await app.close();
  }
});
