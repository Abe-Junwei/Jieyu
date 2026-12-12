import type { UnitTextBasis } from '../app/desktopProjectReadPageAccess';
import type { DesktopTextDraft } from '../desktop/desktopTextDraft';
import type { DraftResolution } from '../desktop/useDesktopDraftConflict';
/**
 * The text draft guard tracks one opaque draft id. On the transcription page one unit shows a body
 * per text layer (ADR-0132), so the id carries both and the store adapters split it again.
 */
export const TEXT_EDIT_VIEW_CHANGED = 'text edit view changed';
const SEP = '\u001f';

export function textKey(layerId: string, unitId: string): string {
  return `${layerId}${SEP}${unitId}`;
}

export function splitTextKey(key: string): { unitId: string; textLayerId?: string } {
  const at = key.indexOf(SEP);
  if (at < 0) return { unitId: key };
  return { textLayerId: key.slice(0, at), unitId: key.slice(at + 1) };
}

type TextSave = 'saved' | 'failed' | 'refresh-failed' | 'unknown';

/** Store adapters for `useDesktopDraftGuard` whose draft ids are `textKey`s. */
export function layerTextStore(
  read: {
    saveText: (
      unitId: string,
      text: string,
      operationId?: string,
      textLayerId?: string,
      resolveDraft?: DraftResolution,
      notify?: boolean,
      history?: Pick<DesktopTextDraft, 'groupId' | 'draftBasis' | 'replacement'> & {
        onBasis?: (basis: UnitTextBasis) => void;
      },
    ) => Promise<TextSave>;
    prepareTextEdit?: (unitId: string, textLayerId?: string) => Promise<UnitTextBasis>;
    persistTextDraft: (
      unitId: string,
      text: string,
      baseBody: string,
      textLayerId?: string,
      basis?: UnitTextBasis,
    ) => Promise<unknown>;
    discardTextDraft: (unitId: string, textLayerId?: string) => Promise<unknown>;
    inspectTextSave: (
      draft: import('../desktop/desktopTextSaveReceipt').TextSaveRequest,
      operationId: string,
      onBasis?: ((basis: UnitTextBasis) => void) | undefined,
    ) => Promise<'committed' | 'not-submitted' | 'conflict'>;
  },
  notify = true,
  bases = new Map<string, UnitTextBasis>(),
) {
  const forSave = (draft: DesktopTextDraft): DesktopTextDraft => {
    const basis = draft.draftBasis ?? bases.get(draft.unitId);
    return basis
      ? {
          ...draft,
          draftBasis: {
            ...basis,
            ...(draft.carryRawInput === undefined ? {} : { rawInput: draft.carryRawInput }),
          },
        }
      : draft;
  };
  return {
    save: (draft: DesktopTextDraft, operationId: string) => {
      const { unitId, textLayerId } = splitTextKey(draft.unitId);
      const basis = draft.draftBasis ?? bases.get(draft.unitId);
      return read.saveText(
        unitId,
        draft.text,
        operationId,
        textLayerId,
        draft.resolveDraft,
        notify,
        {
          ...(draft.groupId ? { groupId: draft.groupId } : {}),
          ...(draft.replacement ? { replacement: draft.replacement } : {}),
          ...(basis
            ? {
                draftBasis: {
                  ...basis,
                  ...(draft.carryRawInput ? { rawInput: draft.carryRawInput } : {}),
                },
              }
            : {}),
          onBasis: (next) => bases.set(draft.unitId, next),
        },
      );
    },
    store: {
      forSave,
      committedBasis: (unitId: string) => bases.get(unitId),
      ...(read.prepareTextEdit
        ? {
            prepare: async (key: string, expectedBody?: string) => {
              const { unitId, textLayerId } = splitTextKey(key);
              const basis = await read.prepareTextEdit!(unitId, textLayerId);
              if (expectedBody !== undefined && basis.baseBody !== expectedBody)
                throw new Error(TEXT_EDIT_VIEW_CHANGED);
              bases.set(key, basis);
              return basis;
            },
          }
        : {}),
      persist: (item: {
        unitId: string;
        rawInput: string;
        baseBody: string;
        basis?: UnitTextBasis;
      }) => {
        const { unitId, textLayerId } = splitTextKey(item.unitId);
        const basis = item.basis ?? bases.get(item.unitId);
        return read.persistTextDraft(
          unitId,
          item.rawInput,
          basis?.baseBody ?? item.baseBody,
          textLayerId,
          basis,
        );
      },
      discard: (key: string) => {
        const { unitId, textLayerId } = splitTextKey(key);
        return textLayerId === undefined
          ? read.discardTextDraft(unitId)
          : read.discardTextDraft(unitId, textLayerId);
      },
      inspect: (draft: DesktopTextDraft, operationId: string) =>
        read.inspectTextSave(
          {
            ...splitTextKey(draft.unitId),
            text: draft.text,
            ...(draft.draftBasis ? { draftBasis: draft.draftBasis } : {}),
            ...(draft.replacement ? { replacement: draft.replacement } : {}),
            ...(draft.groupId ? { groupId: draft.groupId } : {}),
            ...(draft.resolveDraft ? { resolveDraft: draft.resolveDraft } : {}),
          },
          operationId,
          (basis) => bases.set(draft.unitId, basis),
        ),
    },
  };
}
