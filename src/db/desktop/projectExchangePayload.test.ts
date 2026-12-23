import { PAYLOAD_VALIDATION_SQL } from './projectPayloadValidation';
import Database from 'better-sqlite3';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { DESKTOP_PROJECT_SCHEMA_SQL } from './schema';
import { insertProjectPayload, projectTableNames } from './projectExchangePayload';
import { exportDesktopManuscriptJyt } from './projectExchange';

type SqliteDatabase = InstanceType<typeof Database>;
type Payload = Record<string, Record<string, unknown>[]>;
const roots: string[] = [];
const handles: SqliteDatabase[] = [];
afterEach(() => {
  for (const db of handles.splice(0)) db.close();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function open(file = ':memory:') {
  const db = new Database(file);
  handles.push(db);
  db.exec('PRAGMA foreign_keys = ON');
  db.exec(DESKTOP_PROJECT_SCHEMA_SQL);
  return db;
}
function seeded(): SqliteDatabase {
  const db = open();
  db.transaction(() => {
    db.exec(`INSERT INTO project (id,title_json,created_at,updated_at) VALUES ('p','{"und":"Field notes"}','t','t');
      INSERT INTO languages (id,name_json,source_type,created_at,updated_at) VALUES
        ('a','{"und":"Karang"}','user-custom','t','t'),('b','{"und":"Other"}','user-custom','t','t');
      INSERT INTO orthographies (id,language_id,name_json,created_at,updated_at) VALUES ('oa','a','{"und":"A"}','t','t');
      INSERT INTO project_languages (project_id,role,language_id,orthography_id,sort_order) VALUES ('p','object','a','oa',0),('p','object','b',NULL,1),('p','working','b',NULL,0);
      INSERT INTO manuscripts (id,title_json,created_at,updated_at) VALUES ('m','{"und":"Clip"}','t','t'),('other','{"und":"Other"}','t','t');
      INSERT INTO manuscript_languages VALUES ('m','object','a',NULL,0),('m','working','b',NULL,0),('other','object','b',NULL,0),('other','working','b',NULL,0);
      INSERT INTO layers (id,manuscript_id,key,name_json,tier_type,content_type,language_id,sort_order,created_at,updated_at)
        VALUES ('l','m','tx','{"und":"Text"}','time-aligned','transcription','a',0,'t','t');
      INSERT INTO layer_languages VALUES ('l','a','oa',0),('l','b',NULL,1);`);
  })();
  return db;
}
function snapshot(db: SqliteDatabase): Payload {
  return Object.fromEntries(
    projectTableNames(db).map((table) => [
      table,
      db.prepare(`SELECT * FROM ${table}`).all() as Record<string, unknown>[],
    ]),
  );
}
function expectEmpty(db: SqliteDatabase) {
  expect(db.prepare('SELECT id FROM project').all()).toEqual([]);
  expect(db.prepare('SELECT id FROM languages').all()).toEqual([]);
  expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  expect(db.prepare('PRAGMA foreign_keys').get()).toEqual({ foreign_keys: 1 });
}

it('restores multilingual data through the production payload writer and reopens it', () => {
  const payload = snapshot(seeded());
  const root = mkdtempSync(join(tmpdir(), 'jieyu-language-payload-'));
  roots.push(root);
  const file = join(root, 'project.sqlite');
  const db = open(file);
  insertProjectPayload(db, payload);
  db.close();
  handles.splice(handles.indexOf(db), 1);
  const reopened = new Database(file);
  handles.push(reopened);
  expect(snapshot(reopened)).toEqual(payload);
  expect(reopened.prepare('SELECT iso6393 FROM languages WHERE id=?').get('a')).toEqual({
    iso6393: null,
  });
  expect(reopened.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
});

it('rejects an omitted empty table or changed row columns rather than filling defaults', () => {
  const payload = snapshot(seeded());
  delete payload.layer_links;
  const db = open();
  expect(() => insertProjectPayload(db, payload)).toThrow('table set is incomplete');
  expectEmpty(db);
  const badColumns = snapshot(seeded());
  delete badColumns.project![0]!.metadata_revision;
  expect(() => insertProjectPayload(db, badColumns)).toThrow('table shape is unsupported');
  expectEmpty(db);
});

it('rolls back every inserted row when the deferred default member is absent', () => {
  const payload = snapshot(seeded());
  payload.layer_languages = payload.layer_languages!.filter((row) => row.language_id !== 'a');
  const db = open();
  expect(() => insertProjectPayload(db, payload)).toThrow('references are invalid');
  expectEmpty(db);
});

it('retains orthography-language constraints during restore', () => {
  const payload = snapshot(seeded());
  payload.layer_languages![1]!.orthography_id = 'oa';
  const db = open();
  expect(() => insertProjectPayload(db, payload)).toThrow('references are invalid');
  expectEmpty(db);
});

it('refuses unknown cycles and does not defer a different layers/member reference', () => {
  const db = open();
  db.exec(
    'CREATE TABLE extra_a (id TEXT PRIMARY KEY, b TEXT REFERENCES extra_b(id)); CREATE TABLE extra_b (id TEXT PRIMARY KEY, a TEXT REFERENCES extra_a(id));',
  );
  expect(() => insertProjectPayload(db, snapshot(db))).toThrow('table order is cyclic');
  expectEmpty(db);
  const changed = new Database(':memory:');
  handles.push(changed);
  changed.exec(
    'CREATE TABLE layers (id TEXT PRIMARY KEY, member TEXT REFERENCES layer_languages(language_id)); CREATE TABLE layer_languages (language_id TEXT PRIMARY KEY, layer_id TEXT REFERENCES layers(id));',
  );
  expect(() => insertProjectPayload(changed, snapshot(changed))).toThrow('table order is cyclic');
});

it('selected-manuscript packages retain text origin but exclude unknown receipts and other manuscripts', () => {
  const db = seeded();
  const receipt = db.prepare('INSERT INTO edit_receipts VALUES (?, ?, ?, ?, ?, ?, ?)');
  for (const [id, manuscriptId] of [
    ['project-op', null],
    ['selected-op', 'm'],
    ['other-op', 'other'],
  ])
    receipt.run(id, 'createText', 'a'.repeat(64), 'p', manuscriptId, '{}', 't');
  receipt.run('future-op', 'futureKind', 'a'.repeat(64), 'p', 'm', '{}', 't');
  receipt.run('future-asset', 'assets.future', 'a'.repeat(64), 'p', 'm', '{}', 't');
  const bytes = exportDesktopManuscriptJyt(db, ['m']);
  const data = JSON.parse(strFromU8(unzipSync(bytes)['data/project.json']!)) as { tables: Payload };
  expect(data.tables.edit_receipts).toEqual([
    expect.objectContaining({
      kind: 'createText',
      manuscript_id: 'm',
      result_json: 'null',
      digest: '0'.repeat(64),
      operation_id: expect.not.stringMatching(/-op$/),
    }),
  ]);
  expect(data.tables.manuscript_languages?.map((row) => row.manuscript_id)).toEqual(['m', 'm']);
  expect(data.tables.layer_languages?.map((row) => row.language_id)).toEqual(['a', 'b']);
  expect(data.tables.project_languages).toHaveLength(3);
});

it('matches the project insert constraints for arbitrary package order and speaker groups', () => {
  const original = seeded();
  const validation = seeded();
  validation.exec(PAYLOAD_VALIDATION_SQL);
  const writers = [original, validation].map((db) => {
    for (const id of ['a', 'b', 'unset']) {
      db.prepare(
        "INSERT INTO speakers(id,code,code_key,created_at,updated_at) VALUES (?,?,?,'t','t')",
      ).run(id, id, id);
    }
    return db.prepare(
      "INSERT INTO units(id,layer_id,sort_order,start_ms,end_ms,speaker_id,created_at,updated_at) VALUES (?,'l',?,?,?,?,'t','t')",
    );
  });
  let id = 0;
  function insert(order: number, start: number | null, end: number | null, speaker: string | null) {
    id++;
    const outcomes = writers.map((writer) => {
      try {
        writer.run(String(id), order, start, end, speaker);
        return 'accepted';
      } catch (error) {
        return (error as Error).message;
      }
    });
    expect(outcomes[1], JSON.stringify({ order, start, end, speaker })).toEqual(outcomes[0]);
    return outcomes[0];
  }
  expect(insert(6, 30, 50, null)).toBe('accepted');
  expect(insert(1, 0, 10, null)).toBe('accepted');
  expect(insert(3, null, null, null)).toBe('accepted');
  expect(insert(4, 10, 30, null)).toBe('accepted');
  expect(insert(5, 10, 60, 'unset')).toBe('accepted');
  expect(insert(2, 5, 40, null)).toMatch(/overlap/);
  expect(insert(7, 31, 45, null)).toMatch(/overlap/);
  expect(insert(2, 11, 12, 'b')).toMatch(/sort order/);
  expect(insert(7, 29, 31, 'a')).toMatch(/sort order/);
  expect(insert(8, 60, null, null)).toMatch(/CHECK/);
  expect(insert(1, 0, 5, 'a')).toMatch(/UNIQUE/);
  let seed = 73;
  const random = (limit: number) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % limit;
  };
  for (let group = 0; group < 40; group++) {
    for (const db of [original, validation]) db.exec('DELETE FROM units');
    for (let i = 0; i < 32; i++) {
      const start = random(41);
      const speaker = ['a', 'b', null, 'unset'][random(4)] ?? null;
      if (random(7) === 0) insert(random(30), null, null, speaker);
      else insert(random(30), start, start + 1 + random(8), speaker);
    }
  }
});
