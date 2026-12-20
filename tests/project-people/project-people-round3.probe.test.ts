// @vitest-environment node
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it, expect } from 'vitest';
import { hash } from './project-people.probe';
import {
  assign,
  basis,
  checkCandidate,
  create,
  removeProfile,
  replaySwap,
} from './project-people-round2.probe';
import { changeCode } from './project-people-serials.probe';
import { daily, opening, folder, sample, reopen, type Db } from './project-people-fixture.probe';

function codes(db: Db) {
  return db.prepare('SELECT id,code FROM speakers ORDER BY id').all();
}
function serials(db: Db) {
  return db.prepare('SELECT serial, automatic FROM person_serials ORDER BY serial').all();
}

it('reserves future manual codes without advancing the next number across JYM restore and reopen', () => {
  const dir = folder(),
    backupDir = folder(),
    destination = folder();
  sample(dir, (db) => {
    create(db, 'huge', 'huge', 'Ｐ９００７１９９２５４７４０９９１');
    create(db, 'future', 'future', 'P900000');
    create(db, 'first', 'a');
    expect(codes(db)[0]).toEqual({ id: 'a', code: 'P001' });
    expect(() => changeCode(db, 'invalid', 'a', '0' as unknown as number, 'P900')).toThrow(
      'invalid profile revision',
    );
    changeCode(db, 'edit', 'a', 0, ' ｐ００３ ');
    changeCode(db, 'edit', 'a', 0, ' ｐ００３ ');
    expect(() => changeCode(db, 'stale', 'a', 0, 'P777')).toThrow('stale');
    changeCode(db, 'undo', 'a', 1, 'P001');
    create(db, 'reuse', 'b', 'P003');
    expect(() => changeCode(db, 'redo', 'a', 2, 'ｐ００３')).toThrow('UNIQUE');
    expect(
      db.prepare("SELECT profile_revision,field_revisions_json FROM speakers WHERE id='a'").get(),
    ).toEqual({ profile_revision: 2, field_revisions_json: '{"code":2}' });
    expect(
      db
        .prepare("SELECT operation_id FROM edit_receipts WHERE operation_id IN ('stale','redo')")
        .all(),
    ).toEqual([]);
    removeProfile(db, 'b');
    removeProfile(db, 'huge');
    removeProfile(db, 'future');
    removeProfile(db, 'a');
    daily.saveDailyProjectBackup({ db, folder: dir, backupDir, now: new Date(2026, 11, 18, 12) });
  });
  daily.restoreDailyBackup({ backupDir, day: '2026-12-18', destination });
  for (const path of [dir, destination]) {
    reopen(path, (db) => {
      expect(codes(db)).toEqual([]);
      expect(serials(db)).toEqual([
        { serial: 1, automatic: 1 },
        { serial: 3, automatic: 0 },
        { serial: 900000, automatic: 0 },
        { serial: Number.MAX_SAFE_INTEGER, automatic: 0 },
      ]);
      create(db, 'second', 'second');
      create(db, 'fourth', 'fourth');
      create(db, 'manual', 'manual', 'Ｐ００１');
    });
    reopen(path, (db) => {
      expect(codes(db)).toEqual([
        { id: 'fourth', code: 'P004' },
        { id: 'manual', code: 'Ｐ００１' },
        { id: 'second', code: 'P002' },
      ]);
      expect(db.prepare('SELECT person_high_water FROM project').get()).toEqual({
        person_high_water: 4,
      });
    });
  }
});

it('rolls back a failed reservation and restores a deleted identity only after its code is released', () => {
  const dir = folder();
  sample(dir, (db) => {
    create(db, 'first', 'a');
    const restore = removeProfile(db, 'a');
    create(db, 'manual', 'b', 'p001');
    expect(() => restore(true)).toThrow('UNIQUE');
    expect(codes(db)).toEqual([{ id: 'b', code: 'p001' }]);
    changeCode(db, 'edit', 'b', 0, 'custom');
    restore(true);
    db.exec(
      "CREATE TRIGGER reject_change BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'late'); END",
    );
    expect(() => changeCode(db, 'retry', 'a', 0, 'P002')).toThrow('late');
    db.exec('DROP TRIGGER reject_change');
    expect(serials(db)).toEqual([{ serial: 1, automatic: 1 }]);
  });
  reopen(dir, (db) => {
    expect(codes(db)).toEqual([
      { id: 'a', code: 'P001' },
      { id: 'b', code: 'custom' },
    ]);
    create(db, 'next', 'c');
    expect(codes(db)[2]).toEqual({ id: 'c', code: 'P002' });
  });
});

it('rejects an outdated profile in the last root, stale selection and stale history without a partial change', () => {
  const dir = folder();
  sample(dir, (db) => {
    create(db, 'a', 'a');
    create(db, 'b', 'b');
    db.exec("INSERT INTO unit_recipients VALUES('v','b')");
    const snapshot = () => [basis(db, 'u', 'a'), basis(db, 'v', 'a')];
    const previous = snapshot();
    db.exec("UPDATE speakers SET name='Other',profile_revision=1 WHERE id='b'");
    expect(() => assign(db, 'late', previous, 'a')).toThrow('stale');
    const targets = snapshot();
    db.exec("UPDATE speakers SET name='Selected',profile_revision=1 WHERE id='a'");
    expect(() => assign(db, 'old', targets, 'a')).toThrow('stale');
    expect(
      db
        .prepare("SELECT operation_id FROM edit_receipts WHERE operation_id IN ('old','late')")
        .all(),
    ).toEqual([]);
    expect(db.prepare('SELECT DISTINCT speaker_id,interlocutor_revision FROM units').all()).toEqual(
      [{ speaker_id: null, interlocutor_revision: 0 }],
    );
    const before = basis(db, 'v', 'a');
    assign(db, 'apply', [before], 'a');
    const after = basis(db, 'v', 'a');
    changeCode(db, 'edit', 'a', 1, 'P101');
    expect(() => replaySwap(db, after, before)).toThrow('stale');
    expect(assign(db, 'apply', [before], 'a')).toEqual({ changed: ['v'] });
  });
  reopen(dir, (db) => {
    expect(
      db.prepare('SELECT speaker_id,interlocutor_revision FROM units ORDER BY id').all(),
    ).toEqual([
      { speaker_id: null, interlocutor_revision: 0 },
      { speaker_id: 'a', interlocutor_revision: 1 },
    ]);
    expect(basis(db, 'v', 'a').people).toEqual(['b']);
  });
});

it('rejects malformed years and retired, repeated or invalid field revisions on write and reads valid values after reopening', () => {
  const dir = folder();
  sample(dir, (db) => {
    create(db, 'a', 'a');
    for (const column of ['school_years', 'residence_years']) {
      for (const bad of [-1, -0.5, 'abc', Number.MAX_SAFE_INTEGER + 1])
        expect(() => db.prepare('UPDATE speakers SET ' + column + '=?').run(bad)).toThrow();
    }
    for (const bad of [
      '{"role":1}',
      '{"languageIds":1}',
      '{"bogus":1}',
      '{"name":0,"name":1}',
      '{"code":-1}',
      '{"name":false}',
      '{"name":1.1}',
      '{"code":9007199254740992}',
    ])
      expect(() => db.prepare('UPDATE speakers SET field_revisions_json=?').run(bad)).toThrow(
        'invalid profile revisions',
      );
    db.exec(
      `UPDATE speakers SET school_years=0,residence_years=1.5,field_revisions_json='{"schoolYears":1,"residenceYears":1}',profile_revision=1`,
    );
  });
  reopen(dir, (db) => {
    expect(
      db.prepare('SELECT school_years,residence_years,field_revisions_json FROM speakers').get(),
    ).toEqual({
      school_years: 0,
      residence_years: 1.5,
      field_revisions_json: '{"schoolYears":1,"residenceYears":1}',
    });
  });
});

it.each([
  'UPDATE project SET person_high_water=0',
  'DELETE FROM person_serials WHERE serial=3',
  'UPDATE person_serials SET automatic=0 WHERE serial=1',
  "UPDATE speakers SET code='P004',code_key='P004'",
])(
  'refuses a damaged source on allocation and on public identity check without modifying its bytes (%s)',
  (sql) => {
    const dir = folder();
    sample(dir, (db) => {
      create(db, 'a', 'a');
      create(db, 'future', 'b', 'P003');
      removeProfile(db, 'b');
      db.exec(sql);
      expect(() => checkCandidate(db)).toThrow();
      expect(() => create(db, 'next', 'next')).toThrow();
      expect(db.prepare('SELECT id FROM speakers').all()).toEqual([{ id: 'a' }]);
    });
    const path = join(dir, 'project.sqlite');
    const before = hash(readFileSync(path));
    expect(() => opening.readExistingProjectIdentity(dir)).toThrow();
    expect(hash(readFileSync(path))).toBe(before);
  },
);

it.each(["school_years='abc'", 'residence_years=-1.5', 'school_years=-1'])(
  'rejects damaged years on public reopen with the source untouched (%s)',
  (set) => {
    const dir = folder();
    sample(dir, (db) => {
      create(db, 'a', 'a');
      db.exec(
        `PRAGMA ignore_check_constraints=ON; UPDATE speakers SET ${set}; PRAGMA ignore_check_constraints=OFF`,
      );
    });
    const path = join(dir, 'project.sqlite');
    const before = hash(readFileSync(path));
    expect(() => opening.readExistingProjectIdentity(dir)).toThrow('invalid profile years');
    expect(hash(readFileSync(path))).toBe(before);
  },
);
