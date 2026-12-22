import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { launchManualApp } from './manual-support';
for (const lang of ['zh-CN', 'en-US'] as const)
  test('settings scale matrix ' + lang, async () => {
    test.setTimeout(180000);
    const app = await launchManualApp(lang);
    try {
      const page = await app.firstWindow(),
        win = await app.browserWindow(page);
      const dlg = page.locator('.pnl-desktop-settings-dialog');
      const settings = page.getByRole('button', { name: /^(Settings|设置)$/ });
      await settings.click();
      const slider = dlg.locator('.settings-font-scale-slider');
      const select = dlg.getByRole('combobox');
      const other = lang === 'zh-CN' ? 'en-US' : 'zh-CN';
      await select.selectOption(other);
      await expect(select).toHaveValue(other);
      await select.selectOption(lang);
      await expect(select).toHaveValue(lang);
      await dlg.getByRole('button', { name: /^(手动|Manual)$/ }).click();
      for (const palette of ['qing', 'ink'])
        for (const width of [1440, 800]) {
          await win.evaluate((w, n) => w.setContentSize(n, n === 800 ? 600 : 888), width);
          await dlg.locator('.desktop-palette input[value="' + palette + '"]').check();
          await slider.press('Home');
          for (let scale = 85; scale <= 140; scale += 5) {
            if (scale > 85) await slider.press('ArrowRight');
            await expect(dlg.locator('.settings-font-scale-value')).toHaveText(scale + '%');
            const factor = Math.max(scale / 100, 1);
            const close = dlg.locator('[data-dialog-close="true"]');
            await expect
              .soft(close)
              .toHaveCSS('height', Math.round(24 * factor) + 'px', { timeout: 300 });
            await expect
              .soft(close.locator('svg'))
              .toHaveCSS('width', Math.round(16 * factor) + 'px', { timeout: 300 });
            const metrics = await dlg.evaluate((root) => {
              const size = (selector: string) =>
                document.querySelector(selector)!.getBoundingClientRect().height;
              return {
                rail: size('.app-left-rail-primary a'),
                railWidth: document.querySelector('.app-left-rail')!.getBoundingClientRect().width,
                select: size('.settings-locale select'),
                option: size('.settings-option-btn'),
                radio: size('.desktop-palette-choice input'),
                width: root.getBoundingClientRect().width,
              };
            });
            expect.soft(metrics.rail).toBe(Math.round(44 * factor));
            expect.soft(metrics.railWidth).toBe(metrics.rail + (palette === 'qing' ? 12 : 8));
            expect.soft(metrics.radio).toBe(Math.round(16 * factor));
            for (const h of [metrics.option, metrics.select])
              expect.soft(h).toBeGreaterThanOrEqual(Math.round(32 * factor));
            expect.soft(metrics.width).toBeCloseTo(Math.min(width - 48, 240 + 480 * factor), 0);
            if (![85, 100, 120, 140].includes(scale)) continue;
            for (const theme of ['light', 'dark'] as const) {
              await dlg
                .getByRole('button', {
                  name: theme === 'dark' ? /^(Dark|深色)$/ : /^(Light|浅色)$/,
                })
                .click();
              for (const tab of await dlg.getByRole('tab').all()) {
                const box = await tab.boundingBox();
                if (!box) throw new Error('Settings tab is outside the dialog');
                // Exercise the two edges away from the rounded corners.
                for (const x of [2, box.width - 2]) {
                  await tab.click({ position: { x, y: box.height / 2 } });
                  await expect(tab).toHaveAttribute('aria-selected', 'true');
                }
                await tab.focus();
                await page.keyboard.press('Tab');
                await expect(dlg.locator(':focus')).toHaveCount(1);
                await page.keyboard.press('Shift+Tab');
                await expect(tab).toBeFocused();
                const pane = dlg.getByRole('tabpanel');
                await expect(pane).toBeVisible();
                const name = [
                  lang,
                  palette,
                  width,
                  scale,
                  theme,
                  await pane.getAttribute('data-tab'),
                ].join('-');
                expect
                  .soft(await pane.evaluate((e) => e.scrollWidth - e.clientWidth), name)
                  .toBeLessThanOrEqual(1);
                const clipped = await pane.evaluate((root) => {
                  const bad: string[] = [];
                  const saved = root.scrollTop;
                  for (const el of root.querySelectorAll<HTMLElement>(
                    'button:enabled, select:enabled, input:enabled',
                  )) {
                    if (!el.offsetWidth || getComputedStyle(el).visibility !== 'visible') continue;
                    el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
                    const r = el.getBoundingClientRect();
                    if (r.width < 4 || r.height < 4) continue;
                    for (const x of [r.left + 2, r.right - 2]) {
                      const hit = document.elementFromPoint(x, r.top + r.height / 2);
                      if (!el.contains(hit) && !el.closest('label')?.contains(hit))
                        bad.push(el.className + ':' + (el.textContent || el.tagName).slice(0, 18));
                    }
                  }
                  root.scrollTop = saved;
                  return bad;
                });
                expect.soft(clipped, name).toEqual([]);
                if (
                  scale === 140 &&
                  ((lang === 'en-US' && width === 800) || (lang === 'zh-CN' && width === 1440))
                ) {
                  await dlg.screenshot({
                    path: test.info().outputPath(name + '.png'),
                    animations: 'disabled',
                    scale: 'css',
                  });
                }
              }
              await dlg.getByRole('tab').first().click();
            }
          }
        }
      await page.keyboard.press('Escape');
      await expect(settings).toBeFocused();
      await page.reload();
      await settings.click();
      await expect(dlg.locator('.settings-font-scale-value')).toHaveText('140%');
      await dlg.locator('.settings-font-scale-reset-btn').click();
      await expect(slider).toBeDisabled();
    } finally {
      await app.close();
    }
  });

test('settings reopen with manual scale in Ink and recompute automatic scale on language switch', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'desktop-scale-restart-'));
  let app = await launchManualApp('en-US', profile);
  try {
    let page = await app.firstWindow();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.locator('.desktop-palette input[value="ink"]').check();
    await page.getByRole('button', { name: 'Manual', exact: true }).click();
    await page.locator('.settings-font-scale-slider').press('End');
    await page.locator('.settings-locale select').selectOption('zh-CN');
    await expect(page.getByRole('tab', { name: /^(界面|Interface)$/ })).toHaveText('界面');
    await app.close();
    app = await launchManualApp('en-US', profile);
    page = await app.firstWindow();
    await page.getByRole('button', { name: /^(设置|Settings)$/ }).click();
    await expect(page.locator('.desktop-palette input[value="ink"]')).toBeChecked();
    expect(await page.evaluate(() => localStorage.getItem('jieyu-desktop-appearance-v1'))).toBe(
      'ink',
    );
    await expect(page.locator('.settings-locale select')).toHaveValue('zh-CN');
    await expect(page.locator('.settings-font-scale-value')).toHaveText('140%');
    await page.locator('.settings-font-scale-reset-btn').click();
    await expect(page.locator('.settings-font-scale-value')).toHaveText('102%');
    await page.locator('.settings-locale select').selectOption('en-US');
    await expect(page.locator('.settings-font-scale-value')).toHaveText('100%');
  } finally {
    await app.close();
    rmSync(profile, { recursive: true, force: true });
  }
});

test('language survives failed storage in memory and persists after retry and restart', async () => {
  const profile = mkdtempSync(join(tmpdir(), 'desktop-locale-retry-'));
  let app = await launchManualApp('en-US', profile);
  try {
    let page = await app.firstWindow();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.evaluate(() => {
      const save = Storage.prototype.setItem;
      Storage.prototype.setItem = function (key, value) {
        if (key !== 'jieyu.locale') return save.call(this, key, value);
        Storage.prototype.setItem = save;
        throw new DOMException('Storage unavailable', 'QuotaExceededError');
      };
    });
    await page.locator('.settings-locale select').selectOption('zh-CN');
    const warning = page.locator('.pnl-desktop-settings-dialog').getByRole('alert');
    await expect(warning).toBeVisible();
    await expect(page.getByRole('tab', { name: /^(界面|Interface)$/ })).toHaveText('界面');
    expect(await page.evaluate(() => localStorage.getItem('jieyu.locale'))).not.toBe('zh-CN');
    await warning.getByRole('button', { name: /^(重试|Retry)$/ }).click();
    await expect(warning).toBeHidden();
    expect(await page.evaluate(() => localStorage.getItem('jieyu.locale'))).toBe('zh-CN');
    await app.close();
    app = await launchManualApp('en-US', profile);
    page = await app.firstWindow();
    await page.getByRole('button', { name: /^(设置|Settings)$/ }).click();
    await expect(page.locator('.settings-locale select')).toHaveValue('zh-CN');
  } finally {
    await app.close();
    rmSync(profile, { recursive: true, force: true });
  }
});
