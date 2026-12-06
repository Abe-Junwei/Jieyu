import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { PassThrough } from 'node:stream';
import { afterEach, expect, it, vi } from 'vitest';
import {
  collectWaveformPeaks,
  decodeDesktopWaveform,
  streamDesktopVadPcm,
} from './mediaWaveformPeaks';

vi.mock('node:child_process', async (original) => ({
  ...(await original<typeof import('node:child_process')>()),
  spawn: vi.fn(),
}));

afterEach(() => {
  vi.mocked(spawn).mockReset();
  vi.useRealTimers();
});

function nextDecoder() {
  const stdout = new PassThrough();
  const child = Object.assign(new EventEmitter(), { stdout });
  stdout.on('error', () => undefined);
  let signal: AbortSignal | undefined;
  vi.mocked(spawn).mockImplementationOnce((_command, _args, options) => {
    signal = options?.signal;
    signal?.addEventListener('abort', () => stdout.destroy(signal?.reason as Error), {
      once: true,
    });
    return child as unknown as ReturnType<typeof spawn>;
  });
  return {
    stdout,
    get signal() {
      return signal;
    },
    end() {
      stdout.end();
      child.emit('close', 0);
    },
  };
}

async function* chunked(input: Buffer) {
  for (let offset = 0; offset < input.length; offset += 127) {
    yield input.subarray(offset, offset + 127);
  }
}

it('keeps 50 ms peak buckets identical even across odd byte boundaries and a partial final bucket', async () => {
  const bytes = Buffer.alloc(1701 * 2);
  bytes.writeInt16LE(-16384, 127 * 2);
  bytes.writeInt16LE(8192, 799 * 2);
  bytes.writeInt16LE(16384, 800 * 2);
  bytes.writeInt16LE(-8192, 1700 * 2);
  expect(
    await collectWaveformPeaks(chunked(bytes), 1701 / 16000, new AbortController().signal),
  ).toEqual([-0.5, 0.25, 0, 0.5, -0.25, 0]);
});

it('rejects mismatched media duration and cancelled reads', async () => {
  const signal = new AbortController();
  await expect(
    collectWaveformPeaks(chunked(Buffer.alloc(32000)), 0.5, signal.signal),
  ).rejects.toThrow(/duration/);
  signal.abort();
  await expect(
    collectWaveformPeaks(chunked(Buffer.alloc(32000)), 1, signal.signal),
  ).rejects.toMatchObject({ name: 'AbortError' });
});

it('keeps a VAD stream alive during consumer backpressure and times out a stalled decode', async () => {
  vi.useFakeTimers();
  const decoder = nextDecoder();
  const reader = streamDesktopVadPcm(
    'ffmpeg',
    'slow.mp3',
    1,
    new AbortController().signal,
  ).getReader();
  const first = reader.read();
  decoder.stdout.write(Buffer.alloc(16_000));
  await expect(first).resolves.toMatchObject({ done: false });
  await vi.advanceTimersByTimeAsync(300_001);
  expect(decoder.signal?.aborted).toBe(false);

  const stalled = expect(reader.read()).rejects.toMatchObject({ name: 'TimeoutError' });
  await vi.advanceTimersByTimeAsync(300_001);
  await stalled;
  expect(decoder.signal?.aborted).toBe(true);
});

it('does not interrupt another waveform or VAD request', async () => {
  const waveA = nextDecoder();
  const waveB = nextDecoder();
  const signal = new AbortController().signal;
  const a = decodeDesktopWaveform('ffmpeg', 'a.mp3', 1, signal);
  const b = decodeDesktopWaveform('ffmpeg', 'b.mp3', 1, signal);
  for (const decoder of [waveA, waveB]) {
    expect(decoder.signal?.aborted).toBe(false);
    decoder.stdout.write(Buffer.alloc(32_000));
    decoder.end();
  }
  await expect(Promise.all([a, b])).resolves.toEqual([
    { durationSec: 1, peaks: Array(40).fill(0) },
    { durationSec: 1, peaks: Array(40).fill(0) },
  ]);

  const vadA = nextDecoder();
  const vadB = nextDecoder();
  const readerA = streamDesktopVadPcm('ffmpeg', 'a.mp3', 1, signal).getReader();
  const readerB = streamDesktopVadPcm('ffmpeg', 'b.mp3', 1, signal).getReader();
  expect(vadA.signal?.aborted).toBe(false);
  await readerA.cancel();
  expect(vadA.signal?.aborted).toBe(true);
  expect(vadB.signal?.aborted).toBe(false);
  const read = readerB.read();
  vadB.stdout.write(Buffer.alloc(32_000));
  vadB.end();
  await expect(read).resolves.toMatchObject({ done: false });
  await expect(readerB.read()).resolves.toEqual({ done: true, value: undefined });
});
