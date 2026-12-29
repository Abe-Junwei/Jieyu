import type Database from 'better-sqlite3';
import { z } from 'zod';
import { publicIdentifier, publicLabel } from './formalText';
import { desktopOperations } from './operationContract';
import { withEditReceipt } from './editReceipts';
import {
  createContentNote,
  updateContentNote,
  readContentNote,
  resolveContentNoteAnchor,
  noteCategories,
  type ContentNote,
} from './notes';
import { resolveUnitTextContext, readUnitTextBody } from './unitTextLayers';
import { readRecipients } from './unitRecipients';
import { getLayer } from './layers';
import { readProfile } from './speakers';
import { participantRestricted } from './participantRead';
import { assertDefinitionValue, requireDefinition, requiredDefinitionIds } from './customFields';

type Db = InstanceType<typeof Database>;
const id = z.string().regex(publicIdentifier);
const label = z
  .string()
  .regex(publicLabel)
  .regex(/^[^\0\uD800-\uDFFF]*$/u);
const key = z.string().regex(/^(?!__proto__$)[A-Za-z0-9_-]+$/);
const content = z
  .record(key, label)
  .refine((v) => Object.keys(v).length > 0)
  .meta({ minProperties: 1 });
const category = z.enum(noteCategories).nullable();
const view = z.enum(['timeline', 'waveform']);
const anchor = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('unit'), unitId: id, view: view.optional() }),
  z.strictObject({ kind: z.literal('unit_text'), unitTextId: id }),
]);
const common = { projectId: id, operationId: id };
const create = z.strictObject({
  ...common,
  anchor,
  content,
  category: category.optional(),
  fieldValues: z.record(id.regex(/^(?!__proto__$)/), z.unknown()).optional(),
});
const target = { ...common, id: id.max(128) };
const update = z.union([
  z.strictObject({ ...target, content, category: category.optional() }),
  z.strictObject({ ...target, category }),
]);
const preview = {
  manuscriptId: id,
  layerId: id,
  unitId: id,
  unitTextId: id.nullable(),
  view: view.nullable(),
  category,
  content: content.nullable(),
};
export const noteWrites = [
  {
    command: 'notes.create',
    id: 'cli.noteCreate',
    schema: create,
    preview,
    example: { anchor: { kind: 'unit', unitId: 'unit-id' }, content: { und: 'Review' } },
  },
  {
    command: 'notes.update',
    id: 'cli.noteUpdate',
    schema: update,
    preview: { ...preview, noteId: id },
    example: { id: 'note-id', category: 'todo' },
  },
] as const;
export type NoteWrite = (typeof noteWrites)[number];

export function checkedNote(method: NoteWrite['command'], request: unknown) {
  const contract = desktopOperations[method];
  const access = contract.standaloneWrite;
  if (
    access?.method !== method ||
    access.preview !== 'required' ||
    access.operationId !== 'required'
  )
    throw Error();
  const { projectId, ...input } = noteWrites
    .find((spec) => spec.command === method)!
    .schema.parse(request);
  contract.check(input);
  const kind = access.receipt;
  if (kind === 'noteCreate' && 'anchor' in input)
    return { projectId, input, kind, method } as const;
  if (kind === 'noteUpdate' && 'id' in input) return { projectId, input, kind, method } as const;
  throw Error();
}
export type NoteAction = ReturnType<typeof checkedNote>;

function host(db: Db, target: z.infer<typeof anchor>) {
  const place = resolveContentNoteAnchor(
    db,
    target.kind === 'unit_text'
      ? target
      : {
          kind: 'unit',
          unitId: target.unitId,
          ...(target.view !== undefined ? { view: target.view } : {}),
        },
  );
  const unitId = id.parse(place.unitId);
  const context = resolveUnitTextContext(db, unitId, place.textLayerId);
  if (context.role !== 'transcription' && context.role !== 'translation') throw Error();
  if (target.kind === 'unit_text' && readUnitTextBody(db, context).id !== target.unitTextId)
    throw Error();
  if (target.kind === 'unit_text' && getLayer(db, context.textLayerId)?.modality !== 'text')
    throw Error();
  const { speakerId, recipientIds } = readRecipients(db, unitId);
  for (const personId of [speakerId, ...recipientIds]) {
    if (personId === null) continue;
    const person = readProfile(db, personId);
    if (
      !person ||
      participantRestricted(person) ||
      (person.consentStatus !== null && person.consentStatus !== 'granted')
    )
      throw Error();
  }
  return {
    manuscriptId: id.parse(context.manuscriptId),
    layerId: id.parse(context.textLayerId),
    unitId,
    unitTextId: place.unitTextId,
    view: place.view,
  };
}

function activeNote(db: Db, noteId: string) {
  const note = readContentNote(db, noteId);
  if (!note || note.attachment !== 'active') throw Error();
  const target = anchor.parse(
    note.anchorKind === 'unit'
      ? { kind: 'unit', unitId: note.unitId, ...(note.view !== null ? { view: note.view } : {}) }
      : { kind: note.anchorKind, unitTextId: note.unitTextId },
  );
  const scope = host(db, target);
  if (
    note.unitId !== scope.unitId ||
    note.manuscriptId !== scope.manuscriptId ||
    note.unitTextId !== scope.unitTextId
  )
    throw Error();
  return { note, scope };
}

// A GUI receipt for a different note host cannot grant standalone access.
export function noteReceiptId(db: Db, result: unknown) {
  try {
    const row = z
      .object({
        id,
        anchorKind: z.enum(['unit', 'unit_text']),
        unitId: id,
        unitTextId: id.nullable(),
        manuscriptId: id,
      })
      .parse(result);
    const { note } = activeNote(db, row.id);
    if (
      note.anchorKind === row.anchorKind &&
      note.unitId === row.unitId &&
      note.unitTextId === row.unitTextId &&
      note.manuscriptId === row.manuscriptId
    )
      return row.id;
  } catch {
    return undefined;
  }
  return undefined;
}

export function notePreview(db: Db, { kind, input }: NoteAction) {
  if (kind === 'noteCreate') {
    const values = input.fieldValues ?? {};
    for (const field of requiredDefinitionIds(db, 'note'))
      if (!Object.hasOwn(values, field)) throw Error();
    for (const [field, value] of Object.entries(values)) {
      const definition = requireDefinition(db, field);
      if (definition.targetType !== 'note' || definition.fieldType === 'ref') throw Error();
      assertDefinitionValue(
        db,
        definition,
        definition.options.map((o) => o.id),
        value,
      );
    }
    return { ...host(db, input.anchor), category: input.category ?? null, content: input.content };
  }
  const { note, scope } = activeNote(db, input.id);
  return {
    ...scope,
    noteId: input.id,
    category: input.category === undefined ? note.category : input.category,
    content: 'content' in input ? input.content : null,
  };
}

export function saveNote(db: Db, action: NoteAction) {
  const { kind, input } = action;
  return withEditReceipt<ContentNote>(
    db,
    {
      operationId: input.operationId,
      kind,
      payload: input,
      manuscriptId: (note) => note.manuscriptId,
    },
    () => {
      notePreview(db, action);
      if (kind === 'noteCreate')
        return createContentNote(db, desktopOperations['notes.create'].check(input));
      return updateContentNote(db, desktopOperations['notes.update'].check(input));
    },
  );
}
