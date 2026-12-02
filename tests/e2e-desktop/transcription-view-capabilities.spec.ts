import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { launch, stubFolderDialog } from './project-flow.fixtures';
import { writeSilenceWav } from './manual-support';

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`peak waveform retains mode entry and explains spectral limitations: ${locale}`, async () => {
    const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!folder) throw new Error('desktop flow folder missing');
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-peak-modes-'));
    cpSync(folder, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { force: true });
    const audio = join(copy, 'clip.wav');
    writeSilenceWav(audio, 121);
    const db = new Database(join(copy, 'project.sqlite'));
    try {
      const hash = createHash('sha256').update(readFileSync(audio)).digest('hex');
      db.prepare("UPDATE media SET duration = 121, sha256 = ? WHERE relpath = 'clip.wav'").run(
        hash,
      );
    } finally {
      db.close();
    }
    const ffmpeg =
      process.env.JIEYU_DESKTOP_FFMPEG_PATH ??
      execFileSync(process.platform === 'win32' ? 'where' : 'which', ['ffmpeg'], {
        encoding: 'utf8',
      })
        .split(/\r?\n/)[0]!
        .trim();
    const app = await launch(
      `peak-mode-${locale}`,
      undefined,
      { JIEYU_DESKTOP_FFMPEG_PATH: ffmpeg },
      undefined,
      locale,
    );
    try {
      await stubFolderDialog(app, copy);
      const page = await app.firstWindow();
      await page.getByRole('button', { name: /^(Open folder|打开文件夹)$/ }).click();
      await page.getByRole('button', { name: 'Clip', exact: true }).click();
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await expect(page.getByRole('button', { name: /^(Play|播放)$/, exact: true })).toBeEnabled();
      expect(await page.locator('audio').getAttribute('src')).toContain('precomputed-waveform=1');
      await app.evaluate((main) => {
        const electron = main as unknown as {
          BrowserWindow: {
            getAllWindows(): Array<{ setSize(width: number, height: number): void }>;
          };
        };
        electron.BrowserWindow.getAllWindows()[0]?.setSize(960, 780);
      });
      await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(960);
      if (
        await page
          .locator('.app-shell')
          .evaluate((el) => el.classList.contains('app-shell-side-pane-collapsed'))
      ) {
        await page.locator('.app-left-rail-pane-toggle').click();
      }
      const trigger = page.getByTestId('desktop-view').locator('summary');
      await expect(trigger).toBeVisible();
      await trigger.click();
      const reason = page.locator('.pnl-transcription-toolbar__reason');
      await expect(reason).toBeVisible();
      await expect(reason).toHaveText(
        locale === 'en-US'
          ? 'This recording currently supports waveform display only. Spectrogram and split view are unavailable.'
          : '当前录音仅支持波形显示，暂不支持语谱和分屏。',
      );
      await expect(
        page.getByRole('menuitemradio', { name: /^(Waveform|波形)$/, exact: true }),
      ).toBeEnabled();
      await expect(
        page.getByRole('menuitemradio', { name: /^(Spectrogram|语谱)$/, exact: true }),
      ).toBeDisabled();
      await expect(
        page.getByRole('menuitemradio', { name: /^(Split view|分屏)$/, exact: true }),
      ).toBeDisabled();
      const menu = page.locator('.desktop-tx-view > .desktop-tx-menu');
      await expect
        .poll(() =>
          menu.evaluate((el) => {
            const r = el.getBoundingClientRect();
            const host = el.closest('.desktop-tx-workspace')?.getBoundingClientRect();
            return (
              r.left >= (host?.left ?? 0) &&
              r.right <= Math.min(host?.right ?? window.innerWidth, window.innerWidth)
            );
          }),
        )
        .toBe(true);
      await page.mouse.move(1, 1);
      await expect(page.locator('.jieyu-icon-tip')).toHaveCount(0);
      await page.screenshot({
        animations: 'disabled',
        path: test.info().outputPath(`peak-modes-${locale}-light.png`),
      });
      await trigger.press('Escape');
      await page.getByRole('button', { name: /^(Settings|设置)$/, exact: true }).click();
      await page.getByRole('button', { name: /^(Dark|深色)$/, exact: true }).click();
      await page.getByRole('button', { name: /^(Close|关闭)$/, exact: true }).click();
      await trigger.click();
      await expect(reason).toBeVisible();
      await page.mouse.move(1, 1);
      await expect(page.locator('.jieyu-icon-tip')).toHaveCount(0);
      await page.screenshot({
        animations: 'disabled',
        path: test.info().outputPath(`peak-modes-${locale}-dark.png`),
      });
    } finally {
      await app.close();
      rmSync(copy, { recursive: true, force: true });
    }
  });
}

test('toolbar entry audit exercises transport, rate, volume, loop, compact and document dialogs', async () => {
  const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  if (!folder) throw new Error('desktop flow folder missing');
  const app = await launch('toolbar-entry-audit');
  try {
    await stubFolderDialog(app, folder);
    const page = await app.firstWindow();
    await page.getByRole('button', { name: 'Open folder', exact: true }).click();
    await page.getByRole('button', { name: 'Clip', exact: true }).click();
    await page.getByRole('link', { name: 'Transcription', exact: true }).click();
    const bar = page.getByTestId('desktop-playback-bar');
    const audio = page.locator('audio');
    await expect(bar.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
    await bar.getByRole('button', { name: 'Forward 10 seconds', exact: true }).click();
    await expect.poll(() => audio.evaluate((el) => (el as HTMLAudioElement).currentTime)).toBe(2);
    await bar.getByRole('button', { name: 'Back 10 seconds', exact: true }).click();
    await expect.poll(() => audio.evaluate((el) => (el as HTMLAudioElement).currentTime)).toBe(0);
    await bar.getByTestId('desktop-rate').locator('summary').click();
    await page.getByRole('menuitemradio', { name: '1.5×', exact: true }).click();
    await expect
      .poll(() => audio.evaluate((el) => (el as HTMLAudioElement).playbackRate))
      .toBe(1.5);
    const volume = bar.locator('input[type="range"]');
    await volume.focus();
    await volume.press('Home');
    await volume.press('ArrowRight');
    await expect.poll(() => audio.evaluate((el) => (el as HTMLAudioElement).volume)).toBe(0.05);
    await volume.press('End');
    await expect.poll(() => audio.evaluate((el) => (el as HTMLAudioElement).volume)).toBe(1);
    await bar.getByRole('button', { name: 'Enable global loop playback', exact: true }).click();
    await expect(
      bar.getByRole('button', { name: 'Disable global loop playback', exact: true }),
    ).toHaveAttribute('aria-pressed', 'true');
    await bar.getByRole('button', { name: 'Play', exact: true }).click();
    await expect
      .poll(() => audio.evaluate((el) => (el as HTMLAudioElement).currentTime), { timeout: 5000 })
      .toBeGreaterThan(1);
    await expect
      .poll(() => audio.evaluate((el) => (el as HTMLAudioElement).currentTime), { timeout: 5000 })
      .toBeLessThan(0.5);
    await expect.poll(() => audio.evaluate((el) => (el as HTMLAudioElement).paused)).toBe(false);
    await bar.getByRole('button', { name: 'Pause', exact: true }).click();
    await bar.locator('.desktop-tx-compact').click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toHaveClass(/is-compact/);
    expect(await page.evaluate(() => localStorage.getItem('jieyu.desktop.segmentCompact'))).toBe(
      '1',
    );
    await expect(bar.getByTestId('desktop-auto-segment')).toBeVisible();
    await expect(bar.getByRole('button', { name: 'Change recording', exact: true })).toBeEnabled();
    await bar.getByRole('button', { name: 'New text manuscript', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Cancel', exact: true })
      .last()
      .click();
    await bar.getByRole('button', { name: 'Paste text', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Cancel', exact: true })
      .last()
      .click();
    await bar.getByRole('button', { name: 'Unlink recording', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Cancel', exact: true })
      .last()
      .click();
    await expect(bar.getByRole('button', { name: 'Play', exact: true })).toBeEnabled();
  } finally {
    await app.close();
  }
});
