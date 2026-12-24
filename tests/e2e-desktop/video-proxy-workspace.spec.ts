import { videoProxy } from './video-flags';
import { capturePanelThemes } from './panel-theme-capture';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { expect, test, type Page } from '@playwright/test';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import type { AssetSnapshot } from '../../src/db/desktop/projectAssets';
import {
  chosenSessionId,
  desktopCall,
  expandContextPane,
  launch,
  rememberChosenSession,
  restoreStartupSession,
  stubFolderDialog,
} from './project-flow.fixtures';

async function openTranscript(page: Page) {
  await page.getByRole('link', { name: 'Transcription', exact: true }).click();
  await expandContextPane(page);
  const heading = page.getByRole('button', { name: 'Transcripts', exact: true });
  if ((await heading.getAttribute('aria-expanded')) === 'false') await heading.click();
  await page.getByRole('button', { name: /^Proxy transcript/ }).click();
}

async function openFromHome(page: Page) {
  await page.getByRole('link', { name: 'Project', exact: true }).click();
  await page.getByRole('tab', { name: 'Transcripts', exact: true }).click();
  await page
    .getByRole('button', { name: /^Proxy transcript/ })
    .first()
    .click();
}

for (const codec of ['h264', 'hevc', 'prores', 'prores_raw', 'braw', 'red'] as const) {
  test(`video proxy workspace generates switches and reopens ${codec}`, async ({}, info) => {
    test.skip(
      !videoProxy || process.env.JIEYU_VIDEO_PROXY_TEST_ENCODER !== 'h264_videotoolbox',
      'requires the development proxy toolchain',
    );
    const vendor = codec === 'braw' || codec === 'red';
    const raw = codec === 'prores_raw' || vendor;
    const rawSample = process.env[`JIEYU_${codec.toUpperCase()}_SAMPLE`];
    test.skip(raw && !rawSample, 'requires a real local RAW camera clip');
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    const generator = process.env.JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH;
    if (!seed || !generator) throw new Error('project seed and source generator required');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-video-proxy-workspace-'));
    const project = join(root, 'project');
    const profile = join(root, 'profile');
    const recording = raw
      ? rawSample!
      : join(root, codec === 'prores' ? 'ProRes source.mov' : `${codec} source.mp4`);
    const fileHash = async (file: string) => {
      const hash = createHash('sha256');
      for await (const bytes of createReadStream(file)) hash.update(bytes);
      return hash.digest('hex');
    };
    const originalDigest = raw ? await fileHash(recording) : null;
    const rawFacts = vendor
      ? (JSON.parse(
          execFileSync(
            join(process.cwd(), 'electron/dist/vendorRawHelper'),
            [
              'probe',
              recording,
              '',
              codec,
              join(
                process.cwd(),
                '.tmp/raw-third-party',
                codec === 'braw'
                  ? 'Blackmagic_RAW_SDK_MacOS_6.0.0/BlackmagicRawAPI.framework/BlackmagicRawAPI'
                  : 'RED_SDK_MacOS_9.2.1',
              ),
            ],
            { encoding: 'utf8' },
          ),
        ) as { width: number; duration: number; lastTime: number })
      : { width: 1920, duration: 23.738333333, lastTime: 23.705 };
    if (raw) expect(rawFacts.duration).toBeGreaterThan(1.98);
    cpSync(seed, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { force: true });
    if (!raw)
      execFileSync(generator, [
        '-nostdin',
        '-v',
        'error',
        '-f',
        'lavfi',
        '-i',
        'testsrc2=size=160x96:rate=20:duration=2',
        ...(codec === 'prores'
          ? [
              '-itsoffset',
              '0.2',
              '-f',
              'lavfi',
              '-i',
              'sine=frequency=800:sample_rate=48000:duration=1.25',
              '-itsoffset',
              '0.1',
              '-f',
              'lavfi',
              '-i',
              'sine=frequency=400:sample_rate=48000:duration=1.4',
              '-map',
              '0:v',
              '-map',
              '1:a',
              '-map',
              '2:a',
              '-c:v',
              'prores',
              '-profile:v',
              '2',
              '-c:a',
              'pcm_s16le',
            ]
          : codec === 'hevc'
            ? ['-c:v', 'hevc_videotoolbox', '-tag:v', 'hvc1', '-pix_fmt', 'nv12', '-bf', '0', '-an']
            : ['-c:v', 'libx264', '-bf', '0', '-an']),
        recording,
      ]);
    let app = await launch('proxy-source', profile);
    try {
      let page = await app.firstWindow();
      await page.setViewportSize({ width: 1440, height: 900 });
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      await page.getByText('Open project…', { exact: true }).click();
      let session = await chosenSessionId(app);
      await stubFolderDialog(app, recording);
      const asset = (await page.evaluate(async (sessionId) => {
        const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
          .jieyuDesktop;
        const candidate = await host.chooseProjectAsset(sessionId);
        if ('cancelled' in candidate) throw new Error('cancelled');
        return host.desktopCall(sessionId, 'assets.import', {
          candidateId: candidate.candidateId,
          operationId: crypto.randomUUID(),
          choice: { kind: 'new', information: { displayName: candidate.filename } },
          association: null,
        });
      }, session)) as AssetSnapshot;
      expect(asset.asset.media_id).not.toBeNull();
      const catalogEntry = vendor
        ? (
            await desktopCall<{ asset: { id: string }; content: { mimeType: string } }[]>(
              page,
              session,
              'assets.catalog',
              {},
            )
          ).find((item) => item.asset.id === asset.asset.id)
        : undefined;
      if (vendor)
        expect(catalogEntry?.content.mimeType).toBe(
          codec === 'braw' ? 'video/x-blackmagic-raw' : 'video/x-red-r3d',
        );

      const manuscript = await desktopCall<{ id: string }>(page, session, 'manuscripts.create', {
        title: { und: 'Proxy transcript' },
        assetId: asset.asset.id,
      });
      const layer = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId: manuscript.id,
        key: 'tx',
        name: { und: 'Transcript' },
        tierType: 'time-aligned',
        contentType: 'transcription',
      });
      const segment = await desktopCall<{ id: string }>(page, session, 'units.create', {
        layerId: layer.id,
        startMs: 500,
        endMs: 1750,
        text: 'Stable transcript',
      });
      await openTranscript(page);
      const panel = () => page.getByTestId('desktop-video-proxy');
      const video = () => page.getByTestId('desktop-sync-video');
      const position = () => page.getByRole('slider', { name: 'Video playback position' });
      const readTime = () => video().evaluate((node: HTMLVideoElement) => node.currentTime);
      if (raw) {
        await panel().getByRole('button', { name: 'Create compatible playback copy' }).click();
        await page
          .getByRole('dialog', { name: 'Create compatible playback copy' })
          .getByRole('button', { name: 'Create copy', exact: true })
          .click();
        await panel().getByRole('button', { name: 'Cancel', exact: true }).click();
        await expect
          .poll(async () =>
            page.evaluate(
              async ({ session, id }) =>
                (
                  await (
                    window as unknown as { jieyuDesktop: Required<DesktopReadHost> }
                  ).jieyuDesktop.desktopVideoProxy(session, id, 'status')
                ).kind,
              { session, id: manuscript.id },
            ),
          )
          .toBe('idle');
        expect(
          readdirSync(join(project, 'media')).filter((name) => name.startsWith('video-proxy-')),
        ).toEqual([]);
      }
      await panel().getByRole('button', { name: 'Create compatible playback copy' }).click();
      const dialog = page.getByRole('dialog', { name: 'Create compatible playback copy' });
      const checkDialog = async (target: typeof dialog) => {
        const footer = target.locator('.dialog-footer');
        await expect(footer).toHaveCSS('border-top-width', '1px');
        await expect(footer).toHaveCSS('padding', '12px 24px');
        for (const [selector, size, line] of [
          ['.creation-dialog-title', 16, 24],
          ['.creation-dialog-body', 14, 22],
          ['.dialog-footer button', 13, 20],
        ] as const) {
          const item = target.locator(selector).first();
          const scale = await item.evaluate(
            (el) => Number(getComputedStyle(el).getPropertyValue('--ui-font-scale')) || 1,
          );
          await expect(item).toHaveCSS('font-size', Number((size * scale).toFixed(2)) + 'px');
          await expect(item).toHaveCSS('line-height', Number((line * scale).toFixed(2)) + 'px');
        }
      };
      const palette = page.locator('html');
      const prior = await palette.getAttribute('data-appearance');
      const setPalette = (value: string | null) =>
        page
          .locator('html')
          .evaluate(
            (el, v) =>
              v ? el.setAttribute('data-appearance', v) : el.removeAttribute('data-appearance'),
            value,
          );
      await setPalette(null);
      await checkDialog(dialog);
      await capturePanelThemes(dialog, 'video-proxy-confirm');
      await setPalette('qing');
      await checkDialog(dialog);
      await capturePanelThemes(dialog, 'video-proxy-qing');
      await setPalette(prior);
      await dialog.screenshot({ path: info.outputPath(`proxy-confirm-${codec}.png`) });
      await dialog.getByRole('button', { name: 'Create copy', exact: true }).click();
      const switcher = panel().getByRole('button', { name: 'Switch to compatible copy' });
      await expect(switcher).toBeVisible({ timeout: raw ? 120000 : 15000 });
      if (codec !== 'prores' && !raw) {
        await page.locator(`[data-unit-id="${segment.id}"]`).first().click();
        await position().fill('1.21');
        await expect.poll(readTime).toBeCloseTo(1.21, 2);
      }
      await switcher.click();
      await expect(panel()).toContainText('Using compatible playback copy');
      await expect(position()).toBeEnabled();
      if (codec !== 'prores' && !raw) await expect.poll(readTime).toBeCloseTo(1.21, 2);
      expect(await desktopCall(page, session, 'units.list', { layerId: layer.id })).toEqual([
        expect.objectContaining({
          id: segment.id,
          startMs: 500,
          endMs: 1750,
          text: 'Stable transcript',
        }),
      ]);
      const card = page.locator(`.timeline-annotation[data-unit-id="${segment.id}"]`).first();
      await card.click();
      await card.click();
      await card.locator('.timeline-annotation-input').fill('Saved while using the copy');
      await expect(card).toHaveAttribute('title', 'Saved while using the copy');
      await position().fill('1.97');
      await expect.poll(readTime).toBeCloseTo(1.97, 2);
      await expect(video()).toHaveJSProperty('videoWidth', raw ? rawFacts.width : 160);
      await page.screenshot({ path: info.outputPath(`proxy-active-${codec}.png`) });
      await app.close();
      app = await launch('proxy-reopen', profile);
      page = await app.firstWindow();
      session = await restoreStartupSession(page);
      await page.setViewportSize({ width: 1440, height: 900 });
      await openFromHome(page);
      await expect(panel()).toContainText('Using compatible playback copy');
      if (vendor)
        expect(await desktopCall(page, session, 'assets.catalog', {})).toContainEqual(catalogEntry);
      await expect(position()).toBeEnabled();
      await position().fill('1.97');
      await expect.poll(readTime).toBeCloseTo(1.97, 2);
      await expect(video()).toHaveJSProperty('videoWidth', raw ? rawFacts.width : 160);
      expect(await desktopCall(page, session, 'units.list', { layerId: layer.id })).toEqual([
        expect.objectContaining({
          id: segment.id,
          startMs: 500,
          endMs: 1750,
          text: 'Saved while using the copy',
        }),
      ]);
      expect(await desktopCall(page, session, 'assets.get', { assetId: asset.asset.id })).toEqual(
        asset,
      );
      if (codec === 'hevc') {
        const mediaFolder = join(project, 'media');
        const copy = readdirSync(mediaFolder).find((name) => /^video-proxy-.*\.mp4$/.test(name));
        if (!copy) throw new Error('verified playback copy missing');
        const copyPath = join(mediaFolder, copy);
        await app.evaluate((main) => {
          const host = main as unknown as { shell: { trashItem(path: string): Promise<void> } };
          let firstAttempt = true;
          host.shell.trashItem = async (path) => {
            if (firstAttempt) {
              firstAttempt = false;
              throw new Error('Trash unavailable');
            }
            process.getBuiltinModule('node:fs')!.renameSync(path, path + '.trash-test');
          };
        });
        const remove = 'Move playback copy to Trash';
        const confirmRemoval = async () => {
          await panel().getByRole('button', { name: remove, exact: true }).click();
          const removal = page.getByRole('dialog', { name: remove });
          await setPalette(null);
          await checkDialog(removal);
          await capturePanelThemes(removal, 'video-proxy-remove');
          await setPalette('qing');
          await checkDialog(removal);
          await capturePanelThemes(removal, 'video-proxy-remove-qing');
          await setPalette(prior);
          await removal.getByRole('button', { name: remove, exact: true }).click();
        };
        await confirmRemoval();
        await expect(page.locator('.transcription-toast.toast-error')).toContainText(
          'Could not move the playback copy to Trash',
        );
        await expect(panel()).toContainText('Using compatible playback copy');
        expect(existsSync(copyPath)).toBe(true);
        await confirmRemoval();
        await expect(
          panel().getByRole('button', { name: 'Create compatible playback copy' }),
        ).toBeVisible();
        expect(existsSync(copyPath)).toBe(false);
        expect(existsSync(copyPath + '.trash-test')).toBe(true);
        await expect(video()).toHaveJSProperty('videoWidth', raw ? rawFacts.width : 160);
        await panel().getByRole('button', { name: 'Create compatible playback copy' }).click();
        await page
          .getByRole('dialog', { name: 'Create compatible playback copy' })
          .getByRole('button', { name: 'Create copy', exact: true })
          .click();
        await expect(
          panel().getByRole('button', { name: 'Switch to compatible copy' }),
        ).toBeVisible();
      }
      if (raw) {
        const tail = await video().evaluate(
          (element: HTMLVideoElement) =>
            new Promise<number | null>((done) => {
              let callback = 0;
              const timer = setTimeout(() => {
                element.cancelVideoFrameCallback(callback);
                done(null);
              }, 5000);
              callback = element.requestVideoFrameCallback((_now, metadata) => {
                clearTimeout(timer);
                done(metadata.mediaTime);
              });
              element.currentTime = element.duration - 0.001;
            }),
        );
        expect(tail).toBeCloseTo(rawFacts.lastTime, 3);
        expect(await fileHash(recording)).toBe(originalDigest);
        const files = readdirSync(join(project, 'media'));
        const manifestName = files.find((name) => /^video-proxy-.*\.json$/.test(name));
        if (!manifestName) throw new Error('RAW proxy manifest missing');
        const manifest = JSON.parse(readFileSync(join(project, 'media', manifestName), 'utf8')) as {
          digest: string;
          duration: number;
        };
        expect(manifest.duration).toBeCloseTo(rawFacts.duration, 3);
        expect(
          readFileSync(join(project, 'media', manifestName.replace(/\.json$/, '.active')), 'utf8'),
        ).toBe(manifest.digest);
        const copy = files.find((name) => name.endsWith(`-${manifest.digest}.mp4`));
        if (!copy) throw new Error('RAW playback copy missing');
        expect(await fileHash(join(project, 'media', copy))).toBe(manifest.digest);
        await info.attach('raw-proxy-readback', {
          contentType: 'application/json',
          body: JSON.stringify(
            {
              originalDigest,
              manifest,
              segment: await desktopCall(page, session, 'units.list', { layerId: layer.id }),
            },
            null,
            2,
          ),
        });
      }
      if (codec !== 'hevc' && !raw) {
        await app.close();
        const media = join(project, 'media');
        const entries = readdirSync(media);
        const inputBytes = readFileSync(recording);
        const original = entries.find((name) => readFileSync(join(media, name)).equals(inputBytes));
        if (!original) throw new Error('managed original not found');
        const originalFile = join(media, original);
        const marker = entries.find((name) => name.endsWith('.active'));
        if (!marker) throw new Error('proxy selection was not persisted');
        const markerFile = join(media, marker);
        if (codec === 'h264') {
          rmSync(originalFile);
          // A verified copy is usable in an emergency even if it was never selected.
          rmSync(markerFile);
        } else {
          writeFileSync(originalFile, 'corrupt video bytes');
        }
        const reopen = async () => {
          app = await launch('proxy-recovery', profile);
          page = await app.firstWindow();
          session = await restoreStartupSession(page);
          await page.setViewportSize({ width: 1440, height: 900 });
          await openFromHome(page);
        };
        await reopen();
        await expect(panel()).toContainText(
          codec === 'h264' ? 'Original video missing' : 'Original video damaged',
        );
        await expect(position()).toBeEnabled();
        await position().fill('1.97');
        await expect.poll(readTime).toBeCloseTo(1.97, 2);
        await expect(video()).toHaveJSProperty('videoWidth', raw ? rawFacts.width : 160);
        expect(await desktopCall(page, session, 'assets.get', { assetId: asset.asset.id })).toEqual(
          asset,
        );
        expect(await desktopCall(page, session, 'units.list', { layerId: layer.id })).toEqual([
          expect.objectContaining({
            id: segment.id,
            startMs: 500,
            endMs: 1750,
            text: 'Saved while using the copy',
          }),
        ]);
        await expect(
          panel().getByRole('button', { name: 'Move playback copy to Trash' }),
        ).toHaveCount(0);
        const protectedCopy = await page.evaluate(
          (input) => {
            const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
              .jieyuDesktop;
            return host.desktopVideoProxy(input.session, input.manuscriptId, 'remove');
          },
          { session, manuscriptId: manuscript.id },
        );
        expect(protectedCopy).toMatchObject({ kind: 'active', canRemove: false });
        await page.screenshot({ path: info.outputPath(`proxy-recovery-${codec}.png`) });
        const shared = join(root, 'shared.jym');
        const openedExchange = join(root, 'opened-exchange');
        if (codec === 'prores') {
          const { speaker } = await desktopCall<{ speaker: { id: string } }>(
            page,
            session,
            'speakers.createAndAssign',
            {
              name: 'Private source name',
              unitIds: [segment.id],
              operationId: crypto.randomUUID(),
            },
          );
          const readIdentities = () => desktopCall(page, session, 'units.get', { id: segment.id });
          const listener = 'Private listener name';
          const { id: personId } = await desktopCall<{ id: string }>(
            page,
            session,
            'speakers.create',
            { name: listener, operationId: crypto.randomUUID() },
          );
          for (const id of [speaker.id, personId])
            await desktopCall(page, session, 'speakers.patch', {
              id,
              operationId: crypto.randomUUID(),
              consentStatus: { value: 'granted', expectedRevision: 0 },
            });
          await desktopCall(page, session, 'speakers.assign', {
            unitIds: [segment.id],
            recipientIds: [personId],
            audience: null,
            operationId: crypto.randomUUID(),
          });
          const exportButton = page.getByRole('button', {
            name: 'Export manuscript',
            exact: true,
          });
          await exportButton.click();
          const exchange = page.getByRole('dialog', { name: 'Choose what to share' });
          await capturePanelThemes(exchange, 'video-exchange-options');
          const annotations = exchange.getByRole('radio', {
            name: 'Manuscript and annotations only',
          });
          const includeCopy = exchange.getByRole('radio', {
            name: 'Include compatible playback copy',
          });
          await expect(annotations).toBeChecked();
          await expect(includeCopy).toHaveCount(0);
          await exchange.getByRole('button', { name: 'Cancel', exact: true }).click();
          expect(await readIdentities()).toMatchObject({ recipientIds: [personId] });
          await desktopCall(page, session, 'assets.patch', {
            assetId: asset.asset.id,
            assetExpectedRevision: asset.asset.metadata_revision,
            assetExpectedGeneration: asset.asset.lifecycle_generation,
            operationId: crypto.randomUUID(),
            patch: { sharingAllowed: 1 },
          });
          await exportButton.click();
          await expect(annotations).toBeChecked();
          await expect(includeCopy).toBeVisible();
          await exchange.screenshot({ path: info.outputPath('proxy-exchange-confirm.png') });
          await includeCopy.check();
          await app.evaluate((main, filePath) => {
            const host = main as unknown as { dialog: { showSaveDialog(): Promise<unknown> } };
            host.dialog.showSaveDialog = async () => ({ canceled: false, filePath });
          }, shared);
          await exchange.getByRole('button', { name: 'Continue export' }).click();
          await expect.poll(() => existsSync(shared)).toBe(true);
          const payload = strFromU8(unzipSync(readFileSync(shared))['data/project.json']!);
          expect(payload).not.toContain(listener);
          expect(payload).not.toContain(personId);
          expect(payload).not.toContain('Private source name');
          expect(await readIdentities()).toMatchObject({ recipientIds: [personId] });
          await expect(page.locator('.transcription-toast.toast-success')).toContainText(
            'The export file is saved',
          );
          await expect(page.locator('.desktop-video-panel .transcription-toast')).toHaveCount(0);
        }
        const restored = join(root, 'restored');
        if (codec === 'prores') {
          mkdirSync(restored);
          await stubFolderDialog(app, restored);
          await page.evaluate(async () => {
            const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
              .jieyuDesktop;
            const list = await host.projectCenter({ action: 'list', scope: 'backups' });
            if (list.status !== 'listed') throw new Error('missing backup list');
            const project = list.snapshot.projects[0];
            const backup = project?.backups.find((item) => item.backupType === 'daily');
            if (!project || !backup) throw new Error('daily backup missing');
            const result = await host.projectCenter({
              action: 'restore-backup',
              projectKey: project.key,
              backupId: backup.id,
            });
            if (result.status !== 'restored') throw new Error('daily restore failed');
          });
          expect(existsSync(join(restored, 'media', original))).toBe(false);
        }
        if (codec === 'prores') {
          const wrong = join(root, 'wrong-original.mov');
          writeFileSync(wrong, 'different original');
          await stubFolderDialog(app, wrong);
          await panel().getByRole('button', { name: 'Locate original', exact: true }).click();
          const locateError = 'Could not reconnect this file';
          const toast = page
            .locator('.transcription-toast.toast-error')
            .filter({ hasText: locateError });
          await expect(toast).toBeVisible();
          await expect(panel()).not.toContainText(locateError);
          await expect(panel()).toContainText('Original video damaged');
          await page.screenshot({ path: info.outputPath('proxy-locate-error-toast.png') });
          expect(readFileSync(originalFile, 'utf8')).toBe('corrupt video bytes');
          await stubFolderDialog(app, recording);
          await panel().getByRole('button', { name: 'Locate original', exact: true }).click();
          await expect(panel()).toContainText('Using compatible playback copy');
          await expect(panel()).not.toContainText('Original video damaged');
          expect(readFileSync(originalFile).equals(inputBytes)).toBe(true);
          const quarantined = readdirSync(media).find((name) =>
            name.startsWith(original + '.corrupt-'),
          );
          if (!quarantined) throw new Error('damaged original was not preserved');
          expect(readFileSync(join(media, quarantined), 'utf8')).toBe('corrupt video bytes');
        }
        await app.close();
        if (codec === 'h264') {
          expect(existsSync(originalFile)).toBe(false);
          expect(existsSync(markerFile)).toBe(false);
          const copy = entries.find((name) => /^video-proxy-.*\.mp4$/.test(name));
          if (!copy) throw new Error('verified playback copy missing');
          writeFileSync(join(media, copy), 'corrupt proxy bytes');
          await reopen();
          await expect(video()).toHaveCount(0);
        } else {
          await reopen();
          await expect(panel()).toContainText('Using compatible playback copy');
          await expect(video()).toHaveJSProperty('videoWidth', raw ? rawFacts.width : 160);
          await app.close();
          app = await launch('restored-proxy', join(root, 'restored-profile'));
          page = await app.firstWindow();
          await page.setViewportSize({ width: 1440, height: 900 });
          await stubFolderDialog(app, restored);
          await rememberChosenSession(app);
          await page.getByText('Open project…', { exact: true }).click();
          session = await chosenSessionId(app);
          await openFromHome(page);
          await expect(panel()).toContainText('Original video damaged');
          await position().fill('1.97');
          await expect.poll(readTime).toBeCloseTo(1.97, 2);
          await expect(video()).toHaveJSProperty('videoWidth', raw ? rawFacts.width : 160);
          expect(await desktopCall(page, session, 'units.list', { layerId: layer.id })).toEqual([
            expect.objectContaining({
              id: segment.id,
              startMs: 500,
              endMs: 1750,
              text: 'Saved while using the copy',
            }),
          ]);
          await app.close();
          app = await launch('video-exchange', join(root, 'exchange-profile'));
          page = await app.firstWindow();
          await page.setViewportSize({ width: 1440, height: 900 });
          await app.evaluate(
            (main, paths) => {
              const host = main as unknown as { dialog: { showOpenDialog(): Promise<unknown> } };
              host.dialog.showOpenDialog = async () => {
                const selected = paths.shift();
                return { canceled: selected === undefined, filePaths: selected ? [selected] : [] };
              };
            },
            [shared, openedExchange],
          );
          await page.getByRole('button', { name: 'Open exchange package…' }).click();
          await openFromHome(page);
          await expect(panel()).toContainText('Original video damaged');
          await position().fill('1.97');
          await expect.poll(readTime).toBeCloseTo(1.97, 2);
          await expect(video()).toHaveJSProperty('videoWidth', raw ? rawFacts.width : 160);
          expect(existsSync(join(openedExchange, 'media', original))).toBe(false);
          const sharedCard = page
            .locator(`.timeline-annotation[data-unit-id="${segment.id}"]`)
            .first();
          await expect(sharedCard.locator('[data-person-role="speaker"]')).toHaveText('P001');
          await expect(sharedCard.locator('[data-person-role="addressee"]')).toHaveText('P002');
        }
      }
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
