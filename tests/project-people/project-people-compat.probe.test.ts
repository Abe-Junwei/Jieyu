// @vitest-environment node
// Only synthetic format-50 projects. No automatic migration or production version registration.
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeAll, expect, it } from 'vitest';
import { openConfiguredFixture } from '../../src/test/desktopConfiguredFixture';
import { openProject } from '../../src/db/desktop/openProject';
import { packages50, readers50, writeLegacy } from './project-people-legacy.probe';
import { importDesktopJym } from '../../src/db/desktop/projectExchange';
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
let old: Awaited<ReturnType<typeof readers50>>;
beforeAll(async () => {
  old = await readers50();
});
it.each(['free text', 'legacy role', 'history', 'other data', 'configuration only'])(
  'guards %s before writing any candidate',
  (kind) => {
    const dir = folder();
    writeLegacy(dir, kind === 'free text' ? 'text' : 'configured');
    const p = old.openProject(dir);
    try {
      expect(p.db.pragma('user_version', { simple: true })).toBe(50);
      if (kind === 'free text') {
        expect(
          p.db.prepare('SELECT addressee FROM units WHERE addressee IS NOT NULL').all(),
        ).toEqual([{ addressee: 'Same' }]);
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
    expect(() => openProject(dir)).toThrow(/not a Jieyu project library/);
    expect(() => old.openProject(dir, ddl)).toThrow(/not a Jieyu project library/);
    expect(digest(dir)).toBe(before);
    const legacy = old.openProject(dir);
    try {
      expect(legacy.db.pragma('foreign_key_check')).toEqual([]);
    } finally {
      legacy.close();
    }
  },
);

it('distinguishes both the header version and the schema, including a same-version change', () => {
  const dir = folder();
  const candidate = openProject(dir, ddl + '\nCREATE TABLE unexpected(value TEXT);');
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

it('rejects a configuration-only legacy package before creating a project', () => {
  const destination = folder();
  const packagePath = join(folder(), 'daily.jym');
  writeFileSync(packagePath, packages50.daily);
  const before = hashFile(packagePath);
  expect(() => importDesktopJym(destination, readFileSync(packagePath))).toThrow(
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
