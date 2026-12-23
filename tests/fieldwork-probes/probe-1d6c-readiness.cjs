// Isolated candidate tables only. Reproduce failures against the real b helpers.
// Run with node --test tests/fieldwork-probes/probe-1d6c-readiness.cjs.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync, mkdtempSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const Database = require('better-sqlite3');
const load = require('jiti').createJiti(__filename, { fsCache: false });
const domain = (name) => load('../../src/db/desktop/' + name + '.ts');
const { DESKTOP_PROJECT_SCHEMA_SQL, DESKTOP_PROJECT_USER_VERSION } = domain('schema');
const { previewManuscriptName } = domain('manuscriptNaming');
const { captureManuscriptCreation, replayManuscriptCreation } = domain('manuscriptCreationHistory');
const { namingKey } = domain('namingRules');
const ddl = readFileSync(
  join(__dirname, '../../docs/execution/specs/desktop-fieldwork-folders/design.md'),
  'utf8',
)
  .split('```sql\n')[1]
  .split('```')[0];
function candidate(run) {
  assert.equal(DESKTOP_PROJECT_USER_VERSION, 54);
  const root = mkdtempSync(join(tmpdir(), 'jieyu-folders-'));
  const file = join(root, 'scratch.sqlite');
  const db = new Database(file);
  try {
    db.exec('PRAGMA foreign_keys=ON;' + DESKTOP_PROJECT_SCHEMA_SQL + ddl);
    db.exec(`
 INSERT INTO project(id,title_json,created_at,updated_at) VALUES('p','{"und":"Synthetic"}','t','t');
 INSERT INTO project_folders(id,name,name_key) VALUES('a','Story','story'),('b','Other','other'),('c','C','c'),('d','D','d');
 INSERT INTO media(id,relpath,sha256,filename,duration,created_at) VALUES('bytes','test.wav','${'a'.repeat(64)}','media.wav',2,'t');
 INSERT INTO project_assets(id,display_name,media_id,media_qualification_status,folder_id,created_at,updated_at)
 VALUES ('audio','Café.wav','bytes','ready','a','t','t');
 `);
    const reopen = (fn) => {
      db.close();
      const reader = new Database(file, { readonly: true });
      try {
        assert.deepEqual(reader.pragma('foreign_key_check'), []);
        fn(reader);
      } finally {
        reader.close();
      }
    };
    run(db, reopen);
  } finally {
    if (db.open) db.close();
    rmSync(root, { recursive: true, force: true });
  }
}
function addDraft(db, id, title, parent, source = null) {
  db.prepare(
    "INSERT INTO manuscripts(id,title_json,folder_id,asset_id,created_at,updated_at) VALUES (?,?,?,?, 't','t')",
  ).run(id, JSON.stringify({ und: title }), parent, source);
}
test('real creation history: a move back changes the fingerprint and soft undo keeps a folder reference', () =>
  candidate((db, reopen) => {
    addDraft(db, 'm', 'Story', 'a', 'audio');
    const frame = captureManuscriptCreation(db, 'm');
    const undo = () => replayManuscriptCreation(db, structuredClone(frame), false);
    for (const [table, id] of [
      ['project_assets', 'audio'],
      ['manuscripts', 'm'],
    ]) {
      db.exec('SAVEPOINT example');
      for (const parent of ['b', 'a'])
        db.prepare(
          `UPDATE ${table} SET folder_id=?,location_revision=location_revision+1 WHERE id=?`,
        ).run(parent, id);
      assert.throws(undo, /stale/);
      db.exec('ROLLBACK TO example; RELEASE example');
    }
    addDraft(db, 'held', 'Draft', 'c');
    replayManuscriptCreation(db, captureManuscriptCreation(db, 'held'), false);
    assert.throws(() => db.exec("DELETE FROM project_folders WHERE id='c'"), /FOREIGN KEY/);
    db.exec("DELETE FROM project_folders WHERE id='d'");
    reopen((r) => {
      assert.equal(
        r
          .prepare("SELECT folder_id FROM manuscripts WHERE id='held' AND deleted_at IS NOT NULL")
          .pluck()
          .get(),
        'c',
      );
      assert.equal(r.prepare("SELECT count(*) FROM project_folders WHERE id='d'").pluck().get(), 0);
    });
  }));
test('current b scope overblocks another folder; local comparison must catch normalized cross-kind names and intra-batch ties', () =>
  candidate((db, reopen) => {
    addDraft(db, 'm', 'CAFE\u0301', 'a');
    const intent = { assetId: 'audio', name: 'Café' };
    assert.throws(() => previewManuscriptName(db, intent), /filename conflict/);
    const names = db
      .prepare(
        `SELECT display_name n FROM project_assets WHERE deleted_at IS NULL AND folder_id IS ?1
 UNION ALL SELECT json_extract(title_json,'$.und') FROM manuscripts WHERE deleted_at IS NULL AND folder_id IS ?1`,
      )
      .pluck();
    function available(folder, items) {
      const keys = new Set(names.all({ 1: folder }).map(namingKey));
      for (const item of items) {
        const key = namingKey(item);
        if (keys.has(key)) return false;
        keys.add(key);
      }
      return true;
    }
    assert.ok(available('b', [intent.name]));
    assert.ok(!available('a', ['CAFÉ.WAV']));
    assert.ok(!available('b', ['CAFÉ', 'Cafe\u0301']));
    assert.throws(
      () => db.exec("INSERT INTO project_folders(id,name,name_key) VALUES('e','story','story')"),
      /collision/,
    );
    addDraft(db, 'second', 'Café', 'b', 'audio');
    assert.equal(previewManuscriptName(db, { assetId: 'audio' }).name, 'Café-01');
    reopen((r) =>
      assert.equal(r.prepare('SELECT count(DISTINCT folder_id) FROM manuscripts').pluck().get(), 2),
    );
  }));
test('10k mixed rows: identical ids, ties, keyset order and page plans', () =>
  candidate((db, reopen) => {
    const put = db.prepare(
      "INSERT INTO project_assets(id,display_name,folder_id,media_id,created_at,updated_at) VALUES(?,?,'c','bytes','t','t')",
    );
    db.transaction(() => {
      for (let n = 0; n < 5000; n++) {
        const id = String(n).padStart(5, '0');
        put.run(id, id + '.wav');
        addDraft(db, id, id, 'c');
      }
    })();
    addDraft(db, 'trash', 'Recycled', 'c');
    put.run('trash', 'Recycled.wav');
    const tables = ['manuscripts', 'project_assets'];
    const stamp = '2026-12-24T00:00:00.000Z';
    for (const table of tables)
      db.prepare(`UPDATE ${table} SET deleted_at=?,retain_until=? WHERE id='trash'`).run(
        stamp,
        stamp,
      );
    const checkTrash = (r) => {
      for (const table of tables)
        assert.deepEqual(
          r
            .prepare(`SELECT folder_id,location_revision FROM ${table} WHERE id='trash'`)
            .raw()
            .get(),
          ['c', 1],
        );
    };
    // Freeze the entire matching set, not just the first visible page.
    const snapshot = db
      .prepare(
        `SELECT 0 kind,id,location_revision FROM manuscripts WHERE folder_id='c' AND deleted_at IS NULL
 UNION ALL SELECT 1,id,location_revision FROM project_assets WHERE folder_id='c' AND deleted_at IS NULL ORDER BY 1,2`,
      )
      .raw();
    const selected = snapshot.all();
    assert.equal(selected.length, 10000);
    assert.equal(new Set(selected.map(([, id]) => id)).size, 5000);
    const commit = db.transaction(() => {
      assert.ok(
        require('node:util').isDeepStrictEqual(snapshot.all(), selected),
        'selection changed',
      );
      const writers = tables.map((table) =>
        db.prepare(
          `UPDATE ${table} SET folder_id='d',location_revision=location_revision+1 WHERE id=? AND location_revision=? AND folder_id='c' AND deleted_at IS NULL`,
        ),
      );
      const counts = [0, 0];
      for (const [kind, id, revision] of selected) {
        const changed = writers[kind].run(id, revision).changes;
        assert.equal(changed, 1);
        counts[kind] += changed;
      }
      assert.deepEqual(counts, [5000, 5000]);
      checkTrash(db);
    });
    db.exec('SAVEPOINT scenario');
    addDraft(db, 'late', 'Late', 'c');
    assert.throws(commit, /selection changed/);
    assert.equal(snapshot.all().length, 10001);
    db.exec('ROLLBACK TO scenario');
    db.exec("UPDATE project_assets SET location_revision=location_revision+2 WHERE id='04999'");
    assert.throws(commit, /selection changed/);
    db.exec('ROLLBACK TO scenario');
    db.exec(
      "CREATE TRIGGER stop_write BEFORE UPDATE ON project_assets WHEN OLD.id='04999' BEGIN SELECT RAISE(ABORT,'late failure'); END",
    );
    assert.throws(commit, /late failure/);
    assert.deepEqual(snapshot.all(), selected);
    checkTrash(db);
    db.exec('ROLLBACK TO scenario; RELEASE scenario');
    commit();
    assert.equal(snapshot.all().length, 0);
    for (const kind of ['project_assets', 'manuscripts'])
      db.exec(`CREATE INDEX probe_${kind} ON ${kind}(folder_id,deleted_at,updated_at,id)`);
    reopen((r) => {
      checkTrash(r);
      for (const table of tables)
        assert.equal(
          r
            .prepare(`SELECT count(*) FROM ${table} WHERE folder_id='d' AND location_revision=2`)
            .pluck()
            .get(),
          5000,
        );
      for (const [direction, op] of [
        ['ASC', '>'],
        ['DESC', '<'],
      ]) {
        const sql = `SELECT updated_at,kind,id FROM (
 SELECT updated_at,0 kind,id FROM manuscripts WHERE folder_id='d' AND deleted_at IS NULL
 UNION ALL SELECT updated_at,1 kind,id FROM project_assets WHERE folder_id='d' AND deleted_at IS NULL
 ) WHERE (updated_at,kind,id) ${op} (?,?,?) ORDER BY updated_at ${direction},kind ${direction},id ${direction} LIMIT 137`;
        const q = r.prepare(sql).raw();
        let cursor = [op === '>' ? '' : 'z', 0, ''];
        const plan = r
          .prepare('EXPLAIN QUERY PLAN ' + sql)
          .all(...cursor)
          .map((x) => x.detail);
        const start = performance.now(),
          all = [];
        let first;
        for (;;) {
          const rows = q.all(...cursor);
          if (!rows.length) break;
          first ??= performance.now() - start;
          all.push(...rows);
          cursor = rows.at(-1);
        }
        const expected = Array.from({ length: 10000 }, (_, i) => [
          't',
          Math.floor(i / 5000),
          String(i % 5000).padStart(5, '0'),
        ]);
        if (direction === 'DESC') expected.reverse();
        const elapsed = performance.now() - start;
        assert.deepEqual(all, expected);
        // The kind is constant within each index. Avoid SQLite's temporary sort for
        // ties by seeking at most one page from each branch and merging the two.
        const queries = ['manuscripts', 'project_assets'].map((table, k) => {
          const sql = `SELECT updated_at,${k},id FROM ${table} WHERE folder_id='d' AND deleted_at IS NULL
 AND (updated_at,id) ${op} (?,?) ORDER BY updated_at ${direction},id ${direction} LIMIT 137`;
          const detail = r
            .prepare('EXPLAIN QUERY PLAN ' + sql)
            .all('t', '0')
            .map((x) => x.detail);
          assert.ok(detail.every((x) => !x.includes('TEMP B-TREE')));
          return r.prepare(sql).raw();
        });
        const sign = direction === 'ASC' ? 1 : -1;
        const compare = (a, b) => {
          for (let k = 0; k < 3; k++) if (a[k] !== b[k]) return (a[k] > b[k] ? 1 : -1) * sign;
          return 0;
        };
        const positions = queries.map(() => [sign === 1 ? '' : 'z', '']);
        const merged = [],
          then = performance.now();
        while (merged.length < expected.length) {
          const page = queries
            .flatMap((statement, k) => statement.all(...positions[k]))
            .sort(compare)
            .slice(0, 137);
          assert.ok(page.length);
          for (const row of page) positions[row[1]] = [row[0], row[2]];
          merged.push(...page);
        }
        const splitMs = performance.now() - then;
        assert.deepEqual(merged, expected);
        console.log(
          direction,
          JSON.stringify({ rows: all.length, splitMs, firstMs: first, totalMs: elapsed, plan }),
        );
      }
    });
  }));
test('leaf REPLACE, revision rollback, unsafe revisions and same-parent collisions are rejected', () =>
  candidate((db, reopen) => {
    db.exec("UPDATE project_folders SET revision=2 WHERE id='a'");
    for (const sql of [
      "REPLACE INTO project_folders(id,name,name_key) VALUES('a','Changed','changed')",
      "REPLACE INTO project_folders(id,name,name_key) VALUES('e','STORY','story')",
      "UPDATE OR REPLACE project_folders SET revision=2,name='Story',name_key='story' WHERE id='b'",
      "UPDATE project_folders SET revision=1 WHERE id='a'",
      "UPDATE project_folders SET revision=3,id='f' WHERE id='a'",
      "INSERT INTO project_folders(id,name,name_key,revision) VALUES('e','Unsafe','unsafe',9007199254740992)",
    ])
      assert.throws(() => db.exec(sql), /folder collision|folder conflict|CHECK constraint/);
    reopen((r) => {
      assert.deepEqual(
        r
          .prepare("SELECT id,name,revision FROM project_folders WHERE id IN ('a','b') ORDER BY id")
          .raw()
          .all(),
        [
          ['a', 'Story', 2],
          ['b', 'Other', 1],
        ],
      );
    });
  }));

test('candidate validation rejects forged Unicode keys; existing historical duplicates remain readable', () =>
  candidate((db, reopen) => {
    function key(value) {
      const normalized = value.trim().normalize('NFC');
      if (!normalized || [...normalized].length > 255 || /[\p{Cc}\p{Cs}]/u.test(normalized))
        throw Error('invalid name');
      return namingKey(normalized);
    }
    const insert = db.prepare(
      'INSERT INTO project_folders(id,parent_id,name,name_key) VALUES(?,?,?,?)',
    );
    const validate = () => {
      for (const row of db.prepare('SELECT name,name_key FROM project_folders').all()) {
        if (row.name_key !== key(row.name) || row.name !== row.name.trim().normalize('NFC'))
          throw Error('invalid key');
      }
    };
    const name = 'Café / Notes';
    insert.run('e', null, name, key(name));
    assert.throws(
      () => insert.run('f', null, 'CAFÉ / NOTES', key('  CAFE\u0301 / NOTES ')),
      /collision/,
    );
    insert.run('g', 'c', name, key(name));
    for (const invalid of ['   ', 'a\u007f', '\ud800', '𐀀'.repeat(256)])
      assert.throws(() => key(invalid), /invalid name/);
    assert.equal([...key('𐀀'.repeat(255))].length, 255);
    // The raw database cannot derive Unicode keys. Simulate a hostile package
    // inside the install transaction, before publication.
    assert.throws(
      db.transaction(() => {
        insert.run('fake', null, 'CAFÉ / NOTES', 'forged');
        validate();
      }),
      /invalid key/,
    );
    addDraft(db, 'legacy', 'CAFÉ.WAV', 'a');
    reopen((r) => {
      assert.equal(
        r.prepare("SELECT count(*) FROM project_folders WHERE id='fake'").pluck().get(),
        0,
      );
      assert.equal(
        r.prepare("SELECT count(*) FROM manuscripts WHERE folder_id='a'").pluck().get(),
        1,
      );
      assert.equal(
        r.prepare("SELECT display_name FROM project_assets WHERE folder_id='a'").pluck().get(),
        'Café.wav',
      );
    });
  }));
