// @vitest-environment node
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import { assetBytesHash } from './projectAssetFiles';
import type { ParticipantRow, ParticipantDetail } from './participantTypes';

function setup() {
  const f = fixture();
  const detail = (id: string | null) => f.call<ParticipantDetail>('participants.detail', { id });
  const directory = () => f.call<ParticipantRow[]>('participants.directory');
  const create = (name: string) =>
    f.call<{ id: string }>('speakers.create', { name, operationId: 'new-' + name }).id;
  return { f, detail, directory, create };
}

it('previews the next code without writing a reservation and projects ready originals without paths', () => {
  const { f, detail, create } = setup();
  expect(detail(null)).toMatchObject({
    nextCode: 'P001',
    data: { fields: {}, projectRoles: [] },
    assets: [{ label: 'audio.wav', durationMs: 2000 }],
  });
  expect(detail(null).assets[0]).not.toHaveProperty('relpath');
  expect(f.db.prepare('SELECT * FROM person_serials').all()).toEqual([]);
  create('A');
  expect(detail(null).nextCode).toBe('P002');
  f.reopen();
  expect(detail(null).nextCode).toBe('P002');
});

it.each(['restricted', 'confidential'])(
  'redacts %s identity, private profile and related material in both projections',
  (accessRights) => {
    const { f, detail, directory, create } = setup();
    const id = create('private-name');
    f.call('speakers.patch', {
      id,
      operationId: 'privacy',
      accessRights: { expectedRevision: 0, value: accessRights },
      pseudonym: { expectedRevision: 0, value: 'Alias' },
      phone: { expectedRevision: 0, value: 'private-phone' },
    });
    f.reopen();
    expect(directory()).toMatchObject([
      { id, name: null, pseudonym: 'Alias', restricted: true, roles: [] },
    ]);
    expect(detail(id)).toMatchObject({
      restricted: true,
      basis: '',
      referenced: true,
      roles: [],
      definitions: [],
      assets: [],
      materials: [],
      data: { projectRoles: [], fields: { pseudonym: 'Alias' } },
    });
    expect(JSON.stringify([directory(), detail(id)])).not.toMatch(/private-|audio\.wav/);
  },
);

it.each(['withdrawn', 'refused'])(
  'keeps %s consent editable locally and hides personal data from directory searches',
  (consentStatus) => {
    const { f, detail, directory, create } = setup();
    const id = create('private-name');
    f.call('speakers.patch', {
      id,
      operationId: 'consent',
      consentStatus: { expectedRevision: 0, value: consentStatus },
      phone: { expectedRevision: 0, value: 'private-phone' },
    });
    f.reopen();
    const { id: definitionId } = f.call<{ id: string }>('customFields.createDefinition', {
      targetType: 'manuscript',
      name: { und: 'Ref' },
      fieldType: 'ref',
      cardinality: 'one',
      targetTypes: ['speaker'],
    });
    expect(
      f.call('customFields.searchReferences', {
        definitionId,
        query: 'private-name',
        offset: 0,
        selected: [{ targetType: 'speaker', targetId: id }],
      }),
    ).toMatchObject({ entries: [], selected: [{ label: { und: 'P001' } }] });
    expect(
      f.call('customFields.searchReferences', { definitionId, query: 'P001', offset: 0 }),
    ).toMatchObject({ entries: [{ ref: { targetId: id } }] });
    expect(JSON.stringify(directory())).not.toContain('private-');
    expect(detail(id)).toMatchObject({
      restricted: false,
      data: { fields: { name: 'private-name', phone: 'private-phone', consentStatus } },
    });
  },
);

it('counts project and material roles separately while deduplicating the directory', () => {
  const { f, detail, directory, create } = setup();
  const id = create('A');
  f.call('speakers.patch', {
    id,
    operationId: 'add-role',
    projectRoles: { expectedRevision: 0, value: ['translator', 'speaker'] },
  });
  const assetId = detail(id).assets[0]!.id;
  const asset = f.call<{ asset: { metadata_revision: number; lifecycle_generation: number } }>(
    'assets.get',
    { assetId },
  ).asset;
  f.call('assets.patch', {
    assetId,
    assetExpectedRevision: asset.metadata_revision,
    assetExpectedGeneration: asset.lifecycle_generation,
    operationId: 'set-capture',
    patch: { capturePeriod: { startDate: { value: '2025-08', precision: 'month' } } },
  });
  f.db.prepare('INSERT INTO asset_people(owner_id,person_id) VALUES(?,?)').run(assetId, id);
  for (const role of ['translator', 'speaker'])
    f.db
      .prepare('INSERT INTO asset_roles(owner_id,person_id,role) VALUES(?,?,?)')
      .run(assetId, id, role);
  f.call('speakers.patch', {
    id,
    operationId: 'update-role',
    projectRoles: { expectedRevision: 1, value: ['translator'] },
  });
  f.reopen();
  expect(directory()).toMatchObject([
    {
      id,
      roles: [
        { id: 'speaker', materialOnly: true },
        { id: 'translator', materialOnly: false },
      ],
    },
  ]);
  expect(detail(id)).toMatchObject({
    referenced: true,
    data: { projectRoles: ['translator'] },
    materials: [
      { kind: 'audio', collectedOn: '2025-08', roles: [{ id: 'speaker' }, { id: 'translator' }] },
    ],
  });
  const { basis, data } = detail(id);
  f.call('participants.save', {
    id,
    operationId: 'clear-project-roles',
    basis,
    action: 'save',
    data: { ...data, projectRoles: [] },
  });
  f.reopen();
  expect(directory()).toMatchObject([
    {
      id,
      roles: [
        { id: 'speaker', materialOnly: true },
        { id: 'translator', materialOnly: true },
      ],
    },
  ]);
  expect(detail(id)).toMatchObject({
    data: { projectRoles: [] },
    materials: [{ roles: [{ id: 'speaker' }, { id: 'translator' }] }],
    referenced: true,
  });
  expect(() =>
    f.call('participants.save', {
      id,
      operationId: 'guard',
      basis: detail(id).basis,
      action: 'delete',
    }),
  ).toThrow('participant is referenced');
});

it('unions overlapping spoken intervals by media identity and excludes recipient time', () => {
  const { f, detail, create } = setup();
  const speakerId = create('A'),
    listenerId = create('B');
  const bytes = Buffer.from('fixture');
  writeFileSync(join(f.folder, 'two.wav'), bytes);
  const other = f.call<{ id: string }>('media.create', {
    relpath: 'two.wav',
    sha256: assetBytesHash(bytes),
    duration: 2,
  });
  f.db
    .prepare(
      'UPDATE manuscripts SET asset_id=(SELECT id FROM project_assets WHERE media_id=?) WHERE id=?',
    )
    .run(other.id, f.c.scope.slice(11));
  f.db.prepare('UPDATE units SET start_ms=500,end_ms=1500 WHERE id=?').run(f.b.unit.id);
  for (const { unit } of [f.a, f.b, f.c]) {
    f.call('speakers.assign', { unitIds: [unit.id], speakerId });
    f.call('speakers.assign', { unitIds: [unit.id], recipientIds: [listenerId], audience: null });
  }
  f.reopen();
  const speaker = detail(speakerId),
    listener = detail(listenerId);
  expect(speaker.durationMs).toBe(2500);
  expect(listener.durationMs).toBe(0);
  expect(speaker.materials).toHaveLength(3);
  expect(listener.materials).toHaveLength(3);
  for (const row of speaker.materials)
    expect(row).toMatchObject({
      kind: 'manuscript',
      spoken: 1,
      addressed: 0,
      durationMs: 1000,
      roles: [],
    });
  for (const row of listener.materials)
    expect(row).toMatchObject({
      kind: 'manuscript',
      spoken: 0,
      addressed: 1,
      durationMs: 0,
      roles: [],
    });
  expect(listener.referenced).toBe(true);
});

it('tracks the editable snapshot, original revision and language catalog in the save basis', () => {
  const { f, detail, create } = setup();
  const id = create('A');
  const before = detail(id);
  expect(before.referenced).toBe(false);
  f.db
    .prepare(
      "INSERT INTO person_languages(person_id,id,external_label,from_childhood) VALUES(?,'child','External',1)",
    )
    .run(id);
  const after = detail(id);
  expect(after.basis).not.toEqual(before.basis);
  expect(after.data.languages).toMatchObject([{ externalLabel: 'External', fromChildhood: true }]);
  expect(after.referenced).toBe(false);
  f.db
    .prepare('UPDATE project_assets SET metadata_revision=metadata_revision+1 WHERE id=?')
    .run(before.assets[0]!.id);
  const proof = detail(id);
  expect(proof.basis).not.toEqual(after.basis);
  f.db.prepare('UPDATE languages SET catalog_revision=catalog_revision+1').run();
  expect(detail(id).basis).not.toEqual(proof.basis);
});

it('classifies a linked audio source from its stored MIME after reopen', () => {
  const { f, create, detail } = setup();
  const id = create('A'),
    time = new Date().toISOString(),
    hash = assetBytesHash(Buffer.alloc(0));
  const path = 'sources/' + hash + '.wav';
  f.db
    .prepare("INSERT INTO project_source_files VALUES('src',?,'wav',?,0,'audio/wav','ready',?)")
    .run(hash, path, time);
  f.db
    .prepare(
      "INSERT INTO project_assets(id,source_file_id,display_name,created_at,updated_at) VALUES('src','src','Interview',?,?)",
    )
    .run(time, time);
  f.db.prepare("INSERT INTO asset_people(owner_id,person_id) VALUES ('src',?)").run(id);
  f.reopen();
  expect(detail(id).materials).toMatchObject([{ id: 'src', kind: 'audio' }]);
});

it('keeps custom roles in creation order even when role IDs and display names sort differently', () => {
  const { f, create, detail, directory } = setup();
  const id = create('A');
  f.db.prepare('INSERT INTO project_members(person_id) VALUES(?)').run(id);
  for (const key of ['z-last', 'a-first']) {
    f.db
      .prepare("INSERT INTO participant_terms(id,kind,label,name_key) VALUES (?,'role',?,?)")
      .run(key, key, key.toUpperCase());
    f.db.prepare('INSERT INTO project_roles(person_id,role) VALUES(?,?)').run(id, key);
  }
  f.reopen();
  expect(
    detail(id)
      .roles.filter((r) => r.builtin === 0)
      .map((r) => r.id),
  ).toEqual(['z-last', 'a-first']);
  expect(
    directory()[0]!
      .roles.sort((a, b) => a.ordinal! - b.ordinal!)
      .map((r) => r.id),
  ).toEqual(['z-last', 'a-first']);
});
