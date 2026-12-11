import type { DesktopMediaProbe } from '../../desktop/mediaQualification';
import { randomUUID } from 'node:crypto';
import { lstatSync } from 'node:fs';
import path from 'node:path';
import type Database from 'better-sqlite3';
import { hashAssetFile, stageManagedAsset, type StagedAssetFile } from './projectAssetFiles';
import { readAssetMediaContainer } from './projectAssetVideoFormat';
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
  mediaQualification: DesktopMediaProbe | null;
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
  mediaQualification: DesktopMediaProbe | null;
}
const pending = new Map<string, { ownerId: number; controller: AbortController }>();
const candidates = new Map<string, AssetCandidate>();
function assetDuplicates(db: InstanceType<typeof Database>, digest: string): ProjectAssetRow[] {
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
  probe: (file: string, signal: AbortSignal) => Promise<DesktopMediaProbe> = async () => ({
    status: 'unavailable',
  }),
  probeSilentVideo?: (file: string, signal: AbortSignal) => Promise<DesktopMediaProbe>,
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
  const id = randomUUID(),
    controller = new AbortController();
  pending.set(id, { ownerId: scope.ownerId, controller });
  try {
    if (!isCurrent()) throw new Error('asset session expired');
    const mimeType = assetMime(filename);
    let mediaQualification: DesktopMediaProbe | null = null;
    if (mimeType.startsWith('audio/') || mimeType.startsWith('video/')) {
      const file = staged.readPath();
      const vendor = ['video/x-blackmagic-raw', 'video/x-red-r3d'].includes(mimeType);
      const container = vendor ? null : readAssetMediaContainer(file, mimeType);
      mediaQualification =
        container?.hasAudioTrack === false
          ? container.mimeType.startsWith('video/') && probeSilentVideo
            ? await probeSilentVideo(file, controller.signal)
            : { status: 'no-audio' }
          : await probe(file, controller.signal);
    }
    controller.signal.throwIfAborted();
    if (!isCurrent()) throw new Error('asset session expired');
    staged.verify();
    candidates.set(id, {
      scope: { ...scope },
      id,
      filename,
      digest,
      mimeType,
      kind: assetKind(mimeType),
      staged,
      mediaQualification,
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
    mediaQualification: value.mediaQualification,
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
