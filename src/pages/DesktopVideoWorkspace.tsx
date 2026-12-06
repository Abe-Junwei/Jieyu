import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { DesktopVideoState } from './useDesktopVideoController';
import { useDesktopVideoLayout, type VideoLayout } from './useDesktopVideoLayout';
import { DesktopVideoTransport, type VideoPlayback } from './DesktopVideoTransport';
import { IconTipButton, IconTipTrigger } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { useDismissDetails } from './DesktopTranscriptionWorkspaceControls';
import { t, type Locale } from '../i18n';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import '../styles/pages/desktop-video-workspace.css';

const MODES = [
  ['top', 'PanelTop'],
  ['left', 'PanelLeft'],
  ['right', 'PanelRight'],
] as const;
export function DesktopVideoWorkspace({
  video,
  playback,
  locale,
  children,
  paired,
}: {
  video: DesktopVideoState;
  playback: VideoPlayback;
  locale: Locale;
  children: ReactNode;
  paired: boolean;
}) {
  const layout = useDesktopVideoLayout(video.visible);
  const host = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLElement>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const fullscreenButton = useRef<HTMLElement | null>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState(false);
  useDismissDetails(menu, video.visible);
  useEffect(() => {
    const node = host.current,
      element = video.element;
    if (!node || !element) return;
    node.appendChild(element);
    return () => {
      element.remove();
    };
  }, [video.element]);
  useEffect(() => {
    const change = () => {
      const active = !!panel.current && document.fullscreenElement === panel.current;
      setFullscreen(active);
      if (!active) fullscreenButton.current?.focus();
    };
    document.addEventListener('fullscreenchange', change);
    return () => {
      document.removeEventListener('fullscreenchange', change);
    };
  }, []);
  useEffect(() => {
    if (!video.visible && panel.current && document.fullscreenElement === panel.current)
      void document.exitFullscreen().catch(() => {});
  }, [video.visible]);
  useEffect(() => {
    // Icon tips consume Escape in capture; the open picker owns that same key first.
    const dismiss = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || !menu.current?.open) return;
      event.preventDefault();
      event.stopPropagation();
      menu.current.open = false;
      menu.current.querySelector('summary')?.focus();
    };
    window.addEventListener('keydown', dismiss, true);
    return () => window.removeEventListener('keydown', dismiss, true);
  }, []);
  const toggleFullscreen = () => {
    fullscreenButton.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    setFullscreenError(false);
    const action =
      document.fullscreenElement === panel.current
        ? document.exitFullscreen()
        : panel.current?.requestFullscreen();
    void action?.catch(() => setFullscreenError(true));
  };
  const choose = (mode: VideoLayout) => {
    layout.setMode(mode);
    if (menu.current) menu.current.open = false;
    menu.current?.querySelector('summary')?.focus();
  };
  return (
    <div
      ref={layout.root}
      className={`desktop-video-workspace${video.visible ? ` is-video is-${layout.mode}` : ''}`}
      data-testid="desktop-video-workspace"
    >
      <div className="desktop-video-editor">
        <div className={paired ? 'desktop-tx-stage is-paired-reading' : 'desktop-tx-stage'}>
          {children}
        </div>
      </div>
      {video.enabled && (
        <>
          <div
            ref={layout.separator}
            hidden={!video.visible}
            role="separator"
            tabIndex={0}
            aria-label={t(locale, 'transcription.video.resize')}
            aria-orientation={layout.mode === 'top' ? 'horizontal' : 'vertical'}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={layout.percent}
            className="desktop-video-separator"
            {...layout.separatorProps}
          />
          <section
            ref={panel}
            className="desktop-video-panel"
            hidden={!video.visible}
            aria-label={t(locale, 'transcription.video.title')}
          >
            <header>
              <span>{t(locale, 'transcription.video.title')}</span>
              <div className="desktop-video-actions">
                <details
                  ref={menu}
                  className="desktop-video-layout"
                  onToggle={(event) => setMenuOpen(event.currentTarget.open)}
                >
                  <IconTipTrigger
                    label={t(locale, 'transcription.video.layout')}
                    suspended={menuOpen}
                  >
                    <summary aria-label={t(locale, 'transcription.video.layout')}>
                      <JieyuIcon name="PanelsTopLeft" aria-hidden className={JIEYU_ICON_INLINE} />
                    </summary>
                  </IconTipTrigger>
                  <div
                    role="toolbar"
                    aria-label={t(locale, 'transcription.video.layout')}
                    className="desktop-video-layout__choices"
                    onKeyDown={(event) => {
                      const buttons = Array.from(
                        event.currentTarget.querySelectorAll<HTMLButtonElement>('[role=radio]'),
                      );
                      const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
                      if (index >= 0 && (event.key === 'ArrowRight' || event.key === 'ArrowLeft')) {
                        event.preventDefault();
                        const next =
                          (index + (event.key === 'ArrowRight' ? 1 : buttons.length - 1)) %
                          buttons.length;
                        buttons[next]?.focus();
                        const mode = MODES[next]?.[0];
                        if (mode) layout.setMode(mode);
                      } else if (event.key === 'Escape') {
                        if (menu.current) menu.current.open = false;
                        menu.current?.querySelector('summary')?.focus();
                      }
                    }}
                  >
                    <div
                      className="desktop-video-layout__modes"
                      role="radiogroup"
                      aria-label={t(locale, 'transcription.video.layout')}
                    >
                      {MODES.map(([mode, icon]) => (
                        <IconTipButton
                          key={mode}
                          label={t(locale, `transcription.video.${mode}`)}
                          className={`desktop-tx-icon${layout.mode === mode ? ' is-on' : ''}`}
                          role="radio"
                          tabIndex={layout.mode === mode ? 0 : -1}
                          aria-checked={layout.mode === mode}
                          onClick={() => choose(mode)}
                        >
                          <JieyuIcon name={icon} aria-hidden className={JIEYU_ICON_INLINE} />
                        </IconTipButton>
                      ))}
                    </div>
                    <span className="desktop-video-layout__divider" />
                    <IconTipButton
                      label={t(locale, 'transcription.video.reset')}
                      className="desktop-tx-icon"
                      onClick={layout.reset}
                    >
                      <JieyuIcon name="RotateCcw" aria-hidden className={JIEYU_ICON_INLINE} />
                    </IconTipButton>
                  </div>
                </details>
                <IconTipButton
                  label={t(locale, 'transcription.video.hide')}
                  className="desktop-tx-icon"
                  onClick={video.hide}
                >
                  <JieyuIcon name="X" aria-hidden className={JIEYU_ICON_INLINE} />
                </IconTipButton>
              </div>
            </header>
            <div ref={host} className="desktop-video-frame" />
            {!playback.isReady && !video.failed && (
              <p className="desktop-video-feedback" role="status">
                {t(locale, 'transcription.video.loading')}
              </p>
            )}
            {video.failed && (
              <div className="desktop-video-feedback" role="alert">
                <p>{t(locale, 'transcription.video.failed')}</p>
                <button type="button" className="btn" onClick={video.useAudio}>
                  {t(locale, 'transcription.video.audio')}
                </button>
              </div>
            )}
            {fullscreenError && (
              <p role="alert">{t(locale, 'transcription.video.fullscreenFailed')}</p>
            )}
            <DesktopVideoTransport
              playback={playback}
              locale={locale}
              disabled={!playback.isReady || video.failed}
              fullscreen={fullscreen}
              canFullscreen={
                !!document.fullscreenEnabled &&
                typeof panel.current?.requestFullscreen === 'function'
              }
              onFullscreen={toggleFullscreen}
            />
          </section>
        </>
      )}
    </div>
  );
}
