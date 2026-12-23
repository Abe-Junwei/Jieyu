import { PAYLOAD_VALIDATION_SQL } from './projectPayloadValidation';
import { checkPeoplePayload } from './peopleIntegrity';
import type { PackageFiles } from './assetOrthography';
import { assertProjectBusinessIntegrity } from './projectIntegrity';
import Database from 'better-sqlite3';
import { DESKTOP_PROJECT_SCHEMA_SQL } from './schema';

type SqliteDatabase = InstanceType<typeof Database>;
type Row = Record<string, unknown>;
const DEFERRED_COLUMNS = ['deleted_at', 'retain_until', 'reminder_shown_at'] as const;
const CATALOG_NUMBERS: Readonly<Record<string, readonly string[]>> = {
  language_observations: [
    'year',
    'literacy_rate',
    'speaker_count_l1',
    'speaker_count_l2',
    'is_preferred',
  ],
  language_distribution_places: ['latitude', 'longitude', 'sort_order'],
};

/** Retention may overwrite only a package accepted by the same SQL/business boundary as restore. */
export function assertCurrentProjectPayload(
  tables: Record<string, Row[]>,
  files?: PackageFiles,
): void {
  const db = new Database(':memory:');
  try {
    db.exec('PRAGMA foreign_keys=ON');
    db.exec(DESKTOP_PROJECT_SCHEMA_SQL + PAYLOAD_VALIDATION_SQL);
    insertProjectPayload(db, tables, files);
  } finally {
    db.close();
  }
}

export function insertProjectPayload(
  db: SqliteDatabase,
  tables: Record<string, Row[]>,
  files?: PackageFiles,
): void {
  const known = new Set(projectTableNames(db));
  for (const name of Object.keys(tables)) {
    if (!known.has(name)) throw new Error('desktop package table is unsupported');
  }
  if (known.size !== Object.keys(tables).length)
    throw new Error('desktop package table set is incomplete');
  checkPeoplePayload(tables, files);
  const order = insertOrder(db, Object.keys(tables));
  const project = tables.project?.[0];
  const revision = project?.form_revision;
  if (
    !Number.isSafeInteger(revision) ||
    (revision as number) < 0 ||
    (tables.unit_texts ?? []).some(
      (row) =>
        !Number.isSafeInteger(row.form_revision) ||
        (row.form_revision as number) < 0 ||
        (row.form_revision as number) > (revision as number),
    )
  )
    throw new Error('desktop package revision is invalid');
  const write = db.transaction(() => {
    db.exec('PRAGMA defer_foreign_keys = ON');
    const deferred: Array<{ table: string; row: Row }> = [];
    const countRole = db.prepare(
      'SELECT COUNT(*) AS n FROM unit_texts WHERE unit_id = ? AND layer_id = ? AND role = ?',
    );
    for (const name of order) {
      const rows = tables[name] ?? [];
      if (rows.length === 0) continue;
      const cols = projectColumnNames(db, name);
      const insert = db.prepare(
        `INSERT INTO ${name} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
      );
      for (const row of rows) {
        if (
          Object.keys(row).length !== cols.length ||
          cols.some((col) => !Object.prototype.hasOwnProperty.call(row, col))
        ) {
          throw new Error('desktop package table shape is unsupported');
        }
        if (
          (name === 'naming_presets' || name === 'naming_prefixes') &&
          cols.some((key) =>
            ['next_number', 'used_high', 'active', 'revision', 'owned_count'].includes(key)
              ? !Number.isSafeInteger(row[key])
              : typeof row[key] !== 'string' || /[\p{Cc}\p{Cs}]/u.test(row[key]),
          )
        )
          throw Error('invalid naming preset payload');
        if (
          name === 'orthography_bridges' &&
          (!Number.isSafeInteger(row.revision) ||
            Number(row.revision) < 0 ||
            typeof row.is_reversible !== 'number' ||
            ['id', 'source_orthography_id', 'target_orthography_id'].some(
              (k) =>
                typeof row[k] !== 'string' || row[k].trim().length === 0 || row[k].includes('\0'),
            ))
        )
          throw Error('invalid bridge payload');
        const numberColumns = CATALOG_NUMBERS[name];
        if (
          numberColumns !== undefined &&
          numberColumns.some((column) => {
            const value = row[column];
            return value !== null && (typeof value !== 'number' || !Number.isFinite(value));
          })
        ) {
          throw new Error('desktop package language values must be numbers');
        }
        const storing = { ...row };
        if (name === 'project') storing.form_revision = 0;
        // Capture inserts bump the owner. Restore the validated counter after all children.
        if (name === 'project_assets') {
          if (!Number.isSafeInteger(row.metadata_revision) || Number(row.metadata_revision) < 0)
            throw new Error('invalid asset metadata revision');
          storing.metadata_revision = 0;
        }
        if (name === 'unit_texts') {
          const unitId = storing.unit_id;
          const layerId = storing.layer_id;
          const role = storing.role;
          if (
            typeof unitId !== 'string' ||
            typeof layerId !== 'string' ||
            typeof role !== 'string'
          ) {
            throw new Error('desktop package is unreadable');
          }
          const existing = countRole.get(unitId, layerId, role) as { n: number };
          if (existing.n !== 0) throw new Error('unit text role is duplicated');
        }
        if (name === 'manuscripts' || name === 'media' || name === 'project_assets') {
          if (name === 'manuscripts') storing.import_retracted = 0;
          deferred.push({ table: name, row });
          for (const col of DEFERRED_COLUMNS) storing[col] = null;
        }
        insert.run(...cols.map((col) => storing[col]));
      }
    }
    const restoreTextRevision = db.prepare('UPDATE unit_texts SET form_revision=? WHERE id=?');
    for (const row of tables.unit_texts ?? []) restoreTextRevision.run(row.form_revision, row.id);
    db.prepare('UPDATE project SET form_revision=? WHERE id=?').run(revision, project!.id);
    const restoreAssetRevision = db.prepare(
      'UPDATE project_assets SET metadata_revision=? WHERE id=?',
    );
    for (const row of tables.project_assets ?? [])
      restoreAssetRevision.run(row.metadata_revision, row.id);
    for (const item of deferred) {
      if (item.table === 'manuscripts') {
        db.prepare(
          'UPDATE manuscripts SET deleted_at=?,retain_until=?,reminder_shown_at=NULL,import_retracted=? WHERE id=?',
        ).run(item.row.deleted_at, item.row.retain_until, item.row.import_retracted, item.row.id);
        continue;
      }
      const statement = db.prepare(
        `UPDATE ${item.table} SET deleted_at=?,retain_until=?,reminder_shown_at=? WHERE id=?`,
      );
      // The package keeps the old shown-at. Import clears it, so that showing cannot authorize a purge.
      statement.run(item.row.deleted_at, item.row.retain_until, null, item.row.id);
    }
    assertProjectBusinessIntegrity(db, files);
    if (db.prepare('PRAGMA foreign_key_check').all().length !== 0)
      throw new Error('desktop package references are invalid');
  });
  write();
}

// Trigger checks that read another table, not visible through foreign keys.
const TRIGGER_DEPENDENCIES: Record<string, string[]> = { unit_texts: ['layer_links'] };

function insertOrder(db: SqliteDatabase, names: string[]): string[] {
  const pending = new Map<string, Set<string>>();
  for (const name of names) {
    const deps = new Set<string>(
      (TRIGGER_DEPENDENCIES[name] ?? []).filter((table) => names.includes(table)),
    );
    const foreignKeys = db.prepare(`PRAGMA foreign_key_list(${name})`).all() as Array<{
      id: number;
      table: string;
      from: string;
      to: string;
    }>;
    const defaults = foreignKeys.filter((key) => key.table === 'layer_languages');
    const defaultEdge =
      name === 'layers' &&
      defaults.length === 2 &&
      defaults[0]?.id === defaults[1]?.id &&
      defaults.some((key) => key.from === 'id' && key.to === 'layer_id') &&
      defaults.some((key) => key.from === 'language_id' && key.to === 'language_id');
    for (const key of foreignKeys) {
      // ADR-0155: only the composite default-member reference is deferred past member insertion.
      if (defaultEdge && key.table === 'layer_languages') continue;
      if (key.table !== name && names.includes(key.table)) deps.add(key.table);
    }
    pending.set(name, deps);
  }
  const ready = names.filter((name) => pending.get(name)?.size === 0);
  const ordered: string[] = [];
  while (ready.length > 0) {
    const next = ready.shift();
    if (next === undefined) break;
    ordered.push(next);
    for (const [name, deps] of pending) {
      if (deps.delete(next) && deps.size === 0) ready.push(name);
    }
  }
  if (ordered.length !== names.length) throw new Error('desktop package table order is cyclic');
  return ordered;
}

export function projectTableNames(db: SqliteDatabase): string[] {
  return (
    db
      .prepare(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      )
      .all() as Array<{ name: string }>
  ).map((row) => row.name);
}

export function projectColumnNames(db: SqliteDatabase, table: string): string[] {
  return (db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>).map(
    (column) => column.name,
  );
}
