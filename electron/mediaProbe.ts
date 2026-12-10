import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
import {
  DESKTOP_MEDIA_PROBE_SAMPLE_RATE,
  hasMovingVideoStream,
} from '../src/desktop/transcriptionAudio.js';
import type { DesktopMediaProbe } from '../src/desktop/mediaQualification';
export type { DesktopMediaProbe } from '../src/desktop/mediaQualification';

/** Decode a bounded sample; a filename or container header alone cannot qualify audio. */
export async function probeDesktopMedia(
  command: string | null,
  file: string,
  signal: AbortSignal,
  durationBasis: 'media' | 'audio' | 'source' = 'media',
): Promise<DesktopMediaProbe> {
  signal.throwIfAborted();
  if (command === null) return { status: 'unavailable' };
  try {
    const decode = (start?: number) =>
      run(
        command,
        [
          '-nostdin',
          '-hide_banner',
          '-v',
          'info',
          '-xerror',
          '-protocol_whitelist',
          'file,pipe',
          '-format_whitelist',
          'wav,mp3,mov,aac,flac,ogg,aiff,caf',
          ...(start === undefined ? [] : ['-ss', start.toFixed(6)]),
          '-i',
          file,
          '-map',
          '0:a:0',
          '-vn',
          '-sn',
          '-dn',
          '-t',
          start === undefined ? '1' : '2',
          '-ac',
          '1',
          '-ar',
          String(DESKTOP_MEDIA_PROBE_SAMPLE_RATE),
          '-af',
          'aresample=async=1:first_pts=0',
          '-f',
          's16le',
          'pipe:1',
        ],
        { encoding: 'buffer', maxBuffer: 128 * 1024, timeout: 15_000, windowsHide: true, signal },
      );
    const { stdout, stderr } = await decode();
    signal.throwIfAborted();
    if (stdout.length === 0 || stdout.length % 2 !== 0) return { status: 'unsupported-or-damaged' };
    // FFmpeg is pinned; keep its bounded metadata parser covered by real-binary probes.
    const movingVideo = hasMovingVideoStream(stderr.toString());
    const useAudioEndpoint =
      durationBasis === 'audio' || (durationBasis === 'source' && !movingVideo);
    const duration = /^  Duration: (\d+):(\d{2}):(\d{2}(?:\.\d+)?)/m.exec(stderr.toString());
    const seconds = duration
      ? Number(duration[1]) * 3600 + Number(duration[2]) * 60 + Number(duration[3])
      : NaN;
    if (!Number.isFinite(seconds) || seconds <= 0) return { status: 'unknown-duration' };
    // The banner rounds to centiseconds. Decode the bounded tail at a known seek position
    // and count PCM samples, retaining leading silence on the media time axis.
    const start = Math.max(0, seconds - 1);
    if (useAudioEndpoint && stdout.length < DESKTOP_MEDIA_PROBE_SAMPLE_RATE * 2)
      return {
        status: 'ready',
        durationSec: stdout.length / (DESKTOP_MEDIA_PROBE_SAMPLE_RATE * 2),
      };
    // A WAV duration estimated from bitrate can overshoot the last PCM packet.
    // The head sample already played; keep the banner length instead of calling the file damaged.
    let tail: Awaited<ReturnType<typeof decode>>;
    try {
      tail = await decode(start);
    } catch (error) {
      signal.throwIfAborted();
      const failure = error as NodeJS.ErrnoException & { killed?: boolean };
      if (
        failure.code === 'ENOENT' ||
        failure.code === 'EACCES' ||
        failure.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ||
        failure.killed
      )
        throw error;
      return useAudioEndpoint
        ? { status: 'unknown-duration' }
        : { status: 'ready', durationSec: seconds };
    }
    signal.throwIfAborted();
    if (tail.stdout.length === 0 && useAudioEndpoint) {
      // Search bounded windows when picture duration extends far beyond the audio stream.
      let low = 0,
        high = start;
      for (let attempt = 0; attempt < 32 && high > low; attempt++) {
        const seek = Math.floor((low + high) * 500000) / 1000000;
        const window = await decode(seek);
        signal.throwIfAborted();
        if (window.stdout.length % 2 !== 0) return { status: 'unknown-duration' };
        if (window.stdout.length === 0) high = seek;
        else if (window.stdout.length < DESKTOP_MEDIA_PROBE_SAMPLE_RATE * 4)
          return {
            status: 'ready',
            durationSec: seek + window.stdout.length / (DESKTOP_MEDIA_PROBE_SAMPLE_RATE * 2),
          };
        else low = seek;
      }
      return { status: 'unknown-duration' };
    }
    if (
      tail.stdout.length === 0 ||
      tail.stdout.length % 2 !== 0 ||
      tail.stdout.length >= DESKTOP_MEDIA_PROBE_SAMPLE_RATE * 4
    )
      return useAudioEndpoint
        ? { status: 'unknown-duration' }
        : { status: 'ready', durationSec: seconds };
    const exact = start + tail.stdout.length / (DESKTOP_MEDIA_PROBE_SAMPLE_RATE * 2);
    if (!useAudioEndpoint && movingVideo && exact < seconds) {
      return { status: 'ready', durationSec: seconds };
    }
    return { status: 'ready', durationSec: exact };
  } catch (error) {
    signal.throwIfAborted();
    const failure = error as NodeJS.ErrnoException & { stderr?: Buffer; killed?: boolean };
    if (
      failure.code === 'ENOENT' ||
      failure.code === 'EACCES' ||
      failure.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ||
      failure.killed
    )
      return { status: 'unavailable' };
    return {
      status: /Stream map .* matches no streams/.test(failure.stderr?.toString() ?? '')
        ? 'no-audio'
        : 'unsupported-or-damaged',
    };
  }
}
