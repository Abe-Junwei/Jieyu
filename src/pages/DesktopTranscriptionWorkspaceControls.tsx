import { playbackKeyLabel } from '../desktop/playbackKeys';
import '../styles/panels/desktop-transcription-toolbar.css';
import {
  getTranscriptionPlaybackClockSnapshot,
  subscribeTranscriptionPlaybackClock,
} from '../hooks/transcription/transcriptionPlaybackClock';
import {
  formatPlaybackTime,
  type DesktopPlaybackUnit,
  type useDesktopTranscriptionMediaController,
} from './useDesktopTranscriptionMediaController';
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type RefObject,
  type ReactNode,
} from 'react';
import { IconTipButton, IconTipTrigger } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, tf, useLocale, type Locale } from '../i18n';
import { JIEYU_ICON_INLINE, JIEYU_ICON_WAVE, JIEYU_ICON_WAVE_PLAY } from '../utils/jieyuIcon';
import { featureFlags } from '../ai/config/featureFlags';
import { useDesktopTranscriptionAutoSegmentController } from './useDesktopTranscriptionAutoSegmentController';
import type { WaveformDisplayMode } from '../utils/waveformDisplayMode';
import {
  timelineZoomPercentFromSlider,
  timelineZoomSliderPosition,
} from '../utils/timelineZoomPercent';

const DESKTOP_VIEW_MODES = [
  {
    mode: 'waveform',
    icon: 'AudioLines',
    label: 'transcription.wave.toolbar.displayMode.waveform',
  },
  {
    mode: 'spectrogram',
    icon: 'ChartNoAxesGantt',
    label: 'transcription.wave.toolbar.displayMode.spectrogram',
  },
  {
    mode: 'split',
    icon: 'SquareSplitVertical',
    label: 'transcription.wave.toolbar.displayMode.split',
  },
] as const;

const DESKTOP_RATES = [
  { value: 0.5, label: '0.5×' },
  { value: 0.75, label: '0.75×' },
  { value: 1, label: '1.0×' },
  { value: 1.25, label: '1.25×' },
  { value: 1.5, label: '1.5×' },
  { value: 2, label: '2.0×' },
] as const;

function useDismissDetails(rootRef: RefObject<HTMLDetailsElement | null>) {
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return undefined;
    const closeOnOutside = (event: PointerEvent) => {
      if (!root.open || !(event.target instanceof Node) || root.contains(event.target)) return;
      root.open = false;
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') root.open = false;
    };
    document.addEventListener('pointerdown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [rootRef]);
}

export function DesktopRateControl(props: {
  locale: ReturnType<typeof useLocale>;
  rate: number;
  onChange: (rate: number) => void;
  disabled?: boolean;
}) {
  const rootRef = useRef<HTMLDetailsElement>(null);
  useDismissDetails(rootRef);
  const known = DESKTOP_RATES.find((item) => item.value === props.rate);
  const currentLabel = known?.label ?? `${props.rate}×`;
  const label = tf(props.locale, 'transcription.wave.segmentSpeed', { rate: props.rate });
  return (
    <details ref={rootRef} className="desktop-tx-rate" data-testid="desktop-rate">
      <IconTipTrigger
        label={props.disabled ? t(props.locale, 'app.desktopTranscription.noMediaLinked') : label}
      >
        <summary
          className="desktop-tx-rate-trigger"
          aria-label={label}
          aria-disabled={props.disabled}
          aria-description={
            props.disabled ? t(props.locale, 'app.desktopTranscription.noMediaLinked') : undefined
          }
          tabIndex={props.disabled ? -1 : 0}
          onClick={(event) => {
            if (props.disabled) event.preventDefault();
          }}
        >
          <span>{currentLabel}</span>
          <JieyuIcon name="ChevronDown" aria-hidden className={JIEYU_ICON_INLINE} />
        </summary>
      </IconTipTrigger>
      <div className="desktop-tx-menu" role="menu" aria-label={label}>
        {DESKTOP_RATES.map((item) => {
          const selected = item.value === props.rate;
          return (
            <button
              key={item.value}
              type="button"
              role="menuitemradio"
              aria-checked={selected}
              disabled={props.disabled}
              className={selected ? 'is-on' : undefined}
              onClick={() => {
                props.onChange(item.value);
                if (rootRef.current) rootRef.current.open = false;
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </details>
  );
}

export function DesktopViewControls(props: {
  locale: ReturnType<typeof useLocale>;
  mode: WaveformDisplayMode;
  onChange: (mode: WaveformDisplayMode) => void;
  disabled?: boolean;
  waveformOnly?: boolean;
}) {
  const rootRef = useRef<HTMLDetailsElement>(null);
  const index = Math.max(
    0,
    DESKTOP_VIEW_MODES.findIndex((item) => item.mode === props.mode),
  );
  const current = DESKTOP_VIEW_MODES[props.waveformOnly ? 0 : index] ?? DESKTOP_VIEW_MODES[0];
  const unavailable = props.disabled
    ? t(props.locale, 'app.desktopTranscription.noMediaLinked')
    : props.waveformOnly
      ? t(props.locale, 'app.transcriptionToolbar.waveformOnly')
      : undefined;
  const groupLabel = t(props.locale, 'transcription.wave.toolbar.displayMode');
  const currentLabel = t(props.locale, current.label);
  const [menuOpen, setMenuOpen] = useState(false);
  const [menuAlign, setMenuAlign] = useState<'left' | 'right'>('right');
  useEffect(() => {
    if (!menuOpen) return;
    const root = rootRef.current;
    const surface = root?.closest('.desktop-tx-workspace') ?? root?.closest('.desktop-tx-bar');
    if (!root || !surface) return;
    const place = () => {
      const available = surface.getBoundingClientRect();
      const width = Math.min(props.waveformOnly ? 256 : 128, available.width);
      setMenuAlign(root.getBoundingClientRect().right - width >= available.left ? 'right' : 'left');
    };
    place();
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(place) : null;
    observer?.observe(surface);
    const bar = root.closest('.desktop-tx-bar');
    if (bar && bar !== surface) observer?.observe(bar);
    window.addEventListener('resize', place);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', place);
    };
  }, [menuOpen, props.waveformOnly]);
  useDismissDetails(rootRef);
  return (
    <details
      ref={rootRef}
      className="desktop-tx-view"
      data-testid="desktop-view"
      data-menu-align={menuAlign}
      onToggle={(event) => setMenuOpen(event.currentTarget.open)}
    >
      <IconTipTrigger label={unavailable ?? groupLabel} suspended={menuOpen}>
        <summary
          className="desktop-tx-view-trigger"
          aria-label={`${groupLabel}：${currentLabel}`}
          aria-disabled={props.disabled}
          aria-description={unavailable}
          tabIndex={props.disabled ? -1 : 0}
          onClick={(event) => {
            if (props.disabled) event.preventDefault();
          }}
        >
          <JieyuIcon name={current.icon} aria-hidden className={JIEYU_ICON_INLINE} />
          <JieyuIcon name="ChevronDown" aria-hidden className={JIEYU_ICON_INLINE} />
        </summary>
      </IconTipTrigger>
      <div className="desktop-tx-menu">
        {props.waveformOnly ? (
          <p className="pnl-transcription-toolbar__reason">{unavailable}</p>
        ) : null}
        <div role="menu" aria-label={groupLabel}>
          {DESKTOP_VIEW_MODES.map((item) => {
            const label = t(props.locale, item.label);
            const selected = item.mode === current.mode;
            return (
              <button
                key={item.mode}
                type="button"
                role="menuitemradio"
                aria-checked={selected}
                disabled={props.disabled || (props.waveformOnly && item.mode !== 'waveform')}
                aria-description={
                  props.waveformOnly && item.mode !== 'waveform' ? unavailable : undefined
                }
                className={selected ? 'is-on' : undefined}
                onClick={() => {
                  if (props.disabled || (props.waveformOnly && item.mode !== 'waveform')) return;
                  props.onChange(item.mode);
                  if (rootRef.current) rootRef.current.open = false;
                }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>
    </details>
  );
}

export function DesktopZoomControls(
  props: {
    locale: ReturnType<typeof useLocale>;
    zoomPercent: number;
    maxZoomPercent: number;
    canFitSelection: boolean;
    onFitAll: () => void;
    onFitSelection: () => void;
    onZoomPercent: (percent: number) => void;
  } & (
    | { fitPxPerSec: number; minZoomPercent?: never }
    | { minZoomPercent: number; fitPxPerSec?: never }
  ),
) {
  const { locale, zoomPercent, fitPxPerSec, maxZoomPercent, canFitSelection } = props;
  const percent = Math.round(zoomPercent);
  const sliderPos =
    props.minZoomPercent === undefined
      ? timelineZoomSliderPosition(zoomPercent, fitPxPerSec ?? 1, maxZoomPercent, 100)
      : Math.round(
          (1000 * (zoomPercent - props.minZoomPercent)) / (maxZoomPercent - props.minZoomPercent),
        );
  return (
    <div className="desktop-tx-zoom" data-testid="desktop-zoom">
      <IconTipButton
        className="desktop-tx-icon"
        label={t(locale, 'transcription.zoom.fitAll')}
        onClick={props.onFitAll}
      >
        <JieyuIcon name="Expand" aria-hidden className={JIEYU_ICON_INLINE} />
      </IconTipButton>
      <IconTipButton
        className="desktop-tx-icon"
        label={t(locale, 'transcription.zoom.fitSelection')}
        disabled={!canFitSelection}
        tipLabel={
          canFitSelection
            ? t(locale, 'transcription.zoom.fitSelection')
            : t(locale, 'app.transcriptionToolbar.selectToFit')
        }
        onClick={props.onFitSelection}
      >
        <JieyuIcon name="Focus" aria-hidden className={JIEYU_ICON_INLINE} />
      </IconTipButton>
      <input
        type="range"
        className="desktop-tx-zoom-slider"
        min={0}
        max={1000}
        step={1}
        value={sliderPos}
        style={{ '--zoom-fill': `${sliderPos / 10}%` } as CSSProperties}
        title={tf(locale, 'transcription.zoom.scale', { percent })}
        aria-label={tf(locale, 'transcription.zoom.scaleAria', { percent })}
        onChange={(event) => {
          props.onZoomPercent(
            props.minZoomPercent === undefined
              ? timelineZoomPercentFromSlider(
                  Number(event.target.value),
                  fitPxPerSec ?? 1,
                  maxZoomPercent,
                  100,
                )
              : Math.round(
                  props.minZoomPercent +
                    (Number(event.target.value) / 1000) * (maxZoomPercent - props.minZoomPercent),
                ),
          );
        }}
      />
      <span className="desktop-tx-zoom-pct">{percent}%</span>
    </div>
  );
}

export function formatManuscriptDuration(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const s = total % 60;
  const m = Math.floor(total / 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

function PlaybackReadout({ duration, noAudio }: { duration: number; noAudio: boolean }) {
  const currentRef = useRef<HTMLSpanElement>(null);
  const totalRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const currentEl = currentRef.current;
    const totalEl = totalRef.current;
    if (!currentEl || !totalEl) return undefined;
    const paint = () => {
      currentEl.textContent = noAudio
        ? '00:00:00.000'
        : formatPlaybackTime(getTranscriptionPlaybackClockSnapshot());
      totalEl.textContent = noAudio ? '/ —' : `/ ${formatPlaybackTime(duration)}`;
    };
    paint();
    if (noAudio) return undefined;
    return subscribeTranscriptionPlaybackClock(paint);
  }, [duration, noAudio]);
  return (
    <span className="desktop-tx-readout" data-testid="desktop-playback-readout">
      <span ref={currentRef} className="desktop-tx-readout__current" />
      <span ref={totalRef} className="desktop-tx-readout__total" />
    </span>
  );
}

type AutoSegmentInput = Pick<
  Parameters<typeof useDesktopTranscriptionAutoSegmentController>[0],
  'desktopCall'
> & {
  read: Omit<
    Parameters<typeof useDesktopTranscriptionAutoSegmentController>[0],
    'playbackDuration' | 'ready' | 'desktopCall'
  >;
};

function DesktopAutoSegmentButton({
  read,
  desktopCall,
  playback,
}: AutoSegmentInput & {
  playback: ReturnType<typeof useDesktopTranscriptionMediaController>;
}) {
  const locale = useLocale();
  const { ready, busy, cancellable, run, cancel } = useDesktopTranscriptionAutoSegmentController({
    sessionId: read.sessionId,
    model: read.model,
    selectionPending: read.selectionPending,
    refresh: read.refresh,
    desktopCall,
    playbackDuration: playback.duration,
    ready: playback.isReady,
  });
  return (
    <IconTipButton
      className="desktop-tx-icon"
      data-testid="desktop-auto-segment"
      aria-disabled={!cancellable && (!ready || busy)}
      aria-busy={busy && !cancellable}
      label={t(
        locale,
        cancellable
          ? 'transcription.toolbar.autoSegmentCancel'
          : busy
            ? 'transcription.toolbar.autoSegmentRunning'
            : ready
              ? 'transcription.toolbar.autoSegmentRun'
              : 'app.desktopTranscription.autoSegmentUnavailable',
      )}
      onClick={cancellable ? cancel : run}
    >
      <JieyuIcon name={cancellable ? 'X' : 'Scissors'} aria-hidden className={JIEYU_ICON_WAVE} />
    </IconTipButton>
  );
}

export function DesktopPlaybackControls({
  locale,
  playback,
  compact,
  onToggleCompact,
  actions,
  noAudio = false,
  read,
  desktopCall,
}: AutoSegmentInput & {
  locale: Locale;
  playback: ReturnType<typeof useDesktopTranscriptionMediaController>;
  compact: boolean;
  onToggleCompact: () => void;
  actions?: ReactNode;
  noAudio?: boolean;
}) {
  const [playKey, setPlayKey] = useState(() => playbackKeyLabel(locale));
  const refreshKey = () => setPlayKey(playbackKeyLabel(locale));
  const playLabel = t(
    locale,
    playback.isPlaying ? 'transcription.wave.toolbar.pause' : 'transcription.wave.toolbar.play',
  );
  const unavailable = noAudio
    ? t(locale, 'app.desktopTranscription.noMediaLinked')
    : playback.loadError
      ? t(locale, 'app.transcriptionToolbar.audioFailed')
      : t(locale, 'app.transcriptionToolbar.audioLoading');
  return (
    <div
      className="desktop-tx-bar"
      data-testid="desktop-playback-bar"
      onPointerEnter={refreshKey}
      onFocusCapture={refreshKey}
    >
      <div
        className="pnl-transcription-toolbar__group"
        role="group"
        aria-label={t(locale, 'app.transcriptionToolbar.playback')}
      >
        <IconTipButton
          className="desktop-tx-play"
          disabled={!playback.isReady}
          label={t(
            locale,
            playback.isPlaying
              ? 'transcription.wave.toolbar.pause'
              : 'transcription.wave.toolbar.play',
          )}
          tipLabel={
            playback.isReady ? `${playLabel} · ${playKey}` : `${playLabel} · ${unavailable}`
          }
          onClick={playback.togglePlayback}
        >
          <JieyuIcon
            name={playback.isPlaying ? 'Pause' : 'Play'}
            aria-hidden
            className={JIEYU_ICON_WAVE_PLAY}
          />
        </IconTipButton>
        <IconTipButton
          className="desktop-tx-icon"
          label={t(locale, 'transcription.wave.toolbar.rewind10')}
          tipLabel={
            playback.isReady
              ? t(locale, 'transcription.wave.toolbar.rewind10')
              : `${t(locale, 'transcription.wave.toolbar.rewind10')} · ${unavailable}`
          }
          disabled={!playback.isReady}
          onClick={() => playback.seekBySeconds(-10)}
        >
          <JieyuIcon name="SkipBack" aria-hidden className={JIEYU_ICON_WAVE} />
        </IconTipButton>
        <IconTipButton
          className="desktop-tx-icon"
          label={t(locale, 'transcription.wave.toolbar.forward10')}
          tipLabel={
            playback.isReady
              ? t(locale, 'transcription.wave.toolbar.forward10')
              : `${t(locale, 'transcription.wave.toolbar.forward10')} · ${unavailable}`
          }
          disabled={!playback.isReady}
          onClick={() => playback.seekBySeconds(10)}
        >
          <JieyuIcon name="SkipForward" aria-hidden className={JIEYU_ICON_WAVE} />
        </IconTipButton>
        <DesktopRateControl
          locale={locale}
          disabled={noAudio}
          rate={playback.playbackRate}
          onChange={playback.setPlaybackRate}
        />
        <IconTipButton
          className="desktop-tx-icon"
          disabled={noAudio}
          {...(noAudio ? { tipLabel: t(locale, 'app.desktopTranscription.noMediaLinked') } : {})}
          aria-pressed={playback.loop}
          label={t(
            locale,
            playback.loop
              ? 'transcription.wave.toolbar.globalLoopOff'
              : 'transcription.wave.toolbar.globalLoopOn',
          )}
          onClick={() => playback.setLoop(!playback.loop)}
        >
          <JieyuIcon name="Repeat" aria-hidden className={JIEYU_ICON_WAVE} />
        </IconTipButton>
        <label className="desktop-tx-volume">
          <JieyuIcon name="Volume2" aria-hidden className={JIEYU_ICON_WAVE} />
          <input
            type="range"
            disabled={noAudio}
            min={0}
            max={1}
            step={0.05}
            value={playback.volume}
            style={{ '--volume-fill': `${playback.volume * 100}%` } as CSSProperties}
            aria-label={tf(locale, 'transcription.voiceWidget.signal.volume', {
              percent: Math.round(playback.volume * 100),
            })}
            onChange={(event) => playback.setVolume(Number(event.target.value))}
          />
        </label>
      </div>
      {noAudio ? (
        <span className="desktop-tx-readout" data-testid="desktop-playback-readout">
          {t(locale, 'app.desktopTranscription.noMediaLinked')}
        </span>
      ) : (
        <PlaybackReadout duration={playback.duration} noAudio={false} />
      )}
      <div
        className="pnl-transcription-toolbar__group"
        role="group"
        aria-label={t(locale, 'app.transcriptionToolbar.view')}
      >
        <DesktopViewControls
          locale={locale}
          disabled={noAudio}
          waveformOnly={playback.peakOverview}
          mode={playback.waveformDisplayMode}
          onChange={playback.setWaveformDisplayMode}
        />
        {playback.peakOverview && playback.loadError != null ? (
          <span role="alert">{t(locale, 'app.desktopTranscription.peakOverviewFailed')}</span>
        ) : null}
        <IconTipButton
          className="desktop-tx-icon desktop-tx-compact"
          aria-pressed={compact}
          label={t(
            locale,
            compact ? 'app.desktopTranscription.compactOff' : 'app.desktopTranscription.compactOn',
          )}
          onClick={onToggleCompact}
        >
          <JieyuIcon name="Rows3" aria-hidden className={JIEYU_ICON_INLINE} />
        </IconTipButton>
      </div>
      <div
        className="pnl-transcription-toolbar__group pnl-transcription-toolbar__edit"
        role="group"
        aria-label={t(locale, 'app.transcriptionToolbar.edit')}
      >
        {featureFlags.desktopTranscriptionAutoSegmentEnabled && !noAudio ? (
          <DesktopAutoSegmentButton read={read} desktopCall={desktopCall} playback={playback} />
        ) : null}
        {actions}
      </div>
    </div>
  );
}

/** Waveform and text manuscripts share the same zoom actions. */
export function DesktopWorkspaceZoom(props: {
  locale: Locale;
  textAxis?: boolean;
  zoom: Pick<
    ReturnType<typeof useDesktopTranscriptionMediaController>,
    'zoomPercent' | 'fitPxPerSec' | 'maxZoomPercent' | 'zoomToPercent' | 'zoomToUnit'
  >;
  unit: DesktopPlaybackUnit | null;
}) {
  const { locale, zoom, unit } = props;
  if (!(zoom.fitPxPerSec > 0)) return null;
  return (
    <div className={props.textAxis ? 'desktop-tx-text-zoom' : 'desktop-tx-zoom-dock'}>
      <DesktopZoomControls
        locale={locale}
        zoomPercent={zoom.zoomPercent}
        fitPxPerSec={zoom.fitPxPerSec}
        maxZoomPercent={zoom.maxZoomPercent}
        canFitSelection={unit !== null}
        onFitAll={() => zoom.zoomToPercent(100, 0.5, 'fit-all')}
        onFitSelection={() => {
          if (unit) zoom.zoomToUnit(unit.startTime, unit.endTime);
        }}
        onZoomPercent={(percent) => zoom.zoomToPercent(percent, 0.5, 'custom')}
      />
    </div>
  );
}
