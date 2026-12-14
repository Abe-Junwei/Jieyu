import type {
  AssetCandidateView,
  AssetInformation,
  AssetSnapshot,
  AssetImport,
  AssetPatch,
  AssetReconnect,
} from '../app/desktopProjectReadPageAccess';

export type AssetFormAttempt = { operationId: string } & (
  | { kind: 'assets.import'; payload: Omit<AssetImport, 'operationId'> }
  | { kind: 'assets.patch'; payload: Omit<AssetPatch, 'operationId'> }
  | { kind: 'assets.reconnect'; payload: Omit<AssetReconnect, 'operationId'> }
);
export type AssetFormSource =
  | { kind: 'import'; candidate: AssetCandidateView; association?: AssetImport['association'] }
  | { kind: 'reconnect'; candidate: AssetCandidateView; assetId: string }
  | { kind: 'edit'; assetId: string };

export function buildAssetFormAttempt(
  source: AssetFormSource,
  snapshot: AssetSnapshot | null,
  fields: AssetInformation,
  reuse: string | null,
): AssetFormAttempt {
  if (source.kind === 'reconnect')
    return {
      kind: 'assets.reconnect',
      operationId: crypto.randomUUID(),
      payload: {
        assetId: source.assetId,
        assetExpectedRevision: snapshot!.asset.metadata_revision,
        candidateId: source.candidate.candidateId,
      },
    };
  const information = fields;
  const existing =
    source.kind === 'import'
      ? source.candidate.duplicates.find((asset) => asset.id === reuse)
      : null;
  const saved: AssetFormAttempt =
    source.kind === 'import'
      ? {
          kind: 'assets.import',
          operationId: crypto.randomUUID(),
          payload: {
            candidateId: source.candidate.candidateId,
            association: source.association ?? null,
            choice: existing
              ? {
                  kind: 'reuse',
                  assetId: existing.id,
                  assetExpectedRevision: existing.metadata_revision,
                }
              : { kind: 'new', information },
          },
        }
      : {
          kind: 'assets.patch',
          operationId: crypto.randomUUID(),
          payload: {
            assetId: source.assetId,
            assetExpectedRevision: snapshot!.asset.metadata_revision,
            assetExpectedGeneration: snapshot!.asset.lifecycle_generation,
            patch: { ...information },
          },
        };
  return saved;
}

export function initialAssetInformation(source: AssetFormSource): AssetInformation {
  return {
    displayName: source.kind === 'import' ? source.candidate.filename : '',
    description: null,
    sourceText: null,
    licenseText: null,
    accessText: null,
  };
}
