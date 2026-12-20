import { rejectPendingSourceEdit } from './sourceAlignmentGuard';
import { randomUUID } from 'node:crypto';
import type Database from 'better-sqlite3';
import { DEFAULT_VAD_SEGMENTATION_PARAMS } from '../../utils/vadWorkerInferenceUtils';
import { ENERGY_VAD_DEFAULTS } from '../../services/VadService';
import { MAX_AUTO_SEGMENT_RANGES } from './operationContract';
import { writeUnitFieldValues } from './customFields';
import { secToMs } from './timeMs';
import {
  readRemovedUnit,
  deleteUnitTree,
  unitTreeContentState,
  type RemovedUnit,
} from './unitSpan';
import { getUnit } from './units';

type Db = InstanceType<typeof Database>;
export interface AutoSegmentRange {
  startMs: number;
  endMs: number;
}

interface AutoSegmentScope {
  manuscriptId: string;
  layerId: string;
  mediaId: string;
  durationMs: number;
}

export interface UnitAutoSegmentInput extends AutoSegmentScope {
  engine: 'silero' | 'energy';
  candidates: AutoSegmentRange[];
}

export interface AutoSegmentUndo {
  manuscriptId: string;
  scope: AutoSegmentScope;
  trees: RemovedUnit[];
}

interface LayerRow {
  id: string;
  start: number | null;
  end: number | null;
  order: number;
}

function listTarget(db: Db, scope: AutoSegmentScope): LayerRow[] {
  const target = db
    .prepare(
      `SELECT m.id AS mediaId, m.duration
     FROM layers l JOIN manuscripts s ON s.id = l.manuscript_id
     JOIN media m ON m.id = (SELECT media_id FROM project_assets WHERE id=s.asset_id) AND m.deleted_at IS NULL
     WHERE l.id = ? AND s.id = ? AND l.deleted_at IS NULL AND s.deleted_at IS NULL
       AND l.tier_type = 'time-aligned' AND l.content_type = 'transcription'`,
    )
    .get(scope.layerId, scope.manuscriptId) as { mediaId: string; duration: number } | undefined;
  if (
    !target ||
    target.mediaId !== scope.mediaId ||
    secToMs(target.duration) !== scope.durationMs
  ) {
    throw new Error('auto segment target is stale');
  }
  return db
    .prepare(
      `SELECT id, start_ms AS start, end_ms AS end, sort_order AS 'order'
     FROM units WHERE layer_id = ? ORDER BY sort_order`,
    )
    .all(scope.layerId) as LayerRow[];
}

function occupiedRanges(rows: readonly LayerRow[]): AutoSegmentRange[] {
  const occupied: AutoSegmentRange[] = [];
  for (const row of rows) {
    if (row.start === null || row.end === null) continue;
    const last = occupied.at(-1);
    if (last && row.start <= last.endMs) last.endMs = Math.max(last.endMs, row.end);
    else occupied.push({ startMs: row.start, endMs: row.end });
  }
  return occupied;
}

function fillGaps(input: UnitAutoSegmentInput, occupied: AutoSegmentRange[]): AutoSegmentRange[] {
  const minMs = secToMs(
    input.engine === 'silero'
      ? DEFAULT_VAD_SEGMENTATION_PARAMS.minDurationSec
      : ENERGY_VAD_DEFAULTS.minDurationSec,
  );
  const candidates = [...input.candidates].sort((a, b) =>
    a.startMs === b.startMs ? b.endMs - a.endMs : a.startMs - b.startMs,
  );
  const out: AutoSegmentRange[] = [];
  let first = 0;
  for (const candidate of candidates) {
    let start = Math.max(candidate.startMs, out.at(-1)?.endMs ?? 0);
    const end = Math.min(candidate.endMs, input.durationMs);
    if (start >= end) continue;
    while (occupied[first] && occupied[first]!.endMs <= start) first++;
    for (let i = first; i < occupied.length && start < end; i++) {
      const block = occupied[i]!;
      if (block.startMs >= end) break;
      if (block.startMs - start >= minMs) out.push({ startMs: start, endMs: block.startMs });
      start = Math.max(start, block.endMs);
    }
    if (end - start >= minMs) out.push({ startMs: start, endMs: end });
    if (out.length > MAX_AUTO_SEGMENT_RANGES) throw new Error('auto segment batch is too large');
  }
  return out;
}

type NewRow = AutoSegmentRange & { id: string; createdAt: string };

/** Shift each existing row at most once, backwards so the unique sort key never collides. */
function insertRows(db: Db, layerId: string, rows: LayerRow[], inserts: NewRow[]): void {
  let next = 0;
  const orders: number[] = [];
  const shifts: { id: string; order: number }[] = [];
  for (const row of rows) {
    if (row.start !== null) {
      while (inserts[next] && inserts[next]!.startMs < row.start) {
        orders.push(row.order + next++);
      }
    }
    if (next > 0) shifts.push({ id: row.id, order: row.order + next });
  }
  const tailStart = (rows.at(-1)?.order ?? -1) + 1;
  while (next < inserts.length) orders.push(tailStart + next++);
  const reorder = db.prepare('UPDATE units SET sort_order = ? WHERE id = ?');
  for (const shift of shifts.reverse()) reorder.run(shift.order, shift.id);
  const insert = db.prepare(
    `INSERT INTO units (id, layer_id, start_ms, end_ms, sort_order, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  for (const [i, row] of inserts.entries()) {
    insert.run(row.id, layerId, row.startMs, row.endMs, orders[i], row.createdAt, row.createdAt);
    writeUnitFieldValues(db, row.id, undefined);
  }
}

function readCreated(db: Db, id: string) {
  const unit = getUnit(db, id);
  if (!unit) throw new Error('auto segment readback failed');
  return unit;
}

/** Invoked inside the receipt transaction. */
export function createAutoSegments(db: Db, input: UnitAutoSegmentInput) {
  rejectPendingSourceEdit(db, input.manuscriptId);
  const { manuscriptId, layerId, mediaId, durationMs } = input;
  const scope = { manuscriptId, layerId, mediaId, durationMs };
  const rows = listTarget(db, scope);
  const createdAt = new Date().toISOString();
  const inserts = fillGaps(input, occupiedRanges(rows)).map((range) => ({
    ...range,
    id: randomUUID(),
    createdAt,
  }));
  insertRows(db, layerId, rows, inserts);
  return {
    units: inserts.map(({ id }) => readCreated(db, id)),
    undo: { manuscriptId, scope, trees: inserts.map(({ id }) => readRemovedUnit(db, id, true)) },
  };
}

function snapshot(db: Db, id: string) {
  const tree = readRemovedUnit(db, id, true);
  return withoutOrder(tree);
}

function withoutOrder(tree: RemovedUnit) {
  return {
    ...unitTreeContentState(tree),
    unit: { ...tree.unit, sort_order: 0, updated_at: '', interlocutor_revision: 0 },
  };
}

/** The session ledger calls both replays inside its shared atomic undo/redo transaction. */
export function undoAutoSegments(db: Db, undo: AutoSegmentUndo) {
  const rows = listTarget(db, undo.scope);
  const ids = new Set(undo.trees.map(({ unit }) => unit.id));
  const exists = new Set(rows.map((row) => row.id));
  const hasChildren = db.prepare('SELECT 1 FROM units WHERE parent_unit_id = ? LIMIT 1');
  if (
    undo.trees.some(
      (tree) =>
        !exists.has(tree.unit.id) ||
        hasChildren.get(tree.unit.id) !== undefined ||
        JSON.stringify(snapshot(db, tree.unit.id)) !== JSON.stringify(withoutOrder(tree)),
    )
  ) {
    throw new Error('auto segment undo is stale');
  }
  const units = undo.trees.map(({ unit }) => readCreated(db, unit.id));
  for (const id of ids) deleteUnitTree(db, id);
  let removed = 0;
  const reorder = db.prepare('UPDATE units SET sort_order = ? WHERE id = ?');
  for (const row of rows) {
    if (ids.has(row.id)) removed++;
    else if (removed > 0) reorder.run(row.order - removed, row.id);
  }
  return units;
}

export function redoAutoSegments(db: Db, undo: AutoSegmentUndo) {
  const rows = listTarget(db, undo.scope);
  const occupied = occupiedRanges(rows);
  const inserts = undo.trees.map(({ unit }) => ({
    id: unit.id,
    startMs: unit.start_ms!,
    endMs: unit.end_ms!,
    createdAt: unit.created_at,
  }));
  let first = 0;
  for (const range of inserts) {
    while (occupied[first] && occupied[first]!.endMs <= range.startMs) first++;
    if (occupied[first] && occupied[first]!.startMs < range.endMs) {
      throw new Error('auto segment redo is stale');
    }
  }
  insertRows(db, undo.scope.layerId, rows, inserts);
  return inserts.map(({ id }) => readCreated(db, id));
}
