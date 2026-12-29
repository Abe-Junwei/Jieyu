import type Database from 'better-sqlite3';
import { z } from 'zod';
import { publicIdentifier } from './formalText';
import { desktopOperations } from './operationContract';
import { withEditReceipt } from './editReceipts';
import { getLayer, listLayerLinks, listLayers, type LayerLink } from './layers';
import { rejectPendingLayerEdit } from './sourceAlignmentGuard';
import {
  previewLayerHosts,
  previewClearLayerHosts,
  setLayerHosts,
  clearLayerHosts,
  placeLayer,
} from './layerHosts';

type Db = InstanceType<typeof Database>;
const id = z.string().regex(publicIdentifier);
const common = { projectId: id, operationId: id, layerId: id };
const linkType = z.enum(['direct', 'free', 'literal', 'pedagogical']);
const link = z.strictObject({ hostLayerId: id, isPreferred: z.boolean(), linkType });
const set = z.strictObject({
  ...common,
  hostLayerIds: z.array(id).min(1).meta({ uniqueItems: true }),
  preferredHostLayerId: id,
  linkType,
  append: z.boolean().optional(),
});
const clear = z.strictObject({ ...common, sortOrder: z.int().nonnegative() });
const place = z.strictObject({ ...common, hostLayerId: id.optional(), beforeId: id.optional() });
const scope = { manuscriptId: id, layerId: id };
const order = { before: z.array(id), after: z.array(id) };
const resultKey = 'layerId';
export const hostsWrites = [
  {
    command: 'layers.setHosts',
    id: 'cli.layerSetHosts',
    resultKey,
    schema: set,
    preview: { ...scope, before: z.array(link), after: z.array(link), append: z.boolean() },
    example: {
      layerId: 'translation',
      hostLayerIds: ['source'],
      preferredHostLayerId: 'source',
      linkType: 'free',
    },
  },
  {
    command: 'layers.clearHosts',
    id: 'cli.layerClearHosts',
    resultKey,
    schema: clear,
    preview: { ...scope, ...order, removed: z.array(link) },
    example: { layerId: 'legacy', sortOrder: 0 },
  },
  {
    command: 'layers.place',
    id: 'cli.layerPlace',
    resultKey,
    schema: place,
    preview: { ...scope, ...order, hostLayerId: id.nullable() },
    example: { layerId: 'translation', hostLayerId: 'source', beforeId: 'other' },
  },
] as const;

export function checkedHosts(method: (typeof hostsWrites)[number]['command'], request: unknown) {
  const access = desktopOperations[method].standaloneWrite;
  if (
    access?.method !== method ||
    access.receipt !== method ||
    access.preview !== 'required' ||
    access.operationId !== 'required'
  )
    throw Error();
  const { projectId, operationId, ...body } = (
    method === 'layers.place' ? place : method === 'layers.setHosts' ? set : clear
  ).parse(request);
  const raw = { ...body, operationId };
  if (method === 'layers.setHosts')
    return {
      method,
      kind: method,
      projectId,
      input: { ...desktopOperations[method].check(raw), operationId },
    } as const;
  if (method === 'layers.clearHosts')
    return {
      method,
      kind: method,
      projectId,
      input: { ...desktopOperations[method].check(raw), operationId },
    } as const;
  return {
    method,
    kind: method,
    projectId,
    input: { ...desktopOperations[method].check(raw), operationId },
  } as const;
}
type Action = ReturnType<typeof checkedHosts>;

function publicLinks(links: LayerLink[], layerId: string) {
  return links
    .filter((l) => l.layerId === layerId)
    .map(({ hostLayerId, linkType, isPreferred }) =>
      link.parse({ hostLayerId, linkType, isPreferred }),
    );
}
export function hostsPreview(db: Db, action: Action) {
  const { layerId } = action.input;
  rejectPendingLayerEdit(db, layerId);
  const layer = getLayer(db, layerId);
  if (!layer) throw Error();
  const manuscriptId = id.parse(layer.manuscriptId);
  const layers = listLayers(db, manuscriptId);
  if (!layers.some((l) => l.id === layerId)) throw Error();
  const links = listLayerLinks(db, manuscriptId);
  const current = publicLinks(links, layerId);
  const target = { manuscriptId, layerId };
  if (action.kind === 'layers.setHosts') {
    const { input } = action;
    if (previewLayerHosts(db, input).blocked) throw Error();
    return {
      ...target,
      before: current,
      after: input.hostLayerIds.map((hostLayerId) => ({
        hostLayerId,
        linkType: input.linkType,
        isPreferred: hostLayerId === input.preferredHostLayerId,
      })),
      append:
        input.append === true ||
        !current.some((l) => l.hostLayerId === input.preferredHostLayerId && l.isPreferred),
    };
  }
  const linked = new Set(links.map((l) => l.layerId));
  const roots = layers
    .filter((l) => l.parentId === null && !linked.has(l.id))
    .map((l) => id.parse(l.id));
  if (action.kind === 'layers.clearHosts') {
    const { sortOrder } = action.input;
    if (
      current.length === 0 ||
      layer.parentId !== null ||
      layer.tierType !== 'time-aligned' ||
      layer.contentType !== 'transcription' ||
      sortOrder > roots.length ||
      previewClearLayerHosts(db, layerId).blocked
    )
      throw Error();
    return {
      ...target,
      removed: current,
      before: roots,
      after: [...roots.slice(0, sortOrder), layerId, ...roots.slice(sortOrder)],
    };
  }
  const { hostLayerId, beforeId } = action.input;
  // listLayerLinks breaks ties by layer ID before this stable sort, matching placeLayer.
  const before =
    hostLayerId === undefined
      ? roots
      : links
          .filter((l) => l.isPreferred && l.hostLayerId === hostLayerId)
          .sort((a, b) => a.sortOrder - b.sortOrder)
          .map((l) => id.parse(l.layerId));
  if (!before.includes(layerId)) throw Error();
  const after = before.filter((value) => value !== layerId);
  const position = beforeId === undefined ? after.length : after.indexOf(beforeId);
  if (position < 0) throw Error();
  after.splice(position, 0, layerId);
  return { ...target, hostLayerId: hostLayerId ?? null, before, after };
}
export function saveHosts(db: Db, action: Action) {
  const { manuscriptId, layerId } = hostsPreview(db, action);
  return withEditReceipt(
    db,
    {
      kind: action.kind,
      operationId: action.input.operationId,
      payload: { ...action.input },
      manuscriptId: () => manuscriptId,
    },
    () => {
      if (action.kind === 'layers.setHosts') return setLayerHosts(db, action.input);
      if (action.kind === 'layers.clearHosts') clearLayerHosts(db, action.input);
      else placeLayer(db, action.input);
      return { layerId };
    },
  );
}
export function hostsIdentity(_db: Db, action: Action, result: unknown) {
  const { layerId } = action.input;
  if (action.kind === 'layers.setHosts') {
    const { hostLayerIds, preferredHostLayerId, linkType } = action.input;
    if (!Array.isArray(result) || result.length !== hostLayerIds.length) return;
    const ids = new Set(hostLayerIds);
    for (const row of result as LayerLink[]) {
      if (
        row?.layerId !== layerId ||
        !ids.delete(row.hostLayerId) ||
        row.linkType !== linkType ||
        row.isPreferred !== (row.hostLayerId === preferredHostLayerId)
      )
        return;
    }
  } else if ((result as { layerId?: unknown } | null)?.layerId !== layerId) return;
  return { layerId };
}
