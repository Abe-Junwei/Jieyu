import { execFile } from 'node:child_process';
import { accessSync, constants, readFileSync } from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { proxyTimeline, sameSignalWindows } from './videoProxyTimeline';

const run = promisify(execFile);
const limit = 128 * 1024 * 1024;
type Audio = { start: number; end: number; channels: number; rate: number };
export type NativeTimeline = { duration: number; times: number[]; end: number; audio: Audio[] };

export function proresRawHelper(file: string | null): string | null {
  if (process.platform !== 'darwin' || !file) return null;
  try {
    accessSync(file, constants.X_OK);
    return file;
  } catch {
    return null;
  }
}

export function parseNativeTimeline(text: string): NativeTimeline {
  const facts = JSON.parse(text) as NativeTimeline;
  const finite = (n: number) => typeof n === 'number' && Number.isFinite(n);
  if (
    !finite(facts.duration) ||
    facts.duration <= 0 ||
    facts.duration > 3600 ||
    !finite(facts.end) ||
    facts.end <= 0 ||
    facts.end > facts.duration + 0.002 ||
    !Array.isArray(facts.times) ||
    !facts.times.length ||
    facts.times.length > 180_000 ||
    facts.times.some(
      (n, i) => !finite(n) || n < 0 || n >= facts.end || (i > 0 && n <= facts.times[i - 1]!),
    ) ||
    !Array.isArray(facts.audio) ||
    facts.audio.length > 8 ||
    facts.audio.some(
      (a) =>
        !a ||
        !finite(a.start) ||
        !finite(a.end) ||
        a.start < 0 ||
        a.end <= a.start ||
        a.end > facts.duration + 0.002 ||
        !Number.isInteger(a.channels) ||
        a.channels < 1 ||
        a.channels > 8 ||
        !Number.isInteger(a.rate) ||
        a.rate < 8000 ||
        a.rate > 192000,
    )
  )
    throw new Error('native timeline not verified');
  return facts;
}

export async function nativeTimeline(
  helper: string,
  action: 'probe' | 'prepare' | 'verify',
  file: string,
  folder: string,
  signal: AbortSignal,
) {
  const { stdout } = await run(helper, [action, file, folder], {
    timeout: 120_000,
    maxBuffer: 20 * 1024 * 1024,
    signal,
    windowsHide: true,
  });
  return parseNativeTimeline(stdout);
}

export function sameNativeTimeline(source: NativeTimeline, output: NativeTimeline) {
  return (
    Math.abs(source.duration - output.duration) <= 0.002 &&
    Math.abs(source.end - output.end) <= 0.002 &&
    source.times.length === output.times.length &&
    source.times.every((time, i) => Math.abs(time - output.times[i]!) <= 0.0005) &&
    source.audio.length === output.audio.length &&
    source.audio.every((track, i) => {
      const other = output.audio[i]!;
      return (
        track.channels === other.channels &&
        track.rate === other.rate &&
        Math.abs(track.start - other.start) <= 0.002 &&
        Math.abs(track.end - other.end) <= 0.002
      );
    })
  );
}

function pcm(file: string, audio: Audio) {
  const bytes = readFileSync(file);
  const expected = Math.round((audio.end - audio.start) * audio.rate) * audio.channels * 2;
  if (
    bytes.length > limit ||
    bytes.length !== expected + 44 ||
    bytes.toString('ascii', 0, 4) !== 'RIFF' ||
    bytes.toString('ascii', 8, 16) !== 'WAVEfmt ' ||
    bytes.readUInt16LE(20) !== 1 ||
    bytes.readUInt16LE(22) !== audio.channels ||
    bytes.readUInt32LE(24) !== audio.rate ||
    bytes.readUInt16LE(34) !== 16 ||
    bytes.toString('ascii', 36, 40) !== 'data' ||
    bytes.readUInt32LE(40) !== expected
  )
    throw new Error('native PCM not verified');
  return bytes.subarray(44);
}

export async function createProresRawProxy(input: {
  helper: string;
  ffmpeg: string;
  ffprobe: string;
  source: string;
  file: string;
  scratch: string;
  signal: AbortSignal;
  progress: (value: number) => void;
  prepare?: (folder: string) => Promise<NativeTimeline>;
}): Promise<number> {
  const { helper, ffmpeg, ffprobe, source, file, scratch, signal, progress } = input;
  const originalFolder = path.join(scratch, 'native-source');
  const candidateFolder = path.join(scratch, 'native-candidate');
  const original = input.prepare
    ? await input.prepare(originalFolder)
    : await nativeTimeline(helper, 'prepare', source, originalFolder, signal);
  progress(0.45);
  const audioInputs = original.audio.flatMap((track, i) => [
    '-itsoffset',
    String(track.start),
    '-i',
    path.join(originalFolder, `audio-${i}.wav`),
  ]);
  await run(
    ffmpeg,
    [
      '-nostdin',
      '-v',
      'error',
      '-protocol_whitelist',
      'file,pipe',
      '-xerror',
      '-y',
      '-copyts',
      '-start_at_zero',
      '-i',
      path.join(originalFolder, 'video.mp4'),
      ...audioInputs,
      '-map',
      '0:v:0',
      ...original.audio.flatMap((_, i) => ['-map', `${i + 1}:a:0`]),
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-movflags',
      '+faststart',
      '-avoid_negative_ts',
      'disabled',
      file,
    ],
    { timeout: 120_000, maxBuffer: 1024 * 1024, signal, windowsHide: true },
  );
  progress(0.65);
  const candidate = await nativeTimeline(helper, 'verify', file, candidateFolder, signal);
  if (!sameNativeTimeline(original, candidate)) throw new Error('RAW timeline changed');
  for (const [i, audio] of original.audio.entries()) {
    const before = pcm(path.join(originalFolder, `audio-${i}.wav`), audio);
    const after = pcm(path.join(candidateFolder, `audio-${i}.wav`), candidate.audio[i]!);
    if (!sameSignalWindows(before, after, audio.channels)) throw new Error('RAW audio shifted');
  }
  // Check the decoder used by the existing frame controls as well as the native presentation timeline.
  const decoded = await proxyTimeline(ffprobe, file, signal);
  if (
    decoded.times.length !== original.times.length ||
    decoded.times.some((time, i) => Math.abs(time - original.times[i]!) > 0.0005) ||
    Math.abs(decoded.end - original.end) > 0.002
  )
    throw new Error('RAW playback frames changed');
  progress(0.9);
  return original.duration;
}
