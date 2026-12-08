import { afterEach, expect, it, vi } from 'vitest';
import { decodeTranscriptionAudio } from './mediaAudioDecode';
import { pcmWav } from '../src/desktop/transcriptionAudio';
const { run } = vi.hoisted(() => ({ run: vi.fn() }));
vi.mock('node:util', () => ({ promisify: () => run }));
afterEach(() => run.mockReset());
it('wraps a bounded PCM interval and preserves the requested model format', async () => {
  const samples = Buffer.alloc(16000);
  samples.writeInt16LE(12000, 4);
  run.mockResolvedValueOnce({ stdout: samples });
  const wav = Buffer.from(
    await decodeTranscriptionAudio(
      'ffmpeg',
      'video.mp4',
      1,
      2,
      8000,
      1,
      new AbortController().signal,
    ),
  );
  expect(pcmWav(wav)).toMatchObject({ sampleRate: 8000, channels: 1, duration: 1 });
  expect(wav.readInt16LE(48)).toBe(12000);
  expect(run.mock.calls[0]?.[1]).toEqual(
    expect.arrayContaining([
      '0:a:0',
      'aresample=async=1:first_pts=0,apad=whole_dur=2.000000',
      '1.000000',
    ]),
  );
});
it('rejects over-budget intervals and truncated or malformed decoder output', async () => {
  const signal = new AbortController().signal;
  await expect(
    decodeTranscriptionAudio('ffmpeg', 'a.mp4', 0, 100000, 48000, 2, signal),
  ).rejects.toThrow('range');
  expect(run).not.toHaveBeenCalled();
  for (const stdout of [Buffer.alloc(0), Buffer.alloc(1), Buffer.alloc(100)]) {
    run.mockResolvedValueOnce({ stdout });
    await expect(
      decodeTranscriptionAudio('ffmpeg', 'a.mp4', 0, 1, 16000, 1, signal),
    ).rejects.toThrow('duration');
  }
});
it('discards late output after cancellation', async () => {
  const controller = new AbortController();
  run.mockImplementationOnce(async () => {
    controller.abort();
    return { stdout: Buffer.alloc(32000) };
  });
  await expect(
    decodeTranscriptionAudio('ffmpeg', 'a.mp4', 0, 1, 16000, 1, controller.signal),
  ).rejects.toMatchObject({ name: 'AbortError' });
});
