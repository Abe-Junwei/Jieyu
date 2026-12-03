/** ADR-0155 SQL design probe only; remove when the live schema/tests take over. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { runInNewContext } from 'node:vm';
import ts from 'typescript';
import { createSyntheticDir, syntheticWriteFile } from './lib/synthetic-write-target.mjs';
import { loadDesktop1d1FormatProposal } from './lib/desktop-1d1-format-proposal.mjs';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const { sql, record, base } = loadDesktop1d1FormatProposal();
const dir = createSyntheticDir('jieyu-1d1-format-');
const file = join(dir, 'project.sqlite');
const handles = [];
let checks = 0;
function open(path) {
  const db = new DatabaseSync(syntheticWriteFile(path));
  handles.push(db);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA journal_mode = DELETE;');
  return db;
}
function check(name, run) {
  run();
  checks += 1;
  console.log(`OK ${name}`);
}
function rejected(db, run, pattern = /constraint|FOREIGN KEY|UNIQUE|CHECK|NOT NULL/i) {
  db.exec('BEGIN');
  assert.throws(() => {
    run();
    db.exec('COMMIT');
  }, pattern);
  db.exec('ROLLBACK');
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
}
const exchange = read('src/db/desktop/projectExchange.ts');
const orderFunction = exchange.slice(
  exchange.indexOf('function insertOrder('),
  exchange.indexOf('function tableNames('),
);
const triggerDependencies = exchange.match(/const TRIGGER_DEPENDENCIES:[^=]+?= ([^;]+);/)[1];
function orderFor(db, adapted) {
  const body = adapted
    ? orderFunction.replace(
        'for (const key of foreignKeys) {',
        "for (const key of foreignKeys) { if (name === 'layers' && key.table === 'layer_languages') continue;",
      )
    : orderFunction;
  const js = ts.transpileModule(
    `const TRIGGER_DEPENDENCIES = ${triggerDependencies};\n${body}\ninsertOrder(db, names);`,
    {},
  ).outputText;
  return Array.from(runInNewContext(js, { db, names: record.tables }));
}
const columns = (db, table) =>
  db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map((row) => row.name);
const insertLayer = (
  db,
  id,
  language,
  modality = 'text',
  type = 'transcription',
  manuscript = 'm',
) =>
  db
    .prepare(
      `INSERT INTO layers (id, manuscript_id, key, name_json, tier_type, content_type,
   language_id, sort_order, modality, created_at, updated_at)
   VALUES (?, ?, ?, '{"und":"layer"}', 'time-aligned', ?, ?, 0, ?, 't', 't')`,
    )
    .run(id, manuscript, id, type, language, modality);
try {
  let db = open(file);
  db.exec(`PRAGMA application_id = ${record.applicationId}; PRAGMA user_version = 37;`);
  db.exec(sql);
  check('complete candidate has 46 reviewed tables and exact new columns', () => {
    const names = db
      .prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")
      .all()
      .map((row) => row.name)
      .sort();
    assert.equal(names.length, 46);
    assert.deepEqual(names, [...record.tables].sort());
    assert.deepEqual(columns(db, 'project_languages'), [
      'project_id',
      'role',
      'language_id',
      'orthography_id',
      'sort_order',
    ]);
    assert.deepEqual(columns(db, 'manuscript_languages'), [
      'manuscript_id',
      'role',
      'language_id',
      'orthography_id',
      'sort_order',
    ]);
    assert.deepEqual(columns(db, 'layer_languages'), [
      'layer_id',
      'language_id',
      'orthography_id',
      'sort_order',
    ]);
    assert.deepEqual(columns(db, 'edit_receipts'), [
      'operation_id',
      'kind',
      'digest',
      'project_id',
      'manuscript_id',
      'result_json',
      'committed_at',
    ]);
    assert(!columns(db, 'layers').includes('orthography_id'));
  });
  check(
    'no-ISO languages, two roles, multilingual layer and optional orthography commit together',
    () => {
      db.exec('BEGIN');
      db.exec(`INSERT INTO project(id,title_json,created_at,updated_at) VALUES ('p','{"und":"project"}','t','t');
      INSERT INTO manuscripts(id,title_json,created_at,updated_at) VALUES ('m','{"und":"text"}','t','t');`);
      for (const id of ['a', 'b', 'c'])
        db.prepare(
          `INSERT INTO languages(id,name_json,source_type,created_at,updated_at) VALUES (?, ?, 'user-custom','t','t')`,
        ).run(id, JSON.stringify({ und: id }));
      db.exec(`INSERT INTO orthographies(id,language_id,name_json,created_at,updated_at) VALUES ('oa','a','{"und":"A"}','t','t'),('ob','b','{"und":"B"}','t','t');
      INSERT INTO project_languages VALUES ('p','object','a','oa',0),('p','object','b',NULL,1),('p','working','a',NULL,0),('p','working','b','ob',1);
      INSERT INTO manuscript_languages VALUES ('m','object','a','oa',0),('m','object','b',NULL,1),('m','working','b','ob',0);`);
      insertLayer(db, 'l', 'a'); // Member is inserted later: the default FK must be deferred.
      db.exec(`INSERT INTO layer_languages VALUES ('l','a','oa',0),('l','b',NULL,1); COMMIT;`);
      assert.equal(db.prepare('SELECT COUNT(*) AS n FROM project_languages').get().n, 4);
      assert.deepEqual(
        Object.values(
          db.prepare('SELECT iso6393, canonical_tag FROM languages WHERE id=?').get('a'),
        ),
        [null, null],
      );
    },
  );
  check(
    'duplicate members, role, order, integer and cross-language orthography are rejected',
    () => {
      for (const statement of [
        "INSERT INTO project_languages VALUES ('p','object','a',NULL,2)",
        "INSERT INTO project_languages VALUES ('p','other','c',NULL,0)",
        "INSERT INTO project_languages VALUES ('p','object','c',NULL,0)",
        "INSERT INTO project_languages VALUES ('p','object','c',NULL,-1)",
        "INSERT INTO project_languages VALUES ('p','object','c',NULL,2.5)",
        "INSERT INTO project_languages VALUES ('p','object','c',NULL,9007199254740992)",
        "UPDATE project_languages SET orthography_id='ob' WHERE role='object' AND language_id='a'",
        "UPDATE manuscript_languages SET orthography_id='ob' WHERE role='object' AND language_id='a'",
        "UPDATE layer_languages SET orthography_id='ob' WHERE language_id='a'",
        "INSERT INTO layer_languages VALUES ('l','missing',NULL,3)",
        "INSERT INTO layer_languages VALUES ('missing','a',NULL,0)",
        "INSERT INTO project_languages VALUES ('missing','object','c',NULL,3)",
        "INSERT INTO manuscript_languages VALUES ('missing','object','c',NULL,3)",
      ])
        rejected(db, () => db.exec(statement));
    },
  );
  check(
    'text layer requires a default, default membership checked at commit, audio/point allow none',
    () => {
      rejected(db, () => insertLayer(db, 'empty', null));
      rejected(db, () => insertLayer(db, 'orphan', 'a'));
      rejected(db, () => db.exec("UPDATE layers SET language_id='c' WHERE id='l'"));
      rejected(db, () =>
        db.exec("DELETE FROM layer_languages WHERE layer_id='l' AND language_id='a'"),
      );
      db.exec('BEGIN');
      insertLayer(db, 'audio', null, 'audio');
      db.prepare(
        "INSERT INTO media(id,relpath,sha256,filename,duration,created_at) VALUES ('media','media/test.wav',?,'test.wav',1,'t')",
      ).run('0'.repeat(64));
      db.exec(
        "INSERT INTO manuscripts(id,title_json,media_id,created_at,updated_at) VALUES ('mp','{}','media','t','t')",
      );
      insertLayer(db, 'point', null, 'text', 'point', 'mp');
      db.exec(
        "INSERT INTO manuscript_languages VALUES ('mp','object','a',NULL,0),('mp','working','b',NULL,0)",
      );
      db.exec('COMMIT');
    },
  );
  check('default can change before old membership is removed in one transaction', () => {
    db.exec(
      "BEGIN; UPDATE layers SET language_id='b' WHERE id='l'; DELETE FROM layer_languages WHERE layer_id='l' AND language_id='a'; COMMIT;",
    );
    assert.equal(db.prepare("SELECT language_id FROM layers WHERE id='l'").get().language_id, 'b');
  });
  check('reordering through unused positive positions preserves uniqueness', () => {
    db.exec(
      "BEGIN; UPDATE project_languages SET sort_order=sort_order+10 WHERE role='object'; UPDATE project_languages SET sort_order=CASE language_id WHEN 'a' THEN 1 ELSE 0 END WHERE role='object'; COMMIT;",
    );
    assert.deepEqual(
      db
        .prepare(
          "SELECT language_id FROM project_languages WHERE role='object' ORDER BY sort_order",
        )
        .all()
        .map((row) => row.language_id),
      ['b', 'a'],
    );
  });
  check(
    'project receipt without fake manuscript and rollback of metadata on receipt failure',
    () => {
      db.prepare(
        "INSERT INTO edit_receipts VALUES ('op','projectMetadata',?,'p',NULL,'{}','t')",
      ).run('a'.repeat(64));
      rejected(db, () =>
        db.exec(
          "UPDATE project SET metadata_revision=metadata_revision+1; INSERT INTO edit_receipts VALUES ('op','duplicate','" +
            'b'.repeat(64) +
            "','p',NULL,'{}','t')",
        ),
      );
      assert.equal(db.prepare('SELECT metadata_revision FROM project').get().metadata_revision, 0);
      rejected(db, () =>
        db.exec(
          "INSERT INTO edit_receipts VALUES ('bad','projectMetadata','" +
            'a'.repeat(64) +
            "','wrong',NULL,'{}','t')",
        ),
      );
      rejected(db, () => db.exec('UPDATE project SET metadata_revision=9007199254740992'));
      rejected(db, () => db.exec('UPDATE manuscripts SET metadata_revision=-1'));
    },
  );
  check(
    'cyclic default dependency is visible; only its known ordering edge may be deferred',
    () => {
      const layerDeps = db.prepare('PRAGMA foreign_key_list(layers)').all();
      assert(layerDeps.some((key) => key.table === 'layer_languages'));
      assert(
        db
          .prepare('PRAGMA foreign_key_list(layer_languages)')
          .all()
          .some((key) => key.table === 'layers'),
      );
      assert(
        db
          .prepare("SELECT sql FROM sqlite_master WHERE name='layers'")
          .get()
          .sql.includes('DEFERRABLE INITIALLY DEFERRED'),
      );
      assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
      assert.throws(() => orderFor(db, false), /order is cyclic/);
      const order = orderFor(db, true);
      assert(order.indexOf('layers') < order.indexOf('layer_languages'));
      assert(order.indexOf('layer_links') < order.indexOf('unit_texts'));
    },
  );
  check('SQL snapshot restores through deferred FK cycle with identical rows', () => {
    const copy = open(join(dir, 'roundtrip.sqlite'));
    copy.exec(sql);
    copy.exec('BEGIN; PRAGMA defer_foreign_keys = ON;');
    for (const name of orderFor(copy, true)) {
      const cols = columns(db, name);
      const stmt = copy.prepare(
        `INSERT INTO ${name} (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`,
      );
      for (const row of db.prepare(`SELECT * FROM ${name}`).all())
        stmt.run(...cols.map((col) => row[col]));
    }
    assert.deepEqual(copy.prepare('PRAGMA foreign_key_check').all(), []);
    copy.exec('COMMIT');
    for (const name of record.tables) {
      const rows = (conn) =>
        conn
          .prepare(`SELECT * FROM ${name}`)
          .all()
          .map((row) => JSON.stringify(row))
          .sort();
      assert.deepEqual(rows(copy), rows(db), name);
    }
    assert.equal(
      copy.prepare("SELECT language_id FROM layers WHERE id='l'").get().language_id,
      'b',
    );
    assert.equal(
      copy.prepare("SELECT manuscript_id FROM edit_receipts WHERE operation_id='op'").get()
        .manuscript_id,
      null,
    );
    // Missing membership must fail even when the insertion order is deferred.
    rejected(copy, () => copy.exec("DELETE FROM layer_languages WHERE layer_id='l'"));
  });
  check('file reopen and SQLite snapshot retain the same committed language data', () => {
    db.close();
    handles.splice(handles.indexOf(db), 1);
    db = open(file);
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 37);
    assert.equal(
      db.prepare("SELECT COUNT(*) AS n FROM project_languages WHERE project_id='p'").get().n,
      4,
    );
    db.prepare('VACUUM INTO ?').run(join(dir, 'backup.sqlite'));
    const backup = open(join(dir, 'backup.sqlite'));
    assert.equal(
      backup.prepare("SELECT language_id FROM layers WHERE id='l'").get().language_id,
      'b',
    );
    assert.deepEqual(backup.prepare('PRAGMA foreign_key_check').all(), []);
  });
  check('read-only compatibility inspection leaves both format files byte-identical', () => {
    const oldFile = join(dir, 'old.sqlite');
    const old = open(oldFile);
    old.exec(base);
    old.exec(`PRAGMA user_version=36; PRAGMA application_id=${record.applicationId};`);
    old.close();
    handles.splice(handles.indexOf(old), 1);
    for (const [path, expected] of [
      [file, 36],
      [oldFile, 37],
    ]) {
      const before = hash(readFileSync(path));
      const reader = new DatabaseSync(path, { readOnly: true });
      assert.notEqual(reader.prepare('PRAGMA user_version').get().user_version, expected);
      reader.close();
      assert.equal(hash(readFileSync(path)), before);
    }
  });
  console.log(
    `PASS ${checks} SQL design checks; live schema and freeze record unchanged; sqlite=${db.prepare('SELECT sqlite_version() AS v').get().v}`,
  );
} finally {
  for (const handle of handles) handle.close();
  rmSync(dir, { recursive: true, force: true });
}
