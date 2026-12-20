import { lstatSync, realpathSync } from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { createMedia, mediaRelpath, playableRecording } from './media';
import { existingTimedMedia } from './projectAssetProbe';
import { registration } from './mediaRegistrationHistory';
import { qualifiedMediaPath, type AssetScope, type AssetCandidate } from './projectAssetCandidates';
import { hashAssetFileSync, managedAssetPath } from './projectAssetFiles';
import { assertAssetFileReady, type AssetFile } from './projectAssetReferences';
import { registerProjectAsset } from './projectAssets';

type Sqlite = InstanceType<typeof Database>;
function fileRow(db: Sqlite, file: AssetFile): { sha256: string; relpath: string } {
  const table = { attachment: 'attachment_files', media: 'media', source: 'project_source_files' }[
    file.kind
  ];
  const row = db.prepare(`SELECT sha256,relpath FROM ${table} WHERE id=?`).get(file.id) as
    { sha256: string; relpath: string } | undefined;
  if (!row) throw new Error('asset file is missing');
  return row;
}
export function verifyFile(db: Sqlite, folder: string, file: AssetFile, digest: string): void {
  assertAssetFileReady(db, file);
  const row = fileRow(db, file);
  if (row.sha256 !== digest) throw new Error('asset content differs from candidate');
  let absolute: string;
  if (file.kind === 'media') {
    if (mediaRelpath(folder, row.relpath) !== row.relpath)
      throw new Error('media path escapes the project folder');
    absolute = path.join(realpathSync(folder), row.relpath);
    const stat = lstatSync(absolute);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.nlink !== 1)
      throw new Error('media path escapes the project folder');
  } else absolute = managedAssetPath(folder, row.relpath);
  if (hashAssetFileSync(absolute) !== digest) throw new Error('asset file is corrupt');
}
export function existingFile(db: Sqlite, digest: string): AssetFile | undefined {
  return db
    .prepare(
      `SELECT id,'attachment' AS kind FROM attachment_files WHERE sha256=?
    UNION ALL SELECT id,'media' AS kind FROM media WHERE sha256=? AND deleted_at IS NULL AND ${playableRecording}
    UNION ALL SELECT id,'source' AS kind FROM project_source_files WHERE sha256=? LIMIT 1`,
    )
    .get(digest, digest, digest) as AssetFile | undefined;
}
export function importTimedMedia(
  db: Sqlite,
  scope: AssetScope,
  candidate: AssetCandidate,
  duration: number,
) {
  const existing = existingTimedMedia(db, candidate.digest);
  if (existing) {
    verifyFile(db, scope.folder, { kind: 'media', id: existing.id }, candidate.digest);
    return {
      assetId: registerProjectAsset(db, { kind: 'media', id: existing.id }, candidate.filename),
      saved: undefined,
    };
  }
  const relpath = qualifiedMediaPath(candidate);
  candidate.staged.reconnect(relpath);
  const media = createMedia(db, scope.folder, {
    relpath,
    sha256: candidate.digest,
    filename: candidate.filename,
    duration,
  });
  const asset = db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(media.id) as {
    id: string;
  };
  return {
    assetId: asset.id,
    saved: candidate.previewDurationSec === undefined ? undefined : registration(db, media.id),
  };
}
