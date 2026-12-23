import type {
  AssetCandidateView,
  AssetImport,
  AssetInformation,
} from '../app/desktopProjectReadPageAccess';
import type { CaptureDraft } from './desktopCaptureDraft';

type CapturePatch = NonNullable<Extract<AssetImport['choice'], { kind: 'new' }>['capture']>;

type ImportSource =
  | { kind: 'import'; candidate: AssetCandidateView; association?: AssetImport['association'] }
  | { kind: 'reconnect' | 'edit' };
type ImportAttempt =
  | { kind: 'assets.import'; payload: Omit<AssetImport, 'operationId'>; operationId: string }
  | { kind: 'assets.patch' | 'assets.reconnect'; operationId: string; payload: unknown };

export type ImportReuse = string | null | undefined;

export function initialImportReuse(source: ImportSource, importFields: boolean): ImportReuse {
  if (source.kind !== 'import') return null;
  if (!importFields) return source.candidate.duplicates[0]?.id ?? null;
  return source.candidate.duplicates.length === 0 ? null : undefined;
}

export function importChoicePending(source: ImportSource, reuse: ImportReuse): boolean {
  return source.kind === 'import' && source.candidate.duplicates.length > 0 && reuse === undefined;
}

export function importFileSummary(candidate: AssetCandidateView): {
  filename: string;
  mimeType: string;
  durationSec: number | null;
  byteSize: number;
} {
  return {
    filename: candidate.filename,
    mimeType: candidate.mimeType,
    durationSec: candidate.previewDurationSec ?? null,
    byteSize: candidate.byteSize,
  };
}

export function importGroupCaptions(
  fields: AssetInformation,
  capture: CaptureDraft,
): { basic: string; capture: string; access: string } {
  return {
    basic: fields.description || fields.sourceText || '',
    capture: [capture.startDate, capture.locationText].filter(Boolean).join(' · '),
    access: fields.accessText || fields.licenseText || '',
  };
}

export function withImportCapture<T extends ImportAttempt>(
  attempt: T,
  capture: CapturePatch | undefined,
): T {
  if (
    attempt.kind !== 'assets.import' ||
    !('choice' in attempt.payload) ||
    attempt.payload.choice.kind !== 'new' ||
    capture === undefined
  )
    return attempt;
  return {
    ...attempt,
    payload: {
      ...attempt.payload,
      choice: { ...attempt.payload.choice, capture },
    },
  };
}
