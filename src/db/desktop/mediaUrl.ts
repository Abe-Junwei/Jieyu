import { rejectDisabledSourceEdit } from './sourceAlignmentGuard';
import { assertAssetFileReady } from './projectAssetReferences';
import {
  DESKTOP_PEAK_MAX_DURATION_SEC,
  markDesktopPeakOverview,
} from '../../utils/desktopWaveform';
import { DESKTOP_VAD_MAX_DURATION_SEC } from '../../services/vad/VadMediaBackend';
import path from 'node:path';
import { grantDesktopMedia } from '../../desktop/skeleton/desktopMediaGrant';
import { getMedia, mediaRelpath, playableRecording } from './media';
import { desktopSessionFolder, requireDesktopSession } from './projectSession';

export function desktopMediaPlayUrl(
  sessionId: string,
  mediaId: string,
  hasDecoder = false,
  manuscriptId?: string,
): { url: string } {
  const project = requireDesktopSession(sessionId);
  const pending = project.db
    .prepare(
      `SELECT m.id FROM manuscripts m JOIN manuscript_source_alignments a ON a.manuscript_id=m.id
     WHERE (SELECT media_id FROM project_assets WHERE id=m.asset_id)=?`,
    )
    .all(mediaId) as { id: string }[];
  if (manuscriptId !== undefined) {
    const source = project.db
      .prepare(
        'SELECT a.media_id AS mediaId FROM manuscripts m JOIN project_assets a ON a.id=m.asset_id WHERE m.id=?',
      )
      .get(manuscriptId) as { mediaId: string } | undefined;
    if (source?.mediaId !== mediaId) throw new Error('media manuscript does not match');
    rejectDisabledSourceEdit(project.db, manuscriptId);
  } else {
    for (const row of pending) rejectDisabledSourceEdit(project.db, row.id);
  }
  const media = getMedia(project.db, mediaId);
  if (!media) throw new Error('media file is missing');
  if (
    project.db.prepare(`SELECT 1 FROM media WHERE id=? AND ${playableRecording}`).get(mediaId) ===
    undefined
  )
    throw new Error('media is unavailable');
  assertAssetFileReady(project.db, { kind: 'media', id: mediaId }, true);
  const relative = mediaRelpath(desktopSessionFolder(sessionId), media.relpath);
  const absolute = path.resolve(desktopSessionFolder(sessionId), relative);
  const videoOnly =
    project.db
      .prepare(
        "SELECT 1 FROM project_assets WHERE media_id=? AND media_qualification_status='ready-video-only' LIMIT 1",
      )
      .get(mediaId) !== undefined;
  const qualified =
    project.db
      .prepare(
        "SELECT 1 FROM project_assets WHERE media_id=? AND media_qualification_status='ready' AND deleted_at IS NULL LIMIT 1",
      )
      .get(mediaId) !== undefined;
  const peaks =
    !videoOnly &&
    hasDecoder &&
    media.duration > 0 &&
    (qualified || media.duration > DESKTOP_VAD_MAX_DURATION_SEC) &&
    media.duration <= DESKTOP_PEAK_MAX_DURATION_SEC;
  const token = grantDesktopMedia(sessionId, absolute, peaks ? media.duration : null, mediaId);
  const url = `jieyu-media://local/${token}`;
  if (!peaks) return { url };
  const overview = new URL(markDesktopPeakOverview(url));
  if (/\.(wav|flac|mp3|m4a|aac|ogg|opus)$/i.test(relative))
    overview.searchParams.set('overview-duration', String(media.duration));
  return { url: overview.href };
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
