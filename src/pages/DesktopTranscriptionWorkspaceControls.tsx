import { DesktopHistoryEntry } from './DesktopHistoryEntry';
import type { DesktopReadHost } from '../desktop/projectReadHost';
import { replayKeyHint } from '../desktop/playbackKeys';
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
import { DesktopWaveControlFace } from './DesktopWaveControlFace';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, tf, useLocale, type Locale } from '../i18n';
import { JIEYU_ICON_INLINE, JIEYU_ICON_WAVE, JIEYU_ICON_WAVE_PLAY } from '../utils/jieyuIcon';
import { featureFlags } from '../ai/config/featureFlags';
import { useDesktopTranscriptionAutoSegmentController } from './useDesktopTranscriptionAutoSegmentController';
import {
  timelineZoomPercentFromSlider,
  timelineZoomSliderPosition,
} from '../utils/timelineZoomPercent';

const DESKTOP_RATES = [
  { value: 0.5, label: '0.5×' },
  { value: 0.75, label: '0.75×' },
  { value: 1, label: '1.0×' },
  { value: 1.25, label: '1.25×' },
  { value: 1.5, label: '1.5×' },
  { value: 2, label: '2.0×' },
] as const;

export function useDismissDetails(rootRef: RefObject<HTMLDetailsElement | null>, mounted = true) {
  useEffect(() => {
    const root = rootRef.current;
    if (!mounted || !root) return undefined;
    const closeOnOutside = (event: PointerEvent) => {
      if (!root.open || !(event.target instanceof Node) || root.contains(event.target)) return;
      root.open = false;
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !root.open) return;
      const restore = root.contains(document.activeElement);
      root.open = false;
      if (restore) root.querySelector('summary')?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', closeOnOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.removeEventListener('pointerdown', closeOnOutside);
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [mounted, rootRef]);
}

export function DesktopRateControl(props: {
  locale: ReturnType<typeof useLocale>;
  rate: number;
  onChange: (rate: number) => void;
  disabled?: boolean;
  defaultRate?: number | undefined;
  onSaveDefault?: (() => boolean) | undefined;
}) {
  const [saveFailed, setSaveFailed] = useState(false);
  const rootRef = useRef<HTMLDetailsElement>(null);
  useDismissDetails(rootRef);
  const known = DESKTOP_RATES.find((item) => item.value === props.rate);
  const currentLabel = known?.label ?? `${props.rate}×`;
  const label = tf(props.locale, 'transcription.wave.segmentSpeed', { rate: props.rate });
  return (
    <details ref={rootRef} className="desktop-tx-rate" data-testid="desktop-rate">
      <summary
        className="desktop-tx-rate-trigger"
        aria-label={label}
        aria-disabled={props.disabled}
        tabIndex={props.disabled ? -1 : 0}
        onClick={(event) => {
          if (props.disabled) event.preventDefault();
        }}
      >
        <span>{currentLabel}</span>
        <JieyuIcon name="ChevronDown" aria-hidden className={JIEYU_ICON_INLINE} />
      </summary>
      <div className="desktop-action-menu desktop-tx-menu" role="menu" aria-label={label}>
        {DESKTOP_RATES.map((item) => {
          const selected = item.value === props.rate;
          return (
            <button
              key={item.value}
              type="button"
              role="menuitemradio"
              aria-checked={selected}
              className={selected ? 'is-on' : undefined}
              onClick={() => {
                props.onChange(item.value);
                setSaveFailed(false);
                if (!props.onSaveDefault && rootRef.current) rootRef.current.open = false;
              }}
            >
              {selected && props.onSaveDefault && (
                <JieyuIcon name="Check" aria-hidden className={JIEYU_ICON_INLINE} />
              )}
              {item.label}
              {item.value === props.defaultRate && (
                <small>{t(props.locale, 'app.desktopTranscription.rateDefault')}</small>
              )}
            </button>
          );
        })}
        {props.onSaveDefault && (
          <>
            <button
              type="button"
              role="menuitem"
              disabled={props.rate === props.defaultRate}
              onClick={() => setSaveFailed(!props.onSaveDefault?.())}
            >
              {tf(props.locale, 'app.desktopTranscription.rateSaveDefault', { rate: currentLabel })}
            </button>
            {saveFailed && (
              <span role="alert">{t(props.locale, 'app.desktopTranscription.rateSaveFailed')}</span>
            )}
          </>
        )}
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
        label={t(
          locale,
          canFitSelection
            ? 'transcription.zoom.fitSelection'
            : 'transcription.zoom.fitSelectionNeedsUnit',
        )}
        aria-disabled={!canFitSelection || undefined}
        onClick={() => {
          if (canFitSelection) props.onFitSelection();
        }}
      >
        <JieyuIcon name="Focus" aria-hidden className={JIEYU_ICON_INLINE} />
      </IconTipButton>
      <input
        type="range"
        className="desktop-tx-range-slider desktop-tx-zoom-slider"
        min={0}
        max={1000}
        step={1}
        value={sliderPos}
        style={{ '--range-fill': `${sliderPos / 10}%` } as CSSProperties}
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
  > & { historyManuscriptId?: string | undefined };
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
  prepareHistory,
  hasMedia,
  sourceControl,
  followSlot,
  noAudio = false,
  videoOnly = false,
  read,
  host,
}: Omit<AutoSegmentInput, 'desktopCall'> & {
  host: DesktopReadHost;
  locale: Locale;
  playback: ReturnType<typeof useDesktopTranscriptionMediaController>;
  compact: boolean;
  onToggleCompact: (() => void) | undefined;
  actions?: ReactNode;
  prepareHistory: (show: () => void) => void;
  hasMedia: boolean;
  sourceControl?: ReactNode;
  followSlot?: React.RefCallback<HTMLSpanElement> | undefined;
  noAudio?: boolean;
  videoOnly?: boolean;
}) {
  const { desktopCall } = host;
  const manuscriptId = read.model?.manuscriptId;
  const historyId = manuscriptId ?? read.historyManuscriptId;
  const historyEntry =
    featureFlags.desktopOperationHistoryV1Enabled && read.sessionId && historyId ? (
      <DesktopHistoryEntry
        key={read.sessionId}
        host={host}
        sessionId={read.sessionId}
        scopeId={`manuscript/${historyId}`}
        prepare={(show) =>
          prepareHistory(() => {
            if (playback.isPlaying) playback.togglePlayback();
            show();
          })
        }
        refresh={read.refresh}
      />
    ) : null;
  if (!hasMedia)
    return (featureFlags.desktopTranscriptionUntimedEnabled && manuscriptId) || historyEntry ? (
      <div className="desktop-tx-bar" data-testid="desktop-playback-bar">
        {historyEntry}
        {featureFlags.desktopTranscriptionUntimedEnabled && actions}
      </div>
    ) : null;
  const fixedSeek = playback.scopedControls && featureFlags.desktopReplayHotkeysV1Enabled;
  const seekLabel = (action: 'replayBack' | 'seekForward') => {
    const label = t(
      locale,
      action === 'replayBack'
        ? 'app.desktopTranscription.replayBack'
        : 'app.desktopTranscription.seekForward',
    );
    const shortcut = replayKeyHint(action);
    return shortcut
      ? tf(locale, 'app.desktopTranscription.replayHint', { label, shortcut })
      : tf(locale, 'app.desktopTranscription.replayKeyOccupied', { label });
  };
  return (
    <div className="desktop-tx-bar" data-testid="desktop-playback-bar">
      {historyEntry}
      <IconTipButton
        className="desktop-tx-play"
        disabled={!playback.isReady}
        label={t(
          locale,
          playback.isPlaying
            ? 'transcription.wave.toolbar.pause'
            : 'transcription.wave.toolbar.play',
        )}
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
        label={
          fixedSeek ? seekLabel('replayBack') : t(locale, 'transcription.wave.toolbar.rewind10')
        }
        disabled={!playback.isReady}
        onClick={fixedSeek ? playback.replay?.replayBack : () => playback.seekBySeconds(-10)}
      >
        <JieyuIcon
          name={fixedSeek ? 'Rewind' : 'SkipBack'}
          aria-hidden
          className={JIEYU_ICON_WAVE}
        />
      </IconTipButton>
      <IconTipButton
        className="desktop-tx-icon"
        label={
          fixedSeek ? seekLabel('seekForward') : t(locale, 'transcription.wave.toolbar.forward10')
        }
        disabled={!playback.isReady}
        onClick={fixedSeek ? playback.replay?.seekForward : () => playback.seekBySeconds(10)}
      >
        <JieyuIcon
          name={fixedSeek ? 'FastForward' : 'SkipForward'}
          aria-hidden
          className={JIEYU_ICON_WAVE}
        />
      </IconTipButton>
      <DesktopRateControl
        locale={locale}
        disabled={noAudio}
        rate={playback.playbackRate}
        onChange={playback.setPlaybackRate}
        defaultRate={playback.scopedControls ? playback.defaultRate : undefined}
        onSaveDefault={playback.scopedControls ? playback.saveDefaultRate : undefined}
      />
      {!playback.scopedControls && (
        <IconTipButton
          className="desktop-tx-icon"
          disabled={noAudio}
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
      )}
      {!videoOnly && (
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
      )}
      {noAudio ? (
        <span className="desktop-tx-readout" data-testid="desktop-playback-readout">
          {t(locale, 'app.desktopTranscription.noMediaLinked')}
        </span>
      ) : (
        <PlaybackReadout duration={playback.duration} noAudio={false} />
      )}
      {sourceControl}
      {playback.peakOverview && playback.loadError != null ? (
        <span role="alert">{t(locale, 'app.desktopTranscription.peakOverviewFailed')}</span>
      ) : null}
      {followSlot ? <span ref={followSlot} className="desktop-paired-follow-slot" /> : null}
      {onToggleCompact && (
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
      )}
      {featureFlags.desktopTranscriptionAutoSegmentEnabled && !noAudio && !videoOnly ? (
        <DesktopAutoSegmentButton read={read} desktopCall={desktopCall} playback={playback} />
      ) : null}
      {actions}
    </div>
  );
}

/** Waveform and text manuscripts share the same zoom actions. */
export function DesktopWorkspaceZoom(props: {
  locale: Locale;
  textAxis?: boolean;
  folded?: boolean;
  zoom: Pick<
    ReturnType<typeof useDesktopTranscriptionMediaController>,
    'zoomPercent' | 'fitPxPerSec' | 'maxZoomPercent' | 'zoomToPercent' | 'zoomToUnit'
  >;
  unit: DesktopPlaybackUnit | null;
}) {
  const { locale, zoom, unit } = props;
  const root = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  useDismissDetails(root, !props.textAxis && zoom.fitPxPerSec > 0);
  useEffect(() => {
    const escape = (event: KeyboardEvent) => {
      const node = root.current;
      if (
        event.key !== 'Escape' ||
        !node?.open ||
        !(event.target instanceof Node) ||
        !node.contains(event.target)
      )
        return;
      event.preventDefault();
      event.stopPropagation();
      node.open = false;
      node.querySelector('summary')?.focus();
    };
    window.addEventListener('keydown', escape, true);
    return () => window.removeEventListener('keydown', escape, true);
  }, []);
  if (!(zoom.fitPxPerSec > 0)) return null;
  const controls = (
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
  );
  if (props.textAxis) return <div className="desktop-tx-text-zoom">{controls}</div>;
  const label = t(locale, 'transcription.statusStrip.zoom');
  const percent = Math.round(zoom.zoomPercent);
  return (
    <details
      ref={root}
      data-testid="desktop-wave-zoom"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <IconTipTrigger label={`${label} · ${percent}%`} suspended={open} corner>
        <summary className="desktop-tx-wave-control" aria-label={label}>
          <DesktopWaveControlFace
            icon="ZoomIn"
            label={label}
            value={`${percent}%`}
            folded={Boolean(props.folded)}
          />
        </summary>
      </IconTipTrigger>
      <div className="desktop-popover desktop-tx-wave-zoom-options">{controls}</div>
    </details>
  );
}
