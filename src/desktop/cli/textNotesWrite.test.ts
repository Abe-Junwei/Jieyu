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

import { createDefinition } from '../../db/desktop/customFields';
import type { ContentNote } from '../../db/desktop/notes';
const method = 'notes.editUnits';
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
  const userData = tempFolder('text-notes-');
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
  const call = (code: number, request: object, ...args: string[]) => {
    writeFileSync(file, JSON.stringify({ projectId, ...request }));
    return run(code, method, f.folder, '--input', file, ...args);
  };
  const state = () => readFileSync(join(f.folder, 'project.sqlite'), 'base64');
  const add = {
    operationId: 'add',
    unitIds,
    action: 'add',
    content: { zh: '检查', en: 'Check' },
    category: 'todo',
  };
  return {
    add,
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

it('previews and commits ordered unit and body notes, creates only missing texts and updates one across reopens', () => {
  const {
    f,
    add,
    call,
    state,
    projectId,
    run,
    manuscriptId,
    layerId,
    textLayerId,
    unitIds,
    first,
    second,
  } = setup();
  call(3, add);
  closeDesktopSession(f.sessionId);
  const spec = run(0, 'schema', 'cli.editUnitNotes').capability;
  const ajv = new Ajv();
  const input = ajv.compile(spec.inputSchema),
    output = ajv.compile(spec.outputSchema);
  const write = (request: object, expected: object) => {
    expect(input({ projectId, ...request }), JSON.stringify(input.errors)).toBe(true);
    const initial = state();
    const preview = call(0, request);
    expect(output(preview), JSON.stringify(output.errors)).toBe(true);
    expect(preview).toMatchObject({ status: 'preview', manuscriptId, layerId, ...expected });
    call(2, request, '--confirm', preview.confirmation + '-');
    expect(state()).toBe(initial);
    const result = call(0, request, '--confirm', preview.confirmation);
    expect(output(result), JSON.stringify(output.errors)).toBe(true);
    expect(result).toMatchObject({ status: 'committed', undo: 'none', projectId });
    const saved = state();
    expect(call(0, request, '--verify')).toEqual(result);
    expect(call(0, request, '--confirm', preview.confirmation)).toEqual(result);
    expect(state()).toBe(saved);
    return result.noteIds as string[];
  };
  const stale = call(0, { ...add, operationId: 'stale' });
  const units = write(add, {
    textLayerId: null,
    changes: unitIds.map((unitId) => ({ unitId, unitTextId: null, createsEmptyText: false })),
  });
  call(2, { ...add, operationId: 'stale' }, '--confirm', stale.confirmation);
  call(6, { ...add, unitIds: [first, second] }, '--verify');
  const [one] = write(
    { ...add, unitIds: [first], textLayerId, operationId: 'body' },
    { textLayerId, changes: [{ unitId: first, createsEmptyText: true, unitTextId: null }] },
  );
  const bodies = write(
    { ...add, textLayerId, operationId: 'bodies' },
    {
      textLayerId,
      changes: [
        { unitId: second, createsEmptyText: true, unitTextId: null },
        { unitId: first, createsEmptyText: false, unitTextId: expect.any(String) },
      ],
    },
  );
  const update = {
    action: 'update',
    operationId: 'update',
    noteId: bodies[0],
    unitIds: [second],
    textLayerId,
    content: { zh: '已核实' },
    category: null,
  };
  for (const patch of [
    { unitIds: [first] },
    { textLayerId: layerId },
    { textLayerId: undefined },
    { noteId: units[0] },
  ])
    call(2, { ...update, ...patch });
  expect(write(update, { noteId: bodies[0], category: null, content: update.content })).toEqual([
    bodies[0],
  ]);
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  try {
    const db = requireDesktopSession(sessionId).db;
    const rows = callDesktopSession(sessionId, 'notes.list', { manuscriptId }) as ContentNote[];
    expect(rows).toHaveLength(5);
    for (const [index, unitId] of unitIds.entries()) {
      const unit = getUnit(db, unitId, textLayerId)!;
      expect(unit).toMatchObject({ textId: expect.any(String), text: '' });
      expect(rows.find((row) => row.id === units[index])).toMatchObject({
        unitId,
        anchorKind: 'unit',
        content: add.content,
        category: 'todo',
      });
      expect(rows.find((row) => row.id === bodies[index])).toMatchObject({
        unitId,
        unitTextId: unit.textId,
        anchorKind: 'unit_text',
        content: index === 0 ? update.content : add.content,
        category: index === 0 ? null : 'todo',
      });
      if (unitId === first)
        expect(rows.find((row) => row.id === one)?.unitTextId).toBe(unit.textId);
    }
    for (const op of ['add', 'body', 'bodies', 'update'])
      expect(receiptOf(db, op)?.kind).toBe('notes');
  } finally {
    closeDesktopSession(sessionId);
  }
});
it('rejects wrong scopes, malformed requests, required fields and dirty selections before writing', () => {
  const { f, add, call, state, unitIds, first, second, textLayerId } = setup();
  const other = f.b.unit;
  closeDesktopSession(f.sessionId);
  const initial = state();
  for (const patch of [
    { unitIds: [first, other.id] },
    { unitIds: [first, first] },
    { unitIds: [] },
    { unitIds: [second, 'missing'] },
    { textLayerId: other.layerId },
    { action: 'delete' },
    { noteId: 'extra' },
    { action: 'update', noteId: 'missing' },
    { content: {} },
    { content: { und: '/Users/private-value/note' } },
    { projectId: 'wrong' },
    { viewScope: {} },
  ])
    call(2, { ...add, ...patch });
  expect(state()).toBe(initial);
  f.reopen();
  const target = { unitId: first };
  const basis = f.call<object>('units.prepareTextEdit', target);
  f.call('units.putTextDraft', { ...target, ...basis, rawInput: 'private-value' });
  closeDesktopSession(f.sessionId);
  const dirty = state();
  call(2, { ...add, unitIds, textLayerId });
  expect(state()).toBe(dirty);
  f.reopen();
  createDefinition(f.db, {
    targetType: 'note',
    name: { zh: '来源' },
    fieldType: 'text',
    required: true,
  });
  closeDesktopSession(f.sessionId);
  const required = state();
  call(2, { ...add, unitIds: [second] });
  expect(state()).toBe(required);
});
it('verifies desktop receipts and denies the entire batch when a recipient becomes restricted', () => {
  const { f, add, call, state, first } = setup();
  const person = f.call<{ id: string }>('speakers.create', {
    name: 'private-value',
    operationId: 'person',
  });
  f.call('speakers.assign', { unitIds: [first], recipientIds: [person.id], audience: null });
  const ids = f.call<ContentNote[]>(method, add).map((n) => n.id);
  closeDesktopSession(f.sessionId);
  expect(call(0, add, '--verify').noteIds).toEqual(ids);
  f.reopen();
  f.call('speakers.patch', {
    id: person.id,
    operationId: 'restrict',
    accessRights: { expectedRevision: 0, value: 'restricted' },
  });
  closeDesktopSession(f.sessionId);
  const initial = state();
  call(2, { ...add, operationId: 'denied' });
  expect(call(6, add, '--verify').status).toBe('conflict');
  expect(state()).toBe(initial);
});
it('rolls back every new text, note and receipt together on serialization failure', () => {
  const { f, add, call, state, textLayerId, unitIds } = setup();
  closeDesktopSession(f.sessionId);
  const initial = state();
  const request = { ...add, textLayerId };
  const preview = call(0, request);
  const stringify = JSON.stringify;
  let interrupted = false;
  const fault = vi.spyOn(JSON, 'stringify').mockImplementation((value) => {
    if (Array.isArray(value) && value.length === 2 && value[0]?.anchorKind === 'unit_text') {
      interrupted = true;
      throw Error('receipt fault');
    }
    return stringify(value);
  });
  try {
    call(1, request, '--confirm', preview.confirmation);
  } finally {
    fault.mockRestore();
  }
  expect(interrupted).toBe(true);
  expect(state()).toBe(initial);
  expect(call(0, request, '--verify').status).toBe('not-submitted');
  withReadOnlyProject(f.folder, (db) => {
    for (const id of unitIds) expect(getUnit(db, id, textLayerId)?.textId).toBeNull();
    expect(receiptOf(db, request.operationId)).toBeFalsy();
  });
});
