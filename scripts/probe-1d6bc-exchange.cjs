// Development-format 53 only. Synthetic project, current exporters and payload writer,
// candidate columns in isolated SQLite. No version changes, live session or real files.
const assert = require('node:assert/strict');
const { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { createHash } = require('node:crypto');
const Database = require('better-sqlite3');
const { strFromU8, unzipSync } = require('fflate');
const load = require('jiti').createJiti(__filename, { fsCache: false });
const { DESKTOP_PROJECT_SCHEMA_SQL, DESKTOP_PROJECT_USER_VERSION } = load(
  '../src/db/desktop/schema.ts',
);
const {
  exportDesktopManuscriptJyt,
  exportDesktopVideoManuscript,
  exportDesktopJyt,
  exportDesktopJym,
} = load('../src/db/desktop/projectExchange.ts');
const { insertProjectPayload } = load('../src/db/desktop/projectExchangePayload.ts');
assert.equal(DESKTOP_PROJECT_USER_VERSION, 53, 'Revisit probe after format changes');

// Read only the candidate DDL sections to avoid maintaining another copy.
function sqlBlocks(domain) {
  const file = join(
    __dirname,
    '../docs/execution/specs/desktop-fieldwork-' + domain + '/design.md',
  );
  return Array.from(readFileSync(file, 'utf8').matchAll(/^```sql\n([\s\S]*?)^```/gm), (m) =>
    m[1].trim(),
  );
}
const [cols, triggers] = sqlBlocks('identifiers');
const folders = sqlBlocks('folders').find((b) => b.startsWith('CREATE TABLE project_folders('));
assert.ok(folders && triggers.includes('CREATE TABLE identifier_counters('));
let schema = DESKTOP_PROJECT_SCHEMA_SQL;
for (const block of cols.split('\n\n')) {
  const [comment, ...lines] = block.split('\n');
  const start = 'CREATE TABLE ' + comment.slice(3) + ' (';
  assert.ok(schema.includes(start));
  schema = schema.replace(start, start + lines.join('\n') + ',');
}
schema += triggers + folders;
function create(file = ':memory:') {
  const db = new Database(file);
  db.exec('PRAGMA foreign_keys=ON;' + schema);
  return db;
}

const bytes = Buffer.from('probe');
const digest = createHash('sha256').update(bytes).digest('hex');
const attachment = 'attachments/objects/' + digest;
function seed(db, root) {
  mkdirSync(join(root, 'attachments', 'objects'), { recursive: true });
  writeFileSync(join(root, attachment), bytes, { flag: 'wx' });
  db.transaction(() =>
    db.exec(`
INSERT INTO project (short_code,id,title_json,created_at,updated_at) VALUES ('FN','p','{"und":"Field notes"}','t','t');
INSERT INTO languages (id,name_json,source_type,created_at,updated_at) VALUES
 ('a','{"und":"A"}','user-custom','t','t'),('b','{"und":"B"}','user-custom','t','t');
INSERT INTO project_languages (project_id,role,language_id,orthography_id,sort_order) VALUES ('p','object','a',NULL,0),('p','working','b',NULL,0);
INSERT INTO project_folders(id,parent_id,name) VALUES ('root',NULL,'Root'),('keep','root','Keep'),('private','root','Private');
INSERT INTO identifier_counters VALUES ('doc',12),('img',18),('aud',128),('vid',4),('res',0);
INSERT INTO manuscripts(serial,id,title_json,created_at,updated_at,folder_id,location_revision) VALUES
 (1,'m','{"und":"Clip"}','t','t','keep',2),(2,'other','{"und":"Other"}','t','t','private',2);
INSERT INTO manuscript_languages VALUES ('m','object','a',NULL,0),('m','working','b',NULL,0),('other','object','a',NULL,0),('other','working','b',NULL,0);
INSERT INTO attachment_files VALUES ('file','${digest}','${attachment}',5,'image','image/jpeg','ready','t');
INSERT INTO project_assets(serial,number_kind,id,file_id,display_name,created_at,updated_at,folder_id) VALUES(1,'img','privateasset','file','Private','2026-12-23T00:00:00.000Z','2026-12-23T00:00:00.000Z','private');
INSERT INTO identifier_origins VALUES ('privateasset',NULL,'imported','source','asset','o','zz_img_0001'),(NULL,'m','derived','p','manuscript','other','FN_doc_0002');
`),
  )();
}
function unpack(payload, kind = 'jyt') {
  const files = unzipSync(payload);
  assert.equal(JSON.parse(strFromU8(files['META-INF/manifest.json'])).package, kind);
  if (kind === 'jym') assert.deepEqual(Buffer.from(files[attachment]), bytes);
  else assert.equal(files[attachment], undefined);
  return JSON.parse(strFromU8(files['data/project.json'])).tables;
}
function verify(root, name, t, scoped, origins) {
  const file = join(root, name + '.sqlite');
  const out = create(file);
  try {
    insertProjectPayload(out, Object.fromEntries(Object.entries(t).reverse()));
  } finally {
    out.close();
  }
  const db = new Database(file, { readonly: true });
  try {
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    assert.equal(db.prepare('SELECT count(*) n FROM project_folders').get().n, scoped ? 0 : 3);
    assert.deepEqual(
      db.prepare("SELECT serial,folder_id,location_revision FROM manuscripts WHERE id='m'").get(),
      { serial: 1, folder_id: scoped ? null : 'keep', location_revision: scoped ? 1 : 2 },
    );
    assert.equal(db.prepare('SELECT count(*) n FROM identifier_origins').get().n, origins);
    assert.deepEqual(
      db.prepare("SELECT source_number FROM identifier_origins WHERE manuscript_id='m'").get(),
      origins ? { source_number: 'FN_doc_0002' } : undefined,
    );
    assert.equal(db.prepare('SELECT short_code FROM project').get().short_code, 'FN');
    assert.deepEqual(
      db.prepare('SELECT kind,high_water FROM identifier_counters ORDER BY kind').raw().all(),
      [
        ['aud', 128],
        ['doc', 12],
        ['img', 18],
        ['res', 0],
        ['vid', 4],
      ],
    );
    assert.equal(
      db.prepare("SELECT high_water FROM identifier_counters WHERE kind='doc'").get().high_water,
      12,
    );
    assert.deepEqual(
      db.prepare('SELECT number_kind,serial,folder_id FROM project_assets').all(),
      scoped ? [] : [{ number_kind: 'img', serial: 1, folder_id: 'private' }],
    );
    console.log(name, 'reopen OK');
  } finally {
    db.close();
  }
}
function probe(root, db) {
  seed(db, root);
  const full = unpack(exportDesktopJyt(db));
  const one = unpack(exportDesktopManuscriptJyt(db, ['m']));
  const video = unpack(exportDesktopVideoManuscript(db, root, 'm', 'annotations'));
  // Counterexamples: current projection cannot safely carry these proposed fields as-is.
  assert.equal(one.manuscripts.length, 1);
  assert.equal(one.project_folders.length, 3);
  assert.equal(video.project_folders.length, 0);
  assert.equal(video.manuscripts[0].folder_id, 'keep');
  assert.equal(one.project_assets.length, 0);
  assert.equal(one.identifier_origins.length, 2);
  assert.equal(video.identifier_counters.length, 0);
  assert.equal(video.identifier_origins.length, 0);
  const broken = create();
  try {
    assert.throws(() => insertProjectPayload(broken, video), /doc serial exceeds counter/);
    assert.equal(broken.prepare('SELECT count(*) n FROM project').get().n, 0);
    for (const t of [one, { ...video, identifier_counters: full.identifier_counters }]) {
      assert.throws(
        () => insertProjectPayload(broken, t),
        t === one ? /invalid material identifier/ : /references are invalid/,
      );
      assert.equal(broken.prepare('SELECT count(*) n FROM project').get().n, 0);
    }
  } finally {
    broken.close();
  }
  console.log('Baseline projection conflicts reproduced and rolled back');
  // Change only the in-memory selected payloads. Neither exporter nor schema on disk changes.
  for (const t of [one, video]) {
    t.identifier_counters = full.identifier_counters;
    t.identifier_origins =
      t === one ? t.identifier_origins.filter((r) => r.manuscript_id === 'm') : [];
    t.project_folders = [];
    for (const r of [...t.manuscripts, ...t.project_assets])
      Object.assign(r, { folder_id: null, location_revision: 1 });
  }
  for (const [kind, error] of [
    ['img', /asset serial exceeds counter/],
    ['doc', /doc serial exceeds counter/],
  ]) {
    for (const missing of [false, true]) {
      const bad = structuredClone(full);
      if (missing)
        bad.identifier_counters = bad.identifier_counters.filter((row) => row.kind !== kind);
      else bad.identifier_counters.find((row) => row.kind === kind).high_water = 0;
      const attempt = create();
      try {
        assert.throws(() => insertProjectPayload(attempt, bad), error);
        for (const table of [
          'project',
          'identifier_counters',
          'project_assets',
          'manuscripts',
          'identifier_origins',
        ]) {
          assert.equal(attempt.prepare('SELECT count(*) n FROM ' + table).get().n, 0);
        }
      } finally {
        attempt.close();
      }
    }
  }
  console.log('Missing / low counters: 4 restore attempts rolled back');
  full.project_folders.reverse();
  verify(root, 'full-jyt', full, false, 2);
  verify(root, 'selected-jyt', one, true, 1);
  verify(root, 'video-annotations-jyt', video, true, 0);
  for (const purpose of ['exchange', 'backup']) {
    verify(root, purpose + '-jym', unpack(exportDesktopJym(db, root, purpose), 'jym'), false, 2);
  }
}
const root = mkdtempSync(join(tmpdir(), 'jieyu-1d6bc-payload-'));
const db = create();
try {
  probe(root, db);
} finally {
  db.close();
  rmSync(root, { recursive: true, force: true });
}
