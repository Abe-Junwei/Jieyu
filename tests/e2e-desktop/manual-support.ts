import { _electron as electron, expect, type ElectronApplication, type Page } from '@playwright/test';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export async function launchManualApp(locale: 'en-US' | 'zh-CN' = 'en-US', retainedUserData?: string): Promise<ElectronApplication> {
  const userData = retainedUserData ?? mkdtempSync(join(tmpdir(), 'jieyu-manual-'));
  const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.JIEYU_SQLITE_STORAGE_PORT;
  if (env.JIEYU_DESKTOP_TEST_FFMPEG_PATH !== undefined) {
    env.JIEYU_DESKTOP_FFMPEG_PATH ??= env.JIEYU_DESKTOP_TEST_FFMPEG_PATH;
  }
  env.JIEYU_DESKTOP_HIDE_WINDOW =
    process.env.JIEYU_DESKTOP_HIDE_WINDOW ?? (process.env.CI === 'true' ? '0' : '1');
  env.JIEYU_DESKTOP_USER_DATA = userData;
  env.JIEYU_DESKTOP_TEST_HOOKS = '1';
  const packagedApp = process.env.JIEYU_PACKAGED_APP;
  if (packagedApp) delete env.JIEYU_VITE_DEV_SERVER;
  const app = await electron.launch(packagedApp
    ? { executablePath: packagedApp, args: [], env, locale, timeout: 60_000 }
    : { args: [join(process.cwd(), 'electron/dist/main.js')], env, locale, timeout: 60_000 });
  if (env.JIEYU_DESKTOP_HIDE_WINDOW === '1') {
    const firstWindow = await app.firstWindow();
    const window = await app.browserWindow(firstWindow);
    expect(
      await window.evaluate((win) => ({ visible: win.isVisible(), focused: win.isFocused() })),
    ).toEqual({ visible: false, focused: false });
  }
  if (!retainedUserData) app.process().once('exit', () => rmSync(userData, { recursive: true, force: true }));
  return app;
}

export async function stubOpenDialog(app: ElectronApplication, picked: string): Promise<void> {
  await app.evaluate((main, path) => {
    const host = main as unknown as { dialog: { showOpenDialog(): Promise<{ canceled: boolean; filePaths: string[] }> } };
    host.dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] });
  }, picked);
}

export async function openManualWorkspace(app: ElectronApplication, folder: string) {
  await stubOpenDialog(app, folder);
  const page = await app.firstWindow();
  const clip = page.getByRole('button', { name: 'Clip', exact: true });
  const open = page.locator('main').getByRole('button', {
    name: /^(Open folder|打开文件夹|Open project…|打开项目…|app\.desktopRead\.openFolder)$/,
  });
  const workspace = page.getByTestId('desktop-transcription-workspace');
  // Restore may replace the open button between polls. isEnabled() would wait on a removed node.
  await expect(clip.or(open).or(workspace)).toBeVisible();
  await expect
    .poll(
      async () =>
        (await workspace.isVisible()) || (await clip.isVisible()) || (await open.and(page.locator('button:enabled:not([aria-disabled=true])')).first().isVisible()),
    )
    .toBe(true);
  if (await workspace.isVisible()) {
    await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
    return page;
  }
  if (!(await clip.isVisible())) await open.first().click();
  await clip.click();
  await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
  await expect(workspace).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
  return page;
}

/** Open a project folder created by empty-state recording import (manuscript title = basename). */
export async function openImportedPracticeWorkspace(
  app: ElectronApplication,
  folder: string,
  manuscriptName: string,
): Promise<Page> {
  await stubOpenDialog(app, folder);
  const page = await app.firstWindow();
  const manuscript = page.getByRole('button', { name: manuscriptName, exact: true });
  const open = page.locator('main').getByRole('button', {
    name: /^(Open folder|打开文件夹|Open project…|打开项目…|app\.desktopRead\.openFolder)$/,
  });
  const workspace = page.getByTestId('desktop-transcription-workspace');
  await expect(manuscript.or(open).or(workspace)).toBeVisible();
  await expect
    .poll(
      async () =>
        (await workspace.isVisible()) ||
        (await manuscript.isVisible()) ||
        (await open.and(page.locator('button:enabled:not([aria-disabled=true])')).first().isVisible()),
    )
    .toBe(true);
  if (await workspace.isVisible()) {
    await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
    return page;
  }
  if (!(await manuscript.isVisible())) await open.first().click();
  await manuscript.click();
  await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
  await expect(workspace).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
  return page;
}

export function writeSilenceWav(path: string, seconds = 2): void {
  const sampleRate = 8000;
  const dataSize = seconds * sampleRate * 2;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataSize, 40);
  writeFileSync(path, wav);
}
