import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, describe, expect, it } from 'vitest';
import { parseDesktopFormatFreezeRecord } from './formatFreeze';
import { DESKTOP_PROJECT_SCHEMA_SQL, DESKTOP_PROJECT_USER_VERSION } from './schema';
import { openProject } from './openProject';
import { ensureProjectLanguage } from './catalog';

// ADR-0174 is a format contract, not a production migrator or a new write entry.
const contract = readFileSync(
  'docs/adr/0174-source-alignment-format-and-backup-contract.md',
  'utf8',
);
const sql = `${contract.match(/```sql\n([\s\S]*?)```/)?.[1]?.trim() ?? ''}\n`;
const roots: string[] = [];
type SqliteDatabase = InstanceType<typeof Database>;
const connections = new Set<SqliteDatabase>();
const T = '2026-12-07T00:00:00.000Z';

function folder(): string {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-alignment-format-'));
  roots.push(root);
  return root;
}

function connect(file: string): SqliteDatabase {
  const db = new Database(file);
  connections.add(db);
  db.exec('PRAGMA foreign_keys = ON');
  return db;
}

function candidate(file = ':memory:'): SqliteDatabase {
  const db = connect(file);
  db.exec(DESKTOP_PROJECT_SCHEMA_SQL);
  for (const id of ['original', 'target']) {
    db.prepare(
      'INSERT INTO media(id,relpath,sha256,filename,duration,created_at) VALUES (?,?,?,?,?,?)',
    ).run(id, `${id}.wav`, id, `${id}.wav`, id === 'original' ? 1800 : 600, T);
    db.prepare(
      "INSERT INTO project_assets(id,media_id,media_qualification_status,display_name,created_at,updated_at) VALUES (?,?,'ready',?,?,?)",
    ).run(id, id, id, T, T);
  }
  for (const id of ['ms', 'other']) {
    db.prepare(
      `INSERT INTO manuscripts(id,title_json,asset_id,created_at,updated_at)
       VALUES (?,'{"und":"Synthetic"}','target',?,?)`,
    ).run(id, T, T);
  }
  const language = ensureProjectLanguage(db, {
    id: 'fixture-language',
    name: { und: 'Synthetic' },
    sourceType: 'user-custom',
  });
  db.transaction(() => {
    db.prepare(
      `INSERT INTO layers(id,manuscript_id,key,name_json,tier_type,content_type,language_id,sort_order,created_at,updated_at)
       VALUES ('layer','ms','transcription','{"und":"Synthetic"}','time-aligned','transcription',?,0,?,?)`,
    ).run(language.id, T, T);
    db.prepare('INSERT INTO layer_languages(layer_id,language_id,sort_order) VALUES (?,?,0)').run(
      'layer',
      language.id,
    );
  })();
  db.prepare(
    `INSERT INTO units(id,layer_id,start_ms,end_ms,sort_order,created_at,updated_at)
     VALUES ('unit','layer',603000,608000,0,?,?)`,
  ).run(T, T);
  return db;
}

function pending(db: SqliteDatabase, offset = -600000, original: string | null = 'original') {
  db.prepare(
    `INSERT INTO manuscript_source_alignments
     (id,manuscript_id,original_asset_id,offset_ms,created_at,updated_at) VALUES ('alignment','ms',?,?,?,?)`,
  ).run(original, offset, T, T);
}

afterEach(() => {
  for (const db of connections) db.close();
  connections.clear();
  for (const root of roots) rmSync(root, { recursive: true, force: true });
  roots.length = 0;
});

describe('source alignment P0 frozen format contract', () => {
  it('keeps the P0 increment and pins the production schema to the freeze record', () => {
    const hash = (value: string) => createHash('sha256').update(value).digest('hex');
    const record = parseDesktopFormatFreezeRecord(
      JSON.parse(readFileSync('src/db/desktop/formatFreeze.record.json', 'utf8')),
    );
    const baseline = contract.match(/基线 DDL SHA-256：`([a-f0-9]{64})`/)?.[1];
    expect(hash(sql)).toBe(contract.match(/增量 SHA-256：`([a-f0-9]{64})`/)?.[1]);
    expect(hash(DESKTOP_PROJECT_SCHEMA_SQL)).toBe(record.schemaSha256);
    expect(hash(DESKTOP_PROJECT_SCHEMA_SQL)).not.toBe(baseline);
    expect(record.userVersion).toBe(DESKTOP_PROJECT_USER_VERSION);
    const db = candidate();
    expect(db.prepare('PRAGMA table_info(manuscript_source_alignments)').all()).toMatchObject([
      { name: 'id', notnull: 1, pk: 1 },
      { name: 'manuscript_id', notnull: 1 },
      { name: 'original_asset_id', notnull: 0 },
      { name: 'offset_ms', notnull: 1, dflt_value: '0' },
      { name: 'revision', notnull: 1, dflt_value: '0' },
      { name: 'created_at', notnull: 1 },
      { name: 'updated_at', notnull: 1 },
    ]);
    expect(db.prepare('PRAGMA foreign_key_list(manuscript_source_alignments)').all()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          table: 'manuscripts',
          from: 'manuscript_id',
          on_delete: 'NO ACTION',
        }),
        expect.objectContaining({
          table: 'project_assets',
          from: 'original_asset_id',
          on_delete: 'NO ACTION',
        }),
      ]),
    );
  });

  it('keeps one signed offset and protects the original identity independently of the target', () => {
    const db = candidate();
    pending(db);
    expect(() => pending(db)).toThrow();
    expect(() =>
      db
        .prepare(
          `INSERT INTO manuscript_source_alignments(id,manuscript_id,created_at,updated_at)
       VALUES ('different-alignment','ms',?,?)`,
        )
        .run(T, T),
    ).toThrow();
    expect(() =>
      db.prepare("UPDATE manuscript_source_alignments SET manuscript_id='missing'").run(),
    ).toThrow();
    expect(() => db.prepare("DELETE FROM project_assets WHERE id='original'").run()).toThrow();
    expect(() => db.prepare("DELETE FROM manuscripts WHERE id='ms'").run()).toThrow();
    for (const offset of [-9007199254740991, 0, 9007199254740991])
      db.prepare('UPDATE manuscript_source_alignments SET offset_ms=?').run(offset);
    for (const offset of [0.5, 9007199254740992, -9007199254740992])
      expect(() =>
        db.prepare('UPDATE manuscript_source_alignments SET offset_ms=?').run(offset),
      ).toThrow();
    for (const revision of [-1, 0.5, 9007199254740992])
      expect(() =>
        db.prepare('UPDATE manuscript_source_alignments SET revision=?').run(revision),
      ).toThrow();
    expect(() =>
      db.prepare("UPDATE manuscript_source_alignments SET updated_at='yesterday'").run(),
    ).toThrow();
    expect(() =>
      db
        .prepare("UPDATE manuscript_source_alignments SET updated_at='2026-12-06T00:00:00.000Z'")
        .run(),
    ).toThrow();
    expect(() =>
      db.prepare("UPDATE manuscript_source_alignments SET original_asset_id='missing'").run(),
    ).toThrow();
    db.prepare('DELETE FROM manuscript_source_alignments').run();
    pending(db, 0, null);
    expect(db.prepare('SELECT original_asset_id FROM manuscript_source_alignments').get()).toEqual({
      original_asset_id: null,
    });
  });

  it('stores a separate review flag and leaves formal times unchanged', () => {
    const db = candidate();
    pending(db);
    expect(db.prepare('SELECT source_range_review_required FROM units').get()).toEqual({
      source_range_review_required: 0,
    });
    db.prepare('UPDATE units SET source_range_review_required=1').run();
    for (const value of [-1, 2, 0.5, null])
      expect(() =>
        db.prepare('UPDATE units SET source_range_review_required=?').run(value),
      ).toThrow();
    expect(
      db.prepare('SELECT start_ms,end_ms,source_range_review_required FROM units').get(),
    ).toEqual({ start_ms: 603000, end_ms: 608000, source_range_review_required: 1 });
  });

  it('reads pending, review and original times after closing the SQLite connection', () => {
    const file = join(folder(), 'project.sqlite');
    const db = candidate(file);
    pending(db);
    db.prepare('UPDATE units SET source_range_review_required=1').run();
    db.close();
    connections.delete(db);
    const reopened = connect(file);
    expect(reopened.prepare('SELECT * FROM manuscript_source_alignments').get()).toEqual({
      id: 'alignment',
      manuscript_id: 'ms',
      original_asset_id: 'original',
      offset_ms: -600000,
      revision: 0,
      created_at: T,
      updated_at: T,
    });
    expect(reopened.prepare("SELECT asset_id FROM manuscripts WHERE id='ms'").get()).toEqual({
      asset_id: 'target',
    });
    expect(
      reopened.prepare('SELECT start_ms,end_ms,source_range_review_required FROM units').get(),
    ).toEqual({ start_ms: 603000, end_ms: 608000, source_range_review_required: 1 });
    expect(reopened.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
  });

  it('rejects format 42 without changing bytes', () => {
    const root = folder();
    openProject(root).close();
    const file = join(root, 'project.sqlite');
    const stamped = Buffer.from(readFileSync(file));
    stamped.writeUInt32BE(DESKTOP_PROJECT_USER_VERSION - 1, 60);
    writeFileSync(file, stamped);
    const before = readFileSync(file);
    expect(() => openProject(root)).toThrow('project.sqlite is not a Jieyu project library');
    expect(readFileSync(file).equals(before)).toBe(true);
  });

  it('probes the installed asynchronous SQLite backup with the candidate state', async () => {
    const root = folder();
    const db = candidate(join(root, 'source.sqlite'));
    pending(db);
    const file = join(root, 'backup.sqlite');
    if (!('backup' in db) || typeof db.backup !== 'function')
      throw new Error('installed SQLite backup API is unavailable');
    await db.backup(file);
    const snapshot = connect(file);
    expect(snapshot.prepare('PRAGMA quick_check').get()).toEqual({ quick_check: 'ok' });
    expect(
      snapshot
        .prepare('SELECT original_asset_id,offset_ms FROM manuscript_source_alignments')
        .get(),
    ).toEqual({ original_asset_id: 'original', offset_ms: -600000 });
    expect(snapshot.prepare('SELECT start_ms,end_ms FROM units').get()).toEqual({
      start_ms: 603000,
      end_ms: 608000,
    });
  });
});
