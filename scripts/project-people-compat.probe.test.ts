// @vitest-environment node
// Only synthetic format-50 projects. No automatic migration or production version registration.
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, expect, it, vi } from 'vitest';
import { openConfiguredFixture } from '../src/test/desktopConfiguredFixture';
import { openProject, readExistingProjectIdentity } from '../src/db/desktop/openProject';
import * as baseline from '../src/db/desktop/schema';
import { saveDailyProjectBackup } from '../src/db/desktop/dailyBackup';
import { DESKTOP_PROJECT_USER_VERSION } from '../src/db/desktop/schema';
import { withEditReceipt } from '../src/db/desktop/editReceipts';
import { insertProjectPayload, projectTableNames } from '../src/db/desktop/projectExchangePayload';
import { seed, ddl, sentinel } from './project-people.probe';

const dirs: string[] = [];
function folder() {
  const d = mkdtempSync(join(tmpdir(), 'jy-compat-probe-'));
  dirs.push(d);
  return d;
}
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
const file = (d: string) => join(d, 'project.sqlite');
const digest = (d: string) =>
  createHash('sha256')
    .update(readFileSync(file(d)))
    .digest('hex');
const allowed = new Set([
  'project',
  'languages',
  'project_languages',
  'language_catalog_history',
  'language_display_names',
]);
function copyIfEmpty(dir: string, destination: string) {
  readExistingProjectIdentity(dir);
  const db = new Database(file(dir), { readonly: true, fileMustExist: true });
  try {
    db.exec('BEGIN');
    if (db.prepare('SELECT 1 FROM units WHERE addressee IS NOT NULL').get()) return 'free text';
    if (db.prepare('SELECT 1 FROM speakers WHERE role IS NOT NULL').get()) return 'legacy role';
    if (
      db.prepare('SELECT 1 FROM edit_receipts UNION ALL SELECT 1 FROM diagnostic_deliveries').get()
    )
      return 'history';
    for (const table of projectTableNames(db)) {
      if (!allowed.has(table) && db.prepare('SELECT 1 FROM "' + table + '" LIMIT 1').get())
        return 'other data';
    }
    const copy = openProject(destination, ddl);
    try {
      const tables: Record<string, Record<string, unknown>[]> = {};
      for (const table of projectTableNames(copy.db)) {
        tables[table] = allowed.has(table)
          ? (db.prepare('SELECT * FROM "' + table + '"').all() as Record<string, unknown>[])
          : [];
      }
      copy.db.transaction(() => {
        insertProjectPayload(copy.db, tables);
        copy.db.pragma('user_version=' + sentinel);
      })();
    } finally {
      copy.close();
    }
    return 'configuration only';
  } finally {
    db.close();
  }
}
it.each(['free text', 'legacy role', 'history', 'other data', 'configuration only'])(
  'guards %s before writing any candidate',
  (kind) => {
    const dir = folder(),
      p = openConfiguredFixture(dir);
    try {
      expect(p.db.pragma('user_version', { simple: true })).toBe(50);
      if (kind === 'free text') {
        const [a] = seed(p, dir);
        p.db.prepare("UPDATE units SET addressee='Same' WHERE id=?").run(a);
      }
      if (kind === 'legacy role' || kind === 'other data') {
        p.db
          .prepare(
            "INSERT INTO speakers(id,name,role,created_at,updated_at) VALUES('legacy','Same',?,'t','t')",
          )
          .run(kind === 'legacy role' ? 'speaker' : null);
      }
      if (kind === 'history')
        withEditReceipt(
          p.db,
          { operationId: 'old', kind: 'unitRecord', payload: {}, manuscriptId: () => null },
          () => ({ addressee: 'Same' }),
        );
    } finally {
      p.close();
    }
    const before = digest(dir);
    const dest = folder();
    expect(copyIfEmpty(dir, dest)).toBe(kind);
    expect(existsSync(file(dest))).toBe(kind === 'configuration only');
    expect(() => openProject(dir, ddl)).toThrow(/not a Jieyu project library/);
    expect(digest(dir)).toBe(before);
    const legacy = openProject(dir);
    try {
      expect(legacy.db.pragma('foreign_key_check')).toEqual([]);
    } finally {
      legacy.close();
    }
  },
);

it('distinguishes both the header version and the schema, including a same-version change', () => {
  const dir = folder();
  const candidate = openProject(dir, ddl);
  try {
    expect(candidate.db.pragma('user_version', { simple: true })).toBe(
      DESKTOP_PROJECT_USER_VERSION,
    );
  } finally {
    candidate.close();
  }
  const before = digest(dir);
  expect(() => openProject(dir)).toThrow(/not a Jieyu project library/);
  expect(digest(dir)).toBe(before);
  const other = folder(),
    original = openConfiguredFixture(other);
  try {
    original.db.pragma('user_version=' + sentinel);
  } finally {
    original.close();
  }
  const changed = digest(other);
  expect(() => openProject(other)).toThrow(/not a Jieyu project library/);
  expect(digest(other)).toBe(changed);
});

it('rebuilds a configuration-only copy without dropping generated language history or writing the source', async () => {
  const source = folder(),
    destination = folder();
  const legacy = openConfiguredFixture(source);
  let packagePath: string;
  try {
    packagePath = saveDailyProjectBackup({
      db: legacy.db,
      folder: source,
      backupDir: folder(),
      now: new Date(2026, 11, 17, 12),
    });
  } finally {
    legacy.close();
  }
  const before = digest(source);
  const id = readExistingProjectIdentity(source);
  expect(copyIfEmpty(source, destination)).toBe('configuration only');
  vi.resetModules();
  vi.doMock('../src/db/desktop/schema', () => ({
    ...baseline,
    DESKTOP_PROJECT_SCHEMA_SQL: ddl,
    DESKTOP_PROJECT_USER_VERSION: sentinel,
  }));
  try {
    const candidate = await import('../src/db/desktop/openProject');
    const exchange = await import('../src/db/desktop/projectExchange');
    expect(() => candidate.openProject(source)).toThrow(/not a Jieyu project library/);
    expect(() => exchange.importDesktopJym(folder(), readFileSync(packagePath))).toThrow(
      /version is unsupported/,
    );
    expect(candidate.readExistingProjectIdentity(destination)).toBe(id);
    const next = candidate.openProject(destination, ddl, id);
    try {
      expect(next.db.pragma('user_version', { simple: true })).toBe(sentinel);
    } finally {
      next.close();
    }
  } finally {
    vi.doUnmock('../src/db/desktop/schema');
    vi.resetModules();
  }
  const original = new Database(file(source), { readonly: true, fileMustExist: true });
  try {
    const rebuilt = new Database(file(destination), { readonly: true, fileMustExist: true });
    try {
      expect(rebuilt.prepare('SELECT id FROM project').get()).toEqual({ id });
      for (const table of allowed) {
        const sql = 'SELECT * FROM "' + table + '" ORDER BY rowid';
        expect(rebuilt.prepare(sql).all()).toEqual(original.prepare(sql).all());
      }
      expect(rebuilt.pragma('foreign_key_check')).toEqual([]);
    } finally {
      rebuilt.close();
    }
  } finally {
    original.close();
  }
  expect(digest(source)).toBe(before);
});

it.each(['speaker', 'scope'])('checks the parent inserted after deferred edges: %s', (kind) => {
  const dir = folder(),
    project = openConfiguredFixture(dir, ddl),
    db = project.db;
  try {
    seed(project, dir);
    db.exec("INSERT INTO speakers(id,code,created_at,updated_at) VALUES('p','P001','t','t')");
    expect(() =>
      db.transaction(() => {
        db.exec("PRAGMA defer_foreign_keys=ON; INSERT INTO unit_recipients VALUES('u','p')");
        db.prepare(
          "INSERT INTO units(id,layer_id,speaker_id,audience,start_ms,end_ms,sort_order,created_at,updated_at) SELECT 'u',layer_id,?,?,4100,4200,10,'t','t' FROM units LIMIT 1",
        ).run(kind === 'speaker' ? 'p' : null, kind === 'scope' ? 'unknown' : null);
      })(),
    ).toThrow(/identity conflict/);
    expect(db.prepare('SELECT 1 FROM unit_recipients').get()).toBeUndefined();
  } finally {
    project.close();
  }
});
