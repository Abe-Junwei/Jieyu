import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { wrapPcm16 } from '../src/desktop/transcriptionAudio.js';

const run = promisify(execFile);

/** Preserve the container clock, including valid video silence before/after its audio. */
export function desktopAudioTimelineFilter(file: string, end: number): string {
  return `aresample=async=1:first_pts=0${isDesktopVideoContainer(file) ? `,apad=whole_dur=${end.toFixed(6)}` : ''}`;
}
export const isDesktopVideoContainer = (file: string): boolean =>
  /\.(mp4|mov|m4v|3gp)$/i.test(file);

// shortcut: decode from the origin to preserve stream offsets; add timestamp-aware seeking if long-source chunk latency becomes material.
export async function decodeTranscriptionAudio(
  command: string,
  file: string,
  start: number,
  end: number,
  sampleRate: number,
  channels: number,
  signal: AbortSignal,
): Promise<Uint8Array> {
  // Keep each decoded model request within the existing 64 MiB audio bound.
  const expected = Math.round((end - start) * sampleRate) * channels * 2;
  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start < 0 ||
    end <= start ||
    !Number.isSafeInteger(sampleRate) ||
    sampleRate < 1 ||
    sampleRate > 192000 ||
    !Number.isSafeInteger(channels) ||
    channels < 1 ||
    channels > 2 ||
    !Number.isSafeInteger(expected) ||
    expected < 2 ||
    expected > 64 * 1024 * 1024
  )
    throw new Error('transcription decode range is invalid');
  signal.throwIfAborted();
  const tolerance = Math.round(0.25 * sampleRate) * channels * 2;
  const { stdout } = await run(
    command,
    [
      '-nostdin',
      '-v',
      'error',
      '-xerror',
      '-protocol_whitelist',
      'file,pipe',
      '-format_whitelist',
      'wav,mp3,mov,aac,flac,ogg,aiff,caf',
      '-i',
      file,
      '-map',
      '0:a:0',
      '-vn',
      '-sn',
      '-dn',
      '-af',
      desktopAudioTimelineFilter(file, end),
      '-ss',
      start.toFixed(6),
      '-t',
      (end - start).toFixed(6),
      '-ac',
      String(channels),
      '-ar',
      String(sampleRate),
      '-f',
      's16le',
      'pipe:1',
    ],
    {
      encoding: 'buffer',
      maxBuffer: expected + tolerance + 65536,
      timeout: 30000,
      windowsHide: true,
      signal,
    },
  );
  signal.throwIfAborted();
  if (
    stdout.length === 0 ||
    stdout.length % (channels * 2) !== 0 ||
    Math.abs(stdout.length - expected) > tolerance
  )
    throw new Error('transcription decode duration does not match');
  const pcm = Buffer.alloc(expected);
  stdout.copy(pcm, 0, 0, Math.min(expected, stdout.length));
  return wrapPcm16(pcm, sampleRate, channels);
}
