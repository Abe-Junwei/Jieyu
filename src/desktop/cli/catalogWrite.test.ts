import Ajv from 'ajv';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession, openDesktopSession } from '../../db/desktop/projectSession';
import { callDesktopSession } from '../../db/desktop/desktopCall';
import { receiptOf } from '../../db/desktop/editReceipts';
import { withReadOnlyProject } from '../../db/desktop/readOnlyProject';
import { runCli } from './runCli';

const create = 'orthographies.create',
  update = 'orthographies.update',
  bridge = 'bridges.create',
  revise = 'bridges.update';
const languageId = 'synthetic-fixture-language';
const scheme = {
  languageId,
  scriptTag: 'Latn',
  sourceType: 'user-custom',
  name: { und: 'Source' },
  operationId: 'source',
};
function rule(sourceOrthographyId: string, targetOrthographyId: string) {
  return {
    sourceOrthographyId,
    targetOrthographyId,
    sourceRevision: 0,
    targetRevision: 0,
    engine: 'table-map',
    status: 'active',
    rules: { mappings: [{ from: 'a', to: 'b' }] },
    sampleCases: [{ input: 'private-sentinel', expectedOutput: 'privbte-sentinel' }],
    operationId: 'bridge',
  };
}
function setup() {
  const f = fixture(),
    projectId = f.call<{ id: string }>('project.get').id;
  const userData = tempFolder('catalog-write-'),
    file = join(userData, 'input.json');
  const run = (code: number, ...args: string[]) => {
    const r = runCli([...args, '--json'], {
      userData,
      logs: userData,
      systemLocale: 'en-US',
      version: '1',
    });
    expect(r.exitCode, r.stdout.slice(0, 150)).toBe(code);
    expect(r.stderr).toBe('');
    expect(r.stdout).not.toMatch(/private-sentinel|privbte-sentinel/);
    expect(r.stdout).not.toContain(f.folder);
    return JSON.parse(r.stdout);
  };
  const call = (code: number, method: string, request: object, ...flags: string[]) => {
    writeFileSync(file, JSON.stringify({ projectId, ...request }));
    return run(code, method, f.folder, '--input', file, ...flags);
  };
  const state = () => readFileSync(join(f.folder, 'project.sqlite'), 'base64');
  return { f, projectId, run, call, state };
}

it('discovers, previews, commits and verifies both schemes and active mappings across desktop reopen', () => {
  const { f, run, projectId, call, state } = setup();
  expect(call(3, create, scheme).error).toBe('busy');
  closeDesktopSession(f.sessionId);
  const ajv = new Ajv();
  const available = run(0, 'capabilities').capabilities;
  function write(method: string, request: object, expected: object) {
    const entry = available.find((item: { command: string }) => item.command === method);
    expect(entry.effect).toBe('projectWrite');
    const spec = run(0, 'schema', entry.id).capability;
    expect(ajv.compile(spec.inputSchema)({ projectId, ...request })).toBe(true);
    const accepts = ajv.compile(spec.outputSchema);
    const initial = state();
    expect(call(0, method, request, '--verify').status).toBe('not-submitted');
    const preview = call(0, method, request);
    expect(preview).toMatchObject({ status: 'preview', changed: true, ...expected });
    expect(accepts(preview), JSON.stringify(accepts.errors)).toBe(true);
    call(2, method, request, '--confirm', preview.confirmation + 'x');
    expect(state()).toBe(initial);
    const saved = call(0, method, request, '--confirm', preview.confirmation);
    expect(accepts(saved), JSON.stringify(accepts.errors)).toBe(true);
    const committed = state();
    expect(call(0, method, request, '--verify')).toEqual(saved);
    expect(call(0, method, request, '--confirm', preview.confirmation)).toEqual(saved);
    expect(state()).toBe(committed);
    return saved;
  }
  const a = write(create, scheme, { revision: 0 }).orthographyId;
  const b = write(
    create,
    { ...scheme, name: { und: 'Target' }, operationId: 'target' },
    { revision: 0 },
  ).orthographyId;
  const name = { zh: '译文' },
    fields = { normalization: 'NFC', variantGroups: 'a A\nb B', notes: 'private-sentinel' };
  const edit = {
    id: b,
    expectedRevision: 0,
    scriptTag: 'Latn',
    name,
    fields,
    operationId: 'rename',
  };
  expect(write(update, edit, { revision: 1, changedLocales: ['zh'] }).orthographyId).toBe(b);
  const mapping = { ...rule(a, b), targetRevision: 1 };
  const id = write(bridge, mapping, { revision: 0, sampleCount: 1 }).bridgeId;
  const revised = {
    ...mapping,
    id,
    expectedRevision: 0,
    rules: { mappings: [{ from: 'sh', to: 'ʃ' }] },
    sampleCases: [{ input: 'sh', expectedOutput: 'ʃ' }],
    operationId: 'revise',
  };
  expect(write(revise, revised, { revision: 1, previousSampleCount: 1 }).bridgeId).toBe(id);
  expect(call(6, revise, { ...revised, rules: mapping.rules }, '--verify').status).toBe('conflict');
  expect(call(0, bridge, mapping, '--verify').bridgeId).toBe(id);
  expect(run(0, 'orthographies.list', f.folder, '--language', languageId).items).toContainEqual(
    expect.objectContaining({ id: b, revision: 1 }),
  );
  expect(run(0, 'bridges.list', f.folder).items).toMatchObject([
    { id, rules: revised.rules, revision: 1 },
  ]);
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  try {
    const schemes = callDesktopSession(sessionId, 'orthographies.list', { languageId });
    expect(schemes).toContainEqual(
      expect.objectContaining({
        id: b,
        fields: expect.objectContaining(fields),
        name: { und: 'Target', zh: '译文' },
      }),
    );
    expect(callDesktopSession(sessionId, 'bridges.get', { id })).toMatchObject({
      revision: 1,
      rules: revised.rules,
      sampleCases: revised.sampleCases,
    });
  } finally {
    closeDesktopSession(sessionId);
  }
  withReadOnlyProject(f.folder, (db) => {
    for (const operation of ['source', 'target', 'rename', 'bridge', 'revise'])
      expect(receiptOf(db, operation)).toBeDefined();
  });
});

it('rejects deletion, stale endpoints, private text, missing samples and duplicate active directions before committing', () => {
  const { f, call, state } = setup();
  const a = f.call<{ id: string }>(create, scheme).id;
  const b = f.call<{ id: string }>(create, {
    ...scheme,
    name: { und: 'B' },
    operationId: 'target',
  }).id;
  const input = rule(a, b);
  const { id } = f.call<{ id: string }>(bridge, input);
  closeDesktopSession(f.sessionId);
  const initial = state();
  expect(call(0, bridge, input, '--verify').bridgeId).toBe(id);
  expect(call(0, create, scheme, '--verify').orthographyId).toBe(a);
  for (const patch of [
    { name: { und: '/tmp/private-sentinel' } },
    { sourceType: 'built-in-reviewed' },
    { fields: { variantGroups: 'a b\na c' } },
    { fields: { other: 'x' } },
    { languageId: 'missing' },
    { fieldValues: { missing: 'x' } },
  ]) {
    call(2, create, { ...scheme, ...patch, operationId: 'new' });
  }
  const edit = { id: b, expectedRevision: 0, scriptTag: 'Latn', operationId: 'change' };
  call(2, update, { ...edit, remove: true });
  call(2, update, { ...edit, expectedRevision: 1 });
  call(2, bridge, { ...input, operationId: 'duplicate' });
  const revision = { ...input, id, expectedRevision: 0, operationId: 'revise' };
  for (const patch of [
    { status: 'draft' },
    { sampleCases: undefined },
    { engine: 'script' },
    { targetRevision: 1 },
    { sourceRevision: 1 },
    { expectedRevision: 1 },
    { targetOrthographyId: a },
    { rules: { mappings: [{ from: 'x', to: 'y' }] } },
    { sampleCases: [{ input: 'x', expectedOutput: 'y' }] },
  ]) {
    call(2, revise, { ...revision, ...patch });
  }
  expect(state()).toBe(initial);
  const preview = call(0, revise, revision);
  expect(preview.changed).toBe(false);
  const other = { ...edit, name: { und: 'New' } };
  call(0, update, other, '--confirm', call(0, update, other).confirmation);
  const changed = state();
  call(2, revise, revision, '--confirm', preview.confirmation);
  expect(state()).toBe(changed);
});

it('rolls back bridge rules and receipt together when result serialization fails', () => {
  const { f, call, state } = setup();
  const a = f.call<{ id: string }>(create, scheme).id;
  const b = f.call<{ id: string }>(create, {
    ...scheme,
    name: { und: 'B' },
    operationId: 'target',
  }).id;
  const input = rule(a, b);
  closeDesktopSession(f.sessionId);
  const initial = state();
  const preview = call(0, bridge, input);
  const stringify = JSON.stringify;
  let interrupted = false;
  const fault = vi.spyOn(JSON, 'stringify').mockImplementation((value) => {
    if (value?.sourceOrthographyId === a && value?.referenced === false && value?.revision === 0) {
      interrupted = true;
      throw Error('synthetic receipt fault');
    }
    return stringify(value);
  });
  try {
    call(1, bridge, input, '--confirm', preview.confirmation);
  } finally {
    fault.mockRestore();
  }
  expect(interrupted).toBe(true);
  expect(state()).toBe(initial);
  expect(call(0, bridge, input, '--verify').status).toBe('not-submitted');
});

it('checks field revisions and rejects a normalization that would break a saved sample', () => {
  const { f, call, state } = setup();
  const a = f.call<{ id: string }>(create, scheme).id;
  const b = f.call<{ id: string }>(create, {
    ...scheme,
    name: { und: 'B' },
    operationId: 'target',
  }).id;
  const d = f.call<{ id: string; revision: number }>('customFields.createDefinition', {
    name: { und: 'Origin' },
    targetType: 'orthography-bridge',
    fieldType: 'text',
    required: true,
  });
  closeDesktopSession(f.sessionId);
  const input = {
    ...rule(a, b),
    rules: { mappings: [{ from: 'a', to: 'e\u0301' }] },
    sampleCases: [{ input: 'a', expectedOutput: 'e\u0301' }],
  };
  const initial = state();
  call(2, bridge, input);
  const request = {
    ...input,
    definitionRevisions: [{ definitionId: d.id, revision: d.revision }],
    fieldValues: { [d.id]: 'private-sentinel' },
  };
  call(2, bridge, {
    ...request,
    definitionRevisions: [{ definitionId: d.id, revision: d.revision + 1 }],
  });
  expect(state()).toBe(initial);
  const preview = call(0, bridge, request);
  expect(preview.fieldIds).toEqual([d.id]);
  const { bridgeId } = call(0, bridge, request, '--confirm', preview.confirmation);
  const committed = state();
  call(2, update, {
    id: b,
    scriptTag: 'Latn',
    expectedRevision: 0,
    operationId: 'norm',
    fields: { normalization: 'NFC' },
  });
  expect(state()).toBe(committed);
  withReadOnlyProject(f.folder, (db) => {
    const stored = db
      .prepare(
        "SELECT value_json FROM custom_field_values WHERE target_type='orthography-bridge' AND target_id=? AND definition_id=?",
      )
      .get(bridgeId, d.id);
    expect(stored).toEqual({ value_json: JSON.stringify('private-sentinel') });
  });
});
