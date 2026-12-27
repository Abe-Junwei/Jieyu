import type Database from 'better-sqlite3';
import { InvalidReadScope } from './formalRead';
import { listLayers } from './layers';
import { getManuscript } from './manuscripts';
import { listContentNotes } from './notes';
import { listPoints } from './points';
import { readUnitTextBody, resolveUnitTextContext } from './unitTextLayers';

type Db = InstanceType<typeof Database>;

export function formalNotes(db: Db, command: string, args: Record<string, string>) {
  const { manuscriptId, layerId, unitId, kind = 'unit' } = args;
  const allowed =
    command === 'points.list'
      ? ['manuscriptId', 'layerId']
      : ['manuscriptId', 'layerId', 'unitId', 'kind'];
  if (
    Object.entries(args).some(
      ([key, value]) =>
        !allowed.includes(key) ||
        typeof value !== 'string' ||
        value.trim() === '' ||
        /[\0\uD800-\uDFFF]/u.test(value),
    ) ||
    manuscriptId === undefined ||
    getManuscript(db, manuscriptId)?.deletedAt !== null
  )
    throw new InvalidReadScope();

  const layers = listLayers(db, manuscriptId);
  if (command === 'points.list') {
    const active = new Set(layers.filter((l) => l.contentType === 'point').map((l) => l.id));
    if (layerId !== undefined && !active.has(layerId)) throw new InvalidReadScope();
    const points = listPoints(db, { manuscriptId, ...(layerId === undefined ? {} : { layerId }) });
    if (points.some((p) => !active.has(p.layerId))) throw new InvalidReadScope();
    return points;
  }
  if (
    command !== 'notes.list' ||
    unitId === undefined ||
    layerId === undefined ||
    (kind !== 'unit' && kind !== 'body')
  )
    throw new InvalidReadScope();
  const layer = layers.find((l) => l.id === layerId);
  if (!layer || (kind === 'body' && layer.modality !== 'text')) throw new InvalidReadScope();
  let context;
  try {
    context = resolveUnitTextContext(db, unitId, layerId);
  } catch {
    throw new InvalidReadScope();
  }
  if (context.manuscriptId !== manuscriptId) throw new InvalidReadScope();

  // Body notes are stored against a text identity, not notes.layer_id. An
  // association layer shares its host unit but must not inherit the host's body notes.
  const unitTextId = kind === 'body' ? readUnitTextBody(db, context).id : null;
  if (kind === 'body' && unitTextId === null) return [];
  const anchorKind = kind === 'body' ? 'unit_text' : 'unit';
  return listContentNotes(db, { manuscriptId, unitId, anchorKind, attachment: 'active' })
    .filter((note) => note.unitTextId === unitTextId)
    .map(({ id, view, content, category, createdAt, updatedAt }) => ({
      id,
      anchorKind,
      manuscriptId,
      layerId: kind === 'body' ? layerId : context.unitLayerId,
      unitId,
      unitTextId,
      view,
      content,
      category,
      createdAt,
      updatedAt,
    }));
}
