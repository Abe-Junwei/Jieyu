// @vitest-environment node
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate';
import { it, beforeAll, afterAll, afterEach, expect, vi } from 'vitest';
import * as baseline from '../src/db/desktop/schema';
import { openProject as oldOpen } from '../src/db/desktop/openProject';
import { trialDdl, trialVersion } from './project-people-round2.schema';
import {
  assign,
  basis,
  checkCandidate,
  create,
  projectPeople,
  removeProfile,
} from './project-people-round2.probe';
import { seedLayer, codeKey, hash, time } from './project-people.probe';

let fixture: typeof import('../src/test/desktopConfiguredFixture').openConfiguredFixture;
let opening: typeof import('../src/db/desktop/openProject');
let exchange: typeof import('../src/db/desktop/projectExchange');
let daily: typeof import('../src/db/desktop/dailyBackup');
beforeAll(async () => {
  expect(baseline.DESKTOP_PROJECT_USER_VERSION).toBe(50);
  vi.resetModules();
  vi.doMock('../src/db/desktop/schema', () => ({
    ...baseline,
    DESKTOP_PROJECT_SCHEMA_SQL: trialDdl,
    DESKTOP_PROJECT_USER_VERSION: trialVersion,
  }));
  // Exercise existing installation transactions and public reopen with candidate-only checks.
  vi.doMock('../src/db/desktop/projectIntegrity', async (original) => {
    const base = await original<typeof import('../src/db/desktop/projectIntegrity')>();
    return {
      ...base,
      assertProjectBusinessIntegrity(
        ...args: Parameters<typeof base.assertProjectBusinessIntegrity>
      ) {
        base.assertProjectBusinessIntegrity(...args);
        checkCandidate(args[0]);
      },
    };
  });
  vi.doMock('../src/db/desktop/projectExchangeCatalog', async (original) => {
    const base = await original<typeof import('../src/db/desktop/projectExchangeCatalog')>();
    return {
      ...base,
      projectManuscriptCatalog: (t: Parameters<typeof base.projectManuscriptCatalog>[0]) =>
        projectPeople(t, base.projectManuscriptCatalog),
    };
  });
  fixture = (await import('../src/test/desktopConfiguredFixture')).openConfiguredFixture;
  opening = await import('../src/db/desktop/openProject');
  exchange = await import('../src/db/desktop/projectExchange');
  daily = await import('../src/db/desktop/dailyBackup');
});
afterAll(() => {
  vi.doUnmock('../src/db/desktop/projectExchangeCatalog');
  vi.doUnmock('../src/db/desktop/projectIntegrity');
  vi.doUnmock('../src/db/desktop/schema');
  vi.resetModules();
});
const roots: string[] = [];
const folder = () => {
  const dir = mkdtempSync(join(tmpdir(), 'jy-person-round2-'));
  roots.push(dir);
  return dir;
};
afterEach(() => {
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});
type Db = ReturnType<typeof fixture>['db'];
function sample(dir: string, run: (db: Db, mid: string) => void) {
  const p = fixture(dir);
  try {
    const { layer, manuscript } = seedLayer(p, dir);
    for (const [idx, id] of ['u', 'v'].entries()) {
      p.db
        .prepare(
          'INSERT INTO units(id,layer_id,start_ms,end_ms,sort_order,created_at,updated_at) VALUES (?,?,?,?,?,?,?)',
        )
        .run(id, layer.id, idx * 1000, idx * 1000 + 1000, idx, time, time);
    }
    run(p.db, manuscript.id);
  } finally {
    p.close();
  }
}
function reopen(dir: string, read: (db: Db) => void) {
  const id = opening.readExistingProjectIdentity(dir);
  const p = opening.openProject(dir, trialDdl, id);
  try {
    expect(p.db.pragma('foreign_key_check')).toEqual([]);
    read(p.db);
  } finally {
    p.close();
  }
}
function profile(db: Db) {
  create(db, 'create', 'alice');
  db.exec(`UPDATE speakers SET birth_date='2000-02-29',name='Restricted Name',phone='private phone',consent_status='granted',education='master',origin='home',profile_revision=1 WHERE id='alice';
 INSERT INTO project_members VALUES('alice');
 INSERT INTO participant_terms(id,kind,label,name_key) VALUES ('guide','role','Guide','GUIDE'),('other','role','Other','OTHER'),('k','keyword','Word','WORD');
 INSERT INTO project_roles(person_id,role) VALUES('alice','guide'),('alice','other');
 INSERT INTO person_languages(person_id,id,language_id,from_childhood,listening) VALUES('alice','local','synthetic-fixture-language',1,'unknown');
 INSERT INTO person_languages(person_id,id,external_label,reading) VALUES('alice','outside','elsewhere','not-applicable')`);
}
it('drops retired fields and replays the original identity without reissuing an automatic number', () => {
  const dir = folder();
  sample(dir, (db) => {
    expect(
      db
        .prepare(
          "SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'",
        )
        .get(),
    ).toEqual({ n: 68 });
    for (const column of ['role', 'language_ids_json'])
      expect(() => db.prepare('SELECT ' + column + ' FROM speakers')).toThrow('no such column');
    expect(() => db.prepare('UPDATE units SET addressee=NULL')).toThrow('no such column');
    profile(db);
    expect(() => db.exec('UPDATE speakers SET birth_year=1999')).toThrow();
    expect(() => db.exec("UPDATE speakers SET birth_date='1999-02-29'")).toThrow();
    expect(() => create(db, 'duplicate', 'duplicate', ' ｐ００１ ')).toThrow('UNIQUE');
    const restore = removeProfile(db, 'alice');
    create(db, 'new', 'bob'); // P002
    create(db, 'manual', 'carol', 'Ｐ００１');
    expect(() => restore(true)).toThrow('UNIQUE');
    expect(db.prepare('SELECT * FROM project_roles').all()).toEqual([]);
    removeProfile(db, 'carol');
    expect(() => restore(false)).toThrow('forbidden');
    restore(true);
    expect(db.prepare('SELECT count(*) n FROM project_roles').get()).toEqual({ n: 2 });
    expect(db.prepare('SELECT count(*) n FROM person_languages').get()).toEqual({ n: 2 });
    db.prepare('UPDATE speakers SET code=?,code_key=? WHERE id=?').run(
      'free',
      codeKey('free'),
      'bob',
    );
    create(db, 'reuse', 'dave', 'p002');
  });
  expect(() => oldOpen(dir)).toThrow();
  reopen(dir, (db) => {
    create(db, 'create', 'alice');
    create(db, 'next', 'eve');
    expect(db.prepare('SELECT id,code FROM speakers ORDER BY id').all()).toEqual([
      { id: 'alice', code: 'P001' },
      { id: 'bob', code: 'free' },
      { id: 'dave', code: 'p002' },
      { id: 'eve', code: 'P003' },
    ]);
    expect(db.prepare('SELECT education,birth_date FROM speakers WHERE id=?').get('alice')).toEqual(
      { education: 'master', birth_date: '2000-02-29' },
    );
  });
});
it('rejects stale baselines and whole conflicting batches, checking permissions before replay', () => {
  const dir = folder();
  let old: ReturnType<typeof basis>;
  sample(dir, (db) => {
    create(db, 'a', 'a');
    create(db, 'b', 'b');
    old = basis(db, 'u');
    assign(db, 'new', [old], 'b');
    expect(() => assign(db, 'old', [old], 'a')).toThrow('stale');
    db.exec("INSERT INTO unit_recipients VALUES('v','a')");
    const before = basis(db, 'u');
    expect(() => assign(db, 'batch', [before, basis(db, 'v')], 'a', true, true)).toThrow(
      'conflict',
    );
    expect(basis(db, 'u')).toEqual(before);
    expect(
      db
        .prepare("SELECT operation_id FROM edit_receipts WHERE operation_id IN ('old','batch')")
        .all(),
    ).toEqual([]);
    assign(db, 'confirmed', [basis(db, 'v')], 'a', true, true);
    expect(basis(db, 'v').people).toEqual([]);
    expect(() => assign(db, 'new', [old], 'b', false)).toThrow('forbidden');
    expect(() => assign(db, 'new', [old], 'a')).toThrow('operation id conflict');
  });
  reopen(dir, (db) => {
    expect(assign(db, 'new', [old], 'b')).toEqual({ changed: ['u'] });
    expect(
      db.prepare('SELECT speaker_id,interlocutor_revision FROM units ORDER BY id').all(),
    ).toEqual([
      { speaker_id: 'b', interlocutor_revision: 1 },
      { speaker_id: 'a', interlocutor_revision: 1 },
    ]);
  });
});

it('keeps only scoped participants, including a recipient with no speaker role, in an installable JYT', () => {
  const target = folder();
  sample(folder(), (db, mid) => {
    profile(db);
    create(db, 'outsider', 'private-outsider', 'SECRET-77');
    create(db, 'quiet', 'quiet');
    db.exec(`INSERT INTO project_members VALUES('private-outsider');
 INSERT INTO project_roles(person_id,role) VALUES('private-outsider','other');
 INSERT INTO unit_recipients VALUES('u','alice');
 INSERT INTO asset_people SELECT id,'quiet' FROM project_assets;
 INSERT INTO asset_roles(owner_id,person_id,role) SELECT id,'quiet','guide' FROM project_assets;
 INSERT INTO manuscript_people SELECT id,'quiet' FROM manuscripts;
 INSERT INTO manuscript_terms SELECT id,'k','keyword' FROM manuscripts;
 UPDATE project_assets SET cloud_processing='allow',sharing_allowed=1;`);
    const pack = exchange.exportDesktopManuscriptJyt(db, [mid]);
    const json = strFromU8(unzipSync(pack)['data/project.json']!);
    for (const secret of [
      'alice',
      'private-outsider',
      'SECRET-77',
      'Restricted Name',
      'private phone',
      'elsewhere',
      'quiet',
      '"other"',
    ])
      expect(json).not.toContain(secret);
    exchange.importDesktopJyt(target, pack);
    db.exec("INSERT INTO asset_sensitivity SELECT id,'identity' FROM project_assets");
    expect(() => exchange.exportDesktopManuscriptJyt(db, [mid])).toThrow('restricted original');
  });
  reopen(target, (db) => {
    expect(db.prepare('SELECT count(*) n FROM speakers').get()).toEqual({ n: 2 });
    expect(
      db
        .prepare(
          'SELECT count(*) n FROM speakers s JOIN unit_recipients r ON r.person_id=s.id WHERE s.name IS NULL AND s.phone IS NULL',
        )
        .get(),
    ).toEqual({ n: 1 });
    expect(
      db
        .prepare('SELECT count(*) n FROM asset_roles a JOIN manuscript_people m USING(person_id)')
        .get(),
    ).toEqual({ n: 1 });
    expect(db.prepare('SELECT sharing_allowed,cloud_processing FROM project_assets').get()).toEqual(
      { sharing_allowed: 0, cloud_processing: 'unknown' },
    );
    for (const table of ['project_members', 'project_roles', 'edit_receipts', 'person_languages'])
      expect(db.prepare('SELECT * FROM ' + table).all()).toEqual([]);
  });
});

it('validates comparison keys on public open and package install even when SQL uniqueness still holds', () => {
  const dir = folder(),
    dest = folder();
  sample(dir, (db) => {
    profile(db);
    create(db, 'new', 'bob');
    function tamper(bytes: Uint8Array) {
      const entries = unzipSync(bytes);
      const data = JSON.parse(strFromU8(entries['data/project.json']!)) as {
        tables: { speakers: { code: string }[] };
      };
      data.tables.speakers.forEach((row) => {
        row.code = 'ｐ００１';
      });
      entries['data/project.json'] = strToU8(JSON.stringify(data));
      return zipSync(entries);
    }
    const badJyt = tamper(exchange.exportDesktopJyt(db));
    expect(() => exchange.importDesktopJyt(dest, badJyt)).toThrow('invalid code key');
    const backupDir = folder();
    const file = daily.saveDailyProjectBackup({
      db,
      folder: dir,
      backupDir,
      now: new Date(2026, 11, 18, 12),
    });
    const badJym = tamper(readFileSync(file));
    writeFileSync(file, badJym);
    expect(exchange.isCurrentDesktopBackup(badJym)).toBe(false);
    expect(() =>
      daily.restoreDailyBackup({ backupDir, day: '2026-12-18', destination: dest }),
    ).toThrow('invalid code key');
    expect(readFileSync(file)).toEqual(Buffer.from(badJym));
    expect(readdirSync(dest)).toEqual([]);
    db.prepare("UPDATE speakers SET code='ｐ００１' WHERE id='bob'").run();
  });
  const file = join(dir, 'project.sqlite'),
    before = hash(readFileSync(file));
  expect(() => opening.readExistingProjectIdentity(dir)).toThrow('invalid code key');
  expect(hash(readFileSync(file))).toEqual(before);
});

it('holds evidence, validates range and digest, restores real JYM data and rechecks in a new process', () => {
  const dir = folder(),
    backupDir = folder(),
    destination = folder();
  sample(dir, (db, mid) => {
    profile(db);
    db.exec(`INSERT INTO unit_recipients VALUES('u','alice');
 INSERT INTO asset_people SELECT id,'alice' FROM project_assets;
 INSERT INTO asset_roles(owner_id,person_id,role) SELECT id,'alice','guide' FROM project_assets;
 INSERT INTO manuscript_people SELECT id,'alice' FROM manuscripts;
 INSERT INTO manuscript_roles(owner_id,person_id,role) SELECT id,'alice','other' FROM manuscripts;
 INSERT INTO asset_sensitivity SELECT id,'consent' FROM project_assets;
 INSERT INTO speaker_consent_evidence SELECT 'alice',a.id,m.sha256,100,4000 FROM project_assets a JOIN media m ON m.id=a.media_id;
 UPDATE speakers SET evidence_revision=1;
 UPDATE project_assets SET cloud_processing='allow';`);
    checkCandidate(db);
    expect(() => removeProfile(db, 'alice')).toThrow('FOREIGN KEY');
    expect(() => db.exec("UPDATE project_assets SET deleted_at='x'")).toThrow('evidence in use');
    expect(() =>
      db.exec("UPDATE manuscripts SET direct_text=1,cloud_processing='allow'"),
    ).toThrow();
    expect(() => exchange.exportDesktopManuscriptJyt(db, [mid])).toThrow('restricted original');
    const saved = daily.saveDailyProjectBackup({
      db,
      folder: dir,
      backupDir,
      now: new Date(2026, 11, 18, 12),
    });
    const bytes = readFileSync(saved);
    expect(exchange.isCurrentDesktopBackup(bytes)).toBe(true);
    for (const patch of [{ end_ms: 4001 }, { original_sha256: '0'.repeat(64) }]) {
      const entries = unzipSync(bytes);
      const data = JSON.parse(strFromU8(entries['data/project.json']!)) as {
        tables: { speaker_consent_evidence: object[] };
      };
      Object.assign(data.tables.speaker_consent_evidence[0]!, patch);
      entries['data/project.json'] = strToU8(JSON.stringify(data));
      const bad = zipSync(entries);
      expect(exchange.isCurrentDesktopBackup(bad)).toBe(false);
      expect(() => exchange.importDesktopJym(folder(), bad)).toThrow(
        'invalid candidate relationships',
      );
    }
  });
  daily.restoreDailyBackup({
    backupDir,
    day: '2026-12-18',
    expectedProjectId: opening.readExistingProjectIdentity(dir),
    destination,
  });
  for (const path of [dir, destination]) {
    reopen(path, (db) => {
      expect(
        db
          .prepare(
            'SELECT birth_date,education,phone,consent_status,evidence_revision FROM speakers',
          )
          .get(),
      ).toEqual({
        birth_date: '2000-02-29',
        education: 'master',
        phone: 'private phone',
        consent_status: 'granted',
        evidence_revision: 1,
      });
      expect(
        db
          .prepare(
            'SELECT a.role AS asset,m.role AS manuscript FROM asset_roles a JOIN manuscript_roles m USING(person_id)',
          )
          .get(),
      ).toEqual({ asset: 'guide', manuscript: 'other' });
      expect(db.prepare('SELECT count(*) n FROM person_languages').get()).toEqual({ n: 2 });
      expect(hash(readFileSync(join(path, 'a.wav')))).toBe(hash(Buffer.from('synthetic')));
    });
    const value = execFileSync(
      process.execPath,
      [
        '-e',
        `
 const db=new(require('better-sqlite3'))(process.argv[1],{readonly:true,fileMustExist:true});
 console.log(JSON.stringify(db.prepare("SELECT code,person_high_water,person_id,start_ms,end_ms,original_sha256 FROM speakers s JOIN speaker_consent_evidence e ON e.speaker_id=s.id JOIN unit_recipients r ON r.person_id=s.id CROSS JOIN project").get()));
 db.close();`,
        join(path, 'project.sqlite'),
      ],
      { encoding: 'utf8' },
    );
    expect(JSON.parse(value)).toEqual({
      code: 'P001',
      person_high_water: 1,
      person_id: 'alice',
      start_ms: 100,
      end_ms: 4000,
      original_sha256: hash(Buffer.from('synthetic')),
    });
  }
});
