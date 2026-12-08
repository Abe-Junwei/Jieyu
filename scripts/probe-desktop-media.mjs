// node --experimental-strip-types scripts/probe-desktop-media.mjs <bundled-ffmpeg> <fixture-ffmpeg>
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { decodeTranscriptionAudio } from '../electron/mediaAudioDecode.ts';
import { pcmWav } from '../src/desktop/transcriptionAudio.js';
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
  for (const duration of [2.499, 2.5, 2.501]) {
    const precise = path.join(folder, `precise-${duration}.wav`);
    generate(['-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=16000:duration=${duration}`, '-c:a', 'pcm_s16le', precise]);
    const result = await probeDesktopMedia(decoder, precise, new AbortController().signal);
    assert.equal(result.status, 'ready');
    assert(Math.abs(result.durationSec - duration) < 0.0001, `${duration}: ${JSON.stringify(result)}`);
    console.log(`precise duration ${duration}: ${result.durationSec}`);
  }
  const partialAudio = path.join(folder, 'partial-audio.wav');
  const partialVideo = path.join(folder, 'picture-2-audio-1.25.mp4');
  generate(['-f', 'lavfi', '-i', 'sine=frequency=440:duration=1.25', '-c:a', 'pcm_s16le', partialAudio]);
  generate(['-f', 'lavfi', '-i', 'color=size=32x32:duration=2', '-i', partialAudio, '-c:v', 'mpeg4', '-c:a', 'aac', '-t', '2', partialVideo]);
  const partial = await probeDesktopMedia(decoder, partialVideo, new AbortController().signal);
  assert.deepEqual(partial, { status: 'ready', durationSec: 2 });
  const partialTail = pcmWav(Buffer.from(await decodeTranscriptionAudio(decoder, partialVideo, 1.5, 2, 16000, 1, new AbortController().signal)));
  assert.equal(partialTail.duration, 0.5);
  assert(partialTail.slice(0, 0.5).subarray(44).every((byte) => byte === 0));
  console.log('nonempty short audio tail: video duration 2s, final 0.5s stays silent');
  const longPicture = path.join(folder, 'picture-8-audio-1.25.mov');
  generate(['-f', 'lavfi', '-i', 'color=size=32x32:duration=8', '-i', partialAudio, '-c:v', 'mpeg4', '-c:a', 'pcm_s16le', '-t', '8', longPicture]);
  assert.deepEqual(await probeDesktopMedia(decoder, longPicture, new AbortController().signal), { status: 'ready', durationSec: 8 });
  assert.deepEqual(await probeDesktopMedia(decoder, longPicture, new AbortController().signal, 'audio'), { status: 'ready', durationSec: 1.25 });
  console.log('replacement bounds: picture 8s, actual audio endpoint 1.25s');
  const delayed = path.join(folder, 'delayed-audio.mp4');
  generate([
    '-f',
    'lavfi',
    '-i',
    'color=size=32x32:duration=1',
    '-itsoffset',
    '0.5',
    '-i',
    audio,
    '-t',
    '1',
    '-c:v',
    'mpeg4',
    '-c:a',
    'aac',
    delayed,
  ]);
  for (const [start, end, audible] of [
    [0, 0.25, false],
    [0.75, 1, true],
  ]) {
    const wav = Buffer.from(
      await decodeTranscriptionAudio(
        decoder,
        delayed,
        start,
        end,
        16000,
        1,
        new AbortController().signal,
      ),
    );
    assert.equal(pcmWav(wav).duration, end - start);
    assert.equal(
      wav.subarray(44).some((value) => value !== 0),
      audible,
    );
  }
  const tail = path.join(folder, 'silent-tail.mp4');
  generate([
    '-f',
    'lavfi',
    '-i',
    'color=size=32x32:duration=2',
    '-i',
    audio,
    '-t',
    '2',
    '-c:v',
    'mpeg4',
    '-c:a',
    'aac',
    tail,
  ]);
  const tailWav = Buffer.from(
    await decodeTranscriptionAudio(decoder, tail, 1.5, 2, 16000, 1, new AbortController().signal),
  );
  assert.equal(pcmWav(tailWav).duration, 0.5);
  assert.equal(
    tailWav.subarray(44).some((value) => value !== 0),
    false,
  );
  console.log('video timeline: silent prefix, audible interval and silent tail preserved');
} finally {
  rmSync(folder, { recursive: true, force: true });
}
