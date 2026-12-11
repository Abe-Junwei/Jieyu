import type Database from 'better-sqlite3';
import { assertAssetFileReady } from './projectAssetReferences';
import { assertAssetFileDigest, managedAssetPath } from './projectAssetFiles';
import { manuscriptSourceTimes } from './manuscriptSourceTimes';
type Db = InstanceType<typeof Database>;

/** Only the selected record is authoritative; mediaId is a playback projection. */
export function manuscriptSource(db: Db, assetId: string, folder?: string) {
  const source = db
    .prepare(
      `SELECT a.id AS assetId,a.display_name AS displayName,m.id AS mediaId,m.duration,m.sha256,m.relpath,a.metadata_revision AS revision,a.lifecycle_generation AS generation
    FROM project_assets a JOIN media m ON m.id=a.media_id
    WHERE a.id=? AND a.deleted_at IS NULL AND a.media_qualification_status IN ('ready','ready-video-only')
      AND m.deleted_at IS NULL AND m.duration>0`,
    )
    .get(assetId) as
    | {
        assetId: string;
        displayName: string;
        mediaId: string;
        duration: number;
        revision: number;
        generation: number;
        sha256: string;
        relpath: string;
      }
    | undefined;
  if (!source || !Number.isFinite(source.duration))
    throw new Error('transcription asset is unavailable');
  assertAssetFileReady(db, { kind: 'media', id: source.mediaId });
  if (folder !== undefined)
    assertAssetFileDigest(managedAssetPath(folder, source.relpath), source.sha256);
  return source;
}

/** Legacy internal callers may identify a media only when its source record is unambiguous. */
export function resolveManuscriptSource(
  db: Db,
  input: { assetId?: string | null; mediaId?: string | null },
): string | null {
  if (input.assetId !== undefined) {
    if (input.mediaId !== undefined) throw new Error('select one transcription asset');
    if (input.assetId !== null) manuscriptSource(db, input.assetId);
    return input.assetId;
  }
  if (input.mediaId == null) return null;
  const rows = db
    .prepare('SELECT id FROM project_assets WHERE media_id=? AND deleted_at IS NULL')
    .all(input.mediaId) as { id: string }[];
  if (rows.length !== 1) throw new Error('transcription asset selection is ambiguous');
  return manuscriptSource(db, rows[0]!.id).assetId;
}

/** Recoverable time evidence includes soft-deleted layers and both history stacks. */
export function manuscriptSourceLocked(db: Db, id: string): boolean {
  return manuscriptSourceTimes(db, id).locked;
}
