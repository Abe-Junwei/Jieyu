import type { WebContents } from 'electron';
import type { DesktopMediaProbe } from '../src/desktop/mediaQualification';
import {
  grantDesktopMediaPreview,
  revokeDesktopMediaToken,
} from '../src/desktop/skeleton/desktopMediaGrant';

/** Probe the staged bytes with the same decoder used by the workspace. */
export async function probeSilentVideo(
  sender: WebContents,
  sessionId: string,
  file: string,
  signal: AbortSignal,
): Promise<DesktopMediaProbe> {
  const durationSec = await probePreviewDuration(sender, sessionId, file, signal, true, false);
  return durationSec !== null
    ? { status: 'ready-video-only', durationSec }
    : { status: 'no-audio' };
}

/** A preview clock alone must never grant transcription-source eligibility. */
export async function probePreviewDuration(
  sender: WebContents,
  sessionId: string,
  file: string,
  signal: AbortSignal,
  needsVideo: boolean,
  needsAudio: boolean,
): Promise<number | null> {
  signal.throwIfAborted();
  const token = grantDesktopMediaPreview(sessionId, file, () => !signal.aborted);
  const revoke = () => revokeDesktopMediaToken(sessionId, token);
  signal.addEventListener('abort', revoke, { once: true });
  try {
    const duration: unknown = await sender.executeJavaScriptInIsolatedWorld(1001, [
      {
        code: `new Promise((resolve) => {
        const video = document.createElement(${needsVideo ? "'video'" : "'audio'"});
        video.preload = 'auto';
        const finish = (value) => {
          clearTimeout(timeout);
          video.removeAttribute('src');
          video.load();
          resolve(value);
        };
        const timeout = setTimeout(() => finish(null), 8000);
        video.addEventListener('error', () => finish(null), { once: true });
        video.addEventListener('loadeddata', () => {
          const duration = video.duration;
          if ((${needsVideo} && !video.videoWidth) || !Number.isFinite(duration) || duration <= 0) {
            finish(null);
            return;
          }
          video.addEventListener('seeked', () => finish(
            video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
            (!${needsAudio} || (typeof video.webkitAudioDecodedByteCount === 'number' && video.webkitAudioDecodedByteCount > 0)) &&
            video.duration === duration ? duration : null
          ), { once: true });
          video.currentTime = duration * 0.98;
        }, { once: true });
        video.src = ${JSON.stringify(`jieyu-media://local/${token}`)};
      })`,
      },
    ]);
    signal.throwIfAborted();
    if (typeof duration === 'number' && Number.isFinite(duration) && duration > 0) return duration;
    return null;
  } finally {
    signal.removeEventListener('abort', revoke);
    revoke();
  }
}
