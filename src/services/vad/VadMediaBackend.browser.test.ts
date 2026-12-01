// @vitest-environment jsdom
/**
 * VadMediaBackend.browser — 引擎标签必须真实反映本次检测 | engine label must reflect the real detection
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { detectWithEngine, initMock, resetMock, startStream, constructed } = vi.hoisted(() => ({
  detectWithEngine: vi.fn(),
  initMock: vi.fn(),
  resetMock: vi.fn(),
  startStream: vi.fn(),
  constructed: { count: 0 },
}));

vi.mock('./WhisperXVadService', () => ({
  WhisperXVadService: class MockWhisperXVadService {
    constructor() {
      constructed.count += 1;
    }
    init = initMock;
    detectSpeechSegmentsWithEngine = detectWithEngine;
    resetState = resetMock;
    startStreamingDetection = startStream;
    dispose = vi.fn();
  },
}));

import { DESKTOP_VAD_MAX_DURATION_SEC, getVadMediaBackend } from './VadMediaBackend';
import './VadMediaBackend.browser';

describe('BrowserVadMediaBackend engine label', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        headers: { get: () => '16' },
        arrayBuffer: async () => new ArrayBuffer(16),
      })),
    );
    class FakeAudioContext {
      decodeAudioData = vi.fn(async () => ({ duration: 2 }) as AudioBuffer);
      close = vi.fn(async () => undefined);
    }
    vi.stubGlobal('AudioContext', FakeAudioContext);
    (window as unknown as { AudioContext: unknown }).AudioContext = FakeAudioContext;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('Silero 初始化失败、能量降级时 engine 为 energy | reports energy when Silero init fails and energy VAD runs', async () => {
    initMock.mockRejectedValueOnce(new Error('VAD init failed'));
    detectWithEngine.mockResolvedValueOnce({ segments: [{ start: 0, end: 1 }], engine: 'energy' });

    const backend = getVadMediaBackend();
    expect(backend).toBeDefined();
    const result = await backend!.run({ mediaId: 'm1', mediaUrl: 'blob:m1' });

    expect(result.engine).toBe('energy');
    expect(result.segments).toEqual([{ start: 0, end: 1 }]);
    expect(result.durationSec).toBe(2);
  });

  it('Silero 实际产出结果时 engine 为 silero | reports silero when Silero produced the segments', async () => {
    initMock.mockResolvedValueOnce(undefined);
    detectWithEngine.mockResolvedValueOnce({
      segments: [{ start: 0, end: 1, confidence: 0.9 }],
      engine: 'silero',
    });

    const result = await getVadMediaBackend()!.run({ mediaId: 'm2', mediaUrl: 'blob:m2' });

    expect(result.engine).toBe('silero');
  });

  it('复用同一个服务检测下一段媒体，且不 reset | reuses one service for the next media and does not reset', async () => {
    initMock.mockResolvedValue(undefined);
    detectWithEngine.mockResolvedValue({ segments: [], engine: 'silero' });
    const backend = getVadMediaBackend()!;
    await backend.run({ mediaId: 'seq-a', mediaUrl: 'blob:seq-a' });
    const constructedAfterFirst = constructed.count;
    await backend.run({ mediaId: 'seq-b', mediaUrl: 'blob:seq-b' });

    expect(constructed.count).toBe(constructedAfterFirst);
    expect(detectWithEngine).toHaveBeenCalledTimes(2);
    expect(resetMock).not.toHaveBeenCalled();
  });

  it('rejects unavailable or over-budget desktop duration before loading media or the worker', async () => {
    const backend = getVadMediaBackend()!;
    const recording = { mediaId: 'desktop', mediaUrl: 'jieyu-media://local/token' };
    await expect(backend.run(recording)).rejects.toMatchObject({ reason: 'unavailable' });
    await expect(backend.run({ ...recording, durationSec: Number.NaN })).rejects.toMatchObject({
      reason: 'unavailable',
    });
    await expect(
      backend.run({ ...recording, durationSec: DESKTOP_VAD_MAX_DURATION_SEC + 0.01 }),
    ).rejects.toMatchObject({ reason: 'over-limit' });
    expect(fetch).not.toHaveBeenCalled();
    expect(initMock).not.toHaveBeenCalled();

    detectWithEngine.mockResolvedValueOnce({ segments: [], engine: 'silero' });
    await expect(
      backend.run({ ...recording, durationSec: DESKTOP_VAD_MAX_DURATION_SEC }),
    ).resolves.toMatchObject({ engine: 'silero' });
  });

  it('never passes an unexpectedly long decoded recording to inference', async () => {
    const close = vi.fn();
    vi.stubGlobal(
      'AudioContext',
      class {
        decodeAudioData = async () => ({ duration: DESKTOP_VAD_MAX_DURATION_SEC + 1 });
        close = close;
      },
    );
    await expect(
      getVadMediaBackend()!.run({
        mediaId: 'changed',
        mediaUrl: 'jieyu-media://local/token',
        durationSec: 2,
      }),
    ).rejects.toMatchObject({ reason: 'over-limit' });
    expect(detectWithEngine).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledOnce();
  });

  it('feeds signed PCM across odd reads and waits for consumption before reading again', async () => {
    const durationSec = DESKTOP_VAD_MAX_DURATION_SEC + 1;
    const tail = new Uint8Array(durationSec * 32000 - 3);
    tail[0] = 0x40;
    const read = vi
      .fn()
      .mockResolvedValueOnce({ done: false, value: Uint8Array.of(0, 0xc0, 0) })
      .mockResolvedValueOnce({ done: false, value: tail })
      .mockResolvedValueOnce({ done: true });
    vi.mocked(fetch).mockResolvedValueOnce({
      ok: true,
      body: {
        getReader: () => ({
          read,
          cancel: vi.fn().mockResolvedValue(undefined),
          releaseLock: vi.fn(),
        }),
      },
    } as unknown as Response);
    let acknowledge!: () => void;
    const sendChunk = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise<void>((resolve) => {
            acknowledge = resolve;
          }),
      )
      .mockResolvedValue(undefined);
    const finish = vi.fn().mockResolvedValue([{ start: 1, end: 3 }]);
    startStream.mockReturnValueOnce({ sendChunk, finish, cancel: vi.fn() });

    const result = getVadMediaBackend()!.run(
      {
        mediaId: 'long',
        mediaUrl: 'jieyu-media://local/token?precomputed-waveform=1',
        durationSec,
      },
      { desktopContinuous: true },
    );
    await vi.waitFor(() => expect(sendChunk).toHaveBeenCalledOnce());
    expect(read).toHaveBeenCalledOnce();
    expect(sendChunk.mock.calls[0]?.[0][0]).toBe(-0.5);
    acknowledge();
    await expect(result).resolves.toEqual({
      engine: 'silero',
      durationSec,
      segments: [{ start: 1, end: 3 }],
    });
    expect(sendChunk.mock.calls[1]?.[0][0]).toBe(0.5);
    expect(finish).toHaveBeenCalledOnce();
    expect(vi.mocked(fetch).mock.calls[0]?.[0]).toMatchObject({
      search: '?precomputed-waveform=1&vad-pcm=1',
    });
    expect(detectWithEngine).not.toHaveBeenCalled();
  });
});
