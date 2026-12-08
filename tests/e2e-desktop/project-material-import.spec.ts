import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import type { ProjectTranscriptionResult } from '../../src/desktop/transcriptionTypes';
import type { AssetSnapshot } from '../../src/db/desktop/projectAssets';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  desktopCall,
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
    generate(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.25', '-c:a', 'pcm_s16le', audio]);
    generate([
      '-f',
      'lavfi',
      '-i',
      'color=size=32x32:duration=2',
      '-i',
      audio,
      '-c:v',
      'mpeg4',
      '-c:a',
      'aac',
      '-t',
      '2',
      video,
    ]);
    generate(['-f', 'lavfi', '-i', 'color=size=32x32:duration=1', '-c:v', 'mpeg4', '-an', silent]);
    writeFileSync(corrupt, 'invalid media');
    const received: { rate: number; channels: number; bytes: number; nonzero: boolean }[] = [];
    const server = createServer(async (req, res) => {
      if (req.url === '/health') {
        res.end(
          JSON.stringify({
            jieyu: '1',
            status: 'ok',
            model: { id: 'org.example.material', version: '1' },
          }),
        );
        return;
      }
      try {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(Buffer.from(chunk));
        const form = await new Response(Buffer.concat(chunks), {
          headers: { 'Content-Type': req.headers['content-type']! },
        }).formData();
        const request = JSON.parse(String(form.get('request')));
        const audio = form.get('audio');
        if (!(audio instanceof Blob)) throw new Error('missing model audio');
        const bytes = Buffer.from(await audio.arrayBuffer());
        received.push({
          rate: bytes.readUInt32LE(24),
          channels: bytes.readUInt16LE(22),
          bytes: bytes.readUInt32LE(40),
          nonzero: bytes.subarray(44).some((value) => value !== 0),
        });
        res.end(
          JSON.stringify({
            jieyu: '1',
            requestId: request.requestId,
            status: 'ok',
            model: { id: 'org.example.material', version: '1' },
            result: {
              segments: received.at(-1)!.nonzero
                ? [{ start: 0, end: 0.5, text: 'synthetic video candidate' }]
                : [],
            },
          }),
        );
      } catch {
        res.statusCode = 400;
        res.end('{}');
      }
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('model port missing');
    const declaration = join(root, 'jieyu-model.json');
    writeFileSync(
      declaration,
      JSON.stringify({
        id: 'org.example.material',
        name: 'Synthetic material test',
        version: '1',
        minJieyuProtocol: '1',
        license: 'MIT',
        capabilities: { transcribe: { wordTimestamps: false, maxAudioSec: 0.5 } },
        audio: { accept: [{ format: 'wav-pcm16', sampleRate: 16000, channels: 1 }] },
        transport: {
          kind: 'http',
          baseUrl: `http://127.0.0.1:${address.port}`,
          timeoutSecPerChunk: 5,
        },
      }),
    );
    const profile = join(root, 'profile');
    const env = { JIEYU_DESKTOP_FFMPEG_PATH: decoder };
    let app = await launch('material-import', profile, env, undefined, locale);
    try {
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      let page = await app.firstWindow();
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
        .click();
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
      const playback = await page.evaluate(
        async ({ sessionId, mediaId }) => {
          const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
            .jieyuDesktop;
          const { url } = await host.desktopMediaUrl(sessionId, mediaId);
          const peaksUrl = new URL(url);
          peaksUrl.searchParams.set('waveform-peaks', '1');
          const peaks = await fetch(peaksUrl);
          if (!peaks.ok) throw new Error(`video waveform failed: ${peaks.status}`);
          const waveform = (await peaks.json()) as { durationSec: number; peaks: number[] };
          const pcmUrl = new URL(url);
          pcmUrl.searchParams.set('vad-pcm', '1');
          const pcm = await fetch(pcmUrl);
          if (!pcm.ok) throw new Error(`video PCM failed: ${pcm.status}`);
          const pcmData = new Uint8Array(await pcm.arrayBuffer());
          const pcmBytes = pcmData.byteLength;
          const samplesUrl = new URL(url);
          samplesUrl.searchParams.set('waveform-samples', '1');
          samplesUrl.searchParams.set('start', '1');
          samplesUrl.searchParams.set('length', '1');
          const samplesResponse = await fetch(samplesUrl);
          if (!samplesResponse.ok)
            throw new Error(`video samples failed: ${samplesResponse.status}`);
          const samples = new Uint8Array(await samplesResponse.arrayBuffer());
          const tileUrl = new URL(url);
          tileUrl.searchParams.set('spectrogram-tile', '1');
          tileUrl.searchParams.set('start', '1.5');
          tileUrl.searchParams.set('length', '0.5');
          tileUrl.searchParams.set('columns', '32');
          const tileResponse = await fetch(tileUrl);
          if (!tileResponse.ok) throw new Error(`video spectrum failed: ${tileResponse.status}`);
          const tile = new Uint8Array(await tileResponse.arrayBuffer());
          const audio = new Audio(url);
          audio.muted = true;
          try {
            await audio.play();
            await new Promise((resolve) => setTimeout(resolve, 150));
            return {
              waveform,
              samplesBytes: samples.byteLength,
              samplesTailSilent: samples
                .subarray(samples.length - 48000)
                .every((value) => value === 0),
              tileHeader: Array.from(tile.subarray(0, 8)),
              pcmBytes,
              time: audio.currentTime,
              duration: audio.duration,
              tailSilent: pcmData.subarray(pcmData.length - 8000).every((value) => value === 0),
            };
          } finally {
            audio.pause();
            audio.removeAttribute('src');
            audio.load();
          }
        },
        { sessionId, mediaId: saved[1]!.asset.media_id! },
      );
      expect(playback.waveform.durationSec).toBeCloseTo(2, 1);
      expect(playback.waveform.peaks.some((value) => Math.abs(value) > 0)).toBe(true);
      expect(playback.pcmBytes).toBeGreaterThanOrEqual(60000);
      expect(playback.pcmBytes).toBeLessThanOrEqual(68000);
      expect(playback.time).toBeGreaterThan(0);
      expect(playback.duration).toBeCloseTo(2, 1);
      expect(playback.tailSilent).toBe(true);
      expect(playback.samplesBytes).toBe(96000);
      expect(playback.samplesTailSilent).toBe(true);
      expect(playback.tileHeader).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
      expect(playback.waveform.peaks.slice(-10).every((value) => value === 0)).toBe(true);
      const manuscript = await desktopCall<{ id: string }>(page, sessionId, 'manuscripts.create', {
        title: { und: 'Video consumer' },
        mediaId: saved[1]!.asset.media_id,
      });
      const layer = await desktopCall<{ id: string }>(page, sessionId, 'layers.create', {
        manuscriptId: manuscript.id,
        key: 'tx',
        name: { und: 'Transcript' },
        tierType: 'time-aligned',
        contentType: 'transcription',
      });
      await stubFolderDialog(app, declaration);
      const run = await page.evaluate(
        async ({ sessionId, manuscriptId, layerId }) => {
          const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
            .jieyuDesktop;
          const model = await host.chooseTranscriptionModel(sessionId);
          if ('cancelled' in model) throw new Error('model cancelled');
          const result = (await host.transcribeProject(sessionId, {
            modelId: model.id,
            manuscriptId,
            layerId,
            start: 0.25,
            end: 0.75,
            requestId: 'material-video-transcription',
          })) as ProjectTranscriptionResult;
          if (result.status !== 'ok' || !result.candidates[0])
            throw new Error(`video transcription failed: ${JSON.stringify(result)}`);
          const tail = await host.transcribeProject(sessionId, {
            modelId: model.id,
            manuscriptId,
            layerId,
            start: 1.5,
            end: 2,
            requestId: 'material-video-tail',
          });
          if (tail.status !== 'ok' || tail.candidates.length !== 0)
            throw new Error('silent video tail did not decode');
          const candidate = result.candidates[0];
          await host.desktopCall(sessionId, 'modelRuns.accept', {
            operationId: crypto.randomUUID(),
            runId: result.runId,
            chunkIndex: candidate.chunkIndex,
            segmentIndex: candidate.segmentIndex,
            mediaStart: candidate.mediaStart,
            mediaEnd: candidate.mediaEnd,
            targetFingerprint: candidate.targetFingerprint,
            text: candidate.text,
          });
          return result;
        },
        { sessionId, manuscriptId: manuscript.id, layerId: layer.id },
      );
      expect(run.candidates[0]).toMatchObject({ mediaStart: 0.25, mediaEnd: 0.75 });
      expect(received).toEqual([
        { rate: 16000, channels: 1, bytes: 16000, nonzero: true },
        { rate: 16000, channels: 1, bytes: 16000, nonzero: false },
      ]);
      await app.close();
      app = await launch('material-import-reopen', profile, env, undefined, locale);
      page = await app.firstWindow();
      const restored = await page.evaluate(async () =>
        (
          window as unknown as { jieyuDesktop: Required<DesktopReadHost> }
        ).jieyuDesktop.restoreStartupProject(),
      );
      if (!('sessionId' in restored) || !restored.sessionId)
        throw new Error('Project did not restore');
      sessionId = restored.sessionId;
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
      const storedMedia = await desktopCall<{ id: string; duration: number }[]>(
        page,
        sessionId,
        'media.list',
        {},
      );
      expect(storedMedia.find((row) => row.id === saved[1]!.asset.media_id)?.duration).toBe(2);
      const mediaDuration = await page.evaluate(
        async ({ sessionId, mediaId }) => {
          const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
            .jieyuDesktop;
          const { url } = await host.desktopMediaUrl(sessionId, mediaId);
          const peaks = new URL(url);
          peaks.searchParams.set('waveform-peaks', '1');
          return ((await (await fetch(peaks)).json()) as { durationSec: number }).durationSec;
        },
        { sessionId, mediaId: saved[1]!.asset.media_id! },
      );
      expect(mediaDuration).toBeCloseTo(2, 3);
      expect(await desktopCall(page, sessionId, 'units.list', { layerId: layer.id })).toMatchObject(
        [{ text: 'synthetic video candidate', startMs: 250, endMs: 750 }],
      );
    } finally {
      await app.close();
      server.closeAllConnections();
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      rmSync(root, { recursive: true, force: true });
    }
  });
}
