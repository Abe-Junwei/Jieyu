import { useTranscriptionPlaybackClock } from '../hooks/transcription/transcriptionPlaybackClock';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { DesktopRateControl } from './DesktopTranscriptionWorkspaceControls';
import { type useDesktopTranscriptionMediaController } from './useDesktopTranscriptionMediaController';
import { formatTime } from '../utils/transcriptionFormatters';
import { t, type Locale } from '../i18n';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
export type VideoPlayback = ReturnType<typeof useDesktopTranscriptionMediaController>;
export function DesktopVideoTransport({
  playback: p,
  videoOnly = false,
  locale,
  disabled,
  fullscreen,
  onFullscreen,
  canFullscreen,
}: {
  playback: VideoPlayback;
  videoOnly?: boolean;
  locale: Locale;
  disabled: boolean;
  fullscreen: boolean;
  onFullscreen: () => void;
  canFullscreen: boolean;
}) {
  const time = useTranscriptionPlaybackClock();
  const looping = p.scopedControls ? p.rangeMode === 'loop' : p.loop;
  return (
    <div className="desktop-video-transport" data-testid="desktop-video-transport">
      <input
        type="range"
        className="desktop-video-progress"
        min={0}
        max={p.duration || 1}
        step={0.01}
        value={Math.min(time, p.duration)}
        disabled={disabled}
        aria-label={t(locale, 'transcription.video.seek')}
        onChange={(event) => p.seekTo(Number(event.target.value))}
      />
      <div className="desktop-video-transport__row">
        <IconTipButton
          label={t(locale, p.isPlaying ? 'transcription.video.pause' : 'transcription.video.play')}
          className="desktop-tx-icon"
          disabled={disabled}
          onClick={p.togglePlayback}
        >
          <JieyuIcon
            name={p.isPlaying ? 'Pause' : 'Play'}
            aria-hidden
            className={JIEYU_ICON_INLINE}
          />
        </IconTipButton>
        {!videoOnly && (
          <div className="desktop-video-volume-control">
            <IconTipButton
              label={t(locale, 'transcription.video.mute')}
              className="desktop-tx-icon"
              disabled={disabled}
              aria-pressed={p.volume === 0}
              onClick={() => p.setVolume(p.volume === 0 ? 1 : 0)}
            >
              <JieyuIcon
                name={p.volume === 0 ? 'VolumeX' : 'Volume2'}
                aria-hidden
                className={JIEYU_ICON_INLINE}
              />
            </IconTipButton>
            <input
              type="range"
              className="desktop-video-volume"
              min={0}
              max={1}
              step={0.05}
              value={p.volume}
              disabled={disabled}
              aria-label={t(locale, 'transcription.video.volume')}
              onChange={(event) => p.setVolume(Number(event.target.value))}
            />
          </div>
        )}
        <span className="desktop-video-time">
          {formatTime(time)} / {formatTime(p.duration)}
        </span>
        <div className="desktop-video-transport__options">
          <DesktopRateControl
            locale={locale}
            rate={p.playbackRate}
            onChange={p.setPlaybackRate}
            disabled={disabled}
          />
          <IconTipButton
            label={t(
              locale,
              p.scopedControls
                ? 'transcription.video.loop'
                : p.loop
                  ? 'transcription.wave.toolbar.globalLoopOff'
                  : 'transcription.wave.toolbar.globalLoopOn',
            )}
            className={`desktop-tx-icon${looping ? ' is-on' : ''}`}
            aria-pressed={looping}
            disabled={disabled || (p.scopedControls && !p.selectionRange)}
            onClick={p.scopedControls ? p.toggleRangeLoop : () => p.setLoop(!p.loop)}
          >
            <JieyuIcon name="Repeat" aria-hidden className={JIEYU_ICON_INLINE} />
          </IconTipButton>
          <IconTipButton
            label={t(
              locale,
              fullscreen ? 'transcription.video.exitFullscreen' : 'transcription.video.fullscreen',
            )}
            className="desktop-tx-icon"
            disabled={disabled || !canFullscreen}
            onClick={onFullscreen}
          >
            <JieyuIcon
              name={fullscreen ? 'Minimize' : 'Maximize'}
              aria-hidden
              className={JIEYU_ICON_INLINE}
            />
          </IconTipButton>
        </div>
      </div>
    </div>
  );
}
