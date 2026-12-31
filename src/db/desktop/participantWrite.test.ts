import { callDesktopSessionWithVerifiedFiles } from './desktopCall';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { createDefinition } from './customFields';
import {
  participantRoles,
  type ParticipantDetail,
  type ParticipantData,
  type ParticipantLanguage,
} from './participantTypes';
import { createSpeaker, readProfile } from './speakers';

function setup() {
  const f = fixture();
  const get = (id: string | null) => f.call<ParticipantDetail>('participants.detail', { id });
  const request = (id: string | null, patch: Partial<ParticipantData> = {}) => {
    const { basis, data } = get(id);
    return { id, basis, action: 'save', operationId: randomUUID(), data: { ...data, ...patch } };
  };
  const save = (id: string | null, patch: Partial<ParticipantData> = {}) =>
    f.call<{ id: string }>('participants.save', request(id, patch)).id;
  const remove = (id: string) =>
    f.call('participants.save', {
      id,
      action: 'delete',
      basis: get(id).basis,
      operationId: randomUUID(),
    });
  const step = (direction: 'undo' | 'redo') =>
    f.call('history.' + direction, f.request(f.projectScope, direction, randomUUID()));
  return { f, get, request, save, remove, undo: () => step('undo'), redo: () => step('redo') };
}

const external: ParticipantLanguage = {
  id: 'b',
  languageId: null,
  externalLabel: 'External',
  fromChildhood: false,
  acquiredAge: 11,
  relationship: 'learned',
  proficiency: 'good',
  frequency: 'daily',
  contexts: 'work',
  listening: 'a',
  speaking: 'b',
  reading: 'c',
  writing: 'd',
};
const languages = [
  {
    ...external,
    id: 'a',
    languageId: 'synthetic-fixture-language',
    externalLabel: null,
    acquiredAge: null,
    fromChildhood: true,
  },
  external,
];

it('writes a whole participant in one frame, clears project roles independently and restores the same identity through reopen', () => {
  const { f, save, get, remove, undo, redo } = setup();
  const { id: field } = createDefinition(f.db, {
    targetType: 'speaker',
    name: { und: 'Status' },
    fieldType: 'text',
    required: true,
  });
  const initial = f.state(f.projectScope);
  const id = save(null, {
    fields: {
      code: '',
      birthDate: '1981',
      education: 'other',
      educationOther: 'Certificate',
      notes: { en: 'Other' },
    },
    languages,
    fieldValues: { [field]: 'ok' },
    projectRoles: [...participantRoles],
    newRoles: ['Helper'],
  });
  const first = get(id).data;
  const unchanged = f.histories();
  save(id);
  expect(f.histories()).toEqual(unchanged);
  expect(first.fields).toMatchObject({
    name: null,
    code: 'P001',
    birthDate: '1981',
    educationOther: 'Certificate',
    notes: { en: 'Other' },
  });
  expect(first.projectRoles).toEqual(expect.arrayContaining(participantRoles.slice()));
  expect(first.projectRoles).toHaveLength(13);
  expect(first.languages).toEqual(languages);
  expect(first.fieldValues).toEqual({ [field]: 'ok' });
  expect(f.state(f.projectScope).undo).toHaveLength(initial.undo.length + 1);
  save(id, {
    fields: { name: 'Named', birthDate: '1981-06-01' },
    projectRoles: ['translator'],
    languages: [external],
    fieldValues: { [field]: 'updated' },
  });
  const second = get(id).data;
  save(id, { projectRoles: [] });
  expect(get(id).data).toEqual({ ...second, projectRoles: [] });
  remove(id);
  expect(readProfile(f.db, id)).toBeNull();
  undo();
  expect(get(id).data).toEqual({ ...second, projectRoles: [] });
  undo();
  expect(get(id).data).toEqual(second);
  undo();
  expect(get(id).data).toEqual(first);
  undo();
  expect(readProfile(f.db, id)).toBeNull();
  expect(
    f.db.prepare("SELECT 1 FROM participant_terms WHERE label='Helper'").get(),
  ).toBeUndefined();
  redo();
  expect(get(id).data).toEqual(first);
  redo();
  expect(get(id).data).toEqual(second);
  redo();
  redo();
  undo();
  undo();
  f.reopen();
  expect(get(id).data).toEqual(second);
});

it('keeps proof bytes, consent markers and unrelated sensitive categories consistent on save, undo and redo', () => {
  const { f, get, save, remove, undo, redo } = setup();
  const asset = get(null).assets.find((a) => a.durationMs === 2000)!;
  const entry = { assetId: asset.id, sha256: asset.sha256, startMs: 0, endMs: 1000 };
  f.db.prepare("INSERT INTO asset_sensitivity VALUES(?,'identity')").run(asset.id);
  const categories = () =>
    f.db
      .prepare('SELECT category FROM asset_sensitivity WHERE asset_id=? ORDER BY category')
      .all(asset.id);
  expect(() => save(null, { evidence: [{ ...entry, endMs: 2001 }] })).toThrow();
  const uses = () =>
    f.call<ReturnType<typeof import('./projectAssetAssociations').readAssetUses>>('assets.uses', {
      assetId: asset.id,
    });
  const ordinary = uses();
  expect(ordinary.entries.length).toBeGreaterThan(0);
  expect(ordinary.sensitivity).toMatchObject({ identity: true, consentPeople: null });
  const id = save(null, { evidence: [entry] });
  expect(uses()).toMatchObject({
    entries: ordinary.entries,
    total: ordinary.entries.length + 1,
    sensitivity: { identity: true, consentPeople: 1 },
  });
  expect(categories()).toEqual([{ category: 'consent' }, { category: 'identity' }]);
  expect(() => remove(id)).toThrow('participant is referenced');
  undo();
  expect(categories()).toEqual([{ category: 'identity' }]);
  writeFileSync(join(f.folder, 'audio.wav'), 'different');
  expect(redo).toThrow();
  expect(categories()).toEqual([{ category: 'identity' }]);
  writeFileSync(join(f.folder, 'audio.wav'), '');
  redo();
  save(id, { evidence: [] });
  expect(categories()).toHaveLength(2);
  expect(uses()).toMatchObject({
    total: ordinary.entries.length,
    sensitivity: { identity: true, consentPeople: 0 },
  });
  undo();
  undo();
  redo();
  redo();
  undo();
  f.reopen();
  expect(get(id).data.evidence).toEqual([entry]);
  expect(uses()).toMatchObject({
    total: ordinary.entries.length + 1,
    sensitivity: { identity: true, consentPeople: 1 },
  });
});

it('rejects stale or restricted edits and mixed history replays without reusing automatic codes', () => {
  const { f, save, get, undo, redo, request } = setup();
  const id = save(null, { fields: { name: 'One' } });
  const old = request(id, { fields: { name: 'Old edit' } });
  f.call('speakers.patch', {
    id,
    operationId: randomUUID(),
    name: { expectedRevision: 0, value: 'Patch' },
  });
  expect(() => f.call('participants.save', old)).toThrow('participant is stale');
  save(id, { fields: { name: 'Changed', accessRights: 'restricted' } });
  expect(get(id).restricted).toBe(true);
  undo();
  expect(get(id).data.fields.name).toBe('Patch');
  undo();
  expect(get(id).data.fields.name).toBe('One');
  undo();
  redo();
  redo();
  redo();
  expect(get(id).restricted).toBe(true);
  undo();
  undo();
  undo();
  expect(get(save(null)).data.fields.code).toBe('P002');
});

it('rolls back lost relations and issued numbers, deduplicates successful receipts and protects third-party references', () => {
  const { f, get, request, save, remove, undo } = setup();
  const input = request(null, { languages, newRoles: ['Helper'], projectRoles: [] });
  const initial = f.histories();
  f.db.exec(
    'CREATE TEMP TRIGGER ignore_language BEFORE INSERT ON person_languages BEGIN SELECT RAISE(IGNORE); END',
  );
  expect(() => f.call('participants.save', input)).toThrow('participant readback failed');
  expect(f.histories()).toEqual(initial);
  expect(f.db.prepare('SELECT * FROM person_serials').all()).toEqual([]);
  expect(
    f.db.prepare("SELECT 1 FROM participant_terms WHERE label='Helper'").get(),
  ).toBeUndefined();
  f.db.exec('DROP TRIGGER ignore_language');
  const { id } = f.call<{ id: string }>('participants.save', input);
  expect(f.call('participants.save', input)).toEqual({ id });
  expect(() => save(null, { fields: { code: 'ｐ001' } })).toThrow('participant code conflict');
  const first = get(id);
  expect(first.data.fields.code).toBe('P001');
  f.db.prepare('UPDATE units SET speaker_id=? WHERE id=?').run(id, f.a.unit.id);
  expect(() => remove(id)).toThrow('participant is referenced');
  expect(undo).toThrow('participant is referenced');
  expect(get(id).data).toEqual(first.data);
  f.db.prepare('UPDATE units SET speaker_id=NULL WHERE id=?').run(f.a.unit.id);
  f.db.prepare("UPDATE participant_terms SET revision=revision+1 WHERE label='Helper'").run();
  expect(undo).toThrow('participant role conflict');
  expect(get(id).data).toEqual(first.data);
});

it('keeps proof revisions replayable after restoring a person created from the transcription directory', () => {
  const { f, save, get, undo, redo } = setup();
  const { id } = f.call<{ id: string }>('speakers.create', {
    operationId: randomUUID(),
    name: 'Directory',
  });
  const asset = get(id).assets.find((a) => a.durationMs === 2000)!;
  const evidence = [{ assetId: asset.id, sha256: asset.sha256, startMs: null, endMs: null }];
  save(id, { evidence, projectRoles: ['speaker'] });
  undo();
  undo();
  redo();
  redo();
  expect(get(id).data.evidence).toEqual(evidence);
});

it('leaves a reused code and a later manual roster intact when deleting or restoring', () => {
  const { f, save, get, remove, undo } = setup();
  const id = save(null, { fields: { code: 'Original' }, projectRoles: ['speaker'] });
  f.db
    .prepare('INSERT INTO asset_people(owner_id,person_id) VALUES(?,?)')
    .run(get(id).assets[0]!.id, id);
  expect(() => remove(id)).toThrow('participant is referenced');
  save(id, { projectRoles: [] });
  expect(f.db.prepare('SELECT 1 FROM asset_people WHERE person_id=?').get(id)).toBeDefined();
  f.db.prepare('DELETE FROM asset_people WHERE person_id=?').run(id);
  remove(id);
  const other = createSpeaker(f.db, { code: 'ORIGINAL', name: 'Another' });
  const stack = f.histories();
  expect(undo).toThrow();
  expect(f.histories()).toEqual(stack);
  expect(readProfile(f.db, id)).toBeNull();
  expect(get(other.id).data.fields.code).toBe('ORIGINAL');
});

it('checks original files before desktop writes and history jumps, but redelivers the receipt even if bytes changed', async () => {
  const { f, request, get } = setup();
  const { projectScope: scopeId } = f;
  const state = () =>
    f.call<{ epoch: number; current: string; revisions: Record<string, number> }>(
      'history.readSummary',
      { scopeId },
    );
  const jump = (frameId: string) => {
    const { epoch, revisions } = state();
    return callDesktopSessionWithVerifiedFiles(f.sessionId, 'history.jump', {
      scopeId,
      epoch,
      revisions,
      target: { kind: 'after', frameId },
      operationId: randomUUID(),
    });
  };
  const initial = state();
  const asset = get(null).assets.find((a) => a.durationMs === 2000)!;
  const evidence = [{ assetId: asset.id, sha256: asset.sha256, startMs: null, endMs: null }];
  const input = request(null, { evidence, fields: { name: 'Local' } });
  const save = () => callDesktopSessionWithVerifiedFiles(f.sessionId, 'participants.save', input);
  await expect(
    callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      'participants.save',
      input,
      undefined,
      0,
      () => false,
    ),
  ).rejects.toThrow('asset session expired');
  const { id } = (await save()) as { id: string };
  const after = state();
  writeFileSync(join(f.folder, 'audio.wav'), 'bad');
  expect(await save()).toEqual({ id });
  await expect(jump(initial.current)).rejects.toThrow();
  expect(state()).toEqual(after);
  writeFileSync(join(f.folder, 'audio.wav'), '');
  await jump(initial.current);
  expect(readProfile(f.db, id)).toBeNull();
  await jump(after.current);
  expect(get(id).data.evidence).toEqual(evidence);
  f.reopen();
  expect(await save()).toEqual({ id });
});

it.each([0, 0.5, 1.5, 12.5, 16, null])(
  'round trips participant years %s through history and session reopen',
  (years) => {
    const { f, save, get, undo, redo } = setup();
    const id = save(null, { fields: { schoolYears: 4, residenceYears: 3 }, languages: [external] });
    const before = get(id).data;
    const patch = {
      fields: { schoolYears: years, residenceYears: years },
      languages: [{ ...external, acquiredAge: years }],
    };
    save(id, patch);
    expect(get(id).data).toMatchObject(patch);
    undo();
    expect(get(id).data).toEqual(before);
    redo();
    expect(get(id).data).toMatchObject(patch);
    f.reopen();
    expect(get(id).data).toMatchObject(patch);
  },
);

it('blocks invalid years and conflicting acquisition values without changing the profile or history', () => {
  const { f, save, get } = setup();
  const id = save(null, { languages: [external] });
  const before = get(id).data,
    history = f.histories();
  for (const value of [
    -0.1,
    NaN,
    Infinity,
    Number.MAX_SAFE_INTEGER + 1,
    '1.5' as unknown as number,
  ]) {
    for (const key of ['schoolYears', 'residenceYears'])
      expect(() => save(id, { fields: { [key]: value } })).toThrow();
    expect(() => save(id, { languages: [{ ...external, acquiredAge: value }] })).toThrow();
  }
  expect(() =>
    save(id, { languages: [{ ...external, acquiredAge: 1.5, fromChildhood: true }] }),
  ).toThrow();
  expect(() => save(id, { fields: { birthDate: '2001.5' } })).toThrow();
  expect(get(id).data).toEqual(before);
  expect(f.histories()).toEqual(history);
});

it('supports fractional speaker patches without relaxing birth years or revision checks', () => {
  const { f, save, get, undo, redo } = setup();
  const id = save(null);
  const set = (value: number) => ({ expectedRevision: 0, value });
  const request = {
    id,
    operationId: randomUUID(),
    schoolYears: set(12.5),
    residenceYears: set(0.5),
  };
  expect(() => f.call('speakers.patch', { ...request, birthYear: set(2000.5) })).toThrow();
  expect(() =>
    f.call('speakers.patch', { ...request, schoolYears: { value: 12.5, expectedRevision: 0.5 } }),
  ).toThrow();
  f.call('speakers.patch', request);
  undo();
  expect(get(id).data.fields).toMatchObject({ schoolYears: null, residenceYears: null });
  redo();
  f.reopen();
  expect(get(id).data.fields).toMatchObject({ schoolYears: 12.5, residenceYears: 0.5 });
});

it('retains an exact 1001 ms proof through replay and reopen without rounding shorter media up', () => {
  const { f, get, save, undo, redo } = setup();
  const asset = get(null).assets.find((a) => a.durationMs === 2000)!;
  const evidence = [{ assetId: asset.id, sha256: asset.sha256, startMs: 1, endMs: 1001 }];
  const duration = (seconds: number) => {
    f.db.prepare('UPDATE media SET duration=? WHERE id=?').run(seconds, f.media.id);
    return get(null).assets.find((a) => a.id === asset.id)?.durationMs;
  };
  expect(duration(1.00099)).toBe(1000);
  expect(() => save(null, { evidence })).toThrow();
  expect(duration(1.001)).toBe(1001);
  const id = save(null, { evidence });
  undo();
  redo();
  f.reopen();
  expect(get(id).data.evidence).toEqual(evidence);
});

it('preserves civil date precision across edit, undo, redo, and project reopen', () => {
  const { f, save, get, undo, redo } = setup();
  const original = { birthDate: '1987', consentDate: '2026-06' };
  const next = { birthDate: '1987-06', consentDate: '2026' };
  const id = save(null, { fields: original });
  save(id, { fields: next });
  undo();
  expect(get(id).data.fields).toMatchObject(original);
  redo();
  f.reopen();
  expect(get(id).data.fields).toMatchObject(next);
  expect(f.db.prepare('SELECT birth_date, consent_date FROM speakers WHERE id=?').get(id)).toEqual({
    birth_date: '1987-06',
    consent_date: '2026',
  });
  expect(get(id).data.fields).not.toHaveProperty('birthYear');
  save(id, { fields: { birthDate: null, consentDate: null } });
  f.reopen();
  expect(get(id).data.fields).toMatchObject({ birthDate: null, consentDate: null });
});

it('rejects malformed dates and future births without creating history', () => {
  const { f, save, get } = setup();
  const id = save(null);
  const before = get(id).data,
    frames = f.histories();
  for (const value of [
    '0000',
    '2020-00',
    '2020-13',
    '2020-2',
    '2021-02-29',
    '2020-02-30',
    '1987-06-01T00:00',
    '1987\0x',
  ]) {
    for (const key of ['birthDate', 'consentDate']) {
      expect(() => save(id, { fields: { [key]: value } })).toThrow();
    }
  }
  for (const value of ['9999', '9999-12', '9999-12-31']) {
    expect(() => save(id, { fields: { birthDate: value } })).toThrow();
    expect(() =>
      f.call('speakers.patch', {
        id,
        operationId: randomUUID(),
        birthDate: { value, expectedRevision: 0 },
      }),
    ).toThrow();
  }
  expect(get(id).data).toEqual(before);
  expect(f.histories()).toEqual(frames);
});

it('replays a previously valid birthday across midnight without permitting new future patches', () => {
  const { f, save, get, undo, redo } = setup();
  vi.setSystemTime(new Date(2025, 5, 2, 1));
  const id = save(null);
  const change = (value: string, expectedRevision: number) =>
    f.call('speakers.patch', {
      id,
      operationId: randomUUID(),
      birthDate: { value, expectedRevision },
    });
  change('2025-06-02', 0);
  vi.setSystemTime(new Date(2025, 5, 1, 23));
  expect(() => change('2025-06-03', 1)).toThrow();
  undo();
  expect(get(id).data.fields.birthDate).toBeNull();
  redo();
  expect(get(id).data.fields.birthDate).toBe('2025-06-02');
  f.reopen();
  expect(get(id).data.fields.birthDate).toBe('2025-06-02');
});
