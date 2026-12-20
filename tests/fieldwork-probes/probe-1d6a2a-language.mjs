// Isolated design probe, never accepts an existing project path.
// Run with Node 24: node scripts/probe-1d6a2a-language.mjs
import { probeCapture } from './probe-1d6a2a-capture.mjs';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Database = require(process.env.JIEYU_PROBE_SQLITE || 'better-sqlite3');
import { checkContracts } from './probe-1d6a2a-contract.mjs';
import { DESKTOP_PROJECT_SCHEMA_SQL as base } from '../src/db/desktop/schema.ts';

// Run the exact isolated a1 SQL from the approved probe record, not a production migration.
const record = readFileSync(
  new URL(
    '../docs/execution/plans/desktop-fieldwork-metadata-constraints-and-probes-2026-12-11.md',
    import.meta.url,
  ),
  'utf8',
);
const a1 = ['9.4', '9.5']
  .map((section) => {
    const body = record
      .split('### ' + section + ' ')
      .at(1)
      ?.split('### ')[0];
    const sql = body?.match(/`{3}sql\n([\s\S]*?)`{3}/)?.[1];
    assert(sql, 'missing a1 SQL ' + section);
    return sql;
  })
  .join('\n');
const revision =
  "INTEGER NOT NULL DEFAULT 0 CHECK (typeof(revision)='integer' AND revision BETWEEN 0 AND 9007199254740991)";
const ddl = base
  .replace(
    /  dialects_json TEXT[^\n]+\n  vernaculars_json TEXT[^\n]+(?:\n    json_valid[^\n]+\n  \),)?\n/g,
    '',
  )
  .replace(/(CREATE TABLE layers \(\n)[\s\S]*?(  bridge_id TEXT)/, '$1$2')
  .replace('CREATE UNIQUE INDEX languages_iso6393', 'CREATE INDEX languages_iso6393')
  .replace(
    'CREATE TABLE languages (',
    `CREATE TABLE languages (
    parent_id TEXT REFERENCES languages(id),
    catalog_revision ${revision.replaceAll('revision', 'catalog_revision')},`,
  )
  .replace('CREATE TABLE orthographies (', `CREATE TABLE orthographies (revision ${revision},`)
  .replace(
    'literacy_rate >= 0',
    "typeof(literacy_rate) IN ('integer','real') AND literacy_rate BETWEEN 0 AND 100",
  )
  .replace(
    /(speaker_count_year|endangerment_assessment_year) INTEGER,/g,
    "$1 INTEGER CHECK ($1 IS NULL OR (typeof($1)='integer' AND $1 BETWEEN 1 AND 9999)),",
  );
const triggers = ['INSERT', 'UPDATE OF parent_id']
  .map(
    (op, i) => `
CREATE TRIGGER ancestor_${i} BEFORE ${op} ON languages WHEN NEW.parent_id IS NOT NULL BEGIN
 SELECT RAISE(ABORT,'cycle') WHERE EXISTS (
 WITH RECURSIVE path(id) AS (SELECT NEW.parent_id UNION
 SELECT l.parent_id FROM languages l JOIN path ON l.id=path.id WHERE l.parent_id IS NOT NULL)
 SELECT 1 FROM path WHERE id=NEW.id);
END;`,
  )
  .join('\n');
export const candidate =
  ddl +
  a1 +
  triggers +
  `
CREATE INDEX language_parent ON languages(parent_id);
CREATE TABLE fieldwork_asset_languages(
 asset_id TEXT NOT NULL REFERENCES project_assets(id),
 language_id TEXT NOT NULL REFERENCES languages(id),
 orthography_id TEXT,
 PRIMARY KEY(asset_id,language_id),
 FOREIGN KEY(orthography_id,language_id) REFERENCES orthographies(id,language_id));
CREATE INDEX asset_language_reverse ON fieldwork_asset_languages(language_id,orthography_id);`;

function probe(file) {
  let db = new Database(file);
  const exec = (sql) => db.exec(sql);
  const read = (sql) => db.prepare(sql).pluck().get();
  const reject = (sql, reason) => assert.throws(() => exec(sql), reason);
  const add = (id, parent = null) =>
    db
      .prepare(
        `INSERT INTO languages
    (id,parent_id,name_json,source_type,iso6393,created_at,updated_at)
    VALUES(?,?,json_object('und','probe'),'user-custom','abc','t','t')`,
      )
      .run(id, parent);
  try {
    exec('PRAGMA foreign_keys=ON');
    exec(candidate);
    console.log(
      process.platform,
      process.arch,
      process.version,
      read('SELECT sqlite_version()'),
      Object.keys(require.cache).find((x) => x.endsWith('.node')),
    );
    for (const table of ['languages', 'project_languages', 'layers'])
      for (const col of db.pragma('table_info(' + table + ')'))
        assert(
          !['dialect', 'vernacular', 'variety_role', 'dialects_json', 'vernaculars_json'].includes(
            col.name,
          ),
        );
    exec(
      "INSERT INTO project(id,title_json,created_at,updated_at) VALUES('p',json_object('und','probe'),'t','t')",
    );
    add('a');
    add('b', 'a');
    add('c', 'b');
    exec(
      "INSERT INTO project_languages VALUES('p','object','a',NULL,0),('p','working','a',NULL,0),('p','object','b',NULL,1),('p','object','c',NULL,2)",
    );
    assert.equal(read("SELECT count(*) FROM languages WHERE iso6393='abc'"), 3);
    assert.throws(() => add('d', 'd'), /cycle/);
    assert.throws(() => add('d', 'missing'), /FOREIGN KEY/);
    reject("UPDATE languages SET parent_id='c' WHERE id='a'", /cycle/);
    reject("DELETE FROM languages WHERE id='a'", /FOREIGN KEY/);
    exec("UPDATE languages SET glottocode='abcd1234' WHERE id='a'");
    reject("UPDATE languages SET glottocode='abcd1234' WHERE id='b'", /UNIQUE/);
    for (const [key, lo, hi] of [
      ['literacy_rate', 0, 100],
      ['speaker_count_year', 1, 9999],
      ['endangerment_assessment_year', 1, 9999],
    ]) {
      const set = (val) => `UPDATE languages SET ${key}=${val} WHERE id='a'`;
      for (const val of [lo, hi, null]) exec(set(val));
      for (const val of [lo - 1, hi + 1, "'invalid'"]) reject(set(val), /CHECK/);
      if (lo) reject(set(1.5), /CHECK/);
    }
    // SQLite affinity converts numeric strings before CHECK.
    exec("UPDATE languages SET speaker_count_year='2024' WHERE id='b'");
    assert.equal(read("SELECT typeof(speaker_count_year) FROM languages WHERE id='b'"), 'integer');
    exec(`INSERT INTO media(id,relpath,sha256,filename,duration,created_at) VALUES('m','m','x','m',1,'t');
      INSERT INTO project_assets(id,media_id,display_name,created_at,updated_at) VALUES('x','m','x','t','t');
      INSERT INTO orthographies(id,language_id,name_json,created_at,updated_at) VALUES('o','c',json_object('und','probe'),'t','t');
      INSERT INTO fieldwork_asset_languages VALUES('x','c','o');`);
    reject("INSERT INTO fieldwork_asset_languages VALUES('x','b','o')", /FOREIGN KEY/);
    reject("INSERT INTO fieldwork_asset_languages VALUES('x','c',NULL)", /UNIQUE/);
    reject("DELETE FROM orthographies WHERE id='o'", /FOREIGN KEY/);
    exec(`BEGIN;
    INSERT INTO orthographies(id,language_id,name_json,created_at,updated_at) VALUES('target','c','{"und":"target"}','t','t');
    INSERT INTO orthography_bridges(id,source_orthography_id,target_orthography_id,engine,rules_json,status,created_at,updated_at)
      VALUES('bridge','o','target','table-map','{}','active','t','t');
    INSERT INTO manuscripts(id,title_json,created_at,updated_at) VALUES('doc','{"und":"doc"}','t','t');
    INSERT INTO manuscript_languages VALUES('doc','object','c','o',0),('doc','working','a',NULL,0);
    INSERT INTO layers(id,manuscript_id,key,name_json,tier_type,content_type,language_id,sort_order,bridge_id,created_at,updated_at)
      VALUES('layer','doc','tx','{"und":"tx"}','time-aligned','transcription','c',0,'bridge','t','t');
    INSERT INTO layer_languages VALUES('layer','c','o',0);
    COMMIT;`);
    reject("DELETE FROM orthography_bridges WHERE id='bridge'", /FOREIGN KEY/);
    // Counterexamples: these invalid states satisfy ordinary foreign keys.
    for (const sql of [
      "UPDATE orthography_bridges SET status='deprecated' WHERE id='bridge'",
      "DELETE FROM project_languages WHERE language_id='c'",
      "UPDATE layers SET deleted_at='t',retain_until='t'; UPDATE orthography_bridges SET source_orthography_id='target'",
    ]) {
      exec('SAVEPOINT negative');
      exec(sql);
      assert.deepEqual(db.pragma('foreign_key_check'), []);
      exec('ROLLBACK TO negative; RELEASE negative');
    }
    // Deferred foreign keys during package restore must not bypass cycle detection.
    const load = db.transaction((cyclic) => {
      exec('PRAGMA defer_foreign_keys=ON');
      add('child', 'parent');
      add('parent', cyclic ? 'child' : null);
      exec(
        "INSERT INTO project_languages VALUES('p','working','child',NULL,1),('p','working','parent',NULL,2)",
      );
    });
    assert.throws(() => load(true), /cycle/);
    assert.equal(read("SELECT count(*) FROM languages WHERE id='child'"), 0);
    load(false);
    const move = () =>
      db
        .prepare(
          "UPDATE languages SET parent_id='a',catalog_revision=catalog_revision+1 WHERE id='c' AND catalog_revision=0",
        )
        .run().changes;
    assert.throws(
      db.transaction(() => {
        move();
        exec("UPDATE languages SET parent_id='c' WHERE id='a'");
      }),
      /cycle/,
    );
    assert.equal(read("SELECT parent_id FROM languages WHERE id='c'"), 'b');
    assert.equal(move(), 1);
    assert.equal(move(), 0);
    db.close();
    db = new Database(file, { fileMustExist: true });
    assert.equal(read("SELECT parent_id FROM languages WHERE id='c'"), 'a');
    assert.equal(
      read("SELECT language_id FROM fieldwork_asset_languages WHERE orthography_id='o'"),
      'c',
    );
    assert.equal(read("SELECT parent_id FROM languages WHERE id='child'"), 'parent');
    assert.equal(read("SELECT bridge_id FROM layers WHERE id='layer'"), 'bridge');
    assert.equal(read("SELECT status FROM orthography_bridges WHERE id='bridge'"), 'active');
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    assert.equal(read('PRAGMA integrity_check'), 'ok');
    console.log('candidate checks OK');
    checkContracts(Database, db, candidate, file + '.restore');
  } finally {
    db.close();
  }
}

if (import.meta.main) {
  probeCapture();
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-a2a-'));
  try {
    probe(join(dir, 'probe.sqlite'));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
