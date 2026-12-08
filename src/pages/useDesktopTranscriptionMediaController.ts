import { waveformRegionActions, waveformTimeAtClientX } from './desktopWaveformFit';
import { useGuardedRegionPlay } from './useGuardedRegionPlay';
import { useDesktopWavePreferences } from './DesktopWavePreferences';
import { desktopPeakOverviewUrl } from '../utils/desktopWaveform';
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useWaveSurfer, type UseWaveSurferOptions } from '../hooks/media/useWaveSurfer';
import { useTimelineViewport } from '../hooks/transcription/useTimelineViewport';
import { TEXT_AXIS_PX_PER_SEC } from './desktopUntimedPlacement';
import { usePlaybackHotkeys } from '../desktop/usePlaybackHotkeys';
import type { AcousticOverlayMode } from '../utils/acousticOverlayTypes';
import type { WaveformDisplayMode } from '../utils/waveformDisplayMode';
import type { WaveformVisualStyle } from '../utils/waveformVisualStyle';

import { featureFlags } from '../ai/config/featureFlags';
import {
  desktopPlaybackRegions,
  type DesktopPlaybackUnit,
  desktopRangeActions,
  desktopReplayActions,
  desktopSelectionRange,
  useDesktopPlaybackRate,
  useDesktopRangeLoop,
} from './desktopPlaybackPreferences';
export { formatPlaybackTime, type DesktopPlaybackUnit } from './desktopPlaybackPreferences';
export function useDesktopTranscriptionMediaController(input: {
  mediaUrl: string | null;
  mediaElement?: HTMLMediaElement | undefined;
  playbackScope?: string | undefined;
  manuscriptId?: string | undefined;
  waveformHeight?: number;
  documentSpanSec?: number;
  units: readonly DesktopPlaybackUnit[];
  selectedUnitId: string | null;
  selectedUnitIds?: readonly string[];
  tierContainerRef: RefObject<HTMLDivElement | null>;
  waveformWheelCaptureRootRef?: RefObject<HTMLElement | null>;
  tierWheelCaptureRootRef?: RefObject<HTMLElement | null>;
  onSelectUnit: (unitId: string, event?: MouseEvent) => void;
  onRegionContextMenu?: (regionId: string, x: number, y: number) => void;
  onRegionDblClick?: (unitId: string) => void;
  /** Pending source alignment: do not seek before 0 or past the new recording. */
  clampToMedia?: boolean;
}) {
  const { gain } = useDesktopWavePreferences();
  const scopedControls = featureFlags.desktopPlaybackControlsV1Enabled;
  const { defaultRate, playbackRate, setPlaybackRate, saveDefaultRate } = useDesktopPlaybackRate(
    scopedControls,
    input.manuscriptId,
    input.mediaUrl,
  );
  const [rangeMode, setRangeMode] = useState<'once' | 'loop' | null>(null),
    [auditionRange, setAuditionRange] = useState<{ start: number; end: number } | null>(null);
  const selectionRange = useMemo(
    () =>
      desktopSelectionRange(
        input.units,
        input.selectedUnitIds?.length
          ? input.selectedUnitIds
          : input.selectedUnitId
            ? [input.selectedUnitId]
            : [],
      ),
    [input.selectedUnitId, input.selectedUnitIds, input.units],
  );
  const [volume, setVolume] = useState(1);
  const [loop, setLoop] = useState(false);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [, setZoomMode] = useState<'fit-all' | 'fit-selection' | 'custom'>('fit-all');
  const [scrollLeftPx, setScrollLeftPx] = useState(0);
  const [waveWidth, setWaveWidth] = useState(0);
  const [waveformDisplayMode, setWaveformDisplayMode] = useState<WaveformDisplayMode>('waveform');
  const peakOverview = desktopPeakOverviewUrl(input.mediaUrl) !== null;
  const [waveformVisualStyle, setWaveformVisualStyle] = useState<WaveformVisualStyle>('line');
  const [acousticOverlayMode, setAcousticOverlayMode] = useState<AcousticOverlayMode>('none');
  const unitsRef = useRef(input.units);
  const selectedRef = useRef(input.selectedUnitId);
  unitsRef.current = input.units;
  selectedRef.current = input.selectedUnitId;
  const regions = useMemo(() => desktopPlaybackRegions(input.units), [input.units]);
  const activeRegionIds = useMemo(
    () => new Set(input.selectedUnitIds ?? (input.selectedUnitId ? [input.selectedUnitId] : [])),
    [input.selectedUnitId, input.selectedUnitIds],
  );

  const seekToRef = useRef<(time: number) => void>(() => undefined);
  const waveformOptions: UseWaveSurferOptions = {
    mediaUrl: input.mediaUrl ?? undefined,
    mediaElement: input.mediaElement,
    playbackScope: input.playbackScope,
    regions,
    activeRegionIds,
    ...(featureFlags.desktopWaveformPlaybackScrollV1Enabled
      ? { autoScrollDuringPlayback: false }
      : {}),
    syncPlaybackClock: featureFlags.desktopWaveformPlaybackScrollV1Enabled || !!input.mediaElement,
    globalLoop: !scopedControls && loop,
    segmentLoop: scopedControls && rangeMode === 'loop',
    stopAtSegmentEnd: scopedControls,
    onSegmentEnd: () => setRangeMode(null),
    waveformHeight: input.waveformHeight ?? 224,
    cursorWidth: 2,
    waveColor: 'color-mix(in srgb, var(--text-secondary) 42%, transparent)',
    progressColor: 'color-mix(in srgb, var(--text-secondary) 42%, transparent)',
    cursorColor: 'var(--timeline-playhead-color)',
    primaryRegionColor: 'color-mix(in srgb, var(--brand-solid) 10%, transparent)',
    regionColor: 'color-mix(in srgb, var(--text-primary) 4%, transparent)',
    regionEdgeColor: 'color-mix(in srgb, var(--text-primary) 22%, transparent)',
    regionsInteractive: false,
    waveformDisplayMode,
    waveformVisualStyle,
    amplitudeScale: gain,
    ...waveformRegionActions(unitsRef, selectedRef, seekToRef, input),
    ...(input.onRegionContextMenu ? { onRegionContextMenu: input.onRegionContextMenu } : {}),
  };
  if (input.selectedUnitId) waveformOptions.primaryRegionId = input.selectedUnitId;
  const player = useWaveSurfer(waveformOptions);
  const spanSec = input.mediaUrl === null ? (input.documentSpanSec ?? 0) : player.duration;
  const viewportRef = input.mediaUrl === null ? input.tierContainerRef : player.waveformRef;
  const textAxis = input.mediaUrl === null;
  const fitPxPerSec = textAxis
    ? TEXT_AXIS_PX_PER_SEC
    : spanSec > 0 && waveWidth > 0
      ? waveWidth / spanSec
      : 0;
  const maxZoomPercent =
    fitPxPerSec > 0 ? Math.max(200, Math.ceil((2000 / fitPxPerSec) * 100)) : 200;
  const zoomPxPerSec = fitPxPerSec > 0 ? Math.max(1e-9, fitPxPerSec * (zoomPercent / 100)) : 0;
  const viewport = useTimelineViewport({
    playbackScrollEnabled: featureFlags.desktopWaveformPlaybackScrollV1Enabled,
    playbackScrollScope: `${input.manuscriptId ?? ''}:${input.mediaUrl ?? ''}`,
    waveCanvasRef: viewportRef,
    ...(input.waveformWheelCaptureRootRef
      ? { waveformWheelCaptureRootRef: input.waveformWheelCaptureRootRef }
      : {}),
    ...(input.tierWheelCaptureRootRef
      ? { tierWheelCaptureRootRef: input.tierWheelCaptureRootRef }
      : {}),
    tierContainerRef: input.tierContainerRef,
    playerInstanceRef: player.instanceRef,
    playerIsReady: player.isReady,
    playerDuration: player.duration,
    playerIsPlaying: player.isPlaying,
    selectedMediaUrl: input.mediaUrl ?? undefined,
    zoomPercent,
    setZoomPercent,
    setZoomMode,
    fitPxPerSec,
    maxZoomPercent,
    minZoomPercent: textAxis ? 1 : 100,
    zoomPxPerSec,
    documentSpanSec: spanSec,
    onLogicalTimelineScrollSync: setScrollLeftPx,
    onBatchedRulerFrameScrollLeft: setScrollLeftPx,
    waveformScrollLeft: scrollLeftPx,
  });
  // Scroll state is batched to animation frames; pointer writes need the live viewport.
  const timeAtClientX = (clientX: number): number | null => waveformTimeAtClientX(player, clientX);
  const { setVolume: applyVolume, setPlaybackRate: applyRate, stop, playRegion } = player;
  seekToRef.current = player.seekTo;
  const guardedPlay = useGuardedRegionPlay({
    clamp: input.clampToMedia,
    durationSec: player.duration,
    playRegion,
    seekTo: player.seekTo,
    setAuditionRange,
    setRangeMode,
  });
  const { playSegment, playRange, endRange, togglePlayback, toggleRangeLoop } = desktopRangeActions(
    {
      scopedControls,
      selectionRange,
      rangeMode,
      setRangeMode,
      stop,
      playRegion: guardedPlay,
      isReady: player.isReady,
      toggle: player.togglePlayback,
      legacyPlay: () => {
        const selected = unitsRef.current.find((unit) => unit.id === selectedRef.current);
        if (selected) guardedPlay(selected.startTime, selected.endTime, true);
      },
    },
  );
  useDesktopRangeLoop({
    scopedControls,
    rangeMode,
    setRangeMode,
    selectionRange,
    stop,
    playRegion: guardedPlay,
    manuscriptId: input.manuscriptId,
    mediaUrl: input.mediaUrl,
    selectedUnitId: input.selectedUnitId,
  });
  const replay = desktopReplayActions(
    scopedControls && featureFlags.desktopReplayHotkeysV1Enabled,
    player.isReady,
    player.seekWholeRecording,
    () => setRangeMode(null),
    endRange,
  );
  usePlaybackHotkeys({ playPause: togglePlayback, playSegment, replay });

  useEffect(() => {
    applyVolume(volume);
    applyRate(playbackRate);
  }, [applyVolume, applyRate, volume, playbackRate]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) {
      setWaveWidth(0);
      return undefined;
    }
    const update = () => setWaveWidth(el.clientWidth);
    update();
    if (typeof ResizeObserver !== 'function') return undefined;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, [viewportRef, input.mediaUrl, spanSec]);

  useEffect(() => {
    const ws = player.instanceRef.current;
    if (!player.isReady || !(zoomPxPerSec > 0) || !ws) return undefined;
    // A rebuilt waveform (view switch) can become ready before its decoded buffer exists; this
    // effect would not rerun then, leaving it unzoomed. Retry per frame until the zoom sticks.
    let raf = 0;
    const apply = (attempt: number) => {
      let applied = false;
      try {
        if (typeof ws.getDecodedData !== 'function' || ws.getDecodedData()) {
          ws.zoom(zoomPxPerSec);
          applied = true;
        }
      } catch {
        // Decoded audio is not available yet.
      }
      if (!applied && attempt < 120) raf = requestAnimationFrame(() => apply(attempt + 1));
    };
    apply(0);
    return () => cancelAnimationFrame(raf);
  }, [player.instanceRef, player.isReady, zoomPxPerSec]);

  return {
    playbackScroll: viewport.playbackScroll,
    waveformRef: player.waveformRef,
    instanceRef: player.instanceRef,
    spectrogramRef: player.spectrogramRef,
    loadError: player.loadError,
    peakOverview,
    spectrumMediaUrl: peakOverview ? input.mediaUrl : null,
    hasAudio: input.mediaUrl !== null,
    isReady: player.isReady,
    isPlaying: player.isPlaying,
    duration: player.duration,
    documentSpanSec: spanSec,
    waveWidth,
    zoomPercent,
    fitPxPerSec,
    maxZoomPercent,
    zoomPxPerSec,
    scrollLeftPx,
    rulerView: viewport.projection.rulerView as { start: number; end: number } | null,
    zoomToPercent: (
      percent: number,
      anchor = 0.5,
      mode: 'fit-all' | 'fit-selection' | 'custom' = 'custom',
    ) =>
      viewport.zoomToPercent(
        textAxis && mode === 'fit-all' && spanSec > 0
          ? Math.min(100, (waveWidth / spanSec / TEXT_AXIS_PX_PER_SEC) * 100)
          : percent,
        anchor,
        mode,
      ),
    zoomToUnit: viewport.zoomToUnit,
    fitWaveUnit: (id: string) => input.onRegionDblClick?.(id),
    centerUnit: (unit: DesktopPlaybackUnit) => {
      if (unit.timed === false || !player.isReady || !(zoomPxPerSec > 0)) return;
      viewport.playbackScroll.revealTime((unit.startTime + unit.endTime) / 2);
    },
    playbackRate,
    volume,
    loop,
    waveformDisplayMode,
    waveformVisualStyle,
    acousticOverlayMode,
    setPlaybackRate,
    setVolume,
    setLoop,
    setWaveformDisplayMode,
    setWaveformVisualStyle,
    setAcousticOverlayMode,
    togglePlayback,
    scopedControls,
    defaultRate,
    selectionRange,
    rangeMode,
    auditionRange: rangeMode === 'once' ? auditionRange : null,
    endRange,
    toggleRangeLoop,
    saveDefaultRate,
    playSegment,
    playRange,
    replay,
    seekBySeconds: player.seekBySeconds,
    seekTo: player.seekTo,
    timeAtClientX,
  };
}
