import type Database from 'better-sqlite3';
import { conversionOptions } from './conversion';
import { InvalidReadScope } from './formalRead';
import { readLayerLanguageMembers } from './layerMetadata';
import { listLayers, listLayerLinks, type Layer } from './layers';
import { getManuscript } from './manuscripts';
import { validateLanguageRanges } from './textLanguageRanges';
import { readTextLanguageState } from './textLanguageWrite';
import { resolveUnitTextContext } from './unitTextLayers';

type Db = InstanceType<typeof Database>;

function valid(id: unknown): id is string {
  return typeof id === 'string' && id.trim() !== '' && !/[\0\uD800-\uDFFF]/u.test(id);
}

function activeLinks(db: Db, manuscriptId: string, layers: Layer[]) {
  const links = listLayerLinks(db, manuscriptId);
  const active = new Set(layers.map(({ id }) => id));
  if (links.some((link) => !active.has(link.layerId) || !active.has(link.hostLayerId)))
    throw new InvalidReadScope();
  return links;
}

function options(db: Db, layer: Layer, layers: Layer[]) {
  const { id: layerId, manuscriptId } = layer;
  if (layer.tierType !== 'time-aligned') {
    const hosts = activeLinks(db, manuscriptId, layers).filter((link) => link.layerId === layerId);
    if (hosts.length !== 1) throw new InvalidReadScope();
  }
  // Historical conversion sources may refer to archived layers. Only present
  // current options and names that are visible in this manuscript.
  const { members, directions, inputName, hostName, updatedAt } = conversionOptions(db, layerId);
  const names = new Set(layers.flatMap(({ name }) => Object.values(name)));
  return {
    manuscriptId,
    layerId,
    inputName,
    hostName,
    updatedAt,
    members,
    directions: directions.map(({ existingNames, ...direction }) => ({
      ...direction,
      existingNames: existingNames.filter((name) => names.has(name)),
    })),
  };
}

function state(db: Db, layer: Layer, unitId: string) {
  const { id: textLayerId, manuscriptId } = layer;
  let context;
  let saved;
  try {
    context = resolveUnitTextContext(db, unitId, textLayerId);
    saved = readTextLanguageState(db, unitId, textLayerId);
  } catch {
    // A missing association text is not prepared as a side effect of reading it.
    throw new InvalidReadScope();
  }
  const members = new Set(readLayerLanguageMembers(db, textLayerId).map((m) => m.languageId));
  const { basis, defaultId, ranges } = saved;
  if (context.manuscriptId !== manuscriptId || !members.has(defaultId))
    throw new InvalidReadScope();
  validateLanguageRanges(basis.baseBody, ranges, members);
  return {
    manuscriptId,
    unitLayerId: context.unitLayerId,
    textLayerId,
    unitId,
    textId: basis.baseTextId,
    revision: basis.baseFormRevision,
    defaultId,
    ranges: ranges.map(({ id, start, end, state, languageId, reason, evidence }) => ({
      id,
      start,
      end,
      state,
      languageId,
      reason,
      evidence: evidence.map(({ languageId, wasExplicit }) => ({ languageId, wasExplicit })),
    })),
  };
}

export function formalLayerLanguages(db: Db, command: string, args: Record<string, string>) {
  const { manuscriptId, layerId, unitId } = args;
  const count = Object.keys(args).length;
  if (!valid(manuscriptId) || getManuscript(db, manuscriptId)?.deletedAt !== null)
    throw new InvalidReadScope();
  const layers = listLayers(db, manuscriptId);
  if (command === 'layers.listLinks' && count === 1) return activeLinks(db, manuscriptId, layers);
  const layer = layers.find((item) => item.id === layerId);
  if (!valid(layerId) || !layer) throw new InvalidReadScope();
  if (command === 'layers.listLanguageMembers' && count === 2)
    return readLayerLanguageMembers(db, layerId);
  if (layer.modality !== 'text' || layer.contentType === 'point') throw new InvalidReadScope();
  if (command === 'layers.conversionOptions' && count === 2) return [options(db, layer, layers)];
  if (command === 'units.language.get' && count === 3 && valid(unitId))
    return [state(db, layer, unitId)];
  throw new InvalidReadScope();
}
