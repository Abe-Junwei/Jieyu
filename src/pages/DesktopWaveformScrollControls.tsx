import '../styles/pages/desktop-waveform-scroll.css';
import { useContext, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { IconTipButton, IconTipTrigger } from '../components/ui/IconTip';
import { DesktopTranscriptionStatusHost } from '../components/transcription/DesktopTranscriptionStatusBar';
import { DesktopWaveControlFace } from './DesktopWaveControlFace';
import { useDismissDetails } from './DesktopTranscriptionWorkspaceControls';
import { PLAYBACK_SCROLL_MODES } from '../utils/timelinePlaybackFollow';
import type { useTimelinePlaybackFollow } from '../hooks/transcription/useTimelinePlaybackFollow';
import { t, tf, type Locale } from '../i18n';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';

type Props = {
  locale: Locale;
  follow: ReturnType<typeof useTimelinePlaybackFollow> | undefined;
  ready: boolean;
  hasAudio?: boolean;
  failed?: boolean;
  folded?: boolean;
};
const ICONS = { off: 'CircleOff', page: 'ArrowRightToLine', center: 'FoldHorizontal' } as const;

export function DesktopWaveformScrollMenu({
  locale,
  follow,
  ready,
  hasAudio,
  failed,
  folded,
}: Props) {
  const root = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const host = useContext(DesktopTranscriptionStatusHost);
  useDismissDetails(root, follow?.enabled);
  useEffect(() => {
    if (!follow?.enabled) return;
    // The open menu owns Escape before focused icon tooltips consume it in capture.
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
  }, [follow?.enabled]);
  if (!follow?.enabled) return null;
  const modeLabel = t(locale, `app.waveformScroll.${follow.mode}`);
  const label = `${t(locale, 'app.waveformScroll.mode')}: ${modeLabel}`;
  const status = !ready
    ? t(
        locale,
        !hasAudio
          ? 'app.waveformScroll.noAudio'
          : failed
            ? 'app.waveformScroll.failed'
            : 'app.waveformScroll.loading',
      )
    : follow.mode === 'off'
      ? t(locale, 'app.waveformScroll.statusOff')
      : tf(locale, 'app.waveformScroll.status', {
          mode: modeLabel,
          state: t(
            locale,
            follow.suspended ? 'app.waveformScroll.suspended' : 'app.waveformScroll.following',
          ),
        });
  const close = () => {
    if (!root.current) return;
    root.current.open = false;
    root.current.querySelector('summary')?.focus();
  };
  return (
    <>
      <details
        ref={root}
        className="desktop-wave-scroll"
        data-testid="desktop-wave-scroll"
        onToggle={(event) => setOpen(event.currentTarget.open)}
        onKeyDown={(event) => {
          event.stopPropagation();
          if (!ready) return;
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            close();
          }
          if (!['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp'].includes(event.key)) return;
          event.preventDefault();
          event.stopPropagation();
          if (!root.current) return;
          root.current.open = true;
          const items = Array.from(
            root.current.querySelectorAll<HTMLButtonElement>('[role="menuitemradio"]'),
          );
          const index = items.indexOf(document.activeElement as HTMLButtonElement);
          const delta = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
          items[(index + delta + items.length) % items.length]?.focus();
        }}
      >
        <IconTipTrigger label={label} suspended={open} corner>
          <summary
            className="desktop-tx-wave-control desktop-wave-scroll__trigger"
            aria-label={label}
            aria-disabled={!ready}
            tabIndex={ready ? 0 : -1}
            onClick={(event) => {
              if (!ready) event.preventDefault();
            }}
          >
            <DesktopWaveControlFace
              icon={ICONS[follow.mode]}
              label={t(locale, 'app.waveformScroll.shortLabel')}
              value={modeLabel}
              folded={Boolean(folded)}
            />
          </summary>
        </IconTipTrigger>
        <div
          className="desktop-action-menu desktop-wave-scroll__options"
          role="menu"
          aria-label={t(locale, 'app.waveformScroll.mode')}
        >
          {PLAYBACK_SCROLL_MODES.map((mode) => (
            <button
              key={mode}
              type="button"
              role="menuitemradio"
              aria-checked={follow.mode === mode}
              disabled={!ready}
              onClick={() => {
                follow.chooseMode(mode);
                close();
              }}
            >
              <JieyuIcon name={ICONS[mode]} className={JIEYU_ICON_INLINE} />
              <span>{t(locale, `app.waveformScroll.${mode}`)}</span>
              <JieyuIcon name="Check" className="desktop-tx-wave-menu-check" />
            </button>
          ))}
        </div>
      </details>
      {host?.waveformTarget &&
        createPortal(
          <span role="status" title={status} data-testid="desktop-wave-scroll-status">
            {status}
          </span>,
          host.waveformTarget,
        )}
    </>
  );
}

export function DesktopWaveformScrollReturn({ locale, follow, ready }: Props) {
  if (!follow?.enabled || !follow.returnAvailable) return null;
  const label = t(
    locale,
    follow.mode === 'off' ? 'app.waveformScroll.returnOnce' : 'app.waveformScroll.returnResume',
  );
  return (
    <IconTipButton
      className="desktop-tx-icon desktop-wave-scroll-return"
      label={label}
      disabled={!ready}
      onKeyDown={(event) => event.stopPropagation()}
      data-testid="desktop-wave-scroll-return"
      onClick={follow.returnToPlayhead}
    >
      <JieyuIcon name="LocateFixed" className={JIEYU_ICON_INLINE} />
    </IconTipButton>
  );
}
