import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, type Locale } from '../i18n';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';
import { formatPlaybackTime } from './desktopPlaybackPreferences';
import type { VideoFrameEdit } from './useDesktopVideoFrameEdit';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDesktopVideoFrames } from './useDesktopVideoFrames';

export function DesktopVideoFrameControls({
  video,
  url,
  locale,
  seek,
  edit,
}: {
  video: HTMLVideoElement | undefined;
  url: string | null;
  locale: Locale;
  seek: (time: number) => void;
  edit: VideoFrameEdit | undefined;
}) {
  const { state, step, readTime } = useDesktopVideoFrames(video, url, true, seek);
  const time = state?.time ?? null;
  const index = state?.index ?? -1;
  const ms = time === null ? null : Math.round(time * 1000);
  const scope = edit?.scopeKey;
  const unitId = edit?.unitId;
  const revision = edit?.revision;
  const checkRef = useRef(edit?.check);
  checkRef.current = edit?.check;
  const check = useMemo(
    () =>
      unitId === undefined || ms === null ? null : { unitId, scope, revision, ms, video, url },
    [unitId, scope, revision, ms, video, url],
  );
  const [preview, setPreview] = useState<{
    check: NonNullable<typeof check>;
    edges: { start: boolean; end: boolean };
  }>();
  useEffect(() => {
    if (!check) return;
    let current = true;
    void checkRef.current?.(check.ms).then(
      (edges) => {
        if (current) setPreview({ check, edges });
      },
      () => {
        if (current) setPreview(undefined);
      },
    );
    return () => {
      current = false;
    };
  }, [check]);
  const edges = preview?.check === check ? preview?.edges : undefined;
  function apply(edge: 'start' | 'end') {
    const presented = readTime();
    if (ms !== null && presented !== null && Math.round(presented * 1000) === ms && edges?.[edge])
      edit?.move(edge, ms);
  }
  return (
    <div
      className="desktop-video-frame-controls"
      role="group"
      aria-label={t(locale, 'transcription.video.frameGroup')}
      data-testid="desktop-video-frame-controls"
    >
      <div className="desktop-video-frame-nav">
        <span>{t(locale, 'transcription.video.frameGroup')}</span>
        <IconTipButton
          label={t(locale, 'transcription.video.previousFrame')}
          className="desktop-tx-icon"
          disabled={index <= 0}
          onClick={() => step(-1)}
        >
          <JieyuIcon name="SkipBack" aria-hidden className={JIEYU_ICON_INLINE} />
        </IconTipButton>
        <IconTipButton
          label={t(locale, 'transcription.video.nextFrame')}
          className="desktop-tx-icon"
          disabled={index < 0 || index >= (state?.count ?? 0) - 1}
          onClick={() => step(1)}
        >
          <JieyuIcon name="SkipForward" aria-hidden className={JIEYU_ICON_INLINE} />
        </IconTipButton>
        <output
          className={time === null ? undefined : 'desktop-video-frame-timestamp'}
          data-testid="desktop-video-frame-time"
        >
          {time !== null
            ? formatPlaybackTime(time)
            : t(
                locale,
                state?.loading
                  ? 'transcription.video.frameLoading'
                  : video && !video.paused
                    ? 'transcription.video.framePause'
                    : index >= 0
                      ? 'transcription.video.frameSeeking'
                      : 'transcription.video.frameUnavailable',
              )}
        </output>
      </div>
      <div className="desktop-video-frame-edges">
        <button
          type="button"
          className="btn"
          disabled={!edges?.start}
          onClick={() => apply('start')}
        >
          {t(locale, 'transcription.video.setFrameStart')}
        </button>
        <button type="button" className="btn" disabled={!edges?.end} onClick={() => apply('end')}>
          {t(locale, 'transcription.video.setFrameEnd')}
        </button>
      </div>
    </div>
  );
}
