import { assertAssetFileReady } from './projectAssetReferences';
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
  assertAssetFileReady(project.db, { kind: 'media', id: mediaId }, true);
  const relative = mediaRelpath(desktopSessionFolder(sessionId), media.relpath);
  const absolute = path.resolve(desktopSessionFolder(sessionId), relative);
  const qualified =
    project.db
      .prepare(
        "SELECT 1 FROM project_assets WHERE media_id=? AND media_qualification_status='ready' AND deleted_at IS NULL LIMIT 1",
      )
      .get(mediaId) !== undefined;
  const peaks =
    hasDecoder &&
    media.duration > 0 &&
    (qualified || media.duration > DESKTOP_VAD_MAX_DURATION_SEC) &&
    media.duration <= DESKTOP_PEAK_MAX_DURATION_SEC;
  const token = grantDesktopMedia(sessionId, absolute, peaks ? media.duration : null, mediaId);
  const url = `jieyu-media://local/${token}`;
  return { url: peaks ? markDesktopPeakOverview(url) : url };
}

/** Duplicate recording imports must use the registered identity and its playback hold. */
export function desktopRecordingImportUrl(
  sessionId: string,
  copied: { relpath: string; sha256: string },
): string {
  const project = requireDesktopSession(sessionId);
  const existing = project.db
    .prepare('SELECT id,sha256 FROM media WHERE relpath=?')
    .get(copied.relpath) as { id: string; sha256: string } | undefined;
  if (existing !== undefined) {
    if (existing.sha256 !== copied.sha256) throw new Error('media hash does not match');
    return desktopMediaPlayUrl(sessionId, existing.id).url;
  }
  const folder = desktopSessionFolder(sessionId),
    relative = mediaRelpath(folder, copied.relpath);
  return `jieyu-media://local/${grantDesktopMedia(sessionId, path.resolve(folder, relative))}`;
}
