import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type WaveSurfer from 'wavesurfer.js';
import { useTranscriptionPlaybackClock } from '../hooks/transcription/transcriptionPlaybackClock';
import { t, useLocale } from '../i18n';
import { IconTipTrigger } from './ui/IconTip';
import { TimeRulerOverview } from './TimeRulerOverview';
import { applyTimelineViewportScroll } from '../utils/applyTimelineViewportScroll';
import { isExtendedDocumentTimeline } from '../utils/waveformTierScrollSync';
import {
  buildTimeRulerTicks,
  resolveTimeRulerPxPerSec,
  resolveTimeRulerSpanSec,
} from '../utils/timeRulerTicks';

interface TimeRulerProps {
  viewportWidth?: number;
  duration: number;
  onViewportBrowse?: (() => void) | undefined;
  /** 省略时由 `transcriptionPlaybackClock` 驱动游标（与无 `currentTime` state 的波形栈对齐） */
  currentTime?: number;
  /** An independent overlay clipped to the waveform above this ruler. */
  waveformCursor?: ReactNode;
  disabled?: boolean;
  rulerView: { start: number; end: number };
  zoomPxPerSec: number;
  documentSpanSec: number;
  isLaneHeaderCollapsed: boolean;
  onToggleLaneHeader: () => void;
  seekTo: (time: number) => void;
  instanceRef: React.RefObject<WaveSurfer | null>;
  waveCanvasRef: React.RefObject<HTMLDivElement | null>;
  tierContainerRef: React.RefObject<HTMLDivElement | null>;
  onWaveformResizeStart?: React.PointerEventHandler<HTMLDivElement>;
  isResizingWaveform?: boolean;
}

const NICE_STEPS = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600];
const SUB_DIVS = [10, 5, 4, 2, 1];
const RULER_MINOR_TICK_Y2_PX = 4;
const RULER_MAJOR_TICK_Y2_PX = 8;
const RULER_LABEL_Y_PX = 16;
const RULER_CURSOR_TOP_OFFSET_PX = 8;
const RULER_CURSOR_JOIN_OVERLAP_PX = 2;

function TimeRulerCursorLine(props: {
  currentTime?: number;
  start: number;
  windowSec: number;
  waveCanvasRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { currentTime, start, windowSec, waveCanvasRef } = props;
  const clockTime = useTranscriptionPlaybackClock();
  const playheadTime = currentTime !== undefined ? currentTime : clockTime;
  const cursorLineTopY = -Math.max(
    RULER_CURSOR_TOP_OFFSET_PX,
    Math.max(0, waveCanvasRef.current?.clientHeight ?? 0) + RULER_CURSOR_JOIN_OVERLAP_PX,
  );

  return (
    <line
      className="time-ruler-cursor-line"
      x1={`${((playheadTime - start) / windowSec) * 100}%`}
      x2={`${((playheadTime - start) / windowSec) * 100}%`}
      y1={cursorLineTopY}
      y2="100%"
    />
  );
}

export function TimeRuler({
  viewportWidth,
  duration,
  onViewportBrowse,
  currentTime,
  waveformCursor,
  disabled = false,
  rulerView,
  zoomPxPerSec,
  isLaneHeaderCollapsed,
  onToggleLaneHeader,
  seekTo,
  instanceRef,
  waveCanvasRef,
  tierContainerRef,
  documentSpanSec,
  onWaveformResizeStart,
  isResizingWaveform,
}: TimeRulerProps) {
  const locale = useLocale();
  const rulerDragRef = useRef<{ dragging: boolean; startX: number; startScroll: number }>({
    dragging: false,
    startX: 0,
    startScroll: 0,
  });
  const clearDragFlagTimerRef = useRef<number | null>(null);
  const moveListenerRef = useRef<((ev: MouseEvent) => void) | null>(null);
  const upListenerRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      if (moveListenerRef.current) {
        window.removeEventListener('mousemove', moveListenerRef.current);
        moveListenerRef.current = null;
      }
      if (upListenerRef.current) {
        window.removeEventListener('mouseup', upListenerRef.current);
        upListenerRef.current = null;
      }
      if (clearDragFlagTimerRef.current !== null) {
        window.clearTimeout(clearDragFlagTimerRef.current);
        clearDragFlagTimerRef.current = null;
      }
    };
  }, []);

  const dur = duration;
  const timelineSpanSec = resolveTimeRulerSpanSec(dur, documentSpanSec);
  const { start, end } = rulerView;
  const windowSec = end - start;

  const hasRange = windowSec > 0;
  const separated = Boolean(waveformCursor);
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const supplied = viewportWidth !== undefined && viewportWidth > 0;
  const observeWidth = viewportWidth === undefined;
  const viewWidthPx = supplied ? viewportWidth : measuredWidth;
  const glyph = useRef<SVGTextElement>(null);
  const [glyphWidth, setGlyphWidth] = useState(0);
  useLayoutEffect(() => {
    const el = waveCanvasRef.current;
    if (!el) return;
    const label = glyph.current;
    if (typeof ResizeObserver === 'undefined') {
      setMeasuredWidth(el.clientWidth);
      if (label) setGlyphWidth(label.getBoundingClientRect().width);
      return;
    }
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.target === label) setGlyphWidth(entry.contentRect.width);
        else setMeasuredWidth(el.clientWidth);
      }
    });
    if (observeWidth) {
      setMeasuredWidth(el.clientWidth);
      ro.observe(el);
    }
    if (label) {
      setGlyphWidth(label.getBoundingClientRect().width);
      ro.observe(label);
    }
    return () => ro.disconnect();
  }, [hasRange, separated, waveCanvasRef, observeWidth]);

  const { majorStep, minorStep, fmtLabel } = useMemo(() => {
    const approxPxPerSec = resolveTimeRulerPxPerSec({
      zoomPxPerSec,
      windowSec,
      viewWidthPx,
    });
    const precision = timelineSpanSec >= 3600 ? 12 : 8;
    const minSpacing = Math.max(120, glyphWidth * precision + 8);
    // A long recording may need steps larger than ten minutes at fit-all.
    const nextMajorStep =
      NICE_STEPS.find((s) => s * approxPxPerSec >= minSpacing) ??
      Math.ceil(minSpacing / approxPxPerSec / 600) * 600;
    const subDiv = SUB_DIVS.find((d) => (nextMajorStep / d) * approxPxPerSec >= 28) ?? 1;
    const nextMinorStep = nextMajorStep / subDiv;
    const showMs = nextMajorStep < 1;
    const showHour = timelineSpanSec >= 3600;
    const formatter = (t: number) => {
      const h = Math.floor(t / 3600);
      const m = Math.floor((t % 3600) / 60);
      const sRaw = t % 60;
      if (showMs) {
        const sStr = sRaw
          .toFixed(nextMajorStep < 0.1 ? 2 : 1)
          .padStart(nextMajorStep < 0.1 ? 5 : 4, '0');
        return showHour ? `${h}:${String(m).padStart(2, '0')}:${sStr}` : `${m}:${sStr}`;
      }
      let sInt = Math.round(sRaw);
      let mAdj = m;
      let hAdj = h;
      if (sInt >= 60) {
        sInt = 0;
        mAdj += 1;
      }
      if (mAdj >= 60) {
        mAdj = 0;
        hAdj += 1;
      }
      const ss = String(sInt).padStart(2, '0');
      return showHour ? `${hAdj}:${String(mAdj).padStart(2, '0')}:${ss}` : `${mAdj}:${ss}`;
    };
    return {
      majorStep: nextMajorStep,
      minorStep: nextMinorStep,
      fmtLabel: formatter,
    };
  }, [glyphWidth, timelineSpanSec, viewWidthPx, windowSec, zoomPxPerSec]);

  const ticks = useMemo(
    () =>
      buildTimeRulerTicks({
        start,
        end,
        timelineSpanSec,
        minorStep,
        majorStep,
      }),
    [end, majorStep, minorStep, start, timelineSpanSec],
  );

  // Beyond the ten-minute step limit keep the lines, but flag labels that
  // cannot fit. Anchor intervals to absolute time so panning stays stable.
  const stepWidth = (viewWidthPx * majorStep) / windowSec;
  const stride =
    majorStep === 600 && stepWidth > 0
      ? ([1, 2, 3, 6, 12, 24].find((n) => n * stepWidth >= 96) ?? Math.ceil(96 / stepWidth))
      : 1;
  const tickMarks = useMemo(
    () =>
      ticks.map((tk) => {
        const leftPct = ((tk.time - start) / windowSec) * 100;
        const left = `${leftPct}%`;
        const label = tk.kind === 'major' ? fmtLabel(tk.time) : null;
        const x = (leftPct / 100) * viewWidthPx;
        const fits =
          !separated || (label && x >= 0 && x + 4 + label.length * glyphWidth + 1 <= viewWidthPx);
        const crowded =
          (stride > 1 && tk.time % (stride * majorStep) !== 0) ||
          (timelineSpanSec >= 3600 &&
            viewWidthPx > 0 &&
            (tk.time < start || (1 - leftPct / 100) * viewWidthPx < 80));
        return (
          <g key={`tk-${tk.time}`}>
            <line
              className={`time-ruler-tick-line ${tk.kind === 'major' ? 'time-ruler-tick-line-major' : ''}`}
              x1={left}
              x2={left}
              y1={0}
              y2={tk.kind === 'major' ? RULER_MAJOR_TICK_Y2_PX : RULER_MINOR_TICK_Y2_PX}
            />
            {label && fits ? (
              <text
                data-crowded={crowded ? '' : undefined}
                className="time-ruler-label-text"
                x={left}
                y={separated ? '50%' : RULER_LABEL_Y_PX}
                dx={separated ? 4 : 2}
              >
                {label}
              </text>
            ) : null}
          </g>
        );
      }),
    [
      stride,
      majorStep,
      timelineSpanSec,
      fmtLabel,
      glyphWidth,
      separated,
      start,
      ticks,
      viewWidthPx,
      windowSec,
    ],
  );

  if (windowSec <= 0) {
    return <div className="time-ruler" />;
  }

  return (
    <div className="time-ruler">
      <button
        type="button"
        className="time-ruler-lane-toggle"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={onToggleLaneHeader}
        aria-label={
          isLaneHeaderCollapsed
            ? t(locale, 'transcription.timeRuler.expandLaneHeader')
            : t(locale, 'transcription.timeRuler.collapseLaneHeader')
        }
        title={
          isLaneHeaderCollapsed
            ? t(locale, 'transcription.timeRuler.expandLaneHeader')
            : t(locale, 'transcription.timeRuler.collapseLaneHeader')
        }
      >
        <span
          className={`time-ruler-lane-toggle-triangle ${isLaneHeaderCollapsed ? 'time-ruler-lane-toggle-triangle-right' : 'time-ruler-lane-toggle-triangle-left'}`}
          aria-hidden="true"
        />
      </button>
      <div
        className="time-ruler-inner"
        inert={disabled}
        onClick={(e) => {
          if (rulerDragRef.current.dragging) return;
          const rect = e.currentTarget.getBoundingClientRect();
          if (rect.width <= 0) return;
          const ratio = (e.clientX - rect.left) / rect.width;
          seekTo(Math.max(0, Math.min(dur, start + ratio * windowSec)));
        }}
        onMouseDown={(e) => {
          if (e.button !== 0) return;
          const el = waveCanvasRef.current;
          if (!el) return;
          const ws = instanceRef.current;
          const tier = tierContainerRef.current;
          const extendedTimeline = isExtendedDocumentTimeline(documentSpanSec, dur);
          const startScroll =
            extendedTimeline && tier
              ? tier.scrollLeft
              : ws
                ? ws.getScroll()
                : (tier?.scrollLeft ?? 0);
          rulerDragRef.current = {
            dragging: false,
            startX: e.clientX,
            startScroll,
          };
          const onMove = (ev: MouseEvent) => {
            const dx = ev.clientX - rulerDragRef.current.startX;
            if (Math.abs(dx) > 3) rulerDragRef.current.dragging = true;
            if (!rulerDragRef.current.dragging) return;
            const target = rulerDragRef.current.startScroll - dx;
            const current = extendedTimeline && tier ? tier.scrollLeft : (ws?.getScroll() ?? 0);
            const max = Math.max(
              0,
              documentSpanSec * zoomPxPerSec - (ws?.getWidth() ?? el.clientWidth),
            );
            if (Math.max(0, Math.min(max, target)) !== current) onViewportBrowse?.();
            applyTimelineViewportScroll({
              tier: tier ?? null,
              ws: ws ?? null,
              documentSpanSec,
              mediaDurSec: dur,
              zoomPxPerSec,
              targetScrollLeftPx: target,
            });
          };
          const onUp = () => {
            window.removeEventListener('mousemove', onMove);
            window.removeEventListener('mouseup', onUp);
            if (clearDragFlagTimerRef.current !== null) {
              window.clearTimeout(clearDragFlagTimerRef.current);
            }
            clearDragFlagTimerRef.current = window.setTimeout(() => {
              rulerDragRef.current.dragging = false;
              clearDragFlagTimerRef.current = null;
            }, 0);
          };
          moveListenerRef.current = onMove;
          upListenerRef.current = onUp;
          window.addEventListener('mousemove', onMove);
          window.addEventListener('mouseup', onUp);
        }}
      >
        {!disabled && waveformCursor}
        <svg className="time-ruler-overlay" aria-hidden="true">
          {tickMarks}
          {waveformCursor ? (
            <text className="time-ruler-glyph" visibility="hidden" ref={glyph}>
              0
            </text>
          ) : (
            <TimeRulerCursorLine
              {...(currentTime !== undefined ? { currentTime } : {})}
              start={start}
              windowSec={windowSec}
              waveCanvasRef={waveCanvasRef}
            />
          )}
        </svg>
        <TimeRulerOverview
          trackSec={timelineSpanSec}
          seekSec={dur}
          viewStart={start}
          viewEnd={end}
          seekTo={seekTo}
        />
      </div>
      {onWaveformResizeStart ? (
        <IconTipTrigger label={t(locale, 'transcription.wave.resizeHeight')}>
          <div
            className={`waveform-overview-resize-handle${isResizingWaveform ? ' waveform-overview-resize-handle-resizing' : ''}`}
            onPointerDown={(event) => {
              event.stopPropagation();
              onWaveformResizeStart(event);
            }}
            role="separator"
            aria-orientation="horizontal"
            aria-label={t(locale, 'transcription.wave.resizeHeight')}
          >
            <div className="waveform-overview-resize-handle-dots" />
          </div>
        </IconTipTrigger>
      ) : null}
    </div>
  );
}
