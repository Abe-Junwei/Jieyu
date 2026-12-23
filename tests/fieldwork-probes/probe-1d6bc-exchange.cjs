// Development-format 54 only. Synthetic project, current exporters and payload writer,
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
  '../../src/db/desktop/schema.ts',
);
const {
  exportDesktopManuscriptJyt,
  exportDesktopVideoManuscript,
  exportDesktopJyt,
  exportDesktopJym,
} = load('../../src/db/desktop/projectExchange.ts');
const { insertProjectPayload } = load('../../src/db/desktop/projectExchangePayload.ts');
assert.equal(DESKTOP_PROJECT_USER_VERSION, 54, 'Revisit probe after format changes');

// Read only the candidate DDL sections to avoid maintaining another copy.
function sqlBlocks(domain) {
  const file = join(
    __dirname,
    '../../docs/execution/specs/desktop-fieldwork-' + domain + '/design.md',
  );
  return Array.from(readFileSync(file, 'utf8').matchAll(/^```sql\n([\s\S]*?)^```/gm), (m) =>
    m[1].trim(),
  );
}
const folders = sqlBlocks('folders').find((b) => b.startsWith('CREATE TABLE project_folders('));
assert.ok(folders);
const schema = DESKTOP_PROJECT_SCHEMA_SQL + folders;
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
INSERT INTO project (id,title_json,created_at,updated_at) VALUES ('p','{"und":"Field notes"}','t','t');
INSERT INTO languages (id,name_json,source_type,created_at,updated_at) VALUES
 ('a','{"und":"A"}','user-custom','t','t'),('b','{"und":"B"}','user-custom','t','t');
INSERT INTO project_languages (project_id,role,language_id,orthography_id,sort_order) VALUES ('p','object','a',NULL,0),('p','working','b',NULL,0);
INSERT INTO project_folders(id,parent_id,name,name_key) VALUES ('root',NULL,'Root','root'),('keep','root','Keep','keep'),('private','root','Private','private'),('empty','root','Empty','empty');
INSERT INTO manuscripts(id,title_json,created_at,updated_at,folder_id,location_revision) VALUES
 ('m','{"und":"Clip"}','t','t','keep',2),('other','{"und":"Other"}','t','t','private',2);
INSERT INTO manuscript_languages VALUES ('m','object','a',NULL,0),('m','working','b',NULL,0),('other','object','a',NULL,0),('other','working','b',NULL,0);
INSERT INTO attachment_files VALUES ('file','${digest}','${attachment}',5,'image','image/jpeg','ready','t');
INSERT INTO project_assets(id,file_id,display_name,created_at,updated_at,folder_id) VALUES('privateasset','file','Private','2026-12-23T00:00:00.000Z','2026-12-23T00:00:00.000Z' ,'private');
INSERT INTO project_asset_links(id,asset_id,manuscript_id,created_at,updated_at)
 VALUES('linked','privateasset','m','t','t');
UPDATE project_assets SET location_revision=7 WHERE id='privateasset';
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
function verify(root, name, t, scoped) {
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
    assert.equal(db.prepare('SELECT count(*) n FROM project_folders').get().n, scoped ? 0 : 4);
    assert.deepEqual(
      db.prepare("SELECT folder_id,location_revision FROM manuscripts WHERE id='m'").get(),
      { folder_id: scoped ? null : 'keep', location_revision: scoped ? 1 : 2 },
    );
    assert.deepEqual(
      db.prepare('SELECT id, folder_id, location_revision FROM project_assets').raw().all(),
      name === 'video-annotations-jyt'
        ? []
        : [['privateasset', scoped ? null : 'private', scoped ? 1 : 7]],
    );
    assert.equal(
      db
        .prepare(
          "SELECT count(*) FROM project_asset_links WHERE asset_id='privateasset' AND manuscript_id='m'",
        )
        .pluck()
        .get(),
      name === 'video-annotations-jyt' ? 0 : 1,
    );
    assert.equal(
      db
        .prepare("SELECT count(*) FROM project_folders WHERE id='empty' AND name_key='empty'")
        .pluck()
        .get(),
      scoped ? 0 : 1,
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
  assert.deepEqual(one.project_folders, []);
  const ordinary = unpack(exportDesktopJym(db, root, 'exchange'), 'jym');
  const backup = unpack(exportDesktopJym(db, root, 'backup'), 'jym');
  assert.deepEqual(full.project_folders, []);
  assert.deepEqual(ordinary.project_folders, []);
  assert.equal(backup.project_folders.length, 4);
  assert.equal(video.project_folders.length, 0);
  assert.equal(video.manuscripts[0].folder_id, 'keep');
  assert.equal(one.project_assets.length, 1);
  assert.equal(one.project_assets[0].folder_id, 'private');
  assert.equal(one.project_assets[0].location_revision, 7);
  const broken = create();
  try {
    assert.throws(() => insertProjectPayload(broken, video), /references are invalid/);
    assert.equal(broken.prepare('SELECT count(*) n FROM project').get().n, 0);
  } finally {
    broken.close();
  }
  console.log('Isolated C folder conflict rolled back');
  // Change only the in-memory selected payloads. Neither exporter nor schema on disk changes.
  for (const t of [one, video]) {
    t.project_folders = [];
    for (const r of [...t.manuscripts, ...t.project_assets])
      Object.assign(r, { folder_id: null, location_revision: 1 });
  }
  // Simulate a future explicit full-project allowlist entry for the candidate table.
  full.project_folders = [...backup.project_folders].reverse();
  ordinary.project_folders = backup.project_folders;
  verify(root, 'full-jyt', full, false);
  verify(root, 'selected-jyt', one, true);
  verify(root, 'video-annotations-jyt', video, true);
  verify(root, 'exchange-jym', ordinary, false);
  verify(root, 'backup-jym', backup, false);
}
require('node:test')('probe-1d6bc-exchange', async () => {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-1d6bc-payload-'));
  const db = create();
  try {
    probe(root, db);
  } finally {
    db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
