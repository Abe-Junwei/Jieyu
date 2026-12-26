// @vitest-environment node
import { writeTextLanguageRanges } from '../../src/db/desktop/textLanguageWrite';
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';
import { it, expect } from 'vitest';
import {
  daily,
  exchange,
  anonymousJyt,
  folder,
  sample,
  reopen,
  type Db,
} from './project-people-fixture.probe';
import { create } from './project-people-round2.probe';
import { peopleSession } from './project-people-session.probe';
import type { ImportRows } from './project-people-import.probe';

function plan(db: Db): ImportRows {
  create(db, 'setup', 'prior-person', 'P999');
  db.exec("UPDATE speakers SET name='Same Name',phone='private-phone'");
  return {
    action: 'importRows',
    assetId: (db.prepare('SELECT id FROM project_assets').get() as { id: string }).id,
    languageId: 'synthetic-fixture-language',
    people: [
      { source: 'a', existing: 'prior-person' },
      { source: 'b', create: { name: 'Same Name' } },
    ],
    rows: [
      { start: 0, end: 500, text: 'first', speaker: 'a', recipients: ['b'] },
      { start: 500, end: 1000, text: 'second', speaker: 'b', recipients: ['a'] },
    ],
  };
}
const read = `SELECT t.body, u.speaker_id AS speaker,r.person_id AS recipient
 FROM unit_texts t JOIN units u ON t.unit_id=u.id JOIN unit_recipients r ON r.unit_id=u.id ORDER BY u.start_ms`;
function counts(db: Db) {
  return db
    .prepare(
      `SELECT (SELECT count(*) FROM speakers) AS people,(SELECT count(*) FROM person_serials) AS serials,
 (SELECT count(*) FROM manuscripts) AS docs,(SELECT count(*) FROM unit_texts) AS texts,
 (SELECT count(*) FROM edit_receipts WHERE operation_id='import') AS receipts`,
    )
    .get();
}
const original = { people: 1, serials: 1, docs: 1, texts: 0, receipts: 0 };
it('requires an explicit complete mapping and rejects modified, filtered or stale previews', () => {
  sample(folder(), (db) => {
    const s = peopleSession(db),
      command = plan(db);
    const first = command.people[0]!;
    for (const people of [
      [first],
      [first, first],
      [...command.people, { source: 'c', create: { name: 'stray' } }],
      [first, { source: 'b', existing: 'prior-person' }],
      [first, { source: 'b', existing: 'unknown' }],
    ])
      expect(() => s.preview({ ...command, people })).toThrow();
    expect(() => s.preview({ ...command, rows: [{ ...command.rows[0]!, end: 4001 }] })).toThrow(
      'invalid import source',
    );
    const basis = s.preview(command).basis;
    const swapped = {
      ...command,
      people: [
        { ...command.people[0]!, source: 'b' },
        { ...command.people[1]!, source: 'a' },
      ],
    };
    expect(() => s.execute('import', { command: swapped, basis })).toThrow('stale');
    db.exec('UPDATE speakers SET profile_revision=profile_revision+1');
    expect(() => s.execute('import', { command, basis })).toThrow('stale');
    const fresh = s.preview(command).basis;
    db.exec('UPDATE project_assets SET metadata_revision=metadata_revision+1');
    expect(() => s.execute('import', { command, basis: fresh })).toThrow('stale');
    s.setVisible(['u']);
    expect(() => s.preview(command)).toThrow('filtered');
    expect(counts(db)).toEqual(original);
  });
});
it('rolls back receipt failure, restores a single import frame across edits and recovers after an interrupted writer', () => {
  const dir = folder(),
    backupDir = folder(),
    destination = folder(),
    single = folder();
  let request!: { command: ImportRows; basis: string },
    result!: { ids: string[] },
    created!: string;
  const expected = () => [
    { body: 'first', speaker: 'prior-person', recipient: created },
    { body: 'second', speaker: created, recipient: 'prior-person' },
  ];
  sample(dir, (db) => {
    const s = peopleSession(db),
      command = plan(db);
    request = { command, basis: s.preview(command).basis };
    db.exec(
      "CREATE TRIGGER fail_import BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'late receipt'); END",
    );
    expect(() => s.execute('import', request)).toThrow('late receipt');
    expect(counts(db)).toEqual(original);
    expect(s.history().undoCount).toBe(0);
    db.exec('DROP TRIGGER fail_import');
    result = s.execute('import', request);
    created = (db.prepare("SELECT id FROM speakers WHERE code='P001'").get() as { id: string }).id;
    expect(created).toBeTruthy();
    expect(db.prepare(read).all()).toEqual(expected());
    expect(s.history().undoCount).toBe(1);
    const mid = result.ids[0]!;
    const change = {
      action: 'assign' as const,
      manuscript: mid,
      roots: [result.ids[1]!],
      change: { kind: 'range' as const, range: 'unknown' as const },
      confirm: false,
    };
    s.execute('change', { command: change, basis: s.preview(change).basis });
    s.execute('undo', { action: 'undo', steps: 2, ticket: s.history().undo! });
    expect(counts(db)).toEqual({ ...original, serials: 2, receipts: 1 });
    expect(db.prepare('SELECT id FROM speakers').all()).toEqual([{ id: 'prior-person' }]);
    s.execute('redo', { action: 'redo', steps: 2, ticket: s.history().redo! });
    s.execute('back', { action: 'undo', ticket: s.history().undo! });
    expect(db.prepare(read).all()).toEqual(expected());
    expect(s.execute('import', request)).toEqual(result);
    expect(s.history().undoCount).toBe(1);
    const stripped = strFromU8(unzipSync(anonymousJyt(db, [mid]))['data/project.json']!);
    expect(stripped).not.toMatch(/Same Name|private-phone|prior-person|P999/);
    expect(stripped).not.toContain(created);
    exchange.importDesktopJyt(single, exchange.exportDesktopManuscriptJyt(db, [mid]));
    daily.saveDailyProjectBackup({ db, folder: dir, backupDir, now: new Date(2026, 11, 18, 12) });
  });
  const path = join(dir, 'project.sqlite');
  const init = "const db=new (require('better-sqlite3'))(process.argv[1],{fileMustExist:true});";
  const interrupted = spawnSync(
    process.execPath,
    [
      '-e',
      init +
        `db.exec("PRAGMA cache_size=1;BEGIN IMMEDIATE;DELETE FROM unit_recipients;UPDATE unit_texts SET body='lost';DELETE FROM edit_receipts");process.exit(73)`,
      path,
    ],
    { encoding: 'utf8' },
  );
  expect(interrupted.status, interrupted.stderr).toBe(73);
  const fresh = execFileSync(
    process.execPath,
    [
      '-e',
      init + `console.log(JSON.stringify(db.prepare(${JSON.stringify(read)}).all()));db.close()`,
      path,
    ],
    { encoding: 'utf8' },
  );
  expect(JSON.parse(fresh)).toEqual(expected());
  daily.restoreDailyBackup({ backupDir, day: '2026-12-18', destination });
  for (const root of [dir, destination, single])
    reopen(root, (db) => {
      expect(db.prepare(read).all()).toEqual(expected());
      expect(
        db.prepare("SELECT count(*) AS total FROM speakers WHERE name='Same Name'").get(),
      ).toEqual({ total: 2 });
      if (root === single) return;
      const s = peopleSession(db);
      expect(s.execute('import', request)).toEqual(result);
      expect(s.history().undoCount).toBe(0);
      expect(counts(db)).toEqual({ people: 2, serials: 2, docs: 2, texts: 2, receipts: 1 });
      create(db, 'next', 'next');
      expect(db.prepare("SELECT code FROM speakers WHERE id='next'").get()).toEqual({
        code: 'P002',
      });
    });
}, 15_000);
it('refuses undo when a later roster edge would cascade out of the imported manuscript', () => {
  const dir = folder();
  let mid!: string;
  sample(dir, (db) => {
    const s = peopleSession(db),
      command = plan(db);
    const { ids } = s.execute('import', { command, basis: s.preview(command).basis });
    mid = ids[0]!;
    db.prepare("INSERT INTO manuscript_people VALUES(?,'prior-person')").run(mid);
    const frame = s.history();
    expect(() => s.execute('back', { action: 'undo', ticket: frame.undo! })).toThrow(
      'import in use',
    );
    expect(s.history()).toEqual(frame);
  });
  reopen(dir, (db) => {
    expect(db.prepare('SELECT person_id FROM manuscript_people WHERE owner_id=?').get(mid)).toEqual(
      { person_id: 'prior-person' },
    );
    expect(db.prepare(read).all()).toHaveLength(2);
  });
});

it.each(['unit_recipients', 'unit_texts', 'edit_receipts'])(
  'checks %s after initial insert and replay even without an SQL error',
  (table) => {
    const dir = folder();
    sample(dir, (db) => {
      const s = peopleSession(db),
        command = plan(db);
      const req = { command, basis: s.preview(command).basis };
      const skip =
        'CREATE TEMP TRIGGER skip BEFORE INSERT ON ' + table + ' BEGIN SELECT RAISE(IGNORE); END';
      db.exec(skip);
      expect(() => s.execute('import', req)).toThrow('readback failed');
      expect(counts(db)).toEqual(original);
      expect(s.history().undoCount).toBe(0);
      db.exec('DROP TRIGGER skip');
      s.execute('import', req);
      s.execute('undo', { action: 'undo', ticket: s.history().undo! });
      const h = s.history(),
        retry = { action: 'redo' as const, ticket: h.redo! };
      db.exec(skip);
      expect(() => s.execute('redo', retry)).toThrow();
      expect(s.history()).toEqual(h);
      expect(counts(db)).toEqual({ ...original, serials: 2, receipts: 1 });
      db.exec('DROP TRIGGER skip');
      s.execute('redo', retry);
    });
    reopen(dir, (db) => expect(db.prepare(read).all()).toHaveLength(2));
  },
);

it('rolls back a non-roundtripping body and preserves later language annotations on undo', () => {
  const dir = folder();
  sample(dir, (db) => {
    const s = peopleSession(db),
      command = plan(db);
    const bad = { ...command, rows: [{ ...command.rows[0]!, text: 'bad\ud800' }] };
    expect(() => s.execute('import', { command: bad, basis: s.preview(bad).basis })).toThrow(
      'readback failed',
    );
    expect(counts(db)).toEqual(original);
    s.execute('import', { command, basis: s.preview(command).basis });
    const text = db.prepare("SELECT id,layer_id FROM unit_texts WHERE body='first'").get() as {
      id: string;
      layer_id: string;
    };
    writeTextLanguageRanges(db, text.id, text.layer_id, [
      {
        id: 'range',
        start: 0,
        end: 3,
        state: 'confirmed',
        languageId: command.languageId,
        reason: null,
        evidence: [],
      },
    ]);
    expect(() => s.execute('undo', { action: 'undo', ticket: s.history().undo! })).toThrow(
      'import in use',
    );
  });
  reopen(dir, (db) =>
    expect(
      db
        .prepare(
          "SELECT body FROM unit_texts t JOIN unit_text_language_ranges r ON r.text_id=t.id WHERE r.id='range'",
        )
        .get(),
    ).toEqual({ body: 'first' }),
  );
});
