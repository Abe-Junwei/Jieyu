import { projectFileName } from '../utils/projectFileName';
import type {
  AssetCandidateView,
  AssetInformation,
  AssetSnapshot,
  AssetImport,
  AssetPatch,
  AssetReconnect,
} from '../app/desktopProjectReadPageAccess';
import { parseCapture, type CaptureDraft } from './desktopCaptureDraft';
import { withImportCapture } from './desktopAssetImportDraft';

export type AssetFormAttempt = { operationId: string } & (
  | { kind: 'assets.import'; payload: Omit<AssetImport, 'operationId'> }
  | { kind: 'assets.patch'; payload: Omit<AssetPatch, 'operationId'> }
  | { kind: 'assets.reconnect'; payload: Omit<AssetReconnect, 'operationId'> }
);
export type AssetFormSource =
  | {
      kind: 'import';
      namingSession?: string;
      onUnconfirmed?: (operationId: string) => void;
      candidate: AssetCandidateView;
      association?: AssetImport['association'];
    }
  | { kind: 'reconnect'; candidate: AssetCandidateView; assetId: string }
  | { kind: 'edit'; assetId: string };

export function buildAssetFormAttempt(
  source: AssetFormSource,
  snapshot: AssetSnapshot | null,
  fields: AssetInformation,
  reuse: string | null | undefined,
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

export function prepareAssetFormSave(input: {
  source: AssetFormSource;
  snapshot: AssetSnapshot | null;
  fields: AssetInformation;
  preview: (NonNullable<AssetImport['naming']> & { displayName: string }) | undefined;
  reuse: string | null | undefined;
  capture: CaptureDraft;
  captureChanged: boolean;
  languages: NonNullable<AssetSnapshot['languages']>;
  languageChanged: boolean;
  material: AssetPatch['patch']['material'] | undefined;
}): { invalid: true } | { invalid: false; attempt: AssetFormAttempt } {
  const missingName =
    input.source.kind !== 'reconnect' && input.reuse == null && !input.fields.displayName.trim();
  const parsed = input.captureChanged && input.reuse == null ? parseCapture(input.capture) : null;
  if (missingName || (parsed && 'error' in parsed)) return { invalid: true };
  const attempt = withImportCapture(
    buildAssetFormAttempt(input.source, input.snapshot, input.fields, input.reuse),
    parsed && !('error' in parsed) && input.source.kind === 'import' && input.reuse == null
      ? parsed.patch
      : undefined,
  );
  if (attempt.kind === 'assets.import' && attempt.payload.choice.kind === 'new' && input.preview) {
    const { displayName, ...intent } = input.preview;
    attempt.payload.naming = intent;
    attempt.payload.choice.information = { ...attempt.payload.choice.information, displayName };
  }
  if (attempt.kind === 'assets.patch' && input.material)
    attempt.payload.patch.material = input.material;
  if (input.languageChanged && attempt.kind === 'assets.patch')
    attempt.payload.patch.languages = input.languages;
  if (parsed && !('error' in parsed) && attempt.kind === 'assets.patch')
    Object.assign(attempt.payload.patch, parsed.patch);
  return { invalid: false, attempt };
}

export function initialAssetInformation(source: AssetFormSource): AssetInformation {
  return {
    displayName: source.kind === 'import' ? projectFileName(source.candidate.filename) : '',
    description: null,
    sourceText: null,
    licenseText: null,
    accessText: null,
  };
}
