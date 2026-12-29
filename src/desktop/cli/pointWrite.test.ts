import Ajv from 'ajv';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession, openDesktopSession } from '../../db/desktop/projectSession';
import { callDesktopSession, callStandaloneEdit } from '../../db/desktop/desktopCall';
import { receiptOf } from '../../db/desktop/editReceipts';
import { withReadOnlyProject } from '../../db/desktop/readOnlyProject';
import { runCli } from './runCli';

function setup() {
  const f = fixture();
  const projectId = f.call<{ id: string }>('project.get').id;
  const manuscriptId = f.a.scope.slice(11);
  const layerId = f.call<{ id: string }>('layers.create', {
    manuscriptId,
    key: 'pt',
    name: { und: 'Event' },
    tierType: 'time-aligned',
    contentType: 'point',
  }).id;
  const userData = tempFolder('point-write-');
  const file = join(userData, 'input.json');
  const run = (code: number, ...args: string[]) => {
    const result = runCli([...args, '--json'], {
      userData,
      logs: userData,
      systemLocale: 'en-US',
      version: '1',
    });
    expect(result.exitCode, result.stdout.slice(0, 130)).toBe(code);
    expect(result.stderr).toBe('');
    expect(result.stdout).not.toContain(f.folder);
    return JSON.parse(result.stdout);
  };
  const call = (code: number, command: string, payload: object, ...args: string[]) => {
    writeFileSync(file, JSON.stringify({ projectId, ...payload }));
    return run(code, command, f.folder, '--input', file, ...args);
  };
  const state = () => readFileSync(join(f.folder, 'project.sqlite'), 'base64');
  const create = { operationId: 'create', layerId, timeMs: 400, label: '/ŋ/' };
  return { f, projectId, manuscriptId, layerId, run, call, state, create };
}

it('previews, commits and verifies each point command across CLI and desktop reopens', () => {
  const { f, projectId, manuscriptId, layerId, run, call, state, create } = setup();
  expect(call(3, 'points.create', create).error).toBe('busy');
  closeDesktopSession(f.sessionId);
  const ajv = new Ajv();
  const catalog = run(0, 'capabilities', '--domain', 'points').capabilities;
  const write = (method: string, request: { operationId: string } & Record<string, unknown>) => {
    const entry = catalog.find((row: { command: string }) => row.command === method);
    expect(entry).toMatchObject({ effect: 'projectWrite', entry: 'cli' });
    const schema = run(0, 'schema', entry.id).capability;
    expect(ajv.compile(schema.inputSchema)({ projectId, ...request })).toBe(true);
    const accepts = ajv.compile(schema.outputSchema);
    const initial = state();
    expect(call(0, method, request, '--verify').status).toBe('not-submitted');
    const preview = call(0, method, request);
    expect(preview).toMatchObject({ status: 'preview', layerId, manuscriptId, undo: 'none' });
    expect(accepts(preview), JSON.stringify(accepts.errors)).toBe(true);
    call(2, method, request, '--confirm', preview.confirmation + 'x');
    expect(state()).toBe(initial);
    const result = call(0, method, request, '--confirm', preview.confirmation);
    expect(result).toMatchObject({ status: 'committed', projectId, pointId: expect.any(String) });
    expect(accepts(result)).toBe(true);
    const bytes = state();
    expect(call(0, method, request, '--verify')).toEqual(result);
    expect(call(0, method, request, '--confirm', preview.confirmation)).toEqual(result);
    expect(state()).toBe(bytes);
    return result.pointId as string;
  };
  const id = write('points.create', create);
  expect(write('points.move', { id, timeMs: 800, operationId: 'move' })).toBe(id);
  expect(write('points.updateLabel', { id, label: 'clap', operationId: 'label' })).toBe(id);
  expect(call(6, 'points.create', { ...create, label: 'other' }, '--verify').status).toBe(
    'conflict',
  );
  expect(call(6, 'points.move', { id, timeMs: 500, operationId: 'label' }).status).toBe('conflict');
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(sessionId, 'points.list', { manuscriptId })).toMatchObject([
    { id, layerId, timeMs: 800, label: 'clap' },
  ]);
  closeDesktopSession(sessionId);
  expect(call(0, 'points.create', create, '--verify').pointId).toBe(id);
  withReadOnlyProject(f.folder, (db) => {
    for (const operation of ['create', 'move', 'label'])
      expect(receiptOf(db, operation)).toBeDefined();
  });
});

it('rejects stale previews, invalid targets, occupied times and non-public labels without changes', () => {
  const { f, create, call, state } = setup();
  const { id } = f.call<{ id: string }>('points.create', {
    layerId: create.layerId,
    timeMs: 500,
    label: '/Users/private/test',
  });
  const desktop = { operationId: 'desktop', layerId: create.layerId, timeMs: 700 };
  const marker = f.call<{ id: string }>('points.create', desktop);
  closeDesktopSession(f.sessionId);
  const initial = state();
  expect(call(0, 'points.create', desktop, '--verify').pointId).toBe(marker.id);
  expect(
    call(0, 'points.updateLabel', { id, label: 'new', operationId: 'change' }).previousLabel,
  ).toBeNull();
  call(2, 'points.move', { id, timeMs: 700, operationId: 'move' });
  call(2, 'points.updateLabel', { id: 'missing', label: 'new', operationId: 'change' });
  for (const patch of [
    { projectId: 'wrong' },
    { layerId: f.a.unit.layerId },
    { timeMs: 500 },
    { timeMs: 2200 },
    { timeMs: 1.2 },
    { id: 'provided' },
    { label: '/Users/private/test' },
    { operationId: '' },
  ])
    call(2, 'points.create', { ...create, ...patch });
  const { confirmation } = call(0, 'points.create', create);
  call(2, 'points.create', { ...create, timeMs: 100 }, '--confirm', confirmation);
  const now = Date.now();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(now + 301000);
  call(2, 'points.create', create, '--confirm', confirmation);
  clock.mockRestore();
  expect(state()).toBe(initial);
  const other = { ...create, timeMs: 600, operationId: 'other' };
  const preview = call(0, 'points.create', other);
  call(0, 'points.create', other, '--confirm', preview.confirmation);
  const before = state();
  call(2, 'points.create', create, '--confirm', confirmation);
  expect(state()).toBe(before);
});

it('rolls back both point and receipt when receipt serialization fails', () => {
  const { f, projectId, create, state } = setup();
  closeDesktopSession(f.sessionId);
  const request = { ...create, projectId };
  const preview = callStandaloneEdit(f.folder, 'points.create', request, 'preview');
  if (preview.status !== 'preview') throw Error('preview expected');
  const initial = state();
  const stringify = JSON.stringify;
  const fault = vi.spyOn(JSON, 'stringify').mockImplementation(function (value) {
    if (
      value &&
      typeof value === 'object' &&
      value.layerId === create.layerId &&
      value.createdAt &&
      value.timeMs === 400
    )
      throw Error('synthetic receipt fault');
    return stringify(value);
  });
  try {
    expect(() =>
      callStandaloneEdit(
        f.folder,
        'points.create',
        request,
        'commit',
        (basis) => basis === preview.basis,
      ),
    ).toThrow('synthetic receipt fault');
  } finally {
    fault.mockRestore();
  }
  expect(state()).toBe(initial);
  withReadOnlyProject(f.folder, (db) => {
    expect(receiptOf(db, create.operationId)).toBeUndefined();
    expect(db.prepare('SELECT id FROM points WHERE layer_id=?').all(create.layerId)).toEqual([]);
  });
});

it('rejects a receipt naming a different update target', () => {
  const { f, call, create } = setup();
  const { id } = f.call<{ id: string }>('points.create', create);
  const payload = { id, operationId: 'move', timeMs: 500 };
  f.call('points.move', payload);
  f.db
    .prepare(
      "UPDATE edit_receipts SET result_json=json_set(result_json,'$.id','other') WHERE operation_id='move'",
    )
    .run();
  closeDesktopSession(f.sessionId);
  expect(call(6, 'points.move', payload, '--verify').status).toBe('conflict');
});
