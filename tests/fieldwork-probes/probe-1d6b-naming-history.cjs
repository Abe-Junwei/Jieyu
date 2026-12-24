// D2: isolated candidate commands; real project history stack and SQLite transactions.
// No product SessionEdit kinds or history dispatchers are registered by this probe.
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const assert = require('node:assert/strict');
const Database = require('better-sqlite3');
const load = require('jiti').createJiti(__filename, { fsCache: false });
const history = load('../../src/db/desktop/sessionHistory.ts');
const { DESKTOP_PROJECT_SCHEMA_SQL } = load('../../src/db/desktop/schema.ts');
require('node:test')('probe-1d6b-naming-history', async () => {
  const root = mkdtempSync(join(tmpdir(), 'jieyu-preset-history-'));
  const file = join(root, 'history.sqlite');
  let db = new Database(file);
  const session = 'synthetic',
    scopeId = 'project/probe';
  const tx = (fn) => history.withHistoryTransaction(db, fn);
  const state = () => history.historyState(session, scopeId);
  const read = () => db.prepare('SELECT * FROM preset').get();
  const name = () => db.prepare('SELECT name FROM imported').pluck().get();
  function command(kind, edit, fail = false) {
    tx(() => {
      const undo = edit();
      history.rememberHistoryFrame(session, { kind, undo }, [scopeId]);
      if (fail) throw Error('fault after history');
    });
  }
  function adjust(next, rev, prefix = read().prefix) {
    command('probe.adjust', () => {
      const before = read();
      if (
        !Number.isSafeInteger(next) ||
        next > 999999999 ||
        next <= before.next ||
        rev !== before.rev
      )
        throw Error('invalid adjustment');
      db.prepare('UPDATE preset SET next=?,prefix=?,rev=rev+1').run(next, prefix);
      return { before: before.next, after: next, oldPrefix: before.prefix, newPrefix: prefix };
    });
  }
  function take(fail = false) {
    command(
      'probe.take',
      () => {
        const { next, prefix } = read();
        if (next > 999999999) throw Error('exhausted');
        const filename = prefix + String(next).padStart(4, '0') + '.wav';
        db.prepare("INSERT INTO imported VALUES (?,?,'root')").run('asset', filename);
        db.prepare('UPDATE preset SET used=next,next=next+1,rev=rev+1').run();
        return { filename, dir: 'root' };
      },
      fail,
    );
  }
  function request(direction) {
    const book = state();
    return {
      scopeId,
      frameId: book[direction].at(-1)?.frameId,
      revisions: { [scopeId]: book.revision },
    };
  }
  function replay(direction, req = request(direction), fault = false) {
    tx(() => {
      const frame = history.requireHistoryFrame(session, req, direction);
      const { kind, undo } = frame.edit;
      if (kind === 'probe.adjust') {
        const r = read(),
          back = direction === 'undo';
        if (
          r.prefix !== (back ? undo.newPrefix : undo.oldPrefix) ||
          r.next !== Math.max(r.used + 1, back ? undo.after : undo.before)
        )
          throw Error('preset changed');
        db.prepare('UPDATE preset SET next=max(used+1,?),prefix=?,rev=rev+1').run(
          back ? undo.before : undo.after,
          back ? undo.oldPrefix : undo.newPrefix,
        );
      } else {
        assert.equal(kind, 'probe.take');
        if (direction === 'undo')
          assert.equal(
            db.prepare("DELETE FROM imported WHERE id='asset' AND name=?").run(undo.filename)
              .changes,
            1,
          );
        else {
          const key = (s) => s.normalize('NFC').toLowerCase();
          if (
            db
              .prepare('SELECT name FROM imported WHERE dir=?')
              .all(undo.dir)
              .some((row) => key(row.name) === key(undo.filename))
          )
            throw Error('occupied');
          db.prepare("INSERT INTO imported VALUES('asset',?,?)").run(undo.filename, undo.dir);
        }
      }
      history.moveHistoryFrame(session, frame, direction);
      if (fault) throw Error('fault after replay');
    });
  }
  try {
    db.exec(DESKTOP_PROJECT_SCHEMA_SQL);
    db.exec(`CREATE TABLE preset(id TEXT PRIMARY KEY,prefix TEXT NOT NULL,used INTEGER NOT NULL CHECK(used BETWEEN 0 AND 999999999),
 next INTEGER NOT NULL CHECK(next BETWEEN used+1 AND 1000000000 AND (next<=999999999 OR used=999999999)),rev INTEGER NOT NULL) STRICT;
 CREATE TRIGGER monotone BEFORE UPDATE ON preset WHEN NEW.used<OLD.used
 BEGIN SELECT RAISE(ABORT,'used cannot decrease'); END;
 CREATE TABLE imported(id TEXT PRIMARY KEY,name TEXT NOT NULL,dir TEXT NOT NULL);
 INSERT INTO preset VALUES('stories','initial',39,40,1);`);
    assert.throws(() => adjust(1000000000, 1), /invalid/);
    assert.throws(() => adjust(80.5, 1), /invalid/);
    adjust(80, 1, 'klyf');
    const initial = state(),
      stale = request('undo');
    assert.throws(() => replay('undo', stale, true), /fault after replay/);
    assert.deepEqual(state(), initial);
    assert.equal(read().next, 80);
    replay('undo');
    assert.equal(read().next, 40);
    replay('redo');
    assert.equal(read().next, 80);
    assert.throws(() => replay('undo', stale), /stale/);
    assert.throws(() => adjust(79, read().rev), /invalid/);
    assert.throws(() => adjust(90, 1), /invalid/);
    const baseline = state(),
      before = read();
    assert.throws(() => take(true), /fault after history/);
    assert.deepEqual(state(), baseline);
    assert.deepEqual(read(), before);
    assert.equal(name(), undefined);
    take();
    assert.equal(name(), 'klyf0080.wav');
    replay('undo');
    assert.equal(name(), undefined);
    replay('undo');
    assert.equal(read().next, 81);
    assert.equal(read().used, 80);
    assert.equal(read().prefix, 'initial');
    replay('redo');
    assert.equal(read().next, 81);
    db.exec("INSERT INTO imported VALUES('other','KLYF0080.WAV','root')");
    const held = state();
    assert.throws(() => replay('redo'), /occupied/);
    assert.deepEqual(state(), held);
    db.exec("UPDATE imported SET dir='other'");
    replay('redo');
    assert.equal(read().next, 81);
    assert.equal(
      db.prepare("SELECT name FROM imported WHERE id='asset'").get().name,
      'klyf0080.wav',
    );
    assert.throws(() => db.exec('UPDATE preset SET next=40'), /CHECK/);
    assert.throws(() => db.exec('UPDATE preset SET used=39,next=40'), /cannot decrease/);
    adjust(120, read().rev);
    replay('undo');
    assert.equal(read().next, 81);
    adjust(95, read().rev);
    assert.equal(state().redo.length, 0);
    replay('undo');
    assert.equal(read().next, 81);
    assert.equal(read().prefix, 'klyf');
    assert.throws(() => db.exec('UPDATE preset SET next=1000000000'), /CHECK/);
    const expected = read();
    history.resetHistory();
    db.close();
    db = new Database(file, { readonly: true });
    assert.deepEqual(read(), expected);
    assert.equal(state().undo.length, 0);
    assert.equal(
      db.prepare("SELECT name FROM imported WHERE id='asset'").get().name,
      'klyf0080.wav',
    );
    console.log(
      'D2 sessionHistory OK: 40 -> 80 -> 40 -> 80; used 80 -> floor 81; stale, rollback, conflict, redo invalidation, reopen OK',
    );
  } finally {
    history.resetHistory();
    if (db.open) db.close();
    rmSync(root, { recursive: true, force: true });
  }
});
