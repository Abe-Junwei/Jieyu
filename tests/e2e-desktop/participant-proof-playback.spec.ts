import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { randomUUID, createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import { projectInfoLayout } from './fieldwork-flags';
import { createParticipantProject, chooseProjectInfoTab } from './participant-project';
import { checkProofPlayback } from './participant-proof-playback';
import {
  launch,
  desktopCall,
  restoreStartupSession,
  stubFolderDialog,
} from './project-flow.fixtures';
import { writeSilenceWav } from './manual-support';

async function openConsent(page: Page) {
  await page.getByRole('button', { name: /^(项目信息|Project details)$/ }).click();
  await chooseProjectInfoTab(page, 'people');
  const content = page.locator('.participant-content');
  const add = content.getByRole('button', { name: /^(关联证明|Link evidence)$/ });
  if (!(await add.isVisible()))
    await content
      .locator('summary')
      .filter({ hasText: /知情同意与授权|Consent and permissions/ })
      .click();
  return { add, content };
}

if (
  process.env.VITE_DESKTOP_PARTICIPANTS_ENABLED === '1' &&
  process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1' &&
  projectInfoLayout
)
  for (const [locale, format] of [
    ['zh-CN', 'mp4'],
    ['en-US', 'mp4'],
    ['zh-CN', 'webm'],
    ['en-US', 'webm'],
  ] as const)
    test(`participant proof playback ${locale}${format === 'webm' ? ' webm' : ''}`, async () => {
      const ffmpeg = process.env.JIEYU_DESKTOP_TEST_FFMPEG_PATH ?? 'ffmpeg';
      const zh = locale === 'zh-CN';
      const root = mkdtempSync(join(tmpdir(), 'jieyu-proof-preview-'));
      const projects = join(root, 'projects');
      mkdirSync(projects);
      const start = () =>
        launch('proof-preview', join(root, 'profile'), undefined, undefined, locale);
      let app = await start();
      try {
        const video = join(root, `guard.${format}`);
        const filePattern = format === 'webm' ? /webm/ : /mp4/;
        // Only the middle second is white. Frames before and after it are black.
        execFileSync(ffmpeg, [
          '-loglevel',
          'error',
          '-f',
          'lavfi',
          '-i',
          'color=black:size=96x64:rate=25:duration=2',
          '-f',
          'lavfi',
          '-i',
          'sine=frequency=440:duration=2:sample_rate=48000',
          '-vf',
          "drawbox=c=white:t=fill:enable='between(n,13,37)'",
          '-c:v',
          format === 'mp4' ? 'libvpx-vp9' : 'libvpx',
          '-c:a',
          'libopus',
          video,
        ]);
        const page = await app.firstWindow();
        await page.setViewportSize({ width: 1560, height: 940 });
        await createParticipantProject(app, page, projects, zh);
        const session = await restoreStartupSession(page);
        const { id } = await desktopCall<{ id: string }>(page, session, 'speakers.create', {
          name: 'Lake',
          operationId: randomUUID(),
        });
        const audioPattern = format === 'webm' ? /weba/ : /wav/;
        if (format === 'webm') {
          const weba = join(root, 'audio.weba');
          execFileSync(ffmpeg, [
            '-loglevel',
            'error',
            '-i',
            video,
            '-vn',
            '-c:a',
            'copy',
            '-f',
            'webm',
            weba,
          ]);
          await stubFolderDialog(app, weba);
          const candidate = await page.evaluate(async (sessionId) => {
            const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
              .jieyuDesktop;
            const file = await host.chooseProjectAsset(sessionId);
            if ('cancelled' in file) throw new Error('candidate cancelled');
            return file;
          }, session);
          expect(candidate.previewDurationSec).toBeGreaterThan(1.5);
          await desktopCall(page, session, 'assets.import', {
            candidateId: candidate.candidateId,
            operationId: randomUUID(),
            choice: { kind: 'new', information: { displayName: candidate.filename } },
            association: null,
          });
        } else {
          const wav = join(
            projects,
            readdirSync(projects, { withFileTypes: true }).find((e) => e.isDirectory())!.name,
            'clip.wav',
          );
          writeSilenceWav(wav);
          await desktopCall(page, session, 'media.create', {
            relpath: 'clip.wav',
            duration: 2,
            sha256: createHash('sha256').update(readFileSync(wav)).digest('hex'),
          });
        }
        const { add, content } = await openConsent(page);
        await page.context().setOffline(true);
        await expect(page.getByTestId('app-offline-status')).toBeVisible();
        const link = page.getByRole('dialog', { name: /^(关联授权证明|Link consent evidence)$/ });
        const preview = page.getByRole('dialog', { name: /^(授权证明|Consent evidence)$/ });
        const apply = link.getByRole('button', { name: /^(应用到草稿|Apply to draft)$/ });
        const from = link.getByLabel(zh ? '开始时间' : 'Start time');
        const to = link.getByLabel(zh ? '结束时间' : 'End time');
        const range = async () => {
          await from.fill('00:00:00.500');
          await to.fill('00:00:01.500');
        };
        const save = content.locator('[data-form-command=submit]');
        const show = (file: RegExp) =>
          content
            .locator('.participant-proof-list tr')
            .filter({ hasText: file })
            .locator('button')
            .first()
            .click();
        await add.click();
        await link.getByRole('combobox').selectOption({ index: 1 });
        await from.fill('00:00:00.000');
        await to.fill('00:00:00.100');
        await link.getByRole('checkbox').check();
        await apply.click();
        await show(audioPattern);
        await checkProofPlayback(preview.locator('audio'), 0.1);
        await preview.getByRole('button', { name: /编辑关联|Edit link/ }).click();
        await range();
        await apply.click();
        await save.click();
        await expect(save).toBeHidden();
        await show(audioPattern);
        await checkProofPlayback(preview.locator('audio'), 1);
        await page.keyboard.press('Escape');
        await add.click();
        await link.getByRole('tab', { name: /^(从本地添加|Local file)$/ }).click();
        await stubFolderDialog(app, video);
        await link.getByRole('button', { name: /^(选择文件|Choose file)$/ }).click();
        await expect(from).toBeVisible({ timeout: 8000 });
        await range();
        await link.getByRole('checkbox').check();
        await apply.click();
        await save.click();
        await expect(save).toBeHidden();
        // Keep the exact Blob passed to the media element for independent decoding.
        // A second fetch of blob: would require changing the renderer's connect-src.
        const captured = await page.evaluateHandle(() => {
          const clips = new Map<string, Blob>();
          const create = URL.createObjectURL;
          URL.createObjectURL = (source) => {
            const url = create.call(URL, source);
            if (source instanceof Blob && source.type.startsWith('video/')) {
              clips.set(url, source);
              URL.createObjectURL = create;
            }
            return url;
          };
          return clips;
        });
        await show(filePattern);
        const player = preview.locator('video');
        await checkProofPlayback(player, 1);
        const bytes = await player.evaluate(
          async (el: HTMLVideoElement, clips) =>
            Array.from(new Uint8Array(await clips.get(el.currentSrc)!.arrayBuffer())),
          captured,
        );
        await captured.dispose();
        const decode = (args: string[]) =>
          execFileSync(ffmpeg, ['-loglevel', 'error', '-i', 'pipe:0', ...args, 'pipe:1'], {
            input: Buffer.from(bytes),
          });
        const frames = decode(['-an', '-vf', 'scale=1:1', '-pix_fmt', 'gray', '-f', 'rawvideo']);
        expect(frames.length).toBeGreaterThanOrEqual(24);
        expect([...frames].every((value) => value > 220)).toBe(true);
        const samples = decode(['-vn', '-ac', '1', '-ar', '48000', '-f', 's16le']);
        expect(samples.length).toBeGreaterThanOrEqual(47000 * 2);
        expect(samples.length).toBeLessThanOrEqual(48000 * 2);
        expect(samples.some((v) => v !== 0)).toBe(true);
        await page.keyboard.press('Escape');
        await app.close();
        app = await start();
        const next = await app.firstWindow();
        await next.setViewportSize({ width: 1560, height: 940 });
        const reopened = await restoreStartupSession(next);
        const detail = await desktopCall<{ data: { evidence: { assetId: string }[] } }>(
          next,
          reopened,
          'participants.detail',
          { id },
        );
        expect(detail).toMatchObject({
          data: {
            evidence: [
              { startMs: 500, endMs: 1500 },
              { startMs: 500, endMs: 1500 },
            ],
          },
        });
        if (format === 'webm') {
          const records = await Promise.all(
            detail.data.evidence.map(({ assetId }) =>
              desktopCall<{
                asset: {
                  display_name: string;
                  media_id: string;
                  media_qualification_status: string;
                };
              }>(next, reopened, 'assets.get', { assetId }),
            ),
          );
          const recordings = await desktopCall<{ id: string }[]>(next, reopened, 'media.list', {});
          for (const { asset: proof } of records) {
            expect(proof.media_id).toBeTruthy();
            expect(['ready', 'ready-video-only']).not.toContain(proof.media_qualification_status);
            expect(recordings.some((media) => media.id === proof.media_id)).toBe(false);
            await expect(
              next.evaluate(
                ({ session, mediaId }) => {
                  const host = (window as unknown as { jieyuDesktop: DesktopReadHost })
                    .jieyuDesktop;
                  return host.desktopMediaUrl(session, mediaId);
                },
                { session: reopened, mediaId: proof.media_id },
              ),
            ).rejects.toThrow(/unavailable/);
          }
        }
        const restored = await openConsent(next);
        await restored.content
          .locator('.participant-proof-list tr')
          .filter({ hasText: filePattern })
          .locator('button')
          .first()
          .click();
        await checkProofPlayback(
          next.getByRole('dialog', { name: /^(授权证明|Consent evidence)$/ }).locator('video'),
          1,
        );
        await next.keyboard.press('Escape');
      } finally {
        for (const window of app.windows())
          await (await app.browserWindow(window)).evaluate((w) => w.destroy());
        await app.close();
        rmSync(root, { recursive: true, force: true });
      }
    });
