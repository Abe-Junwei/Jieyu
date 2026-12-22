import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { createDefinition } from './customFields';
import type { Speaker } from './speakers';
import { languageDetails } from './personCatalog';
import { callDesktopSession } from './desktopCall';

function directory() {
  const f = fixture();
  const list = () => f.call<Speaker[]>('speakers.list');
  const create = (name: string | null, operationId: string, code?: string) =>
    f.call<Speaker>('speakers.create', {
      name,
      operationId,
      ...(code !== undefined ? { code } : {}),
    });
  const move = (direction: 'undo' | 'redo', operationId: string) =>
    f.call('history.' + direction, f.request(f.projectScope, direction, operationId));
  return { f, list, create, move };
}
const language = 'synthetic-fixture-language';
const set = <T>(value: T, expectedRevision = 0) => ({ value, expectedRevision });

it('preserves anonymous IDs and language details through interleaved profile edits, undo, redo and session reopen', () => {
  const { f, list, create, move } = directory();
  const person = create(null, 'anonymous');
  expect(person).toMatchObject({ name: 'P001', code: 'P001', profileRevision: 0 });
  const id = person.id;
  const edit = {
    id,
    operationId: 'profile',
    code: set('Ｐ００３'),
    projectRoles: set(['translator', 'speaker']),
    catalogLanguages: set([language]),
    birthDate: set('2000-02-29'),
    origin: set('Village'),
    education: set('other'),
    educationOther: set('Community school'),
  };
  f.call('speakers.patch', edit);
  const details = languageDetails(f.db, id);
  expect(details).toHaveLength(1);
  const another = create('Other', 'second');
  expect(another.code).toBe('P002');
  f.call('speakers.patch', { id, operationId: 'identified', name: set('A') });
  f.call('speakers.patch', {
    id,
    operationId: 'clear',
    projectRoles: set([], 2),
    catalogLanguages: set(null, 2),
  });
  const current = () => list().find((p) => p.id === id);
  expect(current()).toMatchObject({ name: 'A', projectRoles: [], catalogLanguages: null });
  for (let index = 0; index < 5; index++) {
    move('undo', 'undo' + index);
    if (index === 0) expect(languageDetails(f.db, id)).toEqual(details);
  }
  expect(list()).toEqual([]);
  for (let index = 0; index < 5; index++) {
    move('redo', 'redo' + index);
    if (index === 1) {
      expect(current()).toMatchObject({
        code: 'Ｐ００３',
        projectRoles: ['speaker', 'translator'],
        origin: 'Village',
      });
      expect(languageDetails(f.db, id)).toEqual(details);
    }
  }
  f.reopen();
  expect(current()).toMatchObject({
    name: 'A',
    code: 'Ｐ００３',
    projectRoles: [],
    catalogLanguages: null,
    birthDate: '2000-02-29',
    education: 'other',
    educationOther: 'Community school',
  });
  const state = f.histories();
  expect(f.call('speakers.patch', edit)).toMatchObject({ name: 'A', projectRoles: [] });
  expect(f.histories()).toEqual(state);
  expect(create('Next', 'next').code).toBe('P004');
});
it('prevents conflicting numbers, stale membership, legacy payloads and partial changes', () => {
  const { f, list, create } = directory();
  expect(() => callDesktopSession(f.sessionId, 'speakers.create', { name: 'No key' })).toThrow(
    /operationId/,
  );
  const { id } = create('A', 'original');
  const before = list();
  const state = f.histories();
  expect(() => create('B', 'duplicate', ' ｐ００１ ')).toThrow();
  for (const invalid of [
    { role: set('speaker') },
    { languageIds: set([language]) },
    { consentStatus: set('restricted') },
    { catalogLanguages: set(['missing']) },
    { projectRoles: set(['speaker'], 1) },
    { birthDate: set('2001-02-29') },
    { education: set('Master degree') },
    { education: set('master'), educationOther: set('Unexpected') },
    { educationOther: set('Unexpected') },
  ]) {
    expect(() =>
      f.call('speakers.patch', { id, operationId: 'invalid', code: set('P002'), ...invalid }),
    ).toThrow();
  }
  expect(f.histories()).toEqual(state);
  expect(list()).toEqual(before);
  expect(create('B', 'duplicate').code).toBe('P002');
});
it('rejects silent relation or delivery loss and stale role undo without moving history', () => {
  const { f, list, create, move } = directory();
  const { id } = create('A', 'original');
  const before = list(),
    state = f.histories();
  const edit = {
    id,
    operationId: 'profile',
    projectRoles: set(['translator', 'speaker']),
    catalogLanguages: set([language]),
  };
  for (const table of ['project_roles', 'person_languages', 'diagnostic_deliveries']) {
    f.db.exec(`CREATE TEMP TRIGGER skip BEFORE INSERT ON ${table} BEGIN SELECT RAISE(IGNORE);END`);
    expect(() => f.call('speakers.patch', edit)).toThrow(/readback/);
    f.db.exec('DROP TRIGGER skip');
    expect(list()).toEqual(before);
    expect(f.histories()).toEqual(state);
    expect(f.db.prepare('SELECT * FROM project_members').all()).toEqual([]);
  }
  f.call('speakers.patch', edit);
  f.db.exec("UPDATE participant_terms SET revision=revision+1 WHERE id='speaker'");
  const changed = f.histories();
  expect(() => move('undo', 'stale')).toThrow('stale');
  expect(f.histories()).toEqual(changed);
  f.reopen();
  expect(list()).toMatchObject([
    { id, projectRoles: ['speaker', 'translator'], catalogLanguages: [language] },
  ]);
});
it('does not expose a restricted name in list, picker, create replay, inspection or delivery', () => {
  const { f, list, create } = directory();
  const { id } = create('Private name', 'original');
  const patch = {
    id,
    operationId: 'protect',
    accessRights: set('confidential'),
    phone: set('secret phone'),
    pseudonym: set('Alias'),
  };
  f.call('speakers.patch', patch);
  const definitionId = createDefinition(f.db, {
    targetType: 'project',
    targetTypes: ['speaker'],
    fieldType: 'ref',
    cardinality: 'one',
    name: { en: 'Participant' },
  }).id;
  f.reopen();
  const read = () =>
    f.call('customFields.searchReferences', { definitionId, query: 'Private name', offset: 0 });
  expect(read()).toMatchObject({ entries: [] });
  const receipt = f.db
    .prepare("SELECT result_json FROM edit_receipts WHERE operation_id='original'")
    .get();
  expect(receipt).toEqual({ result_json: JSON.stringify({ id }) });
  const inspection = f.call<{ result: Speaker }>('units.inspectEdit', {
    kind: 'speakerCreate',
    operationId: 'original',
    payload: { name: 'Private name' },
  });
  for (const row of [
    list()[0],
    create('Private name', 'original'),
    inspection.result,
    f.call('speakers.patch', patch),
    f.call('speakers.redeliver', { operationId: 'protect' }),
  ]) {
    expect(row).toMatchObject({ name: 'Alias', phone: null });
    expect(JSON.stringify(row)).not.toContain('Private name');
  }
});

it('invalidates pre-withdrawal approvals even when a profile is restored with the same identity', () => {
  const { f, create, move, list } = directory();
  const { id } = create('A', 'p');
  const edit = { id, operationId: 'roles', projectRoles: set(['speaker']) };
  for (let round = 1; round <= 2; round++) {
    move('undo', 'remove' + round);
    move('redo', 'restore' + round);
    expect(() => f.call('speakers.patch', edit)).toThrow(/conflict/);
    expect(list()[0]).toMatchObject({ id, profileRevision: round, projectRoles: null });
  }
  f.reopen();
  expect(list()[0]).toMatchObject({ id, profileRevision: 2, projectRoles: null });
});

it('keeps manual manuscript members after their last reference is removed and isolates other manuscripts', () => {
  const { f, create } = directory();
  const manual = create('Manual', 'manual').id;
  const recipient = create('Recipient', 'recipient').id;
  const manuscriptId = f.a.scope.slice('manuscript/'.length);
  const roster = () =>
    f
      .call<Speaker[]>('speakers.list', { manuscriptId })
      .filter((s) => s.manuscriptLastUsed !== undefined);
  f.db
    .prepare('INSERT INTO manuscript_people(owner_id,person_id) VALUES (?,?)')
    .run(manuscriptId, manual);
  f.call('speakers.assign', { unitIds: [f.b.unit.id], speakerId: recipient });
  expect(roster()).toMatchObject([{ id: manual, manuscriptLastUsed: '' }]);
  const unitIds = [f.a.unit.id];
  f.call('speakers.assign', { unitIds, speakerId: manual });
  f.call('speakers.assign', { unitIds, recipientIds: [recipient], audience: null });
  expect(roster().map((s) => s.id)).toEqual([manual, recipient]);
  expect(roster().every((s) => Boolean(s.manuscriptLastUsed))).toBe(true);
  f.call('speakers.clear', { unitIds });
  f.call('speakers.assign', { unitIds, recipientIds: [], audience: null });
  f.reopen();
  expect(roster()).toMatchObject([{ id: manual, manuscriptLastUsed: '' }]);
});

it('includes an alias search key for real names only under explicit open access and granted consent', () => {
  const { f, create, list } = directory();
  const manuscriptId = f.a.scope.slice('manuscript/'.length);
  for (const [access, consent] of [
    ['open', 'granted'],
    ['open', 'withdrawn'],
    ['restricted', 'granted'],
    ['confidential', 'granted'],
    ['open', null],
    [null, 'granted'],
  ] as const) {
    const key = String(access) + '-' + String(consent);
    const id = create('Private ' + key, key).id;
    f.call('speakers.patch', {
      id,
      operationId: 'patch-' + key,
      pseudonym: set('Alias'),
      ...(access !== null ? { accessRights: set(access) } : {}),
      ...(consent !== null ? { consentStatus: set(consent) } : {}),
    });
    const candidate = f.call<Speaker[]>('speakers.list', { manuscriptId }).find((s) => s.id === id);
    expect(candidate?.name).toBe('Alias');
    if (access === 'open' && consent === 'granted')
      expect(candidate?.searchName).toBe('Private ' + key);
    else expect(JSON.stringify(candidate)).not.toContain('Private');
  }
  expect(JSON.stringify(list())).not.toContain('Private');
});

it.each(['restricted', 'confidential'])(
  'refuses new field edits to a %s profile without blocking receipts or undo',
  (accessRights) => {
    const { f, create, move } = directory();
    const { id } = create('Original', 'create');
    const protect = { id, operationId: 'protect', accessRights: set(accessRights) };
    f.call('speakers.patch', protect);
    const stored = () => f.db.prepare('SELECT * FROM speakers WHERE id=?').get(id);
    const original = stored();
    const history = f.histories();
    expect(() =>
      f.call('speakers.patch', {
        id,
        operationId: 'overwrite',
        name: set('Overwrite'),
        accessRights: set('open', 1),
      }),
    ).toThrow('participant is restricted');
    expect(f.call('speakers.patch', protect)).toMatchObject({ profileRevision: 1 });
    expect(stored()).toEqual(original);
    expect(f.histories()).toEqual(history);
    move('undo', 'undo-protect');
    expect(stored()).toMatchObject({ name: 'Original', access_rights: null });
    move('redo', 'redo-protect');
    const replayed = stored();
    expect(replayed).toMatchObject({ name: 'Original', access_rights: accessRights });
    f.reopen();
    expect(stored()).toEqual(replayed);
  },
);
