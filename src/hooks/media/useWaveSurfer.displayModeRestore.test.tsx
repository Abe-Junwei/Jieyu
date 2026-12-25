// @vitest-environment jsdom

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

type Handler = (...args: unknown[]) => void;

function makeWs() {
  const handlers = new Map<string, Handler[]>();
  const options = { minPxPerSec: 1 };
  const ws = {
    options,
    on: vi.fn((event: string, cb: Handler) => {
      const list = handlers.get(event) ?? [];
      list.push(cb);
      handlers.set(event, list);
    }),
    load: vi.fn(() => Promise.resolve()),
    setVolume: vi.fn(),
    setPlaybackRate: vi.fn(),
    destroy: vi.fn(),
    getDecodedData: vi.fn(() => null),
    getCurrentTime: vi.fn(() => 0),
    isPlaying: vi.fn(() => false),
    getDuration: vi.fn(() => 60),
    setTime: vi.fn(),
    play: vi.fn(() => Promise.resolve()),
    pause: vi.fn(),
    zoom: vi.fn((value: number) => {
      options.minPxPerSec = value;
    }),
    getScroll: vi.fn(() => 0),
    getWrapper: vi.fn(() => document.createElement('div')),
    setOptions: vi.fn(),
    emit(event: string, ...args: unknown[]) {
      for (const cb of handlers.get(event) ?? []) cb(...args);
    },
  };
  return ws;
}

const { create, instances } = vi.hoisted(() => {
  const instances: ReturnType<typeof makeWs>[] = [];
  const create = vi.fn(() => {
    const ws = makeWs();
    instances.push(ws);
    return ws;
  });
  return { create, instances };
});

vi.mock('wavesurfer.js', () => ({ default: { create } }));
vi.mock('wavesurfer.js/dist/plugins/regions.esm.js', () => ({
  default: { create: () => ({ on: vi.fn(), getRegions: () => [], clearRegions: vi.fn() }) },
}));

import { useWaveSurfer } from './useWaveSurfer';

async function flushFrames() {
  await act(async () => {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
    });
  });
}

describe('useWaveSurfer display-mode rebuild (#506)', () => {
  it('repaints paused desktop audio without reloading or seeking on palette changes', async () => {
    const { result, unmount } = renderHook(() => useWaveSurfer({ mediaUrl: 'blob:palette' }));
    const host = document.createElement('div');
    host.className = 'desktop-tx-wave';
    host.style.color = 'rgb(55, 71, 81)';
    document.body.appendChild(host);
    try {
      act(() => {
        result.current.waveformRef.current = host;
      });
      await flushFrames();
      const ws = instances.at(-1)!;
      act(() => ws.emit('ready'));
      await flushFrames();
      ws.load.mockClear();
      ws.setTime.mockClear();
      document.documentElement.dataset.appearance = 'qing';
      await flushFrames();
      expect(ws.setOptions).toHaveBeenLastCalledWith(
        expect.objectContaining({ waveColor: host.style.color, progressColor: host.style.color }),
      );
      host.style.color = 'rgb(210, 217, 213)';
      document.documentElement.dataset.theme = 'dark';
      await flushFrames();
      expect(ws.setOptions).toHaveBeenLastCalledWith(
        expect.objectContaining({ waveColor: host.style.color, progressColor: host.style.color }),
      );
      expect(instances.at(-1)).toBe(ws);
      expect(ws.load).not.toHaveBeenCalled();
      expect(ws.setTime).not.toHaveBeenCalled();
    } finally {
      unmount();
      delete document.documentElement.dataset.appearance;
      delete document.documentElement.dataset.theme;
      host.remove();
      instances.length = 0;
    }
  });

  it('does not zoom a rebuilt waveform to 1px/s when the caller owns zoom', async () => {
    const { result, unmount } = renderHook(() => useWaveSurfer({ mediaUrl: 'blob:caller-zoom' }));
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      act(() => {
        result.current.waveformRef.current = host;
      });
      await flushFrames();
      const ws = instances.at(-1)!;
      ws.getDecodedData.mockReturnValue({} as never);
      ws.zoom.mockClear();
      act(() => {
        ws.emit('ready');
      });
      await flushFrames();
      expect(ws.zoom).not.toHaveBeenCalled();
    } finally {
      unmount();
      host.remove();
      instances.length = 0;
    }
  });

  it('reapplies an explicit zoomLevel after the ready layout repair', async () => {
    const { result, unmount } = renderHook(() =>
      useWaveSurfer({ mediaUrl: 'blob:explicit-zoom', zoomLevel: 80 }),
    );
    const host = document.createElement('div');
    document.body.appendChild(host);
    try {
      act(() => {
        result.current.waveformRef.current = host;
      });
      await flushFrames();
      const ws = instances.at(-1)!;
      ws.getDecodedData.mockReturnValue({} as never);
      ws.zoom.mockClear();
      act(() => {
        ws.emit('ready');
      });
      await flushFrames();
      expect(ws.zoom).toHaveBeenCalledWith(80);
    } finally {
      unmount();
      host.remove();
      instances.length = 0;
    }
  });

  it('restores playback position and resume after waveform→split on same media', async () => {
    type Props = { mode: 'waveform' | 'split' };
    const { result, rerender } = renderHook(
      ({ mode }: Props) => useWaveSurfer({ mediaUrl: 'blob:same', waveformDisplayMode: mode }),
      { initialProps: { mode: 'waveform' } as Props },
    );

    const host = document.createElement('div');
    document.body.appendChild(host);
    act(() => {
      result.current.waveformRef.current = host;
    });
    await flushFrames();

    expect(instances).toHaveLength(1);
    const first = instances[0]!;
    first.getCurrentTime.mockReturnValue(12);
    first.isPlaying.mockReturnValue(true);

    act(() => {
      first.emit('ready');
    });

    rerender({ mode: 'split' });
    await flushFrames();

    expect(instances.length).toBeGreaterThanOrEqual(2);
    const second = instances[instances.length - 1]!;
    expect(first.destroy).toHaveBeenCalled();

    act(() => {
      second.emit('ready');
    });

    expect(second.setTime).toHaveBeenCalledWith(12);
    expect(second.play).toHaveBeenCalled();
  });

  it('restores segment playback rate after display-mode rebuild (#518)', async () => {
    type Props = { mode: 'waveform' | 'split' };
    const { result, rerender } = renderHook(
      ({ mode }: Props) =>
        useWaveSurfer({
          mediaUrl: 'blob:same-rate',
          waveformDisplayMode: mode,
          segmentPlaybackRate: 0.5,
        }),
      { initialProps: { mode: 'waveform' } as Props },
    );

    const host = document.createElement('div');
    document.body.appendChild(host);
    act(() => {
      result.current.waveformRef.current = host;
    });
    await flushFrames();

    const first = instances[instances.length - 1]!;
    first.getCurrentTime.mockReturnValue(8);
    first.isPlaying.mockReturnValue(true);

    act(() => {
      first.emit('ready');
    });

    act(() => {
      result.current.playRegion(5, 15);
    });
    expect(first.setPlaybackRate).toHaveBeenCalledWith(0.5);

    first.setPlaybackRate.mockClear();

    rerender({ mode: 'split' });
    await flushFrames();

    const second = instances[instances.length - 1]!;
    expect(second).not.toBe(first);

    act(() => {
      second.emit('ready');
    });

    expect(second.setTime).toHaveBeenCalledWith(8);
    expect(second.setPlaybackRate).toHaveBeenCalledWith(0.5);
    expect(second.play).toHaveBeenCalled();
  });
  it.each([false, true])(
    'keeps latest global rate during rebuild unless a segment rate is active (segment=%s)',
    async (segment) => {
      type Props = { mode: 'waveform' | 'split' };
      const { result, rerender, unmount } = renderHook(
        ({ mode }: Props) =>
          useWaveSurfer({
            mediaUrl: 'blob:rate-race',
            waveformDisplayMode: mode,
            segmentPlaybackRate: 0.5,
          }),
        { initialProps: { mode: 'waveform' } as Props },
      );
      const host = document.createElement('div');
      document.body.appendChild(host);
      act(() => {
        result.current.waveformRef.current = host;
      });
      await flushFrames();
      const first = instances[instances.length - 1]!;
      first.getCurrentTime.mockReturnValue(8);
      first.isPlaying.mockReturnValue(true);
      act(() => {
        first.emit('ready');
      });
      if (segment)
        act(() => {
          result.current.playRegion(5, 15);
        });
      rerender({ mode: 'split' });
      await flushFrames();
      const second = instances[instances.length - 1]!;
      expect(second).not.toBe(first);
      expect(second.load).toHaveBeenCalled();
      act(() => {
        result.current.setPlaybackRate(1.5);
      });
      act(() => {
        second.emit('ready');
      });
      expect(second.setPlaybackRate).toHaveBeenLastCalledWith(segment ? 0.5 : 1.5);
      expect(second.setTime).toHaveBeenCalledWith(8);
      expect(second.play).toHaveBeenCalled();
      unmount();
      host.remove();
    },
  );
  it('preserves external zoom during deferred layout repair', async () => {
    const { result } = renderHook(() => useWaveSurfer({ mediaUrl: 'blob:zoom-repair' }));
    const host = document.createElement('div');
    document.body.appendChild(host);
    act(() => {
      result.current.waveformRef.current = host;
    });
    await flushFrames();
    const ws = instances[instances.length - 1]!;
    Object.assign(ws, { getDecodedData: () => ({}) });
    act(() => {
      ws.emit('ready');
      ws.zoom(300);
    });
    await flushFrames();
    expect(ws.zoom).toHaveBeenLastCalledWith(300);
  });
});

it('aborts a pending desktop wave envelope on media switch and starts the new recording normally', async () => {
  const overview = 'jieyu-media://local/long?precomputed-waveform=1';
  let reply: (response: object) => void = () => {};
  let signal: AbortSignal | undefined;
  const fetchPeaks = vi.fn((_url: URL, options: { signal: AbortSignal }) => {
    signal = options.signal;
    return new Promise((resolve) => {
      reply = resolve;
    });
  });
  vi.stubGlobal('fetch', fetchPeaks);
  const host = document.createElement('div');
  document.body.appendChild(host);
  const { result, rerender, unmount } = renderHook(({ mediaUrl }) => useWaveSurfer({ mediaUrl }), {
    initialProps: { mediaUrl: overview },
  });
  try {
    act(() => {
      result.current.waveformRef.current = host;
    });
    await flushFrames();
    const old = instances.at(-1)!;
    expect(fetchPeaks.mock.calls[0]?.[0].searchParams.get('waveform-peaks')).toBe('1');
    expect(old.load).not.toHaveBeenCalled();
    rerender({ mediaUrl: 'blob:short' });
    await flushFrames();
    await act(async () => reply({ ok: true, json: () => ({ peaks: [0, 0.2], durationSec: 600 }) }));
    expect(signal?.aborted).toBe(true);
    expect(old.load).not.toHaveBeenCalled();
    expect(instances.at(-1)?.load).toHaveBeenCalledExactlyOnceWith('blob:short');
  } finally {
    unmount();
    host.remove();
    vi.unstubAllGlobals();
  }
});

it('publishes the renderer clock without an extra frame when the viewport owns scrolling', async () => {
  const { getTranscriptionPlaybackClockSnapshot } =
    await import('../transcription/transcriptionPlaybackClock');
  const host = document.createElement('div');
  document.body.appendChild(host);
  const { result, unmount } = renderHook(() =>
    useWaveSurfer({
      mediaUrl: 'blob:clock-sync',
      autoScrollDuringPlayback: false,
      syncPlaybackClock: true,
    }),
  );
  try {
    act(() => {
      result.current.waveformRef.current = host;
    });
    await flushFrames();
    const ws = instances.at(-1)!;
    act(() => ws.emit('timeupdate', 3.25));
    expect(getTranscriptionPlaybackClockSnapshot()).toBe(3.25);
    act(() => ws.emit('timeupdate', 3.5));
    expect(getTranscriptionPlaybackClockSnapshot()).toBe(3.5);
  } finally {
    unmount();
    host.remove();
  }
});

it.each([
  { playing: true, autoScroll: false, changeMedia: false, expected: 1200 },
  { playing: false, autoScroll: false, changeMedia: false, expected: 1200 },
  { playing: true, autoScroll: true, changeMedia: false, expected: 0 },
  { playing: false, autoScroll: false, changeMedia: true, expected: 0 },
])(
  'restores only same-media externally controlled viewports after deferred zoom (#711): %j',
  async ({ playing, autoScroll, changeMedia, expected }) => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    const { result, rerender, unmount } = renderHook(
      ({ mode, mediaUrl }: { mode: 'waveform' | 'split'; mediaUrl: string }) =>
        useWaveSurfer({
          mediaUrl,
          waveformDisplayMode: mode,
          autoScrollDuringPlayback: autoScroll,
        }),
      { initialProps: { mode: 'waveform', mediaUrl: 'blob:browsed' } },
    );
    try {
      act(() => {
        result.current.waveformRef.current = host;
      });
      await flushFrames();
      const first = instances.at(-1)!;
      first.getScroll.mockReturnValue(1200);
      first.getCurrentTime.mockReturnValue(8);
      first.isPlaying.mockReturnValue(playing);
      act(() => first.emit('ready'));
      rerender({ mode: 'split', mediaUrl: changeMedia ? 'blob:other' : 'blob:browsed' });
      await flushFrames();
      const second = instances.at(-1)!;
      let scrollLeft = 0;
      Object.assign(second, {
        getDecodedData: () => ({}),
        setScroll: (value: number) => {
          scrollLeft = value;
        },
      });
      second.getScroll.mockImplementation(() => scrollLeft);
      // Model renderer zoom resetting a rebuilt viewport before restoring its scroll.
      second.zoom.mockImplementation((value) => {
        second.options.minPxPerSec = value;
        scrollLeft = 0;
      });
      act(() => {
        second.emit('ready');
        second.zoom(100);
      });
      await flushFrames();
      expect(second.getScroll()).toBe(expected);
      if (changeMedia) expect(second.setTime).not.toHaveBeenCalled();
      else expect(second.setTime).toHaveBeenCalledWith(8);
      expect(second.play).toHaveBeenCalledTimes(playing && !changeMedia ? 1 : 0);
    } finally {
      unmount();
      host.remove();
    }
  },
);

it('pauses shared external video on manuscript switch and releases src on unmount', async () => {
  instances.length = 0;
  const video = document.createElement('video');
  const pause = vi.spyOn(video, 'pause').mockImplementation(() => {});
  const load = vi.spyOn(video, 'load').mockImplementation(() => {});
  const { result, rerender, unmount } = renderHook(
    ({ scope }) =>
      useWaveSurfer({ mediaUrl: 'blob:shared', mediaElement: video, playbackScope: scope }),
    { initialProps: { scope: 'one' } },
  );
  const host = document.createElement('div');
  document.body.append(host);
  act(() => {
    result.current.waveformRef.current = host;
  });
  await flushFrames();
  const first = instances.at(-1)!;
  first.getCurrentTime.mockReturnValue(12);
  first.isPlaying.mockReturnValue(true);
  act(() => first.emit('ready'));
  video.src = 'blob:shared';
  rerender({ scope: 'two' });
  await flushFrames();
  const second = instances.at(-1)!;
  act(() => second.emit('ready'));
  expect(pause).toHaveBeenCalled();
  expect(video.getAttribute('src')).toBe('blob:shared');
  expect(second.setTime).not.toHaveBeenCalled();
  expect(second.play).not.toHaveBeenCalled();
  unmount();
  expect(video.hasAttribute('src')).toBe(false);
  expect(load).toHaveBeenCalled();
  host.remove();
});

it('keeps the external media source across a display-mode rebuild', async () => {
  instances.length = 0;
  const video = document.createElement('video');
  video.setAttribute('src', 'blob:shared-mode');
  const { result, rerender, unmount } = renderHook(
    ({ mode }: { mode: 'waveform' | 'split' }) =>
      useWaveSurfer({
        mediaUrl: 'blob:shared-mode',
        mediaElement: video,
        waveformDisplayMode: mode,
      }),
    { initialProps: { mode: 'waveform' } },
  );
  const host = document.createElement('div');
  document.body.append(host);
  act(() => {
    result.current.waveformRef.current = host;
  });
  await flushFrames();
  const first = instances.at(-1)!;
  act(() => first.emit('ready'));
  rerender({ mode: 'split' });
  await flushFrames();
  expect(instances.length).toBeGreaterThanOrEqual(2);
  expect(video.getAttribute('src')).toBe('blob:shared-mode');
  unmount();
  expect(video.hasAttribute('src')).toBe(false);
  host.remove();
});
