// @vitest-environment node
// Only synthetic format-50 projects. No automatic migration or production version registration.
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import { openConfiguredFixture } from '../../src/test/desktopConfiguredFixture';
import { openProject } from '../../src/db/desktop/openProject';
import * as baseline from '../../src/db/desktop/schema';
import { saveDailyProjectBackup } from '../../src/db/desktop/dailyBackup';
import { DESKTOP_PROJECT_USER_VERSION } from '../../src/db/desktop/schema';
import { withEditReceipt } from '../../src/db/desktop/editReceipts';
import { seed, ddl, sentinel, person } from './project-people.probe';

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
const digest = (d: string) => hashFile(file(d));
const hashFile = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex');
let candidate: typeof import('../../src/db/desktop/openProject');
beforeAll(async () => {
  vi.resetModules();
  vi.doMock('../../src/db/desktop/schema', () => ({
    ...baseline,
    DESKTOP_PROJECT_SCHEMA_SQL: ddl,
    DESKTOP_PROJECT_USER_VERSION: sentinel,
  }));
  candidate = await import('../../src/db/desktop/openProject');
});
afterAll(() => {
  vi.doUnmock('../../src/db/desktop/schema');
  vi.resetModules();
});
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
    expect(() => candidate.openProject(dir)).toThrow(/not a Jieyu project library/);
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

it('rejects a configuration-only legacy package before creating a project', async () => {
  const source = folder(),
    destination = folder(),
    legacy = openConfiguredFixture(source);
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
  const before = hashFile(packagePath);
  const exchange = await import('../../src/db/desktop/projectExchange');
  expect(() => exchange.importDesktopJym(destination, readFileSync(packagePath))).toThrow(
    /version is unsupported/,
  );
  expect(existsSync(file(destination))).toBe(false);
  expect(hashFile(packagePath)).toBe(before);
});

it.each(['speaker', 'scope'])('checks the parent inserted after deferred edges: %s', (kind) => {
  const dir = folder(),
    project = openConfiguredFixture(dir, ddl),
    db = project.db;
  try {
    seed(project, dir);
    person(db, 'p', 'P001');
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
