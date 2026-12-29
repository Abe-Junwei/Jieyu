import Ajv from 'ajv';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession, openDesktopSession } from '../../db/desktop/projectSession';
import { callDesktopSession } from '../../db/desktop/desktopCall';
import { receiptOf } from '../../db/desktop/editReceipts';
import { createDefinition, readFieldValue } from '../../db/desktop/customFields';
import { withReadOnlyProject } from '../../db/desktop/readOnlyProject';
import { runCli } from './runCli';

function setup() {
  const f = fixture();
  const projectId = f.call<{ id: string }>('project.get').id;
  const manuscriptId = f.a.scope.slice(11);
  const { id: unitId, layerId } = f.a.unit;
  const { textId: unitTextId } = f.call<{ textId: string }>('units.record.get', {
    unitId,
    textLayerId: layerId,
  });
  const userData = tempFolder('note-write-');
  const file = join(userData, 'request.json');
  const run = (code: number, ...args: string[]) => {
    const result = runCli([...args, '--json'], {
      userData,
      logs: userData,
      systemLocale: 'en-US',
      version: '1',
    });
    expect(result.exitCode, result.stdout.slice(0, 160)).toBe(code);
    expect(result.stderr).toBe('');
    expect(result.stdout).not.toContain(f.folder);
    expect(result.stdout).not.toContain('private-value');
    return JSON.parse(result.stdout);
  };
  const call = (code: number, method: string, request: object, ...args: string[]) => {
    writeFileSync(file, JSON.stringify({ projectId, ...request }));
    return run(code, method, f.folder, '--input', file, ...args);
  };
  const state = () => readFileSync(join(f.folder, 'project.sqlite'), 'base64');
  const create = {
    operationId: 'create',
    anchor: { kind: 'unit', unitId, view: 'waveform' },
    content: { und: 'Note', zh: '片段笔记' },
    category: 'todo',
  };
  return { f, run, call, state, projectId, manuscriptId, layerId, unitId, unitTextId, create };
}

it('discovers, confirms and verifies unit and body notes and their required fields across reopens', () => {
  const { f, run, call, state, projectId, manuscriptId, layerId, unitId, unitTextId, create } =
    setup();
  const fieldId = createDefinition(f.db, {
    targetType: 'note',
    name: { zh: '来源' },
    fieldType: 'text',
    required: true,
  }).id;
  expect(call(3, 'notes.create', create).error).toBe('busy');
  closeDesktopSession(f.sessionId);
  const catalog = run(0, 'capabilities', '--domain', 'notes').capabilities;
  const ajv = new Ajv();
  const write = (method: string, request: Record<string, unknown>, expected: object) => {
    const entry = catalog.find((e: { command: string }) => e.command === method);
    expect(entry).toMatchObject({ effect: 'projectWrite', entry: 'cli' });
    const schema = run(0, 'schema', entry.id).capability;
    const input = ajv.compile(schema.inputSchema);
    expect(input({ projectId, ...request }), JSON.stringify(input.errors)).toBe(true);
    const accepts = ajv.compile(schema.outputSchema);
    const initial = state();
    expect(call(0, method, request, '--verify').status).toBe('not-submitted');
    const preview = call(0, method, request);
    expect(preview).toMatchObject({
      status: 'preview',
      manuscriptId,
      unitId,
      layerId,
      undo: 'none',
      ...expected,
    });
    expect(accepts(preview), JSON.stringify(accepts.errors)).toBe(true);
    call(2, method, request, '--confirm', preview.confirmation + 'x');
    expect(state()).toBe(initial);
    const result = call(0, method, request, '--confirm', preview.confirmation);
    expect(result).toMatchObject({ status: 'committed', projectId, noteId: expect.any(String) });
    expect(accepts(result), JSON.stringify(accepts.errors)).toBe(true);
    const committed = state();
    expect(call(0, method, request, '--verify')).toEqual(result);
    expect(call(0, method, request, '--confirm', preview.confirmation)).toEqual(result);
    expect(state()).toBe(committed);
    return result.noteId as string;
  };
  const fieldValues = { [fieldId]: 'private-value' };
  call(2, 'notes.create', create);
  call(2, 'notes.create', { ...create, fieldValues: { [fieldId]: false } });
  const id = write(
    'notes.create',
    { ...create, fieldValues },
    { view: 'waveform', unitTextId: null, content: create.content },
  );
  const patch = { id, operationId: 'update', category: null };
  expect(write('notes.update', patch, { noteId: id, content: null, category: null })).toBe(id);
  const body = write(
    'notes.create',
    {
      anchor: { kind: 'unit_text', unitTextId },
      operationId: 'body',
      content: { und: 'Body' },
      fieldValues,
    },
    { view: null, unitTextId },
  );
  expect(
    write(
      'notes.update',
      { id: body, operationId: 'revise', content: { zh: '修订' } },
      { unitTextId },
    ),
  ).toBe(body);
  expect(call(6, 'notes.update', { ...patch, category: 'todo' }, '--verify').status).toBe(
    'conflict',
  );
  expect(call(6, 'notes.update', { ...patch, operationId: 'body' }).status).toBe('conflict');
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  try {
    const rows = callDesktopSession(sessionId, 'notes.list', { manuscriptId, unitId });
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id, view: 'waveform', category: null, content: create.content }),
        expect.objectContaining({ id: body, unitTextId, content: { zh: '修订' } }),
      ]),
    );
  } finally {
    closeDesktopSession(sessionId);
  }
  withReadOnlyProject(f.folder, (db) => {
    for (const operation of ['create', 'body', 'update', 'revise'])
      expect(receiptOf(db, operation)).toBeDefined();
    for (const note of [id, body])
      expect(readFieldValue(db, fieldId, 'note', note)).toBe('private-value');
  });
});

it('denies detached, non-segment and restricted targets, including pre-existing desktop receipts', () => {
  const { f, call, state, create } = setup();
  const { id } = f.call<{ id: string }>('notes.create', {
    anchor: { kind: 'project' },
    content: { und: 'private-value' },
  });
  const patch = { operationId: 'gui', id, category: 'topic' };
  f.call('notes.update', patch);
  const detached = f.call<{ id: string }>('notes.create', create);
  f.db.prepare("UPDATE notes SET attachment='detached' WHERE id=?").run(detached.id);
  const person = f.call<{ id: string }>('speakers.create', {
    name: 'private-value',
    operationId: 'person',
  });
  f.call('speakers.assign', { unitIds: [f.c.unit.id], recipientIds: [person.id], audience: null });
  f.call('speakers.patch', {
    id: person.id,
    operationId: 'protect',
    accessRights: { expectedRevision: 0, value: 'restricted' },
  });
  const { id: unitId } = f.call<{ id: string }>('units.create', {
    layerId: f.b.unit.layerId,
    speakerId: person.id,
    startMs: 1000,
    endMs: 1600,
    text: 'word',
  });
  closeDesktopSession(f.sessionId);
  const initial = state();
  expect(call(6, 'notes.update', patch, '--verify').status).toBe('conflict');
  for (const targetId of [id, detached.id, 'missing'])
    call(2, 'notes.update', { id: targetId, operationId: 'denied', category: 'todo' });
  for (const changed of [
    { anchor: { kind: 'project' } },
    { anchor: { kind: 'unit', unitId } },
    { anchor: { kind: 'unit', unitId: f.c.unit.id } },
    { anchor: { kind: 'unit_text', unitTextId: 'missing' } },
    { anchor: { kind: 'token', tokenId: 'token', unitId } },
    { content: {} },
    { content: { und: '/Users/private-value/file' } },
    { provenance: {} },
    { id: 'user-id' },
    { projectId: 'wrong' },
  ])
    call(2, 'notes.create', { ...create, operationId: 'denied', ...changed });
  expect(state()).toBe(initial);
});

it('rolls back an interrupted note receipt and detects an intervening desktop change', () => {
  const { f, call, state, create } = setup();
  const { id } = f.call<{ id: string }>('notes.create', create);
  closeDesktopSession(f.sessionId);
  const update = { id, operationId: 'interrupted', content: { und: 'Interrupted' } };
  const { confirmation } = call(0, 'notes.update', update);
  const initial = state();
  const stringify = JSON.stringify;
  let interrupted = false;
  const fault = vi.spyOn(JSON, 'stringify').mockImplementation(function (value) {
    if (
      value &&
      typeof value === 'object' &&
      value.id === id &&
      value.anchorKind === 'unit' &&
      value.content?.und === 'Interrupted'
    ) {
      interrupted = true;
      throw Error('synthetic receipt fault');
    }
    return stringify(value);
  });
  try {
    call(1, 'notes.update', update, '--confirm', confirmation);
  } finally {
    fault.mockRestore();
  }
  expect(interrupted).toBe(true);
  expect(state()).toBe(initial);
  expect(call(0, 'notes.update', update, '--verify').status).toBe('not-submitted');
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  try {
    callDesktopSession(sessionId, 'notes.update', {
      id,
      operationId: 'gui',
      content: { und: 'Newer' },
    });
  } finally {
    closeDesktopSession(sessionId);
  }
  const changed = state();
  call(2, 'notes.update', update, '--confirm', confirmation);
  expect(state()).toBe(changed);
  withReadOnlyProject(f.folder, (db) => {
    expect(receiptOf(db, 'interrupted')).toBeUndefined();
    expect(receiptOf(db, 'gui')).toBeDefined();
  });
});
