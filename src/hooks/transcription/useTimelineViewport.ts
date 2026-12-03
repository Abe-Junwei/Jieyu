import { useCallback, useMemo } from 'react';
import { useLatest } from '../ui/useLatest';
import type {
  TimelineViewportProjection,
  TimelineViewportZoomControls,
} from './timelineViewportTypes';
import { useZoom, type UseZoomInput } from '../ui/useZoom';
import { useTimelinePlaybackFollow, type PlaybackFollowInput } from './useTimelinePlaybackFollow';

export type UseTimelineViewportInput = PlaybackFollowInput & {
  /** Optional scroll position (px); when present, included on `projection` for read-model alignment. */
  waveformScrollLeft?: number;
};

export interface UseTimelineViewportResult {
  /** Read-only snapshot: zoom scalars + ruler window (+ optional scroll). */
  projection: TimelineViewportProjection;
  playbackScroll: ReturnType<typeof useTimelinePlaybackFollow>;
  zoomToPercent: TimelineViewportZoomControls['zoomToPercent'];
  zoomToUnit: TimelineViewportZoomControls['zoomToUnit'];
  zoomToExtent: TimelineViewportZoomControls['zoomToExtent'];
}

function resolveDocumentSpanSec(input: UseZoomInput): number {
  const v = input.documentSpanSec;
  if (typeof v === 'number' && Number.isFinite(v)) return Math.max(0, v);
  return 0;
}

/**
 * Single hook boundary for timeline zoom / ruler / literature-axis pan (wraps `useZoom`).
 * Phase C: orchestration reads `projection` as the authoritative viewport snapshot for read model inputs.
 */
export function useTimelineViewport(input: UseTimelineViewportInput): UseTimelineViewportResult {
  const { waveformScrollLeft, ...zoomInput } = input;
  const playbackScroll = useTimelinePlaybackFollow(input);
  const latest = useLatest(input);
  const commitScroll = useCallback(
    (left: number) => {
      const i = latest.current;
      const current =
        i.playbackScrollEnabled && i.playerIsReady
          ? resolveDocumentSpanSec(i) > i.playerDuration
            ? i.tierContainerRef.current?.scrollLeft
            : i.playerInstanceRef.current?.getScroll()
          : left;
      i.onBatchedRulerFrameScrollLeft?.(current ?? left);
    },
    [latest],
  );
  const {
    rulerView: zoomRulerView,
    zoomToPercent,
    zoomToUnit,
    zoomToExtent,
  } = useZoom({
    ...zoomInput,
    onBatchedRulerFrameScrollLeft: commitScroll,
    onManualViewportChange: input.playbackScrollEnabled ? playbackScroll.suspend : undefined,
  });

  const documentSpanSec = resolveDocumentSpanSec(zoomInput);
  const width = input.playbackScrollEnabled
    ? (input.playerInstanceRef.current?.getWidth() ?? 0)
    : 0;
  const rulerView = useMemo(() => {
    if (
      !input.playbackScrollEnabled ||
      !input.playerIsReady ||
      !(input.zoomPxPerSec > 0) ||
      waveformScrollLeft === undefined
    )
      return zoomRulerView;
    // Follow, layers and ruler consume one committed viewport; native scroll events may arrive later.
    return {
      start: waveformScrollLeft / input.zoomPxPerSec,
      end: Math.min(documentSpanSec, (waveformScrollLeft + width) / input.zoomPxPerSec),
    };
  }, [
    input.playbackScrollEnabled,
    input.playerIsReady,
    input.zoomPxPerSec,
    waveformScrollLeft,
    width,
    documentSpanSec,
    zoomRulerView,
  ]);

  const projection = useMemo(
    (): TimelineViewportProjection => ({
      viewportFrame: {
        scrollLeftPx:
          typeof waveformScrollLeft === 'number' && Number.isFinite(waveformScrollLeft)
            ? waveformScrollLeft
            : 0,
        pxPerDocSec: zoomInput.zoomPxPerSec,
        visibleStartSec: rulerView?.start ?? 0,
        visibleEndSec: rulerView?.end ?? 0,
      },
      rulerView,
      zoomPxPerSec: zoomInput.zoomPxPerSec,
      documentSpanSec,
      zoomPercent: zoomInput.zoomPercent,
      maxZoomPercent: zoomInput.maxZoomPercent,
      fitPxPerSec: zoomInput.fitPxPerSec,
      ...(typeof waveformScrollLeft === 'number' && Number.isFinite(waveformScrollLeft)
        ? { waveformScrollLeft }
        : {}),
    }),
    [
      rulerView,
      zoomInput.zoomPxPerSec,
      documentSpanSec,
      zoomInput.zoomPercent,
      zoomInput.maxZoomPercent,
      zoomInput.fitPxPerSec,
      waveformScrollLeft,
    ],
  );

  return {
    projection,
    playbackScroll,
    zoomToPercent,
    zoomToUnit,
    zoomToExtent,
  };
}
