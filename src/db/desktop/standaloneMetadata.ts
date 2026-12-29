import { isDeepStrictEqual } from 'node:util';
import type Database from 'better-sqlite3';
import { z } from 'zod';
import { withEditReceipt } from './editReceipts';
import { publicIdentifier, publicLabel } from './formalText';
import { previewLayerMetadata, readLayerMetadata, updateLayerMetadata } from './layerMetadata';
import { readMetadata, type MetadataSnapshot } from './metadataSnapshot';
import { assertChangedNameFree } from './namingPresetImport';
import { desktopOperations } from './operationContract';
import { editMetadataBatch } from './projectMetadata';
import { rejectPendingLayerEdit } from './sourceAlignmentGuard';

type Db = InstanceType<typeof Database>;
const id = z.string().regex(publicIdentifier);
const label = z
  .string()
  .regex(publicLabel)
  .regex(/^[^\0\uD800-\uDFFF]*$/u);
const title = label.regex(/\S/);
const revision = z.int().nonnegative();
const common = { id, projectId: id, operationId: id };
const basic = z.strictObject({ title, description: label.nullable() });
const details = z.strictObject({ dataCategory: title.nullable(), delimiter: title.nullable() });
const nonempty = (patch: object) => Object.keys(patch).length > 0;
const project = z.strictObject({
  ...common,
  expectedRevision: revision,
  patch: basic.partial().refine(nonempty).meta({ minProperties: 1 }),
});
const manuscript = project.extend({ expectedGeneration: revision });
const layer = z.strictObject({
  ...common,
  editRevision: z.string().regex(/^[a-f0-9]{64}$/),
  patch: details.partial().refine(nonempty).meta({ minProperties: 1 }),
});
const resultKey = 'metadataId';
const preview = { metadataId: id, before: basic, after: basic, changed: z.boolean() };
export const metadataWrites = [
  {
    command: 'project.metadata.update',
    id: 'cli.projectMetadataUpdate',
    schema: project,
    resultKey,
    preview,
    example: { id: 'project-id', expectedRevision: 0, patch: { title: 'Notes' } },
  },
  {
    command: 'manuscripts.metadata.update',
    id: 'cli.manuscriptMetadataUpdate',
    schema: manuscript,
    resultKey,
    preview,
    example: {
      id: 'manuscript-id',
      expectedRevision: 0,
      expectedGeneration: 0,
      patch: { description: 'Notes' },
    },
  },
  {
    command: 'layers.metadata.update',
    id: 'cli.layerMetadataUpdate',
    schema: layer,
    resultKey,
    preview: {
      metadataId: id,
      manuscriptId: id,
      before: details,
      after: details,
      changed: z.boolean(),
    },
    example: { id: 'layer-id', editRevision: '0'.repeat(64), patch: { delimiter: '-' } },
  },
] as const;
export function checkedMetadata(
  method: (typeof metadataWrites)[number]['command'],
  request: unknown,
) {
  const access = desktopOperations[method].standaloneWrite;
  if (
    access?.method !== method ||
    access.operationId !== 'required' ||
    access.preview !== 'required'
  )
    throw Error();
  if (method === 'layers.metadata.update' && access.receipt === 'layerMetadata') {
    const { projectId, editRevision, ...raw } = layer.parse(request);
    const input = desktopOperations[method].check({ ...raw, baseline: editRevision });
    return { projectId, method, kind: access.receipt, input: { ...input } } as const;
  }
  if (method === 'manuscripts.metadata.update' && access.receipt === 'manuscriptMetadata') {
    const { projectId, ...input } = manuscript.parse(request);
    return { projectId, method, kind: access.receipt, input } as const;
  }
  if (method === 'project.metadata.update' && access.receipt === 'projectMetadata') {
    const { projectId, ...input } = project.parse(request);
    if (input.id !== projectId) throw Error();
    return { projectId, method, kind: access.receipt, input } as const;
  }
  throw Error();
}
export type MetadataAction = ReturnType<typeof checkedMetadata>;
type LayerAction = Extract<MetadataAction, { kind: 'layerMetadata' }>;

function layerPlan(db: Db, { input }: LayerAction) {
  rejectPendingLayerEdit(db, input.id);
  const { baseline, blocked } = previewLayerMetadata(db, input.id, input.patch);
  if (blocked || baseline !== input.baseline) throw Error();
  const { metadata } = readLayerMetadata(db, input.id);
  const before = details.parse({
    dataCategory: metadata.dataCategory,
    delimiter: metadata.delimiter,
  });
  const after = details.parse({ ...before, ...input.patch });
  return {
    metadataId: input.id,
    manuscriptId: id.parse(metadata.manuscriptId),
    before,
    after,
    changed: !isDeepStrictEqual(before, after),
  };
}
function basicPlan(db: Db, action: Exclude<MetadataAction, LayerAction>) {
  const kind = action.kind === 'projectMetadata' ? 'project' : 'manuscript';
  const { input } = action;
  const current = readMetadata(db, kind, input.id);
  if (
    current.revision !== input.expectedRevision ||
    ('expectedGeneration' in input && input.expectedGeneration !== current.lifecycleGeneration)
  )
    throw Error();
  // Rebuild both required roles under the lock. Neither role can be supplied by the CLI.
  const edit = desktopOperations[action.method].check({
    ...input,
    patch: {
      ...input.patch,
      objectLanguages: current.objectLanguages,
      workingLanguages: current.workingLanguages,
    },
  });
  const before = basic.parse({ title: current.title.und, description: current.description });
  const after = {
    title: edit.patch.title ?? before.title,
    description: edit.patch.description === undefined ? before.description : edit.patch.description,
  };
  if (edit.patch.title !== undefined && Object.keys(current.title).some((key) => key !== 'und'))
    throw Error();
  if (kind === 'manuscript') assertChangedNameFree(db, before.title, after.title);
  const changed = !isDeepStrictEqual(before, after);
  if (changed && current.revision >= Number.MAX_SAFE_INTEGER) throw Error();
  return { current, edit, summary: { metadataId: input.id, before, after, changed } };
}
export function metadataPreview(db: Db, action: MetadataAction) {
  return action.kind === 'layerMetadata' ? layerPlan(db, action) : basicPlan(db, action).summary;
}

export function saveMetadata(db: Db, action: MetadataAction) {
  const { input, kind } = action;
  const receipt = { operationId: input.operationId, kind, payload: input };
  if (action.kind === 'layerMetadata') {
    const { manuscriptId, changed } = layerPlan(db, action);
    return withEditReceipt(db, { ...receipt, manuscriptId: () => manuscriptId }, () =>
      changed ? updateLayerMetadata(db, action.input) : readLayerMetadata(db, input.id),
    );
  }
  const { current, edit, summary } = basicPlan(db, action);
  return withEditReceipt(
    db,
    { ...receipt, manuscriptId: () => (kind === 'manuscriptMetadata' ? input.id : null) },
    () => {
      const saved = summary.changed
        ? editMetadataBatch(db, [{ kind: current.kind, input: edit }]).after[0]!
        : current;
      // A legacy language hierarchy must not trigger normalization as a side effect of a basic edit.
      const expected: MetadataSnapshot = {
        ...current,
        revision: current.revision + Number(summary.changed),
        title: edit.patch.title === undefined ? current.title : { und: edit.patch.title },
        description: summary.after.description,
      };
      if (!isDeepStrictEqual(saved, expected)) throw Error();
      return { id: saved.id, kind: saved.kind, revision: saved.revision };
    },
  );
}
export function metadataIdentity(action: MetadataAction, result: unknown) {
  if (action.kind === 'layerMetadata') {
    const saved = z.object({ metadata: z.object({ id, ...details.shape }) }).safeParse(result);
    if (!saved.success || saved.data.metadata.id !== action.input.id) return;
    const { dataCategory, delimiter } = action.input.patch;
    if (
      (dataCategory !== undefined && dataCategory !== saved.data.metadata.dataCategory) ||
      (delimiter !== undefined && delimiter !== saved.data.metadata.delimiter)
    )
      return;
  } else {
    const saved = z
      .object({ id, kind: z.enum(['project', 'manuscript']), revision })
      .safeParse(result);
    if (
      !saved.success ||
      saved.data.id !== action.input.id ||
      saved.data.kind !== (action.kind === 'projectMetadata' ? 'project' : 'manuscript') ||
      ![action.input.expectedRevision, action.input.expectedRevision + 1].includes(
        saved.data.revision,
      )
    )
      return;
  }
  return { metadataId: action.input.id };
}
