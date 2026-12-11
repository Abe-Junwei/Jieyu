import { readFileSync, statSync } from 'node:fs';
import { assetBytesHash, managedAssetPath } from './projectAssetFiles';
import {
  markerOf,
  parseVideoProxyManifest,
  proxyIsSelected,
  readManifest,
  targetOf,
  videoProxyPrefix,
  type VideoOriginalProblem,
  type VideoProxyManifest,
} from './videoProxyFiles';

type Tables = Record<string, Record<string, unknown>[]>;
const ARCHIVE_PREFIX = 'video-proxies/';
export const isArchivedVideoProxy = (name: string) => name.startsWith(ARCHIVE_PREFIX);

function bindings(tables: Tables) {
  const assets = new Map((tables.project_assets ?? []).map((row) => [row.id, row.media_id]));
  const media = new Map((tables.media ?? []).map((row) => [row.id, row.sha256]));
  const result: { mediaId: string; prefix: string }[] = [];
  for (const manuscript of tables.manuscripts ?? []) {
    const mediaId = assets.get(manuscript.asset_id);
    const digest = media.get(mediaId);
    if (
      typeof manuscript.id === 'string' &&
      typeof mediaId === 'string' &&
      typeof digest === 'string' &&
      /^[a-f0-9]{64}$/.test(digest)
    )
      result.push({ mediaId, prefix: videoProxyPrefix(manuscript.id, mediaId, digest) });
  }
  return result;
}

const entry = (relpath: string) => ARCHIVE_PREFIX + relpath.slice('media/'.length);

export function readBackupVideoProxies(
  tables: Tables,
  folder: string,
  unavailable: Map<string, VideoOriginalProblem>,
  maxBytes: number,
): Map<string, Uint8Array> {
  const entries = new Map<string, Uint8Array>();
  const represented = new Set<string>();
  let remaining = maxBytes;
  for (const { mediaId, prefix } of bindings(tables)) {
    const problem = unavailable.get(mediaId);
    if (problem === undefined) continue;
    const source = { folder, prefix };
    const manifest = readManifest(source);
    if (!manifest) continue;
    const name = targetOf(source, manifest.digest);
    const file = managedAssetPath(folder, name);
    let bytes: Uint8Array;
    try {
      if (statSync(file).size > remaining) throw new Error('desktop package is too large');
      bytes = readFileSync(file);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue;
      throw error;
    }
    if (assetBytesHash(bytes) !== manifest.digest) continue;
    const saved: VideoProxyManifest = {
      digest: manifest.digest,
      duration: manifest.duration,
      originalProblem: problem === 'missing' ? (manifest.originalProblem ?? problem) : problem,
      ...(proxyIsSelected(source, manifest) ? { selected: true } : {}),
    };
    const metadata = Buffer.from(JSON.stringify(saved));
    remaining -= metadata.byteLength + bytes.byteLength;
    if (remaining < 0) throw new Error('desktop package is too large');
    entries.set(entry(name), bytes);
    entries.set(entry(prefix + '.json'), metadata);
    represented.add(mediaId);
  }
  for (const [id, problem] of unavailable) {
    if (!represented.has(id))
      throw new Error(
        problem === 'missing' ? 'media file is missing' : 'media hash does not match',
      );
  }
  return entries;
}

export function restoreBackupVideoProxies(
  tables: Tables,
  originals: ReadonlyMap<string, Uint8Array>,
  entries: ReadonlyMap<string, Uint8Array>,
): { files: Map<string, Uint8Array>; recovered: Set<string> } {
  const files = new Map<string, Uint8Array>();
  const recovered = new Set<string>();
  let matched = 0;
  for (const { mediaId, prefix } of bindings(tables)) {
    const metadata = entries.get(entry(prefix + '.json'));
    if (metadata === undefined) continue;
    const manifest =
      metadata.byteLength <= 1024
        ? parseVideoProxyManifest(Buffer.from(metadata).toString('utf8'))
        : null;
    if (manifest?.originalProblem === undefined || originals.has(mediaId))
      throw new Error('desktop package is unreadable');
    const source = { prefix };
    const name = targetOf(source, manifest.digest);
    const bytes = entries.get(entry(name));
    if (bytes === undefined || assetBytesHash(bytes) !== manifest.digest)
      throw new Error('video proxy hash does not match');
    files.set(name, bytes);
    files.set(prefix + '.json', metadata);
    if (manifest.selected) files.set(markerOf(source), Buffer.from(manifest.digest));
    matched += 2;
    recovered.add(mediaId);
  }
  if (matched !== entries.size) throw new Error('desktop package is unreadable');
  return { files, recovered };
}
