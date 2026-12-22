// @vitest-environment node
import { spawnSync } from 'node:child_process';
import { existsSync, utimesSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { expect, it } from 'vitest';
import { fixture } from '../../src/db/desktop/historyCoverage.fixture';
import {
  closeDesktopSession,
  openDesktopSession,
  requireDesktopSession,
} from '../../src/db/desktop/projectSession';
import { callDesktopSession } from '../../src/db/desktop/desktopCall';
import { PROJECT_LOCK_NAME } from '../../src/desktop/skeleton/projectLock';
import { readSpeakerAssignmentBasis } from '../../src/db/desktop/speakerAssign';

it('commits exactly one recipient assignment after another SQLite connection releases its write lock', () => {
  const f = fixture();
  const { id } = f.call<{ id: string }>('speakers.create', { name: 'A', operationId: 'person' });
  const edit = { unitIds: [f.a.unit.id], recipientIds: [id], audience: null, operationId: 'batch' };
  const request = { ...edit, assignmentBasis: readSpeakerAssignmentBasis(f.db, edit) };
  const other = new Database(join(f.folder, 'project.sqlite'), { fileMustExist: true });
  const previous = f.db.pragma('busy_timeout', { simple: true }) as number;
  const saved = f.histories();
  try {
    other.exec('BEGIN IMMEDIATE');
    f.db.pragma('busy_timeout = 10');
    expect(() => callDesktopSession(f.sessionId, 'speakers.assign', request)).toThrow(/locked/);
    expect(f.histories()).toEqual(saved);
    expect(f.db.prepare('SELECT * FROM unit_recipients').all()).toEqual([]);
    expect(
      f.db.prepare("SELECT 1 FROM edit_receipts WHERE operation_id='batch'").get(),
    ).toBeUndefined();
  } finally {
    other.close();
    f.db.pragma('busy_timeout = ' + previous);
  }
  const result = callDesktopSession(f.sessionId, 'speakers.assign', request);
  f.reopen();
  expect(callDesktopSession(f.sessionId, 'speakers.assign', request)).toEqual(result);
  expect(f.call('units.get', { id: f.a.unit.id })).toMatchObject({
    recipientIds: [id],
    interlocutorRevision: 1,
  });
  expect(
    f.db.prepare("SELECT count(*) n FROM edit_receipts WHERE operation_id='batch'").get(),
  ).toEqual({ n: 1 });
});

// Resolve the application's extensionless TS imports and Vite environment in a fresh Node VM.
const writer = String.raw`
import { registerHooks } from 'node:module';
registerHooks({resolve(id,context,next){
  try{return next(id,context)}catch(e){
    if(e.code!=='ERR_MODULE_NOT_FOUND'||!id.startsWith('.'))throw e;
    try { return next(id+'.ts',context) } catch { return next(id+'.js',context) }
  }
}});
registerHooks({load(url,context,next){
 const loaded=next(url,context);
 if (loaded.format==='module-typescript' && url.includes('/src/'))
   return {...loaded,source:'import.meta.env ??= {};\n'+loaded.source};
 return loaded;
}});
import {readFileSync,writeSync} from 'node:fs';
const {folder,stop,request}=JSON.parse(readFileSync(0,'utf8'));
const {openDesktopSession,requireDesktopSession}=await import('./src/db/desktop/projectSession.ts');
const {callDesktopSession}=await import('./src/db/desktop/desktopCall.ts');
const {sessionId}=openDesktopSession(folder,[folder]);
const {db}=requireDesktopSession(sessionId);
if(db.pragma('user_version',{simple:true})!==53)throw Error('unexpected schema');
db.pragma('cache_size=1');
if(stop){
  db.function('interrupt',()=>process.exit(db.inTransaction?71:70));
  db.exec("CREATE TEMP TRIGGER stop_write AFTER INSERT ON edit_receipts WHEN NEW.operation_id='create' AND (SELECT count(*) FROM speakers)=1 AND (SELECT count(*) FROM person_serials)=1 BEGIN SELECT interrupt(); END");
}
const person=callDesktopSession(sessionId,'speakers.create',request);
writeSync(1,JSON.stringify(person));
process.exit(72);
`;

it('recovers a terminated production RPC before and after commit and returns the original identity', () => {
  const f = fixture();
  const request = { name: 'Interrupted', operationId: 'create' };
  closeDesktopSession(f.sessionId);
  for (const stop of [true, false]) {
    const result = spawnSync(
      process.execPath,
      ['--experimental-transform-types', '--input-type=module', '-e', writer],
      {
        input: JSON.stringify({ folder: f.folder, stop, request }),
        timeout: 15000,
        encoding: 'utf8',
      },
    );
    expect(result.status, result.stderr).toBe(stop ? 71 : 72);
    // The child has exited. Age only this temporary fixture's heartbeat to exercise stale-lock recovery.
    const lock = join(f.folder, PROJECT_LOCK_NAME);
    if (existsSync(lock)) utimesSync(lock, 1, 1);
    const { sessionId } = openDesktopSession(f.folder, [f.folder]);
    const { db } = requireDesktopSession(sessionId);
    try {
      const people = callDesktopSession(sessionId, 'speakers.list', {});
      expect(db.prepare('SELECT serial FROM person_serials').all()).toEqual(
        stop ? [] : [{ serial: 1 }],
      );
      expect(
        db.prepare("SELECT count(*) n FROM edit_receipts WHERE operation_id='create'").get(),
      ).toEqual({ n: stop ? 0 : 1 });
      if (stop) expect(people).toEqual([]);
      else {
        const person = JSON.parse(result.stdout);
        expect(person.code).toBe('P001');
        expect(people).toEqual([person]);
        expect(callDesktopSession(sessionId, 'speakers.create', request)).toEqual(person);
        expect(
          callDesktopSession(sessionId, 'speakers.create', { ...request, operationId: 'next' }),
        ).toMatchObject({ code: 'P002' });
      }
    } finally {
      closeDesktopSession(sessionId);
    }
  }
}, 35000);
