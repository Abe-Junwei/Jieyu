import { useRef, useState, type CSSProperties, type ReactNode, type KeyboardEvent } from 'react';
import { IconTipButton, IconTipTrigger } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, tf, type Locale } from '../i18n';
import type { WaveformDisplayMode } from '../utils/waveformDisplayMode';
import { DesktopWaveControlFace } from './DesktopWaveControlFace';
import { useDesktopWavePreferences } from './DesktopWavePreferences';
import { useDismissDetails } from './DesktopTranscriptionWorkspaceControls';

const DESKTOP_VIEW_MODES = [
  {
    mode: 'waveform',
    icon: 'AudioWaveform',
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

function closeControlOnEscape(event: KeyboardEvent<HTMLDetailsElement>) {
  const control = event.currentTarget;
  if (event.key !== 'Escape' || !control.open) return;
  event.preventDefault();
  event.stopPropagation();
  control.open = false;
  control.querySelector('summary')?.focus();
}

function DesktopViewControls({
  locale,
  folded,
  mode,
  onChange,
}: {
  locale: Locale;
  folded: boolean;
  mode: WaveformDisplayMode;
  onChange: (mode: WaveformDisplayMode) => void;
}) {
  const rootRef = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  useDismissDetails(rootRef);
  const current = DESKTOP_VIEW_MODES.find((item) => item.mode === mode) ?? DESKTOP_VIEW_MODES[0];
  const groupLabel = t(locale, 'transcription.wave.toolbar.displayMode');
  const currentLabel = t(locale, current.label);
  const label = `${groupLabel} · ${currentLabel}`;
  return (
    <details
      ref={rootRef}
      data-testid="desktop-view"
      onToggle={(event) => setOpen(event.currentTarget.open)}
      onKeyDown={closeControlOnEscape}
    >
      <IconTipTrigger label={label} suspended={open} corner>
        <summary className="desktop-tx-wave-control" aria-label={label}>
          <DesktopWaveControlFace
            icon={current.icon}
            label={t(locale, 'transcription.wave.toolbar.view')}
            value={currentLabel}
            folded={folded}
          />
        </summary>
      </IconTipTrigger>
      <div
        className="desktop-action-menu desktop-tx-wave-view-options"
        role="menu"
        aria-label={groupLabel}
      >
        {DESKTOP_VIEW_MODES.map((item) => (
          <button
            key={item.mode}
            type="button"
            role="menuitemradio"
            aria-checked={item.mode === mode}
            onClick={() => {
              onChange(item.mode);
              if (rootRef.current) {
                rootRef.current.open = false;
                rootRef.current.querySelector('summary')?.focus();
              }
            }}
          >
            <JieyuIcon name={item.icon} />
            <span>{t(locale, item.label)}</span>
            <JieyuIcon name="Check" className="desktop-tx-wave-menu-check" />
          </button>
        ))}
      </div>
    </details>
  );
}

export function DesktopWaveLeftControls({
  locale,
  folded,
  mode,
  onChangeMode,
  ready,
  zoomPercent,
  zoom,
  scroll,
}: {
  locale: Locale;
  folded: boolean;
  mode: WaveformDisplayMode;
  onChangeMode: (mode: WaveformDisplayMode) => void;
  ready: boolean;
  zoomPercent: number;
  zoom?: ReactNode;
  scroll?: ReactNode;
}) {
  const { snap, gain, setSnap, setGain } = useDesktopWavePreferences();
  const showGain = mode !== 'spectrogram';
  const details = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  useDismissDetails(details, showGain && ready);
  const minGain = 0.25;
  const maxGain = 4;
  const gainLabel = t(locale, 'transcription.statusStrip.gain');
  const zoomLabel = t(locale, 'transcription.statusStrip.zoom');
  const gainValue = `${Number(gain.toFixed(2))}×`;
  const snapLabel = t(locale, 'transcription.statusStrip.snap');
  return (
    <div
      className="desktop-tx-band-label desktop-tx-wave-controls"
      data-testid="desktop-wave-left-controls"
    >
      <DesktopViewControls locale={locale} folded={folded} mode={mode} onChange={onChangeMode} />
      {showGain && !ready && (
        <IconTipButton disabled label={gainLabel} className="desktop-tx-wave-control">
          <DesktopWaveControlFace
            icon="MoveVertical"
            label={gainLabel}
            value={gainValue}
            folded={folded}
          />
        </IconTipButton>
      )}
      {showGain && ready ? (
        <details
          ref={details}
          data-testid="desktop-wave-gain"
          onToggle={(event) => setOpen(event.currentTarget.open)}
          onKeyDown={closeControlOnEscape}
        >
          <IconTipTrigger label={`${gainLabel} · ${gainValue}`} suspended={open} corner>
            <summary className="desktop-tx-wave-control" aria-label={`${gainLabel} · ${gainValue}`}>
              <DesktopWaveControlFace
                icon="MoveVertical"
                label={gainLabel}
                value={gainValue}
                folded={folded}
              />
            </summary>
          </IconTipTrigger>
          <div className="desktop-popover desktop-tx-wave-gain">
            <input
              type="range"
              className="desktop-tx-range-slider"
              min={minGain}
              max={maxGain}
              style={
                {
                  '--range-fill': `${((gain - minGain) / (maxGain - minGain)) * 100}%`,
                } as CSSProperties
              }
              step={0.05}
              value={gain}
              aria-label={tf(locale, 'transcription.statusStrip.gainValue', {
                value: String(gain),
              })}
              onChange={(event) => setGain(Number(event.currentTarget.value))}
            />
            <output>{gainValue}</output>
            <IconTipButton
              className="desktop-tx-icon"
              label={t(locale, 'transcription.statusStrip.gainReset')}
              disabled={gain === 1}
              onClick={() => setGain(1)}
            >
              <JieyuIcon name="RotateCcw" />
            </IconTipButton>
          </div>
        </details>
      ) : null}
      {ready ? (
        zoom
      ) : (
        <IconTipButton disabled label={zoomLabel} className="desktop-tx-wave-control">
          <DesktopWaveControlFace
            icon="ZoomIn"
            label={zoomLabel}
            value={Math.round(zoomPercent) + '%'}
            folded={folded}
          />
        </IconTipButton>
      )}
      {scroll}
      <IconTipButton
        label={t(
          locale,
          snap ? 'transcription.statusStrip.snapDisable' : 'transcription.statusStrip.snapEnable',
        )}
        aria-pressed={snap}
        className="desktop-tx-wave-control desktop-tx-wave-snap"
        onClick={() => setSnap(!snap)}
      >
        <DesktopWaveControlFace
          icon="Magnet"
          label={snapLabel}
          folded={folded}
          chevron={false}
          trailing={<span className="desktop-tx-wave-switch" aria-hidden />}
        />
      </IconTipButton>
    </div>
  );
}
