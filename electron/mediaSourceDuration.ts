import { requireDesktopSession, desktopSessionFolder } from '../src/db/desktop/projectSession';
import { getManuscript } from '../src/db/desktop/manuscripts';
import { manuscriptSource, refreshSourceDurations } from '../src/db/desktop/manuscriptSource';
import { managedAssetPath } from '../src/db/desktop/projectAssetFiles';
import { withVerifiedAssetContents } from '../src/db/desktop/projectAssetContent';
import { probeDesktopMedia } from './mediaProbe';

/** Older duration facts may come from a rounded FFmpeg banner. Version comparisons recheck both files. */
export async function refreshVersionDurations(
  sessionId: string,
  id: string,
  assetId: string,
  decoder: string | null,
) {
  const { db } = requireDesktopSession(sessionId);
  const folder = desktopSessionFolder(sessionId);
  const manuscript = getManuscript(db, id);
  if (!manuscript || manuscript.assetId === null)
    throw new Error('original transcription source is unavailable');
  const assetIds = [...new Set([manuscript.assetId, assetId])];
  const isCurrent = () => {
    try {
      return requireDesktopSession(sessionId).db === db;
    } catch {
      return false;
    }
  };
  const sources = await withVerifiedAssetContents(db, folder, assetIds, isCurrent, () =>
    assetIds.map((asset) => manuscriptSource(db, asset, folder)),
  );
  const facts = await Promise.all(
    sources.map(async (source) => {
      const result = await probeDesktopMedia(
        decoder,
        managedAssetPath(folder, source.relpath),
        new AbortController().signal,
        true,
      );
      if (result.status !== 'ready')
        throw new Error('transcription asset duration cannot be verified');
      return { source, durationSec: result.durationSec };
    }),
  );
  // A project switch during the asynchronous probes must not write the old connection.
  if (requireDesktopSession(sessionId).db !== db)
    throw new Error('transcription source probe is stale');
  await withVerifiedAssetContents(db, folder, assetIds, isCurrent, () =>
    refreshSourceDurations(db, folder, manuscript, facts),
  );
}
