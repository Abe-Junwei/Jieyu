// @vitest-environment node
import { it, expect } from 'vitest';
import Database from 'better-sqlite3';
import { join } from 'node:path';
import { folder, sample, reopen, exchange, type Db } from './project-people-fixture.probe';
import { peopleSession } from './project-people-session.probe';
import { create } from './project-people-round2.probe';
import { person } from './project-people.probe';
import type { Command, Transform } from './project-people-command.probe';

type Session = ReturnType<typeof peopleSession>;
const plan = (s: Session, command: Command) => ({ command, basis: s.preview(command).basis });
const read = (db: Db) =>
  db
    .prepare(
      `SELECT id,sort_order,start_ms,end_ms,audience,
 (SELECT group_concat(person_id) FROM (SELECT person_id FROM unit_recipients WHERE unit_id=units.id ORDER BY person_id)) people
 FROM units ORDER BY sort_order`,
    )
    .all();

it('checks dependencies across two connections, keeps unrelated edits usable and retries a lost write lock', () => {
  const dir = folder();
  sample(dir, (db, manuscript) => {
    create(db, 'a', 'a');
    create(db, 'b', 'b');
    const other = new Database(join(dir, 'project.sqlite'), { fileMustExist: true });
    other.pragma('foreign_keys=ON');
    db.pragma('busy_timeout=10');
    try {
      const s = peopleSession(db),
        t = peopleSession(other);
      const target = () =>
        plan(s, {
          action: 'assign',
          manuscript,
          roots: ['u'],
          change: { kind: 'add', person: 'a' },
          confirm: false,
        });
      const first = target();
      t.execute('other', plan(t, { action: 'edit', id: 'b', fields: { name: 'Other' } }));
      s.execute('first', first);
      const old = target();
      t.execute('edit', plan(t, { action: 'edit', id: 'a', fields: { name: 'Changed' } }));
      expect(() => s.execute('old', old)).toThrow('stale');
      const clear = plan(s, {
        action: 'assign',
        manuscript,
        roots: ['u'],
        change: { kind: 'range', range: null },
        confirm: false,
      });
      other.exec('BEGIN IMMEDIATE');
      expect(() => s.execute('clear', clear)).toThrow(/locked/);
      expect(s.history().undoCount).toBe(1);
      other.exec('ROLLBACK');
      s.execute('clear', clear);
      expect(() =>
        s.execute('cross', { action: 'undo', steps: 2, ticket: s.history().undo! }),
      ).toThrow('stale history');
      expect(
        db
          .prepare("SELECT operation_id FROM edit_receipts WHERE operation_id IN ('old','cross')")
          .all(),
      ).toEqual([]);
    } finally {
      other.close();
    }
  });
  reopen(dir, (db) => {
    expect(db.prepare('SELECT name FROM speakers ORDER BY code').all()).toEqual([
      { name: 'Changed' },
      { name: 'Other' },
    ]);
    expect(db.prepare('SELECT * FROM unit_recipients').all()).toEqual([]);
    expect(
      db.prepare("SELECT operation_id FROM edit_receipts WHERE operation_id='clear'").all(),
    ).toHaveLength(1);
  });
});

it('binds split destinations, differing merge choices, deletion and multi-frame jumps to one reversible tree state', () => {
  const dir = folder(),
    dest = folder();
  sample(dir, (db, manuscript) => {
    create(db, 'a', 'a');
    create(db, 'b', 'b');
    db.exec(
      "INSERT INTO unit_recipients VALUES ('u','b'),('u','a'); UPDATE units SET audience='everyone' WHERE id='v'",
    );
    const s = peopleSession(db);
    const send = (op: string, roots: string[], operation: Transform['operation']) =>
      s.execute(op, plan(s, { action: 'transform', manuscript, roots, operation }));
    const initial = read(db);
    const result = send('split', ['u'], { kind: 'split', at: 500, to: 'both' });
    const right = result.ids[1]!;
    expect(read(db)).toMatchObject([
      { id: 'u', people: 'a,b', end_ms: 500 },
      { id: right, people: 'a,b', start_ms: 500 },
      { id: 'v', sort_order: 2 },
    ]);
    expect(() => send('conflict', [right, 'v'], { kind: 'merge', use: 'same' })).toThrow(
      'choice required',
    );
    send('merge', [right, 'v'], { kind: 'merge', use: 'right' });
    expect(read(db)).toMatchObject([
      { id: 'u', people: 'a,b' },
      { id: right, audience: 'everyone', people: null, end_ms: 2000 },
    ]);
    send('delete', [right], { kind: 'remove' });
    const last = read(db);
    expect(last).toHaveLength(1);
    const prev = s.history();
    const undo = { action: 'undo' as const, ticket: prev.undo!, steps: 3 };
    db.exec(
      "CREATE TRIGGER stop_jump BEFORE DELETE ON units WHEN OLD.id='u' BEGIN SELECT RAISE(ABORT,'late jump'); END",
    );
    expect(() => s.execute('jump', undo)).toThrow('late jump');
    expect(s.history()).toEqual(prev);
    expect(read(db)).toEqual(last);
    db.exec('DROP TRIGGER stop_jump');
    const moved = s.execute('jump', undo);
    expect(s.execute('jump', undo)).toEqual(moved);
    expect(read(db)).toEqual(initial);
    expect(s.history()).toMatchObject({ undoCount: 0, redoCount: 3 });
    s.execute('forward', { action: 'redo', ticket: s.history().redo!, steps: 3 });
    expect(read(db)).toEqual(last);
    exchange.importDesktopJym(dest, exchange.exportDesktopJym(db, dir, 'backup'));
  });
  for (const path of [dir, dest])
    reopen(path, (db) =>
      expect(read(db)).toEqual([
        { id: 'u', sort_order: 0, start_ms: 0, end_ms: 500, audience: null, people: 'a,b' },
      ]),
    );
});

it('previews a scoped assignment against ten thousand profiles and verifies the committed person after reopening', () => {
  const dir = folder();
  sample(dir, (db, manuscript) => {
    db.transaction(() => {
      for (let i = 0; i < 10000; i++) person(db, 'id' + i, 'CUSTOM-' + i);
    })();
    const s = peopleSession(db);
    const begin = performance.now();
    const action = () =>
      plan(s, {
        action: 'assign',
        manuscript,
        roots: ['u', 'v'],
        change: { kind: 'speaker', person: 'id9999' },
        confirm: false,
      });
    const previews = Array.from({ length: 100 }, action);
    const write = performance.now();
    s.execute('large', previews[0]!);
    console.info(
      '10k profiles - 100 previews and 1 commit (ms)',
      Math.round(write - begin),
      Math.round(performance.now() - write),
    );
    expect(new Set(previews.map((p) => p.basis)).size).toBe(1);
  });
  reopen(dir, (db) =>
    expect(db.prepare('SELECT speaker_id FROM units').all()).toEqual([
      { speaker_id: 'id9999' },
      { speaker_id: 'id9999' },
    ]),
  );
}, 20000);

it('preserves active notes and refuses a structural jump across a hidden sibling', () => {
  const dir = folder();
  sample(dir, (db, manuscript) => {
    const s = peopleSession(db);
    const result = s.execute(
      'split',
      plan(s, {
        action: 'transform',
        manuscript,
        roots: ['u'],
        operation: { kind: 'split', at: 500, to: 'left' },
      }),
    );
    s.setVisible(result.ids);
    expect(() => s.execute('back', { action: 'undo', ticket: s.history().undo! })).toThrow(
      'filtered transform',
    );
    s.setVisible(null);
    db.prepare(
      "INSERT INTO notes(id,anchor_kind,manuscript_id,unit_id,content_json,created_at,updated_at) SELECT 'note','unit',?,id,'{}',created_at,updated_at FROM units WHERE id='u'",
    ).run(manuscript);
    expect(() =>
      s.execute(
        'remove',
        plan(s, { action: 'transform', manuscript, roots: ['u'], operation: { kind: 'remove' } }),
      ),
    ).toThrow('unsupported segment content');
    expect(() => s.execute('back', { action: 'undo', ticket: s.history().undo! })).toThrow(
      'unsupported segment content',
    );
    expect(s.history().undoCount).toBe(1);
  });
  reopen(dir, (db) => {
    expect(
      db.prepare('SELECT attachment,u.id FROM notes n JOIN units u ON n.unit_id=u.id').all(),
    ).toEqual([{ id: 'u', attachment: 'active' }]);
    expect(read(db)[2]).toMatchObject({ id: 'v', sort_order: 2 });
  });
});
