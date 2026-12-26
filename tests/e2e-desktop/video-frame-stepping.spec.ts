import { capturePanelThemes } from './panel-theme-capture';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import type { AssetSnapshot } from '../../src/db/desktop/projectAssets';
import { dashboardEnabled } from './desktop-flags';
import {
  chosenSessionId,
  desktopCall,
  expandContextPane,
  restoreStartupSession,
  launch,
  rememberChosenSession,
  stubFolderDialog,
} from './project-flow.fixtures';

test('video frame stepping uses actual VFR timestamps and saves both segment boundaries', async ({}, info) => {
  test.skip(
    !dashboardEnabled,
    'requires video annotation and the project home harness',
  );
  const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  const generator =
    process.env.JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH ??
    process.env.JIEYU_DESKTOP_TEST_FFMPEG_PATH;
  if (!seed || !generator) throw new Error('seed and video fixture generator are required');
  const root = mkdtempSync(join(tmpdir(), 'jieyu-verified-vfr-'));
  const folder = join(root, 'project');
  const recording = join(root, 'Uneven frames.webm');
  const userData = join(root, 'profile');
  cpSync(seed, folder, { recursive: true });
  rmSync(join(folder, '.jieyu.lock'), { force: true });
  // Present at 0, .100, .250, .450, .600, .800, 1.000, 1.250, 1.550, 1.800 s.
  execFileSync(generator, [
    '-nostdin',
    '-v',
    'error',
    '-y',
    '-f',
    'lavfi',
    '-i',
    'testsrc2=size=96x54:rate=20:duration=2',
    '-vf',
    "select='eq(n,0)+eq(n,2)+eq(n,5)+eq(n,9)+eq(n,12)+eq(n,16)+eq(n,20)+eq(n,25)+eq(n,31)+eq(n,36)'",
    '-fps_mode',
    'vfr',
    '-an',
    '-c:v',
    'libvpx',
    recording,
  ]);
  let app = await launch('video-vfr', userData);
  try {
    let page = await app.firstWindow();
    page.setDefaultTimeout(8000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await stubFolderDialog(app, folder);
    await rememberChosenSession(app);
    await page.getByText('Open project…', { exact: true }).click();
    const sessionId = await chosenSessionId(app);
    await stubFolderDialog(app, recording);
    const asset = (await page.evaluate(async (session) => {
      const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> }).jieyuDesktop;
      const candidate = await host.chooseProjectAsset(session);
      if ('cancelled' in candidate) throw new Error('cancelled');
      return host.desktopCall(session, 'assets.import', {
        candidateId: candidate.candidateId,
        operationId: crypto.randomUUID(),
        choice: { kind: 'new', information: { displayName: candidate.filename } },
        association: null,
      });
    }, sessionId)) as AssetSnapshot;
    expect(asset.asset.media_qualification_status).toBe('ready-video-only');
    const manuscript = await desktopCall<{ id: string }>(page, sessionId, 'manuscripts.create', {
      title: { und: 'Uneven frames' },
      assetId: asset.asset.id,
    });
    const layer = await desktopCall<{ id: string }>(page, sessionId, 'layers.create', {
      manuscriptId: manuscript.id,
      key: 'tx',
      name: { und: 'Video transcript' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const segment = await desktopCall<{ id: string }>(page, sessionId, 'units.create', {
      layerId: layer.id,
      startMs: 100,
      endMs: 1600,
      text: 'VFR boundaries',
    });
    await desktopCall(page, sessionId, 'units.create', {
      layerId: layer.id,
      startMs: 1700,
      endMs: 1850,
      text: 'Next segment',
    });
    await page.getByRole('link', { name: 'Transcription', exact: true }).click();
    await expandContextPane(page);
    const manuscripts = page.getByRole('button', { name: 'Transcripts', exact: true });
    if ((await manuscripts.getAttribute('aria-expanded')) === 'false') await manuscripts.click();
    await page
      .getByRole('button', { name: /^Uneven frames/ })
      .first()
      .click();
    const controls = page.getByTestId('desktop-video-frame-controls');
    const time = page.getByTestId('desktop-video-frame-time');
    const video = page.getByTestId('desktop-sync-video');
    const previous = controls.getByRole('button', { name: 'Previous frame', exact: true });
    const next = controls.getByRole('button', { name: 'Next frame', exact: true });
    const ruler = page.getByRole('slider', { name: 'Video playback position' });
    const start = controls.getByRole('button', { name: 'Set segment start', exact: true });
    const end = controls.getByRole('button', { name: 'Set segment end', exact: true });
    await expect(ruler).toBeEnabled();
    await ruler.fill('0.21');
    await expect(time).toHaveText('00:00:00.100');
    await expect(start).toBeDisabled();
    await expect(end).toBeDisabled();
    await next.click();
    await expect(time).toHaveText('00:00:00.250');
    await page.getByRole('button', { name: 'Hide video', exact: true }).click();
    await expect(controls).toBeHidden();
    await page.getByRole('button', { name: 'Show video', exact: true }).click();
    await expect(time).toHaveText('00:00:00.250');
    await next.click();
    await expect(time).toHaveText('00:00:00.450');
    await previous.click();
    await expect(time).toHaveText('00:00:00.250');
    await expect
      .poll(() => video.evaluate((node: HTMLVideoElement) => node.currentTime))
      .toBeCloseTo(0.35, 2);
    await page.locator(`[data-unit-id="${segment.id}"]`).first().click();
    // 100 ms is already the start and would collapse the interval if used as the end.
    await ruler.fill('0.21');
    await expect(time).toHaveText('00:00:00.100');
    await expect(start).toBeDisabled();
    await expect(end).toBeDisabled();
    await ruler.fill('0.03');
    await expect(time).toHaveText('00:00:00.000');
    await expect(start).toBeEnabled();
    await expect(end).toBeDisabled();
    // The last frame is after this segment and inside its same-speaker neighbor.
    await ruler.fill('1.81');
    await expect(time).toHaveText('00:00:01.800');
    await expect(start).toBeDisabled();
    await expect(end).toBeDisabled();
    await ruler.fill('0.35');
    await expect(time).toHaveText('00:00:00.250');
    await expect(start).toBeEnabled();
    await capturePanelThemes(controls, 'video-frame-edges');
    await capturePanelThemes(page.getByTestId('desktop-video-transport'), 'video-transport');
    await start.press('Enter');
    const list = (session: string) =>
      desktopCall<{ id: string; startMs: number; endMs: number; text: string }[]>(
        page,
        session,
        'units.list',
        { layerId: layer.id },
      );
    await expect.poll(async () => (await list(sessionId))[0]?.startMs).toBe(250);
    const undo = page
      .locator('.transcription-toast')
      .getByRole('button', { name: 'Undo', exact: true });
    await page.screenshot({ path: info.outputPath('video-frame-start-toast.png') });
    await undo.click();
    await expect.poll(async () => (await list(sessionId))[0]?.startMs).toBe(100);
    await start.click();
    await expect.poll(async () => (await list(sessionId))[0]?.startMs).toBe(250);
    await ruler.fill('1.38');
    await expect(time).toHaveText('00:00:01.250');
    await end.click();
    await expect.poll(async () => (await list(sessionId))[0]?.endMs).toBe(1250);
    await ruler.fill('0.03');
    await expect(time).toHaveText('00:00:00.000');
    await expect(previous).toBeDisabled();
    await ruler.fill('1.81');
    await expect(time).toHaveText('00:00:01.800');
    await expect(next).toBeDisabled();
    await page.setViewportSize({ width: 800, height: 568 });
    await page.screenshot({ path: info.outputPath('video-frame-controls-narrow.png') });

    await app.close();
    app = await launch('video-vfr-reopen', userData);
    page = await app.firstWindow();
    expect(await list(await restoreStartupSession(page))).toEqual([
      expect.objectContaining({
        id: segment.id,
        startMs: 250,
        endMs: 1250,
        text: 'VFR boundaries',
      }),
      expect.objectContaining({ startMs: 1700, endMs: 1850, text: 'Next segment' }),
    ]);
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
