import { Buffer } from 'node:buffer';
import { afterEach, expect, it, vi } from 'vitest';
import { pcmWav, wrapPcm16 } from '../desktop/transcriptionAudio';
import { participantProofClip } from './participantProofClip';

const url = 'jieyu-media://local/preview';
const signal = new AbortController().signal;
afterEach(() => {
  vi.unstubAllGlobals();
});

function guardedWav(startMs: number, endMs: number, rate = 16000) {
  // Distinct samples directly before and after the selection must never reach the player.
  const samples = Buffer.alloc(2 * rate * 2);
  for (let i = 0; i < samples.length / 2; i++)
    samples.writeInt16LE(
      i < (startMs * rate) / 1000 ? -22000 : i >= Math.floor((endMs * rate) / 1000) ? 22000 : 3000,
      i * 2,
    );
  const bytes = wrapPcm16(samples, rate, 1);
  const read = vi.fn(async (source: string, options: RequestInit) => {
    expect(source).toBe(url);
    const range = new Headers(options.headers).get('Range')!;
    const [, first, last] = /^bytes=(\d+)-(\d+)$/.exec(range)!;
    return new Response(Uint8Array.from(bytes.subarray(Number(first), Number(last) + 1)), {
      status: 206,
    });
  });
  vi.stubGlobal('fetch', read);
  return { source: { url, byteSize: bytes.length, previewKind: 'audio' as const }, read };
}

it.each([
  [0, 100, 16000],
  [500, 1500, 16000],
  [1, 2, 16000],
  [1, 19, 44100],
])('only delivers the selected PCM samples for %i–%i ms', async (startMs, endMs, rate) => {
  const { source, read } = guardedWav(startMs, endMs, rate);
  const blob = await participantProofClip(source, startMs, endMs, signal);
  expect(blob.type).toBe('audio/wav');
  const clip = pcmWav(Buffer.from(await blob.arrayBuffer()));
  expect(clip.duration).toBe(
    (Math.floor((endMs * rate) / 1000) - Math.ceil((startMs * rate) / 1000)) / rate,
  );
  const pcm = clip.slice(0, clip.duration).subarray(44);
  const values = new Set<number>();
  for (let i = 0; i < pcm.length; i += 2) values.add(pcm.readInt16LE(i));
  expect([...values]).toEqual([3000]);
  expect(read).toHaveBeenCalled();
});

it('never fetches invalid grants or ranges, or a dismissed preview', async () => {
  const { source, read } = guardedWav(0, 100);
  await expect(
    participantProofClip({ ...source, url: 'https://example.invalid/test' }, 0, 100, signal),
  ).rejects.toThrow();
  await expect(participantProofClip(source, 50, 50, signal)).rejects.toThrow();
  await expect(participantProofClip(source, 0, 100, AbortSignal.abort())).rejects.toThrow();
  expect(read).not.toHaveBeenCalled();
});

it('refuses expired grants and never retries with the full original', async () => {
  const { source, read } = guardedWav(0, 100);
  read.mockResolvedValue(new Response(null, { status: 404 }));
  await expect(participantProofClip(source, 0, 100, signal)).rejects.toThrow();
  expect(read).toHaveBeenCalledTimes(1);
});

it('stops a read in flight when the dialog releases its grant', async () => {
  const { source, read } = guardedWav(0, 100);
  const abort = new AbortController();
  read.mockImplementation(
    async (_url, options) =>
      new Promise<Response>((_, reject) => {
        options.signal!.addEventListener('abort', () => reject(new Error('cancelled')), {
          once: true,
        });
        abort.abort();
      }),
  );
  await expect(participantProofClip(source, 0, 100, abort.signal)).rejects.toThrow();
  expect(read).toHaveBeenCalledTimes(1);
});

it('cannot silently substitute audio for a video with no usable frames', async () => {
  const { source } = guardedWav(0, 100);
  await expect(
    participantProofClip({ ...source, previewKind: 'video' }, 0, 100, signal),
  ).rejects.toThrow();
});
