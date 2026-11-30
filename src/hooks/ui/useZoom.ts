import { useCallback, useEffect, useState } from 'react';
import type WaveSurfer from 'wavesurfer.js';
import type { TimelineViewportZoomBridge } from '../transcription/timelineViewportTypes';
import {
  getTranscriptionPlaybackClockSnapshot,
  subscribeTranscriptionPlaybackClock,
} from '../transcription/transcriptionPlaybackClock';
import {
  applyTimelineViewportScroll,
  applyTimelineViewportWheelPan,
} from '../../utils/applyTimelineViewportScroll';
import { TIMELINE_CONTENT_FIT_MAX_SCROLL_PX } from '../../utils/timelineContentFitZoom';
import { elementUsesTextFlowLayout } from '../../utils/timelineTextFlowLayout';
import { clampTimelineZoomPercent } from '../../utils/timelineZoomPercent';
import { useLatest } from './useLatest';

function resolveRangeZoomPxPerSec(input: {
  width: number;
  fillFraction: number;
  durationSec: number;
  docSpanSec: number;
  minPxPerSec?: number;
}): { pxPerSec: number; alignStart: boolean } {
  const fitPx = (input.width * input.fillFraction) / input.durationSec;
  let pxPerSec = fitPx;
  if (input.minPxPerSec !== undefined && input.minPxPerSec > pxPerSec) {
    pxPerSec = input.minPxPerSec;
  }
  if (input.docSpanSec > 0) {
    pxPerSec = Math.min(pxPerSec, TIMELINE_CONTENT_FIT_MAX_SCROLL_PX / input.docSpanSec);
  }
  return { pxPerSec, alignStart: pxPerSec > fitPx + 0.5 };
}

/**
 * 输入框/局部滚动区内优先保留原生滚轮行为，避免时间轴劫持导致“有滚动条但滚不动” |
 * Preserve native wheel scrolling inside editors/local scrollers so timeline pan does not hijack them.
 */
export function shouldBypassTimelineWheel(
  target: EventTarget | null,
  boundary?: Element | null,
  wheel?: Pick<WheelEvent, 'deltaX' | 'deltaY'>,
): boolean {
  if (!(target instanceof Element)) return false;
  const textarea = target.closest('textarea');
  if (textarea && wheel) {
    return (
      Math.abs(wheel.deltaY) > Math.abs(wheel.deltaX) &&
      textarea.scrollHeight > textarea.clientHeight + 1
    );
  }
  if (
    target.closest(
      'textarea, input, select, [contenteditable="true"], [data-allow-native-scroll="true"], [data-text-flow="1"]',
    )
  ) {
    return true;
  }

  let node: HTMLElement | null = target instanceof HTMLElement ? target : target.parentElement;
  while (node) {
    if (boundary && node === boundary) {
      break;
    }
    const style = window.getComputedStyle(node);
    const overflowY = style.overflowY;
    if (
      (overflowY === 'auto' || overflowY === 'scroll') &&
      node.scrollHeight > node.clientHeight + 1
    ) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

/**
 * 时间轴平移采用主轴分量，避免触控板斜向手势把 X/Y 直接相加导致左右回弹 |
 * Use dominant wheel axis for pan; summing X/Y can cause rollback on diagonal trackpad gestures.
 */
export function resolveTimelineWheelPanDelta(event: Pick<WheelEvent, 'deltaX' | 'deltaY'>): number {
  const absX = Math.abs(event.deltaX);
  const absY = Math.abs(event.deltaY);
  return absX > absY ? event.deltaX : event.deltaY;
}

export interface UseZoomInput {
  waveCanvasRef: React.RefObject<HTMLDivElement | null>;
  /**
   * 可选：包裹波形+频谱的壳层（上下分屏时含下半区）。滚轮用 capture 绑在此节点上，避免只在 `.wave-canvas` 上能横滑、在频谱区无效（尤其 WebKit）。
   * Optional shell around wave+spectrogram; wheel uses capture so pan works over the spectrogram pane too.
   */
  waveformWheelCaptureRootRef?: React.RefObject<HTMLElement | null>;
  /**
   * 文本行外壳。滚轮用 capture 绑在这里，光标停在任一层文本上都能横滑；真正滚动的仍是 `tierContainerRef`。
   * Shell around every text lane. Wheel capture lives here so any lane pans; scroll still writes `tierContainerRef`.
   */
  tierWheelCaptureRootRef?: React.RefObject<HTMLElement | null>;
  tierContainerRef: React.RefObject<HTMLDivElement | null>;
  playerInstanceRef: React.RefObject<WaveSurfer | null>;
  playerIsReady: boolean;
  playerDuration: number;
  playerIsPlaying: boolean;
  selectedMediaUrl: string | undefined;
  zoomPercent: number;
  setZoomPercent: React.Dispatch<React.SetStateAction<number>>;
  setZoomMode: React.Dispatch<React.SetStateAction<'fit-all' | 'fit-selection' | 'custom'>>;
  fitPxPerSec: number;
  maxZoomPercent: number;
  /** Media-backed timelines pass 100: WaveSurfer cannot draw narrower than fit-all. */
  minZoomPercent?: number;
  zoomPxPerSec: number;
  /** 纯文本壳层：无 WaveSurfer 时以文献秒为轴做缩放/平移，并同步刻度与波形桥 scroll 状态 */
  documentSpanSec?: number;
  onLogicalTimelineScrollSync?: (scrollLeft: number) => void;
  /**
   * 与 `setRulerView` 同一 rAF 提交波形横向像素滚动（`commit` 而非额外套一层 rAF），
   * 避免 WaveSurfer `scroll` 上「标尺一帧、scrollLeft 又一帧」的双提交卡顿 |
   * Pair pixel scroll with batched ruler updates (single rAF, single React commit with ruler).
   */
  onBatchedRulerFrameScrollLeft?: (scrollLeftPx: number) => void;
}

/**
 * 时间轴 zoom / 标尺窗口的底层实现。
 * **架构约定**：页面与编排请通过 `useTimelineViewport` 的 `projection`（`TimelineViewportProjection`）消费视口，
 * 勿在 `src/pages` 中直接调用本函数，以免与「视口单写者」分叉。
 */
export function useZoom(input: UseZoomInput): TimelineViewportZoomBridge {
  const {
    waveCanvasRef,
    waveformWheelCaptureRootRef,
    tierWheelCaptureRootRef,
    tierContainerRef,
    playerInstanceRef,
    playerIsReady,
    playerDuration,
    playerIsPlaying,
    selectedMediaUrl,
    zoomPercent,
    setZoomPercent,
    setZoomMode,
    fitPxPerSec,
    maxZoomPercent,
    minZoomPercent = 0,
    zoomPxPerSec,
    documentSpanSec: documentSpanIn,
    onLogicalTimelineScrollSync,
    onBatchedRulerFrameScrollLeft,
  } = input;

  const [rulerView, setRulerView] = useState<{ start: number; end: number } | null>(null);

  const docSpanSec =
    typeof documentSpanIn === 'number' && Number.isFinite(documentSpanIn)
      ? Math.max(0, documentSpanIn)
      : 0;

  // 避免 wheel listener 重绑 | Ref to avoid wheel listener rebinding on every zoom change
  const zoomPercentRef = useLatest(zoomPercent);

  // ---- 缩放（锚点保持）—— 接受百分比 ----
  const zoomToPercent = useCallback(
    (
      newPercent: number,
      anchorFraction?: number,
      nextMode: 'fit-all' | 'fit-selection' | 'custom' = 'custom',
    ) => {
      const ws = playerInstanceRef.current;
      const tier = tierContainerRef.current;
      const canvas = waveCanvasRef.current;
      const clamped = clampTimelineZoomPercent(
        newPercent,
        fitPxPerSec,
        maxZoomPercent,
        minZoomPercent,
      );
      const newPxPerSec = Math.max(1, fitPxPerSec * (clamped / 100));
      const frac = anchorFraction ?? 0.5;
      const mediaDur = playerDuration || 0;

      if (ws && playerIsReady) {
        if (mediaDur > 0 && docSpanSec > mediaDur && tier && canvas) {
          const width = Math.max(1, canvas.clientWidth);
          const scrollLeft = tier.scrollLeft;
          const anchorTime = (scrollLeft + width * frac) / zoomPxPerSec;
          setZoomPercent(clamped);
          setZoomMode(nextMode);
          requestAnimationFrame(() => {
            const t2 = tierContainerRef.current;
            const c2 = waveCanvasRef.current;
            const ws2 = playerInstanceRef.current;
            if (!t2 || !c2 || !ws2) return;
            const w = Math.max(1, c2.clientWidth);
            const target = Math.max(0, anchorTime * newPxPerSec - w * frac);
            const { viewportScrollLeftPx } = applyTimelineViewportScroll({
              tier: t2,
              ws: ws2,
              documentSpanSec: docSpanSec,
              mediaDurSec: mediaDur,
              zoomPxPerSec: newPxPerSec,
              targetScrollLeftPx: target,
            });
            onLogicalTimelineScrollSync?.(viewportScrollLeftPx);
          });
          return;
        }
        const scrollLeft = ws.getScroll();
        const width = ws.getWidth();
        const anchorTime = (scrollLeft + width * frac) / zoomPxPerSec;
        setZoomPercent(clamped);
        setZoomMode(nextMode);
        requestAnimationFrame(() => {
          const ws2 = playerInstanceRef.current;
          const tier = tierContainerRef.current;
          if (!ws2) return;
          const target = anchorTime * newPxPerSec - width * frac;
          const { viewportScrollLeftPx } = applyTimelineViewportScroll({
            tier,
            ws: ws2,
            documentSpanSec: docSpanSec,
            mediaDurSec: mediaDur,
            zoomPxPerSec: newPxPerSec,
            targetScrollLeftPx: target,
          });
          onLogicalTimelineScrollSync?.(viewportScrollLeftPx);
        });
        return;
      }

      const widthEl = canvas ?? tier;
      if (!tier || !widthEl || !(docSpanSec > 0)) return;
      const width = Math.max(1, widthEl.clientWidth);
      const scrollLeft = tier.scrollLeft;
      const anchorTime = (scrollLeft + width * frac) / zoomPxPerSec;
      setZoomPercent(clamped);
      setZoomMode(nextMode);
      requestAnimationFrame(() => {
        const t = tierContainerRef.current;
        const c = waveCanvasRef.current;
        if (!t || !c || !(docSpanSec > 0)) return;
        const w = Math.max(1, c.clientWidth);
        const target = Math.max(0, anchorTime * newPxPerSec - w * frac);
        const { viewportScrollLeftPx } = applyTimelineViewportScroll({
          tier: t,
          ws: null,
          documentSpanSec: docSpanSec,
          mediaDurSec: 0,
          zoomPxPerSec: newPxPerSec,
          targetScrollLeftPx: target,
        });
        onLogicalTimelineScrollSync?.(viewportScrollLeftPx);
      });
    },
    [
      docSpanSec,
      zoomPxPerSec,
      fitPxPerSec,
      maxZoomPercent,
      minZoomPercent,
      playerIsReady,
      playerDuration,
      playerInstanceRef,
      setZoomPercent,
      setZoomMode,
      tierContainerRef,
      waveCanvasRef,
      onLogicalTimelineScrollSync,
    ],
  );

  const zoomToPercentRef = useLatest(zoomToPercent);

  // 适应选区用 70% 居中。无媒体适应全部先铺满视口；文字更密时加宽，并从内容起点排起。
  const zoomRangeIntoView = useCallback(
    (
      startTime: number,
      endTime: number,
      mode: 'fit-all' | 'fit-selection',
      fillFraction: number,
      minPxPerSec?: number,
    ) => {
      const ws = playerInstanceRef.current;
      const uttDur = endTime - startTime;
      if (uttDur <= 0) return;
      const mediaDur = playerDuration || 0;

      if (ws && playerIsReady) {
        if (
          mediaDur > 0 &&
          docSpanSec > mediaDur &&
          waveCanvasRef.current &&
          tierContainerRef.current
        ) {
          const width = Math.max(1, waveCanvasRef.current.clientWidth);
          const ranged = resolveRangeZoomPxPerSec({
            width,
            fillFraction,
            durationSec: uttDur,
            docSpanSec,
            ...(minPxPerSec !== undefined ? { minPxPerSec } : {}),
          });
          const targetPercent = Math.round((ranged.pxPerSec / fitPxPerSec) * 100);
          const clamped = clampTimelineZoomPercent(
            targetPercent,
            fitPxPerSec,
            maxZoomPercent,
            minZoomPercent,
          );
          const newPxPerSec = Math.max(1, fitPxPerSec * (clamped / 100));
          const anchorTime = ranged.alignStart ? startTime : (startTime + endTime) / 2;
          const anchorFraction = ranged.alignStart ? 0.04 : 0.5;
          const scrollTarget = Math.max(0, anchorTime * newPxPerSec - width * anchorFraction);
          setZoomMode(mode);
          const run = () => {
            const t = tierContainerRef.current;
            const w = playerInstanceRef.current;
            if (!t || !w) return;
            const { viewportScrollLeftPx } = applyTimelineViewportScroll({
              tier: t,
              ws: w,
              documentSpanSec: docSpanSec,
              mediaDurSec: mediaDur,
              zoomPxPerSec: newPxPerSec,
              targetScrollLeftPx: scrollTarget,
            });
            onLogicalTimelineScrollSync?.(viewportScrollLeftPx);
          };
          if (clamped === zoomPercent) {
            run();
          } else {
            setZoomPercent(clamped);
            ws.once('zoom', () => {
              requestAnimationFrame(run);
            });
          }
          return;
        }
        const width = ws.getWidth();
        const ranged = resolveRangeZoomPxPerSec({
          width,
          fillFraction,
          durationSec: uttDur,
          docSpanSec,
          ...(minPxPerSec !== undefined ? { minPxPerSec } : {}),
        });
        const targetPercent = Math.round((ranged.pxPerSec / fitPxPerSec) * 100);
        const clamped = clampTimelineZoomPercent(
          targetPercent,
          fitPxPerSec,
          maxZoomPercent,
          minZoomPercent,
        );
        const newPxPerSec = Math.max(1, fitPxPerSec * (clamped / 100));
        const anchorTime = ranged.alignStart ? startTime : (startTime + endTime) / 2;
        const anchorFraction = ranged.alignStart ? 0.04 : 0.5;
        const scrollTarget = Math.max(0, anchorTime * newPxPerSec - width * anchorFraction);
        const applyScroll = () => {
          const tier = tierContainerRef.current;
          const { viewportScrollLeftPx } = applyTimelineViewportScroll({
            tier,
            ws,
            documentSpanSec: docSpanSec,
            mediaDurSec: mediaDur,
            zoomPxPerSec: newPxPerSec,
            targetScrollLeftPx: scrollTarget,
          });
          onLogicalTimelineScrollSync?.(viewportScrollLeftPx);
        };
        setZoomMode(mode);
        if (clamped === zoomPercent) {
          applyScroll();
        } else {
          ws.once('zoom', applyScroll);
          setZoomPercent(clamped);
        }
        return;
      }

      const tier = tierContainerRef.current;
      const canvas = waveCanvasRef.current;
      const widthEl = canvas ?? tier;
      if (!tier || !widthEl || !(docSpanSec > 0)) return;
      const width = Math.max(1, widthEl.clientWidth);
      const ranged = resolveRangeZoomPxPerSec({
        width,
        fillFraction,
        durationSec: uttDur,
        docSpanSec,
        ...(minPxPerSec !== undefined ? { minPxPerSec } : {}),
      });
      const targetPercent = Math.round((ranged.pxPerSec / fitPxPerSec) * 100);
      const clamped = clampTimelineZoomPercent(
        targetPercent,
        fitPxPerSec,
        maxZoomPercent,
        minZoomPercent,
      );
      const newPxPerSec = Math.max(1, fitPxPerSec * (clamped / 100));
      const anchorTime = ranged.alignStart ? startTime : (startTime + endTime) / 2;
      const anchorFraction = ranged.alignStart ? 0.04 : 0.5;
      const scrollTarget = Math.max(0, anchorTime * newPxPerSec - width * anchorFraction);
      setZoomMode(mode);
      setZoomPercent(clamped);
      requestAnimationFrame(() => {
        const t = tierContainerRef.current;
        if (!t) return;
        const { viewportScrollLeftPx } = applyTimelineViewportScroll({
          tier: t,
          ws: null,
          documentSpanSec: docSpanSec,
          mediaDurSec: 0,
          zoomPxPerSec: newPxPerSec,
          targetScrollLeftPx: scrollTarget,
        });
        onLogicalTimelineScrollSync?.(viewportScrollLeftPx);
      });
    },
    [
      docSpanSec,
      fitPxPerSec,
      maxZoomPercent,
      minZoomPercent,
      zoomPercent,
      playerIsReady,
      playerDuration,
      playerInstanceRef,
      setZoomPercent,
      setZoomMode,
      tierContainerRef,
      waveCanvasRef,
      onLogicalTimelineScrollSync,
    ],
  );

  const zoomToUnit = useCallback(
    (startTime: number, endTime: number) => {
      zoomRangeIntoView(startTime, endTime, 'fit-selection', 0.7);
    },
    [zoomRangeIntoView],
  );

  const zoomToExtent = useCallback(
    (startTime: number, endTime: number, minPxPerSec?: number) => {
      zoomRangeIntoView(startTime, endTime, 'fit-all', 0.9, minPxPerSec);
    },
    [zoomRangeIntoView],
  );

  // ---- WaveSurfer scroll/zoom → 同步刻度尺；纯文本壳层则用 tier + 逻辑时长 ----
  useEffect(() => {
    // 惯性滚动时 `scroll` 事件极密；`setRulerView` 若每次同步会拖垮主线程。合并到每帧最多一次 |
    // Trackpad inertia fires scroll events very densely; coalesce ruler React updates to rAF.
    let rulerRaf: number | null = null;
    let pendingRuler: { start: number; end: number } | null = null;
    let pendingScrollLeftForRulerFrame: number | null = null;
    const flushRuler = () => {
      rulerRaf = null;
      if (pendingRuler) {
        setRulerView(pendingRuler);
        pendingRuler = null;
      }
      if (pendingScrollLeftForRulerFrame != null) {
        onBatchedRulerFrameScrollLeft?.(pendingScrollLeftForRulerFrame);
        pendingScrollLeftForRulerFrame = null;
      }
    };
    const scheduleRulerView = (v: { start: number; end: number }, scrollLeftPx: number) => {
      pendingRuler = v;
      pendingScrollLeftForRulerFrame = scrollLeftPx;
      if (rulerRaf == null) {
        rulerRaf = requestAnimationFrame(flushRuler);
      }
    };
    const cancelRulerRaf = () => {
      if (rulerRaf != null) {
        cancelAnimationFrame(rulerRaf);
        rulerRaf = null;
        pendingRuler = null;
        pendingScrollLeftForRulerFrame = null;
      }
    };

    const ws = playerInstanceRef.current;
    if (ws && playerIsReady) {
      const dur = playerDuration || 0;
      const tier = tierContainerRef.current;
      const canvas = waveCanvasRef.current;

      if (dur > 0 && docSpanSec > dur && tier && canvas && zoomPxPerSec > 0) {
        const span = Math.max(dur, docSpanSec);
        const rulerFromTier = (scrollLeft: number) => {
          const clientWidth = Math.max(1, canvas.clientWidth);
          const totalWidth = Math.max(clientWidth, Math.ceil(span * zoomPxPerSec));
          return {
            start: (scrollLeft / totalWidth) * span,
            end: Math.min(span, ((scrollLeft + clientWidth) / totalWidth) * span),
          };
        };
        const syncRulerFromTier = () => {
          const { tierScrollLeftPx, viewportScrollLeftPx } = applyTimelineViewportScroll({
            tier,
            ws,
            documentSpanSec: docSpanSec,
            mediaDurSec: dur,
            zoomPxPerSec,
            targetScrollLeftPx: tier.scrollLeft,
          });
          scheduleRulerView(rulerFromTier(tierScrollLeftPx), viewportScrollLeftPx);
        };
        {
          const { tierScrollLeftPx, viewportScrollLeftPx } = applyTimelineViewportScroll({
            tier,
            ws,
            documentSpanSec: docSpanSec,
            mediaDurSec: dur,
            zoomPxPerSec,
            targetScrollLeftPx: tier.scrollLeft,
          });
          setRulerView(rulerFromTier(tierScrollLeftPx));
          onBatchedRulerFrameScrollLeft?.(viewportScrollLeftPx);
        }
        tier.addEventListener('scroll', syncRulerFromTier, { passive: true });
        return () => {
          cancelRulerRaf();
          tier.removeEventListener('scroll', syncRulerFromTier);
        };
      }

      const readRulerFromDom = () => {
        if (dur <= 0 || zoomPxPerSec <= 0) return null;
        const scrollLeft = ws.getScroll();
        const clientWidth = ws.getWidth();
        const totalWidth = Math.max(clientWidth, Math.ceil(dur * zoomPxPerSec));
        return {
          view: {
            start: (scrollLeft / totalWidth) * dur,
            end: Math.min(dur, ((scrollLeft + clientWidth) / totalWidth) * dur),
          },
          scrollLeft,
        };
      };

      const syncTierFromWaveformScroll = (targetScrollLeftPx: number) => {
        const tier = tierContainerRef.current;
        if (!tier) return;
        applyTimelineViewportScroll({
          tier,
          ws,
          documentSpanSec: docSpanSec,
          mediaDurSec: dur,
          zoomPxPerSec,
          targetScrollLeftPx,
        });
      };

      const syncFromDom = (rulerMode: 'immediate' | 'rAF' = 'rAF') => {
        const r = readRulerFromDom();
        if (!r) return;
        if (rulerMode === 'immediate') {
          setRulerView(r.view);
          onBatchedRulerFrameScrollLeft?.(r.scrollLeft);
        } else {
          scheduleRulerView(r.view, r.scrollLeft);
        }
        syncTierFromWaveformScroll(r.scrollLeft);
      };

      const unsubScroll = ws.on('scroll', (startTime: number, endTime: number) => {
        const sl = ws.getScroll();
        scheduleRulerView({ start: startTime, end: endTime }, sl);
        syncTierFromWaveformScroll(sl);
      });
      const unsubZoom = ws.on('zoom', () => {
        requestAnimationFrame(() => {
          syncFromDom('rAF');
        });
      });

      syncFromDom('immediate');
      return () => {
        cancelRulerRaf();
        unsubScroll();
        unsubZoom();
      };
    }

    // 与首分支一致：仅当 WaveSurfer 已就绪时才由实例接管；否则允许文献轴兜底（避免「实例已建但未 ready」时缩放/标尺失效）
    if ((playerInstanceRef.current && playerIsReady) || !(docSpanSec > 0) || zoomPxPerSec <= 0) {
      return undefined;
    }
    const tier = tierContainerRef.current;
    const canvas = waveCanvasRef.current;
    const widthEl = canvas ?? tier;
    if (!tier || !widthEl) return undefined;

    const syncFromTier = () => {
      const scrollLeft = tier.scrollLeft;
      const clientWidth = Math.max(1, widthEl.clientWidth);
      const totalWidth = Math.max(clientWidth, Math.ceil(docSpanSec * zoomPxPerSec));
      scheduleRulerView(
        {
          start: (scrollLeft / totalWidth) * docSpanSec,
          end: Math.min(docSpanSec, ((scrollLeft + clientWidth) / totalWidth) * docSpanSec),
        },
        scrollLeft,
      );
    };

    {
      const scrollLeft = tier.scrollLeft;
      const clientWidth = Math.max(1, widthEl.clientWidth);
      const totalWidth = Math.max(clientWidth, Math.ceil(docSpanSec * zoomPxPerSec));
      setRulerView({
        start: (scrollLeft / totalWidth) * docSpanSec,
        end: Math.min(docSpanSec, ((scrollLeft + clientWidth) / totalWidth) * docSpanSec),
      });
      onBatchedRulerFrameScrollLeft?.(scrollLeft);
    }
    tier.addEventListener('scroll', syncFromTier, { passive: true });
    return () => {
      cancelRulerRaf();
      tier.removeEventListener('scroll', syncFromTier);
    };
  }, [
    zoomPxPerSec,
    selectedMediaUrl,
    playerIsReady,
    playerDuration,
    playerInstanceRef,
    tierContainerRef,
    waveCanvasRef,
    docSpanSec,
    onBatchedRulerFrameScrollLeft,
  ]);

  // ---- Wheel 拦截：Ctrl/⌘+滚轮缩放，普通滚轮平移 ----
  useEffect(() => {
    const wheelRoot = waveformWheelCaptureRootRef?.current ?? waveCanvasRef.current;
    if (!wheelRoot) return;
    /** 缩放锚点仍以波形视口为准（壳层可能比 wave canvas 宽/含 gap）| Zoom anchor uses wave canvas width when available */
    const anchorEl = waveCanvasRef.current ?? wheelRoot;
    const onWheel = (e: WheelEvent) => {
      // Alt+滚轮保留给波形振幅调节（由上层波形容器处理）| Reserve Alt+wheel for waveform amplitude adjustment in parent container.
      if (e.altKey) return;
      if (!e.ctrlKey && !e.metaKey && shouldBypassTimelineWheel(e.target, wheelRoot, e)) {
        return;
      }
      const textFlowLanes = elementUsesTextFlowLayout(tierContainerRef.current);
      const ws = playerInstanceRef.current;
      const mediaDurPan = playerDuration || 0;
      if (ws && playerIsReady) {
        if (mediaDurPan > 0 && docSpanSec > mediaDurPan) {
          const tier = textFlowLanes ? null : tierContainerRef.current;
          if (tier) {
            if (e.ctrlKey || e.metaKey) {
              e.preventDefault();
              const rect = anchorEl.getBoundingClientRect();
              const frac = (e.clientX - rect.left) / rect.width;
              const factor = e.deltaY > 0 ? 1 / 1.15 : 1.15;
              zoomToPercentRef.current(zoomPercentRef.current * factor, frac);
            } else {
              e.preventDefault();
              const { viewportScrollLeftPx } = applyTimelineViewportWheelPan({
                tier,
                ws,
                documentSpanSec: docSpanSec,
                mediaDurSec: mediaDurPan,
                zoomPxPerSec,
                deltaPx: resolveTimelineWheelPanDelta(e),
              });
              onLogicalTimelineScrollSync?.(viewportScrollLeftPx);
            }
            return;
          }
        }
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          const rect = anchorEl.getBoundingClientRect();
          const frac = (e.clientX - rect.left) / rect.width;
          const factor = e.deltaY > 0 ? 1 / 1.15 : 1.15;
          zoomToPercentRef.current(zoomPercentRef.current * factor, frac);
        } else {
          e.preventDefault();
          const { viewportScrollLeftPx } = applyTimelineViewportWheelPan({
            tier: textFlowLanes ? null : tierContainerRef.current,
            ws,
            documentSpanSec: docSpanSec,
            mediaDurSec: mediaDurPan,
            zoomPxPerSec,
            deltaPx: resolveTimelineWheelPanDelta(e),
          });
          onLogicalTimelineScrollSync?.(viewportScrollLeftPx);
        }
        return;
      }
      const tier = tierContainerRef.current;
      if ((playerInstanceRef.current && playerIsReady) || !tier || !(docSpanSec > 0)) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = anchorEl.getBoundingClientRect();
        const frac = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
        const factor = e.deltaY > 0 ? 1 / 1.15 : 1.15;
        zoomToPercentRef.current(zoomPercentRef.current * factor, frac);
      } else {
        e.preventDefault();
        const tier = tierContainerRef.current;
        if (!tier) return;
        const { viewportScrollLeftPx } = applyTimelineViewportWheelPan({
          tier,
          ws: null,
          documentSpanSec: docSpanSec,
          mediaDurSec: 0,
          zoomPxPerSec,
          deltaPx: resolveTimelineWheelPanDelta(e),
        });
        onLogicalTimelineScrollSync?.(viewportScrollLeftPx);
      }
    };
    const opts: AddEventListenerOptions = { passive: false, capture: true };
    wheelRoot.addEventListener('wheel', onWheel, opts);
    return () => wheelRoot.removeEventListener('wheel', onWheel, opts);
  }, [
    selectedMediaUrl,
    playerIsReady,
    playerDuration,
    playerInstanceRef,
    waveCanvasRef,
    waveformWheelCaptureRootRef,
    tierContainerRef,
    docSpanSec,
    zoomPercentRef,
    zoomPxPerSec,
    zoomToPercentRef,
    onLogicalTimelineScrollSync,
  ]);

  // ---- Wheel 拦截（tier lanes）：与波形同步 ----
  useEffect(() => {
    const root = tierWheelCaptureRootRef?.current ?? tierContainerRef.current;
    if (!root) return;
    const onWheel = (e: WheelEvent) => {
      const tier = tierContainerRef.current;
      if (!tier) return;
      // Alt+滚轮保留给波形振幅调节（由上层波形容器处理）| Reserve Alt+wheel for waveform amplitude adjustment in parent container.
      if (e.altKey) return;
      if (!e.ctrlKey && !e.metaKey && shouldBypassTimelineWheel(e.target, root, e)) {
        return;
      }
      const ws = playerInstanceRef.current;
      const mediaDurPan = playerDuration || 0;
      if (ws && playerIsReady) {
        if (mediaDurPan > 0 && docSpanSec > mediaDurPan) {
          if (e.ctrlKey || e.metaKey) {
            e.preventDefault();
            const rect = tier.getBoundingClientRect();
            const frac = (e.clientX - rect.left) / rect.width;
            const factor = e.deltaY > 0 ? 1 / 1.15 : 1.15;
            zoomToPercentRef.current(zoomPercentRef.current * factor, frac);
          } else {
            e.preventDefault();
            const { viewportScrollLeftPx } = applyTimelineViewportWheelPan({
              tier,
              ws,
              documentSpanSec: docSpanSec,
              mediaDurSec: mediaDurPan,
              zoomPxPerSec,
              deltaPx: resolveTimelineWheelPanDelta(e),
            });
            onLogicalTimelineScrollSync?.(viewportScrollLeftPx);
          }
          return;
        }
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault();
          const rect = tier.getBoundingClientRect();
          const frac = (e.clientX - rect.left) / rect.width;
          const factor = e.deltaY > 0 ? 1 / 1.15 : 1.15;
          zoomToPercentRef.current(zoomPercentRef.current * factor, frac);
        } else {
          e.preventDefault();
          const { viewportScrollLeftPx } = applyTimelineViewportWheelPan({
            tier,
            ws,
            documentSpanSec: docSpanSec,
            mediaDurSec: mediaDurPan,
            zoomPxPerSec,
            deltaPx: resolveTimelineWheelPanDelta(e),
          });
          onLogicalTimelineScrollSync?.(viewportScrollLeftPx);
        }
        return;
      }
      if ((playerInstanceRef.current && playerIsReady) || !(docSpanSec > 0)) return;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = tier.getBoundingClientRect();
        const frac = rect.width > 0 ? (e.clientX - rect.left) / rect.width : 0.5;
        const factor = e.deltaY > 0 ? 1 / 1.15 : 1.15;
        zoomToPercentRef.current(zoomPercentRef.current * factor, frac);
      } else {
        e.preventDefault();
        const { viewportScrollLeftPx } = applyTimelineViewportWheelPan({
          tier,
          ws: null,
          documentSpanSec: docSpanSec,
          mediaDurSec: 0,
          zoomPxPerSec,
          deltaPx: resolveTimelineWheelPanDelta(e),
        });
        onLogicalTimelineScrollSync?.(viewportScrollLeftPx);
      }
    };
    const opts: AddEventListenerOptions = { passive: false, capture: true };
    root.addEventListener('wheel', onWheel, opts);
    return () => root.removeEventListener('wheel', onWheel, opts);
  }, [
    selectedMediaUrl,
    playerIsReady,
    playerDuration,
    playerInstanceRef,
    tierContainerRef,
    tierWheelCaptureRootRef,
    docSpanSec,
    zoomPercentRef,
    zoomPxPerSec,
    zoomToPercentRef,
    onLogicalTimelineScrollSync,
  ]);

  // ---- 播放时视口自动跟随（读 `transcriptionPlaybackClock`，避免依赖上层 `playerCurrentTime` state）----
  useEffect(() => {
    if (!playerIsPlaying) return;
    const mediaDur = playerDuration || 0;
    const maybeFollow = () => {
      if (elementUsesTextFlowLayout(tierContainerRef.current)) return;
      const t = getTranscriptionPlaybackClockSnapshot();
      if (mediaDur > 0 && docSpanSec > mediaDur) {
        const ws = playerInstanceRef.current;
        const tier = tierContainerRef.current;
        if (!ws || !tier) return;
        const width = ws.getWidth();
        const scrollLeft = tier.scrollLeft;
        const rightEdge = (scrollLeft + width * 0.85) / zoomPxPerSec;
        if (t > rightEdge) {
          const target = Math.max(0, t * zoomPxPerSec - width * 0.15);
          const { viewportScrollLeftPx } = applyTimelineViewportScroll({
            tier,
            ws,
            documentSpanSec: docSpanSec,
            mediaDurSec: mediaDur,
            zoomPxPerSec,
            targetScrollLeftPx: target,
          });
          onLogicalTimelineScrollSync?.(viewportScrollLeftPx);
        }
        return;
      }
      const ws = playerInstanceRef.current;
      if (!ws) return;
      const scrollLeft = ws.getScroll();
      const width = ws.getWidth();
      const rightEdge = (scrollLeft + width * 0.85) / zoomPxPerSec;
      if (t > rightEdge) {
        const target = t * zoomPxPerSec - width * 0.15;
        const tier = tierContainerRef.current;
        const { viewportScrollLeftPx } = applyTimelineViewportScroll({
          tier,
          ws,
          documentSpanSec: docSpanSec,
          mediaDurSec: mediaDur,
          zoomPxPerSec,
          targetScrollLeftPx: target,
        });
        onLogicalTimelineScrollSync?.(viewportScrollLeftPx);
      }
    };
    maybeFollow();
    return subscribeTranscriptionPlaybackClock(maybeFollow);
  }, [
    playerIsPlaying,
    zoomPxPerSec,
    playerInstanceRef,
    tierContainerRef,
    playerDuration,
    docSpanSec,
    onLogicalTimelineScrollSync,
  ]);

  return {
    rulerView,
    zoomToPercent,
    zoomToUnit,
    zoomToExtent,
  };
}
