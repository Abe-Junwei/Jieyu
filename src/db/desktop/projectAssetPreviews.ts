import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import {
  grantDesktopMediaPreview,
  revokeDesktopMediaToken,
} from '../../desktop/skeleton/desktopMediaGrant';
import type { AssetScope } from './projectAssetCandidates';
import { assetContentFile, assetFileStamp, inspectAssetContent } from './projectAssetContent';
import { managedAssetPath } from './projectAssetFiles';
import { holdAssetFile } from './projectAssetReferences';
const previews = new Map<string, { scope: AssetScope; token: string; release: () => void }>();
function sameScope(a: AssetScope, b: AssetScope): boolean {
  return (
    a.sessionId === b.sessionId &&
    a.ownerId === b.ownerId &&
    a.epoch === b.epoch &&
    a.folder === b.folder
  );
}
export async function previewProjectAsset(
  db: InstanceType<typeof Database>,
  scope: AssetScope,
  assetId: string,
  isCurrent: () => boolean,
) {
  const descriptor = assetContentFile(db, assetId),
    release = holdAssetFile(db, descriptor.file);
  let retained = false;
  let initialStamp: string | undefined;
  try {
    initialStamp = assetFileStamp(managedAssetPath(scope.folder, descriptor.relpath));
  } catch {
    /* Diagnosis below owns missing and unsafe results. */
  }
  try {
    const info = await inspectAssetContent(db, scope.folder, assetId, isCurrent);
    if (!isCurrent()) throw new Error('asset session expired');
    if (info.status !== 'ready' || info.previewKind === null)
      return { ...info, previewId: null, url: null };
    const absolute = managedAssetPath(scope.folder, descriptor.relpath),
      stamp = assetFileStamp(absolute);
    if (stamp !== initialStamp) throw new Error('asset changed during preview');
    const token = grantDesktopMediaPreview(scope.sessionId, absolute, () => {
      try {
        return (
          isCurrent() &&
          managedAssetPath(scope.folder, descriptor.relpath) === absolute &&
          assetFileStamp(absolute) === stamp
        );
      } catch {
        return false;
      }
    });
    const previewId = randomUUID();
    previews.set(previewId, { scope: { ...scope }, token, release });
    retained = true;
    return { ...info, previewId, url: `jieyu-media://local/${token}` };
  } finally {
    if (!retained) release();
  }
}
export function releaseAssetPreview(scope: AssetScope, previewId: string): { released: true } {
  const value = previews.get(previewId);
  if (value) {
    if (!sameScope(scope, value.scope)) throw new Error('asset preview expired');
    revokeDesktopMediaToken(scope.sessionId, value.token);
    value.release();
    previews.delete(previewId);
  }
  return { released: true };
}
export function resetAssetPreviews(ownerId?: number): void {
  for (const [id, value] of previews)
    if (ownerId === undefined || value.scope.ownerId === ownerId)
      releaseAssetPreview(value.scope, id);
}
