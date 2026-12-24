// @vitest-environment node
// Synthetic files only. The sentinel deliberately does not allocate a release format.
import { hash, seed, ddl, sentinel, person, roles, verifyCodes } from './project-people.probe';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import * as baseline from '../../src/db/desktop/schema';
import { openProject as oldOpen } from '../../src/db/desktop/openProject';
import { openConfiguredFixture as oldFixture } from '../../src/test/desktopConfiguredFixture';
import { reserveCode } from './project-people-serials.probe';
import { withEditReceipt } from '../../src/db/desktop/editReceipts';
import { importDesktopJym as oldImport } from '../../src/db/desktop/projectExchange';

let fixture: typeof oldFixture;
let candidate: typeof import('../../src/db/desktop/openProject');
let backups: typeof import('../../src/db/desktop/dailyBackup');
beforeAll(async () => {
  expect(baseline.DESKTOP_PROJECT_USER_VERSION).toBe(55);
  vi.resetModules();
  vi.doMock('../../src/db/desktop/schema', () => ({
    ...baseline,
    DESKTOP_PROJECT_SCHEMA_SQL: ddl,
    DESKTOP_PROJECT_USER_VERSION: sentinel,
  }));
  fixture = (await import('../../src/test/desktopConfiguredFixture')).openConfiguredFixture;
  candidate = await import('../../src/db/desktop/openProject');
  backups = await import('../../src/db/desktop/dailyBackup');
});
afterAll(() => {
  vi.doUnmock('../../src/db/desktop/schema');
  vi.resetModules();
});
const roots: string[] = [];
function folder() {
  const d = mkdtempSync(join(tmpdir(), 'jieyu-people-probe-'));
  roots.push(d);
  return d;
}
afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
type Db = InstanceType<typeof Database>;
const file = (dir: string) => join(dir, 'project.sqlite');
function read(db: Db) {
  return db
    .prepare(
      `SELECT speaker_id,coalesce(audience,(SELECT group_concat(person_id,',') FROM
 (SELECT person_id FROM unit_recipients WHERE unit_id=u.id ORDER BY person_id)),'unset') AS recipients
 FROM units u ORDER BY start_ms`,
    )
    .all();
}
function check(db: Db) {
  verifyCodes(db);
  expect(db.pragma('foreign_keys', { simple: true })).toBe(1);
  expect(db.pragma('foreign_key_check')).toEqual([]);
  expect(db.pragma('integrity_check', { simple: true })).toBe('ok');
  if (
    db
      .prepare(
        `SELECT 1 FROM units u JOIN unit_recipients r ON u.id=r.unit_id
 WHERE u.speaker_id=r.person_id OR u.audience IS NOT NULL`,
      )
      .get()
  )
    throw Error('invalid recipients');
}
it('rejects stale clients and preserves a genuine daily package with all four scopes', () => {
  const dir = folder(),
    backupDir = folder(),
    destination = folder();
  const p = fixture(dir),
    db = p.db;
  let packagePath: string, identity: string;
  try {
    expect(db.pragma('user_version', { simple: true })).toBe(sentinel);
    const [a, b, c] = seed(p, dir);
    person(db, 'P001', reserveCode(db));
    person(db, 'P002', reserveCode(db), 'Same');
    person(db, 'P003', reserveCode(db), 'Same');
    db.prepare("UPDATE units SET speaker_id='P001' WHERE id=?").run(a);
    db.prepare("INSERT INTO unit_recipients VALUES(?,'P002'),(?,'P003')").run(a, a);
    db.prepare("UPDATE units SET audience='everyone' WHERE id=?").run(b);
    db.prepare("UPDATE units SET audience='unknown' WHERE id=?").run(c);
    roles(db, 'P001');
    db.exec(`INSERT INTO asset_people SELECT id,'P001' FROM project_assets;
    INSERT INTO asset_roles(owner_id,person_id,role) SELECT id,'P001','consultant' FROM project_assets;
    INSERT INTO manuscript_people SELECT id,'P003' FROM manuscripts;
    INSERT INTO manuscript_roles(owner_id,person_id,role) SELECT id,'P003','speaker' FROM manuscripts;`);
    check(db);
    packagePath = backups.saveDailyProjectBackup({
      db,
      folder: dir,
      backupDir,
      now: new Date(2026, 11, 17, 12),
    });
  } finally {
    p.close();
  }
  identity = candidate.readExistingProjectIdentity(dir);
  const before = hash(readFileSync(file(dir)));
  expect(() => oldOpen(dir)).toThrow(/not a Jieyu project library/);
  expect(hash(readFileSync(file(dir)))).toBe(before);
  expect(() => oldImport(folder(), readFileSync(packagePath))).toThrow(/version is unsupported/);
  backups.restoreDailyBackup({
    backupDir,
    day: '2026-12-17',
    destination,
    expectedProjectId: identity,
  });
  for (const path of [dir, destination]) {
    const fresh = execFileSync(
      process.execPath,
      [
        '-e',
        `
      const db = new (require('better-sqlite3'))(process.argv[1], {readonly:true,fileMustExist:true});
      console.log(JSON.stringify(db.prepare('SELECT person_id FROM unit_recipients ORDER BY person_id').pluck().all()));
      db.close();
    `,
        file(path),
      ],
      { encoding: 'utf8' },
    );
    expect(JSON.parse(fresh)).toEqual(['P002', 'P003']);
    const reopened = candidate.openProject(path, ddl, identity);
    try {
      check(reopened.db);
      expect(read(reopened.db)).toEqual([
        { speaker_id: 'P001', recipients: 'P002,P003' },
        ...['everyone', 'unknown', 'unset'].map((recipients) => ({ speaker_id: null, recipients })),
      ]);
      expect(reopened.db.prepare('SELECT person_id,role FROM asset_roles').all()).toEqual([
        { person_id: 'P001', role: 'consultant' },
      ]);
      expect(reopened.db.prepare('SELECT person_id,role FROM manuscript_roles').all()).toEqual([
        { person_id: 'P003', role: 'speaker' },
      ]);
      expect(reopened.db.prepare('SELECT role FROM project_roles ORDER BY role').all()).toEqual([
        { role: 'consultant' },
        { role: 'speaker' },
      ]);
      expect(reopened.db.prepare('SELECT name FROM speakers ORDER BY code').all()).toEqual([
        { name: null },
        { name: 'Same' },
        { name: 'Same' },
      ]);
      expect(readFileSync(join(path, 'a.wav'), 'utf8')).toBe('synthetic');
    } finally {
      reopened.close();
    }
  }
});

it('rolls back late conflicts, retries after reopen, rejects changed intent and illegal edges', () => {
  const dir = folder(),
    p = fixture(dir),
    db = p.db;
  const receipt = {
    operationId: 'batch-1',
    kind: 'probe.assign',
    payload: {
      id: 'P001',
      unitIds: [] as string[],
      action: 'assign',
      expectedSpeakers: [null, null],
    },
    manuscriptId: () => null,
  };
  try {
    const [a, b] = seed(p, dir) as [string, string, ...string[]];
    receipt.payload.unitIds = [a, b];
    person(db, 'P001', reserveCode(db));
    person(db, 'P002', reserveCode(db));
    expect(() => db.exec("UPDATE speakers SET role='speaker'")).toThrow(/no such column/);
    expect(() => db.exec("UPDATE units SET audience='invalid'")).toThrow(/CHECK/);
    expect(() => person(db, 'P003', 'P001')).toThrow(/UNIQUE/);
    const insert = db.prepare('INSERT INTO unit_recipients VALUES(?,?)');
    expect(() => insert.run(a, 'missing')).toThrow(/FOREIGN KEY/);
    expect(() => insert.run('missing', 'P001')).toThrow(/FOREIGN KEY/);
    insert.run(b, 'P001');
    const set = db.prepare("UPDATE units SET speaker_id='P001' WHERE id=?");
    const invoke = () =>
      withEditReceipt(db, receipt, () => {
        set.run(a);
        set.run(b);
        return { changed: [a, b] };
      });
    const before = read(db);
    expect(invoke).toThrow(/identity conflict/);
    expect(read(db)).toEqual(before);
    expect(db.prepare('SELECT 1 FROM edit_receipts').get()).toBeUndefined();
    db.exec('DELETE FROM unit_recipients');
    invoke(); // Simulate losing the first response.
    expect(() => insert.run(a, 'P001')).toThrow(/identity conflict/);
    insert.run(a, 'P002');
    expect(() => insert.run(a, 'P002')).toThrow(/UNIQUE/);
    expect(() => db.exec("UPDATE unit_recipients SET person_id='P001'")).toThrow(
      /identity conflict/,
    );
    expect(() => db.prepare("UPDATE units SET audience='unknown' WHERE id=?").run(a)).toThrow(
      /identity conflict/,
    );
    expect(() => db.exec("UPDATE units SET addressee='free text'")).toThrow(/no such column/);
    expect(() => db.exec("DELETE FROM speakers WHERE id='P002'")).toThrow(/FOREIGN KEY/);
    db.prepare("UPDATE units SET audience='everyone' WHERE id=?").run(b);
    expect(() => insert.run(b, 'P002')).toThrow(/identity conflict/);
    reserveCode(db, 'P099');
    db.exec("UPDATE speakers SET code='P099', code_key='P099' WHERE id='P002'");
    check(db);
  } finally {
    p.close();
  }
  const reopened = candidate.openProject(dir);
  try {
    const again = () => {
      throw Error('executed twice');
    };
    const ids = reopened.db
      .prepare('SELECT id FROM units ORDER BY start_ms LIMIT 2')
      .all()
      .map((row) => (row as { id: string }).id);
    expect(withEditReceipt(reopened.db, receipt, again)).toEqual({ changed: ids });
    expect(() =>
      withEditReceipt(
        reopened.db,
        { ...receipt, payload: { ...receipt.payload, id: 'P002' } },
        again,
      ),
    ).toThrow(/operation id conflict/);
    for (const change of [
      { unitIds: ids.slice(1) },
      { action: 'clear' },
      { expectedSpeakers: ['P002', null] },
    ]) {
      expect(() =>
        withEditReceipt(
          reopened.db,
          { ...receipt, payload: { ...receipt.payload, ...change } },
          again,
        ),
      ).toThrow(/operation id conflict/);
    }
    expect(read(reopened.db).slice(0, 2)).toEqual([
      { speaker_id: 'P001', recipients: 'P002' },
      { speaker_id: 'P001', recipients: 'everyone' },
    ]);
    expect(reopened.db.prepare("SELECT code FROM speakers WHERE id='P002'").get()).toEqual({
      code: 'P099',
    });
    check(reopened.db);
  } finally {
    reopened.close();
  }
});

it('rolls back a whole profile on a late role failure', () => {
  const dir = folder(),
    p = fixture(dir);
  try {
    expect(() =>
      withEditReceipt(
        p.db,
        {
          operationId: 'profile',
          kind: 'probe.save',
          payload: { code: 'P001' },
          manuscriptId: () => null,
        },
        () => {
          person(p.db, 'P001');
          roles(p.db, 'P001');
          p.db.exec("INSERT INTO project_roles(person_id,role) VALUES('absent','speaker')");
        },
      ),
    ).toThrow(/FOREIGN KEY/);
  } finally {
    p.close();
  }
  const q = candidate.openProject(dir);
  try {
    for (const name of ['speakers', 'project_roles', 'edit_receipts'])
      expect(q.db.prepare('SELECT count(*) AS n FROM ' + name).get()).toEqual({ n: 0 });
  } finally {
    q.close();
  }
});
