import type { UnitTextBasis } from '../db/desktop/unitTextIdentity';
import type { TextDraftBasis } from '../db/desktop/textSave';
import type { DraftResolution } from './useDesktopDraftConflict';
export interface DesktopTextDraft {
  groupId?: string;
  draftBasis?: TextDraftBasis;
  carryRawInput?: string;
  replacement?: import('../db/desktop/textLanguageRanges').TextReplacement;
  resolveDraft?: DraftResolution;
  unitId: string;
  text: string;
}

export function isSameTextDraft(
  left: DesktopTextDraft | null,
  right: DesktopTextDraft | null,
): boolean {
  return (
    left !== null && right !== null && left.unitId === right.unitId && left.text === right.text
  );
}

export interface StoredTextDraft extends Partial<UnitTextBasis> {
  matchesCurrent?: boolean;
  unitId: string;
  rawInput: string;
  baseBody: string;
  basis?: UnitTextBasis;
}

export type TextSaveResult = 'saved' | 'failed' | 'refresh-failed' | 'unknown';

export interface DraftStore {
  forSave?: (draft: DesktopTextDraft) => DesktopTextDraft;
  committedBasis?: (unitId: string) => UnitTextBasis | undefined;
  prepare?: (unitId: string, expectedBody?: string) => Promise<UnitTextBasis>;
  persist: (draft: StoredTextDraft) => Promise<unknown>;
  discard: (unitId: string) => Promise<unknown>;
  inspect?: (
    draft: DesktopTextDraft,
    operationId: string,
  ) => Promise<'committed' | 'not-submitted' | 'conflict'>;
}

/** One in-flight save. A later caller waits for it instead of starting a second write. */
export function coalesceInFlightTextSave(
  flight: { current: Promise<boolean> | null },
  alreadyHeld: boolean,
  run: () => Promise<boolean>,
): Promise<boolean> {
  if (flight.current !== null) return flight.current;
  if (alreadyHeld) return Promise.resolve(true);
  let done!: (value: boolean | PromiseLike<boolean>) => void;
  let fail!: (reason: unknown) => void;
  const pending = new Promise<boolean>((resolve, reject) => {
    done = resolve;
    fail = reject;
  });
  flight.current = pending;
  void run().then(done, fail);
  void pending.finally(() => {
    if (flight.current === pending) flight.current = null;
  });
  return pending;
}

export function normalizeSave(result: boolean | TextSaveResult): TextSaveResult {
  if (result === true || result === 'saved') return 'saved';
  if (result === 'unknown') return 'unknown';
  if (result === 'refresh-failed') return 'refresh-failed';
  return 'failed';
}

export async function persistStructuralDraft(
  current: DesktopTextDraft | null,
  blocked: boolean,
  baseBody: string,
  store?: DraftStore,
): Promise<boolean> {
  if (!current) return true;
  if (blocked) return false;
  try {
    await store?.persist({
      unitId: current.unitId,
      rawInput: current.text,
      baseBody,
      ...(current.draftBasis ? { basis: current.draftBasis } : {}),
    });
    return true;
  } catch {
    return false;
  }
}

/** A newer edit starts from the body already sent by an in-flight save. */
export function textDraftRow(
  current: DesktopTextDraft,
  _inflight: DesktopTextDraft | null,
  baseBody: string,
): StoredTextDraft {
  return {
    unitId: current.unitId,
    rawInput: current.text,
    baseBody: current.draftBasis?.baseBody ?? baseBody,
    ...(current.draftBasis ? { basis: current.draftBasis } : {}),
  };
}

export function storedTextBasis(row: StoredTextDraft): UnitTextBasis | undefined {
  const { baseTextId, baseFormRevision, baseLayerLanguageBasis, baseRole, basisNeedsReview } = row;
  if (
    baseTextId === undefined ||
    baseFormRevision === undefined ||
    baseLayerLanguageBasis === undefined ||
    baseRole === undefined ||
    basisNeedsReview === undefined
  )
    return row.basis;
  return {
    baseBody: row.baseBody,
    baseTextId,
    baseFormRevision,
    baseLayerLanguageBasis,
    baseRole,
    basisNeedsReview,
  };
}
