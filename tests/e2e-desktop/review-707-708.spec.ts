import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import {
  chosenSessionId,
  clipLayer,
  desktopCall,
  launch,
  rememberChosenSession,
  stubFolderDialog,
  transcriptionMedia,
} from './project-flow.fixtures';

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`review 707/708: hour-long playback and reserved replay shortcuts ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw Error('desktop fixture missing');
    const folder = mkdtempSync(join(tmpdir(), 'jieyu-hour-replay-'));
    cpSync(seed, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { force: true, recursive: true });
    const ffmpeg =
      process.env.JIEYU_DESKTOP_TEST_FFMPEG_PATH ?? process.env.JIEYU_DESKTOP_FFMPEG_PATH;
    if (!ffmpeg) throw Error('set JIEYU_DESKTOP_TEST_FFMPEG_PATH for the real FFmpeg regression');
    for (const [file, duration] of [
      ['clip.wav', 3601],
      ['control.wav', 121],
    ] as const) {
      execFileSync(
        ffmpeg,
        [
          '-y',
          '-f',
          'lavfi',
          '-i',
          'anullsrc=r=8000:cl=mono',
          '-t',
          String(duration),
          join(folder, file),
        ],
        { stdio: 'ignore' },
      );
    }
    const hash = (file: string) =>
      createHash('sha256')
        .update(readFileSync(join(folder, file)))
        .digest('hex');
    const originalHash = hash('clip.wav');
    const db = new Database(join(folder, 'project.sqlite'));
    try {
      db.prepare("UPDATE media SET duration = 3601, sha256 = ? WHERE relpath = 'clip.wav'").run(
        originalHash,
      );
    } finally {
      db.close();
    }
    const app = await launch(
      `review-hour-replay-${locale}`,
      undefined,
      { JIEYU_DESKTOP_FFMPEG_PATH: ffmpeg },
      undefined,
      locale,
    );
    try {
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 1600, height: 1000 });
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      await page.locator('main').getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…)$/ }).click();
      await page.getByRole('button', { name: 'Clip', exact: true }).click();
      const sessionId = await chosenSessionId(app);
      const { layerId } = await clipLayer(page, sessionId);
      const before = await desktopCall(page, sessionId, 'units.list', { layerId });
      const control = await desktopCall<{ id: string }>(page, sessionId, 'media.create', {
        relpath: 'control.wav',
        duration: 121,
        sha256: hash('control.wav'),
      });
      // Prove that this main process really enabled FFmpeg; native-only loading alone is insufficient.
      const controlUrl = await page.evaluate(
        async ({ sessionId, mediaId }) =>
          (window as unknown as { jieyuDesktop: DesktopReadHost }).jieyuDesktop.desktopMediaUrl(
            sessionId,
            mediaId,
          ),
        { sessionId, mediaId: control.id },
      );
      expect(controlUrl.url).toContain('precomputed-waveform=1');
      const peakRequests: string[] = [];
      page.on('request', (request) => {
        if (request.url().includes('waveform-peaks=1')) peakRequests.push(request.url());
      });
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const play = page.getByRole('button', { name: /^(Play|播放)$/ });
      const pause = page.getByRole('button', { name: /^(Pause|暂停)$/ });
      await expect(play).toBeEnabled({ timeout: 60_000 });
      const audio = transcriptionMedia(page);
      expect(await audio.getAttribute('src')).not.toContain('precomputed-waveform');
      expect(await audio.evaluate((a: HTMLMediaElement) => a.duration)).toBeCloseTo(3601, 1);
      expect(peakRequests).toHaveLength(0);
      await audio.evaluate((a: HTMLMediaElement) => {
        a.currentTime = 3590;
      });
      await play.click();
      await expect
        .poll(() => audio.evaluate((a: HTMLMediaElement) => a.currentTime))
        .toBeGreaterThan(3590.1);
      await pause.click();

      const settings = page.getByRole('button', { name: /^(Settings|设置)$/ });
      await settings.click();
      await page.getByRole('tab', { name: /^(Shortcuts|快捷键)$/ }).click();
      await page.getByRole('option', { name: /^(Delete segment|删除句段)/ }).click();
      for (const key of ['j', 'k', 'l']) {
        await page.getByRole('button', { name: /^(Modify shortcut|修改按键)$/ }).click();
        const editor = page.getByRole('dialog', { name: /^(Change shortcut:|修改“)/ });
        await editor.getByRole('textbox', { name: /^(New shortcut|新的快捷键)$/ }).press(key);
        await expect(editor.getByRole('status')).toContainText(/Already used by|已被/);
        await expect(editor.getByRole('button', { name: /^(Save|保存)$/ })).toBeDisabled();
        await editor.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
      }
      expect(
        await page.evaluate(
          () => JSON.parse(localStorage.getItem('jieyu-keybindings') ?? '{}').deleteSegment,
        ),
      ).toBeUndefined();
      await page.getByRole('button', { name: /^(Modify shortcut|修改按键)$/ }).click();
      const editor = page.getByRole('dialog', { name: /^(Change shortcut:|修改“)/ });
      await editor.getByRole('textbox', { name: /^(New shortcut|新的快捷键)$/ }).press('g');
      await editor.getByRole('button', { name: /^(Save|保存)$/ }).click();
      const closeSettings = () =>
        page
          .getByRole('dialog', { name: /^(Settings|设置)$/ })
          .locator('[data-dialog-close="true"]');
      await closeSettings().click();
      await settings.click();
      await expect(
        page.getByRole('option', { name: /^(Delete segment|删除句段)/ }).locator('kbd'),
      ).toHaveText('G');
      await closeSettings().click();
      await audio.evaluate((a: HTMLAudioElement) => {
        a.currentTime = 20;
      });
      await play.click();
      await expect
        .poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime))
        .toBeGreaterThan(20.1);
      await page.keyboard.press('j');
      await expect
        .poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime))
        .toBeLessThan(19);
      await page.keyboard.press('k');
      await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => a.paused)).toBe(true);
      const stopped = await audio.evaluate((a: HTMLAudioElement) => a.currentTime);
      await page.keyboard.press('l');
      await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => a.paused)).toBe(false);
      await expect
        .poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime))
        .toBeGreaterThanOrEqual(stopped + 3);
      expect(await desktopCall(page, sessionId, 'units.list', { layerId })).toEqual(before);
      expect(hash('clip.wav')).toBe(originalHash);
    } finally {
      await app.close();
      rmSync(folder, { recursive: true, force: true });
    }
  });
}
