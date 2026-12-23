import { originalNumberKind, type AssetNumberKind } from './projectAssetNumber';
import { hasIdentifierLedger } from './projectIdentifiers';
import type { DesktopMediaProbe } from '../../desktop/mediaQualification';
import { randomUUID } from 'node:crypto';
import { lstatSync } from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import {
  hashAssetFileSync,
  managedAssetPath,
  hashAssetFile,
  stageManagedAsset,
  type StagedAssetFile,
} from './projectAssetFiles';
import { probeAssetMedia, timingForImport } from './projectAssetProbe';
import type { AssetProbe, WebmPreviewProbe } from './projectAssetProbe';
import type { ProjectAssetRow } from './projectAssets';
export interface AssetScope {
  sessionId: string;
  epoch: number;
  ownerId: number;
  folder: string;
}
export interface AssetCandidateView {
  numberKind?: AssetNumberKind;
  candidateId: string;
  filename: string;
  sha256: string;
  byteSize: number;
  kind: 'image' | 'audio' | 'document' | 'other';
  mimeType: string;
  duplicates: ProjectAssetRow[];
  unavailableProofIds?: string[];
  unavailableOriginal?: boolean;
  mediaQualification: DesktopMediaProbe | null;
  previewDurationSec?: number;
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
  '.opus': 'audio/ogg',
  '.wma': 'audio/x-ms-wma',
  '.weba': 'audio/webm',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
  '.avi': 'video/x-msvideo',
  '.wmv': 'video/x-ms-wmv',
  '.mpeg': 'video/mpeg',
  '.mpg': 'video/mpeg',
  '.3gp': 'video/3gpp',
  '.mov': 'video/quicktime',
  '.m4v': 'video/mp4',
  '.braw': 'video/x-blackmagic-raw',
  '.r3d': 'video/x-red-r3d',
  '.pdf': 'application/pdf',
  '.txt': 'text/plain',
};
const MEDIA_EXTENSION_BY_MIME: Record<string, string> = {};
for (const [ext, mime] of Object.entries(ASSET_MIME_BY_EXTENSION)) {
  if (
    (mime.startsWith('audio/') || mime.startsWith('video/')) &&
    !(mime in MEDIA_EXTENSION_BY_MIME)
  )
    MEDIA_EXTENSION_BY_MIME[mime] = ext;
}
export function extensionForMediaMime(mimeType: string): string {
  if (mimeType === 'video/quicktime' || mimeType === 'video/3gpp') return '.mp4';
  return MEDIA_EXTENSION_BY_MIME[mimeType] ?? '.bin';
}
export function qualifiedMediaPath(candidate: AssetCandidate) {
  const original = path.extname(candidate.filename).toLowerCase();
  const extension = ['.mov', '.m4v', '.3gp'].includes(original)
    ? extensionForMediaMime(candidate.mimeType)
    : original;
  return `media/${candidate.digest}${extension}`;
}
export function assetMime(filename: string): string {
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
  previewNumberKind?: AssetNumberKind;
  verifyOriginal(): void;
  scope: AssetScope;
  id: string;
  filename: string;
  digest: string;
  mimeType: string;
  kind: AssetCandidateView['kind'];
  staged: StagedAssetFile;
  mediaQualification: DesktopMediaProbe | null;
  previewDurationSec?: number;
}
const pending = new Map<string, { ownerId: number; controller: AbortController }>();
const candidates = new Map<string, AssetCandidate>();
export function assetDuplicates(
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
  probe: AssetProbe = async () => ({
    status: 'unavailable',
  }),
  probeSilentVideo?: AssetProbe,
  probeWebm?: WebmPreviewProbe,
): Promise<string> {
  const info = lstatSync(source);
  if (!info.isFile() || info.isSymbolicLink()) throw new Error('asset source is invalid');
  // Keep the source identity in the main process only. A proof requires fresh
  // confirmation if the selected local file changes before profile save.
  const verifyOriginal = () => {
    const now = lstatSync(source);
    if (
      !now.isFile() ||
      now.dev !== info.dev ||
      now.ino !== info.ino ||
      now.ctimeMs !== info.ctimeMs ||
      now.mtimeMs !== info.mtimeMs ||
      now.size !== info.size
    )
      throw Error('selected file changed');
  };
  const filename = path.basename(source),
    digest = await hashAssetFile(source);
  if (!isCurrent()) throw new Error('asset session expired');
  const staged = await stageManagedAsset(
    scope.folder,
    `attachments/objects/${digest}`,
    source,
    digest,
  );
  const id = randomUUID(),
    controller = new AbortController();
  pending.set(id, { ownerId: scope.ownerId, controller });
  try {
    if (!isCurrent()) throw new Error('asset session expired');
    const mimeType = assetMime(filename);
    const timing =
      mimeType.startsWith('audio/') || mimeType.startsWith('video/')
        ? await probeAssetMedia(
            staged.readPath(),
            mimeType,
            controller.signal,
            probe,
            probeSilentVideo,
            probeWebm,
          )
        : { mediaQualification: null };
    controller.signal.throwIfAborted();
    if (!isCurrent()) throw new Error('asset session expired');
    staged.verify();
    candidates.set(id, {
      verifyOriginal,
      scope: { ...scope },
      id,
      filename,
      digest,
      mimeType,
      kind: assetKind(mimeType),
      staged,
      ...timing,
    });
    return id;
  } catch (error) {
    staged.discard();
    throw error;
  } finally {
    pending.delete(id);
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
export function existingOriginal(db: InstanceType<typeof Database>, sha256: string) {
  return (
    db
      .prepare(
        `SELECT 1 FROM attachment_files WHERE sha256=@sha256
 UNION ALL SELECT 1 FROM media WHERE sha256=@sha256
 UNION ALL SELECT 1 FROM project_source_files WHERE sha256=@sha256 LIMIT 1`,
      )
      .get({ sha256 }) !== undefined
  );
}

// A deleted or unresolved copy can be handled from project assets, but it
// cannot be silently revived, replaced or imported again from a profile.
function unavailableForProof(
  db: InstanceType<typeof Database>,
  scope: AssetScope,
  digest: string,
  duplicates: ProjectAssetRow[],
) {
  const paths = new Map<string, boolean>();
  const read = db.prepare(`SELECT COALESCE(m.relpath,f.relpath,s.relpath) AS path
 FROM project_assets a LEFT JOIN media m ON a.media_id=m.id LEFT JOIN attachment_files f ON a.file_id=f.id
 LEFT JOIN project_source_files s ON a.source_file_id=s.id
 WHERE a.id=? AND m.deleted_at IS NULL AND (m.id IS NOT NULL OR f.state='ready' OR s.state='ready')
 AND NOT EXISTS (SELECT 1 FROM media_cleanups WHERE media_id=m.id AND state IN ('intent','unknown'))`);
  return duplicates
    .filter(({ id }) => {
      const file = read.get(id) as { path: string } | undefined;
      if (!file) return true;
      if (!paths.has(file.path)) {
        try {
          paths.set(
            file.path,
            hashAssetFileSync(managedAssetPath(scope.folder, file.path)) === digest,
          );
        } catch {
          paths.set(file.path, false);
        }
      }
      return paths.get(file.path) !== true;
    })
    .map((a) => a.id);
}

export function describeAssetCandidate(
  db: InstanceType<typeof Database>,
  scope: AssetScope,
  id: string,
): AssetCandidateView {
  const value = requireAssetCandidate(scope, id);
  if (hasIdentifierLedger(db))
    value.previewNumberKind = originalNumberKind(value.staged.readPath(), value.mimeType);
  else value.staged.verify();
  const duplicates = assetDuplicates(db, value.digest);
  const unavailableProofIds = unavailableForProof(db, scope, value.digest, duplicates);
  const unavailableOriginal =
    duplicates.length === unavailableProofIds.length && existingOriginal(db, value.digest);
  return {
    ...(value.previewNumberKind !== undefined ? { numberKind: value.previewNumberKind } : {}),
    candidateId: id,
    filename: value.filename,
    sha256: value.digest,
    byteSize: value.staged.byteSize,
    kind: value.kind,
    mimeType: value.mimeType,
    duplicates,
    ...(unavailableOriginal ? { unavailableOriginal } : {}),
    ...(unavailableProofIds.length > 0 ? { unavailableProofIds } : {}),
    ...timingForImport(db, value),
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
  for (const value of pending.values())
    if (ownerId === undefined || value.ownerId === ownerId) value.controller.abort();
  for (const [id, value] of candidates)
    if (ownerId === undefined || value.scope.ownerId === ownerId) {
      value.staged.discard();
      candidates.delete(id);
    }
}
