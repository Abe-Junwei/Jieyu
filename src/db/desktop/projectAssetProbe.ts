import type Database from 'better-sqlite3';
import { assetPreviewDuration, type DesktopMediaProbe } from '../../desktop/mediaQualification';
import { managedAssetPath } from './projectAssetFiles';
import type { AssetCandidate } from './projectAssetCandidates';
import { readAssetMediaContainer } from './projectAssetVideoFormat';

export type AssetProbe = (file: string, signal: AbortSignal) => Promise<DesktopMediaProbe>;
export type WebmPreviewProbe = (
  file: string,
  signal: AbortSignal,
  video: boolean,
) => Promise<number | null>;

export async function probeAssetMedia(
  file: string,
  mimeType: string,
  signal: AbortSignal,
  probe: AssetProbe,
  silent?: AssetProbe,
  preview?: WebmPreviewProbe,
) {
  const container = readAssetMediaContainer(file, mimeType);
  const mediaQualification: DesktopMediaProbe =
    container?.hasAudioTrack === false
      ? container.mimeType.startsWith('video/') && silent
        ? await silent(file, signal)
        : { status: 'no-audio' }
      : await probe(file, signal);
  signal.throwIfAborted();
  // A playable WebM may have a clock even when it is unavailable as a transcription source.
  // Only the main process can measure staged bytes. The renderer never supplies a duration.
  if (
    preview &&
    container?.hasAudioTrack === true &&
    (container.mimeType === 'audio/webm' || container.mimeType === 'video/webm') &&
    !('durationSec' in mediaQualification)
  ) {
    const seconds = await preview(file, signal, container.mimeType === 'video/webm');
    if (
      seconds !== null &&
      Number.isFinite(seconds) &&
      seconds > 0 &&
      seconds * 1000 <= Number.MAX_SAFE_INTEGER
    )
      return { mediaQualification, previewDurationSec: seconds };
  }
  return { mediaQualification };
}

export function existingTimedMedia(db: InstanceType<typeof Database>, digest: string) {
  return db
    .prepare(
      'SELECT id,relpath,duration FROM media WHERE sha256=? AND deleted_at IS NULL ORDER BY id LIMIT 1',
    )
    .get(digest) as { id: string; relpath: string; duration: number } | undefined;
}

// A preview clock can only be saved on a media registration. The asset picker has
// no custom field editor, so retain the ordinary attachment path when required.
export function timingForImport(db: InstanceType<typeof Database>, candidate: AssetCandidate) {
  const { mediaQualification, previewDurationSec } = candidate;
  if (assetPreviewDuration(candidate) === undefined) return { mediaQualification };
  const existing = existingTimedMedia(db, candidate.digest);
  if (existing) {
    if (previewDurationSec === undefined) return { mediaQualification };
    // A legacy recording can have a valid playback path outside the set of
    // paths approved for managed assets. Never broaden that set for a proof.
    try {
      managedAssetPath(candidate.scope.folder, existing.relpath);
    } catch {
      return { mediaQualification };
    }
    if (!(existing.duration > 0)) return { mediaQualification };
  } else if (
    db
      .prepare(
        "SELECT 1 FROM custom_field_definitions WHERE target_type='media' AND required=1 LIMIT 1",
      )
      .get() !== undefined
  ) {
    // A ready qualification requires a media row. Hide its clock in the picker
    // as well, so a whole-file attachment cannot acquire an invalid time range.
    return {
      mediaQualification:
        mediaQualification && 'durationSec' in mediaQualification ? null : mediaQualification,
    };
  }
  return previewDurationSec === undefined
    ? { mediaQualification }
    : { mediaQualification, previewDurationSec };
}
