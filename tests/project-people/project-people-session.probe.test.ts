// @vitest-environment node
import { it, expect } from 'vitest';
import { peopleSession } from './project-people-session.probe';
import { folder, sample, reopen, exchange, type Db } from './project-people-fixture.probe';
import type { Command, ProfileFields } from './project-people-command.probe';

const lang = 'synthetic-fixture-language';
const create: Command = {
  action: 'create',
  fields: {
    name: 'Private',
    phone: 'Secret',
    projectRoles: ['r2', 'r1'],
    catalogLanguages: [lang],
  },
};
type Session = ReturnType<typeof peopleSession>;
function seed(db: Db) {
  db.exec(
    "INSERT INTO participant_terms(id,kind,label,name_key) VALUES('r1','role','One','ONE'),('r2','role','Two','TWO')",
  );
  return peopleSession(db);
}
function request(s: Session, command: Command) {
  return { command, basis: s.preview(command).basis };
}
function run(s: Session, op: string, command: Command) {
  return s.execute(op, request(s, command));
}
function move(s: Session, op: string, action: 'undo' | 'redo') {
  return s.execute(op, { action, ticket: s.history()[action]! });
}
const profiles = (db: Db) =>
  db.prepare('SELECT code,name,profile_revision FROM speakers ORDER BY code').all();
const receipts = (db: Db) =>
  db.prepare('SELECT operation_id,result_json FROM edit_receipts ORDER BY operation_id').all();

it('commits one profile, restores its roles, language details and stable ID across edits, history and a complete JYM', () => {
  const dir = folder(),
    dest = folder();
  let id: string, language: unknown, first: ReturnType<typeof request>;
  sample(dir, (db) => {
    const s = seed(db);
    first = request(s, create);
    id = s.execute('create', first).ids[0]!;
    expect(s.execute('create', first)).toEqual({ ids: [id] });
    expect(s.history().undoCount).toBe(1);
    expect(JSON.stringify(receipts(db))).not.toMatch(/Private|Secret/);
    db.exec("UPDATE person_languages SET listening='unknown',reading='not-applicable'");
    language = db.prepare('SELECT * FROM person_languages').get();
    db.prepare('INSERT INTO asset_people SELECT id,? FROM project_assets').run(id);
    db.prepare(
      "INSERT INTO asset_roles(owner_id,person_id,role) SELECT id,?,'r2' FROM project_assets",
    ).run(id);
    const fields: ProfileFields = {
      name: ' Next ',
      code: 'P900000',
      projectRoles: [],
      catalogLanguages: [],
      schoolYears: 0,
    };
    run(s, 'edit', { action: 'edit', id, fields });
    expect(db.prepare('SELECT person_id FROM project_members').all()).toEqual([{ person_id: id }]);
    expect(db.prepare('SELECT role FROM project_roles').all()).toEqual([]);
    expect(db.prepare('SELECT role FROM asset_roles').all()).toEqual([{ role: 'r2' }]);
    const ticket = s.history().undo!;
    expect(run(s, 'no-op', { action: 'edit', id, fields }).ids).toEqual([]);
    expect(s.history().undo).toBe(ticket);
    expect(() => run(s, 'blocked', { action: 'delete', id })).toThrow('FOREIGN KEY');
    expect(s.history().undo).toBe(ticket);
    db.exec('DELETE FROM asset_people');
    move(s, 'back', 'undo');
    expect(db.prepare('SELECT * FROM person_languages').get()).toEqual(language);
    expect(s.execute('back', { action: 'undo', ticket })).toEqual({ ids: [id] });
    expect(() => s.execute('other', { action: 'undo', ticket })).toThrow('stale history');
    move(s, 'forward', 'redo');
    move(s, 'back2', 'undo');
    run(s, 'delete', { action: 'delete', id });
    expect(profiles(db)).toEqual([]);
    move(s, 'restore', 'undo');
    exchange.importDesktopJym(dest, exchange.exportDesktopJym(db, dir, 'backup'));
  });
  for (const path of [dir, dest])
    reopen(path, (db) => {
      const s = peopleSession(db);
      expect(s.execute('create', first)).toEqual({ ids: [id] });
      expect(s.history().undoCount).toBe(0);
      expect(db.prepare('SELECT * FROM person_languages').all()).toEqual([language]);
      expect(
        db.prepare('SELECT role FROM project_roles WHERE person_id=? ORDER BY role').all(id),
      ).toEqual([{ role: 'r1' }, { role: 'r2' }]);
      expect(
        db.prepare('SELECT code,name,phone,school_years FROM speakers WHERE id=?').get(id),
      ).toEqual({ code: 'P001', name: 'Private', phone: 'Secret', school_years: null });
      run(s, 'next', { action: 'create', fields: {} });
      expect(profiles(db)[1]).toMatchObject({ code: 'P002' });
    });
});

it('reverses interleaved edits, redoes creation with the same ID and invalidates the redo branch on a new edit', () => {
  const dir = folder();
  sample(dir, (db) => {
    const s = seed(db);
    const a = run(s, 'a', create).ids[0]!;
    const b = run(s, 'b', { action: 'create', fields: { name: 'Private' } }).ids[0]!;
    const change = (id: string, name: string) =>
      run(s, name, { action: 'edit', id, fields: { name } });
    change(a, 'A1');
    change(b, 'B1');
    change(a, 'A2');
    for (let i = 0; i < 5; i++) move(s, 'undo' + i, 'undo');
    expect(profiles(db)).toEqual([]);
    for (let i = 0; i < 5; i++) move(s, 'redo' + i, 'redo');
    expect(db.prepare('SELECT id,name FROM speakers ORDER BY code').all()).toEqual([
      { id: a, name: 'A2' },
      { id: b, name: 'B1' },
    ]);
    move(s, 'back', 'undo');
    change(b, 'B2');
    expect(s.history().redoCount).toBe(0);
    expect(s.history().undoCount).toBe(5);
  });
  reopen(dir, (db) => {
    expect(profiles(db)).toMatchObject([
      { code: 'P001', name: 'A1' },
      { code: 'P002', name: 'B2' },
    ]);
  });
});

it('rolls back the number, relations, receipt and pending history after late failure on create and undo', () => {
  const dir = folder();
  sample(dir, (db) => {
    const s = seed(db),
      intent = request(s, create);
    const fail = () =>
      db.exec(
        "CREATE TRIGGER fail BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'late failure'); END",
      );
    fail();
    expect(() => s.execute('create', intent)).toThrow('late failure');
    for (const table of [
      'person_serials',
      'speakers',
      'person_languages',
      'project_roles',
      'edit_receipts',
    ])
      expect(db.prepare('SELECT * FROM ' + table).all()).toEqual([]);
    expect(s.history().undoCount).toBe(0);
    db.exec('DROP TRIGGER fail');
    s.execute('create', intent);
    const before = s.history();
    fail();
    expect(() => move(s, 'undo', 'undo')).toThrow('late failure');
    expect(s.history()).toEqual(before);
    expect(receipts(db)).toHaveLength(1);
    db.exec('DROP TRIGGER fail');
    move(s, 'undo', 'undo');
  });
  reopen(dir, (db) => {
    expect(profiles(db)).toEqual([]);
    expect(receipts(db)).toHaveLength(2);
    expect(db.prepare('SELECT serial FROM person_serials').all()).toEqual([{ serial: 1 }]);
  });
});

it('fails closed for unknown, retired or malformed fields, missing terms, stale previews and revoked permissions', () => {
  sample(folder(), (db) => {
    const s = seed(db);
    for (const fields of [
      { role: 'speaker' },
      { languageIds: [lang] },
      { projectRoles: ['r1', 'r1'] },
      { schoolYears: '1' },
      { name: 7 },
      { birthYear: 1.5 },
    ]) {
      expect(() => s.preview({ action: 'create', fields } as Command)).toThrow();
    }
    const command = request(s, create);
    expect(() => s.execute(' ', command)).toThrow('missing operation');
    expect(() => s.execute('x', { command: create, basis: '' })).toThrow('stale');
    expect(() =>
      run(s, 'absent', { action: 'create', fields: { projectRoles: ['not-found'] } }),
    ).toThrow();
    expect(() =>
      run(s, 'absent', { action: 'create', fields: { catalogLanguages: ['not-found'] } }),
    ).toThrow();
    expect(receipts(db)).toEqual([]);
    const id = s.execute('a', command).ids[0]!;
    const old = request(s, { action: 'edit', id, fields: { name: 'late' } });
    db.exec("UPDATE participant_terms SET revision=revision+1 WHERE id='r1'");
    expect(() => s.execute('b', old)).toThrow('stale');
    expect(() => move(s, 'u', 'undo')).toThrow('stale');
    expect(() => s.execute('a', old)).toThrow('operation id conflict');
    s.setWritable(false);
    expect(() => s.execute('a', command)).toThrow('forbidden');
    expect(s.history().undoCount).toBe(0);
    s.setWritable(true);
    expect(() => s.execute('b', old)).toThrow('stale');
    expect(profiles(db)).toMatchObject([{ code: 'P001', name: 'Private' }]);
  });
});
