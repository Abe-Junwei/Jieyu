import { basename } from 'node:path';
import { closeSync, lstatSync, openSync, readSync } from 'node:fs';
import { readAssetSensitivity, type AssetSensitivity } from './projectAssetSensitivity';
import type Database from 'better-sqlite3';
import {
  assetFileOf,
  getProjectAsset,
  listProjectAssets,
  type ProjectAssetRow,
  type ProjectAssetLinkRow,
} from './projectAssets';
import { readAssetMediaContainer } from './projectAssetVideoFormat';
import { assetMime } from './projectAssetCandidates';
import { getManuscript } from './manuscripts';
import {
  assetFileStamp,
  hashAssetFile,
  managedAssetPath,
  withAssetFileDigests,
} from './projectAssetFiles';
import { holdAssetFile, type AssetFile } from './projectAssetReferences';
type Sqlite = InstanceType<typeof Database>;
export interface AssetContentInfo {
  declaredMimeType?: string;
  assetId: string;
  status: 'ready' | 'missing' | 'corrupt' | 'unsafe' | 'unresolved';
  kind: 'image' | 'audio' | 'document' | 'other';
  mimeType: string;
  byteSize: number | null;
  durationSec: number | null;
  dimensions: null;
  previewKind: 'image' | 'audio' | 'video' | null;
}
export interface AssetContentFile {
  file: AssetFile;
  filename?: string;
  relpath: string;
  sha256: string;
  mimeType: string;
  kind: AssetContentInfo['kind'];
  durationSec: number | null;
  ready: boolean;
}
export function assetContentFile(db: Sqlite, assetId: string): AssetContentFile {
  const file = assetFileOf(getProjectAsset(db, assetId).asset);
  if (file.kind === 'media') {
    const row = db
      .prepare(
        `SELECT relpath,filename,sha256,duration,deleted_at,EXISTS(SELECT 1 FROM media_cleanups WHERE media_id=? AND state IN ('intent','unknown')) AS unresolved FROM media WHERE id=?`,
      )
      .get(file.id, file.id) as
      | {
          relpath: string;
          filename: string;
          sha256: string;
          duration: number;
          deleted_at: string | null;
          unresolved: number;
        }
      | undefined;
    if (!row) throw new Error('asset file is missing');
    return {
      file,
      relpath: row.relpath,
      filename: basename(row.filename),
      sha256: row.sha256,
      mimeType: /\.(mov|braw|r3d)$/i.test(row.filename)
        ? assetMime(row.filename)
        : 'application/octet-stream',
      kind: 'audio',
      durationSec: row.duration > 0 ? row.duration : null,
      ready: row.unresolved === 0 && row.deleted_at === null,
    };
  }
  const table = file.kind === 'source' ? 'project_source_files' : 'attachment_files';
  const row = db
    .prepare(
      `SELECT relpath,sha256,mime_type,state${file.kind === 'attachment' ? ',kind' : ''} FROM ${table} WHERE id=?`,
    )
    .get(file.id) as
    | {
        relpath: string;
        sha256: string;
        mime_type: string;
        state: string;
        kind?: AssetContentInfo['kind'];
      }
    | undefined;
  if (!row) throw new Error('asset file is missing');
  return {
    file,
    relpath: row.relpath,
    sha256: row.sha256,
    mimeType: row.mime_type,
    kind: row.kind ?? 'document',
    durationSec: null,
    ready: row.state === 'ready',
  };
}
/** Only recognized raster and media signatures can receive a serving capability. */
export function previewFormat(
  source: string | Uint8Array,
  hint: string,
): {
  previewKind: 'image' | 'audio' | 'video' | null;
  mimeType: string | null;
} {
  const bytes = Buffer.alloc(16);
  if (typeof source === 'string') {
    const fd = openSync(source, 'r');
    try {
      readSync(fd, bytes, 0, bytes.length, 0);
    } finally {
      closeSync(fd);
    }
  } else bytes.set(source.subarray(0, bytes.length));
  const ascii = bytes.toString('ascii');
  let mimeType: string | null = null;
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
    mimeType = 'image/png';
  else if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) mimeType = 'image/jpeg';
  else if (ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a')) mimeType = 'image/gif';
  else if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WEBP') mimeType = 'image/webp';
  else if (ascii.startsWith('RIFF') && ascii.slice(8, 12) === 'WAVE') mimeType = 'audio/wav';
  else if (ascii.startsWith('fLaC')) mimeType = 'audio/flac';
  else if (ascii.startsWith('OggS')) mimeType = 'audio/ogg';
  else if (ascii.startsWith('ID3') || (bytes[0] === 255 && ((bytes[1] ?? 0) & 0xe0) === 0xe0))
    mimeType = 'audio/mpeg';
  else if (ascii.startsWith('FORM') && ['AIFF', 'AIFC'].includes(ascii.slice(8, 12)))
    mimeType = 'audio/aiff';
  else mimeType = readAssetMediaContainer(source, hint)?.mimeType ?? null;
  return {
    mimeType,
    previewKind:
      mimeType !== null && mimeType.startsWith('image/')
        ? 'image'
        : mimeType !== null && mimeType.startsWith('video/')
          ? 'video'
          : mimeType !== null
            ? 'audio'
            : null,
  };
}
function failureStatus(error: unknown): 'missing' | 'unsafe' {
  return error !== null && typeof error === 'object' && 'code' in error && error.code === 'ENOENT'
    ? 'missing'
    : 'unsafe';
}
export async function inspectAssetContent(
  db: Sqlite,
  folder: string,
  assetId: string,
  isCurrent: () => boolean,
): Promise<AssetContentInfo> {
  const descriptor = assetContentFile(db, assetId),
    release = holdAssetFile(db, descriptor.file);
  const info: AssetContentInfo = {
    assetId,
    status: 'unresolved',
    kind: descriptor.kind,
    mimeType: descriptor.mimeType,
    byteSize: null,
    durationSec: descriptor.durationSec,
    dimensions: null,
    previewKind: null,
  };
  try {
    if (!descriptor.ready) return info;
    let absolute: string;
    try {
      absolute = managedAssetPath(folder, descriptor.relpath);
    } catch (error) {
      return { ...info, status: failureStatus(error) };
    }
    let stamp: string;
    try {
      stamp = assetFileStamp(absolute);
    } catch (error) {
      return {
        ...info,
        status: failureStatus(error),
      };
    }
    let digest: string;
    try {
      digest = await hashAssetFile(absolute);
    } catch (error) {
      if (!isCurrent()) throw new Error('asset session expired');
      return {
        ...info,
        status: failureStatus(error),
      };
    }
    if (!isCurrent()) throw new Error('asset session expired');
    if (!assetContentFile(db, assetId).ready) return info;
    try {
      if (managedAssetPath(folder, descriptor.relpath) !== absolute)
        return { ...info, status: 'unsafe' };
      if (assetFileStamp(absolute) !== stamp) return { ...info, status: 'corrupt' };
    } catch (error) {
      return { ...info, status: failureStatus(error) };
    }
    const byteSize = Number(lstatSync(absolute).size);
    if (digest !== descriptor.sha256) return { ...info, status: 'corrupt', byteSize };
    const format = previewFormat(absolute, descriptor.mimeType);
    return {
      ...info,
      status: 'ready',
      byteSize,
      previewKind: format.previewKind,
      mimeType: format.mimeType ?? info.mimeType,
      ...(format.mimeType != null && format.mimeType !== info.mimeType
        ? { declaredMimeType: info.mimeType }
        : {}),
    };
  } finally {
    release();
  }
}

// Read-only enrichment: derived sensitivity never belongs in undo or edit receipts.
export function readProjectAssetDetails(db: Sqlite, assetId: string) {
  return db.transaction(() => {
    const snapshot = getProjectAsset(db, assetId);
    const sensitivity = readAssetSensitivity(db, assetId).get(assetId);
    return sensitivity ? { ...snapshot, sensitivity } : snapshot;
  })();
}

export interface AssetCatalogItem {
  sensitivity?: AssetSensitivity;
  asset: ProjectAssetRow;
  content: {
    status: 'present' | 'missing' | 'unsafe' | 'unresolved';
    filename?: string;
    kind: AssetContentInfo['kind'];
    mimeType: string;
    byteSize: number | null;
    durationSec: number | null;
    hasAudioTrack?: boolean;
    /** Stored media digest for candidate filtering; opening and committing verify actual bytes. */
    sha256?: string;
  };
}
/** Listing checks file presence only; opening a preview verifies the full digest. */
export function readAssetCatalog(
  db: Sqlite,
  folder: string,
  input: { query: string; deleted: boolean; assetId?: string },
): AssetCatalogItem[] {
  const categories = readAssetSensitivity(db, input.assetId);
  if (input.assetId !== undefined) {
    if (input.query !== '' || input.deleted) throw new Error('asset lookup cannot combine filters');
    const asset = getProjectAsset(db, input.assetId).asset;
    return asset.deleted_at === null ? [readAssetCatalogItem(db, folder, asset, categories)] : [];
  }
  return listProjectAssets(db, input).map((asset) =>
    readAssetCatalogItem(db, folder, asset, categories),
  );
}
function readAssetCatalogItem(
  db: Sqlite,
  folder: string,
  asset: ProjectAssetRow,
  categories: Map<string, AssetSensitivity>,
): AssetCatalogItem {
  const file = assetContentFile(db, asset.id);
  const content: AssetCatalogItem['content'] = {
    status: 'unresolved',
    ...(file.filename !== undefined ? { filename: file.filename } : {}),
    kind: file.kind,
    mimeType: file.mimeType,
    byteSize: null,
    durationSec: file.durationSec,
    ...(file.file.kind === 'media' ? { sha256: file.sha256 } : {}),
  };
  if (file.ready) {
    try {
      const absolute = managedAssetPath(folder, file.relpath);
      assetFileStamp(absolute);
      content.byteSize = lstatSync(absolute).size;
      content.status = 'present';
      if (
        file.mimeType.startsWith('video/') ||
        file.mimeType === 'audio/webm' ||
        file.mimeType === 'audio/mp4' ||
        (file.file.kind === 'media' && /\.(mp4|m4a|mov|m4v|webm|weba)$/i.test(file.relpath))
      ) {
        const container = readAssetMediaContainer(absolute, file.mimeType);
        if (container) Object.assign(content, container);
      }
    } catch (error) {
      content.status = failureStatus(error);
    }
  }
  const sensitivity = categories.get(asset.id);
  return { asset, content, ...(sensitivity && { sensitivity }) };
}

export function readManuscriptAttachments(db: Sqlite, folder: string, manuscriptId: string) {
  const manuscript = getManuscript(db, manuscriptId);
  if (!manuscript || manuscript.deletedAt !== null) throw new Error('manuscript unavailable');
  const links = db
    .prepare('SELECT * FROM project_asset_links WHERE manuscript_id=? ORDER BY created_at,id')
    .all(manuscriptId) as ProjectAssetLinkRow[];
  const categories = readAssetSensitivity(db);
  return {
    manuscript: { id: manuscript.id, title: manuscript.title },
    entries: links.map((link) => ({
      link,
      item: readAssetCatalogItem(db, folder, getProjectAsset(db, link.asset_id).asset, categories),
    })),
  };
}

export { assetFileStamp } from './projectAssetFiles';

/** Verify once per physical file, then recheck identities without awaiting inside the write transaction. */
export async function withVerifiedAssetContents<T>(
  db: Sqlite,
  folder: string,
  assetIds: readonly string[],
  isCurrent: () => boolean,
  run: () => T,
  registrations: readonly Pick<import('./media').Media, 'id' | 'relpath' | 'sha256'>[] = [],
  proofs: readonly (import('./projectAssetReferences').AssetFile & {
    relpath: string;
    sha256: string;
  })[] = [],
): Promise<T> {
  const facts = new Map<string, { stamp: string; digest: string }>();
  const releases: (() => void)[] = [];
  const descriptors = [...new Set(assetIds)].map((id) => ({ id, file: assetContentFile(db, id) }));
  try {
    const files = descriptors.map(({ file }) => file);
    for (const file of [
      ...files,
      ...proofs.map(({ kind, id, relpath, sha256 }) => ({ relpath, sha256, file: { kind, id } })),
      ...registrations.map((media) => ({
        ...media,
        file: { kind: 'media' as const, id: media.id },
      })),
    ]) {
      if (!isCurrent()) throw new Error('asset session expired');
      const absolute = managedAssetPath(folder, file.relpath);
      const verified = facts.get(absolute);
      if (verified !== undefined) {
        if (verified.digest !== file.sha256 || assetFileStamp(absolute) !== verified.stamp)
          throw new Error('asset content is corrupt');
        continue;
      }
      releases.push(holdAssetFile(db, file.file));
      const stamp = assetFileStamp(absolute);
      const digest = await hashAssetFile(absolute);
      if (!isCurrent()) throw new Error('asset session expired');
      if (
        managedAssetPath(folder, file.relpath) !== absolute ||
        assetFileStamp(absolute) !== stamp ||
        digest !== file.sha256
      )
        throw new Error('asset content is corrupt');
      facts.set(absolute, { stamp, digest });
    }
    if (!isCurrent()) throw new Error('asset session expired');
    for (const { id, file } of descriptors)
      if (JSON.stringify(assetContentFile(db, id)) !== JSON.stringify(file))
        throw new Error('asset content verification is stale');
    // No awaits remain. A synchronous jump can now unregister a medium it
    // just detached from a profile. Keep leases owned by other callers intact.
    if (proofs.length > 0) for (const release of releases.splice(0).reverse()) release();
    return withAssetFileDigests(facts, run);
  } finally {
    for (const release of releases.reverse()) release();
  }
}
