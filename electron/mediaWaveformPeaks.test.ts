import { expect, it } from 'vitest';
import { collectWaveformPeaks } from './mediaWaveformPeaks';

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
