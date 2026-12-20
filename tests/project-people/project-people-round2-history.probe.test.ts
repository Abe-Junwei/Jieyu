// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, beforeEach, it, expect, vi } from 'vitest';
import { openConfiguredFixture } from '../../src/test/desktopConfiguredFixture';
import { seedLayer, time } from './project-people.probe';
import { trialDdl, trialVersion } from './project-people-round2.schema';
import {
  assign,
  basis,
  checkCandidate,
  create,
  removeProfile,
  replaySwap,
} from './project-people-round2.probe';

let dir: string, p: ReturnType<typeof openConfiguredFixture>;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'jy-people-history-'));
  p = openConfiguredFixture(dir, trialDdl);
  p.db.exec(`PRAGMA user_version=${trialVersion}`);
});
afterEach(() => {
  p.close();
  rmSync(dir, { recursive: true, force: true });
});

it('guards a root swap against descendant and roster edits and replays both identities together', () => {
  const { db } = p;
  const { layer, manuscript } = seedLayer(p, dir);
  const child = p.layers.create({
    manuscriptId: manuscript.id,
    key: 'sub',
    name: { und: 'Sub' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    hosts: [{ hostLayerId: layer.id }],
  });
  const insert = db.prepare(
    'INSERT INTO units(id,layer_id,parent_unit_id,start_ms,end_ms,sort_order,created_at,updated_at) VALUES (?,?,?,0,1000,0,?,?)',
  );
  insert.run('root', layer.id, null, time, time);
  create(db, 'a', 'a');
  create(db, 'b', 'b');
  db.exec("INSERT INTO unit_recipients VALUES('root','b'),('root','a')");
  const stale = basis(db, 'root', 'b');
  insert.run('child', child.id, 'root', time, time);
  expect(() => assign(db, 'old', [stale], 'b', true, true)).toThrow('stale');
  expect(() => basis(db, 'child', 'b')).toThrow('root required');
  const previous = basis(db, 'root', 'b');
  db.exec('UPDATE project SET roster_revision=roster_revision+1');
  expect(() => assign(db, 'older', [previous], 'b', true, true)).toThrow('stale');
  const before = basis(db, 'root', 'b');
  assign(db, 'swap', [before], 'b', true, true);
  const after = basis(db, 'root', 'b');
  expect(after.people).toEqual(['a']);
  expect(after.rows.map((r) => r.speaker_id)).toEqual(['b', 'b']);
  const undone = replaySwap(db, after, before);
  expect(undone.people).toEqual(['a', 'b']);
  expect(undone.rows.map((r) => r.speaker_id)).toEqual([null, null]);
  const redone = replaySwap(db, undone, after);
  expect(redone.people).toEqual(['a']);
  expect(redone.rows.map((r) => r.speaker_id)).toEqual(['b', 'b']);
  expect(() => replaySwap(db, after, before)).toThrow('stale');
  expect(basis(db, 'root', 'b')).toEqual(redone);
});

it('reserves manual numbers independently of automatic high water, with no partial receipt on failure', () => {
  const { db } = p;
  create(db, 'manual', 'a', 'Ｐ００５');
  removeProfile(db, 'a');
  db.exec(
    "CREATE TRIGGER late BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'late failure'); END",
  );
  expect(() => create(db, 'auto', 'b')).toThrow('late failure');
  expect(db.prepare('SELECT person_high_water FROM project').get()).toEqual({
    person_high_water: 0,
  });
  expect(db.prepare('SELECT * FROM speakers').all()).toEqual([]);
  db.exec('DROP TRIGGER late');
  create(db, 'auto', 'b');
  expect(db.prepare('SELECT code FROM speakers').get()).toEqual({ code: 'P001' });
  expect(() => create(db, '', 'c')).toThrow('missing operation');
});

it('rolls back roster changes after a late stale manuscript, preserving independent roles on success', () => {
  const { db } = p;
  const { manuscript } = seedLayer(p, dir);
  const second = p.manuscripts.create({ title: { und: 'Other' } });
  create(db, 'a', 'a');
  db.exec(`INSERT INTO participant_terms(id,kind,label,name_key) VALUES('field','role','Field','FIELD'),('edit','role','Edit','EDIT');
 INSERT INTO asset_people SELECT id,'a' FROM project_assets;
 INSERT INTO asset_roles(owner_id,person_id,role) SELECT id,'a','field' FROM project_assets;
 INSERT INTO manuscript_people SELECT id,'a' FROM manuscripts;
 INSERT INTO manuscript_roles(owner_id,person_id,role) SELECT id,'a','edit' FROM manuscripts`);
  const copy = db.transaction((last: number) => {
    for (const [id, rev] of [
      [manuscript.id, 0],
      [second.id, last],
    ] as const) {
      if (
        !db
          .prepare(
            'UPDATE manuscripts SET metadata_revision=metadata_revision+1 WHERE id=? AND metadata_revision=? AND deleted_at IS NULL RETURNING id',
          )
          .get(id, rev)
      )
        throw Error('stale');
      db.prepare(
        'INSERT INTO manuscript_roles(owner_id,person_id,role) SELECT ?,person_id,role FROM asset_roles',
      ).run(id);
    }
  });
  expect(() => copy(1)).toThrow('stale');
  expect(db.prepare("SELECT count(*) n FROM manuscript_roles WHERE role='field'").get()).toEqual({
    n: 0,
  });
  copy(0);
  db.exec('DELETE FROM asset_roles');
  expect(
    db.prepare('SELECT role,count(*) n FROM manuscript_roles GROUP BY role ORDER BY role').all(),
  ).toEqual([
    { role: 'edit', n: 2 },
    { role: 'field', n: 2 },
  ]);
  expect(() => db.exec("DELETE FROM participant_terms WHERE id='field'")).toThrow('FOREIGN KEY');
});

it('checks grant withdrawal, shared proof source and direct text eligibility before a simulated send', () => {
  const { db } = p;
  const { manuscript } = seedLayer(p, dir);
  create(db, 'a', 'a');
  db.exec(`UPDATE speakers SET consent_status='granted';
 INSERT INTO asset_people SELECT id,'a' FROM project_assets;
 UPDATE project_assets SET cloud_processing='allow';`);
  const send = vi.fn();
  const deliver = (revision: number) => {
    checkCandidate(db);
    const approved = db
      .prepare(
        `SELECT 1 FROM project_assets a JOIN media m ON m.id=a.media_id
 WHERE a.id=? AND a.cloud_processing='allow' AND a.deleted_at IS NULL
 AND EXISTS (SELECT 1 FROM asset_people ap WHERE ap.owner_id=a.id)
 AND NOT EXISTS (SELECT 1 FROM asset_people ap JOIN speakers s ON s.id=ap.person_id WHERE ap.owner_id=a.id
 AND (s.profile_revision<>? OR s.consent_status IS NOT 'granted'))
 AND NOT EXISTS (SELECT 1 FROM asset_sensitivity c WHERE c.asset_id=a.id)
 AND NOT EXISTS(SELECT 1 FROM speaker_consent_evidence e WHERE e.original_sha256=m.sha256)`,
      )
      .get(manuscript.assetId, revision);
    if (!approved) throw Error('blocked');
    send();
  };
  deliver(0);
  expect(send).toHaveBeenCalledTimes(1);
  send.mockClear();
  create(db, 'b', 'b');
  db.exec("INSERT INTO asset_people SELECT id,'b' FROM project_assets");
  expect(() => deliver(0)).toThrow('blocked');
  db.exec("UPDATE speakers SET consent_status='withdrawn',profile_revision=1");
  expect(() => deliver(0)).toThrow('blocked');
  expect(() => deliver(1)).toThrow('blocked');
  db.exec(`UPDATE speakers SET consent_status='granted',profile_revision=2;
 INSERT INTO speaker_consent_evidence(speaker_id,asset_id,original_sha256) SELECT 'a',a.id,m.sha256 FROM project_assets a JOIN media m ON m.id=a.media_id`);
  expect(() => deliver(2)).toThrow('blocked');
  db.exec('DELETE FROM speaker_consent_evidence');
  expect(() => deliver(0)).toThrow('blocked');
  expect(send).not.toHaveBeenCalled();
  const direct = p.manuscripts.create({ title: { und: 'Direct text' } });
  db.prepare("UPDATE manuscripts SET direct_text=1,cloud_processing='allow' WHERE id=?").run(
    direct.id,
  );
  expect(() =>
    db.prepare('UPDATE manuscripts SET asset_id=? WHERE id=?').run(manuscript.assetId, direct.id),
  ).toThrow();
  db.prepare(
    "UPDATE manuscripts SET direct_text=0,cloud_processing='unknown',asset_id=? WHERE id=?",
  ).run(manuscript.assetId, direct.id);
  db.prepare('UPDATE manuscripts SET asset_id=NULL WHERE id=?').run(direct.id);
  expect(() =>
    db.prepare("UPDATE manuscripts SET cloud_processing='allow' WHERE id=?").run(direct.id),
  ).toThrow();
});

it('rejects a late role conflict without partially restoring the profile, and forbids role terms as genres', () => {
  const { db } = p;
  const { manuscript } = seedLayer(p, dir);
  create(db, 'profile', 'p');
  db.exec(`INSERT INTO participant_terms(id,kind,label,name_key) VALUES ('r','role','Guide','GUIDE');
 INSERT INTO project_members VALUES('p');
 INSERT INTO project_roles(person_id,role) VALUES('p','r')`);
  expect(() =>
    db.prepare("INSERT INTO manuscript_terms VALUES (?,'r','genre')").run(manuscript.id),
  ).toThrow('FOREIGN KEY');
  const undo = removeProfile(db, 'p');
  db.exec(
    "UPDATE participant_terms SET label='Changed',name_key='CHANGED',revision=1 WHERE id='r'",
  );
  expect(() => undo(true)).toThrow('stale role');
  expect(db.prepare('SELECT id FROM speakers').all()).toEqual([]);
  db.exec("DELETE FROM participant_terms WHERE id='r'");
  expect(() => undo(true)).toThrow('stale role');
  expect(db.prepare('SELECT id FROM speakers').all()).toEqual([]);
  expect(db.prepare('SELECT person_id FROM project_members').all()).toEqual([]);
});
