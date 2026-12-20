import { videoProxyPrefix, targetOf } from '../src/db/desktop/videoProxyFiles';
import { it, expect, beforeEach, afterEach, vi } from 'vitest';
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import { openProject } from '../src/db/desktop/openProject';
import * as exchange from '../src/db/desktop/projectExchange';
import { withEditReceipt } from '../src/db/desktop/editReceipts';
import {
  withHistoryTransaction,
  rememberHistoryFrame,
  historyState,
  historyHoldsIds,
  resetHistory,
  sessionHeldAssetId,
  requireHistoryFrame,
  moveHistoryFrame,
} from '../src/db/desktop/sessionHistory';
import { assetFileLeased, holdAssetFile } from '../src/db/desktop/projectAssetReferences';
import {
  verifyProof,
  verifyOriginalBytes,
  preview,
  deliver,
  video,
} from './probe-1d6a2b-policy.mjs';
let root, dir, source, db;
const exec = (q) => db.exec(q);
const read = (q, d = db) => d.prepare(q).pluck().get();
const sha = (b) => createHash('sha256').update(b).digest('hex');
const stamp = '2026-12-13T00:00:00.000Z';
function file(id, text) {
  const bytes = Buffer.from(text);
  writeFileSync(join(dir, id + '.wav'), bytes);
  db.prepare(
    'INSERT INTO media(id,relpath,filename,sha256,duration,created_at) VALUES(?,?,?,?,1,?)',
  ).run(id, id + '.wav', id + '.wav', sha(bytes), stamp);
  db.prepare(
    "INSERT INTO project_assets(id,media_id,display_name,media_qualification_status,created_at,updated_at) VALUES(?,?,?,'ready',?,?)",
  ).run(id, id, id, stamp, stamp);
}
beforeEach(() => {
  resetHistory();
  root = mkdtempSync(join(tmpdir(), 'jieyu-a2b-'));
  dir = join(root, 'source');
  source = openProject(dir);
  db = source.db;
  file('audio', 'synthetic interview');
  file('proof', 'private original');
  exec(`BEGIN; INSERT INTO project(id,title_json,created_at,updated_at) VALUES('p','{"und":"p"}','t','t');
 INSERT INTO languages(id,name_json,source_type,created_at,updated_at) VALUES('lang','{"und":"lang"}','user-custom','t','t');
 INSERT INTO project_languages VALUES('p','object','lang',NULL,0),('p','working','lang',NULL,0);
 INSERT INTO manuscripts(id,title_json,asset_id,created_at,updated_at) VALUES('doc','{"und":"doc"}','audio','t','t');
 INSERT INTO manuscript_languages VALUES('doc','object','lang',NULL,0),('doc','working','lang',NULL,0);
 INSERT INTO fieldwork_metadata(id,asset_id) VALUES('a','audio'),('e','proof');
 INSERT INTO fieldwork_metadata(id,manuscript_id) VALUES('d','doc');
 INSERT INTO fieldwork_terms(id,kind,label,name_key) VALUES('r','role','role','role'),('r2','role','second','second'),('k','keyword','topic','topic');
 INSERT INTO speakers(id,name,anonymous_code,consent_status,created_at,updated_at) VALUES('s','private name','P1','granted','t','t');
 INSERT INTO fieldwork_participants VALUES('a','s');
 INSERT INTO layers(id,manuscript_id,key,name_json,tier_type,content_type,language_id,sort_order,created_at,updated_at) VALUES('l','doc','tx','{"und":"tx"}','time-aligned','transcription','lang',0,'t','t');
 INSERT INTO layer_languages VALUES('l','lang',NULL,0);
 INSERT INTO units(id,layer_id,speaker_id,start_ms,end_ms,sort_order,created_at,updated_at) VALUES('u','l','s',0,800,0,'t','t');
 INSERT INTO unit_texts(id,unit_id,layer_id,role,body,updated_at) VALUES('text','u','l','transcription','body','t');
 UPDATE fieldwork_metadata SET sensitive_categories_json='["consent"]' WHERE id='e';
 UPDATE project_assets SET sharing_allowed=1,cloud_processing='allow' WHERE id='audio'; COMMIT;`);
});
afterEach(() => {
  source?.close();
  resetHistory();
  if (root) rmSync(root, { recursive: true, force: true });
});
function proof(start = 0, end = 1000) {
  db.transaction(() => {
    db.prepare("INSERT INTO speaker_consent_evidence VALUES('s','proof',?,?,?)").run(
      sha('private original'),
      start,
      end,
    );
    verifyProof(db);
  })();
}
it('protects the original, checks bounds and retains the hold after unlink', () => {
  for (const pair of [
    [-1, 1],
    [1, 1],
    [null, 3],
    [0, 1001],
    [0, 1.5],
  ])
    expect(() => proof(...pair)).toThrow();
  expect(read('SELECT evidence_revision FROM speakers')).toBe(0);
  proof();
  expect(read('SELECT evidence_revision FROM speakers')).toBe(1);
  expect(() =>
    exec(
      "UPDATE project_assets SET deleted_at='2026-12-13T00:00:00.000Z',retain_until='2026-12-14T00:00:00.000Z' WHERE id='proof'",
    ),
  ).toThrow('proof in use');
  expect(() => exec("DELETE FROM project_assets WHERE id='proof'")).toThrow();
  const change = (q) =>
    db.transaction(() => {
      exec(q);
      verifyProof(db);
    })();
  expect(() => change("UPDATE project_assets SET media_id='audio' WHERE id='proof'")).toThrow(
    'unverified proof',
  );
  expect(() => change("UPDATE media SET duration=0 WHERE id='proof'")).toThrow('invalid interval');
  expect(() => change("UPDATE speakers SET consent_date='1900-02-29'")).toThrow('invalid date');
  change("UPDATE speakers SET consent_date='2000-02-29'");
  file('same', 'private original');
  change("UPDATE project_assets SET media_id='same' WHERE id='proof'");
  change("UPDATE project_assets SET media_id='proof' WHERE id='proof'");
  verifyOriginalBytes(db, dir);
  writeFileSync(join(dir, 'proof.wav'), 'tampered');
  expect(() => verifyOriginalBytes(db, dir)).toThrow('changed bytes');
  writeFileSync(join(dir, 'proof.wav'), 'private original');
  withHistoryTransaction(db, () => {
    exec('DELETE FROM speaker_consent_evidence');
    rememberHistoryFrame('session', { kind: 'proof', undo: { assetId: 'proof' } }, ['project/p']);
  });
  expect(historyHoldsIds('session', 'project/p', new Set(['proof']))).toBe(true);
  // Production's current dispatcher doesn't recognize the proposed history kind.
  expect(sessionHeldAssetId('proof')).toBe(false);
  const held = () =>
    sessionHeldAssetId('proof') || historyHoldsIds('session', 'project/p', new Set(['proof']));
  expect(held()).toBe(true);
  const state = historyState('session', 'project/p');
  withHistoryTransaction(db, () => {
    const frame = requireHistoryFrame(
      'session',
      {
        scopeId: 'project/p',
        frameId: state.undo[0].frameId,
        revisions: { 'project/p': state.revision },
      },
      'undo',
    );
    proof();
    moveHistoryFrame('session', frame, 'undo');
  });
  expect(held()).toBe(true);
  const original = { kind: 'media', id: 'proof' };
  const release = holdAssetFile(db, original);
  expect(assetFileLeased(db, original)).toBe(true);
  release();
  expect(assetFileLeased(db, original)).toBe(false);
  expect(read('SELECT evidence_revision FROM speakers')).toBe(3);
});
it('separates backup and delivery, reopens the installed packages and rejects altered evidence', () => {
  proof();
  exec(
    "INSERT INTO speakers(id,name,anonymous_code,consent_status,created_at,updated_at) VALUES('p2','private name','P2','granted','t','t');INSERT INTO fieldwork_participants VALUES('d','p2');INSERT INTO fieldwork_participant_roles VALUES('a','s','r','role');INSERT INTO fieldwork_term_links VALUES('a','k','keyword')",
  );
  db.prepare(
    "INSERT INTO edit_receipts(operation_id,manuscript_id,kind,digest,result_json,committed_at,project_id) VALUES('op','doc','test',hex(zeroblob(32)),?,'t','p')",
  ).run(JSON.stringify({ alias: 'private receipt' }));
  const backup = exchange.exportDesktopJym(db, dir, 'backup');
  const files = unzipSync(backup);
  const payload = JSON.parse(strFromU8(files['data/project.json']));
  expect(payload.tables.speaker_consent_evidence).toHaveLength(1);
  const restored = join(root, 'restored');
  exchange.importDesktopJym(restored, backup);
  const copy = openProject(restored);
  try {
    verifyOriginalBytes(copy.db, restored);
    for (const table of [
      'speakers',
      'fieldwork_participants',
      'fieldwork_participant_roles',
      'fieldwork_term_links',
      'speaker_consent_evidence',
      'project_assets',
    ]) {
      expect(copy.db.prepare('SELECT * FROM ' + table + ' ORDER BY 1').all()).toEqual(
        db.prepare('SELECT * FROM ' + table + ' ORDER BY 1').all(),
      );
    }
  } finally {
    copy.close();
  }
  for (const [key, bad] of [
    ['end_ms', '1000'],
    ['end_ms', 1001],
    ['original_sha256', sha('swap')],
  ]) {
    const invalid = structuredClone(payload);
    invalid.tables.speaker_consent_evidence[0][key] = bad;
    const dest = join(root, key);
    expect(() =>
      exchange.importDesktopJym(
        dest,
        zipSync({ ...files, 'data/project.json': strToU8(JSON.stringify(invalid)) }),
      ),
    ).toThrow();
    for (const name of ['project.sqlite', 'audio.wav', 'proof.wav'])
      expect(existsSync(join(dest, name))).toBe(false);
  }
  const ticket = preview(db, 'doc', 'share');
  for (const mode of ['annotations', 'original']) {
    const packed = video(exchange, db, dir, mode, ticket);
    const entries = unzipSync(packed);
    const raw = strFromU8(entries['data/project.json']);
    expect(raw).not.toContain('private name');
    expect(raw).not.toContain('private receipt');
    expect(raw).not.toContain(sha('private original'));
    expect(entries['media/proof']).toBeUndefined();
    const dest = join(root, mode);
    (mode === 'original' ? exchange.importDesktopJym : exchange.importDesktopJyt)(dest, packed);
    const opened = openProject(dest);
    try {
      expect(read('SELECT count(*) FROM speaker_consent_evidence', opened.db)).toBe(0);
      expect(read('SELECT count(*) FROM speakers', opened.db)).toBe(2);
      expect(read('SELECT count(*) FROM fieldwork_participants', opened.db)).toBe(2);
      expect(
        read(
          'SELECT count(*) FROM fieldwork_participant_roles r JOIN units u ON r.speaker_id=u.speaker_id',
          opened.db,
        ),
      ).toBe(1);
      expect(read('SELECT count(*) FROM fieldwork_terms', opened.db)).toBe(2);
      expect(
        read(
          "SELECT count(*) FROM speakers WHERE id IN ('s','p2') OR anonymous_code IN ('P1','P2')",
          opened.db,
        ),
      ).toBe(0);
      expect(read('SELECT sharing_allowed FROM project_assets', opened.db)).toBe(0);
      expect(read('SELECT cloud_processing FROM project_assets', opened.db)).toBe('unknown');
      expect(read('SELECT consent_status FROM speakers', opened.db)).toBeNull();
    } finally {
      opened.close();
    }
  }
  // Negative control: the ordinary full-export command still takes an unfiltered snapshot.
  const unsafe = unzipSync(exchange.exportDesktopJym(db, dir));
  expect(unsafe['media/proof']).toBeDefined();
  expect(strFromU8(unsafe['data/project.json'])).toContain('private name');
  for (const bytes of [
    exchange.exportDesktopJyt(db),
    exchange.exportDesktopManuscriptJyt(db, ['doc']),
  ]) {
    const raw = strFromU8(unzipSync(bytes)['data/project.json']);
    expect(raw).toContain('private name');
    expect(raw).toContain('private receipt');
  }
});
it('rechecks use, all direct sources and the union of people at each attempt', () => {
  const send = vi.fn();
  const ticket = preview(db, 'doc', 'cloud');
  const attempt = () => deliver(db, 'doc', 'cloud', ticket, send);
  expect(() => deliver(db, 'doc', 'share', ticket, send)).toThrow('stale');
  exec("UPDATE speakers SET consent_status='withdrawn'");
  for (let n = 0; n < 2; n++) expect(attempt).toThrow('participant');
  expect(() => preview(db, 'doc', 'share')).toThrow('participant');
  for (const patch of [
    'consent_status=NULL',
    "consent_status='refused'",
    "consent_status='granted',access_rights='confidential'",
    "access_rights=NULL,consent_note='special terms'",
  ]) {
    exec('UPDATE speakers SET ' + patch);
    expect(attempt).toThrow('participant');
  }
  exec(
    "UPDATE speakers SET consent_note=NULL; UPDATE project_assets SET cloud_processing='deny' WHERE id='audio'",
  );
  expect(attempt).toThrow('asset');
  expect(preview(db, 'doc', 'share')).toBeTruthy();
  exec("UPDATE project_assets SET cloud_processing='allow',sharing_allowed=0 WHERE id='audio'");
  expect(() => preview(db, 'doc', 'share')).toThrow('asset');
  expect(attempt).toThrow('stale');
  exec(
    "INSERT INTO project_asset_links(id,asset_id,manuscript_id,created_at,updated_at) VALUES('link','proof','doc','t','t')",
  );
  expect(attempt).toThrow('blocked original');
  exec(
    "DELETE FROM project_asset_links; INSERT INTO speakers(id,name,anonymous_code,created_at,updated_at) VALUES('no','other','P2','t','t')",
  );
  for (const owner of ['a', 'd']) {
    db.prepare("INSERT INTO fieldwork_participants VALUES(?,'no')").run(owner);
    expect(attempt).toThrow('participant');
    exec("DELETE FROM fieldwork_participants WHERE speaker_id='no'");
  }
  exec("UPDATE units SET speaker_id='no'");
  expect(attempt).toThrow('participant');
  expect(send).not.toHaveBeenCalled();
  exec("UPDATE units SET speaker_id='s'");
  deliver(db, 'doc', 'cloud', preview(db, 'doc', 'cloud'), send);
  expect(send).toHaveBeenCalledTimes(1);
});
it('blocks same bytes under another asset after unlink, including annotations and proxy requests', () => {
  proof(null, null);
  const ticket = preview(db, 'doc', 'share');
  exec("UPDATE project_assets SET media_id='proof' WHERE id='audio'");
  for (const mode of ['annotations', 'original', 'proxy']) {
    expect(() => video(exchange, db, dir, mode, ticket)).toThrow('blocked original');
  }
  exec('DELETE FROM speaker_consent_evidence');
  expect(() => preview(db, 'doc', 'cloud')).toThrow('blocked original');
  file('clone', 'private original');
  exec("UPDATE project_assets SET media_id='clone' WHERE id='audio'");
  expect(() => preview(db, 'doc', 'share')).toThrow('blocked original');
});
it('requires positive direct origin and never revives cloud permission on detach', () => {
  const send = vi.fn();
  exec(
    "INSERT INTO manuscripts(id,title_json,direct_text,created_at,updated_at) VALUES('text','{\"und\":\"text\"}',1,'t','t')",
  );
  const check = () => preview(db, 'text', 'cloud');
  expect(check).toThrow('permission');
  exec("UPDATE manuscripts SET cloud_processing='allow' WHERE id='text'");
  const t = check();
  deliver(db, 'text', 'cloud', t, send);
  expect(send).toHaveBeenCalledTimes(1);
  send.mockClear();
  exec(
    "INSERT INTO fieldwork_metadata(id,manuscript_id) VALUES('m','text');INSERT INTO fieldwork_participants VALUES('m','s');UPDATE speakers SET consent_status='withdrawn'",
  );
  expect(() => deliver(db, 'text', 'cloud', t, send)).toThrow('participant');
  expect(() => exec("UPDATE manuscripts SET asset_id='audio' WHERE id='text'")).toThrow();
  exec(
    "UPDATE manuscripts SET direct_text=0,cloud_processing='unknown',asset_id='audio' WHERE id='text';UPDATE manuscripts SET asset_id=NULL WHERE id='text';UPDATE speakers SET consent_status='granted'",
  );
  expect(check).toThrow('permission');
  expect(() => exec("UPDATE manuscripts SET cloud_processing='allow' WHERE id='text'")).toThrow();
  expect(send).not.toHaveBeenCalled();
});
const scopes = ['project/p', 'manuscript/doc'];
function baseline() {
  return ['project_assets', 'manuscripts'].map((table, i) =>
    db
      .prepare(`SELECT metadata_revision,lifecycle_generation,deleted_at FROM ${table} WHERE id=?`)
      .get(i ? 'doc' : 'audio'),
  );
}
function batch(op, payload) {
  return withHistoryTransaction(db, () =>
    withEditReceipt(
      db,
      { operationId: op, kind: 'fieldworkBatch', payload, manuscriptId: () => null },
      () => {
        if (Object.keys(payload).some((k) => !['name', 'base', 'roles'].includes(k)))
          throw Error('field not editable');
        const prior = baseline();
        if (
          prior.some((x) => x.deleted_at) ||
          JSON.stringify(payload.base) !== JSON.stringify(prior)
        )
          throw Error('conflict');
        const id = randomUUID(),
          code = randomUUID();
        db.prepare(
          "INSERT INTO speakers(id,name,anonymous_code,created_at,updated_at) VALUES(?,?,?,'t','t')",
        ).run(id, payload.name, code);
        for (const host of ['a', 'd']) {
          db.prepare('INSERT INTO fieldwork_participants VALUES(?,?)').run(host, id);
          for (const role of new Set(payload.roles))
            db.prepare("INSERT INTO fieldwork_participant_roles VALUES(?,?,?,'role')").run(
              host,
              id,
              role,
            );
        }
        rememberHistoryFrame(
          'session',
          { kind: 'fieldworkBatch', undo: { id, code, prior, after: baseline() } },
          scopes,
          { operationId: op },
        );
        return { id, code };
      },
    ),
  );
}
it('commits one shared frame and receipt, rejects stale hosts, illegal fields, duplicate codes and late failure', () => {
  const payload = { name: 'private name', base: baseline(), roles: ['r', 'r2', 'r'] };
  const clean = () => {
    expect(read('SELECT count(*) FROM speakers')).toBe(1);
    expect(read('SELECT count(*) FROM fieldwork_participant_roles')).toBe(0);
    expect(read('SELECT count(*) FROM edit_receipts')).toBe(0);
    for (const scope of scopes) expect(historyState('session', scope).undo).toHaveLength(0);
  };
  for (const patch of [
    { cloud_processing: 'allow' },
    { sharing_allowed: 1 },
    { consent_status: 'granted' },
    { anonymous_code: 'P1' },
  ])
    expect(() => batch('op', { ...payload, ...patch })).toThrow('not editable');
  expect(() => batch('op', { ...payload, roles: ['k'] })).toThrow(/FOREIGN KEY/);
  expect(() => batch('op', { ...payload, base: [] })).toThrow('conflict');
  exec(
    "CREATE TRIGGER late_failure BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt failed');END",
  );
  expect(() => batch('op', payload)).toThrow('receipt failed');
  clean();
  expect(baseline()).toEqual(payload.base);
  exec('DROP TRIGGER late_failure');
  const result = batch('op', payload);
  expect(batch('op', payload)).toEqual(result);
  expect(() => batch('op', { ...payload, name: 'different' })).toThrow('operation id conflict');
  expect(() => batch('new', payload)).toThrow('conflict');
  expect(read('SELECT count(*) FROM fieldwork_participant_roles')).toBe(4);
  expect(read('SELECT count(*) FROM speakers')).toBe(2);
  expect(() =>
    exec(
      "INSERT INTO speakers(id,name,anonymous_code,created_at,updated_at) VALUES('other','person','P1','t','t')",
    ),
  ).toThrow(/UNIQUE/);
  expect(() => exec("UPDATE speakers SET anonymous_code='forged' WHERE id='s'")).toThrow(
    'immutable',
  );
  const frames = scopes.map((scope) => historyState('session', scope).undo);
  expect(frames[0]).toHaveLength(1);
  expect(frames[0]).toEqual(frames[1]);
  source.close();
  source = openProject(dir);
  db = source.db;
  resetHistory();
  expect(batch('op', payload)).toEqual(result);
  expect(read('SELECT count(*) FROM speakers')).toBe(2);
  expect(db.prepare('SELECT anonymous_code FROM speakers WHERE id=?').pluck().get(result.id)).toBe(
    result.code,
  );
  expect(historyState('session', scopes[0]).undo).toHaveLength(0);
});
it('validates set ownership, sensitive categories, revisions and recycled host conflicts', () => {
  for (const q of [
    "UPDATE fieldwork_metadata SET sensitive_categories_json='[\"identity\"]' WHERE id='d'",
    'UPDATE fieldwork_metadata SET sensitive_categories_json=\'["identity","identity"]\' WHERE id=\'a\'',
    "UPDATE fieldwork_metadata SET sensitive_categories_json='[\"other\"]' WHERE id='a'",
    "INSERT INTO fieldwork_term_links VALUES('d','r','genre')",
    "INSERT INTO fieldwork_participant_roles VALUES('d','s','r','role')",
    "INSERT INTO fieldwork_terms(id,kind,label,name_key) VALUES('x','role','role','role')",
  ])
    expect(() => exec(q)).toThrow();
  const rev = () => baseline().map((x) => x.metadata_revision);
  const [a, d] = rev();
  exec(
    "INSERT INTO fieldwork_term_links VALUES('a','k','keyword');UPDATE fieldwork_term_links SET metadata_id='d';UPDATE fieldwork_term_links SET metadata_id='d'",
  );
  expect(rev()).toEqual([a + 2, d + 1]);
  exec(
    "DELETE FROM fieldwork_term_links; UPDATE fieldwork_metadata SET sensitive_categories_json='[\"identity\"]' WHERE id='a'",
  );
  expect(rev()).toEqual([a + 3, d + 2]);
  exec("UPDATE manuscripts SET deleted_at='t',retain_until='t' WHERE id='doc'");
  expect(() => batch('trash', { name: 'new', base: baseline(), roles: [] })).toThrow('conflict');
  expect(read('SELECT count(*) FROM speakers')).toBe(1);
});
it('checks both stack heads and retains one identity through undo and redo', () => {
  const result = batch('shared', { name: 'draft', roles: [], base: baseline() });
  const id = result.id;
  const person = () => db.prepare('SELECT * FROM speakers WHERE id=?').get(id);
  const original = person();
  const replay = (dir, omit = false) =>
    withHistoryTransaction(db, () => {
      const state = (scope) => historyState('session', scope);
      const req = {
        scopeId: scopes[0],
        frameId: state(scopes[0])[dir].at(-1).frameId,
        revisions: Object.fromEntries(
          scopes.slice(0, omit ? 1 : 2).map((scope) => [scope, state(scope).revision]),
        ),
      };
      const frame = requireHistoryFrame('session', req, dir);
      if (dir === 'undo') {
        if (JSON.stringify(person()) !== JSON.stringify(original)) throw Error('person changed');
        db.prepare(
          'DELETE FROM fieldwork_participants WHERE speaker_id=? AND metadata_id IN (?,?)',
        ).run(id, 'a', 'd');
        db.prepare('DELETE FROM speakers WHERE id=?').run(id);
      } else {
        db.prepare(
          'INSERT INTO speakers(id,name,anonymous_code,created_at,updated_at) VALUES(?,?,?,?,?)',
        ).run(id, original.name, result.code, original.created_at, original.updated_at);
        db.prepare("INSERT INTO fieldwork_participants VALUES('a',?),('d',?)").run(id, id);
      }
      moveHistoryFrame('session', frame, dir);
    });
  expect(() => replay('undo', true)).toThrow('history revision');
  db.prepare("INSERT INTO fieldwork_participants VALUES('e',?)").run(id);
  expect(() => replay('undo')).toThrow(/FOREIGN KEY/);
  expect(
    db.prepare('SELECT count(*) FROM fieldwork_participants WHERE speaker_id=?').pluck().get(id),
  ).toBe(3);
  db.prepare("DELETE FROM fieldwork_participants WHERE metadata_id='e'").run();
  replay('undo');
  expect(person()).toBeUndefined();
  for (const scope of scopes) expect(historyState('session', scope).redo).toHaveLength(1);
  replay('redo');
  expect(person()).toEqual(original);
  db.prepare("UPDATE speakers SET name='changed' WHERE id=?").run(id);
  expect(() => replay('undo')).toThrow('person changed');
  for (const scope of scopes) expect(historyState('session', scope).undo).toHaveLength(1);
});
it('does not reuse a prior confirmation after changing input or revoking and granting again', () => {
  const send = vi.fn();
  const t = preview(db, 'doc', 'cloud');
  const check = () => deliver(db, 'doc', 'cloud', t, send);
  exec("UPDATE unit_texts SET body='edited'");
  expect(check).toThrow('stale');
  exec(
    "UPDATE unit_texts SET body='body';UPDATE speakers SET consent_status='withdrawn',field_revisions_json=json_set(field_revisions_json,'$.consentStatus',1)",
  );
  expect(check).toThrow('participant');
  exec(
    "UPDATE speakers SET consent_status='granted',field_revisions_json=json_set(field_revisions_json,'$.consentStatus',2)",
  );
  expect(check).toThrow('stale');
  expect(send).not.toHaveBeenCalled();
});
it('blocks evidence bytes relinked as a recording and rejects hidden sharing grants', () => {
  proof();
  const ticket = preview(db, 'doc', 'share');
  const digest = sha('private original');
  db.prepare(
    "INSERT INTO attachment_files VALUES('rec',?,?,16,'audio','audio/wav','ready','t')",
  ).run(digest, 'attachments/objects/' + digest);
  exec("INSERT INTO unit_text_audios VALUES('r','text','rec',1)");
  expect(() => video(exchange, db, dir, 'original', ticket)).toThrow('unverified recording');
  expect(() => preview(db, 'doc', 'cloud')).toThrow('unverified recording');
  exec('DELETE FROM unit_text_audios');
  const bytes = video(exchange, db, dir, 'annotations', ticket);
  const files = unzipSync(bytes),
    data = JSON.parse(strFromU8(files['data/project.json']));
  // Ordinary import must check the untrusted payload independently of the sender's checks.
  const receive = (payload, dest) => {
    const t = payload.tables;
    if (
      t.speaker_consent_evidence.length ||
      t.edit_receipts.length ||
      t.project_assets.some((a) => a.cloud_processing !== 'unknown' || a.sharing_allowed !== 0) ||
      t.manuscripts.some((m) => m.direct_text !== 0 || m.cloud_processing !== 'unknown') ||
      t.speakers.some((p) => p.consent_status !== null)
    )
      throw Error('permission on ordinary import');
    exchange.importDesktopJyt(
      dest,
      zipSync({ ...files, 'data/project.json': strToU8(JSON.stringify(payload)) }),
    );
  };
  receive(data, join(root, 'clean'));
  for (const patch of [
    (t) => (t.project_assets[0].sharing_allowed = 1),
    (t) => (t.project_assets[0].cloud_processing = 'allow'),
    (t) => (t.manuscripts[0].direct_text = 1),
    (t) => (t.speakers[0].consent_status = 'granted'),
    (t) => t.speaker_consent_evidence.push({}),
    (t) => t.edit_receipts.push({}),
  ]) {
    const bad = structuredClone(data);
    patch(bad.tables);
    const dest = join(root, 'refused');
    expect(() => receive(bad, dest)).toThrow('ordinary import');
    expect(existsSync(dest)).toBe(false);
  }
});
it('counts fetch attempts at the real local model guard and a candidate cloud dispatcher', async () => {
  const { runModelTranscribe } = await import('../src/desktop/modelHost');
  const network = vi.fn(async () => new Response('ok'));
  vi.stubGlobal('fetch', network);
  try {
    const declarationPath = join(root, 'jieyu-model.json');
    writeFileSync(
      declarationPath,
      JSON.stringify({
        id: 'org.example.nxq-asr',
        name: 'sample',
        version: '3.0.1',
        minJieyuProtocol: '1',
        license: 'CC-BY-NC-4.0',
        capabilities: { transcribe: { wordTimestamps: true, maxAudioSec: 2 } },
        audio: { accept: [{ format: 'wav-pcm16', sampleRate: 16000, channels: 1 }] },
        transport: { kind: 'http', baseUrl: 'http://192.0.2.1:8080', timeoutSecPerChunk: 2 },
      }),
    );
    await expect(
      runModelTranscribe({
        declarationPath,
        audio: Buffer.from('RIFF'),
        format: 'wav-pcm16',
        sampleRate: 16000,
        channels: 1,
        range: { start: 0, end: 1 },
        requestId: 'test',
      }),
    ).rejects.toThrow('model address is remote');
    expect(network).not.toHaveBeenCalled();
    const permit = preview(db, 'doc', 'cloud');
    const send = () =>
      deliver(db, 'doc', 'cloud', permit, () =>
        fetch('https://example.invalid', { method: 'POST', body: 'synthetic' }),
      );
    await send();
    expect(network).toHaveBeenCalledTimes(1);
    network.mockClear();
    exec("UPDATE speakers SET consent_status='withdrawn'");
    for (let attempt = 0; attempt < 3; attempt++) expect(send).toThrow('participant');
    expect(network).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('requires both the person and original baselines before applying a proof patch', () => {
  const snapshot = () =>
    db
      .prepare(
        `SELECT evidence_revision,field_revisions_json,metadata_revision,lifecycle_generation,m.sha256
 FROM speakers s,project_assets a JOIN media m ON m.id=a.media_id WHERE s.id='s' AND a.id='proof' AND a.deleted_at IS NULL`,
      )
      .get();
  const attach = (expected) =>
    db.transaction(() => {
      if (!expected || JSON.stringify(snapshot()) !== JSON.stringify(expected))
        throw Error('conflict');
      proof();
    })();
  for (const update of [
    "UPDATE speakers SET field_revisions_json=json_set(field_revisions_json,'$.consentStatus',1)",
    "UPDATE project_assets SET lifecycle_generation=lifecycle_generation+1 WHERE id='proof'",
    "UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id='proof'",
  ]) {
    const stale = snapshot();
    exec(update);
    expect(() => attach(stale)).toThrow('conflict');
    expect(read('SELECT count(*) FROM speaker_consent_evidence')).toBe(0);
  }
  const before = snapshot();
  attach(before);
  expect(() => attach(before)).toThrow('conflict');
  expect(read('SELECT count(*) FROM speaker_consent_evidence')).toBe(1);
});
it('rejects a stale undo of source binding and only restores a verified local direct-text snapshot', () => {
  exec(
    "UPDATE manuscripts SET asset_id=NULL,direct_text=1,cloud_processing='allow' WHERE id='doc'",
  );
  const initial = preview(db, 'doc', 'cloud');
  const bind = db.prepare(
    "UPDATE manuscripts SET asset_id=?,direct_text=0,cloud_processing='unknown',lifecycle_generation=lifecycle_generation+1 WHERE id='doc'",
  );
  const undo =
    db.prepare(`UPDATE manuscripts SET asset_id=NULL,direct_text=1,cloud_processing='allow',lifecycle_generation=lifecycle_generation+1
  WHERE id='doc' AND lifecycle_generation=? AND asset_id='audio' AND cloud_processing='unknown' AND NOT EXISTS(SELECT 1 FROM project_asset_links WHERE manuscript_id='doc')`);
  bind.run('audio');
  const generation = read("SELECT lifecycle_generation FROM manuscripts WHERE id='doc'");
  expect(undo.run(generation).changes).toBe(1);
  expect(() => deliver(db, 'doc', 'cloud', initial, vi.fn())).toThrow('stale');
  bind.run('audio');
  const stale = read("SELECT lifecycle_generation FROM manuscripts WHERE id='doc'");
  bind.run('proof');
  expect(undo.run(stale).changes).toBe(0);
  expect(read('SELECT cloud_processing FROM manuscripts')).toBe('unknown');
  expect(() => preview(db, 'doc', 'cloud')).toThrow('blocked original');
});
function makeProxy() {
  const prefix = videoProxyPrefix('doc', 'audio', sha('synthetic interview'));
  const digest = sha('playback copy');
  const copy = targetOf({ prefix }, digest);
  mkdirSync(join(dir, 'media'), { recursive: true });
  writeFileSync(join(dir, copy), 'playback copy');
  writeFileSync(join(dir, prefix + '.json'), JSON.stringify({ digest, duration: 1 }));
  writeFileSync(join(dir, 'audio.wav'), 'damaged');
  return { digest, prefix, copy };
}
it('preflights permitted proxy delivery with a real archived copy, then blocks it after revocation', () => {
  const { digest, prefix, copy } = makeProxy();
  const t = preview(db, 'doc', 'share');
  const proxy = () => video(exchange, db, dir, 'proxy', t);
  const archived = proxy();
  const entries = unzipSync(archived);
  const dest = join(root, 'proxy');
  exchange.importDesktopJym(dest, archived);
  const reopened = openProject(dest);
  try {
    expect(read('SELECT sharing_allowed FROM project_assets', reopened.db)).toBe(0);
    expect(read('SELECT cloud_processing FROM project_assets', reopened.db)).toBe('unknown');
    expect(existsSync(join(dest, copy))).toBe(true);
  } finally {
    reopened.close();
  }
  expect(sha(entries['video-proxies/' + copy.slice('media/'.length)])).toBe(digest);
  expect(entries['media/audio']).toBeUndefined();
  expect(strFromU8(entries['data/project.json'])).not.toContain('private name');
  exec("UPDATE speakers SET consent_status='withdrawn'");
  expect(proxy).toThrow('participant restriction');
  expect(existsSync(join(dir, prefix + '.json'))).toBe(true);
});

it('preserves project-only membership, typed roles and exact project revision through JYT and daily recovery', async () => {
  const { saveDailyProjectBackup, restoreDailyBackup } =
    await import('../src/db/desktop/dailyBackup');
  const revision = () => read('SELECT metadata_revision FROM project');
  const before = revision();
  exec("INSERT INTO fieldwork_project_members VALUES('s')");
  expect(() => exec("INSERT INTO fieldwork_project_roles VALUES('s','k','role')")).toThrow();
  exec(
    "INSERT INTO fieldwork_project_roles VALUES('s','r','role');UPDATE fieldwork_project_roles SET role_id='r'",
  );
  expect(revision()).toBe(before + 2);
  expect(() => exec('DELETE FROM fieldwork_project_members')).toThrow();
  proof();
  const backupDir = join(root, 'daily');
  saveDailyProjectBackup({ db, folder: dir, backupDir, now: new Date(2026, 11, 13, 12) });
  for (const kind of ['daily', 'jyt']) {
    const dest = join(root, 'read-' + kind);
    if (kind === 'daily')
      restoreDailyBackup({
        backupDir,
        day: '2026-12-13',
        destination: dest,
        expectedProjectId: 'p',
      });
    else exchange.importDesktopJyt(dest, exchange.exportDesktopJyt(db));
    const copy = openProject(dest);
    try {
      for (const table of [
        'project',
        'fieldwork_project_members',
        'fieldwork_project_roles',
        'speaker_consent_evidence',
        'speakers',
      ]) {
        const q = 'SELECT * FROM ' + table;
        expect(copy.db.prepare(q).all()).toEqual(db.prepare(q).all());
      }
      expect(existsSync(join(dest, 'proof.wav'))).toBe(kind === 'daily');
      if (kind === 'daily') verifyOriginalBytes(copy.db, dest);
    } finally {
      copy.close();
    }
  }
  exec('DELETE FROM fieldwork_project_roles;DELETE FROM fieldwork_project_members');
  expect(read('SELECT COUNT(*) FROM fieldwork_participants')).toBe(1);
  expect(revision()).toBe(before + 4);
});
it('rejects raw coerced flags, blank codes and wrong proof bytes before installation', () => {
  proof();
  const zip = unzipSync(exchange.exportDesktopJym(db, dir, 'backup'));
  const dest = join(root, 'invalid');
  for (const change of [
    (t) => (t.manuscripts[0].direct_text = '0'),
    (t) => (t.project_assets[0].sharing_allowed = '1'),
    (t) => (t.speakers[0].anonymous_code = '\u3000'),
    (t) => (t.speakers[0].evidence_revision = '1'),
    (t) => (t.project[0].metadata_revision = '0'),
    (t) => (t.speaker_consent_evidence[0].original_sha256 = sha('different')),
  ]) {
    const data = JSON.parse(strFromU8(zip['data/project.json']));
    change(data.tables);
    expect(() =>
      exchange.importDesktopJym(
        dest,
        zipSync({ ...zip, 'data/project.json': strToU8(JSON.stringify(data)) }),
      ),
    ).toThrow();
    expect(existsSync(join(dest, 'project.sqlite'))).toBe(false);
    expect(existsSync(join(dest, 'proof.wav'))).toBe(false);
  }
  expect(() =>
    exchange.importDesktopJym(dest, zipSync({ ...zip, 'media/proof': strToU8('fake') })),
  ).toThrow();
  expect(existsSync(join(dest, 'project.sqlite'))).toBe(false);
});
it('rolls back at the revision limit and keeps the evidence category on unlink', () => {
  proof();
  exec('UPDATE speakers SET evidence_revision=9007199254740991');
  expect(() => exec('DELETE FROM speaker_consent_evidence')).toThrow();
  expect(read('SELECT count(*) FROM speaker_consent_evidence')).toBe(1);
  expect(() =>
    db.transaction(() => {
      exec("UPDATE fieldwork_metadata SET sensitive_categories_json='[]' WHERE id='e'");
      verifyProof(db);
    })(),
  ).toThrow('unverified proof');
  expect(read("SELECT sensitive_categories_json FROM fieldwork_metadata WHERE id='e'")).toBe(
    '["consent"]',
  );
  exec('UPDATE project SET metadata_revision=9007199254740991');
  expect(() => exec("INSERT INTO fieldwork_project_members VALUES('s')")).toThrow();
  expect(read('SELECT COUNT(*) FROM fieldwork_project_members')).toBe(0);
});

if (process.env.JIEYU_A2B_JUMP) {
  const { jumpHistory, HistoryBlockedError } = await import('../src/db/desktop/historyCommands');
  const { interruptHistory } = await import('../src/db/desktop/sessionHistory');
  const { assetFileHeld } = await import('../src/db/desktop/projectAssetReferences');
  const { previewAssetPurge } = await import('../src/db/desktop/projectAssetPurge');
  const state = (scope = scopes[0]) => historyState('session', scope);
  function unlink(speaker) {
    withHistoryTransaction(db, () => {
      const undo = db
        .prepare('SELECT * FROM speaker_consent_evidence WHERE speaker_id=?')
        .get(speaker);
      db.prepare('DELETE FROM speaker_consent_evidence WHERE speaker_id=?').run(speaker);
      undo.baseline = db
        .prepare(
          `SELECT s.evidence_revision,s.field_revisions_json,a.lifecycle_generation,a.metadata_revision,m.sha256,m.id,a.deleted_at
 FROM speakers s,project_assets a JOIN media m ON m.id=a.media_id WHERE s.id=? AND a.id=?`,
        )
        .get(speaker, undo.asset_id);
      rememberHistoryFrame('session', { kind: 'proofUnlink', undo }, scopes);
    });
  }
  const jump = (operationId, target = { kind: 'initial' }) =>
    withHistoryTransaction(db, () =>
      jumpHistory(db, 'session', 1, {
        operationId,
        scopeId: scopes[0],
        epoch: 1,
        target,
        revisions: Object.fromEntries(scopes.map((s) => [s, state(s).revision])),
      }),
    );
  it('uses the 1d-5 jump transaction to roll back step two, then undo and redo both shared proofs', () => {
    proof();
    exec(
      "INSERT INTO speakers(id,name,anonymous_code,created_at,updated_at) VALUES('two','second','P2','t','t');INSERT INTO speaker_consent_evidence SELECT 'two',asset_id,original_sha256,start_ms,end_ms FROM speaker_consent_evidence",
    );
    unlink('s');
    unlink('two');
    const before = scopes.map((s) => state(s));
    const target = { kind: 'after', frameId: state().undo.at(-1).frameId };
    const oldFields = read("SELECT field_revisions_json FROM speakers WHERE id='s'");
    exec(
      "UPDATE speakers SET field_revisions_json=json_set(field_revisions_json,'$.consentStatus',1) WHERE id='s'",
    );
    try {
      jump('blocked');
      throw Error('expected a blocked jump');
    } catch (e) {
      expect(e).toBeInstanceOf(HistoryBlockedError);
      expect(e.result).toMatchObject({ reason: 'stale', safeSteps: 1 });
    }
    expect(scopes.map((s) => state(s))).toEqual(before);
    expect(read('SELECT count(*) FROM edit_receipts')).toBe(0);
    expect(read('SELECT count(*) FROM speaker_consent_evidence')).toBe(0);
    expect(read("SELECT evidence_revision FROM speakers WHERE id='two'")).toBe(2);
    db.prepare("UPDATE speakers SET field_revisions_json=? WHERE id='s'").run(oldFields);
    expect(jump('undo-both')).toMatchObject({ moved: 2, status: 'committed' });
    expect(read('SELECT count(*) FROM speaker_consent_evidence')).toBe(2);
    expect(assetFileHeld(db, { kind: 'media', id: 'proof' })).toBe(true);
    expect(jump('redo-both', target)).toMatchObject({ moved: 2, status: 'committed' });
    expect(read('SELECT count(*) FROM speaker_consent_evidence')).toBe(0);
    expect(read("SELECT count(*) FROM edit_receipts WHERE kind='historyJump'")).toBe(2);
  });
  it('holds both identifiers across sessions until the shared frames are interrupted', () => {
    proof();
    unlink('s');
    exec(
      "UPDATE project_assets SET deleted_at='2026-12-13T00:00:00.000Z',retain_until='2026-12-14T00:00:00.000Z' WHERE id='proof'",
    );
    const previewPurge = () => previewAssetPurge(db, 'other-session', 'proof');
    expect(previewPurge().blocker).toBe('held');
    expect(assetFileHeld(db, { kind: 'media', id: 'proof' })).toBe(true);
    withHistoryTransaction(db, () => interruptHistory('session', [scopes[1]], 'test'));
    expect(state().undo).toHaveLength(0);
    expect(assetFileHeld(db, { kind: 'media', id: 'proof' })).toBe(false);
    expect(previewPurge().canPurge).toBe(true);
  });
}

it('keeps non-speaking participants and only the selected role and term closure on single JYT reload', () => {
  proof();
  exec(`INSERT INTO speakers(id,name,anonymous_code,created_at,updated_at) VALUES('silent','listener','P2','t','t'),('away','away','P3','t','t');
 INSERT INTO fieldwork_participants VALUES('d','silent'),('e','away');
 INSERT INTO fieldwork_participant_roles VALUES('d','silent','r','role'),('e','away','r2','role');
 INSERT INTO fieldwork_project_members VALUES('away');
 INSERT INTO fieldwork_project_roles VALUES('away','r2','role');
 INSERT INTO fieldwork_term_links VALUES('a','k','keyword')`);
  const dest = join(root, 'single');
  exchange.importDesktopJyt(dest, exchange.exportDesktopManuscriptJyt(db, ['doc']));
  const copy = openProject(dest);
  try {
    const ids = (q) => copy.db.prepare(q).pluck().all();
    expect(ids('SELECT id FROM speakers ORDER BY id')).toEqual(['s', 'silent']);
    expect(ids('SELECT id FROM fieldwork_terms ORDER BY id')).toEqual(['k', 'r']);
    expect(ids('SELECT speaker_id FROM fieldwork_participant_roles')).toEqual(['silent']);
    for (const name of [
      'fieldwork_project_roles',
      'fieldwork_project_members',
      'speaker_consent_evidence',
    ])
      expect(read('SELECT count(*) FROM ' + name, copy.db)).toBe(0);
    expect(ids('SELECT consent_status FROM speakers')).toEqual([null, null]);
    expect(ids('SELECT sharing_allowed FROM project_assets')).toEqual([0]);
    expect(ids('PRAGMA foreign_key_check')).toEqual([]);
  } finally {
    copy.close();
  }
  expect(read("SELECT evidence_revision FROM speakers WHERE id='s'")).toBe(1);
});
it('checks identities emitted from lane locks even without a selected utterance', () => {
  const ticket = preview(db, 'doc', 'share');
  exec(
    "INSERT INTO speakers(id,name,anonymous_code,consent_status,created_at,updated_at) VALUES('lane','lane','P2','withdrawn','t','t');INSERT INTO layer_lane_locks VALUES('l','lane',1)",
  );
  expect(() => video(exchange, db, dir, 'annotations', ticket)).toThrow('participant restriction');
});

it('blocks pending source alignment, even when the selected media alone was allowed', () => {
  const send = vi.fn();
  const ticket = preview(db, 'doc', 'cloud');
  db.prepare(
    "INSERT INTO manuscript_source_alignments(id,manuscript_id,original_asset_id,created_at,updated_at) VALUES('align','doc','proof',?,?)",
  ).run(stamp, stamp);
  expect(() => deliver(db, 'doc', 'cloud', ticket, send)).toThrow('pending alignment');
  expect(() => preview(db, 'doc', 'share')).toThrow('pending alignment');
  expect(send).not.toHaveBeenCalled();
});
it('copies one speaker with both roles at creation without copying location or permissions', async () => {
  const { createManuscript } = await import('../src/db/desktop/manuscripts');
  const { insertManuscriptLanguages } = await import('../src/db/desktop/projectLanguages');
  const { manuscriptSource } = await import('../src/db/desktop/manuscriptSource');
  const origin = () => manuscriptSource(db, 'audio', dir);
  const create = db.transaction((expected) => {
    const current = origin();
    if (
      current.revision !== expected.revision ||
      current.generation !== expected.generation ||
      current.assetId !== expected.assetId
    )
      throw Error('stale copy');
    const { id } = createManuscript(db, { assetId: current.assetId, title: { und: 'copy' } });
    const langs = [{ languageId: 'lang', orthographyId: null }];
    insertManuscriptLanguages(db, id, { objectLanguages: langs, workingLanguages: langs });
    db.prepare("INSERT INTO fieldwork_metadata(id,manuscript_id) VALUES('new',?)").run(id);
    exec(`INSERT INTO fieldwork_participants SELECT 'new',speaker_id FROM fieldwork_participants WHERE metadata_id='a';
 INSERT INTO fieldwork_participant_roles SELECT 'new',speaker_id,role_id,kind FROM fieldwork_participant_roles WHERE metadata_id='a'`);
    return id;
  });
  const old = origin();
  exec(`UPDATE fieldwork_metadata SET location_text='private location' WHERE id='a';
 INSERT INTO fieldwork_participant_roles VALUES('a','s','r','role'),('a','s','r2','role')`);
  expect(() => create(old)).toThrow('stale copy');
  expect(read('SELECT count(*) FROM manuscripts')).toBe(1);
  const id = create(origin());
  exec("DELETE FROM fieldwork_participant_roles WHERE metadata_id='a'");
  const dest = join(root, 'created');
  exchange.importDesktopJym(dest, exchange.exportDesktopJym(db, dir, 'backup'));
  const copy = openProject(dest);
  try {
    expect(
      read("SELECT count(*) FROM fieldwork_participants WHERE metadata_id='new'", copy.db),
    ).toBe(1);
    expect(
      read(
        "SELECT count(*) FROM fieldwork_participant_roles WHERE metadata_id='new' AND speaker_id='s'",
        copy.db,
      ),
    ).toBe(2);
    expect(read("SELECT location_text FROM fieldwork_metadata WHERE id='new'", copy.db)).toBeNull();
    expect(
      copy.db.prepare('SELECT direct_text,cloud_processing FROM manuscripts WHERE id=?').get(id),
    ).toEqual({ direct_text: 0, cloud_processing: 'unknown' });
  } finally {
    copy.close();
  }
});

it.each(['attachment', 'source'])(
  'checks a whole %s proof in the backup before installing',
  (kind) => {
    const bytes = Buffer.from('private document'),
      digest = sha(bytes);
    const sub = kind === 'attachment' ? 'attachments/objects' : 'sources';
    const path = sub + '/' + digest + (kind === 'source' ? '.txt' : '');
    mkdirSync(join(dir, sub), { recursive: true });
    writeFileSync(join(dir, path), bytes);
    if (kind === 'attachment')
      db.prepare(
        "INSERT INTO attachment_files VALUES('f',?,?,?,'document','text/plain','ready','t')",
      ).run(digest, path, bytes.length);
    else
      db.prepare(
        "INSERT INTO project_source_files VALUES('f',?,'txt',?,?,'text/plain','ready','t')",
      ).run(digest, path, bytes.length);
    db.prepare(
      `UPDATE project_assets SET media_id=NULL,media_qualification_status=NULL,${kind === 'source' ? 'source_file_id' : 'file_id'}='f' WHERE id='proof'`,
    ).run();
    const attach = db.transaction((a, b) => {
      db.prepare("INSERT INTO speaker_consent_evidence VALUES('s','proof',?,?,?)").run(
        digest,
        a,
        b,
      );
      verifyProof(db);
    });
    expect(() => attach(0, 10)).toThrow('invalid interval');
    attach(null, null);
    const bytesOut = exchange.exportDesktopJym(db, dir, 'backup');
    const dest = join(root, 'whole');
    exchange.importDesktopJym(dest, bytesOut);
    const copy = openProject(dest);
    try {
      verifyOriginalBytes(copy.db, dest);
    } finally {
      copy.close();
    }
    const files = unzipSync(bytesOut);
    delete files[path];
    expect(() => exchange.importDesktopJym(join(root, 'missing'), zipSync(files))).toThrow();
    expect(existsSync(join(root, 'missing', 'project.sqlite'))).toBe(false);
  },
);
it('retains the existing video link restriction and invalidates the old ticket on link revision', () => {
  exec(
    "INSERT INTO lexemes(id,kind,entry_json,created_at,updated_at) VALUES('word','entry','{}','t','t'); INSERT INTO project_asset_links(id,asset_id,lexeme_id,created_at,updated_at) VALUES('link','audio','word','t','t')",
  );
  const ticket = preview(db, 'doc', 'share');
  exec("UPDATE project_asset_links SET additional_restriction='review',revision=1");
  expect(() => video(exchange, db, dir, 'annotations', ticket)).toThrow('link restriction');
  expect(() => preview(db, 'doc', 'cloud')).toThrow('link restriction');
  exec('UPDATE project_asset_links SET additional_restriction=NULL,revision=2');
  expect(() => video(exchange, db, dir, 'annotations', ticket)).toThrow('stale');
});

it('keeps the prior daily backup when only a proxy of a proof remains', async () => {
  const { saveDailyProjectBackup } = await import('../src/db/desktop/dailyBackup');
  exec(`UPDATE fieldwork_metadata SET sensitive_categories_json='["consent"]' WHERE id='a';
 INSERT INTO speaker_consent_evidence SELECT 's','audio',sha256,0,200 FROM media WHERE id='audio'`);
  const save = () =>
    saveDailyProjectBackup({
      db,
      folder: dir,
      backupDir: join(root, 'backup'),
      now: new Date(2026, 11, 13, 12),
    });
  const path = save(),
    original = readFileSync(path);
  const { copy } = makeProxy();
  expect(existsSync(join(dir, copy))).toBe(true);
  expect(() => save()).toThrow('proof media unavailable');
  expect(readFileSync(path).equals(original)).toBe(true);
  const dest = join(root, 'last-good');
  exchange.importDesktopJym(dest, original);
  expect(readFileSync(join(dest, 'audio.wav'), 'utf8')).toBe('synthetic interview');
});
