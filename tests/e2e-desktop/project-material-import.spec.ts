import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import type { AssetSnapshot } from '../../src/db/desktop/projectAssets';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
} from './project-flow.fixtures';

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`project material use: real media import qualification and process reopen ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    const decoder =
      process.env.JIEYU_DESKTOP_TEST_FFMPEG_PATH ?? process.env.JIEYU_DESKTOP_FFMPEG_PATH;
    if (!seed || !decoder)
      throw new Error('Provide the desktop seed and JIEYU_DESKTOP_TEST_FFMPEG_PATH');
    const generator = process.env.JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH ?? decoder;
    const root = mkdtempSync(join(tmpdir(), 'jieyu-material-import-'));
    const project = join(root, 'project');
    cpSync(seed, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
    const audio = join(root, 'audio.wav'),
      video = join(root, 'voiced.mp4'),
      silent = join(root, 'silent.mp4'),
      corrupt = join(root, 'corrupt.mp4');
    const generate = (args: string[]) =>
      execFileSync(generator, ['-nostdin', '-v', 'error', ...args], {
        timeout: 15000,
        windowsHide: true,
      });
    generate(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1', '-c:a', 'pcm_s16le', audio]);
    generate([
      '-f',
      'lavfi',
      '-i',
      'color=size=32x32:duration=1',
      '-i',
      audio,
      '-c:v',
      'mpeg4',
      '-c:a',
      'aac',
      '-shortest',
      video,
    ]);
    generate(['-f', 'lavfi', '-i', 'color=size=32x32:duration=1', '-c:v', 'mpeg4', '-an', silent]);
    writeFileSync(corrupt, 'invalid media');
    const profile = join(root, 'profile');
    const env = { JIEYU_DESKTOP_FFMPEG_PATH: decoder };
    let app = await launch('material-import', profile, env, undefined, locale);
    try {
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      let page = await app.firstWindow();
      await page.getByRole('button', { name: /^(Open folder|打开文件夹)$/ }).click();
      let sessionId = await chosenSessionId(app);
      const saved: AssetSnapshot[] = [];
      for (const [file, status] of [
        [audio, 'ready'],
        [video, 'ready'],
        [silent, 'no-audio'],
        [corrupt, 'unsupported-or-damaged'],
      ] as const) {
        await stubFolderDialog(app, file);
        const result = await page.evaluate(
          async ({ sessionId }) => {
            const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
              .jieyuDesktop;
            const candidate = await host.chooseProjectAsset(sessionId);
            if ('cancelled' in candidate) throw new Error('candidate cancelled');
            const input = {
              candidateId: candidate.candidateId,
              operationId: crypto.randomUUID(),
              choice: { kind: 'new', information: { displayName: candidate.filename } },
              association: null,
            };
            const asset = (await host.desktopCall(
              sessionId,
              'assets.import',
              input,
            )) as AssetSnapshot;
            const duplicate = await host.chooseProjectAsset(sessionId);
            if ('cancelled' in duplicate) throw new Error('duplicate cancelled');
            await host.desktopCall(sessionId, 'assets.cancelImport', {
              candidateId: duplicate.candidateId,
            });
            return {
              candidate,
              asset,
              duplicate,
              receipt: await host.desktopCall(sessionId, 'assets.import', input),
            };
          },
          { sessionId },
        );
        expect(result.candidate.mediaQualification?.status).toBe(status);
        expect(result.asset.asset.media_qualification_status).toBe(status);
        expect(result.duplicate.duplicates.some((row) => row.id === result.asset.asset.id)).toBe(
          true,
        );
        expect(result.receipt).toEqual(result.asset);
        expect(JSON.stringify(result.candidate)).not.toContain(root);
        if (status === 'ready') expect(result.asset.asset.media_id).not.toBeNull();
        else expect(result.asset.asset.file_id).not.toBeNull();
        saved.push(result.asset);
      }
      const readableBytes = await page.evaluate(
        async ({ sessionId, mediaId }) => {
          const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
            .jieyuDesktop;
          const { url } = await host.desktopMediaUrl(sessionId, mediaId);
          const response = await fetch(url);
          if (!response.ok) throw new Error(`media read failed: ${response.status}`);
          return (await response.arrayBuffer()).byteLength;
        },
        { sessionId, mediaId: saved[1]!.asset.media_id! },
      );
      expect(readableBytes).toBeGreaterThan(0);
      await app.close();
      app = await launch('material-import-reopen', profile, env, undefined, locale);
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      page = await app.firstWindow();
      await page.getByRole('button', { name: /^(Open folder|打开文件夹)$/ }).click();
      sessionId = await chosenSessionId(app);
      const readback = await page.evaluate(
        async ({ sessionId, ids }) => {
          const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
            .jieyuDesktop;
          return Promise.all(
            ids.map((assetId) => host.desktopCall(sessionId, 'assets.get', { assetId })),
          );
        },
        { sessionId, ids: saved.map((value) => value.asset.id) },
      );
      expect(readback).toEqual(saved);
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
