import { noteFirstNumber } from './sessionHistory';
import * as inputChecks from './desktopInputChecks';
import type Database from 'better-sqlite3';

type Db = InstanceType<typeof Database>;
const kinds = ['doc', 'aud', 'vid', 'img', 'res'] as const;
type Kind = (typeof kinds)[number];
type Domain = 'asset' | 'manuscript';
type MaterialNumber = { kind: Kind; serial: number; number: string };
const isKind = (v: unknown): v is Kind => kinds.some((k) => k === v);
const codeOk = inputChecks.isProjectShortCode;
const idOk = (v: unknown): v is string =>
  typeof v === 'string' && v.trim() !== '' && !v.includes('\0');
const integer = (v: unknown, min: number): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min;
function invalid(): never {
  throw Error('invalid material identifier');
}
export function material(code: string, kind: Kind, serial: number): MaterialNumber {
  return { kind, serial, number: code + '_' + kind + '_' + String(serial).padStart(4, '0') };
}
export function parseMaterialNumber(input: string, code: string): MaterialNumber | null {
  if (!codeOk(code) || input.length > 37) return null;
  const parts = input.match(/^([a-zA-Z0-9]{1,16})_([a-zA-Z]{3})_([0-9]{4,16})$/);
  if (!parts || parts[1]!.toLowerCase() !== code.toLowerCase()) return null;
  const kind = parts[2]!.toLowerCase(),
    serial = Number(parts[3]);
  if (!isKind(kind) || !integer(serial, 1)) return null;
  const value = material(code, kind, serial);
  return value.number.toLowerCase() === input.toLowerCase() ? value : null;
}

// Temporary B1 gate for the schema-53 baseline. Never accept a partial ledger.
export function hasIdentifierLedger(db: Db): boolean {
  const columns = db
    .prepare(
      `SELECT
    (SELECT count(*) FROM sqlite_master WHERE type='table' AND name IN ('identifier_counters','identifier_origins')) +
    (SELECT count(*) FROM pragma_table_info('project') WHERE name='short_code') +
    (SELECT count(*) FROM pragma_table_info('manuscripts') WHERE name='serial') +
    (SELECT count(*) FROM pragma_table_info('project_assets') WHERE name IN ('serial','number_kind')) AS parts`,
    )
    .get() as { parts: number };
  if (columns.parts !== 0 && columns.parts !== 6) invalid();
  return columns.parts === 6;
}

function state(db: Db) {
  const projects = db.prepare('SELECT id,short_code FROM project').all() as {
    id: string;
    short_code: string;
  }[];
  const project = projects[0];
  if (projects.length !== 1 || !project || !idOk(project.id) || !codeOk(project.short_code))
    invalid();
  const counters = new Map<Kind, number>();
  for (const { kind, high_water } of db
    .prepare('SELECT kind,high_water FROM identifier_counters')
    .all() as { kind: Kind; high_water: number }[]) {
    if (!isKind(kind) || !integer(high_water, 0) || counters.has(kind)) invalid();
    counters.set(kind, high_water);
  }
  if (counters.size !== kinds.length) invalid();
  return { projectId: project.id, code: project.short_code, counters };
}

export function readNumberState(db: Db) {
  const { code, counters } = state(db);
  return { shortCode: code, locked: [...counters.values()].some((n) => n > 0) };
}

export function assertInitialNumbers(db: Db, shortCode: unknown) {
  const current = readNumberState(db);
  if (current.shortCode !== shortCode || current.locked) invalid();
}

export function initializeIdentifierCounters(db: Db, shortCode: string) {
  if (!db.inTransaction) throw Error('creation transaction required');
  const insert = db.prepare('INSERT INTO identifier_counters(kind,high_water) VALUES(?,0)');
  for (const kind of kinds) insert.run(kind);
  assertInitialNumbers(db, shortCode);
}

// Shared by the edit command and history replay; the caller owns the transaction.
export function writeProjectShortCode(
  db: Db,
  projectId: string,
  expectedRevision: number,
  shortCode: string,
) {
  if (!db.inTransaction) throw Error('short code transaction required');
  if (
    !codeOk(shortCode) ||
    !integer(expectedRevision, 0) ||
    expectedRevision >= Number.MAX_SAFE_INTEGER
  )
    invalid();
  const before = state(db);
  if (before.projectId !== projectId || [...before.counters.values()].some((n) => n !== 0))
    invalid();
  const result = db
    .prepare(
      `UPDATE project SET short_code=?,metadata_revision=metadata_revision+1,updated_at=?
    WHERE id=? AND metadata_revision=? AND short_code<>?
    AND NOT EXISTS(SELECT 1 FROM identifier_counters WHERE high_water>0)
    RETURNING metadata_revision`,
    )
    .get(shortCode, new Date().toISOString(), projectId, expectedRevision, shortCode) as
    { metadata_revision: number } | undefined;
  if (result?.metadata_revision !== expectedRevision + 1)
    throw Error('short code revision conflict or unchanged');
  assertInitialNumbers(db, shortCode);
  return result.metadata_revision;
}

// Receipt lookup and object creation must share this transaction with allocation.
export function reserveMaterialNumber(db: Db, kind: Kind): MaterialNumber {
  if (!db.inTransaction) throw Error('allocation transaction required');
  const { projectId, code, counters } = state(db);
  const next = counters.get(kind);
  if (next === undefined || next === Number.MAX_SAFE_INTEGER)
    throw Error('invalid or exhausted counter');
  const serial = db
    .prepare(
      'UPDATE identifier_counters SET high_water=high_water+1 WHERE kind=? AND high_water=? RETURNING high_water',
    )
    .get(kind, next) as { high_water: number } | undefined;
  if (serial?.high_water !== next + 1) invalid();
  if ([...counters.values()].every((n) => n === 0)) noteFirstNumber(db, projectId);
  return material(code, kind, serial.high_water);
}

// Reject string numbers before SQLite affinity can silently coerce the package.
export function checkIdentifierInput(table: string, row: Record<string, unknown>) {
  switch (table) {
    case 'project':
      if (!codeOk(row.short_code)) invalid();
      break;
    case 'identifier_counters':
      if (!isKind(row.kind) || !integer(row.high_water, 0)) invalid();
      break;
    case 'project_assets':
      if (!isKind(row.number_kind) || row.number_kind === 'doc' || !integer(row.serial, 1))
        invalid();
      break;
    case 'manuscripts':
      if (!integer(row.serial, 1)) invalid();
      break;
    case 'identifier_origins':
      for (const col of ['source_project_id', 'source_object_id', 'source_number'])
        if (!idOk(row[col])) invalid();
      if (
        (row.asset_id !== null && !idOk(row.asset_id)) ||
        (row.manuscript_id !== null && !idOk(row.manuscript_id))
      )
        invalid();
      break;
  }
}

export type Origin = {
  asset_id: string | null;
  manuscript_id: string | null;
  relation: 'derived' | 'imported';
  source_project_id: string;
  source_object_id: string;
  source_domain: Domain;
  source_number: string;
};
function assertAcyclic(edges: Map<string, string[]>) {
  // Topological elimination avoids recursion on long derivation chains.
  const degrees = new Map<string, number>();
  for (const key of edges.keys()) degrees.set(key, 0);
  for (const targets of edges.values())
    for (const key of targets) degrees.set(key, (degrees.get(key) ?? 0) + 1);
  const ready = [...degrees.keys()].filter((key) => degrees.get(key) === 0);
  while (ready.length > 0) {
    const node = ready.pop()!;
    degrees.delete(node);
    for (const target of edges.get(node) ?? []) {
      const degree = degrees.get(target)! - 1;
      degrees.set(target, degree);
      if (degree === 0) ready.push(target);
    }
  }
  if (degrees.size > 0) invalid();
}

export function assertIdentifierIntegrity(db: Db) {
  const { projectId, code, counters } = state(db);
  const numbers = new Map<string, string>(),
    owners = new Map<string, string>();
  const objects = db.prepare(
    "SELECT id,'doc' AS kind,serial FROM manuscripts UNION ALL SELECT id,number_kind AS kind,serial FROM project_assets",
  );
  for (const { id, kind, serial } of objects.iterate() as Iterable<{
    id: string;
    kind: Kind;
    serial: number;
  }>) {
    if (!idOk(id) || !isKind(kind) || !integer(serial, 1) || serial > counters.get(kind)!)
      invalid();
    const key = (kind === 'doc' ? 'manuscript:' : 'asset:') + id;
    const value = material(code, kind, serial).number;
    if (numbers.has(key) || owners.has(value)) invalid();
    numbers.set(key, value);
    owners.set(value, key);
  }
  const edges = new Map<string, string[]>();
  for (const row of db.prepare('SELECT * FROM identifier_origins').iterate() as Iterable<Origin>) {
    const host =
      row.asset_id === null ? 'manuscript:' + row.manuscript_id : 'asset:' + row.asset_id;
    if (
      !numbers.has(host) ||
      !idOk(row.source_project_id) ||
      !idOk(row.source_object_id) ||
      !idOk(row.source_number)
    )
      invalid();
    const local = row.source_project_id === projectId;
    const source = parseMaterialNumber(
      row.source_number,
      local ? code : row.source_number.split('_')[0]!,
    );
    if (
      !source ||
      source.number !== row.source_number ||
      row.source_domain !== (source.kind === 'doc' ? 'manuscript' : 'asset')
    )
      invalid();
    if (!local) {
      if (row.relation !== 'imported') invalid();
      continue;
    }
    const key = row.source_domain + ':' + row.source_object_id;
    if (row.relation !== 'derived' || key === host || source.serial > counters.get(source.kind)!)
      invalid();
    // A cleared or intentionally excluded source is a snapshot, not a missing FK.
    if (
      (numbers.has(key) && numbers.get(key) !== source.number) ||
      (owners.has(source.number) && owners.get(source.number) !== key)
    )
      invalid();
    numbers.set(key, source.number);
    owners.set(source.number, key);
    const targets = edges.get(host) ?? [];
    targets.push(key);
    edges.set(host, targets);
  }
  assertAcyclic(edges);
}
