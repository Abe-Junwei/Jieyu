import type Database from 'better-sqlite3';
import { z } from 'zod';
import { requiredDefinitionIds } from './customFields';
import { withEditReceipt } from './editReceipts';
import { publicIdentifier } from './formalText';
import { noteCategories, readContentNote, type ContentNote } from './notes';
import { desktopOperations } from './operationContract';
import { noteReceiptId, noteWrites } from './standaloneNote';
import { checkedTextUnit } from './standaloneUnitFlags';
import { editUnitNotes } from './unitNotes';
import { readUnitTextBody, resolveUnitTextContext } from './unitTextLayers';

type Db = InstanceType<typeof Database>;
const id = z.string().regex(publicIdentifier);
const content = noteWrites[0].schema.shape.content;
const category = z.enum(noteCategories).nullable();
const common = { projectId: id, operationId: id, textLayerId: id.optional() };
const update = {
  ...common,
  action: z.literal('update'),
  unitIds: z.array(id).length(1),
  noteId: id.max(128),
};
const schema = z.union([
  z.strictObject({
    ...common,
    action: z.literal('add'),
    unitIds: z
      .array(id)
      .min(1)
      .refine((ids) => new Set(ids).size === ids.length)
      .meta({ uniqueItems: true }),
    content,
    category: category.optional(),
  }),
  z.strictObject({ ...update, content, category: category.optional() }),
  z.strictObject({ ...update, category }),
]);
export const textNotesWrites = [
  {
    command: 'notes.editUnits',
    id: 'cli.editUnitNotes',
    schema,
    example: { unitIds: ['unit-a', 'unit-b'], action: 'add', content: { und: 'Review' } },
    preview: {
      action: z.enum(['add', 'update']),
      manuscriptId: id,
      layerId: id,
      textLayerId: id.nullable(),
      noteId: id.nullable(),
      content: content.nullable(),
      category,
      changes: z
        .array(
          z.strictObject({
            unitId: id,
            unitTextId: id.nullable(),
            createsEmptyText: z.boolean(),
          }),
        )
        .min(1),
    },
  },
] as const;

export function checkedTextNotes(method: 'notes.editUnits', request: unknown) {
  const contract = desktopOperations[method];
  const access = contract.standaloneWrite;
  if (
    access?.method !== method ||
    access.receipt !== 'notes' ||
    access.preview !== 'required' ||
    access.operationId !== 'required'
  )
    throw Error();
  const { projectId, ...input } = schema.parse(request);
  contract.check(input);
  return { projectId, method, kind: access.receipt, input } as const;
}
type Action = ReturnType<typeof checkedTextNotes>;

export function textNotesPreview(db: Db, { input }: Action) {
  if (input.action === 'add' && requiredDefinitionIds(db, 'note').length > 0) throw Error();
  const { textLayerId, unitIds } = input;
  const first = checkedTextUnit(db, unitIds[0]!, textLayerId);
  const changes = unitIds.map((unitId, index) => {
    const target = index === 0 ? first : checkedTextUnit(db, unitId, textLayerId);
    if (target.layerId !== first.layerId || target.manuscriptId !== first.manuscriptId)
      throw Error();
    const unitTextId = textLayerId === undefined ? null : id.nullable().parse(target.unit.textId);
    return {
      unitId,
      unitTextId,
      createsEmptyText: textLayerId !== undefined && unitTextId === null,
    };
  });
  const noteId = input.action === 'update' ? input.noteId : null;
  const note = noteId === null ? null : readContentNote(db, noteId);
  if (
    noteId !== null &&
    (!note ||
      note.unitId !== unitIds[0] ||
      note.manuscriptId !== first.manuscriptId ||
      note.anchorKind !== (textLayerId === undefined ? 'unit' : 'unit_text') ||
      note.unitTextId !== changes[0]!.unitTextId ||
      changes[0]!.createsEmptyText ||
      noteReceiptId(db, note) !== noteId)
  )
    throw Error();
  return {
    action: input.action,
    manuscriptId: first.manuscriptId,
    layerId: first.layerId,
    textLayerId: textLayerId ?? null,
    noteId,
    content: 'content' in input ? input.content : null,
    category: input.category === undefined ? (note?.category ?? null) : input.category,
    changes,
  };
}

export function textNotesIdentity(db: Db, { input }: Action, result: unknown) {
  if (!Array.isArray(result) || result.length !== input.unitIds.length) return;
  const noteIds: string[] = [];
  for (const [index, row] of (result as ContentNote[]).entries()) {
    const noteId = noteReceiptId(db, row);
    const unitId = input.unitIds[index]!;
    if (
      noteId === undefined ||
      row.unitId !== unitId ||
      (input.action === 'update' && noteId !== input.noteId)
    )
      return;
    if (input.textLayerId === undefined) {
      if (row.anchorKind !== 'unit') return;
    } else {
      if (row.anchorKind !== 'unit_text') return;
      try {
        const context = resolveUnitTextContext(db, unitId, input.textLayerId);
        if (readUnitTextBody(db, context).id !== row.unitTextId) return;
      } catch {
        return;
      }
    }
    noteIds.push(noteId);
  }
  return { noteIds };
}

export function saveTextNotes(db: Db, action: Action) {
  const { input, kind, method } = action;
  const { manuscriptId } = textNotesPreview(db, action);
  return withEditReceipt(
    db,
    {
      operationId: input.operationId,
      kind,
      payload: input,
      manuscriptId: () => manuscriptId,
    },
    () => {
      const { notes } = editUnitNotes(db, desktopOperations[method].check(input));
      if (!textNotesIdentity(db, action, notes)) throw Error();
      return notes;
    },
  );
}
