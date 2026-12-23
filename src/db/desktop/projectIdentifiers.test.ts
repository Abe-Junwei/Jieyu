import { editMetadataBatch, replayMetadata } from './projectMetadata';
import { readMetadata } from './metadataSnapshot';
import { checkMetadataUpdate } from './operationContract';
import { ensureProjectIdentity } from './projectIdentity';
import {
  createConfiguredProject,
  configuredProjectDigest,
  createConfiguredManuscript,
} from './projectCreation';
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
  initializeIdentifierCounters,
  readNumberState,
  writeProjectShortCode,
  assertInitialNumbers,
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
function project(d: Db) {
  d.transaction(() => {
    d.exec(`INSERT INTO project(id,title_json,short_code,created_at,updated_at) VALUES('p','{"und":"Field notes"}','Fn','t','t');
    INSERT INTO languages(id,name_json,source_type,created_at,updated_at) VALUES
      ('a','{"und":"A"}','user-custom','t','t'),('b','{"und":"B"}','user-custom','t','t');
    INSERT INTO project_languages VALUES ('p','object','a',NULL,0),('p','working','b',NULL,0);`);
    initializeIdentifierCounters(d, 'Fn');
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
  expect(() => d.transaction(() => initializeIdentifierCounters(d, 'Fn'))()).toThrow();
  expect(manuscript(d, 'a')).toEqual({ kind: 'doc', serial: 1, number: 'Fn_doc_0001' });
  expect(() => manuscript(d, 'a')).toThrow();
  expect(manuscript(d, 'b').serial).toBe(2);
  for (const recursive of [0, 1]) {
    d.pragma('recursive_triggers=' + recursive);
    expect(() =>
      d.exec(
        `INSERT OR REPLACE INTO project(id,title_json,short_code,created_at,updated_at) VALUES('p','{"und":"Title"}','Oops','t','t')`,
      ),
    ).toThrow('project already initialized');
    expect(() => d.exec('DELETE FROM project')).toThrow('project identity required');
    expect(readNumberState(d)).toEqual({ shortCode: 'Fn', locked: true });
  }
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

const creation = {
  operationId: 'project-create',
  projectId: 'p',
  authorizedTarget: '/test',
  title: { und: 'Field notes' },
  shortCode: 'Fn8',
  objectLanguages: [{ languageId: 'a' }],
  workingLanguages: [{ languageId: 'b' }],
  newLanguages: ['a', 'b'].map((draftId) => ({
    draftId,
    definition: { name: { und: draftId }, sourceType: 'user-custom' },
  })),
};
it('creates and reopens an empty numbered project without resetting its later code or counters', () => {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-numbered-project-'));
  roots.push(root);
  const file = join(root, 'project.sqlite');
  const db = open(file);
  expect(() => ensureProjectIdentity(db, 'unexpected')).toThrow('identity is missing');
  const first = createConfiguredProject(db, creation);
  expect(readNumberState(db)).toEqual({ shortCode: 'Fn8', locked: false });
  expect(db.prepare('SELECT count(*) n FROM identifier_counters WHERE high_water=0').get()).toEqual(
    { n: 5 },
  );
  db.close();
  dbs.delete(db);
  const again = open(file, true);
  expect(ensureProjectIdentity(again, 'renamed')).toEqual(first.project);
  assertInitialNumbers(again, 'Fn8');
  expect(createConfiguredProject(again, creation)).toEqual(first);
  const changed = { ...creation, shortCode: 'fn8' };
  expect(configuredProjectDigest(changed)).not.toEqual(configuredProjectDigest(creation));
  expect(() => createConfiguredProject(again, changed)).toThrow('operation id conflict');
  const update = again.transaction((id: string, revision: number, code: string) =>
    writeProjectShortCode(again, id, revision, code),
  );
  const revision = first.metadataRevision;
  expect(() => update('other', revision, 'New')).toThrow();
  expect(() => update('p', revision, 'a_b')).toThrow();
  expect(update('p', revision, 'New')).toBe(revision + 1);
  expect(() => update('p', revision, 'Old')).toThrow();
  expect(() => update('p', revision + 1, 'New')).toThrow();
  expect(() => assertInitialNumbers(again, 'Fn8')).toThrow();
  createManuscript(again, { title: { und: 'First' }, mediaId: null }, 'directText');
  expect(() => assertInitialNumbers(again, 'New')).toThrow();
  expect(() => update('p', revision + 1, 'Fn8')).toThrow();
  expect(() => again.exec("UPDATE project SET short_code='Other'")).toThrow();
  expect(createConfiguredProject(again, creation)).toEqual(first);
  again.close();
  dbs.delete(again);
  const final = open(file, true);
  expect(ensureProjectIdentity(final, 'renamed').id).toBe('p');
  expect(readNumberState(final)).toEqual({ shortCode: 'New', locked: true });
});
it('rejects missing or malformed codes and rolls back initialization on late failure', () => {
  const db = open();
  for (const shortCode of [undefined, null, 1, '', ' Jy', 'a_b', '汉', 'x\0', 'A'.repeat(17)]) {
    expect(() => createConfiguredProject(db, { ...creation, shortCode })).toThrow();
  }
  const { shortCode: _, ...legacy } = creation;
  expect(() => createConfiguredProject(db, legacy)).toThrow('format');
  db.exec(
    "CREATE TRIGGER fail_language BEFORE INSERT ON project_languages BEGIN SELECT RAISE(ABORT,'late failure'); END;",
  );
  expect(() => createConfiguredProject(db, creation)).toThrow('late failure');
  for (const table of ['project', 'identifier_counters', 'edit_receipts', 'languages'])
    expect(db.prepare('SELECT * FROM ' + table).all()).toEqual([]);
});

it('rejects stale project metadata after a code edit and preserves numbers on membership replay', () => {
  const db = open();
  createConfiguredProject(db, creation);
  const { objectLanguages, workingLanguages, revision } = readMetadata(db, 'project', 'p');
  const edit = (expectedRevision: number) =>
    editMetadataBatch(db, [
      {
        kind: 'project',
        input: checkMetadataUpdate(
          {
            id: 'p',
            operationId: 'membership',
            expectedRevision,
            patch: {
              title: 'Updated',
              objectLanguages: [...objectLanguages, ...workingLanguages],
              workingLanguages,
              newLanguages: [],
            },
          },
          true,
        ),
      },
    ]);
  const updated = db.transaction(() => writeProjectShortCode(db, 'p', revision, 'East'))();
  expect(() => edit(revision)).toThrow('metadata revision conflict');
  const frame = edit(updated);
  createManuscript(db, { title: { und: 'First' }, mediaId: null }, 'directText');
  for (const forward of [false, true]) {
    db.transaction(() => replayMetadata(db, frame, forward))();
    expect(readMetadata(db, 'project', 'p').objectLanguages).toHaveLength(forward ? 2 : 1);
    expect(readNumberState(db)).toEqual({ shortCode: 'East', locked: true });
  }
});
