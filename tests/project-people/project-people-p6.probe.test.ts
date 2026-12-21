// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { peopleSession } from './project-people-session.probe';
import type { ImportRows } from './project-people-import.probe';
// Pin both directions against the current trial, independently of earlier trial schemas.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openConfiguredFixture } from '../../src/test/desktopConfiguredFixture';
import * as current from '../../src/db/desktop/projectExchange';
import { openProject } from '../../src/db/desktop/openProject';
import { trialVersion } from './project-people-round2.schema';
import { hash, seed } from './project-people.probe';
import { packages50, readers50, writeLegacy } from './project-people-legacy.probe';
import { create } from './project-people-round2.probe';
import { folder, sample, exchange, opening, reopen, type Db } from './project-people-fixture.probe';

function rejectPackages(db: Db, dir: string, source: typeof current, target: typeof current) {
  const jym = source.exportDesktopJym(db, dir, 'backup');
  expect(source.isCurrentDesktopBackup(jym)).toBe(true);
  expect(target.isCurrentDesktopBackup(jym)).toBe(false);
  for (const [bytes, install] of [
    [jym, target.importDesktopJym],
    [source.exportDesktopJyt(db), target.importDesktopJyt],
  ] as const) {
    const dest = folder(),
      before = hash(Buffer.from(bytes));
    expect(() => install(dest, bytes)).toThrow(/version is unsupported/);
    expect(readdirSync(dest)).toEqual([]);
    expect(hash(Buffer.from(bytes))).toBe(before);
  }
}
const digest = (dir: string) => hash(readFileSync(join(dir, 'project.sqlite')));
it('keeps legacy text, role and language data intact when rejecting 50 libraries and packages in production and the trial', async () => {
  const dir = folder(),
    old = await readers50();
  writeLegacy(dir, 'full');
  for (const target of [current, exchange]) {
    expect(target.isCurrentDesktopBackup(packages50.jym)).toBe(false);
    for (const [bytes, install] of [
      [packages50.jym, target.importDesktopJym],
      [packages50.jyt, target.importDesktopJyt],
    ] as const) {
      const dest = folder(),
        before = hash(Buffer.from(bytes));
      expect(() => install(dest, bytes)).toThrow(/version is unsupported/);
      expect(readdirSync(dest)).toEqual([]);
      expect(hash(Buffer.from(bytes))).toBe(before);
    }
  }
  const originalHash = digest(dir);
  expect(() => openProject(dir)).toThrow('not a Jieyu project library');
  expect(digest(dir)).toBe(originalHash);
  const before = digest(dir);
  expect(() => opening.openProject(dir)).toThrow('not a Jieyu project library');
  expect(digest(dir)).toBe(before);
  const original = old.openProject(dir);
  expect(original.db.pragma('user_version', { simple: true })).toBe(50);
  try {
    expect(
      original.db
        .prepare(
          'SELECT addressee,role,language_ids_json FROM units u JOIN speakers s ON u.speaker_id=s.id',
        )
        .all(),
    ).toEqual([
      { addressee: 'Same', role: 'speaker', language_ids_json: '["synthetic-fixture-language"]' },
    ]);
  } finally {
    original.close();
  }
});
it('keeps trial IDs and recipient relationships intact when refusing trial projects and packages on 50', async () => {
  const old = await readers50();
  const dir = folder();
  sample(dir, (db) => {
    expect(db.pragma('user_version', { simple: true })).toBe(trialVersion);
    expect(trialVersion).toBe(0x50524f34);
    create(db, 'person', 'candidate');
    db.exec("INSERT INTO unit_recipients VALUES('u','candidate')");
    rejectPackages(db, dir, exchange, current);
    rejectPackages(db, dir, exchange, old.exchange);
  });
  const before = digest(dir);
  expect(() => openProject(dir)).toThrow('not a Jieyu project library');
  expect(() => old.openProject(dir)).toThrow('not a Jieyu project library');
  expect(digest(dir)).toBe(before);
  reopen(dir, (db) => {
    expect(
      db
        .prepare(
          'SELECT person_id,code FROM unit_recipients r JOIN speakers s ON r.person_id=s.id WHERE unit_id=?',
        )
        .get('u'),
    ).toEqual({ person_id: 'candidate', code: 'P001' });
  });
});

it('rejects new 52 databases, JYT and JYM on the format 50 reader without disturbing the source', async () => {
  const old = await readers50();
  const dir = folder(),
    p = openConfiguredFixture(dir);
  try {
    seed(p, dir);
    expect(p.db.pragma('user_version', { simple: true })).toBe(52);
    const { id } = p.speakers.create({ name: null });
    p.db.prepare('INSERT INTO unit_recipients SELECT id,? FROM units LIMIT 1').run(id);
    rejectPackages(p.db, dir, current, old.exchange);
  } finally {
    p.close();
  }
  const before = digest(dir);
  expect(() => old.openProject(dir)).toThrow('not a Jieyu project library');
  expect(digest(dir)).toBe(before);
  const again = openProject(dir);
  try {
    expect(
      again.db.prepare('SELECT code FROM unit_recipients JOIN speakers ON id=person_id').all(),
    ).toEqual([{ code: 'P001' }]);
  } finally {
    again.close();
  }
});

// A separate Node VM has neither Vitest mocks nor a shared history stack.
const writer = `
import {registerHooks} from 'node:module';
import {readFileSync,writeSync} from 'node:fs';
import Database from 'better-sqlite3';
registerHooks({resolve(id,context,next){
 try{return next(id,context)}catch(error){
  if(error.code!=='ERR_MODULE_NOT_FOUND'||!id.startsWith('.')) throw error;
  return next(id+'.ts',context);
 }
}});
const {peopleSession}=await import('./tests/project-people/project-people-session.probe.ts');
const {path,command,stop}=JSON.parse(readFileSync(0,'utf8'));
const db=new Database(path,{fileMustExist:true});
if(db.pragma('user_version',{simple:true})!==0x50524f34)throw Error('not a trial');
db.exec('PRAGMA foreign_keys=ON;PRAGMA cache_size=1');
const s=peopleSession(db);
const request={command,basis:s.preview(command).basis};
if(stop){
 db.function('interrupt',()=>process.exit(db.inTransaction ? 73 : 72));
 db.exec(\`CREATE TEMP TRIGGER interrupt_import AFTER INSERT ON edit_receipts
 WHEN NEW.operation_id='batch' AND (SELECT count(*) FROM speakers)=2
 AND (SELECT count(*) FROM unit_recipients)=1 AND (SELECT count(*) FROM unit_texts)=1
 BEGIN SELECT interrupt(); END\`);
}
const result=s.execute('batch',request);
writeSync(1,JSON.stringify({request,result}));
process.exit(74);
`;
it('recovers an import interrupted at the receipt and redelivers after a committed child exits', () => {
  const dir = folder();
  let command!: ImportRows;
  sample(dir, (db) => {
    command = {
      action: 'importRows',
      assetId: (db.prepare('SELECT id FROM project_assets').get() as { id: string }).id,
      languageId: 'synthetic-fixture-language',
      people: [
        { source: 'a', create: { name: 'Same' } },
        { source: 'b', create: { name: 'Same' } },
      ],
      rows: [{ start: 0, end: 1000, text: 'recovered', speaker: 'a', recipients: ['b'] }],
    };
  });
  const run = (stop: boolean) =>
    spawnSync(
      process.execPath,
      ['--experimental-strip-types', '--input-type=module', '-e', writer],
      {
        input: JSON.stringify({ stop, command, path: join(dir, 'project.sqlite') }),
        encoding: 'utf8',
        timeout: 15000,
      },
    );
  const interrupted = run(true);
  expect(interrupted.status, interrupted.stderr).toBe(73);
  reopen(dir, (db) => {
    for (const table of [
      'unit_recipients',
      'unit_texts',
      'person_serials',
      'speakers',
      'edit_receipts',
    ])
      expect(db.prepare('SELECT 1 FROM ' + table).all()).toEqual([]);
    expect(db.prepare('SELECT count(*) AS n FROM manuscripts').get()).toEqual({ n: 1 });
    expect(db.prepare('SELECT id FROM units ORDER BY id').all()).toEqual([
      { id: 'u' },
      { id: 'v' },
    ]);
  });
  const committed = run(false);
  expect(committed.status, committed.stderr).toBe(74);
  const { request, result } = JSON.parse(committed.stdout);
  reopen(dir, (db) => {
    const s = peopleSession(db);
    expect(s.execute('batch', request)).toEqual(result);
    expect(s.history().undoCount).toBe(0);
    expect(db.prepare('SELECT count(*) AS n FROM manuscripts').get()).toEqual({ n: 2 });
    expect(db.prepare("SELECT id FROM units WHERE id NOT IN ('u','v')").all()).toEqual([
      { id: result.ids[1] },
    ]);
    expect(
      db
        .prepare(
          `SELECT u.id, t.body,a.code AS speaker,b.code AS recipient FROM units u
 JOIN unit_texts t ON u.id=t.unit_id JOIN speakers a ON u.speaker_id=a.id
 JOIN unit_recipients r ON u.id=r.unit_id JOIN speakers b ON r.person_id=b.id`,
        )
        .all(),
    ).toEqual([{ id: result.ids[1], body: 'recovered', speaker: 'P001', recipient: 'P002' }]);
    expect(db.prepare('SELECT operation_id FROM edit_receipts').all()).toEqual([
      { operation_id: 'batch' },
    ]);
  });
}, 35000);
