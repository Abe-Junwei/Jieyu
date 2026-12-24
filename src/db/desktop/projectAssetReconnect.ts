import { assetImportDigest } from './importOutcome';
import { assertReconnectOrthographies } from './assetOrthography';
import type Database from 'better-sqlite3';
import { withEditReceipt } from './editReceipts';
import { assetContentFile } from './projectAssetContent';
import { assetFileLeased } from './projectAssetReferences';
import { getProjectAsset, type AssetEdit } from './projectAssets';
import {
  cancelAssetCandidate,
  requireAssetCandidate,
  type AssetScope,
} from './projectAssetCandidates';
export interface AssetReconnect extends AssetEdit {
  candidateId: string;
}
export function reconnectProjectAsset(
  db: InstanceType<typeof Database>,
  scope: AssetScope,
  input: AssetReconnect,
): { assetId: string; status: 'ready' } {
  if (db.inTransaction) throw new Error('asset reconnect requires the outermost transaction');
  const result = withEditReceipt(
    db,
    {
      operationId: input.operationId,
      kind: 'assets.import',
      payload: { ...input, ownerWindowId: scope.ownerId },
      importDigest: () => assetImportDigest(db, scope, { ...input }),
      manuscriptId: () => null,
    },
    () => {
      const asset = getProjectAsset(db, input.assetId).asset;
      if (asset.metadata_revision !== input.assetExpectedRevision)
        throw new Error('asset revision conflict');
      const file = assetContentFile(db, input.assetId);
      if (!file.ready) throw new Error('asset file is unresolved');
      if (assetFileLeased(db, file.file)) throw new Error('asset file is in use');
      const candidate = requireAssetCandidate(scope, input.candidateId);
      if (candidate.digest !== file.sha256) throw new Error('asset content differs from candidate');
      assertReconnectOrthographies(db, file, candidate.staged.readPath());
      candidate.staged.reconnect(file.relpath);
      return { assetId: input.assetId, status: 'ready' as const };
    },
  );
  cancelAssetCandidate(scope, input.candidateId);
  return result;
}
