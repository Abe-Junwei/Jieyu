import { checkControlEdges } from './control-edges';
import {
  importManuscriptMedia,
  openLegacyReadHarness,
  prepareManuscriptForm,
  transcriptionMedia,
} from './project-flow.fixtures';
import { completeProjectCreation } from './configured-creation.fixtures';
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
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type HelpHost = {
  openHelp(t: string, theme: string, bounds: object): Promise<void>;
};
const HELP_BOUNDS = { x: 120, y: 0, width: 800, height: 560 };

/** Playwright lists embedded views as pages, so count real windows in the main process. */
const browserWindowCount = (app: ElectronApplication) =>
  app.evaluate(
    (host) =>
      (
        host as unknown as { BrowserWindow: { getAllWindows(): unknown[] } }
      ).BrowserWindow.getAllWindows().length,
  );

/** The guide is an embedded view of the main window, not a separate window. */
async function helpPage(app: ElectronApplication) {
  const find = () =>
    app
      .context()
      .pages()
      .find((page) => page.url().startsWith('jieyu-help:'));
  await expect.poll(() => find() !== undefined).toBe(true);
  return find()!;
}

test('manual: help opens topic anchors in the app theme', async () => {
  const app = await launch();
  try {
    const main = await app.firstWindow();
    await main.evaluate(() => {
      document.documentElement.dataset.theme = 'dark';
    });
    await main.evaluate(
      (bounds) =>
        (globalThis as unknown as { jieyuDesktop: HelpHost }).jieyuDesktop.openHelp(
          'save-unknown',
          'dark',
          bounds,
        ),
      HELP_BOUNDS,
    );
    const help = await helpPage(app);
    await help.waitForURL(/save-recovery\.html\?theme=dark(?:&[^#]*)?#outcome-unknown$/);
    await expect(help.locator('html')).toHaveClass(/dark/);
    await expect(help.locator('#outcome-unknown')).toBeVisible();
    await expect(help.locator('.VPSwitchAppearance')).toHaveCount(0);
    await main.evaluate(
      (bounds) =>
        (globalThis as unknown as { jieyuDesktop: HelpHost }).jieyuDesktop.openHelp(
          'home',
          'light',
          bounds,
        ),
      HELP_BOUNDS,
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
    await page.getByRole('button', { name: 'View quick start (Chinese)', exact: true }).click();
    const help = await helpPage(app);
    await help.waitForURL(/getting-started\.html\?theme=(light|dark)(?:&[^#]*)?#import$/);
    await expect(help.locator('#import')).toBeVisible();
  } finally {
    await app.close();
  }
});

test('manual: guide is embedded in the main window, keeps the left rail and returns to the same screen', async () => {
  const app = await launch();
  try {
    const main = await app.firstWindow();
    await expect.poll(() => new URL(main.url()).pathname).toBe('/');
    const originalUrl = main.url();
    const closedListeners = () => app.evaluate((electron) =>
      (electron as unknown as { BrowserWindow: { getAllWindows(): { listenerCount(event: string): number }[] } })
        .BrowserWindow.getAllWindows()[0]!.listenerCount('closed'));
    const initialClosedListeners = await closedListeners();
    await main.evaluate(() => {
      document.documentElement.dataset.manualMarker = 'keep-main';
    });
    const rail = main.getByRole('complementary', { name: /./ }).first();
    await main.getByRole('button', { name: 'User guide (Chinese)', exact: true }).click();
    const help = await helpPage(app);
    const errors: string[] = [];
    help.on('pageerror', (error) => errors.push(error.message));
    await help.waitForURL(/^jieyu-help:\/\/local\/\?theme=(light|dark)(?:&.*)?$/);
    await expect(help.locator('h1')).toBeVisible();
    expect(await browserWindowCount(app)).toBe(1);
    await expect(rail).toBeVisible();
    await expect(main.getByRole('link', { name: /^(Transcription|转写)$/ })).toBeVisible();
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
            contentView: {
              children: {
                getBounds(): { x: number; width: number };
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
          }[];
        };
      };
      const view = host.BrowserWindow.getAllWindows()[0]!.contentView.children.find((child) =>
        child.webContents.getURL().startsWith('jieyu-help:'),
      )!;
      const prefs = view.webContents.getLastWebPreferences();
      return {
        sandbox: prefs.sandbox,
        contextIsolation: prefs.contextIsolation,
        nodeIntegration: prefs.nodeIntegration,
        preload: prefs.preload,
        left: view.getBounds().x,
      };
    });
    expect(security).toMatchObject({
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    });
    expect(security.preload).toBeFalsy();
    // The guide must start to the right of the left rail.
    const railBox = await rail.boundingBox();
    expect(security.left).toBeGreaterThanOrEqual(
      Math.floor((railBox?.x ?? 0) + (railBox?.width ?? 0)),
    );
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
    // Search lives in the sidebar for embedded help (not the hidden VitePress top bar).
    await help.locator('.jieyu-sidebar-search .DocSearch-Button').click();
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
    const helpViews = () =>
      app.evaluate(
        (host) =>
          (
            host as unknown as {
              BrowserWindow: {
                getAllWindows(): {
                  contentView: { children: { webContents: { getURL(): string } }[] };
                }[];
              };
            }
          ).BrowserWindow.getAllWindows()
            .flatMap((w) => w.contentView.children)
            .filter((child) => child.webContents.getURL().startsWith('jieyu-help:')).length,
      );
    // The guide's own return button closes the embedded view; the app is untouched.
    // desktop-selector-locale: desktop help chrome is Chinese even under the English app shell.
    // Closing destroys the help view; don't wait for navigation.
    // desktop-selector-locale: embedded help chrome is Chinese under the English shell.
    await help
      .getByRole('button', { name: '关闭使用说明', exact: true })
      .click({ noWaitAfter: true })
      // Closing removes the help WebContentsView under the click; ignore that teardown race.
      .catch((error: Error) => {
        if (!/has been closed|Target closed|Target page/i.test(error.message)) throw error;
      });
    await expect.poll(helpViews).toBe(0);
    expect(await browserWindowCount(app)).toBe(1);
    expect(main.url()).toBe(originalUrl);
    expect(await main.locator('html').getAttribute('data-manual-marker')).toBe('keep-main');
    // Re-opening repeatedly never leaves extra views or windows behind.
    for (let i = 0; i < 12; i += 1) {
      await main.getByRole('button', { name: 'User guide (Chinese)', exact: true }).click();
      await expect.poll(helpViews).toBe(1);
      await main.getByRole('button', { name: 'User guide (Chinese)', exact: true }).click();
      await expect.poll(helpViews).toBe(0);
    }
    expect(await browserWindowCount(app)).toBe(1);
    expect(await closedListeners()).toBe(initialClosedListeners);
    // Choosing a left-rail destination leaves the guide and goes there.
    await main.getByRole('button', { name: 'User guide (Chinese)', exact: true }).click();
    await expect.poll(helpViews).toBe(1);
    await main.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect.poll(helpViews).toBe(0);
    await expect(main).toHaveURL(/transcription/);
    expect(errors).toEqual([]);
  } finally {
    await app.close();
  }
});

test('manual: opening and closing help returns to the unsaved text draft', async () => {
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
    await openLegacyReadHarness(main);
    await main
      .locator('main')
      .getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…|app\.desktopRead\.openFolder)$/ })
      .click();
    await main.getByRole('button', { name: 'Clip', exact: true }).click();
    await main
      .getByRole('button', { name: /^0\.0–/ })
      .first()
      .click();
    const text = main.getByRole('textbox', { name: /^(Text|正文|app\.desktopRead\.text)$/ });
    await expect(text).not.toHaveValue('');
    await text.fill('manual draft remains in the editor');
    await main.getByRole('button', { name: 'User guide (Chinese)', exact: true }).click();
    const help = await helpPage(app);
    await expect(help.locator('h1')).toBeVisible();
    await help.reload();
    // desktop-selector-locale: desktop help chrome is Chinese even under the English app shell.
    await help
      .getByRole('button', { name: '关闭使用说明', exact: true })
      .click({ noWaitAfter: true })
      .catch((error: Error) => {
        if (!/has been closed|Target closed|Target page/i.test(error.message)) throw error;
      });
    await expect(text).toBeVisible();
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
      await openLegacyReadHarness(page);
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…|app\.desktopRead\.openFolder)$/ })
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
        transcriptionMedia(page).evaluate((element) => (element as HTMLMediaElement).currentTime),
      )
      .toBeGreaterThan(0);
    await playback.getByRole('button', { name: /^(Pause|暂停)$/ }).click();
    await expect
      .poll(() =>
        transcriptionMedia(page).evaluate((element) => (element as HTMLMediaElement).paused),
      )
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
      await expect(restored.locator('.timeline-annotation-text')).toHaveText(body);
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
  writeSilenceWav(wavPath, 2);
  const body = 'practice'; // Synthetic short token, not field material.
  const app = await launch('zh-CN');
  const documents = mkdtempSync(join(tmpdir(), 'jieyu-practice-documents-'));
  await app.evaluate((main, folder) => (main as unknown as { app: { setPath(name: string, path: string): void } }).app.setPath('documents', folder), documents);
  const projectFolder = join(documents, stamp);
  let closed = false;
  let unitId = '';
  try {
    await stubOpenDialog(app, wavPath);
    const page = await app.firstWindow();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await checkControlEdges(page.getByRole('button', { name: /^(Import recording…|导入录音…)$/ }));
    await page.getByRole('button', { name: /^(Import recording…|导入录音…)$/ }).click();
    await completeProjectCreation(page, app, documents, stamp);
    await prepareManuscriptForm(page);
    const manuscriptForm=page.getByRole('dialog');
    await manuscriptForm.getByLabel(/^(Transcript name \(required\)|转写稿名称（必填）)$/).fill(stamp);
    await stubOpenDialog(app, wavPath);
    await importManuscriptMedia(page);
    await manuscriptForm.getByRole('button',{name:/^(Create transcript|创建转写稿)$/}).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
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
        transcriptionMedia(page).evaluate((element) => (element as HTMLMediaElement).currentTime),
      )
      .toBeGreaterThan(0);
    await playback.getByRole('button', { name: /^(Pause|暂停)$/ }).click();
    await expect
      .poll(() =>
        transcriptionMedia(page).evaluate((element) => (element as HTMLMediaElement).paused),
      )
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
      await expect(restored.locator('.timeline-annotation-text')).toHaveText(body);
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
    rmSync(documents, { recursive: true, force: true });
  }
});
