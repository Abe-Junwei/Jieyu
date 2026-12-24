import type { DesktopVideoProxyState } from '../src/desktop/videoProxyTypes';
import { grantDesktopMedia } from '../src/desktop/skeleton/desktopMediaGrant';
import { getManuscript } from '../src/db/desktop/manuscripts';
import { getAssetMedia } from '../src/db/desktop/media';
import { rejectPendingSourceEdit } from '../src/db/desktop/sourceAlignmentGuard';
import { assertAssetFileReady } from '../src/db/desktop/projectAssetReferences';
import {
  assetFileStamp,
  hashAssetFile,
  managedAssetPath,
  stageManagedAsset,
} from '../src/db/desktop/projectAssetFiles';
import { desktopSessionFolder, requireDesktopSession } from '../src/db/desktop/projectSession';
import { markDesktopPeakOverview } from '../src/utils/desktopWaveform';
import {
  readManifest,
  targetOf,
  videoProxyPrefix,
  type VideoOriginalProblem,
  type VideoProxyManifest,
} from '../src/db/desktop/videoProxyFiles';

export function sourceFor(session: string, manuscriptId: string) {
  const { db } = requireDesktopSession(session);
  const manuscript = getManuscript(db, manuscriptId);
  if (!manuscript?.mediaId || manuscript.deletedAt) throw new Error('video manuscript is missing');
  rejectPendingSourceEdit(db, manuscriptId);
  const media = getAssetMedia(db, manuscript.mediaId, manuscript.assetId);
  if (!media) throw new Error('video media is missing');
  assertAssetFileReady(db, { kind: 'media', id: media.id }, true);
  const folder = desktopSessionFolder(session);
  const source = managedAssetPath(folder, media.relpath);
  return {
    folder,
    assetId: manuscript.assetId,
    media,
    source,
    videoOnly: manuscript.videoOnly === true,
    prefix: videoProxyPrefix(manuscript.id, media.id, media.sha256),
  };
}

export type Source = ReturnType<typeof sourceFor>;
// Keep only the last handful of file digests, including in-flight reads shared by the workspace.
const recentDigests = new Map<string, { stamp: string; digest: Promise<string> }>();

async function verifiedStamp(file: string, expected: string): Promise<string | null> {
  const stamp = assetFileStamp(file);
  let record = recentDigests.get(file);
  if (record?.stamp !== stamp) {
    if (recentDigests.size >= 8) {
      const oldest = recentDigests.keys().next().value;
      if (oldest !== undefined) recentDigests.delete(oldest);
    }
    record = { stamp, digest: hashAssetFile(file) };
    recentDigests.set(file, record);
  }
  try {
    return (await record.digest) === expected && assetFileStamp(file) === stamp ? stamp : null;
  } catch (error) {
    if (recentDigests.get(file) === record) recentDigests.delete(file);
    throw error;
  }
}

export async function originalProblem(
  source: Source,
  manifest?: VideoProxyManifest,
): Promise<VideoOriginalProblem | undefined> {
  try {
    return (await verifiedStamp(source.source, source.media.sha256)) ? undefined : 'damaged';
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT'
      ? (manifest?.originalProblem ?? 'missing')
      : 'damaged';
  }
}

export async function verifiedProxyPlayback(
  session: string,
  manuscriptId: string,
  source: Source,
  manifest: VideoProxyManifest,
  problem: Awaited<ReturnType<typeof originalProblem>>,
  hasDecoder: boolean,
): Promise<Extract<DesktopVideoProxyState, { kind: 'active' }> | null> {
  try {
    const file = managedAssetPath(source.folder, targetOf(source, manifest.digest));
    const stamp = await verifiedStamp(file, manifest.digest);
    const current = sourceFor(session, manuscriptId);
    const latest = readManifest(current);
    if (
      !stamp ||
      current.prefix !== source.prefix ||
      current.folder !== source.folder ||
      latest?.digest !== manifest.digest ||
      latest.duration !== manifest.duration ||
      assetFileStamp(file) !== stamp
    )
      return null;
    const peaks = !source.videoOnly && hasDecoder;
    const token = grantDesktopMedia(
      session,
      file,
      peaks ? manifest.duration : null,
      source.media.id,
    );
    const url = `jieyu-media://local/${token}`;
    return {
      kind: 'active',
      filename: current.media.filename,
      url: peaks ? markDesktopPeakOverview(url) : url,
      ...(problem ? { originalProblem: problem } : {}),
    };
  } catch {
    return null;
  }
}

export async function restoreVideoOriginal(
  session: string,
  manuscriptId: string,
  source: Source,
  chosen: string,
): Promise<void> {
  const staged = await stageManagedAsset(
    source.folder,
    source.media.relpath,
    chosen,
    source.media.sha256,
  );
  try {
    const current = sourceFor(session, manuscriptId);
    if (current.prefix !== source.prefix || current.source !== source.source)
      throw new Error('video source changed');
    staged.reconnect();
  } finally {
    staged.discard();
  }
}

/** Keep the workspace playable even when its original media URL cannot be resolved. */
export async function emergencyVideoProxyUrl(
  session: string,
  manuscriptId: string,
  mediaId: string,
  hasDecoder: boolean,
): Promise<{ url: string } | undefined> {
  let source: Source;
  try {
    source = sourceFor(session, manuscriptId);
  } catch {
    return undefined;
  }
  if (source.media.id !== mediaId) return undefined;
  const manifest = readManifest(source);
  if (!manifest) return undefined;
  const problem = await originalProblem(source, manifest);
  if (!problem) return undefined;
  const proxy = await verifiedProxyPlayback(
    session,
    manuscriptId,
    source,
    manifest,
    problem,
    hasDecoder,
  );
  if (!proxy) throw new Error('media file is missing');
  return { url: proxy.url };
}
