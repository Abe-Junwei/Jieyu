import { expect, it } from 'vitest';
import Ajv from 'ajv';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession } from '../../db/desktop/projectSession';
import { runCli } from './runCli';

it('reads all five queries after reopen without consuming a preset number', () => {
  const f = fixture();
  const { folder } = f;
  const id = f.a.scope.slice(11);
  const { id: preset } = f.call<{ id: string }>('naming.edit', {
    action: 'create',
    operationId: 'preset',
    name: 'Image',
    prefix: 'pic',
    nextNumber: 9,
  });
  const call = (status: number, ...args: string[]) => {
    const result = runCli([...args, '--json'], {
      userData: folder,
      logs: folder,
      systemLocale: 'en-US',
      version: '1',
    });
    expect(result.exitCode, args[0] + ' ' + result.stdout.slice(0, 120)).toBe(status);
    expect(result.stderr).toBe('');
    expect(result.stdout).not.toContain(folder);
    expect(result.stdout).not.toMatch(/candidateId|confirmationToken/);
    expect(result.stdout).not.toMatch(/"relpath":|"sha256":|"provenance":|private-recording/);
    return JSON.parse(result.stdout);
  };
  const state = () => [readdirSync(folder), readFileSync(join(folder, 'project.sqlite'), 'base64')];
  f.reopen();
  expect(call(3, 'project.overview', folder).error).toBe('busy');
  closeDesktopSession(f.sessionId);
  const preview = ['--preset', preset, '--filename', 'Test.PNG', '--description', 'Hello'];
  const initial = state();
  const ajv = new Ajv();
  const catalog = call(0, 'capabilities').capabilities;
  for (const [command, args, expected] of [
    [
      'material.options',
      ['--kind', 'manuscript', '--id', id],
      [
        {
          kind: 'manuscript',
          id,
          terms: expect.arrayContaining([expect.objectContaining({ id: 'speaker' })]),
        },
      ],
    ],
    ['naming.list', [], [{ id: preset, nextNumber: 9 }]],
    [
      'naming.preview',
      preview,
      [{ presetId: preset, number: 9, displayName: 'pic0009_hello.png' }],
    ],
    ['naming.previewManuscript', ['--name', 'Test'], [{ name: 'Test', sourceName: null }]],
    ['project.overview', [], [{ progress: { counts: { total: 3 } } }]],
  ] as const) {
    const entry = catalog.find((c: { command: string }) => c.command === command);
    expect(entry).toMatchObject({ entry: 'cli', effect: 'read' });
    const schema = call(0, 'schema', entry.id).capability;
    expect(schema.inputSchema.type).toBe('object');
    const accepts = ajv.compile(schema.inputSchema);
    if (command === 'naming.previewManuscript') {
      expect(accepts({ command, project: folder })).toBe(false);
      expect(accepts({ command, project: folder, assetId: 'asset' })).toBe(true);
    }
    expect(accepts(schema.examples.valid)).toBe(true);
    expect(accepts(schema.examples.invalid)).toBe(false);
    for (const flag of args.filter((x) => x.startsWith('--')))
      expect(Object.values(schema.options)).toContain(flag);
    const result = call(0, command, folder, ...args);
    const emits = ajv.compile(schema.outputSchema);
    expect(emits(result), JSON.stringify(emits.errors)).toBe(true);
    expect(result.items, command).toMatchObject(expected);
    expect(result.total).toBe(result.items.length);
    expect(call(2, command, folder, ...args, '--project-id', 'wrong').error).toBe('denied');
  }
  expect(call(0, 'naming.preview', folder, ...preview).items[0].number).toBe(9);
  expect(
    call(2, 'naming.preview', folder, '--preset', preset, '--filename', '../photo.png').error,
  ).toBe('usage');
  expect(call(2, 'naming.previewManuscript', folder).error).toBe('usage');
  expect(call(2, 'material.options', folder, '--kind', 'asset', '--id', id).error).toBe(
    'invalidScope',
  );
  expect(state()).toEqual(initial);
});
