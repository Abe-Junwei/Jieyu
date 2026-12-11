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
  signal.throwIfAborted();
  const token = grantDesktopMediaPreview(sessionId, file, () => !signal.aborted);
  const revoke = () => revokeDesktopMediaToken(sessionId, token);
  signal.addEventListener('abort', revoke, { once: true });
  try {
    const duration: unknown = await sender.executeJavaScriptInIsolatedWorld(1001, [
      {
        code: `new Promise((resolve) => {
        const video = document.createElement('video');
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
          if (!video.videoWidth || !Number.isFinite(duration) || duration <= 0) {
            finish(null);
            return;
          }
          video.addEventListener('seeked', () => finish(
            video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA ? duration : null
          ), { once: true });
          video.currentTime = duration * 0.98;
        }, { once: true });
        video.src = ${JSON.stringify(`jieyu-media://local/${token}`)};
      })`,
      },
    ]);
    signal.throwIfAborted();
    if (typeof duration === 'number' && Number.isFinite(duration) && duration > 0)
      return { status: 'ready-video-only', durationSec: duration };
    return { status: 'no-audio' };
  } finally {
    signal.removeEventListener('abort', revoke);
    revoke();
  }
}
