import { expect, test } from '@playwright/test';
import { expectThemeColor } from './appearance-color';
import { launch } from './project-flow.fixtures';
import { capturePanelThemes } from './panel-theme-capture';

test('development error summary refreshes repeated errors and collapses by keyboard', async () => {
  const app = await launch('dev-error-summary');
  try {
    const page = await app.firstWindow();
    await page.locator('main').first().waitFor();
    const panel = page.locator('.dev-error-aggregation-panel');
    if (process.env.JIEYU_PACKAGED_APP) {
      await expect(panel).toHaveCount(0);
      return;
    }
    const record = () =>
      page.evaluate(async (path) => {
        const { recordStructuredError } = await import(path);
        recordStructuredError({ category: 'validation', action: 'example', recoverable: true });
      }, '/src/observability/errorAggregation.ts');
    await record();
    const summary = panel.locator('summary');
    await summary.press('Enter');
    const count = panel.locator('strong');
    await expect(count).toHaveText('1x');
    await record();
    await expect(count).toHaveText('2x');
    await expect(summary).toBeFocused();
    await capturePanelThemes(panel, 'dev-error-summary', { target: summary, inset: false });
    for (const theme of ['light', 'dark']) {
      await page
        .locator('html')
        .evaluate((root, value) => root.setAttribute('data-theme', value), theme);
      await expectThemeColor(panel, 'background-color', '--surface-panel');
      await expectThemeColor(summary, 'color', '--text-primary');
      await expectThemeColor(count, 'color', '--text-primary');
    }
    await summary.press('Space');
    await expect(count).toBeHidden();
    await expect(summary).toBeFocused();
  } finally {
    await app.close();
  }
});
