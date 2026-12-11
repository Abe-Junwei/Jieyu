import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import type { AssetSnapshot } from '../../src/db/desktop/projectAssets';
import {
  chosenSessionId,
  desktopCall,
  launch,
  rememberChosenSession,
  restoreStartupSession,
  stubFolderDialog,
} from './project-flow.fixtures';

test('installed video previews retain the silent tail and report an unsupported codec', async () => {
  test.skip(!process.env.JIEYU_PACKAGED_APP, 'requires a packaged desktop app');
  const generator = process.env.JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH;
  if (!generator) throw new Error('Provide a fixture generator with libx264 and FFV1 encoders.');
  test.setTimeout(90_000);
  const root = mkdtempSync(join(tmpdir(), 'jieyu-release-media-test-'));
  const project = join(root, 'project');
  const profile = join(root, 'profile');
  cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, project, { recursive: true });
  rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
  // Only the fixture process may see the external generator's runtime directory.
  // The installed app must still run with the decoder-free parent environment.
  const pathKey = Object.keys(process.env).find((key) => key.toLowerCase() === 'path') ?? 'PATH';
  const generatorEnv = {
    ...process.env,
    [pathKey]: [dirname(generator), process.env[pathKey]].filter(Boolean).join(delimiter),
  };
  const generate = (args: string[]) => {
    try {
      execFileSync(generator, ['-nostdin', '-v', 'error', ...args], {
        timeout: 30_000,
        env: generatorEnv,
        windowsHide: true,
      });
    } catch (error) {
      const failure = error as NodeJS.ErrnoException & { status?: number | null; signal?: string };
      throw new Error(
        `Fixture FFmpeg failed: status=${failure.status}, code=${failure.code}, signal=${failure.signal}: ${failure.message}`,
        { cause: error },
      );
    }
  };
  generate([
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=160x90:rate=2:duration=1800',
    '-f',
    'lavfi',
    '-i',
    'sine=frequency=440:duration=1.25',
    '-c:v',
    'libx264',
    '-preset',
    'ultrafast',
    '-g',
    '20',
    '-c:a',
    'aac',
    '-movflags',
    '+faststart',
    join(root, 'long-silent-tail.mp4'),
  ]);
  generate([
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=96x64:rate=5:duration=2',
    '-c:v',
    'ffv1',
    '-an',
    join(root, 'unsupported-codec.mov'),
  ]);
  let app = await launch('release-media-proof', profile, undefined, undefined, 'zh-CN');
  try {
    await stubFolderDialog(app, project);
    await rememberChosenSession(app);
    let page = await app.firstWindow();
    await page
      .locator('main')
      .getByRole('button', { name: /^(Open project…|Open folder|打开项目…|打开文件夹)$/ })
      .click();
    let sessionId = await chosenSessionId(app);
    const snapshots: AssetSnapshot[] = [];
    for (const file of ['long-silent-tail.mp4', 'unsupported-codec.mov']) {
      await stubFolderDialog(app, join(root, file));
      snapshots.push(
        await page.evaluate(
          async ({ sessionId, file }) => {
            const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
              .jieyuDesktop;
            const candidate = await host.chooseProjectAsset(sessionId);
            if ('cancelled' in candidate) throw new Error('fixture cancelled');
            return (await host.desktopCall(sessionId, 'assets.import', {
              candidateId: candidate.candidateId,
              operationId: crypto.randomUUID(),
              choice: { kind: 'new', information: { displayName: file } },
              association: null,
            })) as AssetSnapshot;
          },
          { sessionId, file },
        ),
      );
    }
    expect(snapshots[0]!.asset.media_qualification_status).toBe('ready');
    expect(snapshots[1]!.asset.media_qualification_status).toBe('no-audio');
    const id = snapshots[0]!.asset.media_id!;
    expect(
      (
        await desktopCall<{ id: string; duration: number }[]>(page, sessionId, 'media.list', {})
      ).find((row) => row.id === id)?.duration,
    ).toBe(1800);
    await app.close();
    app = await launch('release-media-reopen', profile, undefined, undefined, 'zh-CN');
    page = await app.firstWindow();
    sessionId = await restoreStartupSession(page);
    for (const snapshot of snapshots)
      expect(
        await desktopCall(page, sessionId, 'assets.get', { assetId: snapshot.asset.id }),
      ).toEqual(snapshot);
    await page.getByRole('tab', { name: /^(Project materials|项目资料)$/, exact: true }).click();
    const openPreview = async (file: string) => {
      await page.getByRole('button', { name: file, exact: true }).click();
      return page.getByRole('dialog').last();
    };
    let dialog = await openPreview('long-silent-tail.mp4');
    const media = dialog.locator('video');
    await expect(media).toBeVisible();
    await expect.poll(() => media.evaluate((video: HTMLVideoElement) => video.duration)).toBe(1800);
    const played = await media.evaluate(async (video: HTMLVideoElement) => {
      video.muted = true;
      video.currentTime = 1798;
      await video.play();
      await new Promise((resolve) => setTimeout(resolve, 240));
      video.pause();
      return { position: video.currentTime, width: video.videoWidth, height: video.videoHeight };
    });
    expect(played.position).toBeGreaterThan(1798);
    expect(played).toMatchObject({ width: 160, height: 90 });
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    dialog = await openPreview('unsupported-codec.mov');
    const codec = await dialog.locator('video').evaluate(async (video: HTMLVideoElement) => {
      if (!video.error && video.readyState === 0)
        await new Promise((resolve) => {
          video.addEventListener('error', resolve, { once: true });
          video.addEventListener('loadedmetadata', resolve, { once: true });
        });
      return { error: video.error?.code, width: video.videoWidth };
    });
    expect(codec.error).toBeTruthy();
    expect(codec.width).toBe(0);
    await expect(dialog.locator('.dashboard-info-name')).toContainText(/无法|失败|不支持/);
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
