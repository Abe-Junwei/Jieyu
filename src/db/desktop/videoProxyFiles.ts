import { readFileSync, statSync } from 'node:fs';
import { assetBytesHash, managedAssetPath } from './projectAssetFiles';

export type VideoOriginalProblem = 'missing' | 'damaged';
export type VideoProxyManifest = {
  digest: string;
  duration: number;
  originalProblem?: VideoOriginalProblem;
  selected?: true;
};

type Location = { folder: string; prefix: string };

export function videoProxyPrefix(manuscriptId: string, mediaId: string, originalDigest: string) {
  const key = assetBytesHash(Buffer.from(JSON.stringify([manuscriptId, mediaId, originalDigest])));
  return `media/video-proxy-v1-${key}`;
}

export function parseVideoProxyManifest(text: string): VideoProxyManifest | null {
  try {
    const data = JSON.parse(text) as VideoProxyManifest;
    if (
      typeof data.digest !== 'string' ||
      !/^[a-f0-9]{64}$/.test(data.digest) ||
      !Number.isFinite(data.duration) ||
      data.duration <= 0 ||
      (data.originalProblem !== undefined &&
        data.originalProblem !== 'missing' &&
        data.originalProblem !== 'damaged') ||
      (data.selected !== undefined && data.selected !== true)
    )
      return null;
    return data;
  } catch {
    return null;
  }
}

export function readManifest(source: Location): VideoProxyManifest | null {
  try {
    const file = managedAssetPath(source.folder, source.prefix + '.json');
    if (statSync(file).size > 1024) return null;
    return parseVideoProxyManifest(readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

export const targetOf = (source: { prefix: string }, digest: string) =>
  source.prefix + '-' + digest + '.mp4';

export const markerOf = (source: { prefix: string }) => source.prefix + '.active';

export function proxyIsSelected(source: Location, manifest: VideoProxyManifest): boolean {
  try {
    const marker = managedAssetPath(source.folder, markerOf(source));
    return statSync(marker).size === 64 && readFileSync(marker, 'utf8') === manifest.digest;
  } catch {
    return false;
  }
}
