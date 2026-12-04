/** P0 design evidence only. Delete when production contract tests replace it. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createSyntheticDir, syntheticWriteFile } from '../../lib/synthetic-write-target.mjs';

const root = fileURLToPath(new URL('../../../', import.meta.url));
const adr = fs.readFileSync(
  path.join(root, 'docs/adr/0158-project-assets-format-and-file-publication.md'),
  'utf8',
);
const source = fs.readFileSync(path.join(root, 'src/db/desktop/schema.ts'), 'utf8');
const base = source.match(/DESKTOP_PROJECT_SCHEMA_SQL = `([\s\S]*?)`;/)?.[1];
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
assert.equal(
  hash(base),
  'e3d492bf41e92b9780a0f2de696bb92256b1fe2e69b9333ffdb02d2827dbb50c',
  'rebase candidate before changing its base',
);
assert.match(source, /DESKTOP_PROJECT_USER_VERSION = 37;/);
const oldLinks = /CREATE TABLE attachment_links \([\s\S]*?\n\);\n/;
assert.match(base, oldLinks);
const sql =
  base
    .replace(oldLinks, '')
    .replace(
      "kind IN ('image', 'audio', 'document')",
      "kind IN ('image', 'audio', 'document', 'other')",
    ) +
  '\n' +
  adr.match(/```sql\n([\s\S]*?)```/)[1];
const record = JSON.parse(adr.match(/```json\n([\s\S]*?)```/)[1]);
assert.equal(record.userVersion, 38);
assert.equal(record.schemaSha256, hash(sql), 'candidate freeze record is stale');
assert.deepEqual(
  record.tables,
  [...sql.matchAll(/^CREATE TABLE ([A-Za-z0-9_]+) \(/gm)].map((m) => m[1]),
);
const dir = createSyntheticDir('jieyu-1d2-p0-');
const file = syntheticWriteFile(path.join(dir, 'project.sqlite'));
let db;
const T = '2026-12-05T00:00:00.000Z';
const later = '2027-03-05T00:00:00.000Z';
const groups = [];
const check = (name, run) => {
  run();
  groups.push(name);
};
const constraint = (run) => assert.throws(run, /constraint|still linked|missing or deleted/i);
function open() {
  const value = new DatabaseSync(file);
  value.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE;');
  return value;
}
function asset(id, changes = {}) {
  const row = { id, file_id: 'f', display_name: id, created_at: T, updated_at: T, ...changes };
  const cols = Object.keys(row);
  db.prepare(`INSERT INTO project_assets (${cols}) VALUES (${cols.map(() => '?')})`).run(
    ...Object.values(row),
  );
}
function link(id, target, value, assetId = 'a') {
  db.prepare(
    `INSERT INTO project_asset_links (id,asset_id,${target},created_at,updated_at) VALUES (?,?,?,?,?)`,
  ).run(id, assetId, value, T, T);
}
try {
  db = open();
  db.exec(sql);
  db.exec('PRAGMA user_version=38; PRAGMA application_id=1247367242;');
  db.exec(`
    INSERT INTO project(id,title_json,created_at,updated_at) VALUES ('p','{"zh":"卡朗语合成项目"}','${T}','${T}');
    INSERT INTO media(id,relpath,sha256,filename,duration,created_at) VALUES ('m','media/a.wav','${'a'.repeat(64)}','a.wav',1,'${T}');
    INSERT INTO manuscripts(id,title_json,media_id,created_at,updated_at) VALUES ('ms','{"zh":"合成稿"}','m','${T}','${T}');
    INSERT INTO layers(id,manuscript_id,key,name_json,tier_type,content_type,modality,sort_order,created_at,updated_at)
      VALUES ('layer','ms','audio','{"zh":"口译"}','time-aligned','transcription','audio',0,'${T}','${T}');
    INSERT INTO units(id,layer_id,sort_order,created_at,updated_at) VALUES ('u','layer',0,'${T}','${T}');
    INSERT INTO lexemes(id,kind,entry_json,created_at,updated_at) VALUES ('lex','entry','{}','${T}','${T}');
    INSERT INTO attachment_files(id,sha256,relpath,byte_size,kind,mime_type,state,created_at)
      VALUES ('f','${'f'.repeat(64)}','attachments/objects/${'f'.repeat(64)}',8,'other','application/octet-stream','ready','${T}');
    INSERT INTO project_source_files(id,sha256,extension,relpath,byte_size,mime_type,state,created_at)
      VALUES ('s','${'b'.repeat(64)}','textgrid','sources/${'b'.repeat(64)}.textgrid',8,'text/plain','ready','${T}');
  `);
  check('DDL: independent identities share bytes', () => {
    asset('a', { source_text: '合成来源甲', license_text: '未授权发布' });
    asset('b', { source_text: '合成来源乙' });
    asset('media', { file_id: null, media_id: 'm' });
    asset('source', { file_id: null, source_file_id: 's' });
    assert.equal(db.prepare("SELECT COUNT(*) n FROM project_assets WHERE file_id='f'").get().n, 2);
    assert.equal(
      db.prepare("SELECT license_text FROM project_assets WHERE id='b'").get().license_text,
      null,
    );
    assert.equal(
      db.prepare("SELECT name FROM sqlite_master WHERE name='attachment_links'").get(),
      undefined,
    );
  });
  check('DDL: exactly one file identity / FK / metadata validation', () => {
    constraint(() => asset('no-file', { file_id: null }));
    constraint(() => asset('two-files', { media_id: 'm' }));
    constraint(() => asset('foreign', { file_id: 'foreign-project-file' }));
    constraint(() => asset('empty', { display_name: '  ' }));
    constraint(() => asset('revision', { metadata_revision: -1 }));
    constraint(() => asset('bad-note', { source_text: '' }));
  });
  check('DDL: four real FK targets, one target per link, uniqueness', () => {
    for (const [target, id] of [
      ['project_id', 'p'],
      ['manuscript_id', 'ms'],
      ['unit_id', 'u'],
      ['lexeme_id', 'lex'],
    ])
      link(target, target, id);
    constraint(() => link('duplicate', 'unit_id', 'u'));
    constraint(() => link('cross-project', 'project_id', 'other-project'));
    constraint(() =>
      db
        .prepare(
          `INSERT INTO project_asset_links(id,asset_id,created_at,updated_at) VALUES ('none','a',?,?)`,
        )
        .run(T, T),
    );
    constraint(() =>
      db.prepare(`UPDATE project_asset_links SET unit_id='u' WHERE id='project_id'`).run(),
    );
  });
  check('DDL: unlink never deletes asset / linked soft delete rejected', () => {
    constraint(() =>
      db
        .prepare('UPDATE project_assets SET deleted_at=?,retain_until=? WHERE id=?')
        .run(T, later, 'a'),
    );
    db.exec("DELETE FROM project_asset_links WHERE asset_id='a'");
    assert.equal(db.prepare("SELECT COUNT(*) n FROM project_assets WHERE id='a'").get().n, 1);
    db.prepare('UPDATE project_assets SET deleted_at=?,retain_until=? WHERE id=?').run(
      T,
      later,
      'a',
    );
    constraint(() => link('deleted', 'unit_id', 'u'));
    constraint(() => db.exec("DELETE FROM attachment_files WHERE id='f'"));
    constraint(() => asset('unpaired', { deleted_at: T }));
    constraint(() => asset('shown-active', { reminder_shown_at: T }));
    db.exec(
      "UPDATE project_assets SET deleted_at=NULL,retain_until=NULL,reminder_shown_at=NULL,lifecycle_generation=lifecycle_generation+1 WHERE id='a'",
    );
    link('restored', 'unit_id', 'u');
    constraint(() => db.exec("DELETE FROM units WHERE id='u'"));
  });
  check('SQL transaction: receipt failure rolls back metadata and association', () => {
    db.exec('BEGIN');
    try {
      db.exec("UPDATE project_assets SET display_name='must rollback' WHERE id='a'");
      link('candidate', 'project_id', 'p', 'b');
      db.prepare(
        'INSERT INTO edit_receipts(operation_id,kind,digest,project_id,result_json,committed_at) VALUES (?,?,?,?,?,?)',
      ).run('bad', 'assets.patch', 'short', 'p', '{}', T);
      assert.fail('invalid receipt accepted');
    } catch (error) {
      db.exec('ROLLBACK');
      assert.match(String(error), /constraint/i);
    }
    assert.equal(
      db.prepare("SELECT display_name FROM project_assets WHERE id='a'").get().display_name,
      'a',
    );
    assert.equal(
      db.prepare("SELECT id FROM project_asset_links WHERE id='candidate'").get(),
      undefined,
    );
  });
  check('query plans: 10000 assets / 40000 links use reviewed indexes', () => {
    db.exec('BEGIN');
    for (let i = 0; i < 10000; i++) {
      const id = `bulk-${i}`;
      asset(id);
      for (const [target, value] of [
        ['project_id', 'p'],
        ['manuscript_id', 'ms'],
        ['unit_id', 'u'],
        ['lexeme_id', 'lex'],
      ])
        link(`${id}-${target}`, target, value, id);
    }
    db.exec('COMMIT');
    const plans = [];
    for (const [query, param, index] of [
      ['SELECT id FROM project_assets WHERE file_id=?', 'f', 'project_assets_file'],
      ['SELECT id FROM project_assets WHERE media_id=?', 'm', 'project_assets_media'],
      ['SELECT id FROM project_assets WHERE source_file_id=?', 's', 'project_assets_source'],
      ['SELECT id FROM project_asset_links WHERE asset_id=?', 'a', 'project_asset_links_asset'],
      ...['project', 'manuscript', 'unit', 'lexeme'].map((kind) => [
        `SELECT asset_id FROM project_asset_links WHERE ${kind}_id=?`,
        { project: 'p', manuscript: 'ms', unit: 'u', lexeme: 'lex' }[kind],
        `project_asset_links_${kind}`,
      ]),
      ['SELECT id FROM unit_text_audios WHERE file_id=?', 'f', 'unit_text_audios_file'],
      ['SELECT id FROM manuscripts WHERE media_id=?', 'm', 'manuscripts_media'],
      ['SELECT id FROM sources WHERE media_id=?', 'm', 'sources_media'],
      [
        "SELECT id FROM unit_texts WHERE json_extract(provenance_json, '$.relpath')=?",
        'sources/' + 'b'.repeat(64) + '.textgrid',
        'unit_texts_source_relpath',
      ],
      [
        "SELECT id FROM lexemes WHERE json_extract(provenance_json, '$.relpath')=?",
        'sources/' + 'b'.repeat(64) + '.textgrid',
        'lexemes_source_relpath',
      ],
    ]) {
      const detail = db
        .prepare(`EXPLAIN QUERY PLAN ${query}`)
        .all(param)
        .map((r) => r.detail)
        .join('; ');
      assert.ok(detail.includes(index), detail);
      assert.ok(!/SCAN /.test(detail), detail);
      plans.push(detail);
    }
    console.log(JSON.stringify({ queryPlans: plans }));
  });
  check('retention: 90 days AND 7 days after actual reminder', () => {
    const canPurge = (deleted, retain, shown, now) =>
      deleted !== null &&
      shown !== null &&
      Date.parse(now) >= Math.max(Date.parse(retain), Date.parse(shown) + 7 * 86400000);
    assert.equal(canPurge(T, later, null, '2028-01-01T00:00:00.000Z'), false);
    assert.equal(canPurge(T, later, '2027-03-04T00:00:00.000Z', later), false);
    assert.equal(canPurge(T, later, '2027-02-01T00:00:00.000Z', later), true);
  });
  const tables = db
    .prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
    )
    .all()
    .map((r) => r.name);
  check('candidate payload: full table snapshot reload / retention reminder reset', () => {
    db.exec("DELETE FROM project_asset_links WHERE asset_id='a'");
    db.prepare(
      "UPDATE project_assets SET deleted_at=?,retain_until=?,reminder_shown_at=? WHERE id='a'",
    ).run(T, later, T);
    const clone = new DatabaseSync(':memory:');
    try {
      clone.exec(sql);
      clone.exec('PRAGMA foreign_keys=ON; BEGIN; PRAGMA defer_foreign_keys=ON;');
      const pending = new Set(tables);
      const ordered = [];
      while (pending.size) {
        const ready = [...pending].filter((name) => {
          const deps = clone
            .prepare(`PRAGMA foreign_key_list(${name})`)
            .all()
            .map((r) => r.table)
            .filter((dep) => dep !== name && !(name === 'layers' && dep === 'layer_languages'));
          if (name === 'unit_texts') deps.push('layer_links');
          return deps.every((dep) => !pending.has(dep));
        });
        assert.ok(ready.length, 'candidate FK order cycle');
        for (const name of ready) {
          pending.delete(name);
          ordered.push(name);
        }
      }
      for (const name of ordered) {
        for (const row of db.prepare(`SELECT * FROM ${name}`).all()) {
          const storing = { ...row };
          // Lifecycle is restored after links, matching the current package contract.
          if (name === 'project_assets') {
            storing.deleted_at = null;
            storing.retain_until = null;
            storing.reminder_shown_at = null;
          }
          const cols = Object.keys(storing);
          clone
            .prepare(`INSERT INTO ${name} (${cols}) VALUES (${cols.map(() => '?')})`)
            .run(...Object.values(storing));
        }
      }
      clone
        .prepare(
          "UPDATE project_assets SET deleted_at=?,retain_until=?,reminder_shown_at=NULL WHERE id='a'",
        )
        .run(T, later);
      clone.exec('COMMIT; PRAGMA foreign_keys=ON;');
      assert.deepEqual(clone.prepare('PRAGMA foreign_key_check').all(), []);
      assert.equal(
        clone.prepare("SELECT source_text FROM project_assets WHERE id='a'").get().source_text,
        '合成来源甲',
      );
      assert.equal(
        clone.prepare("SELECT reminder_shown_at FROM project_assets WHERE id='a'").get()
          .reminder_shown_at,
        null,
      );
    } finally {
      clone.close();
    }
  });
  db.close();
  db = open();
  check('candidate close/reopen: identity / metadata / lifecycle survive', () => {
    assert.equal(db.prepare('PRAGMA user_version').get().user_version, 38);
    assert.equal(
      db.prepare("SELECT source_text FROM project_assets WHERE id='a'").get().source_text,
      '合成来源甲',
    );
    assert.equal(
      db.prepare("SELECT COUNT(*) n FROM project_asset_links WHERE asset_id='bulk-9999'").get().n,
      4,
    );
    assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
  });
  check('file publication: reproduce shared partial corruption deterministically', () => {
    const sourceFile = path.join(dir, 'source.wav');
    const tmp = path.join(dir, 'bad.partial');
    const target = path.join(dir, 'bad.wav');
    fs.writeFileSync(sourceFile, Buffer.alloc(65536, 7));
    fs.copyFileSync(sourceFile, tmp);
    assert.equal(hash(fs.readFileSync(tmp)), hash(fs.readFileSync(sourceFile)));
    const b = fs.openSync(tmp, 'w'); // B truncates A's already checked file.
    fs.writeSync(b, Buffer.alloc(128, 7));
    fs.renameSync(tmp, target); // A publishes B's incomplete bytes.
    assert.notEqual(hash(fs.readFileSync(target)), hash(fs.readFileSync(sourceFile)));
    fs.closeSync(b);
  });
  check(
    'file publication: private exclusive temp / link no-clobber survives same interleave',
    () => {
      const bytes = Buffer.alloc(65536, 7);
      const a = path.join(dir, 'a.unique.partial');
      const b = path.join(dir, 'b.unique.partial');
      const target = path.join(dir, 'good.wav');
      fs.writeFileSync(a, bytes, { flag: 'wx' });
      assert.throws(() => fs.writeFileSync(a, 'truncate', { flag: 'wx' }), { code: 'EEXIST' });
      assert.equal(hash(fs.readFileSync(a)), hash(bytes));
      const fd = fs.openSync(b, 'wx');
      fs.writeSync(fd, bytes.subarray(0, 128));
      fs.linkSync(a, target);
      fs.unlinkSync(a);
      assert.equal(hash(fs.readFileSync(target)), hash(bytes));
      fs.writeSync(fd, bytes.subarray(128));
      fs.fsyncSync(fd);
      fs.closeSync(fd);
      assert.equal(hash(fs.readFileSync(b)), hash(bytes));
      assert.throws(() => fs.linkSync(b, target), { code: 'EEXIST' });
      assert.equal(hash(fs.readFileSync(target)), hash(bytes));
      fs.unlinkSync(b);
      assert.equal(fs.statSync(target).nlink, 1);
    },
  );
  check('file publication: source mutation detected / owned temps only', () => {
    const sourceFile = path.join(dir, 'changing.wav');
    const tmp = path.join(dir, 'own.partial');
    fs.writeFileSync(sourceFile, 'before');
    const expected = hash(fs.readFileSync(sourceFile));
    fs.writeFileSync(sourceFile, 'after');
    fs.copyFileSync(sourceFile, tmp, fs.constants.COPYFILE_EXCL);
    assert.notEqual(hash(fs.readFileSync(tmp)), expected);
    fs.unlinkSync(tmp);
    assert.equal(fs.readFileSync(sourceFile, 'utf8'), 'after');
    const link = path.join(dir, 'symlink');
    fs.symlinkSync(sourceFile, link);
    assert.equal(fs.lstatSync(link).isSymbolicLink(), true);
    const hard = path.join(dir, 'hardlink');
    fs.linkSync(sourceFile, hard);
    assert.ok(fs.lstatSync(hard).nlink > 1);
  });
  console.log(
    JSON.stringify(
      {
        candidateVersion: 38,
        schemaSha256: hash(sql),
        tables: [...sql.matchAll(/^CREATE TABLE ([A-Za-z0-9_]+) \(/gm)].map((m) => m[1]),
        groupsPassed: groups.length,
        groups,
        scope: 'design probe; not production entry, Electron, or cross-platform verification',
      },
      null,
      2,
    ),
  );
} finally {
  db?.close();
  fs.rmSync(dir, { recursive: true, force: true });
}
