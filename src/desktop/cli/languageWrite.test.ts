import Ajv from 'ajv';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession, openDesktopSession } from '../../db/desktop/projectSession';
import { callDesktopSession } from '../../db/desktop/desktopCall';
import {
  writeTextLanguageRanges,
  type TextLanguageState,
} from '../../db/desktop/textLanguageWrite';
import { receiptOf } from '../../db/desktop/editReceipts';
import { withReadOnlyProject } from '../../db/desktop/readOnlyProject';
import { runCli } from './runCli';

const method = 'units.language.mark';
function setup(text = 'A') {
  const f = fixture(),
    projectId = f.call<{ id: string }>('project.get').id;
  const { id: unitId, layerId: textLayerId } = f.a.unit;
  const target = { unitId, textLayerId };
  if (text !== 'A') f.call('units.updateText', { ...target, text });
  const { basis, defaultId: languageId } = f.call<TextLanguageState>('units.language.get', target);
  const request = {
    ...target,
    projectId,
    textId: basis.baseTextId,
    revision: basis.baseFormRevision,
    operationId: 'mark',
    start: 0,
    end: text.length,
    languageId,
  };
  const userData = tempFolder('language-write-'),
    file = join(userData, 'input.json');
  const run = (code: number, ...args: string[]) => {
    const result = runCli([...args, '--json'], {
      userData,
      logs: userData,
      systemLocale: 'en-US',
      version: '1',
    });
    expect(result.exitCode, result.stdout.slice(0, 140)).toBe(code);
    expect(result.stderr).toBe('');
    expect(result.stdout).not.toMatch(
      /private-sentinel|baseBody|sourceBody|baseLayerLanguageBasis/,
    );
    return JSON.parse(result.stdout);
  };
  const call = (code: number, input: object, ...args: string[]) => {
    writeFileSync(file, JSON.stringify(input));
    return run(code, method, f.folder, '--input', file, ...args);
  };
  const read = () =>
    run(
      0,
      'units.language.get',
      f.folder,
      '--manuscript',
      f.a.scope.slice(11),
      '--layer',
      textLayerId,
      '--unit',
      unitId,
    ).items[0];
  const state = () => readFileSync(join(f.folder, 'project.sqlite'), 'base64');
  return { f, request, target, run, call, read, state, basis };
}

it('previews a grapheme-safe mark and a split, verifies receipts and reopens the desktop selection', () => {
  const { f, request, target, run, call, read, state } = setup('Ae\u0301B');
  const { unitId, languageId } = request;
  expect(call(3, request).error).toBe('busy');
  closeDesktopSession(f.sessionId);
  const spec = run(0, 'schema', 'cli.markLanguage').capability;
  expect(spec.command).toBe(method);
  const ajv = new Ajv(),
    accepts = ajv.compile(spec.outputSchema);
  expect(ajv.compile(spec.inputSchema)(request)).toBe(true);
  expect(read()).toMatchObject({ revision: request.revision, textId: request.textId });
  const initial = state();
  for (const patch of [
    { start: 2 },
    { end: 2 },
    { end: 7 },
    { languageId: 'missing' },
    { pendingOnly: true },
    { textId: 'stale' },
    { textLayerId: f.b.unit.layerId },
    { basis: {} },
  ])
    call(2, { ...request, ...patch });
  const preview = call(0, request);
  expect(accepts(preview), JSON.stringify(accepts.errors)).toBe(true);
  expect(preview).toMatchObject({
    changed: true,
    before: [],
    after: [{ start: 0, end: 4, languageId }],
  });
  call(2, { ...request, end: 1 }, '--confirm', preview.confirmation);
  expect(state()).toBe(initial);
  const result = call(0, request, '--confirm', preview.confirmation);
  expect(accepts(result)).toBe(true);
  expect(result).toMatchObject({ status: 'committed', unitId, undo: 'none' });
  const saved = read();
  expect(saved.revision).toBeGreaterThan(request.revision);
  expect(saved.ranges).toMatchObject([{ start: 0, end: 4, languageId }]);
  call(2, { ...request, operationId: 'stale' });
  const split = {
    ...request,
    operationId: 'split',
    revision: saved.revision,
    start: 1,
    end: 3,
    languageId: null,
  };
  const second = call(0, split);
  const expected = [
    { start: 0, end: 1, languageId },
    { start: 3, end: 4, languageId },
  ];
  expect(second.after).toMatchObject(expected);
  call(0, split, '--confirm', second.confirmation);
  const committed = state();
  expect(call(0, request, '--verify')).toEqual(result);
  expect(call(0, request, '--confirm', preview.confirmation)).toEqual(result);
  expect(call(6, { ...split, end: 4 }, '--verify').status).toBe('conflict');
  expect(state()).toBe(committed);
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  try {
    const restored = callDesktopSession(
      sessionId,
      'units.language.get',
      target,
    ) as TextLanguageState;
    expect(restored.ranges).toMatchObject(expected);
    expect(restored.basis.baseBody).toBe('Ae\u0301B');
  } finally {
    closeDesktopSession(sessionId);
  }
});

it('repairs pending evidence without emitting its source text', () => {
  const { f, request, call, read } = setup();
  writeTextLanguageRanges(f.db, request.textId, request.textLayerId, [
    {
      id: 'pending',
      start: 0,
      end: 1,
      state: 'pending',
      reason: 'replacement',
      languageId: null,
      evidence: [
        {
          id: 'private-sentinel',
          sourceBody: 'private-sentinel',
          sourceRangeId: null,
          sourceStartUtf16: 0,
          sourceEndUtf16: 1,
          languageId: request.languageId,
          wasExplicit: true,
        },
      ],
    },
  ]);
  closeDesktopSession(f.sessionId);
  const repair = { ...request, pendingOnly: true };
  const preview = call(0, repair);
  expect(preview.before).toMatchObject([{ state: 'pending', evidenceCount: 1 }]);
  call(0, repair, '--confirm', preview.confirmation);
  expect(read().ranges).toMatchObject([{ state: 'confirmed', evidence: [] }]);
});

it('rejects a stale selection after body replacement, drafts, private paths and withdrawn consent', () => {
  for (const mode of ['text', 'dirty', 'private', 'person']) {
    const { f, request, target, basis, call, state } = setup(
      mode === 'private' ? '/tmp/private-sentinel' : 'A',
    );
    if (mode === 'text') f.call('units.updateText', { ...target, text: 'B' });
    if (mode === 'dirty')
      f.call('units.putTextDraft', { ...target, ...basis, rawInput: 'private-sentinel' });
    if (mode === 'person') {
      const person = f.call<{ id: string }>('speakers.create', {
        operationId: 'person',
        name: 'private-sentinel',
      });
      f.call('speakers.assign', { unitIds: [target.unitId], speakerId: person.id });
      f.call('speakers.patch', {
        id: person.id,
        operationId: 'protect',
        consentStatus: { expectedRevision: 0, value: 'withdrawn' },
      });
    }
    closeDesktopSession(f.sessionId);
    const initial = state();
    call(2, request);
    expect(state()).toBe(initial);
  }
});

it('rolls back ranges and revision if the language receipt cannot be written', () => {
  const { f, request, call, read, state } = setup();
  closeDesktopSession(f.sessionId);
  const preview = call(0, request);
  const initial = state();
  const stringify = JSON.stringify;
  let failed = false;
  const fault = vi.spyOn(JSON, 'stringify').mockImplementation((value) => {
    if (value?.basis?.baseTextId === request.textId && value.ranges?.length === 1) {
      failed = true;
      throw Error('synthetic receipt fault');
    }
    return stringify(value);
  });
  try {
    call(1, request, '--confirm', preview.confirmation);
  } finally {
    fault.mockRestore();
  }
  expect(failed).toBe(true);
  expect(state()).toBe(initial);
  expect(read()).toMatchObject({ revision: request.revision, ranges: [] });
  withReadOnlyProject(f.folder, (db) => {
    expect(receiptOf(db, request.operationId)).toBeUndefined();
  });
});

it('does not confuse a full desktop editing basis with a CLI selection receipt', () => {
  const { f, request, target, basis, call, state } = setup();
  const { start, end, languageId, operationId } = request;
  f.call(method, { ...target, basis, start, end, languageId, operationId });
  closeDesktopSession(f.sessionId);
  const before = state();
  expect(call(6, request, '--verify').status).toBe('conflict');
  expect(call(6, request).status).toBe('conflict');
  expect(state()).toBe(before);
});
