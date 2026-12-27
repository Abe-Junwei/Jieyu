import { expect, it } from 'vitest';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { createDesktopClient } from './client';
import { callDesktopSession } from './desktopCall';
import { tempFolder } from './historyCoverage.fixture';
import type { Speaker } from './speakers';
import { closeDesktopSession, openDesktopSession } from './projectSession';

// Desktop reference outcomes for P0. The transport stays in-process and grants no CLI access.

// A manuscript scope decorates the whole directory. Only rows with a roster marker
// belong to that manuscript, including manual entries whose marker is the empty string.
function assigned(session: string, manuscriptId: string) {
  const rows = callDesktopSession(session, 'speakers.list', { manuscriptId }) as Speaker[];
  return rows.filter((person) => person.manuscriptLastUsed !== undefined);
}

function project() {
  const folder = tempFolder('jieyu-agent-parity-');
  const open = () => openDesktopSession(folder, [folder]).sessionId;
  let session = open();
  let operationId = '';
  const client = createDesktopClient({
    desktopCall: async (id, method, args) => {
      if (method === 'speakers.create') operationId = (args as { operationId: string }).operationId;
      return callDesktopSession(id, method, args);
    },
  });
  const title = { und: ' 同名 · Same title ' };
  const manuscript = () => client.createManuscript(session, { title });
  async function sample(text: string) {
    const { id: manuscriptId } = await manuscript();
    const { id: layerId } = callDesktopFixture(session, 'layers.create', {
      manuscriptId,
      key: 'tx',
      name: { und: 'Text' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    }) as { id: string };
    const unit = await client.createUnit(session, { layerId, startMs: null, endMs: null, text });
    return { manuscriptId, layerId, unit };
  }
  return {
    client,
    title,
    manuscript,
    sample,
    get session() {
      return session;
    },
    get operationId() {
      return operationId;
    },
    reopen() {
      closeDesktopSession(session);
      session = open();
      return session;
    },
  };
}

it('manuscripts.list preserves distinct IDs and mixed-script title text apart from deleted rows', async () => {
  const p = project();
  const a = await p.manuscript();
  const b = await p.manuscript();
  // ADR-0178 preserves original text in a single und key, with no locale fallback.
  expect(() =>
    callDesktopSession(p.session, 'manuscripts.create', {
      title: { und: '同名', en: 'Same title' },
    }),
  ).toThrow('field en is not supported');
  const deleted = await p.manuscript();
  await p.client.deleteManuscript(p.session, deleted.id, deleted.lifecycleGeneration);
  const session = p.reopen();
  const rows = await p.client.listManuscripts(session);
  expect(rows.map(({ id }) => id).sort()).toEqual([a.id, b.id].sort());
  for (const { id, title } of rows) {
    expect(title).toEqual(p.title);
    expect(await p.client.getManuscriptMetadata(session, id)).toMatchObject({ id, title });
  }
  expect(await p.client.listDeletedManuscripts(session)).toMatchObject([{ id: deleted.id }]);
  await expect(p.client.getManuscriptMetadata(session, deleted.id)).rejects.toThrow();
});

it('units.list preserves untimed order, separates drafts and rejects stale sessions', async () => {
  const p = project();
  const { manuscriptId, layerId, unit } = await p.sample('first');
  const second = await p.client.createUnit(p.session, {
    layerId,
    startMs: null,
    endMs: null,
    text: 'second',
  });
  const other = await p.sample('outside');
  const old = p.session;
  const basis = await p.client.prepareTextEdit(old, unit.id, layerId);
  await p.client.putTextDraft(old, {
    ...basis,
    unitId: unit.id,
    textLayerId: layerId,
    rawInput: 'draft',
  });
  const session = p.reopen();
  await expect(p.client.listUnits(old, layerId)).rejects.toThrow();
  expect(await p.client.listLayers(session, manuscriptId)).toMatchObject([{ id: layerId }]);
  expect(await p.client.listUnits(session, layerId)).toMatchObject([
    { id: unit.id, text: 'first', draftText: 'draft', startMs: null, endMs: null },
    { id: second.id, text: 'second', startMs: null, endMs: null },
  ]);
  expect(await p.client.getUnit(session, unit.id)).toMatchObject({ text: 'first' });
  expect(await p.client.readTextLanguages(session, unit.id, layerId)).toMatchObject({
    basis: { baseBody: 'first' },
    ranges: [],
  });
  expect(await p.client.readTextDraft(session, unit.id, layerId)).toMatchObject({
    rawInput: 'draft',
  });
  await expect(p.client.readTextLanguages(session, unit.id, other.layerId)).rejects.toThrow();
});

it('speakers.list separates same-name identities and manuscript assignments', async () => {
  const p = project();
  const a = await p.sample('A');
  const b = await p.sample('B');
  const first = await p.client.createSpeaker(p.session, { name: 'Same' });
  const second = await p.client.createSpeaker(p.session, { name: 'Same' });
  expect(first.code).not.toBe(second.code);
  callDesktopFixture(p.session, 'speakers.assign', { speakerId: first.id, unitIds: [a.unit.id] });
  const session = p.reopen();
  const rows = await p.client.listSpeakers(session);
  expect(rows.map(({ id }) => id).sort()).toEqual([first.id, second.id].sort());
  expect(assigned(session, a.manuscriptId)).toMatchObject([{ id: first.id }]);
  expect(assigned(session, b.manuscriptId)).toEqual([]);
  expect(await p.client.participantDetail(session, first.id)).toMatchObject({
    id: first.id,
    referenced: true,
  });
  expect(await p.client.participantDetail(session, second.id)).toMatchObject({
    id: second.id,
    referenced: false,
  });
});

it('speakers.create commits one unassigned person with a verifiable receipt', async () => {
  const p = project();
  const { manuscriptId, unit } = await p.sample('unassigned');
  const name = 'Synthetic';
  const { id, code } = await p.client.createSpeaker(p.session, { name });
  const operationId = p.operationId;
  expect(operationId).toBeTruthy();
  expect(code).toBeTruthy();
  const session = p.reopen();
  const receipt = (value: string) =>
    callDesktopSession(session, 'units.inspectEdit', {
      operationId,
      kind: 'speakerCreate',
      payload: { name: value },
    });
  expect(receipt(name)).toMatchObject({ status: 'committed', result: { id } });
  expect(receipt('changed')).toEqual({ status: 'conflict' });
  expect(callDesktopSession(session, 'speakers.create', { operationId, name })).toMatchObject({
    id,
    code,
  });
  expect(await p.client.listSpeakers(session)).toMatchObject([{ id, name, code }]);
  expect(await p.client.participantDetail(session, id)).toMatchObject({ id, referenced: false });
  expect(assigned(session, manuscriptId)).toEqual([]);
  expect(await p.client.getUnit(session, unit.id)).toMatchObject({ speakerId: null });
});

it('speakers.list and participants.detail mask confidential identity after reopening', async () => {
  const p = project();
  const { id } = await p.client.createSpeaker(p.session, { name: 'private-sentinel' });
  await p.client.patchSpeaker(p.session, {
    id,
    operationId: 'protect',
    accessRights: { value: 'confidential', expectedRevision: 0 },
    phone: { value: 'phone-sentinel', expectedRevision: 0 },
    pseudonym: { value: 'Alias', expectedRevision: 0 },
  });
  const session = p.reopen();
  const list = await p.client.listSpeakers(session);
  const detail = await p.client.participantDetail(session, id);
  expect(list).toMatchObject([{ id, name: 'Alias', phone: null }]);
  expect(detail).toMatchObject({ id, restricted: true });
  expect(JSON.stringify({ list, detail })).not.toContain('-sentinel');
});

it('compares the active participant form contract with the P2 minimal directory result', async () => {
  const p = project();
  const { basis, data } = await p.client.participantDetail(p.session, null);
  const name = 'Directory only';
  const { id } = await p.client.saveParticipant(p.session, {
    id: null,
    action: 'save',
    operationId: 'form',
    basis,
    data: { ...data, fields: { name } },
  });
  const session = p.reopen();
  const people = await p.client.participantDirectory(session);
  const directory = await p.client.listSpeakers(session);
  expect(people).toMatchObject([{ id, name, roles: [] }]);
  expect(directory).toMatchObject([{ id, name, code: people[0]!.code }]);
  expect(await p.client.participantDetail(session, id)).toMatchObject({ id, referenced: false });
});
