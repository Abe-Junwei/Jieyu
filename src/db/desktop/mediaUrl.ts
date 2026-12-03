import {
  DESKTOP_PEAK_MAX_DURATION_SEC,
  markDesktopPeakOverview,
} from '../../utils/desktopWaveform';
import { DESKTOP_VAD_MAX_DURATION_SEC } from '../../services/vad/VadMediaBackend';
import path from 'node:path';
import { grantDesktopMedia } from '../../desktop/skeleton/desktopMediaGrant';
import { getMedia, mediaRelpath } from './media';
import { desktopSessionFolder, requireDesktopSession } from './projectSession';

export function desktopMediaPlayUrl(
  sessionId: string,
  mediaId: string,
  hasDecoder = false,
): { url: string } {
  const project = requireDesktopSession(sessionId);
  const media = getMedia(project.db, mediaId);
  if (!media) throw new Error('media file is missing');
  const relative = mediaRelpath(desktopSessionFolder(sessionId), media.relpath);
  const absolute = path.resolve(desktopSessionFolder(sessionId), relative);
  const peaks =
    hasDecoder &&
    media.duration > DESKTOP_VAD_MAX_DURATION_SEC &&
    media.duration <= DESKTOP_PEAK_MAX_DURATION_SEC;
  const token = grantDesktopMedia(sessionId, absolute, peaks ? media.duration : null);
  const url = `jieyu-media://local/${token}`;
  return { url: peaks ? markDesktopPeakOverview(url) : url };
}
