import { test, expect } from '@playwright/test';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  clipLayer,
  desktopCall,
} from './project-flow.fixtures';

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`transcription status bar tracks selection and saved text: ${locale}`, async () => {
    const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!folder) throw new Error('desktop flow folder is missing');
    const app = await launch(`status-${locale}`, undefined, undefined, undefined, locale);
    try {
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      const page = await app.firstWindow();
      await page.locator('main').getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…)$/ }).click();
      await page.getByRole('button', { name: 'Clip', exact: true }).click();
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const bar = page.getByTestId('desktop-transcription-status');
      await expect(bar).toBeVisible();
      await expect(bar).toContainText(locale === 'en-US' ? 'Text saved' : '正文已保存');
      // Wait for audio initialization before targeting a card on the fitted timeline.
      await expect(page.locator('.desktop-tx-play')).toBeEnabled();
      const id = await page
        .locator('.timeline-annotation', { hasText: 'two' })
        .first()
        .getAttribute('data-unit-id');
      if (!id) throw new Error('segment id missing');
      const segment = page.locator(`.timeline-annotation[data-unit-id="${id}"]`).first();
      await segment.click();
      await expect(bar).toContainText(
        locale === 'en-US' ? /Segment \d+ \/ \d+/ : /第 \d+ 段 \/ 共 \d+ 段/,
      );
      const start = page.getByRole('textbox', { name: /^(Start|起点)$/, exact: true });
      await expect(bar.locator('.desktop-tx-time')).toHaveCount(2);
      const bounds = await bar.evaluate((el) => {
        const row = el.getBoundingClientRect();
        return [...el.querySelectorAll('.desktop-tx-time')].map((input) => {
          const box = input.getBoundingClientRect();
          return { inside: box.top >= row.top && box.bottom <= row.bottom, rowHeight: row.height };
        });
      });
      for (const box of bounds) {
        expect(box.inside).toBe(true);
        expect(box.rowHeight).toBeLessThanOrEqual(40);
      }
      await expect(page.locator('.desktop-tx-stage .desktop-tx-status')).toHaveCount(0);
      const session = await chosenSessionId(app);
      const { layerId } = await clipLayer(page, session);
      const originalStart = await start.inputValue();
      const originalPosition = await segment.evaluate((el) => el.getBoundingClientRect().left);
      await start.fill('00:00:00.410');
      await start.press('Tab');
      await expect
        .poll(
          async () =>
            (
              await desktopCall<Array<{ id: string; startMs: number }>>(
                page,
                session,
                'units.list',
                { layerId },
              )
            ).find((unit) => unit.id === id)?.startMs,
        )
        .toBe(410);
      await expect
        .poll(() => segment.evaluate((el) => el.getBoundingClientRect().left))
        .toBeGreaterThan(originalPosition);
      await start.fill(originalStart);
      await start.press('Tab');
      await expect
        .poll(
          async () =>
            (
              await desktopCall<Array<{ id: string; startMs: number }>>(
                page,
                session,
                'units.list',
                { layerId },
              )
            ).find((unit) => unit.id === id)?.startMs,
        )
        .toBe(400);
      await expect
        .poll(() => segment.evaluate((el) => el.getBoundingClientRect().left))
        .toBeCloseTo(originalPosition);
      const editor = segment.locator('textarea, input.timeline-annotation-input').first();
      if (!(await editor.isVisible())) await segment.getByText('two', { exact: true }).click();
      await expect(editor).toBeVisible();
      await editor.fill('two status verified');
      await editor.blur();
      await expect
        .poll(async () =>
          (
            await desktopCall<Array<{ text: string }>>(page, session, 'units.list', { layerId })
          ).some((unit) => unit.text === 'two status verified'),
        )
        .toBe(true);
      await expect(bar).toContainText(locale === 'en-US' ? 'Text saved' : '正文已保存');
      if (!(await editor.isVisible())) {
        await segment.getByText('two status verified', { exact: true }).click();
      }
      await expect(editor).toBeVisible();
      await editor.fill('two');
      await editor.blur();
      await expect
        .poll(async () =>
          (
            await desktopCall<Array<{ text: string }>>(page, session, 'units.list', { layerId })
          ).some((unit) => unit.text === 'two'),
        )
        .toBe(true);
      const end = bar.getByRole('textbox', { name: /^(End time|结束时间)$/, exact: true });
      await end.focus();
      const focusStyle = await end.evaluate((el) => {
        const style = getComputedStyle(el);
        const parent = el.closest('.pnl-transcription-status__controls');
        if (!parent) throw new Error('time controls host missing');
        const bounds = parent.getBoundingClientRect();
        const input = el.getBoundingClientRect();
        return {
          outline: style.outlineStyle,
          shadow: style.boxShadow,
          haloFits:
            input.right + 3 <= bounds.right &&
            input.top - 3 >= bounds.top &&
            input.bottom + 3 <= bounds.bottom,
        };
      });
      expect(focusStyle.outline).toBe('none');
      expect(focusStyle.shadow).toContain('0px 0px 0px 3px');
      expect(focusStyle.haloFits).toBe(true);
      const oldHeight = await bar.evaluate((el) => el.getBoundingClientRect().height);
      await page.screenshot({ path: test.info().outputPath(`status-${locale}-light.png`) });
      await page.getByRole('button', { name: /^(Settings|设置)$/ }).click();
      await page.getByRole('button', { name: /^(Dark|深色)$/ }).click();
      await page.getByRole('button', { name: /^(Close|关闭)$/, exact: true }).click();
      await expect(bar).toBeVisible();
      expect(await bar.evaluate((el) => el.getBoundingClientRect().height)).toBe(oldHeight);
      await end.focus();
      expect(await end.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('none');
      await page.screenshot({ path: test.info().outputPath(`status-${locale}-dark.png`) });
    } finally {
      await app.close();
    }
  });
}
