import { expect, it } from 'vitest';
import { formalPeople } from './formalPeople';
import { InvalidReadScope } from './formalRead';
import { fixture } from './historyCoverage.fixture';
import type { ParticipantDetail, ParticipantRow } from './participantTypes';
import { closeDesktopSession } from './projectSession';
import { withReadOnlyProject } from './readOnlyProject';

const list = 'participants.directory';
const get = 'participants.detail';

it('matches the visible desktop directory, role filters and saved evidence after reopening', () => {
  const f = fixture();
  const initial = f.call<ParticipantDetail>(get, { id: null });
  const asset = initial.assets[0]!;
  const { id } = f.call<{ id: string }>('participants.save', {
    id: null,
    basis: initial.basis,
    operationId: 'participant',
    action: 'save',
    data: {
      ...initial.data,
      fields: {
        code: '',
        name: 'private-real',
        pseudonym: 'Alpha',
        phone: 'private-phone',
        consentStatus: 'granted',
      },
      projectRoles: ['speaker'],
      evidence: [{ assetId: asset.id, sha256: asset.sha256, startMs: 0, endMs: 1000 }],
    },
  });
  f.db.prepare('INSERT INTO asset_people(owner_id,person_id) VALUES(?,?)').run(asset.id, id);
  f.call('speakers.assign', { unitIds: [f.a.unit.id], speakerId: id });
  f.call('speakers.create', { name: 'Other', operationId: 'other' });
  f.reopen();
  const directory = f.call<ParticipantRow[]>(list).map(({ roles, ...row }) => ({
    ...row,
    roles: roles.map(({ id, label, builtin, materialOnly }) => ({
      id,
      label,
      builtin,
      materialOnly,
    })),
  }));
  const desktop = f.call<ParticipantDetail>(get, { id });
  expect(desktop.materials).toHaveLength(2);
  expect(desktop.data.fields.name).toBe('private-real');
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db) => {
    const rows = formalPeople(db, list, {});
    expect(rows).toEqual(directory);
    expect(formalPeople(db, list, { query: '  ＡLPH  ', group: 'role/speaker' })).toEqual([
      directory[0],
    ]);
    expect(formalPeople(db, list, { group: 'unassigned' })).toEqual([directory[1]]);
    expect(formalPeople(db, list, { query: 'private' })).toEqual([]);
    const [result] = formalPeople(db, get, { participantId: id });
    expect(result).toMatchObject({
      id,
      pseudonym: 'Alpha',
      name: null,
      profile: {
        projectRoles: desktop.data.projectRoles,
        consentStatus: 'granted',
        evidence: [{ startMs: 0, endMs: 1000 }],
        durationMs: desktop.durationMs,
        materials: [{ kind: 'manuscript', id: f.a.scope.slice(11), spoken: 1 }],
      },
    });
    const json = JSON.stringify([rows, result]);
    expect(json).not.toMatch(/private-|basis|sha256|audio\.wav|fieldValues/);
    expect(json).not.toContain(asset.id);
  });
});

it.each(['restricted', 'confidential', 'withdrawn', 'refused'])(
  'protects %s identity in filters and detail',
  (status) => {
    const f = fixture();
    const { id } = f.call<{ id: string }>('speakers.create', {
      name: 'private-person',
      operationId: 'create',
    });
    const field =
      status === 'restricted' || status === 'confidential' ? 'accessRights' : 'consentStatus';
    f.call('speakers.patch', {
      id,
      operationId: 'mask',
      [field]: { expectedRevision: 0, value: status },
      phone: { expectedRevision: 0, value: 'private-phone' },
    });
    f.reopen();
    expect(formalPeople(f.db, list, { query: 'private' })).toEqual([]);
    const [redacted] = formalPeople(f.db, get, { participantId: id });
    expect(redacted).toHaveProperty('profile', null);
    expect(JSON.stringify(redacted)).not.toContain('private');
    if (field === 'accessRights')
      expect(formalPeople(f.db, list, { group: 'unassigned' })).toEqual([]);
  },
);

it('rejects missing or foreign people and extra selectors', () => {
  const { db } = fixture();
  const reject = (command: string, args: Record<string, string>) =>
    expect(() => formalPeople(db, command, args)).toThrow(InvalidReadScope);
  reject(get, {});
  reject(get, { participantId: 'other' });
  reject(get, { participantId: ' ' });
  reject(get, { participantId: 'a', query: 'private' });
  reject(list, { group: 'role/' });
  reject(list, { query: '\0' });
  reject(list, { participantId: 'other' });
  reject('participants.save', {});
});

it('distinguishes material-only roles from project roles in the same directory', () => {
  const f = fixture();
  const { id } = f.call<{ id: string }>('speakers.create', { name: 'A', operationId: 'new' });
  f.call('speakers.patch', {
    id,
    operationId: 'add-role',
    projectRoles: { expectedRevision: 0, value: ['translator'] },
  });
  const manuscriptId = f.a.scope.slice(11);
  f.db
    .prepare('INSERT INTO manuscript_people(owner_id,person_id) VALUES(?,?)')
    .run(manuscriptId, id);
  f.db
    .prepare('INSERT INTO manuscript_roles(owner_id,person_id,role) VALUES(?,?,?)')
    .run(manuscriptId, id, 'translator');
  expect(formalPeople(f.db, list, { group: 'materials' })).toEqual([]);
  const detail = f.call<ParticipantDetail>(get, { id });
  f.call('participants.save', {
    id,
    operationId: 'clear-role',
    basis: detail.basis,
    action: 'save',
    data: { ...detail.data, projectRoles: [] },
  });
  f.reopen();
  const rows = formalPeople(f.db, list, { group: 'materials' });
  expect(rows).toMatchObject([{ id, roles: [{ id: 'translator', materialOnly: true }] }]);
  expect(rows).toEqual(formalPeople(f.db, list, { group: 'role/translator' }));
});
