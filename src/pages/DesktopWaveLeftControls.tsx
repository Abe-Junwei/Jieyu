import { useRef, useState, type CSSProperties, type ReactNode, type KeyboardEvent } from 'react';
import { IconTipButton, IconTipTrigger } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, tf, type Locale } from '../i18n';
import type { WaveformDisplayMode } from '../utils/waveformDisplayMode';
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
      className="desktop-tx-wave-view"
      data-testid="desktop-view"
      onToggle={(event) => setOpen(event.currentTarget.open)}
      onKeyDown={closeControlOnEscape}
    >
      <IconTipTrigger label={label} suspended={open} corner>
        <summary className="desktop-tx-wave-control" aria-label={label}>
          <span className="desktop-tx-wave-control-icon">
            <JieyuIcon name={current.icon} />
          </span>
          {!folded && (
            <>
              <span className="desktop-tx-wave-control-label">{currentLabel}</span>
              <JieyuIcon name="ChevronDown" className="desktop-tx-wave-control-chevron" />
            </>
          )}
        </summary>
      </IconTipTrigger>
      <div className="desktop-tx-wave-view-options" role="menu" aria-label={groupLabel}>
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
            {t(locale, item.label)}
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
  children,
}: {
  locale: Locale;
  folded: boolean;
  mode: WaveformDisplayMode;
  onChangeMode: (mode: WaveformDisplayMode) => void;
  children?: ReactNode;
}) {
  const { snap, gain, setSnap, setGain } = useDesktopWavePreferences();
  const showGain = mode !== 'spectrogram';
  const details = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  useDismissDetails(details, showGain);
  const minGain = 0.25;
  const maxGain = 4;
  const gainLabel = t(locale, 'transcription.statusStrip.gain');
  return (
    <div
      className="desktop-tx-band-label desktop-tx-wave-controls"
      data-testid="desktop-wave-left-controls"
    >
      <DesktopViewControls locale={locale} folded={folded} mode={mode} onChange={onChangeMode} />
      <IconTipButton
        label={t(
          locale,
          snap ? 'transcription.statusStrip.snapDisable' : 'transcription.statusStrip.snapEnable',
        )}
        aria-pressed={snap}
        className="desktop-tx-wave-control"
        onClick={() => setSnap(!snap)}
      >
        <span className="desktop-tx-wave-control-icon">
          <JieyuIcon name="Magnet" />
        </span>
        {!folded && (
          <span className="desktop-tx-wave-control-label">
            {t(locale, 'transcription.statusStrip.snap')}
          </span>
        )}
      </IconTipButton>
      {showGain ? (
        <details
          ref={details}
          className="desktop-tx-wave-gain-details"
          onToggle={(event) => setOpen(event.currentTarget.open)}
          onKeyDown={closeControlOnEscape}
        >
          <IconTipTrigger label={gainLabel} suspended={open} corner>
            <summary className="desktop-tx-wave-control" aria-label={gainLabel}>
              <span className="desktop-tx-wave-control-icon">
                <JieyuIcon name="MoveVertical" />
              </span>
              {!folded && <span className="desktop-tx-wave-control-label">{gainLabel}</span>}
            </summary>
          </IconTipTrigger>
          <div className="desktop-tx-wave-gain">
            <div
              className="desktop-tx-wave-gain-track"
              data-at-default={gain === 1}
              data-tick-filled={gain > 1}
            >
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
                aria-orientation="vertical"
                step={0.05}
                value={gain}
                aria-label={tf(locale, 'transcription.statusStrip.gainValue', {
                  value: String(gain),
                })}
                onChange={(event) => setGain(Number(event.currentTarget.value))}
              />
              <IconTipButton
                className="desktop-tx-wave-gain-reset"
                label={t(locale, 'transcription.statusStrip.gainReset')}
                onClick={() => setGain(1)}
              />
            </div>
            <output>{Number(gain.toFixed(2))}×</output>
          </div>
        </details>
      ) : null}
      {children}
    </div>
  );
}
