// @vitest-environment node
import { it, expect } from 'vitest';
import { folder, sample, reopen, exchange, type Db } from './project-people-fixture.probe';
import { create } from './project-people-round2.probe';
import { time } from './project-people.probe';
import { peopleSession } from './project-people-session.probe';
import type { Assignment, Change } from './project-people-command.probe';

function start(db: Db, manuscript: string) {
  for (const id of ['a', 'b', 'c']) create(db, id, id);
  const s = peopleSession(db);
  function plan(roots: string[], change: Change) {
    const command: Assignment = { action: 'assign', manuscript, roots, change, confirm: false };
    return { command, basis: s.preview(command).basis };
  }
  return { s, plan };
}
const recipients = (db: Db) =>
  db.prepare('SELECT unit_id,person_id FROM unit_recipients ORDER BY unit_id,person_id').all();
const units = (db: Db) =>
  db.prepare('SELECT id,speaker_id,audience,interlocutor_revision FROM units ORDER BY id').all();

it('uses a frozen single swap for the root and child, holding both identities and restoring the full set across JYM', () => {
  const dir = folder(),
    dest = folder();
  sample(dir, (db, mid, p, layerId) => {
    const sub = p.layers.create({
      manuscriptId: mid,
      key: 'sub',
      name: { und: 'Sub' },
      tierType: 'time-subdivision',
      contentType: 'transcription',
      hosts: [{ hostLayerId: layerId }],
    });
    db.prepare(
      "INSERT INTO units(id,layer_id,parent_unit_id,start_ms,end_ms,sort_order,created_at,updated_at) VALUES ('child',?,'u',0,1000,0,?,?)",
    ).run(sub.id, time, time);
    const { s, plan } = start(db, mid);
    expect(() => plan(['child'], { kind: 'add', person: 'a' })).toThrow('invalid root');
    s.setVisible(['u']);
    expect(() => plan(['u'], { kind: 'add', person: 'a' })).toThrow('hidden unit');
    s.setVisible(null);
    s.execute('initial', plan(['u'], { kind: 'speaker', person: 'a' }));
    for (const person of ['b', 'c'])
      s.execute('add' + person, plan(['u'], { kind: 'add', person }));
    const swap = plan(['u'], { kind: 'speaker', person: 'b' });
    expect(s.preview(swap.command).collisions).toEqual(['u']);
    expect(() => s.execute('no', swap)).toThrow('identity conflict');
    swap.command.confirm = true;
    s.execute('swap', swap);
    expect(recipients(db)).toEqual([{ unit_id: 'u', person_id: 'c' }]);
    const ticket = s.history().undo!;
    s.setVisible(['u']);
    expect(() => s.execute('undo', { action: 'undo', ticket })).toThrow('hidden unit');
    s.setVisible(null);
    s.execute('undo', { action: 'undo', ticket });
    expect(recipients(db)).toEqual([
      { unit_id: 'u', person_id: 'b' },
      { unit_id: 'u', person_id: 'c' },
    ]);
    expect(units(db).slice(0, 2)).toMatchObject([{ speaker_id: 'a' }, { speaker_id: 'a' }]);
    s.execute('redo', { action: 'redo', ticket: s.history().redo! });
    const remove = { action: 'delete' as const, id: 'a' };
    expect(() => s.execute('delete', { command: remove, basis: s.preview(remove).basis })).toThrow(
      'held by history',
    );
    exchange.importDesktopJym(dest, exchange.exportDesktopJym(db, dir, 'backup'));
  });
  for (const path of [dir, dest])
    reopen(path, (db) => {
      expect(units(db)).toEqual([
        { id: 'child', speaker_id: 'b', audience: null, interlocutor_revision: 6 },
        { id: 'u', speaker_id: 'b', audience: null, interlocutor_revision: 6 },
        { id: 'v', speaker_id: null, audience: null, interlocutor_revision: 0 },
      ]);
      expect(recipients(db)).toEqual([{ unit_id: 'u', person_id: 'c' }]);
      const s = peopleSession(db);
      for (const id of ['b', 'c']) {
        const command = { action: 'delete' as const, id };
        expect(() =>
          s.execute('remove' + id, { command, basis: s.preview(command).basis }),
        ).toThrow('FOREIGN KEY');
      }
    });
});

it('fills partial selections, preserves individual people, clears special ranges and refuses a whole colliding batch', () => {
  const dir = folder();
  sample(dir, (db, mid) => {
    const { s, plan } = start(db, mid);
    s.execute('one', plan(['u'], { kind: 'add', person: 'b' }));
    s.execute('two', plan(['v'], { kind: 'add', person: 'c' }));
    const fill = plan(['u', 'v'], { kind: 'add', person: 'b' });
    expect(s.execute('fill', fill).ids).toEqual(['v']);
    const before = s.history();
    expect(s.execute('retry', plan(['u', 'v'], { kind: 'add', person: 'b' })).ids).toEqual([]);
    expect(s.history()).toEqual(before);
    const conflict = plan(['u', 'v'], { kind: 'speaker', person: 'c' });
    expect(s.preview(conflict.command).collisions).toEqual(['v']);
    expect(() => s.execute('conflict', conflict)).toThrow('identity conflict');
    expect(s.history()).toEqual(before);
    expect(
      db.prepare("SELECT operation_id FROM edit_receipts WHERE operation_id='conflict'").get(),
    ).toBeUndefined();
    s.execute('remove', plan(['u', 'v'], { kind: 'remove', person: 'b' }));
    expect(recipients(db)).toEqual([{ unit_id: 'v', person_id: 'c' }]);
    expect(s.execute('fill', fill).ids).toEqual(['v']);
    expect(recipients(db)).toEqual([{ unit_id: 'v', person_id: 'c' }]);
    s.execute('range', plan(['u', 'v'], { kind: 'range', range: 'everyone' }));
    expect(recipients(db)).toEqual([]);
    s.execute('clear', plan(['u'], { kind: 'range', range: null }));
    s.execute('unknown', plan(['v'], { kind: 'range', range: 'unknown' }));
  });
  reopen(dir, (db) => {
    expect(units(db)).toMatchObject([
      { id: 'u', speaker_id: null, audience: null },
      { id: 'v', speaker_id: null, audience: 'unknown' },
    ]);
    expect(recipients(db)).toEqual([]);
  });
});

it('rejects a stale confirmation, altered action or scope, and a late failure on the last root', () => {
  sample(folder(), (db, mid) => {
    const { s, plan } = start(db, mid);
    s.execute('speaker', plan(['u'], { kind: 'speaker', person: 'a' }));
    const swap = plan(['u'], { kind: 'add', person: 'a' });
    swap.command.confirm = true;
    db.exec("UPDATE speakers SET evidence_revision=evidence_revision+1 WHERE id='a'");
    expect(() => s.execute('swap', swap)).toThrow('stale');
    const valid = plan(['u'], { kind: 'add', person: 'a' });
    valid.command.confirm = true;
    s.execute('swap', valid);
    expect(units(db)[0]).toMatchObject({ speaker_id: null });
    expect(recipients(db)).toEqual([{ unit_id: 'u', person_id: 'a' }]);
    const batch = plan(['u', 'v'], { kind: 'add', person: 'b' });
    expect(() =>
      s.execute('alter', { ...batch, command: { ...batch.command, roots: ['v'] } }),
    ).toThrow('stale');
    s.setVisible(['u', 'v']);
    expect(() => s.execute('old', batch)).toThrow('stale');
    const before = units(db),
      history = s.history();
    db.exec(
      "CREATE TRIGGER fail_last BEFORE INSERT ON unit_recipients WHEN NEW.unit_id='v' BEGIN SELECT RAISE(ABORT,'last root'); END",
    );
    expect(() => s.execute('late', plan(['u', 'v'], { kind: 'add', person: 'b' }))).toThrow(
      'last root',
    );
    expect(units(db)).toEqual(before);
    expect(recipients(db)).toEqual([{ unit_id: 'u', person_id: 'a' }]);
    expect(s.history()).toEqual(history);
    expect(
      db
        .prepare(
          "SELECT operation_id FROM edit_receipts WHERE operation_id IN ('late','alter','old')",
        )
        .all(),
    ).toEqual([]);
  });
});

it('creates and assigns in one transaction, retaining the person and number on undo, retry and ordinary JYT installation', () => {
  const dir = folder(),
    target = folder();
  let person: string;
  sample(dir, (db, manuscript) => {
    const s = peopleSession(db);
    const command = {
      action: 'createAndAssign' as const,
      manuscript,
      roots: ['u', 'v'],
      fields: { name: 'First' },
    };
    const intent = { command, basis: s.preview(command).basis };
    db.exec(
      "CREATE TRIGGER reject_last BEFORE UPDATE OF speaker_id ON units WHEN NEW.id='v' BEGIN SELECT RAISE(ABORT,'reject last'); END",
    );
    expect(() => s.execute('both', intent)).toThrow('reject last');
    for (const table of ['speakers', 'person_serials', 'edit_receipts'])
      expect(db.prepare('SELECT * FROM ' + table).all()).toEqual([]);
    expect(s.history().undoCount).toBe(0);
    db.exec('DROP TRIGGER reject_last');
    const result = s.execute('both', intent);
    person = result.ids[0]!;
    expect(s.history().undoCount).toBe(1);
    s.execute('undo', { action: 'undo', ticket: s.history().undo! });
    expect(s.execute('both', intent)).toEqual(result);
    expect(units(db)).toMatchObject([{ speaker_id: null }, { speaker_id: null }]);
    expect(db.prepare('SELECT id,code FROM speakers').all()).toEqual([
      { id: person, code: 'P001' },
    ]);
    s.execute('redo', { action: 'redo', ticket: s.history().redo! });
    exchange.importDesktopJyt(target, exchange.exportDesktopJyt(db));
  });
  for (const path of [dir, target])
    reopen(path, (db) => {
      expect(units(db)).toMatchObject([{ speaker_id: person }, { speaker_id: person }]);
      expect(db.prepare('SELECT id,name,code FROM speakers').all()).toEqual([
        { id: person, name: 'First', code: 'P001' },
      ]);
      if (path === target)
        expect(db.prepare("SELECT * FROM edit_receipts WHERE kind='probe.people'").all()).toEqual(
          [],
        );
    });
});

it('advances a single clock beyond every affected prior timestamp and checks legacy field revisions', () => {
  sample(folder(), (db, mid) => {
    const { s, plan } = start(db, mid);
    db.exec("UPDATE units SET updated_at='2090-01-01T00:00:00.000Z' WHERE id='v'");
    const both = () => plan(['u', 'v'], { kind: 'speaker', person: 'a' });
    const old = both();
    db.exec(`UPDATE speakers SET name='First',field_revisions_json='{"name":1}' WHERE id='a'`);
    expect(() => s.execute('old', old)).toThrow('stale');
    const newer = both();
    db.exec("UPDATE speakers SET updated_at='2091-01-01T00:00:00.000Z' WHERE id='a'");
    expect(() => s.execute('newer', newer)).toThrow('stale');
    const clock = () => db.prepare('SELECT DISTINCT updated_at FROM units').all();
    s.execute('set', both());
    expect(clock()).toEqual([{ updated_at: '2090-01-01T00:00:00.001Z' }]);
    s.execute('undo', { action: 'undo', ticket: s.history().undo! });
    expect(clock()).toEqual([{ updated_at: '2090-01-01T00:00:00.002Z' }]);
    s.execute('redo', { action: 'redo', ticket: s.history().redo! });
    expect(clock()).toEqual([{ updated_at: '2090-01-01T00:00:00.003Z' }]);
  });
});
