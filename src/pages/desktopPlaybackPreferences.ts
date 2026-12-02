import { useEffect, useState } from 'react';
import { DEFAULT_PLAYBACK_RATE_KEY, readDefaultPlaybackRate } from './useWaveformViewportSizing';
import { emitDefaultPlaybackRateChanged, subscribeDefaultPlaybackRateChanged } from '../utils/workspaceLayoutPreferenceSync';
import type { DesktopPlaybackUnit } from './useDesktopTranscriptionMediaController';

export function useDesktopPlaybackRate(scopedControls: boolean, manuscriptId: string | undefined, mediaUrl: string | null) {
  const [defaultRate, setDefaultRate] = useState(() => scopedControls ? readDefaultPlaybackRate() : 1);
  const [playbackRate, setPlaybackRate] = useState(defaultRate);
  useEffect(() => {
    if (scopedControls) {
      const rate = readDefaultPlaybackRate();
      setDefaultRate(rate);
      setPlaybackRate(rate);
    }
  }, [scopedControls, manuscriptId, mediaUrl]);
  useEffect(() => {
    if (!scopedControls) return;
    return subscribeDefaultPlaybackRateChanged(() => {
      const rate = readDefaultPlaybackRate();
      setDefaultRate(rate);
      setPlaybackRate(rate);
    });
  }, [scopedControls]);
  const saveDefaultRate = () => {
      try {
      localStorage.setItem(DEFAULT_PLAYBACK_RATE_KEY, String(playbackRate));
        emitDefaultPlaybackRateChanged();
        return true;
      } catch {
        return false;
      }
  };
  return { defaultRate, playbackRate, setPlaybackRate, saveDefaultRate };
}

export function desktopSelectionRange(units: readonly DesktopPlaybackUnit[], ids: readonly string[]) {
  const selected = units.filter(unit => ids.includes(unit.id)).sort((a, b) => a.startTime - b.startTime);
  if (selected.length !== ids.length || selected.some(unit =>
    unit.timed === false || unit.skipProcessing || unit.endTime <= unit.startTime)) return null;
  const first = selected[0];
  if (!first) return null;
  let end = first.endTime;
  for (const unit of selected.slice(1)) {
    if (unit.startTime > end + 0.001) return null;
    end = Math.max(end, unit.endTime);
  }
  return { start: first.startTime, end };
}


export function useDesktopRangeLoop({
  scopedControls, rangeMode, setRangeMode, selectionRange, stop, playRegion,
  manuscriptId, mediaUrl, selectedUnitId,
}: {
  scopedControls: boolean;
  rangeMode: 'once' | 'loop' | null;
  setRangeMode: (mode: null) => void;
  selectionRange: ReturnType<typeof desktopSelectionRange>;
  stop: () => void;
  playRegion: (start: number, end: number) => void;
  manuscriptId: string | undefined;
  mediaUrl: string | null;
  selectedUnitId: string | null;
}) {
  // A different manuscript may reuse the same recording URL.
  useEffect(() => {
    if (scopedControls) {
      stop();
      setRangeMode(null);
    }
  }, [scopedControls, manuscriptId, mediaUrl, stop, setRangeMode]);
  const start = selectionRange?.start;
  const end = selectionRange?.end;
  useEffect(() => {
    if (!scopedControls || rangeMode !== 'loop') return;
    if (start === undefined || end === undefined) {
      stop();
      setRangeMode(null);
      return;
    }
    playRegion(start, end);
  }, [scopedControls, rangeMode, start, end, selectedUnitId, stop, playRegion, setRangeMode]);
}

export function desktopRangeActions(input: {
  scopedControls: boolean;
  selectionRange: ReturnType<typeof desktopSelectionRange>;
  rangeMode: 'once' | 'loop' | null;
  setRangeMode: (mode: 'once' | 'loop' | null) => void;
  stop: () => void;
  playRegion: (start: number, end: number) => void;
  isReady: boolean;
  toggle: () => void;
  legacyPlay: () => void;
}) {
  const { scopedControls, selectionRange, rangeMode, setRangeMode, stop, playRegion } = input;
  const endRange = () => {
    stop();
    setRangeMode(null);
  };
  const playRange = (start: number, end: number) => {
    if (!input.isReady) return;
    setRangeMode('once');
    playRegion(start, end);
  };
  return {
    endRange, playRange,
    togglePlayback: () => {
      setRangeMode(null);
      input.toggle();
    },
    playSegment: () => {
      if (!scopedControls) return input.legacyPlay();
      if (selectionRange) playRange(selectionRange.start, selectionRange.end);
    },
    toggleRangeLoop: () => {
      if (rangeMode === 'loop') endRange();
      else if (selectionRange && input.isReady) setRangeMode('loop');
    },
  };
}


export function desktopReplayActions(
  enabled: boolean,
  ready: boolean,
  seek: (delta: number) => void,
  exitRange: () => void,
  pause: () => void,
) {
  if (!enabled || !ready) return undefined;
  return {
    replayBack: () => { exitRange(); seek(-3); },
    pausePlayback: pause,
    seekForward: () => { exitRange(); seek(3); },
  };
}
