import type Database from 'better-sqlite3';
import { z } from 'zod';
import { publicIdentifier, publicLabel } from './formalText';
import { desktopOperations } from './operationContract';
import { withEditReceipt } from './editReceipts';
import { previewPresetEdit, saveStandalonePreset } from './namingPresetEdits';
import { checkLayerRenameTarget, renameLayer } from './layerStructure';

type Db = InstanceType<typeof Database>;
export const namingIdentifier = z.string().regex(publicIdentifier);
const id = namingIdentifier;
const common = { projectId: id, operationId: id };
const label = z
  .string()
  .regex(publicLabel)
  .regex(/^[^\0\uD800-\uDFFF]*$/u);
const preset = {
  ...common,
  name: label.regex(/\S/),
  prefix: z.string().regex(/^[a-zA-Z0-9]{1,16}$/),
};
const number = z.int().min(1).max(999999999);
const edit = z.discriminatedUnion('action', [
  z.strictObject({ ...preset, action: z.literal('create'), nextNumber: number }),
  z.strictObject({
    ...preset,
    action: z.literal('update'),
    id,
    expectedRevision: z.int().positive(),
    nextNumber: number.optional(),
  }),
]);
const rename = z.strictObject({
  ...common,
  id,
  // z.record silently drops a literal __proto__ key. Reject it before parsing.
  name: z.preprocess(
    (value) =>
      value !== null &&
      typeof value === 'object' &&
      Object.prototype.hasOwnProperty.call(value, '__proto__')
        ? null
        : value,
    z.record(id.regex(/^(?!__proto__$)/), label),
  ),
});
export const namingWrites = [
  {
    command: 'naming.edit',
    id: 'cli.namingEdit',
    schema: edit,
    preview: {
      id: id.optional(),
      name: preset.name,
      prefix: preset.prefix,
      nextNumber: z.int().min(1).max(1000000000),
      revision: z.int().positive(),
      usedHigh: z.int().min(0).max(999999999),
      active: z.boolean(),
    },
    example: { action: 'create', name: 'Field notes', prefix: 'fn', nextNumber: 1 },
  },
  {
    command: 'layers.rename',
    id: 'cli.layerRename',
    schema: rename,
    preview: { layerId: id, manuscriptId: id, name: rename.shape.name },
    example: { id: 'layer-id', name: { und: 'Transcription' } },
  },
] as const;
export type NamingWrite = (typeof namingWrites)[number];

export function checkedNaming(method: NamingWrite['command'], request: unknown) {
  const access = desktopOperations[method].standaloneWrite;
  if (
    access?.method !== method ||
    access.preview !== 'required' ||
    access.operationId !== 'required' ||
    access.receipt !== method
  )
    throw Error();
  if (method === 'naming.edit') {
    const { projectId, ...raw } = edit.parse(request);
    // Use the same normalized payload as the desktop receipt and its verification.
    const input = desktopOperations[method].check(raw);
    if (input.action !== 'create' && input.action !== 'update') throw Error();
    return { projectId, method, kind: method, input: { ...input } } as const;
  }
  const { projectId, ...input } = rename.parse(request);
  desktopOperations[method].check(input);
  return { projectId, method, kind: method, input } as const;
}
export type NamingAction = ReturnType<typeof checkedNaming>;

export function namingPreview(db: Db, { kind, input }: NamingAction) {
  if (kind === 'naming.edit') return previewPresetEdit(db, input);
  const layer = checkLayerRenameTarget(db, input);
  return { layerId: input.id, manuscriptId: id.parse(layer.manuscriptId), name: input.name };
}

export function saveNaming(db: Db, { kind, input }: NamingAction) {
  const receipt = { operationId: input.operationId, kind, payload: { ...input } };
  if (kind === 'naming.edit')
    return withEditReceipt(db, { ...receipt, manuscriptId: () => null }, () =>
      saveStandalonePreset(db, input),
    );
  return withEditReceipt<ReturnType<typeof renameLayer>>(
    db,
    { ...receipt, manuscriptId: (layer) => id.parse(layer.manuscriptId) },
    () => renameLayer(db, input),
  );
}
