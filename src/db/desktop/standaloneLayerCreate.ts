import type Database from 'better-sqlite3';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { assertDefinitionValue, requireDefinition, requiredDefinitionIds } from './customFields';
import { withEditReceipt } from './editReceipts';
import { publicIdentifier, publicLabel } from './formalText';
import { createLayer, listLayers, type Layer } from './layers';
import { readMetadata } from './metadataSnapshot';
import { desktopOperations } from './operationContract';
import { assertSelectableLanguage } from './projectLanguages';
import { rejectPendingSourceEdit } from './sourceAlignmentGuard';

type Db = InstanceType<typeof Database>;
const id = z.string().regex(publicIdentifier);
const safeKey = id.regex(/^(?!__proto__$)/);
const safeRecord = (value: unknown) =>
  value !== null && typeof value === 'object' && Object.hasOwn(value, '__proto__') ? null : value;
const name = z
  .record(
    safeKey,
    z
      .string()
      .regex(publicLabel)
      .regex(/^[^\0\uD800-\uDFFF]*$/u),
  )
  .refine((v) => Object.values(v).some((s) => s.trim() !== ''))
  .meta({ minProperties: 1 });
const member = z.strictObject({ languageId: id, orthographyId: id.nullable() });
const host = z.strictObject({
  hostLayerId: id,
  preferred: z.boolean().optional(),
  linkType: z.enum(['free', 'literal', 'direct', 'pedagogical']).optional(),
});
const details = {
  manuscriptId: id,
  key: id,
  tierType: z.enum(['time-aligned', 'symbolic-association']),
  contentType: z.enum(['transcription', 'translation', 'point']),
};
const schema = z.strictObject({
  ...details,
  name: z.preprocess(safeRecord, name),
  projectId: id,
  operationId: id,
  languageId: id.nullable().optional(),
  languages: z.array(member).optional(),
  sortOrder: z.int().nonnegative().optional(),
  hosts: z.array(host).optional(),
  fieldValues: z.preprocess(safeRecord, z.record(safeKey, z.unknown())).optional(),
});
export const layerCreateWrites = [
  {
    command: 'layers.create',
    id: 'cli.layerCreate',
    resultKey: 'layerId',
    schema,
    preview: {
      ...details,
      name,
      sortOrder: z.int().nonnegative(),
      languageId: id.nullable(),
      languages: z.array(member),
      hosts: z.array(host),
      fieldIds: z.array(id),
    },
    example: {
      manuscriptId: 'manuscript',
      key: 'tx-2',
      name: { und: 'Transcript' },
      tierType: 'time-aligned',
      contentType: 'transcription',
      languageId: 'language',
    },
  },
] as const;

export function checkedLayerCreate(method: 'layers.create', request: unknown) {
  const contract = desktopOperations[method],
    access = contract.standaloneWrite;
  if (
    access?.method !== method ||
    access.receipt !== 'layerCreate' ||
    access.preview !== 'required' ||
    access.operationId !== 'required'
  )
    throw Error();
  const { projectId, ...raw } = schema.parse(request);
  const input = contract.check(raw);
  return {
    projectId,
    method,
    kind: access.receipt,
    input: { ...input, operationId: raw.operationId },
  } as const;
}
type Action = ReturnType<typeof checkedLayerCreate>;

// Mirror the desktop creation dialog. New text layers inherit the manuscript's
// full object or working language list. No new membership is granted here.
export function layerCreatePreview(db: Db, { input }: Action) {
  const { manuscriptId, key, name, tierType, contentType } = input;
  rejectPendingSourceEdit(db, manuscriptId);
  const metadata = readMetadata(db, 'manuscript', manuscriptId);
  const aligned = tierType === 'time-aligned',
    point = contentType === 'point',
    translation = contentType === 'translation';
  const hosts = input.hosts ?? [];
  if (
    (point && !aligned) ||
    (translation && aligned) ||
    (aligned ? hosts.length !== 0 : hosts.length === 0) ||
    (!aligned && !translation && hosts.length !== 1)
  )
    throw Error();
  if (
    new Set(hosts.map((h) => h.hostLayerId)).size !== hosts.length ||
    hosts.filter((h) => h.preferred === true).length > 1
  )
    throw Error();
  const layers = listLayers(db, manuscriptId);
  const sortOrder = z
    .int()
    .nonnegative()
    .parse(layers.reduce((n, l) => Math.max(n, l.sortOrder + 1), 0));
  if (input.sortOrder !== undefined && input.sortOrder !== sortOrder) throw Error();
  if (
    db.prepare('SELECT 1 FROM layers WHERE manuscript_id=? AND key=?').get(manuscriptId, key) !==
    undefined
  )
    throw Error();
  const languages = z
    .array(member)
    .parse(point ? [] : translation ? metadata.workingLanguages : metadata.objectLanguages);
  if (input.languages !== undefined && !isDeepStrictEqual(input.languages, languages))
    throw Error();
  for (const row of languages) assertSelectableLanguage(db, row.languageId, new Set());
  const languageId = input.languageId ?? null;
  if (point ? languageId !== null : !languages.some((row) => row.languageId === languageId))
    throw Error();
  const links = hosts.map((link, index) => {
    const hostLayer = layers.find((l) => l.id === link.hostLayerId);
    if (
      hostLayer?.modality !== 'text' ||
      hostLayer.contentType !== 'transcription' ||
      hostLayer.tierType !== 'time-aligned'
    )
      throw Error();
    if (!translation && hostLayer.languageId !== languageId) throw Error();
    return {
      hostLayerId: link.hostLayerId,
      preferred: hosts.some((h) => h.preferred === true) ? link.preferred === true : index === 0,
      linkType: link.linkType ?? ('free' as const),
    };
  });
  const values = input.fieldValues ?? {},
    fieldIds = requiredDefinitionIds(db, 'layer');
  if (fieldIds.length !== Object.keys(values).length) throw Error();
  for (const field of fieldIds) {
    if (!Object.hasOwn(values, field)) throw Error();
    const definition = requireDefinition(db, field);
    if (definition.fieldType === 'ref') throw Error();
    assertDefinitionValue(
      db,
      definition,
      definition.options.map((o) => o.id),
      values[field],
    );
  }
  return {
    manuscriptId,
    key,
    name,
    tierType,
    contentType,
    sortOrder,
    languageId,
    languages,
    hosts: links,
    fieldIds,
  };
}

export function layerCreateIdentity(db: Db, { input }: Action, result: unknown) {
  const row = result as Layer | null;
  if (
    !row ||
    !id.safeParse(row.id).success ||
    row.manuscriptId !== input.manuscriptId ||
    row.key !== input.key ||
    row.tierType !== input.tierType ||
    row.contentType !== input.contentType ||
    row.languageId !== (input.languageId ?? null) ||
    !isDeepStrictEqual(row.name, input.name)
  )
    return;
  if (!listLayers(db, input.manuscriptId).some((layer) => layer.id === row.id)) return;
  return { layerId: row.id };
}

export function saveLayerCreate(db: Db, action: Action) {
  const { kind, input } = action;
  const { sortOrder, languages, languageId, hosts } = layerCreatePreview(db, action);
  return withEditReceipt(
    db,
    {
      kind,
      operationId: input.operationId,
      payload: { ...input },
      manuscriptId: () => input.manuscriptId,
    },
    () => createLayer(db, { ...input, sortOrder, languages, languageId, hosts }),
  );
}
