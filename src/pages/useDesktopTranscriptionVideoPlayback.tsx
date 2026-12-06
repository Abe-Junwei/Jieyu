import type { ReactNode } from 'react';
import { useDesktopTranscriptionMediaController } from './useDesktopTranscriptionMediaController';
import { useDesktopVideoController } from './useDesktopVideoController';
import { IconTipButton } from '../components/ui/IconTip';
import { JieyuIcon } from '../components/ui/JieyuIcon';
import { t, useLocale } from '../i18n';
import { JIEYU_ICON_INLINE } from '../utils/jieyuIcon';

const focusTrigger = (node: HTMLButtonElement | null) => node?.focus();

/** Coordinates native video with the existing waveform engine; no second playback state. */
export function useDesktopTranscriptionVideoPlayback(
  input: Parameters<typeof useDesktopTranscriptionMediaController>[0],
) {
  const locale = useLocale();
  const video = useDesktopVideoController(input.mediaUrl, input.manuscriptId);
  const playback = useDesktopTranscriptionMediaController({
    ...input,
    mediaElement: video.mediaElement,
    playbackScope: input.manuscriptId,
  });
  return {
    ...playback,
    videoSourceControl: (source: ReactNode) => (
      <>
        {source}
        {video.available && !video.visible && (
          <IconTipButton
            ref={focusTrigger}
            label={t(locale, 'transcription.video.show')}
            className="desktop-tx-icon"
            onClick={video.show}
          >
            <JieyuIcon name="Video" aria-hidden className={JIEYU_ICON_INLINE} />
          </IconTipButton>
        )}
      </>
    ),
    videoWorkspace: { video, playback, locale },
  };
}
