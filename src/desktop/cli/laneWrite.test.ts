import Ajv from 'ajv';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession } from '../../db/desktop/projectSession';
import { receiptOf } from '../../db/desktop/editReceipts';
import { runCli } from './runCli';
const lock = 'layers.replaceLaneLocks',
  unlock = 'layers.clearLaneLocks';
function setup() {
  const f = fixture(),
    layerId = f.a.unit.layerId,
    manuscriptId = f.a.scope.slice(11);
  const projectId = f.call<{ id: string }>('project.get').id;
  const create = (name: string) =>
    f.call<{ id: string }>('speakers.create', { operationId: name, name }).id;
  const speakerId = create('Adele'),
    other = create('Other');
  const preserved = { speakerId: other, laneIndex: 2 };
  f.call(lock, { layerId, locks: [preserved], operationId: 'desktop' });
  const request = { operationId: 'one', projectId, manuscriptId, layerId, speakerId };
  const userData = tempFolder('lane-cli-'),
    file = join(userData, 'input.json');
  const state = () => readFileSync(join(f.folder, 'project.sqlite'), 'base64');
  function run(code: number, ...argv: string[]) {
    const r = runCli([...argv, '--json'], {
      userData,
      logs: userData,
      version: '1',
      systemLocale: 'en-US',
    });
    expect(r.exitCode, r.stdout).toBe(code);
    expect(r.stdout).not.toContain('Adele');
    return JSON.parse(r.stdout);
  }
  function call(code: number, method: string, input: object, ...flags: string[]) {
    writeFileSync(file, JSON.stringify(input));
    return run(code, method, f.folder, '--input', file, ...flags);
  }
  const read = () => {
    f.reopen();
    try {
      return f.call('layers.listLaneLocks', { manuscriptId });
    } finally {
      closeDesktopSession(f.sessionId);
    }
  };
  return { f, request, run, call, read, state, preserved: { ...preserved, layerId } };
}
it('locks and moves one speaker then clears only that lock across desktop reopens', () => {
  const { f, request, run, call, read, state, preserved } = setup();
  const { speakerId, layerId, manuscriptId } = request;
  const first = { ...request, laneIndex: 0 };
  call(3, lock, first);
  closeDesktopSession(f.sessionId);
  const write = (
    method: string,
    input: object,
    previousLaneIndex: number | null,
    laneIndex: number | null,
  ) => {
    const detail = run(
      0,
      'schema',
      method === lock ? 'cli.layerLockSpeaker' : 'cli.layerUnlockSpeaker',
    ).capability;
    const ajv = new Ajv();
    expect(ajv.compile(detail.inputSchema)(input)).toBe(true);
    const valid = ajv.compile(detail.outputSchema);
    const initial = state();
    const preview = call(0, method, input);
    expect(valid(preview)).toBe(true);
    expect(preview).toMatchObject({
      layerId,
      speakerId,
      previousLaneIndex,
      laneIndex,
      changed: true,
      preservedCount: 1,
    });
    expect(JSON.stringify(preview)).not.toContain(preserved.speakerId);
    expect(state()).toBe(initial);
    const result = call(0, method, input, '--confirm', preview.confirmation);
    expect(valid(result)).toBe(true);
    expect(result).toMatchObject({ status: 'committed', layerId, undo: 'none' });
    const saved = state();
    expect(call(0, method, input, '--verify')).toEqual(result);
    expect(call(0, method, input, '--confirm', preview.confirmation)).toEqual(result);
    expect(state()).toBe(saved);
  };
  const clear = { ...request, operationId: 'clear' };
  const stale = call(0, unlock, clear);
  write(lock, first, null, 0);
  call(2, unlock, clear, '--confirm', stale.confirmation);
  expect(read()).toEqual([{ layerId, speakerId, laneIndex: 0 }, preserved]);
  write(lock, { ...request, operationId: 'move', laneIndex: 5 }, 0, 5);
  expect(read()).toEqual([preserved, { layerId, speakerId, laneIndex: 5 }]);
  expect(call(6, lock, { ...first, laneIndex: 8 }, '--verify').status).toBe('conflict');
  write(unlock, clear, 5, null);
  expect(read()).toEqual([preserved]);
  expect(run(0, 'layers.listLaneLocks', f.folder, '--manuscript', manuscriptId).items).toEqual([
    preserved,
  ]);
  expect(call(0, lock, first, '--verify').status).toBe('committed');
  expect(read()).toEqual([preserved]);
});
it('rejects occupied rows, malformed targets, hidden speakers and full-layer replacement', () => {
  const { f, request, call, state, preserved } = setup();
  const input = { ...request, laneIndex: 3 };
  const hidden = f.call<{ id: string }>('speakers.create', {
    name: 'Hidden',
    operationId: 'extra',
  }).id;
  f.call('speakers.patch', {
    id: hidden,
    operationId: 'protect',
    accessRights: { expectedRevision: 0, value: 'restricted' },
  });
  closeDesktopSession(f.sessionId);
  const initial = state();
  for (const laneIndex of [-1, 1.5, 1024, preserved.laneIndex])
    call(2, lock, { ...input, laneIndex });
  for (const patch of [
    { projectId: 'wrong' },
    { manuscriptId: f.b.scope.slice(11) },
    { layerId: 'missing' },
    { speakerId: 'missing' },
    { speakerId: hidden },
    { locks: [] },
  ]) {
    call(2, lock, { ...input, ...patch });
    call(2, unlock, { ...request, ...patch });
  }
  call(2, unlock, { ...request, speakerIds: [preserved.speakerId] });
  expect(state()).toBe(initial);
});
it('rolls back lane changes when receipt serialization fails', () => {
  const { f, request, call, state, preserved } = setup();
  f.call(lock, {
    layerId: request.layerId,
    operationId: 'both',
    locks: [
      { speakerId: request.speakerId, laneIndex: 0 },
      { speakerId: preserved.speakerId, laneIndex: preserved.laneIndex },
    ],
  });
  closeDesktopSession(f.sessionId);
  for (const [method, input] of [
    [lock, { ...request, laneIndex: 4 }],
    [unlock, { ...request, speakerId: preserved.speakerId }],
  ] as const) {
    const initial = state();
    const preview = call(0, method, input);
    let interrupted = false;
    const stringify = JSON.stringify;
    const spy = vi.spyOn(JSON, 'stringify').mockImplementation((value) => {
      if (
        Array.isArray(value) &&
        (method === lock
          ? value.length === 2 && value[1]?.laneIndex === 4
          : value.length === 1 &&
            value[0]?.speakerId === request.speakerId &&
            value[0]?.laneIndex === 0)
      ) {
        interrupted = true;
        throw Error('synthetic receipt failure');
      }
      return stringify(value);
    });
    try {
      call(1, method, input, '--confirm', preview.confirmation);
    } finally {
      spy.mockRestore();
    }
    expect(interrupted).toBe(true);
    expect(state()).toBe(initial);
    expect(call(0, method, input, '--verify').status).toBe('not-submitted');
  }
  f.reopen();
  try {
    expect(receiptOf(f.db, request.operationId)).toBeFalsy();
  } finally {
    closeDesktopSession(f.sessionId);
  }
});

it('rejects a newly occupied row after preview and respects withdrawn consent on verification', () => {
  const { f, request, call, state, preserved, read } = setup();
  const input = { ...request, laneIndex: 1023 };
  closeDesktopSession(f.sessionId);
  const { confirmation } = call(0, lock, input);
  f.reopen();
  f.call(lock, {
    layerId: request.layerId,
    operationId: 'occupied',
    locks: [{ speakerId: preserved.speakerId, laneIndex: 1023 }],
  });
  closeDesktopSession(f.sessionId);
  const initial = state();
  call(2, lock, input, '--confirm', confirmation);
  call(2, lock, input);
  expect(state()).toBe(initial);
  expect(call(0, lock, input, '--verify').status).toBe('not-submitted');
  const next = { ...input, laneIndex: 4 };
  call(0, lock, next, '--confirm', call(0, lock, next).confirmation);
  f.reopen();
  f.call('speakers.patch', {
    id: request.speakerId,
    operationId: 'withdraw',
    consentStatus: { expectedRevision: 0, value: 'withdrawn' },
  });
  closeDesktopSession(f.sessionId);
  expect(call(6, lock, next, '--verify').status).toBe('conflict');
  expect(read()).toEqual([
    { layerId: request.layerId, speakerId: request.speakerId, laneIndex: 4 },
    { ...preserved, laneIndex: 1023 },
  ]);
});
