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
      await page.getByRole('button', { name: /^(Open folder|打开文件夹)$/ }).click();
      await page.getByRole('button', { name: 'Clip', exact: true }).click();
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const bar = page.getByTestId('desktop-transcription-status');
      await expect(bar).toBeVisible();
      await expect(bar).toContainText(locale === 'en-US' ? 'Text saved' : '正文已保存');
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
      const session = await chosenSessionId(app);
      const { layerId } = await clipLayer(page, session);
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
      const oldHeight = await bar.evaluate((el) => el.getBoundingClientRect().height);
      await page.screenshot({ path: test.info().outputPath(`status-${locale}-light.png`) });
      await page.getByRole('button', { name: /^(Settings|设置)$/ }).click();
      await page.getByRole('button', { name: /^(Dark|深色)$/ }).click();
      await page.getByRole('button', { name: /^(Close|关闭)$/, exact: true }).click();
      await expect(bar).toBeVisible();
      expect(await bar.evaluate((el) => el.getBoundingClientRect().height)).toBe(oldHeight);
      await page.screenshot({ path: test.info().outputPath(`status-${locale}-dark.png`) });
    } finally {
      await app.close();
    }
  });
}
