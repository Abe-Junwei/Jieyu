import type Database from 'better-sqlite3';
import { z } from 'zod';
import { publicIdentifier, publicLabel } from './formalText';
import { withEditReceipt } from './editReceipts';
import { desktopOperations } from './operationContract';
import { checkedTextUnit } from './standaloneUnitFlags';
import { planUnitForms } from './unitFormEdits';
import { checkUnitRecordBase, updateUnitRecord } from './unitRecords';

type Db = InstanceType<typeof Database>;
const id = z.string().regex(publicIdentifier);
const label = z
  .string()
  .regex(publicLabel)
  .regex(/^[^\0\uD800-\uDFFF]*$/u)
  .regex(/\S/)
  .nullable();
const values = z.strictObject({
  actualForm: label,
  targetForm: label,
  ungrammatical: z.union([z.boolean(), z.literal('suspect')]),
});
const baseline = values.extend({ textId: id.nullable() });
const marker = { id, textId: id, revision: z.int().positive() };
const formEdit = z.discriminatedUnion('type', [
  z.strictObject({ ...marker, type: z.literal('clear') }),
  z.strictObject({
    ...marker,
    type: z.literal('save'),
    start: z.int().nonnegative(),
    end: z.int().positive(),
    side: z.enum(['actual', 'target']),
    counterpart: label,
  }),
]);
const schema = z
  .strictObject({
    projectId: id,
    operationId: id,
    unitId: id,
    textLayerId: id,
    baseline,
    patch: values.partial(),
    formEdit: formEdit.optional(),
  })
  .refine((v) => v.formEdit !== undefined || Object.keys(v.patch).length > 0)
  .meta({
    anyOf: [
      { required: ['formEdit'] },
      { properties: { patch: { type: 'object', minProperties: 1 } } },
    ],
  });
export const recordWrites = [
  {
    command: 'units.record.update',
    id: 'cli.updateRecord',
    schema,
    example: {
      unitId: 'unit-a',
      textLayerId: 'unit-layer',
      baseline: { textId: 'text-id', actualForm: null, targetForm: null, ungrammatical: false },
      patch: { ungrammatical: 'suspect' },
    },
    preview: {
      manuscriptId: id,
      layerId: id,
      unitId: id,
      textLayerId: id,
      before: baseline,
      after: values,
      formEdit: formEdit.nullable(),
      changed: z.boolean(),
      createsEmptyText: z.boolean(),
    },
  },
] as const;

export function checkedRecord(method: 'units.record.update', request: unknown) {
  const contract = desktopOperations[method];
  const access = contract.standaloneWrite;
  if (
    access?.method !== method ||
    access.receipt !== 'unitRecord' ||
    access.operationId !== 'required' ||
    access.preview !== 'required'
  )
    throw Error();
  const { projectId, ...raw } = schema.parse(request);
  return { method, kind: access.receipt, projectId, input: { ...contract.check(raw) } } as const;
}
export type RecordAction = ReturnType<typeof checkedRecord>;

export function recordPreview(db: Db, { input }: RecordAction) {
  const { unitId, textLayerId, patch, formEdit } = input;
  const { layerId, manuscriptId, unit } = checkedTextUnit(db, unitId, textLayerId);
  const { scope, before } = checkUnitRecordBase(db, input);
  const after = values.parse({
    actualForm: before.actualForm,
    targetForm: before.targetForm,
    ungrammatical: before.ungrammatical,
    ...patch,
  });
  const valuesChanged =
    after.actualForm !== before.actualForm ||
    after.targetForm !== before.targetForm ||
    after.ungrammatical !== before.ungrammatical;
  const changes = formEdit ? planUnitForms(db, scope, formEdit) : [];
  // A split marker may also clear the same review flag on another text.
  // This single-target command must never silently change that peer.
  if (
    formEdit &&
    (!publicLabel.test(unit.text) || changes.some((change) => change.id !== formEdit.textId))
  )
    throw Error();
  return {
    manuscriptId: id.parse(manuscriptId),
    layerId: id.parse(layerId),
    unitId,
    textLayerId,
    before,
    after,
    formEdit: formEdit ?? null,
    changed: valuesChanged || changes.length > 0,
    createsEmptyText: before.textId === null && valuesChanged,
  };
}

export function saveRecord(db: Db, action: RecordAction) {
  const { input, kind } = action;
  const { manuscriptId } = recordPreview(db, action);
  return withEditReceipt(
    db,
    { operationId: input.operationId, kind, payload: input, manuscriptId: () => manuscriptId },
    () => updateUnitRecord(db, input).value,
  );
}

export function recordReceiptId({ input }: RecordAction, result: unknown) {
  const saved = baseline.safeParse(result);
  if (!saved.success) return;
  const expected = { ...input.baseline, ...input.patch };
  const row = saved.data;
  const creates =
    expected.textId === null &&
    (expected.ungrammatical !== input.baseline.ungrammatical ||
      expected.actualForm !== input.baseline.actualForm ||
      expected.targetForm !== input.baseline.targetForm);
  if (
    (creates ? row.textId === null : row.textId !== expected.textId) ||
    row.ungrammatical !== expected.ungrammatical ||
    row.actualForm !== expected.actualForm ||
    row.targetForm !== expected.targetForm
  )
    return;
  return input.unitId;
}
