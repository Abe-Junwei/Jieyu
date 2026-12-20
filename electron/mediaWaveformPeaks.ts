import { desktopAudioTimelineFilter, isDesktopVideoContainer } from './mediaAudioDecode';
import { spawn } from 'node:child_process';
import { watchDecoder } from './projectMedia';
import {
  DESKTOP_PCM_SAMPLE_RATE as SAMPLE_RATE,
  DESKTOP_PCM_DURATION_TOLERANCE_SEC as DURATION_TOLERANCE_SEC,
  DESKTOP_PEAK_BUCKETS_PER_SEC,
  DESKTOP_PEAK_MAX_DURATION_SEC,
} from '../src/utils/desktopWaveform';

const BUCKET_SIZE = SAMPLE_RATE / DESKTOP_PEAK_BUCKETS_PER_SEC;
const VAD_DECODE_IDLE_TIMEOUT_MS = 300_000;

export async function collectWaveformPeaks(
  chunks: AsyncIterable<Buffer>,
  durationSec: number,
  signal: AbortSignal,
): Promise<number[]> {
  const expected = Math.round(durationSec * SAMPLE_RATE);
  const tolerance = Math.round(DURATION_TOLERANCE_SEC * SAMPLE_RATE);
  let remainder = Buffer.alloc(0);
  let samples = 0;
  let inBucket = 0;
  let min = 0;
  let max = 0;
  const peaks: number[] = [];
  for await (const chunk of chunks) {
    signal.throwIfAborted();
    const bytes = remainder.length === 0 ? chunk : Buffer.concat([remainder, chunk]);
    const end = bytes.length - (bytes.length % 2);
    samples += end / 2;
    if (samples > expected + tolerance)
      throw new Error('Waveform duration exceeds its media basis');
    for (let pos = 0; pos < end; pos += 2) {
      const sample = bytes.readInt16LE(pos) / 32768;
      min = Math.min(min, sample);
      max = Math.max(max, sample);
      if (++inBucket === BUCKET_SIZE) {
        inBucket = 0;
        peaks.push(min, max);
        min = max = 0;
      }
    }
    remainder = Buffer.from(bytes.subarray(end));
  }
  signal.throwIfAborted();
  if (remainder.length !== 0 || samples === 0 || Math.abs(samples - expected) > tolerance) {
    throw new Error('Waveform does not match the media duration');
  }
  if (inBucket !== 0) peaks.push(min, max);
  return peaks;
}

function validateDesktopDecode(durationSec: number): void {
  if (
    !Number.isFinite(durationSec) ||
    durationSec <= 0 ||
    durationSec > DESKTOP_PEAK_MAX_DURATION_SEC
  ) {
    throw new Error('Desktop audio duration is out of range');
  }
}

function spawnDesktopPcm(command: string, file: string, durationSec: number, signal: AbortSignal) {
  signal.throwIfAborted();
  const child = spawn(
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
      // Keep the media timeline when the audio starts later than the video.
      '-af',
      desktopAudioTimelineFilter(file, durationSec),
      ...(isDesktopVideoContainer(file) ? ['-t', durationSec.toFixed(6)] : []),
      '-ac',
      '1',
      '-ar',
      String(SAMPLE_RATE),
      '-f',
      's16le',
      'pipe:1',
    ],
    { stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true, signal },
  );
  watchDecoder(child);
  const exit = new Promise<boolean>((resolve) => {
    child.on('error', () => resolve(false));
    child.once('close', (code) => resolve(code === 0));
  });
  return { stdout: child.stdout, exit };
}

export async function decodeDesktopWaveform(
  command: string,
  file: string,
  durationSec: number,
  signal: AbortSignal,
) {
  validateDesktopDecode(durationSec);
  signal.throwIfAborted();
  const job = new AbortController();
  const controller = AbortSignal.any([signal, job.signal, AbortSignal.timeout(30000)]);
  const { stdout, exit } = spawnDesktopPcm(command, file, durationSec, controller);
  try {
    const peaks = await collectWaveformPeaks(stdout, durationSec, controller);
    if (!(await exit)) throw new Error('Desktop waveform decoder failed');
    return { durationSec, peaks };
  } finally {
    job.abort();
  }
}

export function streamDesktopVadPcm(
  command: string,
  file: string,
  durationSec: number,
  signal: AbortSignal,
) {
  validateDesktopDecode(durationSec);
  signal.throwIfAborted();
  const job = new AbortController();
  const cancellation = AbortSignal.any([signal, job.signal]);
  const { stdout, exit } = spawnDesktopPcm(command, file, durationSec, cancellation);
  const chunks = stdout[Symbol.asyncIterator]();
  const expectedBytes = Math.round(durationSec * SAMPLE_RATE) * 2;
  const tolerance = Math.round(DURATION_TOLERANCE_SEC * SAMPLE_RATE) * 2;
  let bytes = 0;
  return new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        // No timer while the consumer is processing a chunk and has not asked for more.
        const idle = setTimeout(() => {
          job.abort(new DOMException('Desktop VAD decoder made no progress', 'TimeoutError'));
        }, VAD_DECODE_IDLE_TIMEOUT_MS);
        try {
          const next = await chunks.next();
          cancellation.throwIfAborted();
          if (next.done) {
            if (
              !(await exit) ||
              bytes % 2 !== 0 ||
              bytes === 0 ||
              Math.abs(bytes - expectedBytes) > tolerance
            ) {
              throw new Error('Desktop VAD decoder did not produce the expected audio');
            }
            cancellation.throwIfAborted();
            controller.close();
            job.abort();
            return;
          }
          const chunk: Buffer = next.value;
          bytes += chunk.byteLength;
          if (bytes > expectedBytes + tolerance)
            throw new Error('Desktop VAD PCM exceeds its media duration');
          controller.enqueue(chunk);
        } catch (error) {
          const reason: unknown = cancellation.aborted ? cancellation.reason : error;
          job.abort();
          await chunks.return?.().catch(() => undefined);
          throw reason;
        } finally {
          clearTimeout(idle);
        }
      },
      async cancel() {
        job.abort();
        await chunks.return?.().catch(() => undefined);
      },
    },
    { highWaterMark: 0 },
  );
}
