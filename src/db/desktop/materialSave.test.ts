import { it, expect } from 'vitest';
import { fixture } from './historyCoverage.fixture';
import type { MaterialEdit, MaterialOptions } from './materialTypes';
import type { MetadataSnapshot } from './metadataSnapshot';
import type { AssetSnapshot } from './projectAssets';
import { checkSerials } from './personSerials';
import { readState } from './participantWriteRows';

function setup() {
  const f = fixture(),
    id = f.a.scope.slice(11);
  const get = () => f.call<MetadataSnapshot>('manuscripts.metadata.get', { id });
  const options = () => f.call<MaterialOptions>('material.options', { kind: 'manuscript', id });
  const material: MaterialEdit = {
    people: [{ personId: 'new', roles: ['speaker', 'translator'] }],
    genres: ['genre'],
    keywords: [],
    newPeople: [{ draftId: 'new', pseudonym: 'A private pseudonym', fieldValues: {} }],
    newTerms: [{ draftId: 'genre', kind: 'genre', label: 'My genre' }],
    termRevisions: {},
  };
  const save = (patch: MaterialEdit) => {
    const { revision, objectLanguages, workingLanguages, lifecycleGeneration } = get();
    return f.call<MetadataSnapshot>('manuscripts.metadata.update', {
      id,
      expectedRevision: revision,
      expectedGeneration: lifecycleGeneration,
      operationId: 'material',
      patch: {
        title: 'Edited',
        objectLanguages,
        workingLanguages,
        newLanguages: [],
        material: patch,
      },
    });
  };
  return { f, get, options, save, material };
}
it('does not retarget an unrelated project revision when undoing a shared manuscript roster', () => {
  const { f, material, save } = setup();
  f.db.prepare('UPDATE project SET metadata_revision=metadata_revision+1').run();
  save(material);
  f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-material'));
  expect(() =>
    f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-stale-project')),
  ).toThrow(/stale/);
});
it('rolls back an invalid relation after issuing a draft number and rejects attempts to change consent', () => {
  const { f, material, save, get } = setup();
  const original = get(),
    serials = checkSerials(f.db),
    history = f.histories();
  expect(() => save({ ...material, keywords: ['genre'] })).toThrow();
  expect(() =>
    save({
      ...material,
      people: [{ ...material.people[0]!, consent: 'yes' }],
    } as unknown as MaterialEdit),
  ).toThrow();
  expect(checkSerials(f.db)).toEqual(serials);
  expect(f.histories()).toEqual(history);
  expect(get()).toEqual(original);
});
it('keeps manuscript and asset registrations independent and rejects a stale undo without moving either stack', () => {
  const { f, material, options, get } = setup();
  const assetId = options().source!.assetId;
  const read = () => f.call<AssetSnapshot>('assets.get', { assetId });
  const asset = read().asset;
  const saved = f.call<AssetSnapshot>('assets.patch', {
    assetId,
    assetExpectedRevision: asset.metadata_revision,
    assetExpectedGeneration: asset.lifecycle_generation,
    patch: { description: 'Field recording', material },
    operationId: 'save-source',
  });
  const person = saved.relations!.people[0]!;
  expect(options().source!.people).toEqual([person]);
  expect(get().relations!.people).toEqual([]);
  expect(readState(f.db, person.personId)!.data.projectRoles).toEqual([]);
  const frames = f.histories();
  expect(JSON.stringify(frames)).not.toContain('A private pseudonym');
  expect(f.state(f.a.scope).undo.at(-1)?.frameId).toBe(
    f.state(f.projectScope).undo.at(-1)?.frameId,
  );
  f.db
    .prepare('UPDATE participant_terms SET revision=revision+1 WHERE id=?')
    .run(saved.relations!.genres[0]!);
  expect(() => f.call('history.undo', f.request(f.projectScope, 'undo', 'stale'))).toThrow(/stale/);
  expect(f.histories()).toEqual(frames);
  expect(read()).toEqual(saved);
  f.reopen();
  expect(options().source!.people).toEqual([person]);
});

it.each(['jyt', 'jym', 'backup'] as const)(
  'restores the roster and term IDs in %s without changing the existing identity',
  async (format) => {
    const { f, material, save } = setup();
    const { tempFolder } = await import('./historyCoverage.fixture');
    const { exportDesktopJyt, importDesktopJyt, exportDesktopJym, importDesktopJym } =
      await import('./projectExchange');
    const { openDesktopSession, closeDesktopSession } = await import('./projectSession');
    const { callDesktopSession } = await import('./desktopCall');
    const { id, relations } = save(material);
    const folder = tempFolder('roster-restore-');
    if (format === 'jyt') importDesktopJyt(folder, exportDesktopJyt(f.db));
    else
      importDesktopJym(
        folder,
        exportDesktopJym(f.db, f.folder, format === 'backup' ? 'backup' : 'exchange'),
      );
    const open = () => openDesktopSession(folder, [folder]).sessionId;
    closeDesktopSession(open());
    const session = open();
    expect(callDesktopSession(session, 'manuscripts.metadata.get', { id })).toMatchObject({
      relations,
    });
    const personId = relations!.people[0]!.personId;
    expect(callDesktopSession(session, 'participants.detail', { id: personId })).toMatchObject({
      data: { fields: { pseudonym: 'A private pseudonym' }, projectRoles: [] },
    });
    closeDesktopSession(session);
  },
);

it('only copies explicit timeline selections and never changes segment assignments', () => {
  const { f, get, options, save } = setup();
  const person = (operationId: string) =>
    f.call<{ id: string }>('speakers.create', { name: 'Same', operationId }).id;
  const speakerId = person('speaker'),
    recipient = person('recipient'),
    unitIds = [f.a.unit.id];
  f.call('speakers.assign', { unitIds, speakerId });
  f.call('speakers.assign', { unitIds, recipientIds: [recipient], audience: null });
  const timeline = options().timeline;
  expect(timeline).toHaveLength(2);
  expect(timeline).toEqual(
    expect.arrayContaining([
      { personId: speakerId, roles: ['speaker'] },
      { personId: recipient, roles: [] },
    ]),
  );
  expect(get().relations!.people).toEqual([]);
  const selected = timeline.filter((p) => p.personId === recipient);
  save({
    people: selected,
    genres: [],
    keywords: [],
    newPeople: [],
    newTerms: [],
    termRevisions: {},
  });
  f.reopen();
  expect(get().relations!.people).toEqual(selected);
  expect(f.call('units.get', { id: unitIds[0] })).toMatchObject({
    speakerId,
    recipientIds: [recipient],
  });
});
