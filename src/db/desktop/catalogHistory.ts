import type Database from 'better-sqlite3';
import { editDigest, withEditReceipt } from './editReceipts';
import { rememberHistoryFrame } from './sessionHistory';
import { getProjectIdentity } from './projectIdentity';

type Db = InstanceType<typeof Database>;
const tables = {
  language: 'languages',
  orthography: 'orthographies',
  'orthography-bridge': 'orthography_bridges',
} as const;
const details = ['language_display_names', 'language_aliases', 'language_catalog_history'] as const;
type Target = keyof typeof tables;
type Row = Record<string, string | number | null>;
type Snapshot = { row: Row; details: Row[][]; fields: Row[] };
export interface CatalogUndo {
  id: string;
  target: Target;
  before: Snapshot | null;
  after: Snapshot;
}
function snapshot(db: Db, target: Target, id: string): Snapshot | null {
  const row = db.prepare(`SELECT * FROM ${tables[target]} WHERE id=?`).get(id) as Row | undefined;
  if (!row) return null;
  return {
    row,
    details:
      target === 'language'
        ? details.map(
            (table) =>
              db.prepare(`SELECT * FROM ${table} WHERE language_id=? ORDER BY id`).all(id) as Row[],
          )
        : [],
    fields: db
      .prepare(
        'SELECT * FROM custom_field_values WHERE target_type=? AND target_id=? ORDER BY definition_id',
      )
      .all(target, id) as Row[],
  };
}
type CatalogKind =
  | 'languageEnsure'
  | 'languageUpdate'
  | 'orthographyCreate'
  | 'orthographyUpdate'
  | 'bridgeCreate'
  | 'bridgeUpdate';
export function editCatalog<T extends { id: string }>(
  db: Db,
  sessionId: string,
  kind: CatalogKind,
  target: Target,
  input: { operationId?: string; id?: string },
  write: (created: () => void) => T,
): T {
  const { operationId, ...payload } = input;
  return withEditReceipt(db, { operationId, kind, payload, manuscriptId: () => null }, () => {
    const before = kind.endsWith('Update') ? snapshot(db, target, input.id!) : null;
    let inserted = false;
    const result = write(() => {
      inserted = true;
    });
    if (kind === 'languageEnsure' && !inserted) return result;
    const after = snapshot(db, target, result.id);
    if (!after) throw new Error('catalog readback failed');
    if (editDigest('catalog', { value: before }) !== editDigest('catalog', { value: after })) {
      const project = getProjectIdentity(db);
      if (!project) throw new Error('project is missing');
      rememberHistoryFrame(
        sessionId,
        { kind: 'catalog', undo: { id: result.id, target, before, after } },
        [`project/${project.id}`],
      );
    }
    return result;
  });
}
function insert(
  db: Db,
  table: (typeof tables)[Target] | (typeof details)[number] | 'custom_field_values',
  row: Row,
) {
  const columns = Object.keys(row);
  db.prepare(
    `INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`,
  ).run(...Object.values(row));
}
export function replayCatalog(db: Db, undo: CatalogUndo, forward: boolean) {
  const { id, target } = undo,
    table = tables[target];
  const expected = forward ? undo.before : undo.after,
    next = forward ? undo.after : undo.before;
  if (
    editDigest('catalog', { value: snapshot(db, target, id) }) !==
    editDigest('catalog', { value: expected })
  )
    throw new Error('catalog history is stale');
  if (target === 'language' && expected)
    for (const detail of details) db.prepare(`DELETE FROM ${detail} WHERE language_id=?`).run(id);
  if (!next) {
    db.prepare('DELETE FROM custom_field_values WHERE target_type=? AND target_id=?').run(
      target,
      id,
    );
    db.prepare(`DELETE FROM ${table} WHERE id=?`).run(id);
  } else {
    if (!expected) {
      insert(db, table, next.row);
      for (const field of next.fields) insert(db, 'custom_field_values', field);
    } else {
      const column =
        target === 'language'
          ? 'name_json'
          : target === 'orthography'
            ? 'script_tag'
            : 'rules_json';
      db.prepare(`UPDATE ${table} SET ${column}=?,updated_at=? WHERE id=?`).run(
        next.row[column],
        next.row.updated_at,
        id,
      );
    }
    next.details.forEach((rows, index) => {
      for (const row of rows) insert(db, details[index]!, row);
    });
  }
  if (
    editDigest('catalog', { value: snapshot(db, target, id) }) !==
    editDigest('catalog', { value: next })
  )
    throw new Error('catalog replay readback failed');
}
