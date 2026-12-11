import { describe, expect, it } from 'vitest';
import { parseNativeTimeline, sameNativeTimeline } from './proresRaw';
import { sameSignalWindows } from './videoProxyTimeline';

const source = {
  duration: 2,
  end: 2,
  times: [0, 0.1, 0.253, 1.8],
  audio: [{ start: 0, end: 1.9, channels: 2, rate: 48000 }],
};

describe('native RAW acceptance', () => {
  it('keeps actual VFR frame starts and rejects missing or shifted frames', () => {
    expect(parseNativeTimeline(JSON.stringify(source))).toEqual(source);
    expect(sameNativeTimeline(source, structuredClone(source))).toBe(true);
    expect(sameNativeTimeline(source, { ...source, times: [0, 0.1, 0.25, 1.8] })).toBe(false);
    expect(sameNativeTimeline(source, { ...source, times: source.times.slice(1) })).toBe(false);
  });

  it('rejects the 21.333 ms audio truncation even when video is unchanged', () => {
    expect(
      sameNativeTimeline(source, {
        ...source,
        audio: [{ ...source.audio[0]!, end: 1.9 - 0.021333 }],
      }),
    ).toBe(false);
    expect(sameNativeTimeline(source, { ...source, audio: [] })).toBe(false);
  });

  it.each([
    { ...source, times: [0, 0.1, 0.1] },
    { ...source, end: 0 },
    { ...source, times: [0, 2.1] },
    { ...source, audio: [{ ...source.audio[0], channels: 0 }] },
  ])('rejects incomplete native evidence %#', (facts) => {
    expect(() => parseNativeTimeline(JSON.stringify(facts))).toThrow();
  });

  it('rejects audible PCM shifted inside unchanged track boundaries', () => {
    const pcm = Buffer.alloc(32000);
    let seed = 19;
    for (let i = 0; i < pcm.length / 2; i++) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      pcm.writeInt16LE((seed % 20000) - 10000, i * 2);
    }
    const delayed = Buffer.concat([Buffer.alloc(200), pcm.subarray(0, -200)]);
    expect(sameSignalWindows(pcm, Buffer.from(pcm), 2)).toBe(true);
    expect(sameSignalWindows(pcm, delayed, 2)).toBe(false);
  });
});
