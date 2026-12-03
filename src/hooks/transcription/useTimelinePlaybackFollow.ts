import { useCallback, useEffect, useRef, useState } from 'react';
import type { UseZoomInput } from '../ui/useZoom';
import { useLatest } from '../ui/useLatest';
import { applyTimelineViewportScroll } from '../../utils/applyTimelineViewportScroll';
import { elementUsesTextFlowLayout } from '../../utils/timelineTextFlowLayout';
import {
  playbackFollowScrollTarget,
  type PlaybackScrollMode,
} from '../../utils/timelinePlaybackFollow';
import {
  readPlaybackScrollMode,
  subscribePlaybackScrollMode,
  writePlaybackScrollMode,
} from '../../utils/waveformPlaybackScrollPreference';
import {
  getTranscriptionPlaybackClockSnapshot,
  subscribeTranscriptionPlaybackClock,
} from './transcriptionPlaybackClock';

export type PlaybackFollowInput = UseZoomInput & {
  playbackScrollEnabled?: boolean;
  playbackScrollScope?: string;
};

export function useTimelinePlaybackFollow(input: PlaybackFollowInput) {
  const [mode, setMode] = useState(readPlaybackScrollMode);
  const [suspended, setSuspended] = useState(false);
  const live = useLatest(input);
  const state = useRef({ mode, suspended: false });
  const scope = input.playbackScrollScope ?? input.selectedMediaUrl;

  const locate = useCallback(
    (requested: PlaybackScrollMode, once = false, time?: number) => {
      const i = live.current;
      const ws = i.playerInstanceRef.current;
      if (!i.playerIsReady || !ws || !(i.zoomPxPerSec > 0)) return;
      const span = i.documentSpanSec ?? i.playerDuration;
      const tier = i.tierContainerRef.current;
      const extended = span > i.playerDuration && tier !== null;
      const width = ws.getWidth();
      const current = extended ? tier.scrollLeft : ws.getScroll();
      const target = playbackFollowScrollTarget({
        mode: requested,
        time: time ?? ws.getCurrentTime(),
        pxPerSec: i.zoomPxPerSec,
        width,
        scrollLeft: current,
        maxScroll: span * i.zoomPxPerSec - width,
        locate: once,
      });
      if (Math.abs(target - current) < 0.01) return;
      const next = applyTimelineViewportScroll({
        tier,
        ws,
        documentSpanSec: span,
        mediaDurSec: i.playerDuration,
        zoomPxPerSec: i.zoomPxPerSec,
        targetScrollLeftPx: target,
      });
      i.onLogicalTimelineScrollSync?.(next.viewportScrollLeftPx);
    },
    [live],
  );

  const [offscreen, setOffscreen] = useState(false);
  const measure = useCallback(() => {
    const i = live.current;
    const ws = i.playerInstanceRef.current;
    if (!i.playbackScrollEnabled || !i.playerIsReady || !ws || !(i.zoomPxPerSec > 0)) {
      setOffscreen(false);
      return;
    }
    const tier = i.tierContainerRef.current;
    const span = i.documentSpanSec ?? i.playerDuration;
    const left = span > i.playerDuration && tier ? tier.scrollLeft : ws.getScroll();
    const x = getTranscriptionPlaybackClockSnapshot() * i.zoomPxPerSec;
    setOffscreen(x < left || x > left + ws.getWidth());
  }, [live]);

  const suspend = useCallback(() => {
    if (
      !live.current.playbackScrollEnabled ||
      state.current.mode === 'off' ||
      state.current.suspended
    )
      return;
    state.current.suspended = true;
    setSuspended(true);
  }, [live]);

  const returnToPlayhead = useCallback(() => {
    state.current.suspended = false;
    setSuspended(false);
    locate('center', true);
  }, [locate]);

  useEffect(() => {
    state.current.suspended = false;
    setSuspended(false);
  }, [scope]);

  useEffect(
    () =>
      subscribePlaybackScrollMode((next, activeChoice) => {
        state.current.mode = next;
        setMode(next);
        if (!activeChoice || !live.current.playbackScrollEnabled) return;
        state.current.suspended = false;
        setSuspended(false);
        if (next !== 'off') locate(next, true);
      }),
    [live, locate],
  );

  useEffect(() => {
    const tick = () => {
      const i = live.current;
      if (i.playbackScrollEnabled) {
        if (!state.current.suspended && state.current.mode !== 'off')
          locate(state.current.mode, false, getTranscriptionPlaybackClockSnapshot());
        return;
      }
      // Legacy callers retain their right-edge page policy, including text-flow bypass.
      if (!i.playerIsPlaying || elementUsesTextFlowLayout(i.tierContainerRef.current)) return;
      const ws = i.playerInstanceRef.current;
      const tier = i.tierContainerRef.current;
      const span = i.documentSpanSec ?? 0;
      if (!ws || (span > i.playerDuration && !tier)) return;
      const left = span > i.playerDuration ? tier!.scrollLeft : ws.getScroll();
      const width = ws.getWidth();
      const time = getTranscriptionPlaybackClockSnapshot();
      if (time * i.zoomPxPerSec <= left + width * 0.85) return;
      const next = applyTimelineViewportScroll({
        tier,
        ws,
        documentSpanSec: span,
        mediaDurSec: i.playerDuration,
        zoomPxPerSec: i.zoomPxPerSec,
        targetScrollLeftPx: time * i.zoomPxPerSec - width * 0.15,
      });
      i.onLogicalTimelineScrollSync?.(next.viewportScrollLeftPx);
    };
    if (input.playerIsPlaying) tick();
    return subscribeTranscriptionPlaybackClock(tick);
  }, [
    input.playerIsPlaying,
    input.playerIsReady,
    input.zoomPxPerSec,
    input.selectedMediaUrl,
    live,
    locate,
  ]);

  useEffect(() => {
    measure();
    return subscribeTranscriptionPlaybackClock(measure);
  }, [
    measure,
    input.playbackScrollEnabled,
    input.playerIsReady,
    input.zoomPxPerSec,
    input.selectedMediaUrl,
  ]);

  useEffect(() => {
    if (!input.playbackScrollEnabled || !input.playerIsReady) return;
    const ws = input.playerInstanceRef.current;
    const scroll = ws?.getWrapper().parentElement;
    const nodes = new Set([scroll, input.tierContainerRef.current]);
    const cleanups: (() => void)[] = [];
    for (const node of nodes) {
      if (!node) continue;
      const pointer = (event: PointerEvent) => {
        const box = node.getBoundingClientRect();
        // Overlay scrollbars do not reduce clientHeight on macOS.
        const barHit =
          event.clientY >= box.top + node.clientHeight ||
          (event.target === node && event.clientY >= box.bottom - 12);
        if (node.scrollWidth > node.clientWidth && barHit) suspend();
      };
      const key = (event: KeyboardEvent) => {
        if (event.target === node && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key))
          suspend();
      };
      node.addEventListener('pointerdown', pointer, true);
      node.addEventListener('keydown', key, true);
      node.addEventListener('scroll', measure, { passive: true });
      cleanups.push(() => {
        node.removeEventListener('scroll', measure);
        node.removeEventListener('pointerdown', pointer, true);
        node.removeEventListener('keydown', key, true);
      });
    }
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [
    input.playbackScrollEnabled,
    input.playerIsReady,
    input.selectedMediaUrl,
    input.playerInstanceRef,
    input.tierContainerRef,
    suspend,
    measure,
  ]);

  return {
    enabled: input.playbackScrollEnabled === true,
    mode,
    suspended,
    /** Shown only when there is something to return to: following paused, or the playhead is off-screen. */
    returnAvailable: input.playbackScrollEnabled === true && (suspended || offscreen),
    suspend,
    returnToPlayhead,
    chooseMode: writePlaybackScrollMode,
    revealTime: (time: number) => {
      suspend();
      locate('center', true, time);
    },
  };
}
