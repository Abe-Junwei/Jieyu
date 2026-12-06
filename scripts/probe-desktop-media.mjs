// node --experimental-strip-types scripts/probe-desktop-media.mjs <bundled-ffmpeg> <fixture-ffmpeg>
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { probeDesktopMedia } from '../electron/mediaProbe.ts';

const [decoder, generator] = process.argv.slice(2);
assert(
  decoder && generator,
  'Pass the packaged decoder and a fixture-generating FFmpeg separately',
);
const folder = mkdtempSync(path.join(tmpdir(), 'jieyu-media-probe-'));
try {
  const audio = path.join(folder, 'audio.wav');
  const video = path.join(folder, 'audio-video.mp4');
  const silent = path.join(folder, 'no-audio.mp4');
  const corrupt = path.join(folder, 'corrupt.mp4');
  const generate = (args) =>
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
  for (const [file, expected] of [
    [audio, 'ready'],
    [video, 'ready'],
    [silent, 'no-audio'],
    [corrupt, 'unsupported-or-damaged'],
  ]) {
    const result = await probeDesktopMedia(decoder, file, new AbortController().signal);
    assert.equal(result.status, expected, path.basename(file));
    if (result.status === 'ready') assert(Math.abs(result.durationSec - 1) <= 0.05);
    console.log(`${path.basename(file)}: ${JSON.stringify(result)}`);
  }
} finally {
  rmSync(folder, { recursive: true, force: true });
}
