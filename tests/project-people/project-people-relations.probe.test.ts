// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, it, expect } from 'vitest';
import { openConfiguredFixture } from '../../src/test/desktopConfiguredFixture';
import { openProject } from '../../src/db/desktop/openProject';
import { assignSpeaker } from '../../src/db/desktop/speakerAssign';
import { codeKey, ddl, person, roles, seed, verifyCodes } from './project-people.probe';

let dir: string, p: ReturnType<typeof openConfiguredFixture>;
type Db = typeof p.db;
let closed = false;
function closeFixture() {
  if (!closed) p.close();
  closed = true;
}
beforeEach(() => {
  closed = false;
  dir = mkdtempSync(join(tmpdir(), 'jy-relations-'));
  p = openConfiguredFixture(dir, ddl);
});
afterEach(() => {
  closeFixture();
  rmSync(dir, { recursive: true, force: true });
});
it('requires membership and role terms but lets a project-only person go', () => {
  const { db } = p;
  person(db, 'p');
  roles(db, 'p');
  person(db, 'q');
  const add = db.prepare('INSERT INTO project_roles(person_id,role) VALUES(?,?)');
  for (const term of ['', 'missing', 'topic'])
    expect(() => add.run('p', term)).toThrow(/FOREIGN KEY/);
  expect(() => add.run('q', 'speaker')).toThrow(/FOREIGN KEY/);
  expect(() => db.exec("DELETE FROM participant_terms WHERE id='speaker'")).toThrow(/FOREIGN KEY/);
  db.exec("DELETE FROM speakers WHERE id='p'");
  expect(db.prepare('SELECT * FROM project_members').all()).toEqual([]);
  expect(db.prepare('SELECT * FROM project_roles').all()).toEqual([]);
  expect(db.prepare('SELECT * FROM participant_terms').all()).toHaveLength(3);
});
it('keeps material roles independent and protects each remaining reference', () => {
  const { db } = p;
  const [root] = seed(p, dir);
  person(db, 'p');
  roles(db, 'p');
  db.exec(`INSERT INTO asset_people SELECT id,'p' FROM project_assets;
 INSERT INTO asset_roles(owner_id,person_id,role) SELECT id,'p','consultant' FROM project_assets;
 INSERT INTO manuscript_people SELECT id,'p' FROM manuscripts;
 INSERT INTO manuscript_roles(owner_id,person_id,role) SELECT id,'p','speaker' FROM manuscripts;
 DELETE FROM project_members;`);
  expect(db.prepare('SELECT role FROM asset_roles').all()).toEqual([{ role: 'consultant' }]);
  expect(() => db.exec("UPDATE asset_roles SET role='topic'")).toThrow(/FOREIGN KEY/);
  db.exec('DELETE FROM asset_roles');
  expect(db.prepare('SELECT role FROM manuscript_roles').all()).toEqual([{ role: 'speaker' }]);
  const remove = () => db.exec("DELETE FROM speakers WHERE id='p'");
  db.exec('DELETE FROM manuscript_people');
  expect(db.prepare('SELECT * FROM manuscript_roles').all()).toEqual([]);
  expect(remove).toThrow(/FOREIGN KEY/);
  db.exec("DELETE FROM asset_people; INSERT INTO manuscript_people SELECT id,'p' FROM manuscripts");
  expect(remove).toThrow(/FOREIGN KEY/);
  db.exec('DELETE FROM manuscript_people');
  db.prepare("UPDATE units SET speaker_id='p' WHERE id=?").run(root);
  expect(remove).toThrow(/FOREIGN KEY/);
  db.exec('UPDATE units SET speaker_id=NULL');
  db.prepare("INSERT INTO unit_recipients VALUES(?,'p')").run(root);
  expect(remove).toThrow(/FOREIGN KEY/);
  db.exec('DELETE FROM unit_recipients');
  remove();
});
it('preserves spelling across reopen and rejects normalized collisions and forged keys', () => {
  const { db } = p;
  person(db, 'p', ' Ｐ００１ ');
  for (const code of ['P001', 'p001', '　Ｐ００１'])
    expect(() => person(db, 'q', code)).toThrow(/UNIQUE/);
  for (const code of ['　', 'P\0']) expect(() => person(db, 'q', code)).toThrow(/invalid code/);
  expect(codeKey('É')).toBe(codeKey('e\u0301'));
  expect(codeKey('Straße')).toBe(codeKey('STRASSE'));
  expect(codeKey('ς')).toBe(codeKey('Σ'));
  person(db, 'q', 'P002');
  const rename = db.prepare("UPDATE speakers SET code=?,code_key=? WHERE id='q'");
  expect(() => rename.run('p001', codeKey('p001'))).toThrow(/UNIQUE/);
  rename.run('P003', codeKey('P003'));
  closeFixture();
  const next = openProject(dir, ddl);
  try {
    verifyCodes(next.db);
    expect(next.db.prepare('SELECT code FROM speakers ORDER BY id').all()).toEqual([
      { code: ' Ｐ００１ ' },
      { code: 'P003' },
    ]);
    next.db.exec("UPDATE speakers SET code='p001' WHERE id='q'");
    expect(() => verifyCodes(next.db)).toThrow(/invalid code key/);
  } finally {
    next.close();
  }
});
function effective(db: Db, id: string) {
  const root = db
    .prepare(
      `WITH RECURSIVE ancestors(id,parent_unit_id,audience) AS (
 SELECT id,parent_unit_id,audience FROM units WHERE id=? UNION
 SELECT u.id,u.parent_unit_id,u.audience FROM units u JOIN ancestors a ON u.id=a.parent_unit_id)
 SELECT id,audience FROM ancestors WHERE parent_unit_id IS NULL`,
    )
    .get(id) as { id: string; audience: string | null } | undefined;
  if (!root) throw Error('missing root');
  return (
    root.audience ??
    db
      .prepare('SELECT person_id FROM unit_recipients WHERE unit_id=? ORDER BY person_id')
      .all(root.id)
  );
}
it('reads one recipient set across descendants and blocks child overrides', () => {
  const { db } = p;
  const [root, other] = seed(p, dir) as [string, string, ...string[]];
  person(db, 'p', 'P001', 'Ann');
  person(db, 'q', 'P002', 'Bob');
  const add = db.prepare("INSERT INTO unit_recipients VALUES(?,'p')");
  add.run(root);
  const host = db
    .prepare(
      'SELECT l.id,l.manuscript_id FROM layers l JOIN units u ON u.layer_id=l.id WHERE u.id=?',
    )
    .get(root) as { id: string; manuscript_id: string };
  function create(key: string, startMs: number) {
    const layer = p.layers.create({
      manuscriptId: host.manuscript_id,
      key,
      name: { und: key },
      tierType: 'time-subdivision',
      contentType: 'transcription',
      hosts: [{ hostLayerId: host.id }],
    });
    return p.units.create({
      layerId: layer.id,
      parentUnitId: root,
      startMs,
      endMs: 1000 - startMs,
      text: key,
    }).id;
  }
  const child = create('child', 100),
    leaf = create('leaf', 200);
  const attach = db.prepare('UPDATE units SET parent_unit_id=? WHERE id=?');
  attach.run(child, leaf);
  const scope = db.prepare('UPDATE units SET audience=? WHERE id=?');
  for (const id of [child, leaf]) {
    expect(effective(db, id)).toEqual([{ person_id: 'p' }]);
    expect(() => add.run(id)).toThrow(/identity conflict/);
    expect(() => scope.run('everyone', id)).toThrow(/child cannot/);
    expect(() => attach.run(null, id)).toThrow(/missing parent/);
    expect(() => db.prepare('UPDATE unit_recipients SET unit_id=?').run(id)).toThrow(
      /identity conflict/,
    );
  }
  expect(() => attach.run(other, root)).toThrow(/child cannot/);
  expect(() => attach.run(leaf, child)).toThrow(/invalid inheritance/);
  expect(() => assignSpeaker(db, { speakerId: 'p', unitIds: [root] })).toThrow(
    'speaker recipient conflict',
  );
  expect(() => db.prepare("UPDATE units SET speaker_id='p' WHERE id=?").run(root)).toThrow(
    'identity conflict',
  );
  expect(
    assignSpeaker(db, { speakerId: 'q', unitIds: [root] }).units.map((u) => u.speakerId),
  ).toEqual(['q', 'q', 'q']);
  expect(() => db.prepare('UPDATE units SET speaker_id=NULL WHERE id=?').run(root)).toThrow(
    /FOREIGN KEY/,
  );
  expect(
    db.transaction(() => {
      db.prepare('UPDATE units SET speaker_id=NULL WHERE id=?').run(root);
      db.prepare("INSERT INTO unit_recipients VALUES(?,'q')").run(root);
    }),
  ).toThrow(/FOREIGN KEY/);
  expect(effective(db, leaf)).toEqual([{ person_id: 'p' }]);
  expect(db.prepare('SELECT speaker_id FROM units WHERE id=?').get(root)).toEqual({
    speaker_id: 'q',
  });
  db.exec('DELETE FROM unit_recipients');
  for (const value of ['everyone', 'unknown', null]) {
    scope.run(value, root);
    expect(effective(db, leaf)).toEqual(value ?? []);
  }
  add.run(root);
  closeFixture();
  const next = openProject(dir, ddl);
  try {
    expect(effective(next.db, leaf)).toEqual([{ person_id: 'p' }]);
    expect(next.db.prepare('SELECT unit_id FROM unit_recipients').all()).toEqual([
      { unit_id: root },
    ]);
    expect(next.db.pragma('foreign_key_check')).toEqual([]);
  } finally {
    next.close();
  }
});
