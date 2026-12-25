import { desktopPeakOverviewUrl, loadDesktopWaveformPeaks } from '../../utils/desktopWaveform';
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import WaveSurfer from 'wavesurfer.js';
import type { GenericPlugin } from 'wavesurfer.js/dist/base-plugin.js';
import RegionsPlugin from 'wavesurfer.js/dist/plugins/regions.esm.js';
import { useLatest } from '../ui/useLatest';
import {
  evaluateSegmentTimeUpdateGuard,
  type SegmentSeekGuard,
} from '../../utils/segmentPlaybackGuard';
import {
  getWaveformDisplayHeights,
  type WaveformDisplayMode,
} from '../../utils/waveformDisplayMode';
import {
  getWaveformVisualStylePreset,
  type WaveformVisualStyle,
} from '../../utils/waveformVisualStyle';
import { createLogger } from '../../observability/logger';
import {
  getTranscriptionPlaybackClockSnapshot,
  setTranscriptionPlaybackClock,
} from '../transcription/transcriptionPlaybackClock';

const log = createLogger('useWaveSurfer');

function clampTimeToMediaDuration(timeSec: number, mediaDurationSec: number): number {
  if (mediaDurationSec <= 0) return Math.max(0, timeSec);
  return Math.max(0, Math.min(timeSec, mediaDurationSec));
}

type RegionHandle = {
  id: string;
  start: number;
  end: number;
  on: (event: string, callback: (...args: unknown[]) => void) => void;
  remove: () => void;
};

export interface WaveSurferRegion {
  id: string;
  start: number;
  end: number;
  skipProcessing?: boolean;
}

export interface UseWaveSurferOptions {
  mediaElement?: HTMLMediaElement | undefined;
  playbackSourceIdentity?: string | undefined;
  videoOnly?: boolean;
  playbackScope?: string | undefined;
  /** URL of audio to load. Instance is (re)created when this changes. */
  mediaUrl: string | undefined;
  /** Region descriptors rendered on the waveform. Memoize for stability. */
  regions?: WaveSurferRegion[];
  regionWindow?: { at: (duration: number, left: number) => WaveSurferRegion[]; left: number };
  /** IDs of all selected regions (highlighted differently). */
  activeRegionIds?: Set<string>;
  /** ID of the primary selected region (yellow highlight). */
  primaryRegionId?: string;
  /** Fires when the user clicks a region. `clickTime` is the waveform time at the click position. */
  onRegionClick?: (regionId: string, clickTime: number, event: MouseEvent) => void;
  /** Fires during region drag / resize. */
  onRegionUpdate?: (regionId: string, start: number, end: number) => void;
  /** Fires when region drag / resize ends. */
  onRegionUpdateEnd?: (regionId: string, start: number, end: number) => void;
  /** Fires when user drag-creates a new region on empty waveform area. */
  onRegionCreate?: (start: number, end: number) => void;
  /** Fires on right-click of a region. */
  onRegionContextMenu?: (regionId: string, x: number, y: number) => void;
  /** Fires on right-click of waveform space that is not a region. */
  onWaveformEmptyContextMenu?: (time: number, x: number, y: number) => void;
  /** Fires on double-click of a region. */
  onRegionDblClick?: (regionId: string, start: number, end: number) => void;
  /** Fires on every playback time tick. */
  onTimeUpdate?: (time: number) => void;
  /** 像素/秒缩放比例 */
  zoomLevel?: number;
  /** 键盘标记起点时间（显示为绿色标记线），undefined 表示无标记 */
  startMarker?: number | undefined;
  /** Whether the waveform area currently has keyboard focus */
  waveformFocused?: boolean;
  /** Whether segment-bounded playback should loop */
  segmentLoop?: boolean;
  stopAtSegmentEnd?: boolean;
  onSegmentEnd?: () => void;
  /** Whether full-track playback should loop on finish */
  globalLoop?: boolean;
  /** Playback rate override for segment playback (0.25–2). When set,
   *  playRegion will use this rate instead of the global playbackRate.
   *  The global rate shown in the toolbar is unaffected. */
  segmentPlaybackRate?: number;
  /** Sub-selection range to render as a highlight inside a region */
  subSelection?: { start: number; end: number } | null;
  /** Fires when user Alt+pointerdowns on a region (for sub-range drag) */
  onRegionAltPointerDown?: (
    regionId: string,
    time: number,
    pointerId: number,
    clientX: number,
  ) => void;
  /** Whether WaveSurfer should auto-scroll/center during playback */
  autoScrollDuringPlayback?: boolean;
  /** Publish the renderer time in the same frame for a viewport with one scroll owner. */
  syncPlaybackClock?: boolean;
  /** WaveSurfer 波形区高度（像素）| Waveform canvas height in pixels */
  waveformHeight?: number;
  /** 波形增益倍率（1 = 默认，>1 峰值放大）| Amplitude scale multiplier via barHeight */
  amplitudeScale?: number;
  /** 波形显示模式 | Waveform display mode */
  waveformDisplayMode?: WaveformDisplayMode;
  /** 波形视觉样式 | Waveform visual style */
  waveformVisualStyle?: WaveformVisualStyle;
  /** 播放头宽度。缺省 0，沿用旧转写页不画光标。 */
  cursorWidth?: number;
  /** 覆盖预设波峰色。缺省沿用视觉样式。 */
  waveColor?: string;
  /** 覆盖已播放波峰色。缺省沿用视觉样式。 */
  progressColor?: string;
  /** 覆盖预设播放头色。缺省沿用视觉样式。 */
  cursorColor?: string;
  /** 当前句段在波形上的选区底色。缺省沿用旧转写页的状态色。 */
  primaryRegionColor?: string;
  /** 当前句段选区的左右边。缺省不画。 */
  primaryRegionEdgeColor?: string;
  /** 其余句段的选区底色。缺省沿用旧转写页的状态色。 */
  regionColor?: string;
  /** 其余句段选区的左右边。缺省不画。 */
  regionEdgeColor?: string;
  /** 缺省可拖可拉。只读时间轴传 false。 */
  regionsInteractive?: boolean;
}

export function useWaveSurfer(options: UseWaveSurferOptions) {
  const {
    mediaUrl,
    mediaElement,
    playbackSourceIdentity,
    videoOnly = false,
    playbackScope,
    regions: allRegions,
    regionWindow,
    activeRegionIds,
    primaryRegionId,
    startMarker,
    waveformFocused,
  } = options;

  // Mirror callbacks in a ref so the heavy init effect doesn't re-run when they change.
  const cbRef = useLatest(options);

  // WS8-X1：宿主节点可能在生命周期 effect 之后才挂上（effect 读到 null 就再也不建实例，卡在“解码中”）。
  // 用 ref 对象的 setter 记下非空宿主，作为 effect 依赖，挂上后重跑。
  // WS8-X1: the host can attach after the lifecycle effect ran (null → no instance, stuck "decoding").
  // The ref setter records non-null hosts as state so the effect re-runs once the host attaches.
  const [waveformHost, setWaveformHost] = useState<HTMLDivElement | null>(null);
  const waveformRef = useMemo<MutableRefObject<HTMLDivElement | null>>(() => {
    let element: HTMLDivElement | null = null;
    return {
      get current() {
        return element;
      },
      set current(next: HTMLDivElement | null) {
        element = next;
        if (next) setWaveformHost(next);
      },
    };
  }, []);
  const spectrogramRef = useRef<HTMLDivElement | null>(null);
  const instanceRef = useRef<WaveSurfer | null>(null);
  const regionsRef = useRef<ReturnType<typeof RegionsPlugin.create> | null>(null);
  const mediaUrlRef = useRef<string | undefined>(playbackSourceIdentity ?? mediaUrl);
  const playbackScopeRef = useRef(playbackScope);
  const peakCache = useRef<{ mediaUrl: string; peaks: Float32Array; durationSec: number } | null>(
    null,
  );
  const restorePlaybackRef = useRef<{
    time: number;
    shouldResume: boolean;
    scrollLeft: number | undefined;
    segmentRateActive: boolean;
    playbackRate: number;
  } | null>(null);
  // Segment-bounded playback: when set, auto-stop (or loop) at this time.
  const segmentBoundsRef = useRef<{ start: number; end: number } | null>(null);
  // Guard that filters stale timeupdate events until the seek lands in segment bounds.
  const segmentSeekGuardRef = useRef<SegmentSeekGuard | null>(null);
  // True while WaveSurfer rate is overridden by segment-specific rate.
  const segmentRateActiveRef = useRef(false);
  /** Effective segment rate while segmentRateActiveRef is true (for display-mode restore). */
  const activeSegmentRateRef = useRef<number | null>(null);
  /** Latest audio clock sample; store commits at rAF (or immediate flush); no React state for time. */
  const latestPlaybackTimeRef = useRef(0);
  const playbackVisualRafRef = useRef<number | null>(null);
  const commitPlaybackVisualRef = useRef<((time: number, invokeCallback: boolean) => void) | null>(
    null,
  );
  const schedulePlaybackVisualRef = useRef<(() => void) | null>(null);

  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const regions = regionWindow?.at(duration, regionWindow.left) ?? allRegions;
  const [playbackRate, _setRate] = useState(1);
  const [volume, _setVol] = useState(0.9);
  /** 媒体加载失败时的错误信息；null 表示无错误 | Error message when media load fails; null means no error */
  const [loadError, setLoadError] = useState<string | null>(null);

  // Keep refs in sync so the init effect can apply rate/volume without depending on state.
  const rateRef = useRef(playbackRate);
  const volRef = useRef(volume);

  const setPlaybackRate = useCallback((r: number) => {
    _setRate(r);
    rateRef.current = r;
  }, []);

  const setVolume = useCallback((v: number) => {
    _setVol(v);
    volRef.current = v;
  }, []);

  const showSpectrogram =
    !videoOnly &&
    (options.waveformDisplayMode === 'spectrogram' || options.waveformDisplayMode === 'split');

  // ---- Core lifecycle: create / destroy WaveSurfer when media URL changes ----
  useEffect(() => {
    const container = waveformRef.current;
    if (!container) return;
    let disposed = false;
    const peaksAbort = new AbortController();
    const peakUrl = desktopPeakOverviewUrl(mediaUrl);
    const currentOptions = cbRef.current;
    const visualStylePreset = getWaveformVisualStylePreset(currentOptions.waveformVisualStyle);
    const totalHeight = currentOptions.waveformHeight ?? 180;
    const mode = currentOptions.waveformDisplayMode ?? 'waveform';
    const splitHeights = getWaveformDisplayHeights(totalHeight, mode);
    const effectiveWaveformHeight =
      mode === 'split' ? splitHeights.waveformPrimaryHeight : totalHeight;
    const effectiveSpectrogramHeight =
      mode === 'split' ? splitHeights.spectrogramHeight : totalHeight;
    // Cleanup may already have stashed playback before destroying the previous
    // instance (React runs cleanup before this effect). Keep that stash only for
    // same-media rebuilds; drop it when the URL changes (#506).
    const existing = instanceRef.current;
    if (
      existing &&
      mediaUrl &&
      (playbackSourceIdentity ?? mediaUrl) === mediaUrlRef.current &&
      playbackScope === playbackScopeRef.current
    ) {
      const segmentRateActive = segmentRateActiveRef.current;
      const effectiveRate =
        segmentRateActive && activeSegmentRateRef.current != null
          ? activeSegmentRateRef.current
          : rateRef.current;
      restorePlaybackRef.current = {
        time: existing.getCurrentTime() || 0,
        shouldResume: existing.isPlaying() || false,
        scrollLeft:
          currentOptions.autoScrollDuringPlayback === false ? existing.getScroll() : undefined,
        segmentRateActive,
        playbackRate: effectiveRate,
      };
    } else if (
      !mediaUrl ||
      (playbackSourceIdentity ?? mediaUrl) !== mediaUrlRef.current ||
      playbackScope !== playbackScopeRef.current
    ) {
      restorePlaybackRef.current = null;
    }

    existing?.destroy();
    instanceRef.current = null;
    regionsRef.current = null;
    setIsReady(false);
    setTranscriptionPlaybackClock(0);
    setDuration(0);
    setIsPlaying(false);
    setLoadError(null);

    if (!mediaUrl) {
      mediaUrlRef.current = undefined;
      return;
    }

    // 异步初始化：按需加载频谱图插件以避免 worker_threads 浏览器警告
    // Async init: lazy-load spectrogram plugin to avoid worker_threads browser warning
    let layoutResizeObserver: ResizeObserver | null = null;
    let layoutResizeRaf: number | null = null;
    void (async () => {
      // Safari / WebKit：首帧 flex 高度或 ref 链未稳定时直接 create 会得到空画布；延后到连续两帧 layout 后再读容器。
      // Safari: defer init until layout settles so the wave canvas is not created at 0×0.
      await new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      });
      if (disposed) return;
      const liveContainer = waveformRef.current;
      if (!liveContainer?.isConnected) return;
      const liveSpectrogram = spectrogramRef.current;

      const plugin = RegionsPlugin.create();
      regionsRef.current = plugin;
      const plugins: GenericPlugin[] = [plugin];

      let spectrogramPlugin: GenericPlugin | null = null;
      if (showSpectrogram && liveSpectrogram && peakUrl === null) {
        const { default: SpectrogramPlugin } =
          await import('wavesurfer.js/dist/plugins/spectrogram.esm.js');
        if (disposed) return;
        spectrogramPlugin = SpectrogramPlugin.create({
          container: liveSpectrogram,
          height: effectiveSpectrogramHeight,
          labels: false,
          scale: 'mel',
          fftSamples: 1024,
          gainDB: 22,
          rangeDB: 78,
          colorMap: 'roseus',
          maxCanvasWidth: 16000,
          useWebWorker: false,
        });
        plugins.push(spectrogramPlugin);
      }

      const waveformWaveColor =
        currentOptions.waveformDisplayMode === 'spectrogram'
          ? 'transparent'
          : (currentOptions.waveColor ?? visualStylePreset.waveColor);
      const waveformProgressColor =
        currentOptions.waveformDisplayMode === 'spectrogram'
          ? 'transparent'
          : (currentOptions.progressColor ?? visualStylePreset.progressColor);

      if (disposed) return;

      const ws = WaveSurfer.create({
        ...(mediaElement ? { media: mediaElement } : {}),
        // Keep the video timeline and cursor, while leaving the peak canvas empty.
        ...(videoOnly ? { renderFunction: () => undefined } : {}),
        container: liveContainer,
        waveColor: waveformWaveColor,
        progressColor: waveformProgressColor,
        cursorColor: currentOptions.cursorColor ?? visualStylePreset.cursorColor,
        cursorWidth: currentOptions.cursorWidth ?? 0,
        height: effectiveWaveformHeight,
        normalize: true,
        dragToSeek: false,
        autoScroll: currentOptions.autoScrollDuringPlayback !== false,
        autoCenter: currentOptions.autoScrollDuringPlayback !== false,
        plugins,
        minPxPerSec: currentOptions.zoomLevel ?? 1,
        barWidth: visualStylePreset.barWidth,
        barHeight: currentOptions.amplitudeScale ?? 1,
        barGap: visualStylePreset.barGap,
        barRadius: visualStylePreset.barRadius,
      });

      // The spectrogram plugin renders its wrapper into the dedicated spectrogram container
      // (outside wavesurfer's scroll container), so scroll is a translate of a box as wide
      // as the wave. The outer spectrogram container clips that box to the viewport.
      if (disposed) {
        ws.destroy();
        return;
      }

      if (spectrogramPlugin && liveSpectrogram) {
        // v8 has no public wrapper accessor; the plugin appends it to our container during create().
        const specWrapper = liveSpectrogram.lastElementChild;
        if (specWrapper instanceof HTMLElement) {
          const syncScroll = () => {
            if (disposed) return;
            // The plugin sizes this box to the viewport (`width:100%`). A transform on that
            // box clips the wider canvases and turns the box into its own scroller, so the
            // timeline wheel never reaches the waveform. Stretch it to the wave and let the
            // outer container clip.
            const full = ws.getWrapper()?.offsetWidth ?? 0;
            if (full > 0) specWrapper.style.width = `${full}px`;
            specWrapper.style.overflowX = 'hidden';
            specWrapper.style.overflowY = 'hidden';
            specWrapper.style.transform = `translateX(-${ws.getScroll()}px)`;
          };
          ws.on('scroll', syncScroll);
          ws.on('zoom', syncScroll);
          ws.on('redraw', () => requestAnimationFrame(syncScroll));
          syncScroll();
        }
      }

      const kickLayoutZoom = () => {
        if (disposed || instanceRef.current !== ws) return;
        // Only a caller-supplied zoom. Falling back to minPxPerSec (1) wipes the desktop zoom after a view rebuild.
        const z = cbRef.current.zoomLevel;
        if (!(typeof z === 'number' && z > 0)) return;
        try {
          if (ws.getDecodedData()) ws.zoom(z);
        } catch {
          // Video / streaming: decoded buffer may be absent even after `ready`
        }
      };

      if (typeof ResizeObserver !== 'undefined') {
        let prevW = Math.round(liveContainer.getBoundingClientRect().width);
        layoutResizeObserver = new ResizeObserver(() => {
          if (disposed || instanceRef.current !== ws) return;
          if (layoutResizeRaf != null) return;
          layoutResizeRaf = requestAnimationFrame(() => {
            layoutResizeRaf = null;
            if (disposed || instanceRef.current !== ws) return;
            const w = Math.round(liveContainer.getBoundingClientRect().width);
            // 刷新后常见：首帧 width≈0，下一 layout 才可用；补一次 zoom 触发重绘 | Post-refresh width 0 → N: re-zoom to repaint
            if (prevW < 4 && w >= 4) kickLayoutZoom();
            prevW = w;
          });
        });
        layoutResizeObserver.observe(liveContainer);
      }

      instanceRef.current = ws;

      const cancelScheduledPlaybackVisual = () => {
        if (playbackVisualRafRef.current !== null) {
          cancelAnimationFrame(playbackVisualRafRef.current);
          playbackVisualRafRef.current = null;
        }
      };

      commitPlaybackVisualRef.current = (time: number, invokeCallback: boolean) => {
        cancelScheduledPlaybackVisual();
        latestPlaybackTimeRef.current = time;
        if (disposed) return;
        setTranscriptionPlaybackClock(time);
        if (invokeCallback) {
          cbRef.current.onTimeUpdate?.(time);
        }
      };

      schedulePlaybackVisualRef.current = () => {
        if (playbackVisualRafRef.current !== null) return;
        playbackVisualRafRef.current = requestAnimationFrame(() => {
          playbackVisualRafRef.current = null;
          if (disposed) return;
          const t = latestPlaybackTimeRef.current;
          setTranscriptionPlaybackClock(t);
          cbRef.current.onTimeUpdate?.(t);
        });
      };

      ws.setVolume(volRef.current);
      ws.setPlaybackRate(rateRef.current, true);
      const load = async () => {
        // The supplied video element provides duration. Peaks only skip audio decoding.
        if (videoOnly) return ws.load(mediaUrl, [[0, 0]]);
        if (peakUrl === null) {
          peakCache.current = null;
          return ws.load(mediaUrl);
        }
        const cached = peakCache.current;
        const result =
          cached?.mediaUrl === mediaUrl
            ? cached
            : await loadDesktopWaveformPeaks(peakUrl, peaksAbort.signal);
        if (disposed) return;
        peakCache.current = { mediaUrl, ...result };
        return ws.load(mediaUrl, [result.peaks], result.durationSec);
      };
      void load().catch((err: unknown) => {
        // v8: a load superseded by a newer load() rejects with AbortError; not a media error.
        if (disposed || (err instanceof Error && err.name === 'AbortError')) return;
        const msg = err instanceof Error ? err.message : String(err);
        log.warn('WaveSurfer load rejected', { mediaUrl, error: msg });
        setLoadError(msg);
      });

      ws.on('ready', () => {
        if (disposed) return;
        setIsReady(true);
        setLoadError(null);
        const nextDuration = ws.getDuration() || 0;
        setDuration(nextDuration);
        mediaUrlRef.current = playbackSourceIdentity ?? mediaUrl;
        playbackScopeRef.current = playbackScope;

        const restorePlayback = restorePlaybackRef.current;
        if (restorePlayback) {
          restorePlaybackRef.current = null;
          const nextTime = Math.max(0, Math.min(restorePlayback.time, nextDuration));
          if (nextTime > 0) {
            ws.setTime(nextTime);
            commitPlaybackVisualRef.current?.(nextTime, false);
          }
          segmentRateActiveRef.current = restorePlayback.segmentRateActive;
          activeSegmentRateRef.current = restorePlayback.segmentRateActive
            ? restorePlayback.playbackRate
            : null;
          ws.setPlaybackRate(
            restorePlayback.segmentRateActive ? restorePlayback.playbackRate : rateRef.current,
          );
          if (restorePlayback.shouldResume) {
            void ws.play();
          }
        } else {
          // Loading a new media source can reset the underlying element rate.
          ws.setPlaybackRate(rateRef.current);
        }
        // WebKit：ready 仍可能对应上一帧的 0 宽内部缓冲；延后 zoom 对齐 Safari 首次刷新空白 | Defer zoom so first paint has non-zero width
        requestAnimationFrame(() => {
          kickLayoutZoom();
          requestAnimationFrame(() => {
            kickLayoutZoom();
            // Restore after caller zoom and layout repair; the native scroller clamps to its new extent.
            const target = restorePlayback?.scrollLeft;
            if (target === undefined) return;
            // On slow hosts the scroller can still be narrower than the target and clamp it; retry until it fits.
            const restore = (attempt: number) => {
              if (disposed || instanceRef.current !== ws) return;
              ws.setScroll(target);
              if (Math.abs(ws.getScroll() - target) > 1 && attempt < 30) {
                requestAnimationFrame(() => restore(attempt + 1));
              }
            };
            restore(0);
          });
        });
      });
      // 监听 WaveSurfer 的加载错误事件，将错误暴露给消费方 | Expose media load errors to consumers
      ws.on('error', (err: Error) => {
        if (disposed) return;
        const msg = err instanceof Error ? err.message : String(err);
        log.warn('WaveSurfer load error', { mediaUrl, error: msg });
        setLoadError(msg);
      });
      ws.on('timeupdate', (time: number) => {
        if (disposed) return;
        const guardResult = evaluateSegmentTimeUpdateGuard(
          time,
          segmentBoundsRef.current,
          segmentSeekGuardRef.current,
        );
        segmentSeekGuardRef.current = guardResult.nextGuard;
        if (guardResult.ignore) return;

        // Auto-stop or loop at segment boundary
        const bounds = segmentBoundsRef.current;
        if (bounds && time >= bounds.end) {
          if (cbRef.current.segmentLoop) {
            segmentSeekGuardRef.current = { pending: true };
            commitPlaybackVisualRef.current?.(bounds.start, true);
            ws.setTime(bounds.start);
          } else {
            ws.pause();
            // Restore global playback rate if segment rate was active
            if (segmentRateActiveRef.current) {
              segmentRateActiveRef.current = false;
              activeSegmentRateRef.current = null;
              ws.setPlaybackRate(rateRef.current);
            }
            const restartAt = cbRef.current.stopAtSegmentEnd ? bounds.end : bounds.start;
            segmentBoundsRef.current = null; // clear BEFORE setTime to prevent recursive timeupdate
            commitPlaybackVisualRef.current?.(restartAt, true);
            ws.setTime(restartAt);
            cbRef.current.onSegmentEnd?.();
          }
          return;
        }

        const mediaDur = ws.getDuration() || 0;
        const playbackCap = clampTimeToMediaDuration(time, mediaDur);
        if (time > playbackCap + 1e-4) {
          ws.pause();
          commitPlaybackVisualRef.current?.(playbackCap, true);
          ws.setTime(playbackCap);
          return;
        }

        if (cbRef.current.syncPlaybackClock) commitPlaybackVisualRef.current?.(time, true);
        else {
          latestPlaybackTimeRef.current = time;
          schedulePlaybackVisualRef.current?.();
        }
      });
      ws.on('play', () => {
        if (disposed) return;
        setIsPlaying(true);
      });
      ws.on('pause', () => {
        if (disposed) return;
        setIsPlaying(false);
        commitPlaybackVisualRef.current?.(ws.getCurrentTime() || 0, false);
      });
      ws.on('finish', () => {
        if (disposed) return;
        segmentBoundsRef.current = null;
        segmentSeekGuardRef.current = null;
        // Restore global rate if segment rate was active
        if (segmentRateActiveRef.current) {
          segmentRateActiveRef.current = false;
          activeSegmentRateRef.current = null;
          ws.setPlaybackRate(rateRef.current);
        }
        if (cbRef.current.globalLoop) {
          ws.setTime(0);
          void ws.play();
          return;
        }
        setIsPlaying(false);
        const mediaDur = ws.getDuration() || 0;
        const endCap = clampTimeToMediaDuration(mediaDur, mediaDur);
        commitPlaybackVisualRef.current?.(endCap, false);
      });
    })(); // end async IIFE

    return () => {
      disposed = true;
      peaksAbort.abort();
      if (layoutResizeRaf != null) {
        cancelAnimationFrame(layoutResizeRaf);
        layoutResizeRaf = null;
      }
      layoutResizeObserver?.disconnect();
      layoutResizeObserver = null;
      if (playbackVisualRafRef.current !== null) {
        cancelAnimationFrame(playbackVisualRafRef.current);
        playbackVisualRafRef.current = null;
      }
      commitPlaybackVisualRef.current = null;
      schedulePlaybackVisualRef.current = null;
      setTranscriptionPlaybackClock(0);
      // 重置状态避免 StrictMode 二次挂载时 stale isReady 触发 zoom 等副作用
      // Reset state to prevent stale isReady triggering zoom etc. in StrictMode re-mount
      setIsReady(false);
      setIsPlaying(false);
      setLoadError(null);
      // Stash before destroy so a same-media rebuild (e.g. display mode) can restore (#506).
      // The next effect clears this when mediaUrl differs from mediaUrlRef.
      const previous = instanceRef.current;
      if (previous) {
        const segmentRateActive = segmentRateActiveRef.current;
        const effectiveRate =
          segmentRateActive && activeSegmentRateRef.current != null
            ? activeSegmentRateRef.current
            : rateRef.current;
        restorePlaybackRef.current = {
          time: previous.getCurrentTime() || 0,
          shouldResume: previous.isPlaying() || false,
          scrollLeft:
            currentOptions.autoScrollDuringPlayback === false ? previous.getScroll() : undefined,
          segmentRateActive,
          playbackRate: effectiveRate,
        };
        previous.destroy();
      }
      // Same-element rebuilds (display mode) must keep src. WaveSurfer.setSrc skips a
      // matching currentSrc, so stripping here leaves the next load waiting forever.
      mediaElement?.pause();
      instanceRef.current = null;
      regionsRef.current = null;
      regionHandlesRef.current = new Map();
      regionAbortRef.current.forEach((ac) => ac.abort());
      regionAbortRef.current = new Map();
    };
  }, [
    cbRef,
    mediaUrl,
    mediaElement,
    playbackSourceIdentity,
    playbackScope,
    showSpectrogram,
    videoOnly,
    waveformHost,
    waveformRef,
  ]);

  useEffect(() => {
    if (!mediaElement) return;
    return () => {
      mediaElement.pause();
      mediaElement.removeAttribute('src');
      mediaElement.load();
    };
  }, [mediaElement]);

  // ---- Incremental sync (no instance recreation) ----
  useEffect(() => {
    instanceRef.current?.setVolume(volume);
    // Don't override the segment-specific rate while segment playback is active.
    if (segmentRateActiveRef.current) return;
    instanceRef.current?.setPlaybackRate(playbackRate);
  }, [playbackRate, volume]);

  // ---- Region rendering ----
  // Keep a map of region handles so we can update colors without clearing.
  const regionHandlesRef = useRef<Map<string, RegionHandle>>(new Map());
  // AbortController 用于清理 region DOM 元素上的 native listener | AbortController for cleaning up native listeners on region DOM elements
  const regionAbortRef = useRef<Map<string, AbortController>>(new Map());
  const syncingRegionsRef = useRef(false);
  const activeRegionIdsRef = useLatest(activeRegionIds);
  const primaryRegionIdRef = useLatest(primaryRegionId);
  const draggingRegionRef = useRef<string | null>(null);

  const applyRegionPresentation = useCallback(
    (handle: RegionHandle, region: { id: string; skipProcessing?: boolean }) => {
      const el = (handle as unknown as { element?: HTMLElement }).element;
      if (!el) return;

      const focused = waveformFocused !== false;
      const isSkipped = region.skipProcessing === true;
      const primaryColor = cbRef.current.primaryRegionColor;
      const defaultBaseColor =
        region.id === primaryRegionIdRef.current
          ? primaryColor
            ? primaryColor
            : focused
              ? 'color-mix(in srgb, var(--state-warning-solid) 22%, transparent)'
              : 'color-mix(in srgb, var(--state-success-solid) 18%, transparent)'
          : (cbRef.current.regionColor ??
            (activeRegionIdsRef.current?.has(region.id)
              ? 'color-mix(in srgb, var(--theme-accent-solid) 22%, transparent)'
              : 'color-mix(in srgb, var(--theme-accent-solid) 6%, transparent)'));
      const baseColor = defaultBaseColor;

      // WaveSurfer region DOM lives in an isolated internal tree; paint skipped stripes inline.
      // WaveSurfer 的 region DOM 位于内部隔离树中；跳过纹理需直接以内联样式绘制。
      el.style.backgroundColor = baseColor;
      el.style.backgroundImage = isSkipped
        ? 'repeating-linear-gradient(135deg, color-mix(in srgb, var(--header-accent) 28%, transparent) 0 3px, transparent 3px 6px)'
        : 'none';
      el.style.backgroundRepeat = isSkipped ? 'repeat' : 'no-repeat';
      el.style.opacity = '1';
      el.style.outline = 'none';
      el.style.borderTop = isSkipped
        ? '1px dashed color-mix(in srgb, var(--header-accent) 38%, transparent)'
        : 'none';
      el.style.borderBottom = isSkipped
        ? '1px dashed color-mix(in srgb, var(--header-accent) 38%, transparent)'
        : 'none';
      const isPrimary = region.id === primaryRegionIdRef.current;
      const edge = isPrimary ? cbRef.current.primaryRegionEdgeColor : cbRef.current.regionEdgeColor;
      el.style.borderLeft = edge ? `1px solid ${edge}` : 'none';
      el.style.borderRight = edge ? `1px solid ${edge}` : 'none';
      el.style.boxShadow = isSkipped
        ? 'inset 0 0 0 1px color-mix(in srgb, var(--header-accent) 10%, transparent)'
        : 'none';
      el.classList.toggle('jieyu-waveform-region-skipped', isSkipped);
    },
    [waveformFocused, activeRegionIdsRef, primaryRegionIdRef, cbRef],
  );

  // 阶段 D：空区拖建/框选由 useLasso + segmentRangeGestureWriter 统一预览；不启用 RegionsPlugin 平行拖选。
  useEffect(() => {
    const rp = regionsRef.current;
    const ws = instanceRef.current;
    if (!rp || !ws || !isReady) return;

    syncingRegionsRef.current = true;

    const prevHandles = regionHandlesRef.current;
    const nextHandles = new Map<string, RegionHandle>();
    const incomingIds = new Set<string>();

    const addRegionWithListeners = (r: { id: string; start: number; end: number }) => {
      // 清理旧 region 的 native listener | Clean up native listeners of previous region with same ID
      regionAbortRef.current.get(r.id)?.abort();
      const ac = new AbortController();
      regionAbortRef.current.set(r.id, ac);
      const sig = ac.signal;

      const handle = rp.addRegion({
        id: r.id,
        start: r.start,
        end: r.end,
        drag: cbRef.current.regionsInteractive !== false,
        resize: cbRef.current.regionsInteractive !== false,
        color:
          r.id === primaryRegionIdRef.current
            ? (cbRef.current.primaryRegionColor ??
              'color-mix(in srgb, var(--state-warning-solid) 22%, transparent)')
            : (cbRef.current.regionColor ??
              (activeRegionIdsRef.current?.has(r.id)
                ? 'color-mix(in srgb, var(--theme-accent-solid) 22%, transparent)'
                : 'color-mix(in srgb, var(--theme-accent-solid) 6%, transparent)')),
      }) as unknown as RegionHandle;
      // Alt+pointerdown: intercept native region drag so we can do sub-range selection
      const elForAlt = (handle as unknown as { element?: HTMLElement }).element;
      if (elForAlt) {
        elForAlt.addEventListener(
          'pointerdown',
          (ev: PointerEvent) => {
            if (!ev.altKey || ev.button !== 0) return;
            ev.stopImmediatePropagation();
            ev.preventDefault();
            // Compute the time at the click position
            const wrapper = ws.getWrapper();
            const scrollParent = wrapper?.parentElement;
            if (!wrapper || !scrollParent) return;
            const wrapperRect = scrollParent.getBoundingClientRect();
            const pxOffset = ev.clientX - wrapperRect.left + scrollParent.scrollLeft;
            const totalWidth = wrapper.scrollWidth;
            const dur = ws.getDuration() || 1;
            const time = Math.max(0, Math.min(dur, (pxOffset / totalWidth) * dur));
            cbRef.current.onRegionAltPointerDown?.(r.id, time, ev.pointerId, ev.clientX);
          },
          { capture: true, signal: sig },
        );
      }
      handle.on('click', (...args: unknown[]) => {
        const ev = args[0] as MouseEvent | undefined;
        ev?.stopPropagation();
        // Compute the waveform time at the click position
        let clickTime = handle.start;
        if (ev) {
          const wrapper = ws.getWrapper();
          const scrollParent = wrapper?.parentElement;
          if (wrapper && scrollParent) {
            const rect = scrollParent.getBoundingClientRect();
            const pxOffset = ev.clientX - rect.left + scrollParent.scrollLeft;
            const totalWidth = wrapper.scrollWidth;
            const dur = ws.getDuration() || 1;
            clickTime = Math.max(handle.start, Math.min(handle.end, (pxOffset / totalWidth) * dur));
          }
        }
        cbRef.current.onRegionClick?.(r.id, clickTime, ev ?? new MouseEvent('click'));
      });
      handle.on('update', () => {
        draggingRegionRef.current = r.id;
        cbRef.current.onRegionUpdate?.(r.id, handle.start, handle.end);
      });
      handle.on('update-end', () => {
        draggingRegionRef.current = null;
        cbRef.current.onRegionUpdateEnd?.(r.id, handle.start, handle.end);
      });
      // Attach contextmenu on region DOM element
      const el = (handle as unknown as { element?: HTMLElement }).element;
      if (el) {
        el.addEventListener(
          'contextmenu',
          (ev: MouseEvent) => {
            ev.preventDefault();
            ev.stopPropagation();
            cbRef.current.onRegionContextMenu?.(r.id, ev.clientX, ev.clientY);
          },
          { signal: sig },
        );
        el.addEventListener(
          'dblclick',
          (ev: MouseEvent) => {
            ev.stopPropagation();
            cbRef.current.onRegionDblClick?.(r.id, handle.start, handle.end);
          },
          { signal: sig },
        );
      }
      applyRegionPresentation(handle, r);
      return handle;
    };

    (regions ?? []).forEach((r) => {
      incomingIds.add(r.id);
      const existing = prevHandles.get(r.id);

      if (existing) {
        // Skip the region being dragged — never touch it during active drag
        if (draggingRegionRef.current === r.id) {
          applyRegionPresentation(existing, r);
          nextHandles.set(r.id, existing);
        } else if (
          Math.abs(existing.start - r.start) > 0.0005 ||
          Math.abs(existing.end - r.end) > 0.0005
        ) {
          const el = (existing as unknown as { element?: HTMLElement }).element;
          const obj = existing as unknown as { setOptions?: (o: Record<string, unknown>) => void };
          if (obj.setOptions && el) {
            obj.setOptions({ start: r.start, end: r.end });
            applyRegionPresentation(existing, r);
            nextHandles.set(r.id, existing);
          } else {
            // Element destroyed or no setOptions — remove + re-add
            try {
              existing.remove();
            } catch (error) {
              log.warn('Failed to remove stale region handle before re-create', {
                regionId: r.id,
                error: error instanceof Error ? error.message : String(error),
              });
            }
            nextHandles.set(r.id, addRegionWithListeners(r));
          }
        } else {
          applyRegionPresentation(existing, r);
          nextHandles.set(r.id, existing);
        }
      } else {
        // New region
        nextHandles.set(r.id, addRegionWithListeners(r));
      }
    });

    // Remove deleted regions
    prevHandles.forEach((handle, id) => {
      if (!incomingIds.has(id) && id !== '__start_marker__' && id !== '__sub_selection__') {
        regionAbortRef.current.get(id)?.abort();
        regionAbortRef.current.delete(id);
        try {
          handle.remove();
        } catch (error) {
          log.warn('Failed to remove deleted region handle', {
            regionId: id,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    });

    // A viewport change only retires ordinary region handles.
    const subSelection = prevHandles.get('__sub_selection__');
    if (subSelection) nextHandles.set('__sub_selection__', subSelection);

    // Always rebuild start marker (lightweight, no drag state to preserve)
    const oldMarker = prevHandles.get('__start_marker__') ?? nextHandles.get('__start_marker__');
    if (oldMarker) {
      try {
        (oldMarker as unknown as { remove: () => void }).remove();
      } catch (error) {
        log.warn('Failed to remove previous start marker region', {
          markerId: '__start_marker__',
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
    nextHandles.delete('__start_marker__');
    if (startMarker != null) {
      const markerHandle = rp.addRegion({
        id: '__start_marker__',
        start: startMarker,
        end: startMarker,
        color: 'var(--state-success-solid)',
        drag: false,
        resize: false,
      }) as unknown as RegionHandle;
      nextHandles.set('__start_marker__', markerHandle);
    }

    regionHandlesRef.current = nextHandles;
    syncingRegionsRef.current = false;
  }, [
    activeRegionIdsRef,
    applyRegionPresentation,
    cbRef,
    isReady,
    primaryRegionIdRef,
    regions,
    startMarker,
  ]);

  useEffect(() => {
    if (!isReady) return undefined;
    const wrapper = instanceRef.current?.getWrapper();
    if (!wrapper) return undefined;
    const onContextMenu = (ev: MouseEvent) => {
      ev.preventDefault();
      const ws = instanceRef.current;
      if (!ws) return;
      const scrollParent = wrapper.parentElement;
      let time = ws.getCurrentTime();
      if (scrollParent) {
        const rect = scrollParent.getBoundingClientRect();
        const pxOffset = ev.clientX - rect.left + scrollParent.scrollLeft;
        const totalWidth = wrapper.scrollWidth || 1;
        const dur = ws.getDuration() || 1;
        time = Math.max(0, Math.min(dur, (pxOffset / totalWidth) * dur));
      }
      cbRef.current.onWaveformEmptyContextMenu?.(time, ev.clientX, ev.clientY);
    };
    wrapper.addEventListener('contextmenu', onContextMenu);
    return () => wrapper.removeEventListener('contextmenu', onContextMenu);
  }, [cbRef, isReady]);

  // Render sub-selection highlight as a non-interactive region.
  useEffect(() => {
    const rp = regionsRef.current;
    if (!rp || !isReady) return;
    const sub = options.subSelection;
    const prevSub = regionHandlesRef.current.get('__sub_selection__');
    if (prevSub) {
      try {
        prevSub.remove();
      } catch (error) {
        log.warn('Failed to remove previous sub-selection region', {
          markerId: '__sub_selection__',
          error: error instanceof Error ? error.message : String(error),
        });
      }
      regionHandlesRef.current.delete('__sub_selection__');
    }
    if (sub) {
      const handle = rp.addRegion({
        id: '__sub_selection__',
        start: sub.start,
        end: sub.end,
        color: 'color-mix(in srgb, var(--state-success-solid) 38%, transparent)',
        drag: false,
        resize: false,
      }) as unknown as RegionHandle;
      // Make the sub-selection non-interactive (pass clicks through)
      const el = (handle as unknown as { element?: HTMLElement }).element;
      if (el) el.style.pointerEvents = 'none';
      regionHandlesRef.current.set('__sub_selection__', handle);
    }
  }, [isReady, options.subSelection]);

  // Update region colors without rebuilding (avoids interrupting drag).
  useEffect(() => {
    const regionById = new Map((regions ?? []).map((r) => [r.id, r] as const));
    regionHandlesRef.current.forEach((handle, id) => {
      if (id === '__start_marker__' || id === '__sub_selection__') return;
      const regionRow = regionById.get(id);
      applyRegionPresentation(handle, {
        id,
        ...(regionRow?.skipProcessing === true ? { skipProcessing: true } : {}),
      });
    });
  }, [
    applyRegionPresentation,
    options.primaryRegionColor,
    options.primaryRegionEdgeColor,
    options.primaryRegionId,
    options.regionColor,
    options.regionEdgeColor,
    regions,
  ]);

  // Toggle cursor to hair-line on region elements when Alt is held.
  useEffect(() => {
    const hairCursor =
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='3' height='32'%3E%3Cline x1='1' y1='0' x2='1' y2='32' stroke='%23333' stroke-width='1'/%3E%3C/svg%3E\") 1 16, text";
    const setCursor = (cursor: string) => {
      regionHandlesRef.current.forEach((handle, id) => {
        if (id === '__start_marker__' || id === '__sub_selection__') return;
        const el = (handle as unknown as { element?: HTMLElement }).element;
        if (el) el.style.cursor = cursor;
      });
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setCursor(hairCursor);
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt') setCursor('');
    };
    const onBlur = () => setCursor('');
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
    };
  }, [cbRef]);

  // ---- Playback controls ----
  const togglePlayback = useCallback(() => {
    const ws = instanceRef.current;
    if (!ws) return;

    if (ws.isPlaying()) {
      ws.pause();
      segmentBoundsRef.current = null;
      segmentSeekGuardRef.current = null;
      if (segmentRateActiveRef.current) {
        segmentRateActiveRef.current = false;
        activeSegmentRateRef.current = null;
        ws.setPlaybackRate(rateRef.current);
      }
      return;
    }

    // Always leave segment-bounded mode when using the global play/pause button.
    segmentBoundsRef.current = null;
    segmentSeekGuardRef.current = null;
    if (segmentRateActiveRef.current) {
      segmentRateActiveRef.current = false;
      activeSegmentRateRef.current = null;
      ws.setPlaybackRate(rateRef.current);
    }

    const dur = ws.getDuration() || 0;
    const now = ws.getCurrentTime() || 0;
    const atEnd = dur > 0 && now >= dur - 0.02;

    if (atEnd) {
      ws.setTime(0);
    }
    void ws.play();
  }, []);

  /** Play a specific time range. Automatically stops (or loops) at `end`.
   *  When `resume` is true and current time is already within [start, end],
   *  continue from the current position instead of seeking to `start`. */
  const playRegion = useCallback(
    (start: number, end: number, resume?: boolean) => {
      const ws = instanceRef.current;
      if (!ws) return;
      segmentBoundsRef.current = { start, end };
      const cur = ws.getCurrentTime();
      const canResume = resume && cur >= start && cur < end;
      if (!canResume) {
        segmentSeekGuardRef.current = { pending: true };
        commitPlaybackVisualRef.current?.(start, true);
        ws.setTime(start);
      } else {
        segmentSeekGuardRef.current = { pending: false };
      }
      // Apply segment-specific playback rate if configured
      const segRate = cbRef.current.segmentPlaybackRate;
      if (segRate != null) {
        segmentRateActiveRef.current = true;
        activeSegmentRateRef.current = segRate;
        ws.setPlaybackRate(segRate);
      }
      void ws.play();
    },
    [cbRef],
  );

  /** Stop playback and clear segment bounds. */
  const stop = useCallback(() => {
    const ws = instanceRef.current;
    if (!ws) return;
    ws.pause();
    segmentBoundsRef.current = null;
    segmentSeekGuardRef.current = null;
    if (segmentRateActiveRef.current) {
      segmentRateActiveRef.current = false;
      activeSegmentRateRef.current = null;
      ws.setPlaybackRate(rateRef.current);
    }
  }, []);

  /** Fixed seek for the desktop transport; leave any audition boundary before seeking. */
  const seekWholeRecording = useCallback((delta: number) => {
    const ws = instanceRef.current;
    const duration = ws?.getDuration() ?? 0;
    if (!ws || duration <= 0) return;
    const playing = ws.isPlaying();
    const next = clampTimeToMediaDuration(ws.getCurrentTime() + delta, duration);
    segmentBoundsRef.current = null;
    segmentSeekGuardRef.current = null;
    segmentRateActiveRef.current = false;
    activeSegmentRateRef.current = null;
    ws.setPlaybackRate(rateRef.current);
    if (next >= duration && playing) ws.pause();
    commitPlaybackVisualRef.current?.(next, true);
    ws.setTime(next);
    // The library defers seeks below HAVE_FUTURE_DATA; a paused seek at EOF may
    // never reach that state. With metadata, the element can accept the target now.
    const media = ws.getMediaElement();
    if (media && media.readyState >= HTMLMediaElement.HAVE_METADATA && media.currentTime !== next) {
      media.currentTime = next;
    }
    if (!playing && next < duration) void ws.play();
  }, []);

  const seekBySeconds = useCallback((delta: number) => {
    const ws = instanceRef.current;
    if (!ws) return;
    const dur = ws.getDuration() || 0;
    const next = clampTimeToMediaDuration((ws.getCurrentTime() || 0) + delta, dur);
    ws.setTime(next);
  }, []);

  const seekTo = useCallback((time: number) => {
    const ws = instanceRef.current;
    if (!ws) return;
    const dur = ws.getDuration() || 0;
    if (dur <= 0) return;
    const next = clampTimeToMediaDuration(time, dur);
    commitPlaybackVisualRef.current?.(next, true);
    ws.setTime(next);
  }, []);

  // 缩放级别变化时动态 zoom | Dynamically zoom waveform when zoom level changes
  useEffect(() => {
    const ws = instanceRef.current;
    if (!isReady || !options.zoomLevel || !ws) return;
    // 仅在已有解码数据时才 zoom，避免 "No audio loaded" 错误
    // Only zoom when decoded data exists to avoid "No audio loaded" error
    if (!ws.getDecodedData()) return;
    try {
      ws.zoom(options.zoomLevel);
    } catch {
      // WaveSurfer throws "No audio loaded" for video/streaming media where
      // decodedData is null even after the ready event. Safe to ignore.
    }
  }, [isReady, options.zoomLevel]);

  // 波形高度变化时动态更新 | Update waveform height dynamically
  useEffect(() => {
    if (!isReady || options.waveformHeight == null) return;
    const total = options.waveformHeight;
    const mode = options.waveformDisplayMode ?? 'waveform';
    const { waveformPrimaryHeight } = getWaveformDisplayHeights(total, mode);
    const h = mode === 'split' ? waveformPrimaryHeight : total;
    instanceRef.current?.setOptions({ height: h });
  }, [isReady, options.waveformHeight, options.waveformDisplayMode]);

  // 增益倍率变化时动态更新 | Update amplitude scale (barHeight) dynamically
  useEffect(() => {
    if (!isReady || options.amplitudeScale == null) return;
    instanceRef.current?.setOptions({ barHeight: options.amplitudeScale });
  }, [isReady, options.amplitudeScale]);

  useEffect(() => {
    if (!isReady) return;
    const visualStylePreset = getWaveformVisualStylePreset(options.waveformVisualStyle);
    const waveformWaveColor =
      options.waveformDisplayMode === 'spectrogram'
        ? 'transparent'
        : (options.waveColor ?? visualStylePreset.waveColor);
    const waveformProgressColor =
      options.waveformDisplayMode === 'spectrogram'
        ? 'transparent'
        : (options.progressColor ?? visualStylePreset.progressColor);
    const host = waveformRef.current;
    const repaint = () => {
      // Canvas fillStyle cannot resolve the CSS variables that style the desktop overview.
      const overview =
        host?.classList.contains('desktop-tx-wave') &&
        document.documentElement.dataset.appearance === 'qing' &&
        options.waveformDisplayMode !== 'spectrogram'
          ? getComputedStyle(host).color
          : undefined;
      instanceRef.current?.setOptions({
        waveColor: overview ?? waveformWaveColor,
        progressColor: overview ?? waveformProgressColor,
        cursorColor: options.cursorColor ?? visualStylePreset.cursorColor,
        cursorWidth: options.cursorWidth ?? 0,
        barWidth: visualStylePreset.barWidth,
        barGap: visualStylePreset.barGap,
        barRadius: visualStylePreset.barRadius,
      });
    };
    repaint();
    if (!host?.classList.contains('desktop-tx-wave')) return;
    const observer = new MutationObserver(repaint);
    observer.observe(document.documentElement, {
      attributeFilter: ['data-appearance', 'data-theme'],
    });
    return () => observer.disconnect();
  }, [
    waveformRef,
    isReady,
    options.cursorColor,
    options.cursorWidth,
    options.progressColor,
    options.waveColor,
    options.waveformDisplayMode,
    options.waveformVisualStyle,
  ]);

  // Toggle playback auto-scroll behavior (used by zoom-to-fit mode).
  useEffect(() => {
    if (!isReady) return;
    instanceRef.current?.setOptions({
      autoScroll: options.autoScrollDuringPlayback !== false,
      autoCenter: options.autoScrollDuringPlayback !== false,
    });
  }, [isReady, options.autoScrollDuringPlayback]);

  return {
    waveformRef,
    spectrogramRef,
    instanceRef,
    regionHandlesRef,
    isReady,
    loadError,
    isPlaying,
    get currentTime() {
      return getTranscriptionPlaybackClockSnapshot();
    },
    duration,
    playbackRate,
    setPlaybackRate,
    volume,
    setVolume,
    togglePlayback,
    playRegion,
    stop,
    seekBySeconds,
    seekWholeRecording,
    seekTo,
  };
}
