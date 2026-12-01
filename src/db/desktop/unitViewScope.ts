import { readRemovedUnit } from './unitSpan';
import type Database from 'better-sqlite3';
import type { UnitViewGuard, UnitViewScope } from './operationContract';

type Db = InstanceType<typeof Database>;
interface Row {
  id: string;
  layerId: string;
  parentUnitId: string | null;
  speakerId: string | null;
  startMs: number | null;
  endMs: number | null;
  updatedAt: string;
  layerDeletedAt: string | null;
}

import {
  VIEW_TREE_METHODS as TREES,
  VIEW_BLOCKED_METHODS as BLOCKED,
  VIEW_EDIT_METHODS,
} from '../../desktop/transcriptionViewMethods';
export { VIEW_EDIT_METHODS };

function idsOf(input: Record<string, unknown>): string[] {
  if (Array.isArray(input.unitIds)) return input.unitIds as string[];
  if (typeof input.unitId === 'string') return [input.unitId];
  if (typeof input.leftId === 'string' && typeof input.rightId === 'string')
    return [input.leftId, input.rightId];
  if (typeof input.keepId === 'string' && typeof input.removeId === 'string')
    return [input.keepId, input.removeId];
  return [];
}

/** Full manuscript graph: visibility never changes merge adjacency or dependency discovery. */
function rowsOf(db: Db, manuscriptId: string): Row[] {
  return db
    .prepare(
      `SELECT u.id, u.layer_id AS layerId, u.parent_unit_id AS parentUnitId,
    u.speaker_id AS speakerId, u.start_ms AS startMs, u.end_ms AS endMs, u.updated_at AS updatedAt, l.deleted_at AS layerDeletedAt
    FROM units u JOIN layers l ON l.id = u.layer_id
    WHERE l.manuscript_id = ? ORDER BY u.id`,
    )
    .all(manuscriptId) as Row[];
}

function affected(rows: readonly Row[], method: string, input: Record<string, unknown>): Row[] {
  const ids = new Set(idsOf(input));
  const byId = new Map(rows.map((row) => [row.id, row]));
  if (ids.size === 0 || [...ids].some((id) => !byId.has(id)))
    throw new Error('view targets do not belong to manuscript');
  if (method === 'units.reorder') {
    const layerIds = new Set([...ids].map((id) => byId.get(id)!.layerId));
    for (const row of rows) if (layerIds.has(row.layerId)) ids.add(row.id);
  }
  if (TREES.has(method)) {
    const children = new Map<string, Row[]>();
    for (const row of rows) {
      if (
        row.parentUnitId === null ||
        (method === 'units.moveUnit' && (row.startMs === null || row.endMs === null))
      )
        continue;
      const group = children.get(row.parentUnitId) ?? [];
      group.push(row);
      children.set(row.parentUnitId, group);
    }
    const queue = [...ids];
    for (let index = 0; index < queue.length; index++) {
      for (const row of children.get(queue[index]!) ?? []) {
        if (ids.has(row.id)) continue;
        ids.add(row.id);
        queue.push(row.id);
      }
    }
  } else if (method === 'units.moveEdge') {
    const parent = rows.find((row) => row.id === input.unitId)!;
    const start = input.edge === 'start' ? (input.time as number) : parent.startMs;
    const end = input.edge === 'end' ? (input.time as number) : parent.endMs;
    for (const row of rows) {
      if (
        row.parentUnitId === parent.id &&
        start !== null &&
        end !== null &&
        row.startMs !== null &&
        row.endMs !== null &&
        (row.startMs < start || row.endMs > end)
      )
        ids.add(row.id);
    }
  }
  return rows.filter((row) => ids.has(row.id));
}

/** A preview of existing affected objects; callers must retain it unchanged until submission. */
export function prepareUnitViewEdit(
  db: Db,
  method: string,
  input: Record<string, unknown>,
  viewScope: UnitViewScope,
): UnitViewGuard {
  if (!VIEW_EDIT_METHODS.has(method) || BLOCKED.has(method))
    throw new Error('operation has no unit view preview');
  const targets = affected(rowsOf(db, viewScope.manuscriptId), method, input);
  return {
    viewScope,
    expectedAffectedUnitIds: targets.map((row) => row.id),
    viewBasis: JSON.stringify(targets.map((row) => readRemovedUnit(db, row.id, true))),
  };
}

export function assertUnitViewEdit(
  db: Db,
  method: string,
  input: Record<string, unknown> & UnitViewGuard,
): void {
  const scope = input.viewScope;
  if (!scope || method === 'units.undo' || method === 'units.redo') return;
  if (!VIEW_EDIT_METHODS.has(method))
    throw new Error('view scope is not supported for this operation');
  if (scope.kind === 'speakers' && BLOCKED.has(method))
    throw new Error('restore all speakers before this operation');
  if (BLOCKED.has(method)) {
    const id = typeof input.layerId === 'string' ? input.layerId : undefined;
    const row =
      id === undefined
        ? undefined
        : (db.prepare('SELECT manuscript_id AS manuscriptId FROM layers WHERE id = ?').get(id) as
            { manuscriptId: string } | undefined);
    const point =
      method.startsWith('points.') && typeof input.id === 'string'
        ? (db
            .prepare(
              'SELECT l.manuscript_id AS manuscriptId FROM points p JOIN layers l ON l.id = p.layer_id WHERE p.id = ?',
            )
            .get(input.id) as { manuscriptId: string } | undefined)
        : undefined;
    if (
      (row?.manuscriptId ??
        point?.manuscriptId ??
        (method.startsWith('manuscripts.')
          ? input.id
          : typeof input.unitId === 'string'
            ? (
                db
                  .prepare(
                    'SELECT l.manuscript_id AS id FROM units u JOIN layers l ON l.id = u.layer_id WHERE u.id = ?',
                  )
                  .get(input.unitId) as { id: string } | undefined
              )?.id
            : input.manuscriptId)) !== scope.manuscriptId
    )
      throw new Error('view targets do not belong to manuscript');
    return;
  }
  const targets = affected(rowsOf(db, scope.manuscriptId), method, input);
  if (scope.kind === 'all') return;
  if (
    targets.some(
      (row) =>
        row.layerDeletedAt !== null ||
        (row.speakerId === null
          ? !scope.includeUnassigned
          : !scope.speakerIds.includes(row.speakerId)),
    )
  )
    throw new Error('view excludes hidden unit');
  const actualIds = targets.map((row) => row.id);
  if (
    JSON.stringify(input.expectedAffectedUnitIds) !== JSON.stringify(actualIds) ||
    input.viewBasis !== JSON.stringify(targets.map((row) => readRemovedUnit(db, row.id, true)))
  )
    throw new Error('view edit basis is stale');
}
