import Ajv from 'ajv';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession, openDesktopSession } from '../../db/desktop/projectSession';
import { callDesktopSession } from '../../db/desktop/desktopCall';
import { receiptOf } from '../../db/desktop/editReceipts';
import { withReadOnlyProject } from '../../db/desktop/readOnlyProject';
import type { UnitRecord } from '../../db/desktop/unitRecords';
import { runCli } from './runCli';

const method = 'units.record.update';
function setup() {
  const f = fixture();
  const projectId = f.call<{ id: string }>('project.get').id;
  const userData = tempFolder('record-cli-');
  const file = join(userData, 'request.json');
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
    expect(result.stdout).not.toContain('private-sentinel');
    return JSON.parse(result.stdout);
  };
  const call = (code: number, request: object, ...args: string[]) => {
    writeFileSync(file, JSON.stringify({ projectId, ...request }));
    return run(code, method, f.folder, '--input', file, ...args);
  };
  const state = () => readFileSync(join(f.folder, 'project.sqlite'), 'base64');
  const target = { unitId: f.a.unit.id, textLayerId: f.a.unit.layerId };
  const read = (scope = target) =>
    f.call<UnitRecord>('units.record.get', { ...scope, includeForms: true });
  const current = read();
  const { forms, ...baseline } = current;
  const formEdit = {
    type: 'save',
    textId: forms!.textId,
    revision: forms!.revision,
    id: 'marker',
    side: 'actual',
    start: 0,
    end: 1,
    counterpart: '/ŋ/',
  };
  const patch = { ungrammatical: 'suspect', actualForm: 'A', targetForm: 'B' };
  const request = { ...target, operationId: 'record', baseline, patch, formEdit };
  const reopen = (scope = target) => {
    const { sessionId } = openDesktopSession(f.folder, [f.folder]);
    try {
      return callDesktopSession(sessionId, 'units.record.get', {
        ...scope,
        includeForms: true,
      }) as UnitRecord;
    } finally {
      closeDesktopSession(sessionId);
    }
  };
  return { f, projectId, target, run, call, state, read, request, reopen };
}

it('discovers, previews and verifies record fields and a range through desktop reopens', () => {
  const { f, projectId, run, call, state, request, reopen } = setup();
  const capability = run(0, 'schema', 'cli.updateRecord').capability;
  expect(capability).toMatchObject({ command: method, receipt: 'unitRecord', projectWrite: true });
  const ajv = new Ajv();
  const accepts = ajv.compile(capability.inputSchema);
  const emits = ajv.compile(capability.outputSchema);
  expect(accepts(capability.examples.valid)).toBe(true);
  expect(accepts({ projectId, ...request })).toBe(true);
  expect(accepts({ projectId, ...request, patch: {}, formEdit: undefined })).toBe(false);
  call(3, request);
  closeDesktopSession(f.sessionId);
  const initial = state();
  expect(call(0, request, '--verify').status).toBe('not-submitted');
  const preview = call(0, request);
  expect(preview).toMatchObject({
    status: 'preview',
    before: request.baseline,
    after: request.patch,
    formEdit: request.formEdit,
    createsEmptyText: false,
    changed: true,
  });
  expect(emits(preview), JSON.stringify(emits.errors)).toBe(true);
  call(2, { ...request, patch: {} }, '--confirm', preview.confirmation);
  expect(state()).toBe(initial);
  const result = call(0, request, '--confirm', preview.confirmation);
  expect(result).toMatchObject({ status: 'committed', unitId: request.unitId, undo: 'none' });
  expect(emits(result)).toBe(true);
  const saved = state();
  expect(call(0, request, '--verify')).toEqual(result);
  expect(call(0, request, '--confirm', preview.confirmation)).toEqual(result);
  expect(call(6, { ...request, patch: {} }, '--verify').status).toBe('conflict');
  expect(state()).toBe(saved);
  const { forms, ...baseline } = reopen();
  expect(baseline).toEqual({ ...request.baseline, ...request.patch });
  expect(forms?.ranges).toMatchObject([
    { id: 'marker', selected: 'A', counterpart: '/ŋ/', needsReview: false },
  ]);
  call(2, { ...request, operationId: 'stale' });
  call(2, { ...request, operationId: 'stale-revision', baseline });
  const clear = {
    ...request,
    operationId: 'clear',
    baseline,
    patch: {},
    formEdit: { type: 'clear', id: 'marker', textId: forms!.textId, revision: forms!.revision },
  };
  call(0, clear, '--confirm', call(0, clear).confirmation);
  expect(reopen().forms?.ranges).toEqual([]);
  expect(call(0, request, '--verify')).toEqual(result);
});

it('rejects stale, overlapping, out of scope and private edits without writing', () => {
  const { f, call, state, request, read } = setup();
  f.call(method, request);
  const { forms, ...baseline } = read();
  f.call('units.putTextDraft', {
    unitId: f.b.unit.id,
    textLayerId: f.b.unit.layerId,
    rawInput: 'private-sentinel',
  });
  const person = f.call<{ id: string }>('speakers.create', {
    name: 'private-sentinel',
    operationId: 'person',
  });
  f.call('speakers.assign', { unitIds: [f.c.unit.id], speakerId: person.id });
  f.call('speakers.patch', {
    id: person.id,
    operationId: 'protect',
    consentStatus: { expectedRevision: 0, value: 'withdrawn' },
  });
  const denied = [f.b, f.c].map(({ unit }) => {
    const scope = { unitId: unit.id, textLayerId: unit.layerId };
    return {
      ...scope,
      baseline: f.call('units.record.get', scope),
      operationId: 'denied',
      patch: request.patch,
    };
  });
  closeDesktopSession(f.sessionId);
  const initial = state();
  const current = { ...request, baseline, operationId: 'new' };
  const marker = { ...request.formEdit, revision: forms!.revision };
  for (const patch of [
    { formEdit: { ...marker, id: 'overlap' } },
    { formEdit: { ...marker, start: 1 } },
    { formEdit: { ...marker, end: 2 } },
    { formEdit: { ...marker, counterpart: '/tmp/private-sentinel' } },
    { formEdit: { ...marker, textId: 'wrong' } },
    { textLayerId: f.b.unit.layerId },
    { projectId: 'wrong' },
    { patch: { actualForm: 'file:///private-sentinel' } },
    { extra: true },
  ])
    call(2, { ...current, ...patch });
  for (const payload of denied) call(2, payload);
  expect(state()).toBe(initial);
});

it('rejects grammar marks on translations and creates only the requested empty carrier', () => {
  const { f, call, request, reopen } = setup();
  const { id: textLayerId } = f.call<{ id: string }>('layers.create', {
    manuscriptId: f.a.scope.slice(11),
    key: 'tr',
    name: { und: 'Translation' },
    tierType: 'symbolic-association',
    contentType: 'translation',
    hosts: [{ hostLayerId: f.a.unit.layerId }],
  });
  const target = { unitId: request.unitId, textLayerId };
  const payload = {
    ...target,
    operationId: 'translation',
    baseline: f.call('units.record.get', target),
    patch: { targetForm: 'form' },
  };
  closeDesktopSession(f.sessionId);
  call(2, { ...payload, patch: { ungrammatical: true } });
  const preview = call(0, payload);
  expect(preview.createsEmptyText).toBe(true);
  call(0, payload, '--confirm', preview.confirmation);
  expect(reopen(target)).toMatchObject({ textId: expect.any(String), targetForm: 'form' });
  expect(reopen()).toMatchObject(request.baseline);
});

it('rolls back form and record together on receipt failure', () => {
  const { f, call, state, request } = setup();
  closeDesktopSession(f.sessionId);
  const initial = state();
  const { confirmation } = call(0, request);
  const stringify = JSON.stringify;
  let interrupted = false;
  const fault = vi.spyOn(JSON, 'stringify').mockImplementation((value) => {
    if (value?.ungrammatical === 'suspect' && value.textId === request.baseline.textId) {
      interrupted = true;
      throw Error('synthetic fault');
    }
    return stringify(value);
  });
  try {
    call(1, request, '--confirm', confirmation);
  } finally {
    fault.mockRestore();
  }
  expect(interrupted).toBe(true);
  expect(state()).toBe(initial);
  withReadOnlyProject(f.folder, (db) => {
    expect(receiptOf(db, request.operationId)).toBeUndefined();
  });
});

it('refuses a split review marker whose resolution would silently modify a second text', () => {
  const { f, request, target, read, call, state, reopen } = setup();
  f.call('units.updateText', { ...target, text: 'AB', operationId: 'text' });
  const original = read();
  f.call(method, {
    ...request,
    baseline: original,
    patch: {},
    formEdit: { ...request.formEdit, revision: original.forms!.revision, end: 2 },
  });
  const time = { unitId: target.unitId, time: 500 };
  const { baseline: splitBasis } = f.call<{ baseline: string }>('units.splitPreview', time);
  const { left, right } = f.call<{ left: { id: string }; right: { id: string } }>('units.split', {
    ...target,
    time: 500,
    rawInput: 'AB',
    cutIndex: 1,
    operationId: 'split',
    baseline: splitBasis,
  });
  const scope = { ...target, unitId: left.id };
  const { forms, ...baseline } = read(scope);
  expect(forms?.ranges[0]?.needsReview).toBe(true);
  closeDesktopSession(f.sessionId);
  const initial = state();
  call(2, {
    ...scope,
    operationId: 'clear',
    patch: {},
    baseline,
    formEdit: { type: 'clear', textId: forms!.textId, id: 'marker', revision: forms!.revision },
  });
  expect(state()).toBe(initial);
  for (const part of [left, right]) {
    expect(reopen({ ...target, unitId: part.id }).forms?.ranges).toMatchObject([
      { id: 'marker', needsReview: true },
    ]);
  }
});
