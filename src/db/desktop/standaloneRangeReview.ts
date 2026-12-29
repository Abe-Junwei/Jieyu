import type Database from 'better-sqlite3';
import { z } from 'zod';
import { publicIdentifier } from './formalText';
import { withEditReceipt } from './editReceipts';
import { desktopOperations } from './operationContract';
import { clearUnitSourceRangeReview } from './sourceAlignmentRangeReview';
import { checkedTextUnit } from './standaloneUnitFlags';

type Db = InstanceType<typeof Database>;
const id = z.string().regex(publicIdentifier);
const schema = z.strictObject({ projectId: id, operationId: id, unitId: id });
const time = z.number().nonnegative().nullable();
export const rangeReviewWrites = [
  {
    command: 'units.clearSourceRangeReview',
    id: 'cli.clearRangeReview',
    schema,
    example: { unitId: 'unit-id' },
    preview: {
      manuscriptId: id,
      layerId: id,
      unitId: id,
      startMs: time,
      endMs: time,
      reviewRequired: z.boolean(),
      after: z.literal(false),
    },
  },
] as const;

export function checkedRangeReview(method: 'units.clearSourceRangeReview', request: unknown) {
  const { projectId, ...input } = schema.parse(request);
  const contract = desktopOperations[method];
  const access = contract.standaloneWrite;
  if (
    access?.method !== method ||
    access.receipt !== 'sourceRangeReviewClear' ||
    access.preview !== 'required' ||
    access.operationId !== 'required'
  )
    throw Error();
  contract.check(input);
  return { projectId, method, input, kind: access.receipt } as const;
}
type Action = ReturnType<typeof checkedRangeReview>;
export function rangeReviewPreview(db: Db, { input }: Action) {
  const { unit, layerId, manuscriptId } = checkedTextUnit(db, input.unitId);
  return {
    unitId: input.unitId,
    layerId,
    manuscriptId,
    startMs: time.parse(unit.startMs),
    endMs: time.parse(unit.endMs),
    reviewRequired: unit.sourceRangeReviewRequired === true,
    after: false as const,
  };
}
export function saveRangeReview(db: Db, action: Action) {
  const { operationId, unitId } = action.input;
  const before = rangeReviewPreview(db, action);
  return withEditReceipt(
    db,
    {
      operationId,
      kind: action.kind,
      payload: { unitId },
      manuscriptId: () => before.manuscriptId,
    },
    () => {
      const { cleared } = clearUnitSourceRangeReview(db, unitId);
      if (cleared !== before.reviewRequired) throw Error();
      return { unitId, cleared };
    },
  );
}
export function rangeReviewReceiptId(action: Action, result: unknown) {
  const row = result as { unitId?: unknown; cleared?: unknown } | null;
  return row?.unitId === action.input.unitId && typeof row.cleared === 'boolean'
    ? row.unitId
    : undefined;
}
