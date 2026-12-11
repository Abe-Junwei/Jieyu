import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { expect, test } from '@playwright/test';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import {
  chosenSessionId,
  launch,
  rememberChosenSession,
  stubFolderDialog,
} from './project-flow.fixtures';

const frameStartsMs = [0, 100, 250, 450, 600, 800, 1000, 1250, 1550, 1800];
const selectFrames =
  "select='eq(n,0)+eq(n,2)+eq(n,5)+eq(n,9)+eq(n,12)+eq(n,16)+eq(n,20)+eq(n,25)+eq(n,31)+eq(n,36)'";

function run(binary: string, args: string[]) {
  return execFileSync(binary, ['-v', 'error', ...args], { timeout: 30_000 });
}

function picture(probe: string, file: string) {
  const data = JSON.parse(
    run(probe, [
      '-select_streams',
      'v:0',
      '-show_frames',
      '-show_format',
      '-show_entries',
      'frame=best_effort_timestamp_time,duration_time:format=start_time,duration',
      '-of',
      'json',
      file,
    ]).toString(),
  ) as {
    frames: { best_effort_timestamp_time: string; duration_time: string }[];
    format: { start_time: string; duration: string };
  };
  const start = Number(data.format.start_time);
  return {
    frames: data.frames.map((frame) =>
      Math.round((Number(frame.best_effort_timestamp_time) - start) * 1000),
    ),
    end: Math.round(
      (Number(data.frames.at(-1)!.best_effort_timestamp_time) +
        Number(data.frames.at(-1)!.duration_time) -
        start) *
        1000,
    ),
    duration: Number(data.format.duration),
  };
}

function audibleInterval(ffmpeg: string, file: string, track: number, initialGapMs = 0) {
  const pcm = run(ffmpeg, [
    '-i',
    file,
    '-map',
    `0:a:${track}`,
    '-c:a',
    'pcm_s16le',
    '-f',
    's16le',
    '-',
  ]);
  // At 48 kHz there are 48 signed 16-bit samples per millisecond.
  let start = -1,
    end = -1;
  for (let ms = 0; (ms + 1) * 96 <= pcm.length; ms += 1) {
    for (let offset = ms * 96; offset < (ms + 1) * 96; offset += 2) {
      if (Math.abs(pcm.readInt16LE(offset)) < 512) continue;
      if (start < 0) start = ms + initialGapMs;
      end = ms + initialGapMs;
      break;
    }
  }
  expect(start).toBeGreaterThanOrEqual(initialGapMs);
  return [start, end];
}

test('development video proxy timelines', async ({}, info) => {
  const ffmpeg = process.env.JIEYU_DESKTOP_TEST_FFMPEG_PATH;
  const generator = process.env.JIEYU_DESKTOP_TEST_FFMPEG_GENERATOR_PATH;
  const encoder = process.env.JIEYU_VIDEO_PROXY_TEST_ENCODER;
  const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  test.skip(!encoder, 'requires the development proxy toolchain');
  if (!ffmpeg || !generator || !seed || !encoder)
    throw new Error('proxy validation inputs missing');
  const ffprobe = join(dirname(ffmpeg), process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
  const root = mkdtempSync(join(tmpdir(), 'jieyu-video-proxy-'));
  const project = join(root, 'project');
  const source = join(root, 'vfr-prores.mov');
  const positive = join(root, 'cfr-avc.mkv');
  const negative = join(root, 'vfr-avc-dual-audio.mkv');
  const remux = join(root, 'remux.mp4');
  const rejected = join(root, 'unsafe-remux.mp4');
  const transcode = join(root, 'transcode.mp4');
  const video = ['-y', '-f', 'lavfi', '-i', 'testsrc2=size=160x96:rate=20:duration=2'];
  const audio = [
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
  ];
  const tracks = ['-map', '0:v:0', '-map', '1:a:0', '-map', '2:a:0'];
  const variable = ['-vf', selectFrames, '-fps_mode', 'vfr'];
  const input = (file: string) => [
    '-y',
    '-copyts',
    '-start_at_zero',
    '-i',
    file,
    '-map',
    '0:v:0',
    '-map',
    '0:a?',
  ];
  const output = (file: string) => [
    '-movflags',
    '+faststart',
    '-avoid_negative_ts',
    'disabled',
    file,
  ];
  try {
    run(generator, [...video, '-an', '-c:v', 'libx264', '-bf', '0', positive]);
    run(generator, [
      ...video,
      ...audio,
      ...tracks,
      ...variable,
      '-c:v',
      'libx264',
      '-bf',
      '3',
      '-c:a',
      'aac',
      '-output_ts_offset',
      '4',
      negative,
    ]);
    run(generator, [
      ...video,
      ...audio,
      ...tracks,
      '-vf',
      `${selectFrames},settb=1/1000,setpts='PTS+3*eq(N,2)'`,
      '-fps_mode',
      'vfr',
      '-enc_time_base:v',
      'filter',
      '-c:v',
      'prores',
      '-profile:v',
      '2',
      '-c:a',
      'pcm_s16le',
      '-output_ts_offset',
      '4',
      source,
    ]);
    run(ffmpeg, [...input(positive), '-c', 'copy', ...output(remux)]);
    run(ffmpeg, [...input(negative), '-c', 'copy', ...output(rejected)]);
    const beforeRemux = picture(ffprobe, positive);
    const afterRemux = picture(ffprobe, remux);
    const beforeNegative = picture(ffprobe, negative);
    const afterNegative = picture(ffprobe, rejected);
    console.log('Remux frame and endpoint comparisons', {
      beforeRemux,
      afterRemux,
      beforeNegative,
      afterNegative,
    });
    expect(afterRemux).toEqual(beforeRemux);
    expect(beforeNegative.frames).toEqual(frameStartsMs);
    expect(afterNegative.frames).toEqual(frameStartsMs);
    expect(beforeNegative.end).toBe(1850);
    expect(afterNegative.end).not.toBe(beforeNegative.end);

    run(ffmpeg, [
      ...input(source),
      '-c:v',
      encoder,
      '-pix_fmt',
      'nv12',
      '-b:v',
      '1500k',
      '-fps_mode',
      'passthrough',
      '-enc_time_base:v',
      'demux',
      '-af',
      'aresample=async=1:first_pts=0',
      '-c:a',
      'aac',
      ...output(transcode),
    ]);
    const before = picture(ffprobe, source);
    const after = picture(ffprobe, transcode);
    const originalAudio = [
      audibleInterval(ffmpeg, source, 0, 200),
      audibleInterval(ffmpeg, source, 1, 100),
    ];
    const candidateAudio = [
      audibleInterval(ffmpeg, transcode, 0),
      audibleInterval(ffmpeg, transcode, 1),
    ];
    console.log('Transcode frame, endpoint and audio comparisons (ms)', {
      before,
      after,
      originalAudio,
      candidateAudio,
    });

    // Exercise native playback even if the tool passed probe validation; the container can still seek differently.
    cpSync(seed, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
    const app = await launch('packaged-video-proxy', join(root, 'profile'));
    try {
      const page = await app.firstWindow();
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|Open folder)$/ })
        .click();
      const session = await chosenSessionId(app);
      const previews = [
        { file: remux, length: 2, seeks: [0.05, 1, 1.95] },
        { file: transcode, length: 1.85, seeks: [0.1, 0.45, 1.8] },
      ];
      for (const { file } of previews) {
        await stubFolderDialog(app, file);
        await page.evaluate(
          async ({ session, filename }) => {
            const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
              .jieyuDesktop;
            const candidate = await host.chooseProjectAsset(session);
            if ('cancelled' in candidate) throw new Error('fixture cancelled');
            await host.desktopCall(session, 'assets.import', {
              candidateId: candidate.candidateId,
              operationId: crypto.randomUUID(),
              association: null,
              choice: { kind: 'new', information: { displayName: filename } },
            });
          },
          { session, filename: basename(file) },
        );
      }
      await page.getByRole('tab', { name: 'Project materials', exact: true }).click();
      for (const { file, length, seeks } of previews) {
        await page.getByRole('button', { name: basename(file), exact: true }).click();
        const dialog = page.getByRole('dialog').last();
        const media = dialog.locator('video');
        await expect(media).toBeVisible();
        await expect
          .poll(() => media.evaluate((element: HTMLVideoElement) => element.duration))
          .toBeCloseTo(length, 3);
        for (const seek of seeks) {
          const actual = await media.evaluate(
            (element: HTMLVideoElement, time) =>
              new Promise<number | null>((done) => {
                let callback = 0;
                const expiry = setTimeout(() => {
                  element.cancelVideoFrameCallback(callback);
                  done(null);
                }, 3000);
                const observe = (_now: number, data: VideoFrameCallbackMetadata) => {
                  if (Math.abs(data.mediaTime - time) >= 0.001) {
                    callback = element.requestVideoFrameCallback(observe);
                    return;
                  }
                  clearTimeout(expiry);
                  done(data.mediaTime);
                };
                callback = element.requestVideoFrameCallback(observe);
                element.currentTime = time + 0.02;
              }),
            seek,
          );
          expect(actual, `${basename(file)} frame at ${seek} s`).not.toBeNull();
          expect(actual!).toBeCloseTo(seek, 3);
        }
        await page.keyboard.press('Escape');
        await expect(dialog).toHaveCount(0);
      }
    } finally {
      await app.close();
    }
    await info.attach('proxy-timelines', {
      contentType: 'application/json',
      body: JSON.stringify(
        {
          beforeRemux,
          afterRemux,
          beforeNegative,
          afterNegative,
          before,
          after,
          originalAudio,
          candidateAudio,
        },
        null,
        2,
      ),
    });
    expect(before.frames).toEqual([0, 100, 253, ...frameStartsMs.slice(3)]);
    expect(before.end).toBe(1850);
    expect(after).toEqual(before);
    expect(originalAudio.map(([start]) => start)).toEqual([200, 100]);
    originalAudio.forEach((interval, i) => {
      interval.forEach((point, j) =>
        expect(Math.abs(point - candidateAudio[i]![j]!)).toBeLessThanOrEqual(2),
      );
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
