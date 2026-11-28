import {
  launchManualApp as launch,
  openImportedPracticeWorkspace,
  openManualWorkspace,
  stubOpenDialog,
  writeSilenceWav,
} from './manual-support';
import { test, expect, type ElectronApplication } from '@playwright/test';
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';

test('manual: help opens topic anchors in the app theme', async () => {
  const app = await launch();
  try {
    const main = await app.firstWindow();
    await main.evaluate(() => {
      document.documentElement.dataset.theme = 'dark';
    });
    const opened = app.waitForEvent('window');
    await main.evaluate(() =>
      (
        globalThis as unknown as {
          jieyuDesktop: { openHelp(t: string, theme: string): Promise<void> };
        }
      ).jieyuDesktop.openHelp('save-unknown', 'dark'),
    );
    const help = await opened;
    await help.waitForURL(/save-recovery\.html\?theme=dark#outcome-unknown$/);
    await expect(help.locator('html')).toHaveClass(/dark/);
    await expect(help.locator('#outcome-unknown')).toBeVisible();
    await expect(help.locator('.VPSwitchAppearance')).toHaveCount(0);
    await main.evaluate(() =>
      (
        globalThis as unknown as {
          jieyuDesktop: { openHelp(t: string, theme: string): Promise<void> };
        }
      ).jieyuDesktop.openHelp('home', 'light'),
    );
    await expect(help.locator('html')).not.toHaveClass(/dark/);
  } finally {
    await app.close();
  }
});

test('manual: empty workspace links to the quick start anchor', async () => {
  const app = await launch();
  try {
    const page = await app.firstWindow();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-no-audio')).toBeVisible();
    const opened = app.waitForEvent('window');
    await page.getByRole('button', { name: 'View quick start (Chinese)', exact: true }).click();
    const help = await opened;
    await help.waitForURL(/getting-started\.html\?theme=(light|dark)#import$/);
    await expect(help.locator('#import')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('manual: isolated offline help supports search, anchors and window reuse', async () => {
  const app = await launch();
  try {
    const main = await app.firstWindow();
    const originalUrl = main.url();
    await main.evaluate(() => {
      document.documentElement.dataset.manualMarker = 'keep-main';
    });
    const opened = app.waitForEvent('window');
    await main.getByRole('button', { name: 'User guide (Chinese)', exact: true }).click();
    let help = await opened;
    const errors: string[] = [];
    help.on('pageerror', (error) => errors.push(error.message));
    await help.waitForURL(/^jieyu-help:\/\/local\/\?theme=(light|dark)$/);
    await expect(help.locator('h1')).toBeVisible();
    await expect
      .poll(() =>
        help.evaluate(() => typeof (globalThis as { jieyuDesktop?: unknown }).jieyuDesktop),
      )
      .toBe('undefined');
    expect(await help.evaluate(() => typeof (globalThis as { require?: unknown }).require)).toBe(
      'undefined',
    );
    const security = await app.evaluate((main) => {
      const host = main as unknown as {
        BrowserWindow: {
          getAllWindows(): {
            webContents: {
              getURL(): string;
              getLastWebPreferences(): {
                sandbox?: boolean;
                contextIsolation?: boolean;
                nodeIntegration?: boolean;
                preload?: string;
              };
            };
          }[];
        };
      };
      const window = host.BrowserWindow.getAllWindows().find((w) =>
        w.webContents.getURL().startsWith('jieyu-help:'),
      )!;
      const prefs = window.webContents.getLastWebPreferences();
      return {
        sandbox: prefs.sandbox,
        contextIsolation: prefs.contextIsolation,
        nodeIntegration: prefs.nodeIntegration,
        preload: prefs.preload,
      };
    });
    expect(security).toMatchObject({
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    });
    expect(security.preload).toBeFalsy();
    const offline = await help.evaluate(async () => {
      const response = await fetch('/save-recovery.html');
      let externalBlocked = false;
      try {
        await fetch('https://example.com/');
      } catch {
        externalBlocked = true;
      }
      return {
        status: response.status,
        csp: response.headers.get('content-security-policy'),
        externalBlocked,
        missing: (await fetch('/missing.html')).status,
      };
    });
    expect(offline.status).toBe(200);
    expect(offline.missing).toBe(404);
    expect(offline.externalBlocked).toBe(true);
    expect(offline.csp).not.toContain('unsafe-eval');
    // desktop-selector-locale: zh-CN guide content is intentionally Chinese even in the English application.
    await help.getByRole('button', { name: '搜索使用说明' }).click();
    await help.locator('#localsearch-input').fill('保存');
    await expect(help.locator('.VPLocalSearchBox .results')).toContainText('保存正文与恢复草稿');
    await help.locator('#localsearch-input').fill('快速');
    // desktop-selector-locale: the published Chinese quick-start article is searchable offline.
    await expect(help.locator('.VPLocalSearchBox .results')).toContainText('快速开始');
    await help.locator('#localsearch-input').fill('恢复');
    await expect(help.locator('.VPLocalSearchBox .results')).toContainText('保存');
    // Article-body index only: sidebar chrome titles must not appear as search hits.
    await expect(help.locator('.VPLocalSearchBox .results')).not.toContainText('开始使用');
    await help.locator('#localsearch-input').fill('句段');
    await expect(help.locator('.VPLocalSearchBox .results')).toContainText('句段');
    await help.keyboard.press('Escape');
    await help.goto('jieyu-help://local/getting-started.html#play-edit');
    // desktop-selector-locale: Chinese guide heading under the English application shell.
    await expect(help.locator('.vp-doc h1')).toHaveText('快速开始');
    await expect(help.locator('#play-edit')).toBeVisible();
    await help.goto('jieyu-help://local/save-recovery.html#outcome-unknown');
    await expect(help.locator('#outcome-unknown')).toBeVisible();
    await help.reload();
    await expect(help.locator('#outcome-unknown')).toBeVisible();
    const helpOwnerBindings = async () =>
      app.evaluate(() => {
        const count = (globalThis as { __jieyuHelpOwnerDestroyedBindings?: () => number })
          .__jieyuHelpOwnerDestroyedBindings;
        return typeof count === 'function' ? count() : -1;
      });
    // desktop-selector-locale: desktop help chrome is Chinese even under the English app shell.
    await expect(help.getByRole('button', { name: '返回解语', exact: true })).toBeVisible();
    expect(await helpOwnerBindings()).toBe(1);
    const firstClose = help.waitForEvent('close');
    // desktop-selector-locale: desktop help chrome is Chinese even under the English app shell.
    await help.getByRole('button', { name: '返回解语', exact: true }).click();
    await firstClose;
    await expect.poll(() => app.windows().length).toBe(1);
    await expect.poll(() => helpOwnerBindings()).toBe(0);
    await app.evaluate((host) => {
      const electron = host as unknown as {
        BrowserWindow: {
          prototype: {
            show: (...args: unknown[]) => unknown;
            focus: (...args: unknown[]) => unknown;
          };
        };
      };
      const counts = { show: 0, focus: 0 };
      const proto = electron.BrowserWindow.prototype;
      const originalShow = proto.show;
      const originalFocus = proto.focus;
      proto.show = function (...args: unknown[]) {
        counts.show += 1;
        return originalShow.apply(this, args);
      };
      proto.focus = function (...args: unknown[]) {
        counts.focus += 1;
        return originalFocus.apply(this, args);
      };
      (
        globalThis as { __jieyuShowFocusCounts?: { show: number; focus: number } }
      ).__jieyuShowFocusCounts = counts;
    });
    for (let i = 0; i < 12; i += 1) {
      const again = app.waitForEvent('window');
      await main.getByRole('button', { name: 'User guide (Chinese)', exact: true }).click();
      const next = await again;
      // desktop-selector-locale: desktop help chrome is Chinese even under the English app shell.
      await expect(next.getByRole('button', { name: '返回解语', exact: true })).toBeVisible();
      await expect.poll(() => helpOwnerBindings()).toBe(1);
      const closed = next.waitForEvent('close');
      // desktop-selector-locale: desktop help chrome is Chinese even under the English app shell.
      await next.getByRole('button', { name: '返回解语', exact: true }).click();
      await closed;
      await expect.poll(() => helpOwnerBindings()).toBe(0);
    }
    const showFocusCounts = await app.evaluate(
      () =>
        (globalThis as { __jieyuShowFocusCounts?: { show: number; focus: number } })
          .__jieyuShowFocusCounts ?? { show: -1, focus: -1 },
    );
    if (process.env.JIEYU_DESKTOP_HIDE_WINDOW === '1') {
      expect(showFocusCounts).toEqual({ show: 0, focus: 0 });
    } else {
      expect(showFocusCounts.show).toBeGreaterThan(0);
      expect(showFocusCounts.focus).toBeGreaterThan(0);
    }
    expect(main.url()).toBe(originalUrl);
    expect(await main.locator('html').getAttribute('data-manual-marker')).toBe('keep-main');
    const reopened = app.waitForEvent('window');
    await main.getByRole('button', { name: 'User guide (Chinese)', exact: true }).click();
    help = await reopened;
    await expect(help.locator('h1')).toBeVisible();
    await expect.poll(() => app.windows().length).toBe(2);
    expect(main.url()).toBe(originalUrl);
    expect(await main.locator('html').getAttribute('data-manual-marker')).toBe('keep-main');
    const rejected = await main.evaluate(async () => {
      const host = (
        globalThis as unknown as { jieyuDesktop: { openHelp(topic: string): Promise<void> } }
      ).jieyuDesktop;
      try {
        await host.openHelp('../project');
        return false;
      } catch {
        return true;
      }
    });
    expect(rejected).toBe(true);
    await help.close();
    await expect.poll(() => app.windows().length).toBe(1);
    await expect.poll(() => helpOwnerBindings()).toBe(0);
    expect(await main.locator('html').getAttribute('data-manual-marker')).toBe('keep-main');
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('manual: opening and closing help preserves the current text draft', async () => {
  const source = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  if (!source) throw new Error('Run through test:e2e:desktop-project');
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-manual-draft-'));
  cpSync(source, folder, { recursive: true });
  rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch();
  try {
    await app.evaluate((main, picked) => {
      const host = main as unknown as {
        dialog: { showOpenDialog(): Promise<{ canceled: boolean; filePaths: string[] }> };
      };
      host.dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
    }, folder);
    const main = await app.firstWindow();
    await main
      .getByRole('button', { name: /^(Open folder|打开文件夹|app\.desktopRead\.openFolder)$/ })
      .click();
    await main.getByRole('button', { name: 'Clip', exact: true }).click();
    await main
      .getByRole('button', { name: /^0\.0–/ })
      .first()
      .click();
    const text = main.getByRole('textbox', { name: /^(Text|正文|app\.desktopRead\.text)$/ });
    await expect(text).not.toHaveValue('');
    await text.fill('manual draft remains in the editor');
    const opened = app.waitForEvent('window');
    await main.getByRole('button', { name: 'User guide (Chinese)', exact: true }).click();
    const help = await opened;
    await expect(help.locator('h1')).toBeVisible();
    await help.reload();
    await help.close();
    await expect(text).toHaveValue('manual draft remains in the editor');
    // Save the scratch project's draft before teardown; quitting is covered by project-flow.
    await main
      .getByRole('button', { name: /^(Save text|保存正文|app\.desktopRead\.saveText)$/ })
      .click();
  } finally {
    await app.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

for (const { locale, title } of [
  { locale: 'en-US', title: 'manual: saved text is read back after closing and reopening (en-US)' },
  { locale: 'zh-CN', title: 'manual: saved text is read back after closing and reopening (zh-CN)' },
] as const) {
  test(title, async ({}, info) => {
    const source = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!source) throw new Error('Run through test:e2e:desktop-project');
    const folder = mkdtempSync(join(tmpdir(), 'jieyu-manual-readback-'));
    cpSync(source, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
    const body = 'Synthetic manual example: the river is quiet.';
    const textLabel = /^(Text|正文|app\.desktopRead\.text)$/;
    const saveLabel = /^(Save text|保存正文|app\.desktopRead\.saveText)$/;
    const openProject = async (app: ElectronApplication) => {
      await app.evaluate((main, picked) => {
        const host = main as unknown as {
          dialog: { showOpenDialog(): Promise<{ canceled: boolean; filePaths: string[] }> };
        };
        host.dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [picked] });
      }, folder);
      const page = await app.firstWindow();
      await page
        .getByRole('button', { name: /^(Open folder|打开文件夹|app\.desktopRead\.openFolder)$/ })
        .click();
      await page.getByRole('button', { name: 'Clip', exact: true }).click();
      await page
        .getByRole('button', { name: /^0\.0–/ })
        .first()
        .click();
      return page;
    };
    const app = await launch(locale);
    let closed = false;
    try {
      const page = await openProject(app);
      await expect(page.getByRole('textbox', { name: textLabel })).not.toHaveValue('');
      await page.getByRole('textbox', { name: textLabel }).fill(body);
      // desktop-selector-locale: verify the actual translated control, not only launch locale.
      await expect(page.getByRole('button', { name: saveLabel })).toHaveText(
        locale === 'zh-CN' ? '保存正文' : 'Save text',
      );
      await page.getByRole('button', { name: saveLabel }).click();
      // The list reads the persisted model, not the editor's local draft.
      await expect(page.getByRole('button', { name: /^0\.0–/ }).first()).toContainText(body);
      const gone = page.waitForEvent('close');
      await page.close();
      await gone;
      await app.close();
      closed = true;
      const again = await launch(locale);
      try {
        const reopened = await openProject(again);
        await expect(reopened.getByRole('textbox', { name: textLabel })).toHaveValue(body);
        await expect(reopened.getByRole('button', { name: /^0\.0–/ }).first()).toContainText(body);
        // Candidate only: internal read-page evidence is not a published product illustration.
        const candidate = info.outputPath('save-reopen-candidate.png');
        await reopened.getByRole('textbox', { name: textLabel }).scrollIntoViewIfNeeded();
        await reopened.screenshot({ path: candidate, animations: 'disabled' });
        const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
        const git = (...args: string[]) => execFileSync('git', args, { encoding: 'utf8' }).trim();
        const evidence = {
          schema: 1,
          articleId: 'save-recovery',
          scenarioId: `save-explicit-close-reopen-${locale.toLowerCase()}`,
          status: 'candidate',
          surface: 'internal-desktop-project-read',
          fixture: 'projectFlowSeed-synthetic',
          locale,
          platform: process.platform,
          capture: await reopened.evaluate(() => ({
            viewport: { width: innerWidth, height: innerHeight },
            scale: devicePixelRatio,
            themeAttribute: document.documentElement.getAttribute('data-theme'),
            background: getComputedStyle(document.body).backgroundColor,
            language: navigator.language,
          })),
          runtime: await again.evaluate(() => ({
            electron: process.versions.electron,
            chrome: process.versions.chrome,
            node: process.versions.node,
          })),
          sourceRevision: git('rev-parse', 'HEAD'),
          dirty: git('status', '--porcelain') !== '',
          mainBundleSha256: sha256(readFileSync('electron/dist/main.js')),
          preloadBundleSha256: sha256(readFileSync('electron/dist/preload.cjs')),
          screenshotSha256: sha256(readFileSync(candidate)),
          outcome:
            'Saved through UI, closed the window, reopened the same project in a fresh process and read identical text.',
          promotion:
            'Not approved for publication; internal verification surface and working tree capture.',
        };
        writeFileSync(
          info.outputPath('save-reopen-candidate.json'),
          JSON.stringify(evidence, null, 2) + '\n',
        );
      } finally {
        await again.close();
      }
    } finally {
      if (!closed) await app.close();
      rmSync(folder, { recursive: true, force: true });
    }
  });
}

test('manual: transcription inline editing saves and reads back in the real workspace', async ({}, info) => {
  const source = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  if (!source) throw new Error('Run through test:e2e:desktop-project');
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-manual-workspace-'));
  cpSync(source, folder, { recursive: true });
  rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
  const body = 'mavo'; // Synthetic practice text, not field material.
  const app = await launch('zh-CN');
  let closed = false;
  try {
    const page = await openManualWorkspace(app, folder);
    const playback = page.getByTestId('desktop-playback-bar');
    await playback.getByRole('button', { name: /^(Play|播放)$/ }).click();
    await expect
      .poll(() =>
        page.locator('audio').evaluate((element) => (element as HTMLAudioElement).currentTime),
      )
      .toBeGreaterThan(0);
    await playback.getByRole('button', { name: /^(Pause|暂停)$/ }).click();
    await expect
      .poll(() => page.locator('audio').evaluate((element) => (element as HTMLAudioElement).paused))
      .toBe(true);
    const id = await page
      .locator('.timeline-annotation[title="two"]')
      .first()
      .getAttribute('data-unit-id');
    expect(id).toBeTruthy();
    const card = page.locator(`.timeline-annotation[data-unit-id="${id}"]`).first();
    await card.click();
    await card.click();
    const input = card.locator('.timeline-annotation-input');
    await input.fill(body);
    // Let the real idle-save trigger complete while focus remains in the editor.
    await expect(card).toHaveAttribute('title', body);
    const opened = app.waitForEvent('window');
    // desktop-selector-locale: the actual application is launched in zh-CN.
    await page.getByRole('button', { name: '使用说明', exact: true }).click();
    const help = await opened;
    await expect(help.locator('h1')).toBeVisible();
    await help.close();
    await expect(input).toHaveValue(body);
    await page.close();
    await app.close();
    closed = true;
    const again = await launch('zh-CN');
    try {
      const reopened = await openManualWorkspace(again, folder);
      const restored = reopened.locator(`.timeline-annotation[data-unit-id="${id}"]`).first();
      await expect(restored).toHaveAttribute('title', body);
      await restored.click();
      await restored.click();
      await expect(restored.locator('.timeline-annotation-input')).toHaveValue(body);
      await reopened.evaluate(() => document.fonts.ready);
      await again.evaluate((main) => {
        const host = main as unknown as {
          BrowserWindow: {
            getAllWindows(): { setContentSize(width: number, height: number): void }[];
          };
        };
        host.BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 960);
      });
      const image = info.outputPath('save-reopen-candidate.png');
      const workspace = await reopened.getByTestId('desktop-transcription-workspace').boundingBox();
      const segment = await restored.boundingBox();
      if (!workspace || !segment) throw new Error('Workspace capture bounds missing');
      const clip = {
        ...workspace,
        height: Math.min(workspace.height, segment.y + segment.height - workspace.y + 24),
      };
      await reopened.screenshot({ path: image, clip, animations: 'disabled', scale: 'css' });
      const sha256 = (file: string) =>
        createHash('sha256').update(readFileSync(file)).digest('hex');
      writeFileSync(
        info.outputPath('save-reopen-candidate.json'),
        JSON.stringify(
          {
            schema: 1,
            articleId: 'save-recovery',
            scenarioId: 'transcription-inline-save-reopen',
            status: 'candidate',
            surface: 'desktop-transcription-workspace',
            fixture: 'projectFlowSeed-synthetic',
            clip,
            locale: 'zh-CN',
            platform: process.platform,
            sourceRevision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
            dirty:
              execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim() !== '',
            mainBundleSha256: sha256('electron/dist/main.js'),
            screenshotSha256: sha256(image),
            capture: await reopened.evaluate(() => ({
              width: innerWidth,
              height: innerHeight,
              scale: devicePixelRatio,
              language: navigator.language,
            })),
            outcome:
              'Playback/pause, inline idle save, help round trip, close and fresh-process UI readback passed.',
            promotion:
              'Requires clean-revision capture and illustration review before publication.',
          },
          null,
          2,
        ) + '\n',
      );
    } finally {
      await again.close();
    }
  } finally {
    if (!closed) await app.close();
    rmSync(folder, { recursive: true, force: true });
  }
});

test('manual: from-empty import creates a practice project you can edit and reopen', async ({}, info) => {
  const stamp = `jieyu-manual-practice-${Date.now()}`;
  const wavPath = join(tmpdir(), `${stamp}.wav`);
  const projectFolder = join(homedir(), 'Documents', '解语', stamp);
  writeSilenceWav(wavPath, 2);
  const body = 'practice'; // Synthetic short token, not field material.
  const app = await launch('zh-CN');
  let closed = false;
  let unitId = '';
  try {
    await stubOpenDialog(app, wavPath);
    const page = await app.firstWindow();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await page.getByRole('button', { name: /^(Import recording…|导入录音…)$/ }).click();
    await expect(page.getByTestId('desktop-no-layers')).toBeVisible();
    await page.getByRole('button', { name: /^(新建转写层|New transcription layer)$/ }).click();
    await expect(page.getByTestId('desktop-no-layers')).toHaveCount(0);
    const wave = page.getByTestId('desktop-waveform');
    await expect.poll(async () => (await wave.boundingBox())?.width ?? 0).toBeGreaterThan(100);
    await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
    const waveBox = await wave.boundingBox();
    if (waveBox === null) throw new Error('waveform missing');
    const y = waveBox.y + 10;
    await page.mouse.move(waveBox.x + waveBox.width * 0.2, y);
    await page.mouse.down();
    await page.mouse.move(waveBox.x + waveBox.width * 0.35, y, { steps: 6 });
    await page.mouse.move(waveBox.x + waveBox.width * 0.55, y, { steps: 6 });
    await page.mouse.up();
    const card = page.locator('.timeline-annotation').first();
    await expect(card).toBeVisible();
    unitId = (await card.getAttribute('data-unit-id')) ?? '';
    expect(unitId.length).toBeGreaterThan(0);
    const playback = page.getByTestId('desktop-playback-bar');
    await playback.getByRole('button', { name: /^(Play|播放)$/ }).click();
    await expect
      .poll(() =>
        page.locator('audio').evaluate((element) => (element as HTMLAudioElement).currentTime),
      )
      .toBeGreaterThan(0);
    await playback.getByRole('button', { name: /^(Pause|暂停)$/ }).click();
    await expect
      .poll(() => page.locator('audio').evaluate((element) => (element as HTMLAudioElement).paused))
      .toBe(true);
    await card.click();
    await card.click();
    const input = card.locator('.timeline-annotation-input');
    await input.fill(body);
    await expect(card).toHaveAttribute('title', body);
    await page.close();
    await app.close();
    closed = true;
    const again = await launch('zh-CN');
    try {
      const reopened = await openImportedPracticeWorkspace(again, projectFolder, stamp);
      const restored = reopened.locator(`.timeline-annotation[data-unit-id="${unitId}"]`).first();
      await expect(restored).toHaveAttribute('title', body);
      await restored.click();
      await restored.click();
      await expect(restored.locator('.timeline-annotation-input')).toHaveValue(body);
      await reopened.evaluate(() => document.fonts.ready);
      await again.evaluate((main) => {
        const host = main as unknown as {
          BrowserWindow: {
            getAllWindows(): { setContentSize(width: number, height: number): void }[];
          };
        };
        host.BrowserWindow.getAllWindows()[0]?.setContentSize(1440, 960);
      });
      const image = info.outputPath('from-empty-practice-candidate.png');
      const workspace = await reopened.getByTestId('desktop-transcription-workspace').boundingBox();
      const segment = await restored.boundingBox();
      if (!workspace || !segment) throw new Error('Workspace capture bounds missing');
      const clip = {
        ...workspace,
        height: Math.min(workspace.height, segment.y + segment.height - workspace.y + 24),
      };
      await reopened.screenshot({ path: image, clip, animations: 'disabled', scale: 'css' });
      const sha256 = (file: string) =>
        createHash('sha256').update(readFileSync(file)).digest('hex');
      writeFileSync(
        info.outputPath('from-empty-practice-candidate.json'),
        JSON.stringify(
          {
            schema: 1,
            articleId: 'getting-started',
            scenarioId: 'from-empty-practice-import-reopen',
            status: 'candidate',
            surface: 'desktop-transcription-workspace',
            fixture: 'silence-wav-import',
            clip,
            locale: 'zh-CN',
            theme: 'light',
            platform: process.platform,
            sourceRevision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
            dirty:
              execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim() !== '',
            mainBundleSha256: sha256('electron/dist/main.js'),
            screenshotSha256: sha256(image),
            capture: await reopened.evaluate(() => ({
              width: innerWidth,
              height: innerHeight,
              scale: devicePixelRatio,
              language: navigator.language,
            })),
            viewport: { width: 1440, height: 960 },
            outcome:
              'Empty import, new layer, wave drag create, play/pause, idle save, close and fresh-process UI readback passed.',
            promotion:
              'Requires clean-revision capture, ADR-0145 review, screenshots.manifest entry, and Markdown cite before publication.',
          },
          null,
          2,
        ) + '\n',
      );
    } finally {
      await again.close();
    }
  } finally {
    if (!closed) await app.close();
    rmSync(wavPath, { force: true });
    rmSync(projectFolder, { recursive: true, force: true });
  }
});
