import type Database from 'better-sqlite3';
import { InvalidReadScope } from './formalRead';
import { readLayerMetadata } from './layerMetadata';
import { listLayers } from './layers';
import { getManuscript } from './manuscripts';
import { publicMetadata, readMetadata } from './metadataSnapshot';
import { getProjectIdentity } from './projectIdentity';
import { assertFormRanges } from './segmentFormRanges';
import { readUnitRecord } from './unitRecords';
import { resolveUnitTextContext } from './unitTextLayers';

type Db = InstanceType<typeof Database>;
export type DetailScope = {
  command:
    | 'project.get'
    | 'project.metadata.get'
    | 'manuscripts.metadata.get'
    | 'layers.metadata.get'
    | 'units.record.get';
  manuscriptId?: string | undefined;
  layerId?: string | undefined;
  unitId?: string | undefined;
};

function requireId(value: unknown): asserts value is string {
  if (
    typeof value !== 'string' ||
    value.trim() === '' ||
    value.includes('\0') ||
    /[\uD800-\uDFFF]/u.test(value)
  )
    throw new InvalidReadScope();
}
function publicTitle({ und }: Record<string, string>) {
  if (typeof und !== 'string' || /^(?:[a-z]:[\\/]|[\\/]|file:)/i.test(und.trim()))
    throw new InvalidReadScope();
  return { und };
}

function metadataDetail(db: Db, kind: 'project' | 'manuscript', id: string) {
  const snapshot = publicMetadata(readMetadata(db, kind, id));
  const { description, revision, lifecycleGeneration, objectLanguages, workingLanguages } =
    snapshot;
  const common = {
    kind,
    id,
    title: publicTitle(snapshot.title),
    description,
    revision,
    lifecycleGeneration,
    objectLanguages,
    workingLanguages,
  };
  if (kind === 'project') return { ...common, languageDisplays: snapshot.languageDisplays ?? [] };
  const { createdAt, source, relations } = snapshot;
  return {
    ...common,
    createdAt,
    relations,
    source:
      source && !/[\\/]/.test(source.displayName)
        ? { assetId: source.assetId, displayName: source.displayName }
        : null,
  };
}

function layerDetail(db: Db, layerId: string, active: Set<string>) {
  const { metadata: m, members, hosts, languageUses } = readLayerMetadata(db, layerId);
  if (
    (m.parentId !== null && !active.has(m.parentId)) ||
    hosts.some((h) => !active.has(h.hostLayerId))
  )
    throw new InvalidReadScope();
  return {
    metadata: {
      id: m.id,
      manuscriptId: m.manuscriptId,
      key: m.key,
      name: m.name,
      tierType: m.tierType,
      contentType: m.contentType,
      languageId: m.languageId,
      orthographyId: m.orthographyId,
      orthographyName: m.orthographyName,
      orthographyScriptTag: m.orthographyScriptTag,
      parentId: m.parentId,
      modality: m.modality,
      sortOrder: m.sortOrder,
      isDefault: m.isDefault,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
      bridgeId: m.bridgeId,
      dataCategory: m.dataCategory,
      delimiter: m.delimiter,
    },
    members,
    hosts,
    languageUses,
  };
}

function recordDetail(
  db: Db,
  manuscriptId: string,
  textLayerId: string,
  unitId: string,
  active: Set<string>,
) {
  let context;
  try {
    context = resolveUnitTextContext(db, unitId, textLayerId);
  } catch {
    throw new InvalidReadScope();
  }
  const { unitLayerId } = context;
  if (context.manuscriptId !== manuscriptId || !active.has(unitLayerId))
    throw new InvalidReadScope();
  const { textId, ungrammatical, actualForm, targetForm, forms } = readUnitRecord(db, {
    unitId,
    textLayerId,
    includeForms: true,
  });
  if (forms) assertFormRanges(forms.body, forms.ranges);
  return {
    manuscriptId,
    unitId,
    unitLayerId,
    textLayerId,
    textId,
    ungrammatical,
    actualForm,
    targetForm,
    forms: forms
      ? {
          textId: forms.textId,
          body: forms.body,
          revision: forms.revision,
          ranges: forms.ranges.map(
            ({ id, start, end, side, selected, counterpart, needsReview }) => ({
              id,
              start,
              end,
              side,
              selected,
              counterpart,
              needsReview,
            }),
          ),
        }
      : null,
  };
}

// The caller checks the project grant. Validate all narrower scopes before projecting desktop data.
export function formalDetails(db: Db, scope: DetailScope) {
  const { command, manuscriptId, layerId, unitId } = scope;
  if (
    Object.keys(scope).some(
      (key) => !['command', 'manuscriptId', 'layerId', 'unitId'].includes(key),
    ) ||
    (command !== 'units.record.get' && unitId !== undefined) ||
    (command !== 'layers.metadata.get' && command !== 'units.record.get' && layerId !== undefined)
  )
    throw new InvalidReadScope();
  if (command === 'project.get' || command === 'project.metadata.get') {
    if (manuscriptId !== undefined) throw new InvalidReadScope();
    const identity = getProjectIdentity(db);
    if (!identity) throw new InvalidReadScope();
    const { id, title, createdAt, updatedAt } = identity;
    return command === 'project.get'
      ? { id, title: publicTitle(title), createdAt, updatedAt }
      : metadataDetail(db, 'project', id);
  }
  requireId(manuscriptId);
  if (getManuscript(db, manuscriptId)?.deletedAt !== null) throw new InvalidReadScope();
  if (command === 'manuscripts.metadata.get') return metadataDetail(db, 'manuscript', manuscriptId);
  requireId(layerId);
  const layers = listLayers(db, manuscriptId);
  const active = new Set(layers.map(({ id }) => id));
  if (!active.has(layerId)) throw new InvalidReadScope();
  if (command === 'layers.metadata.get') return layerDetail(db, layerId, active);
  if (command !== 'units.record.get' || layers.find((l) => l.id === layerId)?.modality !== 'text')
    throw new InvalidReadScope();
  requireId(unitId);
  return recordDetail(db, manuscriptId, layerId, unitId, active);
}
