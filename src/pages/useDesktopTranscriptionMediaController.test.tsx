/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const player = vi.hoisted(() => ({
  waveformRef: { current: null },
  spectrogramRef: { current: null },
  isReady: true,
  isPlaying: false,
  duration: 2,
  togglePlayback: vi.fn(),
  playRegion: vi.fn(),
  seekTo: vi.fn(),
  seekBySeconds: vi.fn(),
  stop: vi.fn(),
  setVolume: vi.fn(),
  setPlaybackRate: vi.fn(),
  instanceRef: { current: null },
}));

const waveOptions = vi.hoisted(() => ({
  current: null as {
    autoScrollDuringPlayback?: boolean;
    syncPlaybackClock?: boolean;
    onRegionDblClick?: (id: string, start: number, end: number) => void;
    onRegionContextMenu?: (regionId: string, x: number, y: number) => void;
    onRegionClick?: (regionId: string, time: number, event?: MouseEvent) => void;
  } | null,
}));

vi.mock('../hooks/media/useWaveSurfer', () => ({
  useWaveSurfer: (options: {
    autoScrollDuringPlayback?: boolean;
    syncPlaybackClock?: boolean;
    onRegionDblClick?: (id: string, start: number, end: number) => void;
    onRegionContextMenu?: (regionId: string, x: number, y: number) => void;
    onRegionClick?: (regionId: string, time: number, event?: MouseEvent) => void;
  }) => {
    waveOptions.current = options;
    return player;
  },
}));

import { useDesktopTranscriptionMediaController } from './useDesktopTranscriptionMediaController';
import { featureFlags } from '../ai/config/featureFlags';

const units = [
  { id: 'u-a', startTime: 0.4, endTime: 0.8, text: 'two' },
  { id: 'u-b', startTime: 0.8, endTime: 1.2, text: 'three' },
];

afterEach(() => {
  cleanup();
  localStorage.clear();
  player.togglePlayback.mockClear();
  player.playRegion.mockClear();
});

function press(key: string, init: KeyboardEventInit = {}) {
  window.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, ...init }));
}

describe('useDesktopTranscriptionMediaController', () => {
  it('routes waveform double click and overlay requests through the same callback', () => {
    const fit = vi.fn();
    const { result } = renderHook(() => useDesktopTranscriptionMediaController({
      mediaUrl: 'blob:test-audio', units, selectedUnitId: 'u-a',
      tierContainerRef: { current: null }, onSelectUnit: vi.fn(), onRegionDblClick: fit,
    }));
    act(() => waveOptions.current?.onRegionDblClick?.('u-b', 0, 99));
    expect(fit).toHaveBeenCalledWith('u-b');
    fit.mockClear();
    act(() => result.current.fitWaveUnit('u-a'));
    expect(fit).toHaveBeenCalledWith('u-a');
  });

  it('forwards waveform Command and Shift modifiers to selection', () => {
    const select = vi.fn();
    renderHook(() =>
      useDesktopTranscriptionMediaController({
        mediaUrl: 'blob:test-audio',
        units,
        selectedUnitId: null,
        tierContainerRef: { current: null },
        onSelectUnit: select,
      }),
    );
    const event = new MouseEvent('click', { metaKey: true, shiftKey: true });
    waveOptions.current?.onRegionClick?.('u-a', 0.6, event);
    expect(select).toHaveBeenCalledWith('u-a', event);
  });

  it('uses space to resume from the playhead and shift+space to play the selected segment', () => {
    const tier = { current: null };
    const { result } = renderHook(() =>
      useDesktopTranscriptionMediaController({
        mediaUrl: 'blob:test-audio',
        units,
        selectedUnitId: 'u-a',
        tierContainerRef: tier,
        onSelectUnit: vi.fn(),
      }),
    );

    press(' ');
    expect(player.togglePlayback).toHaveBeenCalledOnce();
    expect(player.playRegion).not.toHaveBeenCalled();
    expect(result.current.zoomPercent).toBe(100);

    press(' ', { shiftKey: true });
    expect(player.playRegion).toHaveBeenCalledWith(0.4, 0.8);
    expect(player.togglePlayback).toHaveBeenCalledOnce();

    player.playRegion.mockClear();
    result.current.playSegment();
    expect(player.playRegion).toHaveBeenCalledWith(0.4, 0.8);
  });

  it('seeks to the start on the first waveform click', () => {
    renderHook(() =>
      useDesktopTranscriptionMediaController({
        mediaUrl: 'blob:test-audio',
        units,
        selectedUnitId: null,
        tierContainerRef: { current: null },
        onSelectUnit: vi.fn(),
      }),
    );
    player.seekTo.mockClear();
    waveOptions.current?.onRegionClick?.('u-a', 0.6);
    expect(player.seekTo).toHaveBeenLastCalledWith(0.4);
  });

  it('keeps the clicked time inside a waveform segment', () => {
    renderHook(() =>
      useDesktopTranscriptionMediaController({
        mediaUrl: 'blob:test-audio',
        units,
        selectedUnitId: 'u-a',
        tierContainerRef: { current: null },
        onSelectUnit: vi.fn(),
      }),
    );
    player.seekTo.mockClear();
    waveOptions.current?.onRegionClick?.('u-a', 0.6);
    expect(player.seekTo).toHaveBeenLastCalledWith(0.6);
  });

  it('reads pointer time from the live waveform scroll before React catches up', () => {
    const host = document.createElement('div');
    host.getBoundingClientRect = () => new DOMRect(100, 0, 500, 224);
    const wrapper = document.createElement('div');
    Object.defineProperty(wrapper, 'scrollWidth', { value: 2000 });
    const getScroll = vi.fn(() => 800);
    const { result } = renderHook(() =>
      useDesktopTranscriptionMediaController({
        mediaUrl: 'blob:test-audio',
        units,
        selectedUnitId: null,
        tierContainerRef: { current: null },
        onSelectUnit: vi.fn(),
      }),
    );
    Object.assign(player.waveformRef, { current: host });
    Object.assign(player.instanceRef, {
      current: { getDuration: () => 2, getWrapper: () => wrapper, getScroll },
    });
    expect(result.current.scrollLeftPx).toBe(0);
    expect(result.current.timeAtClientX(300)).toBe(1);
    getScroll.mockReturnValue(1200);
    expect(result.current.timeAtClientX(300)).toBe(1.4);
    Object.assign(player.waveformRef, { current: null });
    Object.assign(player.instanceRef, { current: null });
  });

  it('forwards a waveform segment context menu', () => {
    const onRegionContextMenu = vi.fn();
    renderHook(() =>
      useDesktopTranscriptionMediaController({
        mediaUrl: 'blob:test-audio',
        units,
        selectedUnitId: 'u-a',
        tierContainerRef: { current: null },
        onSelectUnit: vi.fn(),
        onRegionContextMenu,
      }),
    );
    waveOptions.current?.onRegionContextMenu?.('u-a', 12, 8);
    expect(onRegionContextMenu).toHaveBeenCalledWith('u-a', 12, 8);
  });

  it('ignores playback keys while typing', () => {
    renderHook(() =>
      useDesktopTranscriptionMediaController({
        mediaUrl: 'blob:test-audio',
        units,
        selectedUnitId: 'u-a',
        tierContainerRef: { current: null },
        onSelectUnit: vi.fn(),
      }),
    );
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, shiftKey: true }));
    expect(player.togglePlayback).not.toHaveBeenCalled();
    expect(player.playRegion).not.toHaveBeenCalled();
  });
});

it.each([false, true])('zooms and scrolls without media, retained times=%s', async (timed) => {
  const tier = document.createElement('div');
  Object.defineProperty(tier, 'clientWidth', { value: 600 });
  Object.defineProperty(tier, 'scrollWidth', { value: 1200 });
  const ref = { current: tier };
  const oldDuration = player.duration;
  const oldReady = player.isReady;
  player.duration = 0;
  player.isReady = false;
  try {
    const { result } = renderHook(() =>
      useDesktopTranscriptionMediaController({
        mediaUrl: null,
        units: [{ id: 'retained', text: 'body', startTime: 0, endTime: 12, timed }],
        documentSpanSec: 12,
        selectedUnitId: null,
        tierContainerRef: ref,
        onSelectUnit: vi.fn(),
      }),
    );
    expect(result.current.fitPxPerSec).toBe(80);
    expect(result.current.zoomPxPerSec).toBe(80);
    act(() => result.current.zoomToPercent(200));
    expect(result.current.zoomPxPerSec).toBe(160);
    await vi.waitFor(() => expect(tier.scrollLeft).toBe(300));
    expect(result.current.duration).toBe(0);
  } finally {
    player.duration = oldDuration;
    player.isReady = oldReady;
  }
});

it('does not stretch a short text paragraph to fill the viewport', () => {
  const tier = document.createElement('div');
  Object.defineProperty(tier, 'clientWidth', { value: 1200 });
  const ref = { current: tier };
  const { result } = renderHook(() =>
    useDesktopTranscriptionMediaController({
      mediaUrl: null,
      documentSpanSec: 0.4,
      units: [{ id: 'short', startTime: 0, endTime: 0.4, text: '你好', timed: false }],
      selectedUnitId: null,
      tierContainerRef: ref,
      onSelectUnit: vi.fn(),
    }),
  );
  expect(result.current.zoomPxPerSec * 0.4).toBeLessThan(320);
});

it('disables both native scrolling options via the shared option and synchronizes its visual clock', () => {
  const previous = Object.getOwnPropertyDescriptor(
    featureFlags,
    'desktopWaveformPlaybackScrollV1Enabled',
  )!;
  Object.defineProperty(featureFlags, 'desktopWaveformPlaybackScrollV1Enabled', { value: true });
  try {
    renderHook(() =>
      useDesktopTranscriptionMediaController({
        mediaUrl: 'blob:scroll-owner',
        units,
        selectedUnitId: null,
        tierContainerRef: { current: null },
        onSelectUnit: vi.fn(),
      }),
    );
    expect(waveOptions.current?.autoScrollDuringPlayback).toBe(false);
    expect(waveOptions.current?.syncPlaybackClock).toBe(true);
  } finally {
    Object.defineProperty(featureFlags, 'desktopWaveformPlaybackScrollV1Enabled', previous);
  }
});
