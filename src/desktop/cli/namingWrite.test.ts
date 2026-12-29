import Ajv from 'ajv';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import {
  closeDesktopSession,
  openDesktopSession,
  requireDesktopSession,
} from '../../db/desktop/projectSession';
import { callDesktopSession, callStandaloneEdit } from '../../db/desktop/desktopCall';
import { receiptOf } from '../../db/desktop/editReceipts';
import { runCli } from './runCli';

const create = {
  operationId: 'preset',
  action: 'create',
  name: ' Notes ',
  prefix: 'FN',
  nextNumber: 3,
};
const preset = 'naming.edit';
const layer = 'layers.rename';

function setup() {
  const f = fixture();
  const projectId = f.call<{ id: string }>('project.get').id;
  const userData = tempFolder('naming-write-');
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
    expect(result.stdout).not.toContain('PRIVATE');
    return JSON.parse(result.stdout);
  };
  const call = (code: number, command: string, payload: object, ...args: string[]) => {
    writeFileSync(file, JSON.stringify({ projectId, ...payload }));
    return run(code, command, f.folder, '--input', file, ...args);
  };
  const state = () => readFileSync(join(f.folder, 'project.sqlite'), 'base64');
  const rename = { operationId: 'rename', id: f.a.unit.layerId, name: { zh: '转写', en: 'Text' } };
  return { f, projectId, run, call, state, rename };
}

it('discovers, previews, confirms and recovers naming writes with desktop readback', () => {
  const { f, projectId, run, call, state, rename } = setup();
  expect(call(3, preset, create).error).toBe('busy');
  closeDesktopSession(f.sessionId);
  const write = (method: string, request: object, expected: object) => {
    const catalog = run(
      0,
      'capabilities',
      '--domain',
      method === preset ? 'naming' : 'layers',
    ).capabilities;
    const entry = catalog.find((row: { command: string }) => row.command === method);
    expect(entry).toMatchObject({ effect: 'projectWrite', entry: 'cli' });
    const schema = run(0, 'schema', entry.id).capability;
    const ajv = new Ajv();
    expect(ajv.compile(schema.inputSchema)({ projectId, ...request })).toBe(true);
    const accepts = ajv.compile(schema.outputSchema);
    const before = state();
    expect(call(0, method, request, '--verify').status).toBe('not-submitted');
    const preview = call(0, method, request);
    expect(preview).toMatchObject({ status: 'preview', undo: 'none', ...expected });
    expect(accepts(preview), JSON.stringify(accepts.errors)).toBe(true);
    call(2, method, request, '--confirm', preview.confirmation + 'x');
    expect(state()).toBe(before);
    const result = call(0, method, request, '--confirm', preview.confirmation);
    expect(result).toMatchObject({ status: 'committed', projectId });
    expect(accepts(result), JSON.stringify(accepts.errors)).toBe(true);
    const saved = state();
    expect(call(0, method, request, '--verify')).toEqual(result);
    expect(call(0, method, request, '--confirm', preview.confirmation)).toEqual(result);
    expect(state()).toBe(saved);
    return result;
  };
  const { presetId: id } = write(preset, create, {
    name: 'Notes',
    prefix: 'fn',
    revision: 1,
    nextNumber: 3,
  });
  const edit = {
    action: 'update',
    operationId: 'update',
    expectedRevision: 1,
    id,
    name: 'New',
    prefix: 'FB',
  };
  expect(write(preset, edit, { id, revision: 2, prefix: 'fb', nextNumber: 3 }).presetId).toBe(id);
  expect(write(layer, rename, { layerId: rename.id, name: rename.name }).layerId).toBe(rename.id);
  expect(call(6, preset, { ...edit, name: 'other' }, '--verify').status).toBe('conflict');
  expect(call(6, layer, { ...rename, operationId: create.operationId }).status).toBe('conflict');
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(sessionId, 'naming.list', {})).toMatchObject([
    { id, revision: 2, name: 'New', prefix: 'fb', nextNumber: 3 },
  ]);
  expect(
    callDesktopSession(sessionId, 'layers.list', { manuscriptId: f.a.scope.slice(11) }),
  ).toMatchObject([{ id: rename.id, name: rename.name }]);
  const db = requireDesktopSession(sessionId).db;
  expect(receiptOf(db, 'rename')?.kind).toBe(layer);
  expect(receiptOf(db, 'update')?.kind).toBe(preset);
  closeDesktopSession(sessionId);
  expect(call(0, preset, { ...create, name: 'Notes', prefix: 'fn' }, '--verify').presetId).toBe(id);
});

it('rejects destructive branches, unsafe labels, bad revisions and historical prefix or number reuse', () => {
  const { f, call, state, rename } = setup();
  const { id } = f.call<{ id: string }>(preset, create);
  const db = requireDesktopSession(f.sessionId).db;
  db.transaction(() => {
    db.prepare("INSERT INTO naming_prefixes(prefix,preset_id,used_high) VALUES('fn',?,3)").run(id);
    db.prepare(
      "UPDATE naming_presets SET used_high=3, next_number=4,owned_count=1,prefix='fb',revision=2 WHERE id=?",
    ).run(id);
  })();
  closeDesktopSession(f.sessionId);
  const before = state();
  const edit = {
    action: 'update',
    id,
    expectedRevision: 2,
    operationId: 'new',
    name: 'Notes',
    prefix: 'fb',
  };
  for (const action of ['delete', 'enable', 'disable'])
    call(2, preset, { action, id, expectedRevision: 2, operationId: 'new' });
  for (const patch of [
    { expectedRevision: 1 },
    { nextNumber: 3 },
    { nextNumber: 1000000000 },
    { projectId: 'other' },
    { name: '/Users/PRIVATE/data' },
  ])
    call(2, preset, { ...edit, ...patch });
  for (const patch of [{ name: 'Different' }, { prefix: 'abc', name: 'NOTES' }])
    call(2, preset, { ...create, ...patch, operationId: 'new' });
  for (const name of [
    { zh: ' ' },
    { zh: '/Users/PRIVATE/data' },
    { '/Users/PRIVATE/data': 'safe' },
    { ['__proto__']: 'unsafe', zh: 'ok' },
  ])
    call(2, layer, { ...rename, name });
  expect(call(0, preset, edit)).toMatchObject({ revision: 2, usedHigh: 3, nextNumber: 4 });
  expect(state()).toBe(before);
});

it('expires rename approval on timeout or an intervening preset edit', () => {
  const { f, call, state, rename } = setup();
  closeDesktopSession(f.sessionId);
  const before = state();
  const { confirmation } = call(0, layer, rename);
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 301000);
  try {
    call(2, layer, rename, '--confirm', confirmation);
  } finally {
    clock.mockRestore();
  }
  expect(state()).toBe(before);
  call(0, preset, create, '--confirm', call(0, preset, create).confirmation);
  const saved = state();
  call(2, layer, rename, '--confirm', confirmation);
  expect(state()).toBe(saved);
});

it.each([preset, layer] as const)('rolls back %s together with a failed receipt', (method) => {
  const { f, projectId, state, rename } = setup();
  closeDesktopSession(f.sessionId);
  const request = { projectId, ...(method === layer ? rename : create) };
  const preview = callStandaloneEdit(f.folder, method, request, 'preview');
  if (preview.status !== 'preview') throw Error();
  const before = state();
  const stringify = JSON.stringify;
  const fault = vi.spyOn(JSON, 'stringify').mockImplementation((value) => {
    if (
      value &&
      typeof value === 'object' &&
      value.id &&
      ((value.name === 'Notes' && value.usedHigh === 0) ||
        (value.id === rename.id && value.name?.zh === '转写' && value.manuscriptId))
    )
      throw Error('synthetic receipt failure');
    return stringify(value);
  });
  try {
    expect(() =>
      callStandaloneEdit(f.folder, method, request, 'commit', (basis) => basis === preview.basis),
    ).toThrow('synthetic receipt failure');
  } finally {
    fault.mockRestore();
  }
  expect(state()).toBe(before);
  expect(callStandaloneEdit(f.folder, method, request, 'verify').status).toBe('not-submitted');
});
