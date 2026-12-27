import { expect, it } from 'vitest';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { createDesktopClient } from './client';
import { callDesktopSession } from './desktopCall';
import { formalRows, InvalidReadScope } from './formalRead';
import { fixture, tempFolder } from './historyCoverage.fixture';
import { closeDesktopSession, openDesktopSession } from './projectSession';
import { withReadOnlyProject } from './readOnlyProject';
import type { Speaker } from './speakers';

it('matches active desktop manuscripts, layers and ordered effective text after closing and reopening', async () => {
  const folder = tempFolder('formal-');
  const open = () => openDesktopSession(folder, [folder]).sessionId;
  let session = open();
  const client = createDesktopClient({
    desktopCall: async (id, method, args) => callDesktopSession(id, method, args),
  });
  const title = { und: ' 原文 Same title ' };
  const { id: manuscriptId } = await client.createManuscript(session, { title });
  const other = await client.createManuscript(session, { title });
  const deleted = await client.createManuscript(session, { title });
  await client.deleteManuscript(session, deleted.id, deleted.lifecycleGeneration);
  const { id: layerId } = callDesktopFixture(session, 'layers.create', {
    manuscriptId,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const create = (text: string) =>
    client.createUnit(session, { layerId, startMs: null, endMs: null, text });
  const first = await create('first');
  const second = await create('second');
  await client.putTextDraft(session, {
    ...(await client.prepareTextEdit(session, first.id, layerId)),
    unitId: first.id,
    textLayerId: layerId,
    rawInput: 'private-draft',
  });
  closeDesktopSession(session);
  session = open();
  const manuscripts = await client.listManuscripts(session);
  const layers = await client.listLayers(session, manuscriptId);
  const units = await client.listUnits(session, layerId);
  expect(units[0]?.draftText).toBe('private-draft');
  closeDesktopSession(session);
  withReadOnlyProject(folder, (db) => {
    const documents = formalRows(db, { command: 'manuscripts.list' });
    expect(documents).toEqual(manuscripts.map(({ id, title }) => ({ id, title })));
    expect(documents).toHaveLength(2);
    expect(formalRows(db, { command: 'layers.list', manuscriptId })).toEqual(
      layers.map(({ id, manuscriptId, name }) => ({ id, manuscriptId, name })),
    );
    const page = formalRows(db, { command: 'units.list', manuscriptId, layerId });
    expect(page).toEqual(
      units.map(({ id, text, speakerId, startMs, endMs }) => ({
        id,
        text,
        manuscriptId,
        layerId,
        speakerId,
        startMs,
        endMs,
      })),
    );
    expect(page).toMatchObject([
      { id: first.id, text: 'first', startMs: null },
      { id: second.id, text: 'second', endMs: null },
    ]);
    expect(JSON.stringify(page)).not.toContain('private-draft');
    expect(() =>
      formalRows(db, { command: 'units.list', manuscriptId: other.id, layerId }),
    ).toThrow(InvalidReadScope);
    expect(() => formalRows(db, { command: 'layers.list', manuscriptId: deleted.id })).toThrow(
      InvalidReadScope,
    );
    expect(() => formalRows(db, { command: 'speakers.list', manuscriptId: deleted.id })).toThrow(
      InvalidReadScope,
    );
  });
});

it('keeps manually listed members, masks identities and excludes unassigned people from a manuscript', () => {
  const f = fixture();
  const manuscriptId = f.a.scope.slice('manuscript/'.length);
  const create = (operationId: string, name: string) =>
    f.call<Speaker>('speakers.create', { operationId, name });
  const manual = create('manual', 'private-name');
  const same = create('same', 'Alias');
  const outside = create('other', 'outside');
  f.call('speakers.patch', {
    operationId: 'protect',
    id: manual.id,
    accessRights: { value: 'confidential', expectedRevision: 0 },
    pseudonym: { value: 'Alias', expectedRevision: 0 },
    phone: { value: 'private-phone', expectedRevision: 0 },
  });
  f.db
    .prepare('INSERT INTO manuscript_people(owner_id,person_id) VALUES (?,?)')
    .run(manuscriptId, manual.id);
  f.call('speakers.assign', { unitIds: [f.a.unit.id], speakerId: same.id });
  f.call('speakers.assign', { unitIds: [f.b.unit.id], speakerId: outside.id });
  f.reopen();
  const directory = f.call<Speaker[]>('speakers.list');
  const roster = f
    .call<Speaker[]>('speakers.list', { manuscriptId })
    .filter((p) => p.manuscriptLastUsed !== undefined);
  expect(roster.find((p) => p.id === manual.id)?.manuscriptLastUsed).toBe('');
  closeDesktopSession(f.sessionId);
  withReadOnlyProject(f.folder, (db) => {
    const pick = ({ id, code, name }: Speaker) => ({ id, code, name });
    const people = formalRows(db, { command: 'speakers.list' });
    expect(people).toEqual(directory.map(pick));
    expect(JSON.stringify(people)).not.toContain('private-');
    const members = formalRows(db, { command: 'speakers.list', manuscriptId });
    expect(members).toEqual(roster.map(pick));
    expect(members).toHaveLength(2);
    expect(members).toMatchObject([{ name: 'Alias' }, { name: 'Alias' }]);
    expect(
      formalRows(db, { command: 'units.list', manuscriptId, layerId: f.a.unit.layerId }),
    ).toMatchObject([{ speakerId: same.id, startMs: 0, endMs: 1000 }]);
  });
});

it('rejects absent, excessive or unsafe scope fields without widening the query', () => {
  const f = fixture();
  for (const scope of [
    { command: 'units.list' },
    { command: 'layers.list' },
    { command: 'speakers.list', manuscriptId: '' },
    { command: 'speakers.list', layerId: 'a' },
    { command: 'manuscripts.list', manuscriptId: 'a' },
    { command: 'manuscripts.list', includeDeleted: true },
    { command: 'speakers.create' },
  ]) {
    expect(() => formalRows(f.db, scope as Parameters<typeof formalRows>[1])).toThrow(
      InvalidReadScope,
    );
  }
});

it('retains the original layer identity for linked text and rejects cross-manuscript hosts', () => {
  const f = fixture();
  const manuscriptId = f.a.scope.slice('manuscript/'.length);
  const { id: layerId } = f.call<{ id: string }>('layers.create', {
    manuscriptId,
    key: 'tr',
    name: { und: 'Translation' },
    tierType: 'symbolic-association',
    contentType: 'translation',
    hosts: [{ hostLayerId: f.a.unit.layerId }],
  });
  const query = () => formalRows(f.db, { command: 'units.list', manuscriptId, layerId });
  expect(query()).toMatchObject([{ id: f.a.unit.id, layerId: f.a.unit.layerId, text: '' }]);
  // Corrupt the disposable fixture to exercise the read guard independently of the write trigger.
  f.db.exec('PRAGMA foreign_keys=OFF; DROP TRIGGER layer_links_validate_update');
  f.db
    .prepare('UPDATE layer_links SET host_layer_id=? WHERE layer_id=?')
    .run(f.b.unit.layerId, layerId);
  expect(query).toThrow(InvalidReadScope);
});
