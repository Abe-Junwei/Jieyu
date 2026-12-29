import type Database from 'better-sqlite3';
import { z } from 'zod';
import { withEditReceipt } from './editReceipts';
import { publicIdentifier, publicLabel } from './formalText';
import { desktopOperations } from './operationContract';
import { checkedTextUnit } from './standaloneUnitFlags';
import { editTextLanguage, planTextLanguage } from './textLanguageWrite';
import type { TextLanguageRange } from './textLanguageRanges';
import { readUnitTextBasis } from './unitTextIdentity';

type Db = InstanceType<typeof Database>;
const id = z.string().regex(publicIdentifier);
const coordinate = z.int().nonnegative();
const selection = {
  unitId: id,
  textLayerId: id,
  textId: id,
  revision: coordinate,
  start: coordinate,
  end: z.int().positive(),
  languageId: id.nullable(),
};
const schema = z.strictObject({
  projectId: id,
  operationId: id,
  ...selection,
  pendingOnly: z.boolean().optional(),
});
const ranges = z.array(
  z.strictObject({
    start: coordinate,
    end: coordinate,
    state: z.enum(['pending', 'confirmed']),
    languageId: id.nullable(),
    evidenceCount: coordinate,
  }),
);
export const languageWrites = [
  {
    command: 'units.language.mark',
    id: 'cli.markLanguage',
    schema,
    preview: {
      ...selection,
      manuscriptId: id,
      layerId: id,
      defaultId: id,
      changed: z.boolean(),
      before: ranges,
      after: ranges,
    },
    example: {
      unitId: 'unit-a',
      textLayerId: 'layer-a',
      textId: 'text-a',
      revision: 1,
      start: 0,
      end: 1,
      languageId: 'language-a',
    },
  },
] as const;
export function checkedLanguage(method: 'units.language.mark', request: unknown) {
  const access = desktopOperations[method].standaloneWrite;
  if (
    access?.method !== method ||
    access.receipt !== 'textLanguage' ||
    access.preview !== 'required' ||
    access.operationId !== 'required'
  )
    throw Error();
  const { projectId, ...input } = schema.parse(request);
  if (input.start >= input.end) throw Error();
  return { projectId, method, kind: access.receipt, input } as const;
}
export type LanguageAction = ReturnType<typeof checkedLanguage>;

function resolveLanguageEdit(db: Db, action: LanguageAction) {
  const { textId, revision, ...request } = action.input;
  const { unitId, textLayerId } = request;
  const { manuscriptId, layerId } = checkedTextUnit(db, unitId, textLayerId);
  // The public read supplies the text ID and its revision. Reconstruct the private
  // desktop basis only under the project lock and never include it in CLI output.
  const basis = readUnitTextBasis(db, unitId, textLayerId);
  if (
    basis.baseTextId !== textId ||
    basis.baseFormRevision !== revision ||
    !publicLabel.test(basis.baseBody)
  )
    throw Error();
  const edit = desktopOperations[action.method].check({ ...request, basis });
  return { edit, manuscriptId: id.parse(manuscriptId), layerId: id.parse(layerId) };
}
function summary(rows: TextLanguageRange[], start: number, end: number) {
  return ranges.parse(
    rows
      .filter((r) => r.start < end && r.end > start)
      .map((r) => ({
        start: r.start,
        end: r.end,
        state: r.state,
        languageId: r.languageId,
        evidenceCount: r.evidence.length,
      })),
  );
}
export function languagePreview(db: Db, action: LanguageAction) {
  const { edit, manuscriptId, layerId } = resolveLanguageEdit(db, action);
  const { current, after, same } = planTextLanguage(db, edit);
  const { unitId, textLayerId, textId, revision, start, end, languageId } = action.input;
  const before = summary(current.ranges, start, end);
  // Include both surviving ends of a split, even if outside the selected span.
  const left = Math.min(start, before[0]?.start ?? start);
  const right = Math.max(end, before.at(-1)?.end ?? end);
  return {
    unitId,
    textLayerId,
    textId,
    revision,
    start,
    end,
    languageId,
    manuscriptId,
    layerId,
    defaultId: id.parse(current.defaultId),
    changed: !same,
    before,
    after: summary(after, left, right),
  };
}
export function saveLanguage(db: Db, action: LanguageAction) {
  const { edit, manuscriptId } = resolveLanguageEdit(db, action);
  // Keep the original public selection in the digest so verification is possible
  // after the edit advances the revision. The result is the desktop state.
  return withEditReceipt(
    db,
    {
      operationId: edit.operationId,
      kind: action.kind,
      payload: action.input,
      manuscriptId: () => manuscriptId,
    },
    () => editTextLanguage(db, edit).state,
  );
}
const receipt = z.object({
  basis: z.object({ baseTextId: id, baseFormRevision: coordinate }),
  ranges: z.array(
    z.object({
      start: coordinate,
      end: coordinate,
      languageId: id.nullable(),
      state: z.enum(['confirmed', 'pending']),
    }),
  ),
});
export function languageReceiptId(action: LanguageAction, result: unknown) {
  const saved = receipt.safeParse(result);
  const { unitId, textId, revision, start, end, languageId } = action.input;
  if (
    !saved.success ||
    saved.data.basis.baseTextId !== textId ||
    saved.data.basis.baseFormRevision < revision
  )
    return;
  const overlaps = saved.data.ranges.filter((r) => r.start < end && r.end > start);
  if (languageId === null) return overlaps.length === 0 ? unitId : undefined;
  const [row] = overlaps;
  if (
    overlaps.length === 1 &&
    row?.start === start &&
    row.end === end &&
    row.languageId === languageId &&
    row.state === 'confirmed'
  )
    return unitId;
  return;
}
