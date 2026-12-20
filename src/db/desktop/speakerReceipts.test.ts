import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { callDesktopSession } from './desktopCall';
import { useDiagnosticStore as setDiagnosticStore } from './diagnosticDelivery';
import { fixture, tempFolder } from './historyCoverage.fixture';
import { readSpeakerAssignmentBasis } from './speakerAssign';
import type { Speaker } from './speakers';
import { createDirectorySpeaker } from './speakerHistory';

afterEach(() => setDiagnosticStore(null));

function setup() {
  setDiagnosticStore(null);
  const f = fixture();
  const call = (method: string, args: object) => callDesktopSession(f.sessionId, method, args);
  const { id } = call('speakers.create', {
    operationId: globalThis.crypto.randomUUID(),
    name: 'Before',
  }) as Speaker;
  const operationId = 'shared';
  const patch = { operationId, id, name: { expectedRevision: 0, value: 'After' } };
  const create = { operationId, name: 'Other' };
  const inspect = () =>
    call('units.inspectEdit', {
      operationId,
      kind: 'speakerCreate',
      payload: { name: create.name },
    });
  const speaker = () => f.call<Speaker[]>('speakers.list').find((person) => person.id === id);
  const records = () => ({
    edits: f.db.prepare('SELECT * FROM edit_receipts WHERE operation_id=?').all(operationId),
    deliveries: f.db
      .prepare('SELECT * FROM diagnostic_deliveries WHERE operation_id=?')
      .all(operationId),
    speakers: f.call('speakers.list'),
  });
  return { f, call, id, operationId, patch, create, inspect, speaker, records };
}

it.each(['pending', 'confirmed'])(
  'protects a %s speaker patch from other edits and history commands',
  (status) => {
    const { f, call, id, operationId, patch, create, inspect, speaker, records } = setup();
    const file = join(tempFolder('speaker-receipts-'), 'diagnostics.sqlite');
    if (status === 'confirmed') setDiagnosticStore(file);
    expect(call('speakers.patch', patch)).toMatchObject({
      delivery: status,
      revisions: { name: 1 },
    });
    const before = records(),
      history = f.histories();
    expect(inspect()).toEqual({ status: 'conflict' });
    expect(() => call('speakers.create', create)).toThrow('operation id conflict');
    // Direct domain calls must reject the id even without the session preflight.
    expect(() => createDirectorySpeaker(f.db, f.sessionId, create)).toThrow(
      'operation id conflict',
    );
    const intent = { speakerId: id, unitIds: [f.a.unit.id] };
    expect(() =>
      call('speakers.assign', {
        ...intent,
        operationId,
        assignmentBasis: readSpeakerAssignmentBasis(f.db, intent),
      }),
    ).toThrow('operation id conflict');
    expect(() => call('history.undo', f.request(f.projectScope, 'undo', operationId))).toThrow(
      'operation id conflict',
    );
    expect(f.call('units.get', { id: f.a.unit.id })).toMatchObject({ speakerId: null });
    expect(records()).toEqual(before);
    expect(f.histories()).toEqual(history);
    f.reopen();
    expect(records()).toEqual(before);
    expect(() => call('speakers.create', create)).toThrow('operation id conflict');
    setDiagnosticStore(file);
    expect(call('speakers.redeliver', { operationId })).toMatchObject({
      delivery: 'confirmed',
      name: 'After',
    });
    expect(call('speakers.patch', patch)).toMatchObject({
      delivery: 'confirmed',
      revisions: { name: 1 },
    });
    expect(() =>
      call('speakers.patch', { ...patch, id, gender: { expectedRevision: 0, value: 'X' } }),
    ).toThrow('diagnostic delivery conflict');
    expect(speaker()).toMatchObject({ id, name: 'After', revisions: { name: 1 } });
    expect(records().deliveries).toHaveLength(1);
    expect(records().edits).toEqual([]);
  },
);

it('rejects an edit receipt id before a patch, unchanged patch or redelivery, also after reopen', () => {
  const { f, call, operationId, patch, create, inspect, speaker, records } = setup();
  const file = join(tempFolder('speaker-receipts-'), 'diagnostics.sqlite');
  setDiagnosticStore(file);
  const created = call('speakers.create', create);
  const before = records(),
    history = f.histories();
  expect(() => call('speakers.patch', patch)).toThrow('operation id conflict');
  expect(() =>
    call('speakers.patch', { ...patch, name: { expectedRevision: 0, value: 'Before' } }),
  ).toThrow('operation id conflict');
  expect(() => call('speakers.redeliver', { operationId })).toThrow('operation id conflict');
  expect(f.histories()).toEqual(history);
  expect(records()).toEqual(before);
  f.reopen();
  expect(() => call('speakers.patch', patch)).toThrow('operation id conflict');
  expect(inspect()).toEqual({ status: 'committed', result: created });
  expect(call('speakers.create', create)).toEqual(created);
  expect(speaker()).toMatchObject({ name: 'Before', revisions: { name: 0 } });
  expect(records()).toEqual(before);
  expect(existsSync(file)).toBe(false);
});

it('refuses both replay paths for a legacy duplicate without changing either record', () => {
  const { f, call, operationId, patch, create, inspect, records } = setup();
  call('speakers.patch', patch);
  call('speakers.create', { ...create, operationId: 'legacy' });
  f.db
    .prepare("UPDATE edit_receipts SET operation_id=? WHERE operation_id='legacy'")
    .run(operationId);
  const before = records();
  f.reopen();
  const file = join(tempFolder('speaker-receipts-'), 'diagnostics.sqlite');
  setDiagnosticStore(file);
  expect(inspect()).toEqual({ status: 'conflict' });
  expect(() => call('speakers.create', create)).toThrow('operation id conflict');
  expect(() => call('speakers.patch', patch)).toThrow('operation id conflict');
  expect(() => call('speakers.redeliver', { operationId })).toThrow('operation id conflict');
  expect(records()).toEqual(before);
  expect(existsSync(file)).toBe(false);
  call('speakers.patch', {
    ...patch,
    operationId: 'new',
    name: { expectedRevision: 1, value: 'Next' },
  });
  f.call('history.undo', f.request(f.projectScope, 'undo', 'undo'));
  expect(f.call('speakers.list')).toContainEqual(
    expect.objectContaining({ name: 'After', revisions: expect.objectContaining({ name: 3 }) }),
  );
  f.call('history.redo', f.request(f.projectScope, 'redo', 'redo'));
  f.reopen();
  expect(f.call('speakers.list')).toContainEqual(
    expect.objectContaining({ name: 'Next', revisions: expect.objectContaining({ name: 4 }) }),
  );
});

it('rejects a blank patch identifier before changing a profile', () => {
  const { call, patch, speaker } = setup();
  expect(() => call('speakers.patch', { ...patch, operationId: '  ' })).toThrow(/operationId/);
  expect(speaker()).toMatchObject({ name: 'Before', revisions: { name: 0 } });
});

it('enforces the same operation id boundary for other field edits sharing diagnostic delivery', () => {
  const { f, call, create, inspect, operationId, patch } = setup();
  const { id } = f.call<{ id: string }>('sources.create', {
    label: 'Original',
    externalId: 'source',
  });
  call('sources.patch', { id, operationId, label: { expectedRevision: 0, value: 'Changed' } });
  expect(inspect()).toEqual({ status: 'conflict' });
  expect(() => call('speakers.create', create)).toThrow('operation id conflict');
  expect(() => call('speakers.patch', patch)).toThrow('diagnostic delivery conflict');
  f.reopen();
  expect(call('sources.redeliver', { operationId })).toMatchObject({
    id,
    label: 'Changed',
    revisions: { label: 1 },
  });
  expect(f.call('speakers.list')).toMatchObject([{ name: 'Before' }]);
});
