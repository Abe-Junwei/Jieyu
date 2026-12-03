// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type WaveSurfer from 'wavesurfer.js';
import { useTimelinePlaybackFollow, type PlaybackFollowInput } from './useTimelinePlaybackFollow';
import {
  resetTranscriptionPlaybackClockForTests,
  setTranscriptionPlaybackClock,
} from './transcriptionPlaybackClock';
import {
  readPlaybackScrollMode,
  WAVEFORM_PLAYBACK_SCROLL_KEY,
  writePlaybackScrollMode,
} from '../../utils/waveformPlaybackScrollPreference';

afterEach(() => {
  cleanup();
  localStorage.clear();
  resetTranscriptionPlaybackClockForTests();
});
function setup(enabled = true) {
  const scroll = document.createElement('div'),
    wrapper = document.createElement('div');
  scroll.append(wrapper);
  let time = 10;
  const ws = {
    getCurrentTime: () => time,
    getScroll: () => scroll.scrollLeft,
    getWidth: () => 1000,
    getWrapper: () => wrapper,
    setScroll: (left: number) => {
      scroll.scrollLeft = Math.min(9000, Math.max(0, left));
    },
  } as unknown as WaveSurfer;
  const input: PlaybackFollowInput = {
    playbackScrollEnabled: enabled,
    playbackScrollScope: 'first',
    waveCanvasRef: { current: scroll },
    tierContainerRef: { current: null },
    playerInstanceRef: { current: ws },
    playerIsReady: true,
    playerIsPlaying: true,
    playerDuration: 100,
    selectedMediaUrl: 'blob:first',
    zoomPercent: 1000,
    setZoomPercent: vi.fn(),
    setZoomMode: vi.fn(),
    fitPxPerSec: 10,
    maxZoomPercent: 10000,
    zoomPxPerSec: 100,
    documentSpanSec: 100,
  };
  resetTranscriptionPlaybackClockForTests(10);
  const hook = renderHook((props: PlaybackFollowInput) => useTimelinePlaybackFollow(props), {
    initialProps: input,
  });
  const tick = (next: number) =>
    act(() => {
      time = next;
      setTranscriptionPlaybackClock(next);
    });
  return { ...hook, input, scroll, tick };
}

describe('timeline playback follow state and effects', () => {
  it('keeps manual browsing suspended across playback, seek and loop; explicitly returns', () => {
    const h = setup();
    expect(h.scroll.scrollLeft).toBe(500);
    act(() => h.result.current.suspend());
    h.scroll.scrollLeft = 6000;
    h.tick(11);
    expect(h.scroll.scrollLeft).toBe(6000);
    h.rerender({ ...h.input, playerIsPlaying: false });
    h.tick(3);
    expect(h.scroll.scrollLeft).toBe(6000);
    h.rerender(h.input);
    h.tick(0);
    expect(h.scroll.scrollLeft).toBe(6000);
    expect(h.result.current.suspended).toBe(true);
    act(() => h.result.current.returnToPlayhead());
    expect(h.scroll.scrollLeft).toBe(0);
    h.tick(20);
    expect(h.scroll.scrollLeft).toBe(1500);
  });
  it('persists active choices, distinguishes remote synchronization, and returns once in off', () => {
    const h = setup();
    act(() => h.result.current.suspend());
    h.scroll.scrollLeft = 3000;
    act(() => {
      localStorage.setItem(WAVEFORM_PLAYBACK_SCROLL_KEY, 'page');
      window.dispatchEvent(new StorageEvent('storage', { key: WAVEFORM_PLAYBACK_SCROLL_KEY }));
    });
    expect(h.result.current.mode).toBe('page');
    expect(h.result.current.suspended).toBe(true);
    h.tick(20);
    expect(h.scroll.scrollLeft).toBe(3000);
    act(() => writePlaybackScrollMode('page'));
    expect(h.result.current.suspended).toBe(false);
    expect(h.scroll.scrollLeft).toBe(1850);
    expect(readPlaybackScrollMode()).toBe('page');
    act(() => writePlaybackScrollMode('off'));
    h.tick(40);
    expect(h.scroll.scrollLeft).toBe(1850);
    act(() => h.result.current.returnToPlayhead());
    expect(h.scroll.scrollLeft).toBe(3500);
    h.tick(50);
    expect(h.scroll.scrollLeft).toBe(3500);
    expect(readPlaybackScrollMode()).toBe('off');
  });
  it('resets the session on manuscript change and stops writes after unmount', () => {
    const h = setup();
    act(() => h.result.current.suspend());
    h.rerender({ ...h.input, playbackScrollScope: 'second' });
    expect(h.result.current.suspended).toBe(false);
    h.tick(30);
    expect(h.scroll.scrollLeft).toBe(2500);
    h.unmount();
    h.tick(50);
    expect(h.scroll.scrollLeft).toBe(2500);
  });
  it('keeps the legacy right-edge policy and ignores invalid preferences', () => {
    localStorage.setItem(WAVEFORM_PLAYBACK_SCROLL_KEY, 'invalid');
    expect(readPlaybackScrollMode()).toBe('center');
    const h = setup(false);
    expect(h.scroll.scrollLeft).toBe(850);
    h.tick(0);
    expect(h.scroll.scrollLeft).toBe(850);
    act(() => h.result.current.suspend());
    expect(h.result.current.suspended).toBe(false);
  });
});

it('lets native scrollbar and keyboard browsing suspend before subsequent clock writes', () => {
  const h = setup();
  Object.defineProperties(h.scroll, {
    clientWidth: { value: 1000 },
    scrollWidth: { value: 10000 },
    clientHeight: { value: 120 },
    offsetHeight: { value: 136 },
  });
  act(() => {
    h.scroll.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientY: 125 }));
  });
  h.scroll.scrollLeft = 4000;
  h.tick(20);
  expect(h.scroll.scrollLeft).toBe(4000);
  expect(h.result.current.suspended).toBe(true);
  act(() => h.result.current.returnToPlayhead());
  act(() => {
    h.scroll.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
  });
  h.scroll.scrollLeft = 3000;
  h.tick(30);
  expect(h.scroll.scrollLeft).toBe(3000);
});

it('uses the tier as the scroll source for an extended document', () => {
  const h = setup();
  const tier = document.createElement('div');
  Object.defineProperties(tier, { clientWidth: { value: 1000 }, scrollWidth: { value: 12000 } });
  Object.defineProperty(h.scroll.firstElementChild!, 'scrollWidth', { value: 10000 });
  h.rerender({ ...h.input, documentSpanSec: 120, tierContainerRef: { current: tier } });
  h.tick(95);
  expect(tier.scrollLeft).toBe(9000);
  expect(h.scroll.scrollLeft).toBe(9000);
  act(() => h.result.current.suspend());
  tier.scrollLeft = 10500;
  h.tick(98);
  expect(tier.scrollLeft).toBe(10500);
});

it('reveals an explicit segment without seeking and retains suspension while audio advances', () => {
  const h = setup();
  act(() => h.result.current.revealTime(40));
  expect(h.scroll.scrollLeft).toBe(3500);
  expect(h.input.playerInstanceRef.current?.getCurrentTime()).toBe(10);
  expect(h.result.current.suspended).toBe(true);
  h.tick(11);
  expect(h.scroll.scrollLeft).toBe(3500);
});
