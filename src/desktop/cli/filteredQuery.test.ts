import { expect, it } from 'vitest';
import Ajv from 'ajv';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, linkSharedAsset } from '../../db/desktop/historyCoverage.fixture';
import { createDefinition } from '../../db/desktop/customFields';
import { closeDesktopSession } from '../../db/desktop/projectSession';
import { formalPage, ReadDenied } from '../../db/desktop/formalPage';
import { runCli } from './runCli';

function setup() {
  const f = fixture();
  const { folder } = f;
  const env = { userData: folder, logs: folder, version: '1', systemLocale: 'en-US' };
  const call = (status: number, ...args: string[]) => {
    const result = runCli([...args, '--json'], env);
    expect(result.exitCode, args[0] + ' ' + result.stdout.slice(0, 100)).toBe(status);
    expect(result.stderr).toBe('');
    expect(result.stdout).not.toContain(folder);
    expect(result.stdout).not.toContain('hidden-sentinel');
    return JSON.parse(result.stdout);
  };
  const state = () => [readFileSync(join(folder, 'project.sqlite')), readdirSync(folder)];
  return { f, folder, call, state };
}
it('discovers and validates all eleven scoped reads against reopened desktop data', () => {
  const { f, folder, call, state } = setup();
  const { assetId } = linkSharedAsset(f);
  const { id } = f.call<{ id: string }>('speakers.create', {
    operationId: 'speaker',
    name: 'Public person',
  });
  const definition = createDefinition(f.db, {
    targetType: 'manuscript',
    name: { und: 'Reference' },
    fieldType: 'ref',
    cardinality: 'one',
    targetTypes: ['speaker'],
  });
  const m = f.a.scope.slice(11),
    n = f.b.scope.slice(11);
  f.reopen();
  expect(call(3, 'participants.directory', folder).error).toBe('busy');
  closeDesktopSession(f.sessionId);
  const initial = state();
  const catalog = call(0, 'capabilities').capabilities;
  const ajv = new Ajv();
  for (const [command, args, expected] of [
    ['participants.directory', ['--query', 'Public', '--group', 'unassigned'], [{ id }]],
    ['participants.detail', ['--participant', id], [{ id, name: 'Public person' }]],
    ['assets.catalog', ['--kind', 'document'], [{ id: assetId }]],
    ['assets.get', ['--asset', assetId], [{ id: assetId, displayName: 'Coverage attachment' }]],
    [
      'assets.uses',
      ['--asset', assetId],
      [
        { location: expect.objectContaining({ id: m }) },
        { location: expect.objectContaining({ id: n }) },
      ],
    ],
    [
      'assets.manuscriptAttachments',
      ['--manuscript', m],
      [{ asset: expect.objectContaining({ id: assetId }) }],
    ],
    ['assets.targets', ['--kind', 'manuscript'], [{ id: m }, { id: n }]],
    ['assets.reminders', [], []],
    ['fieldwork.read', ['--kind', 'manuscript', '--ids', m + ',' + n], [{ id: m }, { id: n }]],
    ['customFields.listDefinitions', [], [{ id: definition.id }]],
    [
      'customFields.searchReferences',
      ['--definition', definition.id, '--query', 'Public'],
      [{ ref: expect.objectContaining({ targetId: id }) }],
    ],
  ] as const) {
    const entry = catalog.find((c: { command: string }) => c.command === command);
    const schema = call(0, 'schema', entry.id).capability;
    const accepts = ajv.compile(schema.inputSchema),
      emits = ajv.compile(schema.outputSchema);
    expect(accepts(schema.examples.valid), command).toBe(true);
    expect(accepts(schema.examples.invalid)).toBe(false);
    for (const flag of args.filter((a) => a.startsWith('--')))
      expect(Object.values(schema.options)).toContain(flag);
    const result = call(0, command, folder, ...args);
    expect(emits(result), JSON.stringify(emits.errors)).toBe(true);
    expect(result.total).toBe(result.items.length);
    if (!expected.length) expect(result.items).toEqual([]);
    for (const item of expected)
      expect(result.items, command).toContainEqual(expect.objectContaining(item));
    expect(call(2, command, folder, ...args, '--project-id', 'other').error).toBe('denied');
  }
  expect(state()).toEqual(initial);
});
it('binds cursors to filters and rejects scope changes and hidden identity searches', () => {
  const { f, folder, call, state } = setup();
  for (const name of ['One', 'Two', 'hidden-sentinel']) {
    const { id } = f.call<{ id: string }>('speakers.create', {
      operationId: 'create-' + name,
      name,
    });
    if (name === 'hidden-sentinel')
      f.call('speakers.patch', {
        id,
        operationId: 'mask',
        accessRights: { value: 'confidential', expectedRevision: 0 },
        pseudonym: { value: 'Alias', expectedRevision: 0 },
      });
  }
  closeDesktopSession(f.sessionId);
  const initial = state();
  const command = 'participants.directory';
  const first = call(0, command, folder, '--limit', '1');
  const next = [command, folder, '--limit', '1', '--cursor', first.nextCursor];
  expect(call(0, ...next).items[0].id).not.toBe(first.items[0].id);
  const stale = call(2, ...next, '--group', 'all');
  expect(stale.error).toBe('staleCursor');
  expect(stale).not.toHaveProperty('items');
  expect(call(0, command, folder, '--query', 'hidden-sentinel').items).toEqual([]);
  expect(() =>
    formalPage(folder, { command, limit: 1, filters: {}, cursor: first.nextCursor }, () => null),
  ).toThrow(ReadDenied);
  for (const args of [
    [command, '--group', 'all', '--group', 'materials'],
    ['assets.get', '--asset', 'unknown'],
    ['assets.catalog', '--kind', 'invalid'],
    ['participants.detail'],
    ['fieldwork.read', '--kind', 'asset', '--ids', 'missing'],
    ['customFields.searchReferences', '--definition', 'unused'],
    ['assets.reminders', '--query', 'hidden-sentinel'],
  ] as const) {
    const rejected = call(2, args[0], folder, ...args.slice(1));
    expect(rejected).not.toHaveProperty('items');
  }
  expect(state()).toEqual(initial);
});
