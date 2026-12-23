import { unitTextPayloadSql } from './unitTextIdentity';
import { temporaryOrder } from './unitOrder';
import type Database from 'better-sqlite3';
import { assertRemovableLayer, assertRestoredConversion } from './layerUndoGuard';
import { editDigest } from './editReceipts';

type Db = InstanceType<typeof Database>;
type Row = Record<string, string | number | null>;
const layerTables = {
  layers: { keys: ['id'], scope: 'manuscript_id = ?' },
  layer_links: { keys: ['id'], scope: 'manuscript_id = ?' },
  layer_lane_locks: {
    keys: ['layer_id', 'speaker_id'],
    scope: 'layer_id IN (SELECT id FROM layers WHERE manuscript_id = ?)',
  },
  layer_languages: {
    keys: ['layer_id', 'language_id'],
    scope: 'layer_id IN (SELECT id FROM layers WHERE manuscript_id = ?)',
  },
  units: { keys: ['id'], scope: 'layer_id IN (SELECT value FROM json_each(?))', material: true },
  points: { keys: ['id'], scope: 'layer_id IN (SELECT value FROM json_each(?))', material: true },
  unit_texts: {
    keys: ['id'],
    scope: 'layer_id IN (SELECT value FROM json_each(?))',
    material: true,
  },
  unit_text_language_ranges: {
    keys: ['id'],
    scope: 'layer_id IN (SELECT value FROM json_each(?))',
    material: true,
  },
  unit_text_language_evidence: {
    keys: ['id'],
    scope: 'layer_id IN (SELECT value FROM json_each(?))',
    material: true,
  },
  unit_text_drafts: {
    keys: ['unit_id', 'layer_id'],
    scope: 'layer_id IN (SELECT value FROM json_each(?))',
    material: true,
  },
  custom_field_values: {
    keys: ['target_type', 'target_id', 'definition_id'],
    scope: "target_type = 'layer' AND target_id IN (SELECT id FROM layers WHERE manuscript_id = ?)",
  },
} as const;
type LayerTable = keyof typeof layerTables;
type Snapshot = Record<LayerTable, Row[]>;
interface RowChange {
  table: LayerTable;
  before: Row | undefined;
  after: Row | undefined;
}
export interface LayerHistoryChange {
  manuscriptId: string;
  changes: RowChange[];
}

const tables = Object.keys(layerTables) as LayerTable[];
function rowDigest(row: Row | undefined): string {
  if (row === undefined) return '';
  const {
    updated_at: _timestamp,
    form_revision: _revision,
    interlocutor_revision: _identityRevision,
    ...state
  } = row;
  return editDigest('layer history', state);
}

function snapshot(db: Db, manuscriptId: string, migration?: string[]): Snapshot {
  const materials = JSON.stringify(
    migration ??
      (
        db.prepare('SELECT id FROM layers WHERE manuscript_id=?').all(manuscriptId) as {
          id: string;
        }[]
      ).map((r) => r.id),
  );
  return {
    layers: rows(db, 'layers', manuscriptId),
    layer_links: rows(db, 'layer_links', manuscriptId),
    layer_lane_locks: rows(db, 'layer_lane_locks', manuscriptId),
    layer_languages: rows(db, 'layer_languages', manuscriptId),
    custom_field_values: rows(db, 'custom_field_values', manuscriptId),
    units: migration ? rows(db, 'units', JSON.stringify(migration)) : [],
    points: migration ? rows(db, 'points', JSON.stringify(migration)) : [],
    unit_texts: rows(db, 'unit_texts', materials),
    unit_text_language_ranges: rows(db, 'unit_text_language_ranges', materials),
    unit_text_language_evidence: rows(db, 'unit_text_language_evidence', materials),
    unit_text_drafts: rows(db, 'unit_text_drafts', materials),
  };
}

function rows(db: Db, table: LayerTable, manuscriptId: string): Row[] {
  return db
    .prepare(`SELECT * FROM ${table} WHERE ${layerTables[table].scope}`)
    .all(manuscriptId) as Row[];
}

export function layerManuscript(db: Db, layerId: string): string {
  const row = db.prepare('SELECT manuscript_id FROM layers WHERE id=?').get(layerId) as
    { manuscript_id: string } | undefined;
  if (!row) throw new Error('layer is missing');
  return row.manuscript_id;
}

export function captureLayerChange<T>(
  db: Db,
  manuscriptId: string,
  run: () => T,
  migration?: string[],
) {
  return db.transaction(() => {
    const before = snapshot(db, manuscriptId, migration);
    const value = run();
    const after = snapshot(db, manuscriptId, migration);
    const changes: RowChange[] = [];
    for (const table of tables) {
      const key = (row: Row) =>
        JSON.stringify(layerTables[table].keys.map((column) => row[column]));
      const first = new Map(before[table].map((row) => [key(row), row]));
      const last = new Map(after[table].map((row) => [key(row), row]));
      for (const id of new Set([...first.keys(), ...last.keys()])) {
        const previous = first.get(id);
        const next = last.get(id);
        if (rowDigest(previous) !== rowDigest(next))
          changes.push({ table, before: previous, after: next });
      }
    }
    return { value, undo: { manuscriptId, changes } satisfies LayerHistoryChange };
  })();
}

export function replayLayerChange(db: Db, edit: LayerHistoryChange, redo: boolean): void {
  try {
    db.transaction(() => {
      const expected = redo ? 'before' : 'after';
      const result = redo ? 'after' : 'before';
      const condition = (table: LayerTable) =>
        layerTables[table].keys.map((key) => `${key}=?`).join(' AND ');
      const ids = (edit: RowChange) =>
        layerTables[edit.table].keys.map((key) => (edit.before ?? edit.after)![key]);
      for (const change of edit.changes) {
        const current = db
          .prepare(`SELECT * FROM ${change.table} WHERE ${condition(change.table)}`)
          .get(...ids(change));
        if (rowDigest(current as Row | undefined) !== rowDigest(change[expected]))
          throw new Error('layer undo is stale');
      }
      const affected = edit.changes.filter(
        (item) => item[result] === undefined && item.table === 'layers',
      );
      for (const change of affected) {
        const id = ids(change)[0];
        assertRemovableLayer(db, String(id), edit.changes, expected);
        const known = new Set(
          edit.changes
            .filter((c) => c.table === 'custom_field_values')
            .map((c) => rowDigest(c[expected])),
        );
        for (const row of rows(db, 'custom_field_values', edit.manuscriptId))
          if (row.target_id === id && !known.has(rowDigest(row)))
            throw Error('layer undo is stale');
      }
      for (const change of edit.changes) {
        if (change[expected] === undefined) continue;
        if (change.table === 'units' || change.table === 'unit_texts' || change.table === 'points')
          continue;
        if (change.table !== 'layers') {
          db.prepare(`DELETE FROM ${change.table} WHERE ${condition(change.table)}`).run(
            ...ids(change),
          );
        } else if (change[expected]?.is_default === 1 && change[expected]?.deleted_at === null) {
          db.prepare('UPDATE layers SET is_default=0 WHERE id=?').run(...ids(change));
        }
      }
      // A shared spelling owns text, never its host units. Only remove rows
      // checked against the captured snapshot, after their ranges and before the layer.
      for (const item of edit.changes)
        if (
          item.table === 'unit_texts' &&
          item[result] === undefined &&
          affected.some((layer) => layer[expected]?.id === item[expected]?.layer_id)
        )
          db.prepare('DELETE FROM unit_texts WHERE id=? AND layer_id=?').run(
            ids(item)[0],
            item[expected]!.layer_id,
          );
      for (const change of affected)
        db.prepare('DELETE FROM layers WHERE id=?').run(...ids(change));
      const moving = edit.changes.filter((item) => item.table === 'units');
      const layers = new Set(moving.map((item) => item[expected]?.layer_id));
      for (const layerId of layers) {
        if (typeof layerId !== 'string') throw new Error('layer units undo is stale');
        const members = moving.filter((item) => item[expected]?.layer_id === layerId);
        const start = Math.max(
          temporaryOrder(db, layerId, members.length),
          ...moving.map((item) => Number(item[result]?.sort_order ?? 0) + 1),
        );
        if (!Number.isSafeInteger(start + members.length))
          throw new Error('unit order capacity exceeded');
        // Keep temporary sort positions out of the time and overlap triggers until final placement.
        const park = db.prepare(
          'UPDATE units SET sort_order=?, start_ms=NULL, end_ms=NULL WHERE id=?',
        );
        members.forEach((item, at) => park.run(start + at, ids(item)[0]));
      }
      for (const table of tables) {
        for (const change of edit.changes.filter((item) => item.table === table)) {
          const row = change[result];
          if (row === undefined) continue;
          // Replaying ownership must not write the generated speaker key or rewind a later identity edit.
          const columns = Object.keys(row).filter(
            (column) =>
              column !== 'form_revision' &&
              column !== 'speaker_key' &&
              column !== 'interlocutor_revision',
          );
          if (
            (table === 'layers' ||
              table === 'units' ||
              table === 'points' ||
              table === 'unit_texts') &&
            change[expected] !== undefined
          ) {
            const patch = columns.filter((column) => column !== 'id');
            db.prepare(
              `UPDATE ${table} SET ${patch.map((key) => `${key}=?`).join(',')} WHERE id=?`,
            ).run(...patch.map((key) => row[key]), row.id);
          } else {
            db.prepare(
              `INSERT INTO ${table} (${columns.join(',')})
              VALUES (${columns.map(() => '?').join(',')})`,
            ).run(...columns.map((key) => row[key]));
          }
        }
      }
      for (const item of edit.changes)
        if (
          item.table === 'layers' &&
          item[expected] === undefined &&
          typeof item[result]?.conversion_source_json === 'string'
        )
          assertRestoredConversion(db, String(item[result]!.id));
      // Recheck the restored default against the independently editable catalog.
      const touched = new Set<string>();
      for (const change of edit.changes) {
        if (change.table === 'layers' || change.table === 'layer_languages')
          touched.add(String(ids(change)[0]));
      }
      if (
        touched.size > 0 &&
        db
          .prepare(
            `
        SELECT 1 FROM layers l
        LEFT JOIN layer_languages m ON m.layer_id=l.id AND m.language_id=l.language_id
        LEFT JOIN orthography_bridges b ON b.id=l.bridge_id
        WHERE l.id IN (SELECT value FROM json_each(?)) AND l.bridge_id IS NOT NULL
          AND (b.id IS NULL OR coalesce(b.status,'active')<>'active'
            OR b.source_orthography_id IS NOT m.orthography_id)
        LIMIT 1
      `,
          )
          .get(JSON.stringify([...touched])) !== undefined
      )
        throw new Error('layer bridge does not match its orthography');
      const stranded = db.prepare(`
        SELECT 1 FROM units
        WHERE units.layer_id = @host AND @layer <> @host
          AND NOT EXISTS (SELECT 1 FROM layer_links WHERE layer_id = @layer AND host_layer_id = @host)
          AND (
            EXISTS (SELECT 1 FROM unit_texts WHERE unit_id = units.id AND layer_id = @layer AND ${unitTextPayloadSql()}) OR
            EXISTS (SELECT 1 FROM unit_text_drafts WHERE unit_id = units.id AND layer_id = @layer)
          ) LIMIT 1
      `);
      for (const change of edit.changes) {
        const previous = change[expected];
        if (change.table !== 'layer_links' || previous === undefined) continue;
        if (stranded.get({ layer: previous.layer_id, host: previous.host_layer_id }) !== undefined)
          throw new Error('layer host still carries text or drafts');
      }
      for (const change of edit.changes) {
        const link = change[expected];
        if (change.table !== 'layer_links' || link === undefined) continue;
        db.prepare(
          `DELETE FROM unit_texts WHERE layer_id=@layer
          AND unit_id IN(SELECT id FROM units WHERE layer_id=@host)
          AND NOT EXISTS(SELECT 1 FROM layer_links WHERE layer_id=@layer AND host_layer_id=@host)
          AND NOT ${unitTextPayloadSql()}
          AND NOT EXISTS(SELECT 1 FROM unit_text_drafts d WHERE d.unit_id=unit_texts.unit_id AND d.layer_id=@layer)`,
        ).run({ layer: link.layer_id, host: link.host_layer_id });
      }
    })();
  } catch (error) {
    throw new Error('layer undo is stale', { cause: error });
  }
}
