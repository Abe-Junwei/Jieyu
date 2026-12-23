// Synthetic data only. Separates current behavior from an isolated proposal.
const assert = require('node:assert/strict');
const { mkdtempSync, writeFileSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { randomUUID } = require('node:crypto');
const Database = require('better-sqlite3');
const load = require('jiti').createJiti(__filename, { fsCache: false });
const desktop = (name) => load('../../src/db/desktop/' + name + '.ts');
const { unzipSync, strFromU8 } = require('fflate');
const { prepareAssetCandidate, resetAssetCandidates } = desktop('projectAssetCandidates');
const { importProjectAsset } = desktop('projectAssetImport');
const { bindSessionEdit, expireSessionEdit } = desktop('sessionEdit');
const { historyState, withHistoryTransaction } = desktop('sessionHistory');
const { replaySessionHistory } = desktop('historyCommands');
const { exportDesktopJym, importDesktopJym } = desktop('projectExchange');
const { openProject } = desktop('openProject');
const { prepareImportTicket } = desktop('importOutcome');
const { openConfiguredFixture } = load('../../src/test/desktopConfiguredFixture.ts');
function wav() {
  const b = Buffer.alloc(16044);
  b.write('RIFF');
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(8000, 24);
  b.writeUInt32LE(16000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(16000, 40);
  return b;
}
async function baseline(root) {
  const folder = join(root, 'project'),
    source = join(root, 'PRIVATE_SOURCE.wav');
  writeFileSync(source, wav());
  const project = openConfiguredFixture(folder),
    db = project.db;
  const scope = { folder, sessionId: randomUUID(), ownerId: 1, epoch: 1 };
  bindSessionEdit(scope.sessionId);
  const query = (d) =>
    d
      .prepare(
        'SELECT a.id,display_name,media_id,filename FROM project_assets a JOIN media m ON m.id=a.media_id ORDER BY display_name',
      )
      .all();
  let backup, rows;
  try {
    for (const displayName of ['B.wav', 'C.wav']) {
      const candidateId = await prepareAssetCandidate(
        scope,
        source,
        () => true,
        async () => ({ status: 'ready', durationSec: 1 }),
      );
      const input = {
        candidateId,
        operationId: randomUUID(),
        association: null,
        choice: {
          kind: 'new',
          information: {
            displayName,
            description: null,
            sourceText: null,
            licenseText: null,
            accessText: null,
          },
        },
      };
      assert.equal(
        prepareImportTicket(db, scope, 'assets.import', input).operationId,
        input.operationId,
      );
      const saved = importProjectAsset(db, scope, input);
      assert.equal(importProjectAsset(db, scope, input).asset.id, saved.asset.id);
    }
    rows = query(db);
    assert.deepEqual(
      rows.map((r) => r.display_name),
      ['B.wav', 'C.wav'],
    );
    assert.equal(rows[0].media_id, rows[1].media_id);
    assert.equal(rows[0].filename, 'PRIVATE_SOURCE.wav');
    const scopeId = 'project/' + db.prepare('select id from project').get().id;
    for (const direction of ['undo', 'redo']) {
      const h = historyState(scope.sessionId, scopeId);
      withHistoryTransaction(db, () =>
        replaySessionHistory(
          db,
          scope.sessionId,
          {
            scopeId,
            frameId: h[direction].at(-1).frameId,
            revisions: { [scopeId]: h.revision },
            operationId: randomUUID(),
          },
          direction,
        ),
      );
      assert.deepEqual(query(db), direction === 'undo' ? rows.slice(0, 1) : rows);
    }
    const exchange = exportDesktopJym(db, folder);
    const tables = JSON.parse(strFromU8(unzipSync(exchange)['data/project.json'])).tables;
    assert.equal(tables.media[0].filename, 'PRIVATE_SOURCE.wav');
    console.log(
      'BASE shared media, replay, undo/redo OK; original name in exchange; ticket issued; exchange receipt kinds',
      tables.edit_receipts.map((r) => r.kind),
    );
    backup = exportDesktopJym(db, folder, 'backup');
    // Probe snapshot selection in a disposable transaction, rolled back before reopen.
    db.exec('BEGIN');
    try {
      db.exec(
        "CREATE TABLE probe_preset(label TEXT); INSERT INTO probe_preset VALUES('PRIVATE_RULE')",
      );
      const pack = exportDesktopJym(db, folder);
      const exported = JSON.parse(strFromU8(unzipSync(pack)['data/project.json'])).tables;
      assert.equal(exported.probe_preset[0].label, 'PRIVATE_RULE');
      console.log('CANARY new table included in ordinary JYM by default');
    } finally {
      db.exec('ROLLBACK');
    }
  } finally {
    resetAssetCandidates();
    expireSessionEdit();
    project.close();
  }
  const restored = join(root, 'restore');
  importDesktopJym(restored, backup);
  for (const path of [folder, restored]) {
    const reopened = openProject(path);
    try {
      assert.deepEqual(query(reopened.db), rows);
    } finally {
      reopened.close();
    }
  }
  assert.deepEqual(readFileSync(source), wav());
  console.log('BASE project reopen and separate JYM install/readback OK');
}
async function run() {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-naming-'));
  try {
    await baseline(root);
    await model(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}
require('node:test')('probe-1d6b-naming', run);

// Candidate transaction protocol. No schema injection into the product project.
async function model(root) {
  const file = join(root, 'model.sqlite'),
    a = new Database(file),
    b = new Database(file);
  const key = (s) => s.normalize('NFC').toLowerCase();
  const max = 999999999;
  a.exec(`CREATE TABLE preset(id TEXT PRIMARY KEY,prefix TEXT UNIQUE,n INTEGER CHECK(n BETWEEN 1 AND 1000000000),rev INTEGER,active INTEGER);
 CREATE TABLE owner(prefix TEXT PRIMARY KEY,rule TEXT NOT NULL REFERENCES preset(id));
 CREATE TRIGGER guardPrefix BEFORE UPDATE OF prefix ON preset
 WHEN EXISTS(SELECT 1 FROM owner WHERE prefix=NEW.prefix AND rule<>NEW.id)
 BEGIN SELECT RAISE(ABORT,'reserved'); END;
 CREATE TRIGGER guardNew BEFORE INSERT ON preset
 WHEN EXISTS(SELECT 1 FROM owner WHERE prefix=NEW.prefix AND rule<>NEW.id)
 BEGIN SELECT RAISE(ABORT,'reserved'); END;
 CREATE TABLE asset(id TEXT PRIMARY KEY,dir TEXT,name TEXT,k TEXT);
 CREATE INDEX lookup ON asset(dir,k);
 CREATE TABLE receipt(op TEXT PRIMARY KEY,intent TEXT,asset TEXT);
 INSERT INTO preset VALUES('r','klyf',39,1,1),('s','words',1,1,1);
 INSERT INTO asset VALUES ('else','other','klyf0039_story.wav','klyf0039_story.wav'),('plain','root','KLYF0039.wav','klyf0039.wav');`);
  const state = (db, id = 'r') => db.prepare('select * from preset where id=?').get(id);
  const used = (db, d, name) =>
    db.prepare('select 1 from asset where dir=? and k=?').get(d, key(name));
  function preview(db, id = 'r', desc = 'story', dir = 'root') {
    const r = state(db, id);
    if (!r?.active) throw Error('inactive');
    for (let n = r.n; n <= max; n++) {
      const name = r.prefix + String(n).padStart(4, '0') + (desc ? '_' + desc : '') + '.wav';
      if (!used(db, dir, name)) return { id, rev: r.rev, n, name, dir, desc };
    }
    throw Error('exhausted');
  }
  const inspect = (db, op) => db.prepare('SELECT * FROM receipt WHERE op=?').get(op);
  function submit(db, op, p, content = 'bytes', fail = false) {
    return db
      .transaction(() => {
        const intent = JSON.stringify([p.id, p.rev, p.n, p.name, p.dir, p.desc, content]);
        const old = inspect(db, op);
        if (old) {
          if (old.intent !== intent) throw Error('different intent');
          return old.asset;
        }
        assert.deepEqual(preview(db, p.id, p.desc, p.dir), p, 'reconfirm');
        const id = randomUUID();
        db.prepare('insert into asset values(?,?,?,?)').run(id, p.dir, p.name, key(p.name));
        const r = state(db, p.id);
        db.prepare('insert into owner values(?,?) on conflict(prefix) do nothing').run(
          r.prefix,
          p.id,
        );
        assert.equal(db.prepare('select rule from owner where prefix=?').get(r.prefix).rule, p.id);
        assert.equal(
          db
            .prepare('update preset set n=?,rev=rev+1 where id=? and rev=? and active=1')
            .run(p.n + 1, p.id, p.rev).changes,
          1,
        );
        db.prepare('insert into receipt values(?,?,?)').run(op, intent, id);
        if (fail) throw Error('late failure');
        return id;
      })
      .immediate();
  }
  try {
    const p = preview(a),
      q = preview(b);
    assert.equal(p.name, 'klyf0039_story.wav');
    assert.equal(state(b).n, 39);
    assert.equal(inspect(b, 'lost'), undefined);
    b.pragma('busy_timeout=0');
    a.transaction(() =>
      assert.throws(() => submit(b, 'busy', q), { code: 'SQLITE_BUSY' }),
    ).immediate();
    assert.throws(() => submit(a, 'fail', p, 'bytes', true), /late failure/);
    assert.equal(inspect(b, 'fail'), undefined);
    assert.equal(state(b).n, 39);
    assert.equal(used(b, 'root', p.name), undefined);
    assert.equal(b.prepare('select count(*) c from owner').get().c, 0);
    const id = submit(a, 'lost', p);
    assert.throws(() => submit(b, 'stale', q), /reconfirm/);
    assert.equal(inspect(b, 'lost').asset, id);
    assert.equal(submit(b, 'lost', q), id);
    assert.throws(() => submit(b, 'lost', q, 'changed'), /different intent/);
    assert.equal(state(a).n, 40);
    assert.equal(state(a, 's').n, 1);
    a.prepare('delete from asset where id=?').run(id);
    assert.equal(state(a).n, 40);
    a.prepare('insert into asset values(?,?,?,?)').run('conflict', 'root', p.name, key(p.name));
    const redo = a.transaction(() => {
      if (used(a, p.dir, p.name)) throw Error('occupied');
      a.prepare('insert into asset values(?,?,?,?)').run(id, p.dir, p.name, key(p.name));
    }).immediate;
    assert.throws(redo, /occupied/);
    a.exec("update asset set dir='other' where id='conflict'");
    redo();
    assert.equal(state(a).n, 40);
    a.exec("insert into asset values('c','root','KLYF0040_STORY.wav','klyf0040_story.wav')");
    assert.equal(preview(b).n, 41);
    submit(a, 'skip', preview(b));
    assert.equal(state(b).n, 42);
    const stale = preview(a);
    a.exec("update preset set active=0,rev=rev+1 where id='r'");
    assert.throws(() => submit(b, 'off', stale), /inactive/);
    a.exec("update preset set active=1,rev=rev+1,prefix='new' where id='r'");
    assert.throws(() => submit(b, 'changed', stale), /reconfirm/);
    assert.equal(state(a).n, 42);
    assert.equal(a.prepare("select rule from owner where prefix='klyf'").get().rule, 'r');
    assert.throws(() => a.exec("update preset set prefix='klyf' where id='s'"), /reserved/);
    assert.throws(() => a.exec("insert into preset values('t','klyf',1,1,1)"), /reserved/);
    assert.equal(key('E\u0301.wav'), key('é.WAV'));
    a.exec("update preset set n=999999999 where id='s'");
    const last = preview(b, 's');
    submit(a, 'last', last);
    assert.throws(() => preview(b, 's'), /exhausted/);
    assert.equal(state(b).n, 42);
    await a.backup(join(root, 'model-backup.sqlite'));
  } finally {
    a.close();
    b.close();
  }
  for (const path of [file, join(root, 'model-backup.sqlite')]) {
    const d = new Database(path, { readonly: true });
    try {
      assert.equal(state(d).n, 42);
      assert.equal(preview(d).name, 'new0042_story.wav');
      assert.equal(d.prepare("select rule from owner where prefix='klyf'").get().rule, 'r');
      assert.equal(
        d.prepare('select name from asset where id=?').get(inspect(d, 'lost').asset).name,
        'klyf0039_story.wav',
      );
      assert.throws(() => preview(d, 's'), /exhausted/);
      assert.deepEqual(d.pragma('foreign_key_check'), []);
    } finally {
      d.close();
    }
  }
  console.log(
    'MODEL two connections, rollback, stale preview, receipt, redo, prefix, exhaustion, reopen and SQLite backup OK',
  );
}
