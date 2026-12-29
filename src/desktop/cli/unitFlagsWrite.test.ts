import Ajv from 'ajv';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { getUnit } from '../../db/desktop/units';
import {
  closeDesktopSession,
  openDesktopSession,
  requireDesktopSession,
} from '../../db/desktop/projectSession';
import { callDesktopSession } from '../../db/desktop/desktopCall';
import { receiptOf } from '../../db/desktop/editReceipts';
import { withReadOnlyProject } from '../../db/desktop/readOnlyProject';
import { runCli } from './runCli';

const single = 'units.setSkipProcessing',
  batch = 'units.setManySkipProcessing',
  certainty = 'units.setCertainty';
function setup() {
  const f = fixture();
  const projectId = f.call<{ id: string }>('project.get').id;
  const manuscriptId = f.a.scope.slice(11);
  const { id: first, layerId } = f.a.unit;
  const { id: second } = f.call<{ id: string }>('units.create', {
    layerId,
    startMs: 1000,
    endMs: 2000,
    text: 'private-value',
  });
  const { id: textLayerId } = f.call<{ id: string }>('layers.create', {
    manuscriptId,
    key: 'tr',
    name: { zh: '翻译' },
    tierType: 'symbolic-association',
    contentType: 'translation',
    hosts: [{ hostLayerId: layerId }],
  });
  const unitIds = [second, first];
  const userData = tempFolder('unit-flags-');
  const file = join(userData, 'request.json');
  const run = (code: number, ...args: string[]) => {
    const result = runCli([...args, '--json'], {
      userData,
      logs: userData,
      systemLocale: 'en-US',
      version: '1',
    });
    expect(result.exitCode, result.stdout.slice(0, 140)).toBe(code);
    expect(result.stderr).toBe('');
    expect(result.stdout).not.toContain(f.folder);
    expect(result.stdout).not.toContain('private-value');
    return JSON.parse(result.stdout);
  };
  const call = (code: number, method: string, request: object, ...args: string[]) => {
    writeFileSync(file, JSON.stringify({ projectId, layerId, ...request }));
    return run(code, method, f.folder, '--input', file, ...args);
  };
  const state = () => readFileSync(join(f.folder, 'project.sqlite'), 'base64');
  return {
    f,
    first,
    second,
    unitIds,
    projectId,
    manuscriptId,
    layerId,
    textLayerId,
    run,
    call,
    state,
  };
}

it('previews the complete ordered selection and verifies all three flags after reopening', () => {
  const {
    f,
    first,
    second,
    unitIds,
    projectId,
    manuscriptId,
    layerId,
    textLayerId,
    run,
    call,
    state,
  } = setup();
  const one = { operationId: 'one', unitId: first, skip: true };
  const many = { operationId: 'many', unitIds, skip: true };
  const mark = { operationId: 'mark', unitIds, textLayerId, value: 'certain' };
  const gui = { operationId: 'gui', unitIds: [first], textLayerId, value: 'certain' };
  f.call(certainty, gui);
  const previous = f.db
    .prepare('SELECT id,updated_at FROM unit_texts WHERE unit_id=? AND layer_id=?')
    .get(first, textLayerId);
  expect(call(3, single, one).error).toBe('busy');
  closeDesktopSession(f.sessionId);
  expect(call(0, certainty, gui, '--verify').unitIds).toEqual([first]);
  const catalog = run(0, 'capabilities', '--domain', 'units').capabilities;
  const ajv = new Ajv();
  const write = (
    method: string,
    request: object,
    changes: {
      unitId: string;
      before: unknown;
      after: unknown;
      changed: boolean;
      createsEmptyText: boolean;
    }[],
  ) => {
    const entry = catalog.find((item: { command: string }) => item.command === method);
    expect(entry).toMatchObject({
      effect: 'projectWrite',
      entry: 'cli',
      branch: method === single ? 'single' : 'batch',
    });
    const schema = run(0, 'schema', entry.id).capability;
    const accepts = ajv.compile(schema.outputSchema);
    expect(ajv.compile(schema.inputSchema)({ projectId, layerId, ...request })).toBe(true);
    const initial = state();
    expect(call(0, method, request, '--verify').status).toBe('not-submitted');
    const preview = call(0, method, request);
    expect(preview).toMatchObject({ status: 'preview', manuscriptId, layerId, undo: 'none' });
    expect(preview.changes).toEqual(changes);
    if (method === certainty) expect(preview.textLayerId).toBe(textLayerId);
    expect(accepts(preview), JSON.stringify(accepts.errors)).toBe(true);
    call(2, method, request, '--confirm', preview.confirmation + 'x');
    expect(state()).toBe(initial);
    const result = call(0, method, request, '--confirm', preview.confirmation);
    expect(result).toMatchObject({
      status: 'committed',
      projectId,
      unitIds: changes.map((c) => c.unitId),
    });
    expect(accepts(result)).toBe(true);
    const committed = state();
    expect(call(0, method, request, '--verify')).toEqual(result);
    expect(call(0, method, request, '--confirm', preview.confirmation)).toEqual(result);
    expect(call(6, method, { ...request, layerId: f.b.unit.layerId }, '--verify').status).toBe(
      'conflict',
    );
    expect(state()).toBe(committed);
  };
  const skip = (unitId: string, before: boolean) => ({
    unitId,
    before,
    after: true,
    changed: !before,
    createsEmptyText: false,
  });
  write(single, one, [skip(first, false)]);
  write(batch, many, [skip(second, false), skip(first, true)]);
  write(certainty, { ...mark, operationId: 'clear', value: null, unitIds: [second] }, [
    { unitId: second, before: null, after: null, changed: false, createsEmptyText: false },
  ]);
  withReadOnlyProject(f.folder, (db) =>
    expect(getUnit(db, second, textLayerId)?.textId).toBeNull(),
  );
  write(certainty, mark, [
    { unitId: second, before: null, after: 'certain', changed: true, createsEmptyText: true },
    { unitId: first, before: 'certain', after: 'certain', changed: false, createsEmptyText: false },
  ]);
  expect(call(6, batch, { ...many, unitIds: [first, second] }, '--verify').status).toBe('conflict');
  expect(call(6, single, { ...one, operationId: 'many' }).status).toBe('conflict');
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  try {
    for (const id of unitIds) {
      expect(getUnit(requireDesktopSession(sessionId).db, id, textLayerId)).toMatchObject({
        skipProcessing: true,
        selfCertainty: 'certain',
        text: '',
        textId: expect.any(String),
      });
      expect(callDesktopSession(sessionId, 'units.get', { id })).toMatchObject({
        skipProcessing: true,
        selfCertainty: null,
        text: id === first ? 'A' : 'private-value',
      });
    }
    expect(callDesktopSession(sessionId, batch, many)).toMatchObject(
      unitIds.map((id) => ({ id, skipProcessing: true })),
    );
  } finally {
    closeDesktopSession(sessionId);
  }
  withReadOnlyProject(f.folder, (db) => {
    expect(
      db
        .prepare('SELECT id,updated_at FROM unit_texts WHERE unit_id=? AND layer_id=?')
        .get(first, textLayerId),
    ).toEqual(previous);
    for (const operation of ['one', 'many', 'mark', 'clear'])
      expect(receiptOf(db, operation)).toBeDefined();
  });
});

it('denies mixed scopes, filters, dirty text and timing drafts, and restricted speakers before writing', () => {
  const { f, first, second, unitIds, textLayerId, call, state } = setup();
  const target = { unitId: first };
  const basis = f.call<object>('units.prepareTextEdit', target);
  f.call('units.putTextDraft', { ...target, ...basis, rawInput: 'private-value' });
  f.call('units.putTimeDraft', {
    unitId: f.b.unit.id,
    edge: 'start',
    baseMs: 0,
    rawInput: '0.',
    issue: null,
  });
  const person = f.call<{ id: string }>('speakers.create', {
    name: 'private-value',
    operationId: 'person',
  });
  f.call('speakers.assign', { unitIds: [f.c.unit.id], speakerId: person.id });
  f.call('speakers.patch', {
    id: person.id,
    operationId: 'protect',
    consentStatus: { expectedRevision: 0, value: 'withdrawn' },
  });
  closeDesktopSession(f.sessionId);
  const initial = state();
  const many = { unitIds, operationId: 'many', skip: true };
  for (const patch of [
    {},
    { unitIds: [second, second] },
    { unitIds: [] },
    { unitIds: [second, 'missing'] },
    { unitIds: [second, f.b.unit.id] },
    { unitIds: [second], projectId: 'wrong' },
    { unitIds: [second], viewScope: {} },
  ])
    call(2, batch, { ...many, ...patch });
  for (const { unit } of [f.a, f.b, f.c])
    call(2, single, { operationId: 'one', unitId: unit.id, layerId: unit.layerId, skip: true });
  for (const patch of [
    {},
    { unitIds: [second], textLayerId: f.c.unit.layerId },
    { unitIds: [second], value: 'unknown' },
  ])
    call(2, certainty, { operationId: 'mark', unitIds, textLayerId, value: 'certain', ...patch });
  expect(state()).toBe(initial);
});

it('rolls back every affected row on receipt failure and rejects stale approval', () => {
  const { f, first, unitIds, call, state } = setup();
  closeDesktopSession(f.sessionId);
  const many = { unitIds, operationId: 'many', skip: true };
  const { confirmation } = call(0, batch, many);
  const initial = state();
  const stringify = JSON.stringify;
  let interrupted = false;
  const fault = vi.spyOn(JSON, 'stringify').mockImplementation(function (value) {
    if (
      Array.isArray(value) &&
      value.length === 2 &&
      value.every((row) => row?.skipProcessing === true)
    ) {
      interrupted = true;
      throw Error('synthetic receipt fault');
    }
    return stringify(value);
  });
  try {
    call(1, batch, many, '--confirm', confirmation);
  } finally {
    fault.mockRestore();
  }
  expect(interrupted).toBe(true);
  expect(state()).toBe(initial);
  expect(call(0, batch, many, '--verify').status).toBe('not-submitted');
  const one = { operationId: 'one', unitId: first, skip: true };
  call(0, single, one, '--confirm', call(0, single, one).confirmation);
  const changed = state();
  call(2, batch, many, '--confirm', confirmation);
  expect(state()).toBe(changed);
});
