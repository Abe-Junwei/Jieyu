import { createConfiguredManuscript } from './projectCreation';
import { assertProjectBusinessIntegrity } from './projectIntegrity';
import Database from 'better-sqlite3';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { createManuscript } from './manuscripts';
import { withEditReceipt } from './editReceipts';
import { DESKTOP_PROJECT_SCHEMA_SQL } from './schema';
import { insertProjectPayload, projectTableNames } from './projectExchangePayload';
import {
  assertIdentifierIntegrity,
  parseMaterialNumber,
  reserveMaterialNumber,
} from './projectIdentifiers';

// Only synthetic B1 databases use the candidate DDL until creation/import activate together.
const spec = readFileSync('docs/execution/specs/desktop-fieldwork-identifiers/design.md', 'utf8');
const [columns, guards] = Array.from(spec.matchAll(/^```sql\n([\s\S]*?)^```/gm), (m) =>
  m[1]!.trim(),
);
let ddl = DESKTOP_PROJECT_SCHEMA_SQL;
for (const block of columns!.split('\n\n')) {
  const [name, ...fields] = block.split('\n');
  const marker = 'CREATE TABLE ' + name!.slice(3) + ' (';
  ddl = ddl.replace(marker, marker + fields.join('\n') + ',');
}
type Db = InstanceType<typeof Database>;
const dbs = new Set<Db>();
const roots: string[] = [];
afterEach(() => {
  for (const d of dbs) d.close();
  dbs.clear();
  for (const path of roots.splice(0)) rmSync(path, { recursive: true, force: true });
});
function open(file = ':memory:', existing = false) {
  const d = new Database(file, { fileMustExist: existing });
  dbs.add(d);
  d.pragma('foreign_keys=ON');
  if (!existing) d.exec(ddl + guards);
  return d;
}
// New project input and activation belong to the next creation slice.
function initializeIdentifierCounters(db: Db) {
  const insert = db.prepare('INSERT INTO identifier_counters(kind,high_water) VALUES(?,0)');
  for (const kind of ['doc', 'img', 'aud', 'vid', 'res']) insert.run(kind);
}
function project(d: Db) {
  d.transaction(() => {
    d.exec(`INSERT INTO project(id,title_json,short_code,created_at,updated_at) VALUES('p','{"und":"Field notes"}','Fn','t','t');
    INSERT INTO languages(id,name_json,source_type,created_at,updated_at) VALUES
      ('a','{"und":"A"}','user-custom','t','t'),('b','{"und":"B"}','user-custom','t','t');
    INSERT INTO project_languages VALUES ('p','object','a',NULL,0),('p','working','b',NULL,0);`);
    initializeIdentifierCounters(d);
  })();
}
function manuscript(d: Db, id: string) {
  return d.transaction(() => {
    const number = reserveMaterialNumber(d, 'doc');
    d.prepare(
      `INSERT INTO manuscripts(id,title_json,serial,created_at,updated_at) VALUES(?,'{"und":"Field notes"}',?,'t','t')`,
    ).run(id, number.serial);
    d.prepare(
      "INSERT INTO manuscript_languages VALUES (?,'object','a',NULL,0),(?,'working','b',NULL,0)",
    ).run(id, id);
    return number;
  })();
}
function payload(d: Db) {
  return Object.fromEntries(
    projectTableNames(d)
      .reverse()
      .map((t) => [t, d.prepare('SELECT * FROM ' + t).all() as Record<string, unknown>[]]),
  );
}
it('requires a caller transaction, rolls back failed allocation and locks the original code', () => {
  const d = open();
  project(d);
  expect(() => reserveMaterialNumber(d, 'doc')).toThrow();
  expect(() => d.transaction(() => initializeIdentifierCounters(d))()).toThrow();
  expect(manuscript(d, 'a')).toEqual({ kind: 'doc', serial: 1, number: 'Fn_doc_0001' });
  expect(() => manuscript(d, 'a')).toThrow();
  expect(manuscript(d, 'b').serial).toBe(2);
  expect(() => d.exec("UPDATE project SET short_code='fn'")).toThrow();
  expect(d.transaction(() => reserveMaterialNumber(d, 'img'))().number).toBe('Fn_img_0001');
  d.exec("UPDATE identifier_counters SET high_water=9007199254740991 WHERE kind='vid'");
  expect(() => d.transaction(() => reserveMaterialNumber(d, 'vid'))()).toThrow();
});
it('keeps case for display and uses numeric serials for lookup and ordering', () => {
  const d = open();
  project(d);
  d.exec("UPDATE identifier_counters SET high_water=9998 WHERE kind='doc'");
  manuscript(d, 'below');
  manuscript(d, 'above');
  expect(parseMaterialNumber('fN_DOC_9999', 'Fn')).toEqual({
    kind: 'doc',
    serial: 9999,
    number: 'Fn_doc_9999',
  });
  expect(parseMaterialNumber('fn_doc_10000', 'Fn')?.serial).toBe(10000);
  for (const s of [
    'xx_doc_0001',
    'fn_doc_0000',
    'fn_doc_1',
    'fn_doc_00001',
    'fn_img_9007199254740992',
    'fn_doc_0001\n',
    'fn_xxx_0001',
  ]) {
    expect(parseMaterialNumber(s, 'Fn')).toBeNull();
  }
  expect(d.prepare('SELECT id FROM manuscripts ORDER BY serial,id').all()).toEqual([
    { id: 'below' },
    { id: 'above' },
  ]);
});
it('restores same-project provenance without source entity, reopens and continues after the high water mark', () => {
  const d = open();
  project(d);
  manuscript(d, 'a');
  manuscript(d, 'b');
  d.exec(
    "INSERT INTO identifier_origins VALUES(NULL,'b','derived','p','manuscript','a','Fn_doc_0001')",
  );
  assertIdentifierIntegrity(d);
  d.exec(
    "DELETE FROM manuscript_languages WHERE manuscript_id='a';DELETE FROM manuscripts WHERE id='a';UPDATE identifier_counters SET high_water=12 WHERE kind='doc'",
  );
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-b1-'));
  roots.push(dir);
  const path = join(dir, 'target.sqlite');
  const target = open(path);
  insertProjectPayload(target, payload(d));
  target.close();
  dbs.delete(target);
  const reopened = open(path, true);
  assertProjectBusinessIntegrity(reopened);
  expect(
    reopened.prepare('SELECT source_object_id,source_number FROM identifier_origins').get(),
  ).toEqual({ source_object_id: 'a', source_number: 'Fn_doc_0001' });
  expect(manuscript(reopened, 'c').number).toBe('Fn_doc_0013');
  expect(reopened.pragma('foreign_key_check')).toEqual([]);
});
it('rejects raw coercion, missing unused counters and stale or cyclic provenance, leaving an empty target', () => {
  const d = open();
  project(d);
  manuscript(d, 'a');
  manuscript(d, 'b');
  d.exec(
    "INSERT INTO identifier_origins VALUES(NULL,'b','derived','p','manuscript','a','Fn_doc_0001')",
  );
  const target = open();
  const mutations: Array<(p: ReturnType<typeof payload>) => void> = [
    (p) => {
      p.identifier_counters = p.identifier_counters!.filter((x) => x.kind !== 'res');
    },
    (p) => {
      p.manuscripts![0]!.serial = '1';
    },
    (p) => {
      p.identifier_counters![0]!.high_water = '2';
    },
    (p) => {
      p.project![0]!.short_code = 42;
    },
    (p) => {
      p.identifier_origins![0]!.source_number = 'Fn_doc_0002';
    },
    (p) => {
      p.identifier_origins![0]!.source_object_id = 'b';
    },
    (p) => {
      p.identifier_origins![0]!.source_number = 'Fn_doc_0003';
    },
    (p) => {
      p.identifier_origins![0]!.source_domain = 'asset';
    },
    (p) => {
      p.identifier_origins!.push({
        ...p.identifier_origins![0]!,
        manuscript_id: 'a',
        source_object_id: 'b',
        source_number: 'Fn_doc_0002',
      });
    },
  ];
  for (const mutate of mutations) {
    const p = payload(d);
    mutate(p);
    expect(() => insertProjectPayload(target, p)).toThrow();
    expect(target.prepare('SELECT count(*) AS n FROM project').get()).toEqual({ n: 0 });
  }
});

it('allocates once in the real manuscript writer and rolls back the number if receipt construction fails', () => {
  const d = open();
  project(d);
  const payload = { title: { und: 'First' }, mediaId: null };
  const create = (op: string, fail = false) =>
    withEditReceipt(
      d,
      {
        operationId: op,
        kind: 'createText',
        payload,
        manuscriptId: (m: { id: string }) => {
          if (fail) throw Error('receipt failed');
          return m.id;
        },
      },
      () => createManuscript(d, payload, 'directText'),
    );
  const first = create('create-once');
  expect(create('create-once')).toEqual(first);
  expect(() => create('failed', true)).toThrow('receipt failed');
  const second = create('next');
  expect(d.prepare('SELECT id,serial FROM manuscripts ORDER BY serial').all()).toEqual([
    { id: first.id, serial: 1 },
    { id: second.id, serial: 2 },
  ]);
});

it('reopens a configured manuscript with both language roles and replays the original receipt once', () => {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-configured-id-'));
  roots.push(root);
  const file = join(root, 'candidate.sqlite');
  const input = {
    encodingVersion: 1,
    operationId: 'create-configured',
    title: { und: 'First' },
    mode: 'text',
    assetId: null,
    objectLanguages: [{ languageId: 'a', orthographyId: null }],
    workingLanguages: [{ languageId: 'b', orthographyId: null }],
    newLanguages: [],
    fieldValues: {},
  };
  const d = open(file);
  project(d);
  const first = createConfiguredManuscript(d, input);
  assertProjectBusinessIntegrity(d);
  d.close();
  dbs.delete(d);
  const again = open(file, true);
  assertProjectBusinessIntegrity(again);
  expect(createConfiguredManuscript(again, input)).toEqual(first);
  expect(() => createConfiguredManuscript(again, { ...input, title: { und: 'changed' } })).toThrow(
    'operation id conflict',
  );
  expect(again.prepare('SELECT id,serial FROM manuscripts').all()).toEqual([
    { id: first.manuscript.id, serial: 1 },
  ]);
  expect(
    again.prepare("SELECT high_water FROM identifier_counters WHERE kind='doc'").get(),
  ).toEqual({ high_water: 1 });
  expect(
    again.prepare('SELECT role,language_id FROM manuscript_languages ORDER BY role').all(),
  ).toEqual([
    { role: 'object', language_id: 'a' },
    { role: 'working', language_id: 'b' },
  ]);
});
it('rejects partial schemas even if both ledger tables are missing', () => {
  const d = open();
  project(d);
  d.exec('DROP TABLE identifier_origins');
  expect(() => assertProjectBusinessIntegrity(d)).toThrow('invalid material identifier');
  d.exec('DROP TABLE identifier_counters');
  expect(() => assertProjectBusinessIntegrity(d)).toThrow('invalid material identifier');
  expect(() => createManuscript(d, { title: { und: 'new' }, mediaId: null })).toThrow(
    'invalid material identifier',
  );
});
