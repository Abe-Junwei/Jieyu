import type {
  AssetCandidateView,
  AssetInformation,
  AssetSnapshot,
  AssetImport,
  AssetPatch,
} from '../app/desktopProjectReadPageAccess';

export type AssetFormAttempt = { operationId: string } & (
  | { kind: 'assets.import'; payload: Omit<AssetImport, 'operationId'> }
  | { kind: 'assets.patch'; payload: Omit<AssetPatch, 'operationId'> }
);
export type AssetFormSource =
  { kind: 'import'; candidate: AssetCandidateView } | { kind: 'edit'; assetId: string };

export function buildAssetFormAttempt(
  source: AssetFormSource,
  snapshot: AssetSnapshot | null,
  fields: AssetInformation,
  reuse: string | null,
): AssetFormAttempt {
  const information = { ...fields, displayName: fields.displayName.trim() };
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
            association: null,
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
            patch: information,
          },
        };
  return saved;
}
