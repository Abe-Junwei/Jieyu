import { randomUUID } from 'node:crypto';
import { lstatSync } from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { hashAssetFile, stageManagedAsset, type StagedAssetFile } from './projectAssetFiles';
import type { ProjectAssetRow } from './projectAssets';
export interface AssetScope {
  sessionId: string;
  epoch: number;
  ownerId: number;
  folder: string;
}
export interface AssetCandidateView {
  candidateId: string;
  filename: string;
  sha256: string;
  byteSize: number;
  kind: 'image' | 'audio' | 'document' | 'other';
  mimeType: string;
  duplicates: ProjectAssetRow[];
}
const ASSET_MIME_BY_EXTENSION: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.flac': 'audio/flac',
  '.ogg': 'audio/ogg',
  '.aiff': 'audio/aiff',
  '.aif': 'audio/aiff',
  '.caf': 'audio/x-caf',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
};
function assetMime(filename: string): string {
  return (
    ASSET_MIME_BY_EXTENSION[path.extname(filename).toLowerCase()] ?? 'application/octet-stream'
  );
}
function assetKind(mime: string): AssetCandidateView['kind'] {
  return mime.startsWith('image/')
    ? 'image'
    : mime.startsWith('audio/')
      ? 'audio'
      : mime === 'application/pdf' || mime === 'text/plain'
        ? 'document'
        : 'other';
}
export interface AssetCandidate {
  scope: AssetScope;
  id: string;
  filename: string;
  digest: string;
  mimeType: string;
  kind: AssetCandidateView['kind'];
  staged: StagedAssetFile;
}
const candidates = new Map<string, AssetCandidate>();
function assetDuplicates(
  db: InstanceType<typeof Database>,
  digest: string,
): ProjectAssetRow[] {
  return db
    .prepare(
      `SELECT a.* FROM project_assets a LEFT JOIN media m ON m.id=a.media_id
    LEFT JOIN attachment_files f ON f.id=a.file_id LEFT JOIN project_source_files s ON s.id=a.source_file_id
    WHERE a.deleted_at IS NULL AND (m.sha256=? OR f.sha256=? OR s.sha256=?) ORDER BY a.id`,
    )
    .all(digest, digest, digest) as ProjectAssetRow[];
}
export async function prepareAssetCandidate(
  scope: AssetScope,
  source: string,
  isCurrent: () => boolean,
): Promise<string> {
  const info = lstatSync(source);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error('asset source is invalid');
  const filename = path.basename(source),
    digest = await hashAssetFile(source);
  if (!isCurrent()) throw new Error('asset session expired');
  const staged = await stageManagedAsset(
    scope.folder,
    `attachments/objects/${digest}`,
    source,
    digest,
  );
  try {
    if (!isCurrent()) throw new Error('asset session expired');
    const id = randomUUID(),
      mimeType = assetMime(filename);
    candidates.set(id, {
      scope: { ...scope },
      id,
      filename,
      digest,
      mimeType,
      kind: assetKind(mimeType),
      staged,
    });
    return id;
  } catch (error) {
    staged.discard();
    throw error;
  }
}
export function requireAssetCandidate(scope: AssetScope, id: string): AssetCandidate {
  const value = candidates.get(id);
  if (
    !value ||
    value.scope.sessionId !== scope.sessionId ||
    value.scope.epoch !== scope.epoch ||
    value.scope.ownerId !== scope.ownerId ||
    value.scope.folder !== scope.folder
  )
    throw new Error('asset candidate expired');
  return value;
}
export function describeAssetCandidate(
  db: InstanceType<typeof Database>,
  scope: AssetScope,
  id: string,
): AssetCandidateView {
  const value = requireAssetCandidate(scope, id);
  value.staged.verify();
  return {
    candidateId: id,
    filename: value.filename,
    sha256: value.digest,
    byteSize: value.staged.byteSize,
    kind: value.kind,
    mimeType: value.mimeType,
    duplicates: assetDuplicates(db, value.digest),
  };
}
export function cancelAssetCandidate(scope: AssetScope, id: string): { cancelled: true } {
  if (candidates.has(id)) {
    const value = requireAssetCandidate(scope, id);
    value.staged.discard();
    candidates.delete(id);
  }
  return { cancelled: true };
}
export function resetAssetCandidates(ownerId?: number): void {
  for (const [id, value] of candidates)
    if (ownerId === undefined || value.scope.ownerId === ownerId) {
      value.staged.discard();
      candidates.delete(id);
    }
}
