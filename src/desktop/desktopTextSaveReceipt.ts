import type { createDesktopClient, UnitTextBasis } from '../app/desktopProjectReadPageAccess';
import type { DesktopTextDraft } from './desktopTextDraft';
export type TextSaveRequest = Pick<
  DesktopTextDraft,
  'unitId' | 'text' | 'draftBasis' | 'replacement' | 'groupId' | 'resolveDraft'
> & { textLayerId?: string };
/** Read the original atomic receipt result, never derive a successor basis from current text. */
export async function inspectDesktopTextSave(
  client: ReturnType<typeof createDesktopClient>,
  sessionId: string,
  input: TextSaveRequest,
  operationId: string,
  onBasis?: ((basis: UnitTextBasis) => void) | undefined,
): Promise<'committed' | 'not-submitted' | 'conflict'> {
  const { groupId, resolveDraft, ...text } = input;
  const status = await client.inspectTextSave(sessionId, { ...text, operationId });
  if (status === 'committed' && onBasis) {
    const receipt = await client.inspectTextSaveResult(sessionId, {
      operationId,
      payload: {
        ...text,
        ...(groupId === undefined ? {} : { groupId }),
        ...(resolveDraft === undefined ? {} : { resolveDraft }),
      },
    });
    if (
      receipt.status === 'committed' &&
      receipt.result &&
      typeof receipt.result === 'object' &&
      'textBasis' in receipt.result
    ) {
      const basis = receipt.result.textBasis as UnitTextBasis | undefined;
      if (basis) onBasis(basis);
    }
  }
  return status;
}
