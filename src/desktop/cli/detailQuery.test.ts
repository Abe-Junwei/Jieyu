import { expect, it } from 'vitest';
import Ajv from 'ajv';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession } from '../../db/desktop/projectSession';
import { runCli } from './runCli';

function setup() {
  const f = fixture();
  const { folder } = f;
  const env = { userData: folder, logs: folder, version: '1', systemLocale: 'en-US' };
  const call = (status: number, ...args: string[]) => {
    const result = runCli([...args, '--json'], env);
    expect(result.exitCode, result.stdout.slice(0, 120)).toBe(status);
    expect(result.stderr).toBe('');
    expect(result.stdout).not.toContain(folder);
    return JSON.parse(result.stdout);
  };
  const state = () => [readdirSync(folder), readFileSync(join(folder, 'project.sqlite'))];
  return { f, folder, call, state };
}
it('discovers five scoped detail queries and validates reopened desktop results against their schemas', () => {
  const { f, folder, call, state } = setup();
  const { unit } = f.a,
    manuscriptId = f.a.scope.slice(11);
  const target = { unitId: unit.id, textLayerId: unit.layerId };
  f.call('units.record.update', {
    ...target,
    operationId: 'grammar-test',
    baseline: f.call('units.record.get', target),
    patch: { ungrammatical: 'suspect' },
  });
  f.reopen();
  const project = f.call<{ id: string }>('project.get');
  const projectMeta = f.call<{ title: object }>('project.metadata.get', { id: project.id });
  const manuscript = f.call<{ title: object }>('manuscripts.metadata.get', { id: manuscriptId });
  const record = f.call<object>('units.record.get', { ...target, includeForms: true });
  const layer = f.call<{ metadata: { name: object } }>('layers.metadata.get', { id: unit.layerId });
  expect(call(3, 'project.get', folder).error).toBe('busy');
  closeDesktopSession(f.sessionId);
  const initial = state();
  const ajv = new Ajv();
  const m = ['--manuscript', manuscriptId],
    l = [...m, '--layer', unit.layerId];
  const catalog = call(0, 'capabilities').capabilities;
  for (const [command, args, expected] of [
    ['project.get', [], project],
    ['project.metadata.get', [], { id: project.id, title: projectMeta.title }],
    ['manuscripts.metadata.get', m, { id: manuscriptId, title: manuscript.title }],
    ['layers.metadata.get', l, { metadata: { id: unit.layerId, name: layer.metadata.name } }],
    ['units.record.get', [...l, '--unit', unit.id], record],
  ] as const) {
    const capability = catalog.find((x: { command: string }) => x.command === command);
    expect(capability).toMatchObject({ entry: 'cli', effect: 'read' });
    const spec = call(0, 'schema', capability.id).capability;
    const accepts = ajv.compile(spec.inputSchema),
      emits = ajv.compile(spec.outputSchema);
    expect(accepts(spec.examples.valid)).toBe(true);
    expect(accepts(spec.examples.invalid)).toBe(false);
    expect(accepts({ ...spec.examples.valid, entry: 'mcp' })).toBe(false);
    const result = call(0, command, folder, '--project-id', project.id, ...args);
    expect(emits(result), JSON.stringify(emits.errors)).toBe(true);
    expect(result).toMatchObject({
      command,
      total: 1,
      totalExact: true,
      nextCursor: null,
      truncated: false,
      source: { projectId: project.id },
    });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject(expected);
    expect(emits({ ...result, items: [{ ...result.items[0], private: 'leak' }] })).toBe(false);
    expect(call(2, command, folder, ...args, '--project-id', 'other').error).toBe('denied');
    expect(call(2, command, folder, ...args, '--cursor', '1.' + 'a'.repeat(64))).not.toHaveProperty(
      'items',
    );
  }
  expect(state()).toEqual(initial);
});
it('rejects incomplete, foreign and over-scoped detail requests without leaking data', () => {
  const { f, folder, call, state } = setup();
  const { unit } = f.a;
  const m = ['--manuscript', f.a.scope.slice(11)],
    l = [...m, '--layer', unit.layerId];
  closeDesktopSession(f.sessionId);
  const initial = state();
  for (const [command, ...args] of [
    ['project.get', '--limit', '1'],
    ['project.get', '--unit', 'sentinel'],
    ['project.metadata.get', ...m],
    ['manuscripts.metadata.get'],
    ['manuscripts.metadata.get', ...l],
    ['layers.metadata.get', ...m],
    ['layers.metadata.get', ...m, '--layer', f.b.unit.layerId],
    ['units.record.get', ...l],
    ['units.record.get', ...l, '--unit', f.b.unit.id],
    ['units.record.get', ...l, '--unit', 'sentinel'],
    ['units.record.get', ...l, '--unit', unit.id, '--unit', unit.id],
    ['units.record.get', ...l, '--unit', unit.id, '--grantId', 'sentinel'],
    ['units.list', ...l, '--unit', unit.id],
  ] as const) {
    const rejected = call(2, command, folder, ...args);
    expect(rejected).not.toHaveProperty('items');
    expect(JSON.stringify(rejected)).not.toContain('sentinel');
  }
  expect(state()).toEqual(initial);
});
