import { createHash } from 'node:crypto';
import type Database from 'better-sqlite3';
import { createUnit, readStoredUnit, type Unit } from './units';
import {
  readRemovedUnit,
  unitTreeContentState,
  insertRemovedUnit,
  deleteUnitTree,
  type RemovedUnit,
} from './unitSpan';
import { writeUnitOrder } from './unitOrder';
type Db = InstanceType<typeof Database>;
export interface UntimedCreateInput {
  layerId: string;
  texts: string[];
  afterIds?: string[];
  parentUnitId?: string | null;
  speakerId?: string | null;
  baseline?: string;
}
export interface OrderRow {
  id: string;
  sort_order: number;
}
export interface UntimedCreateUndo {
  manuscriptId: string;
  layerId: string;
  before: OrderRow[];
  after: OrderRow[];
  trees: RemovedUnit[];
  fingerprint: string;
}
export function layerOrder(db: Db, layerId: string): OrderRow[] {
  return db
    .prepare('SELECT id, sort_order FROM units WHERE layer_id = ? ORDER BY sort_order,id')
    .all(layerId) as OrderRow[];
}
export function untimedInsertPreview(
  db: Db,
  input: Omit<UntimedCreateInput, 'texts' | 'baseline'>,
) {
  const layer = db
    .prepare(
      'SELECT manuscript_id, tier_type, modality FROM layers WHERE id = ? AND deleted_at IS NULL',
    )
    .get(input.layerId) as
    { manuscript_id: string; tier_type: string; modality: string } | undefined;
  if (
    !layer ||
    layer.modality === 'audio' ||
    !['time-aligned', 'time-subdivision'].includes(layer.tier_type)
  )
    throw new Error('layer cannot create untimed units');
  const order = layerOrder(db, input.layerId);
  const selected = new Set(input.afterIds ?? []);
  if (selected.size !== (input.afterIds?.length ?? 0))
    throw new Error('duplicate insertion targets');
  const targets = order
    .filter((row) => selected.has(row.id))
    .map((row) => readStoredUnit(db, row.id)!);
  if (
    targets.length !== selected.size ||
    targets.some((row) => row.parentUnitId !== (input.parentUnitId ?? null))
  )
    throw new Error('insertion targets differ from parent or layer');
  const after = targets.at(-1)?.id ?? order.at(-1)?.id ?? null;
  return {
    manuscriptId: layer.manuscript_id,
    afterId: after,
    baseline: createHash('sha256')
      .update(JSON.stringify([input, order, targets]))
      .digest('hex'),
  };
}
function createdFingerprint(db: Db, trees: RemovedUnit[]): string {
  const material = trees.map((tree) => ({
    tree: unitTreeContentState(readRemovedUnit(db, tree.unit.id, true)),
    children: db
      .prepare('SELECT id FROM units WHERE parent_unit_id = ? ORDER BY id')
      .all(tree.unit.id),
  }));
  return createHash('sha256')
    .update(
      JSON.stringify(material, (key, value) =>
        ['updated_at', 'analysis_generation', 'interlocutor_revision'].includes(key)
          ? undefined
          : value,
      ),
    )
    .digest('hex');
}
function orderMatches(db: Db, layerId: string, expected: OrderRow[]): boolean {
  return JSON.stringify(layerOrder(db, layerId)) === JSON.stringify(expected);
}
export function createUntimedUnits(
  db: Db,
  input: UntimedCreateInput,
): { units: Unit[]; undo: UntimedCreateUndo } {
  return db.transaction(() => {
    if (input.texts.length === 0 || input.texts.some((text) => typeof text !== 'string'))
      throw new Error('batch needs text paragraphs');
    const position = {
      layerId: input.layerId,
      ...(input.afterIds === undefined ? {} : { afterIds: input.afterIds }),
      ...(input.parentUnitId === undefined ? {} : { parentUnitId: input.parentUnitId }),
      ...(input.speakerId === undefined ? {} : { speakerId: input.speakerId }),
    };
    const preview = untimedInsertPreview(db, position);
    if (input.baseline !== undefined && input.baseline !== preview.baseline)
      throw new Error('insertion preview is stale');
    const before = layerOrder(db, input.layerId);
    const created = input.texts.map((text) =>
      createUnit(db, {
        layerId: input.layerId,
        text,
        startMs: null,
        endMs: null,
        parentUnitId: input.parentUnitId ?? null,
        ...(input.speakerId === undefined ? {} : { speakerId: input.speakerId }),
      }),
    );
    const ids = before.map((row) => row.id);
    const seam = preview.afterId === null ? 0 : ids.indexOf(preview.afterId) + 1;
    ids.splice(seam, 0, ...created.map((row) => row.id));
    writeUnitOrder(db, input.layerId, ids);
    const trees = created.map((row) => readRemovedUnit(db, row.id, true));
    const units = created.map((row) => readStoredUnit(db, row.id)!);
    if (units.some((row) => row.startMs !== null || row.endMs !== null))
      throw new Error('untimed creation readback failed');
    return {
      units,
      undo: {
        manuscriptId: preview.manuscriptId,
        layerId: input.layerId,
        before,
        after: layerOrder(db, input.layerId),
        trees,
        fingerprint: createdFingerprint(db, trees),
      },
    };
  })();
}
export function undoUntimedCreate(db: Db, undo: UntimedCreateUndo): Unit[] {
  return db.transaction(() => {
    if (
      !orderMatches(db, undo.layerId, undo.after) ||
      createdFingerprint(db, undo.trees) !== undo.fingerprint
    )
      throw new Error('untimed create undo is stale');
    const units = undo.trees.map((row) => readStoredUnit(db, row.unit.id)!);
    for (const tree of undo.trees) deleteUnitTree(db, tree.unit.id);
    writeUnitOrder(
      db,
      undo.layerId,
      undo.before.map((row) => row.id),
      undo.before.map((row) => row.sort_order),
    );
    return units;
  })();
}
export function redoUntimedCreate(db: Db, undo: UntimedCreateUndo): Unit[] {
  return db.transaction(() => {
    if (!orderMatches(db, undo.layerId, undo.before))
      throw new Error('untimed create redo is stale');
    // Park existing rows, restore stable identities, then settle the frozen order.
    writeUnitOrder(
      db,
      undo.layerId,
      undo.before.map((row) => row.id),
      undo.before.map((_, i) => undo.after.length + i),
    );
    for (const tree of undo.trees) insertRemovedUnit(db, tree);
    writeUnitOrder(
      db,
      undo.layerId,
      undo.after.map((row) => row.id),
      undo.after.map((row) => row.sort_order),
    );
    return undo.trees.map((row) => readStoredUnit(db, row.unit.id)!);
  })();
}
