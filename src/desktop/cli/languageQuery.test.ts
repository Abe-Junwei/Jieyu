import { expect, it } from 'vitest';
import Ajv from 'ajv';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { conversionFixture } from '../../db/desktop/historyCoverage.conversion';
import { closeDesktopSession } from '../../db/desktop/projectSession';
import { runCli } from './runCli';

function setup() {
  const { f, input, sourceId, targetId, bridgeId } = conversionFixture();
  const { folder } = f;
  const lang = input.targets[0]!.languageId;
  const m = ['--manuscript', input.manuscriptId];
  const layer = [...m, '--layer', input.inputLayerId];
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
    expect(result.stdout).not.toMatch(/"token":|"basis":|private-sentinel/);
    return JSON.parse(result.stdout);
  };
  const state = () => [readdirSync(folder), readFileSync(join(folder, 'project.sqlite'), 'base64')];
  return { call, f, folder, lang, m, layer, input, sourceId, targetId, bridgeId, state };
}

it('discovers and reads ten language operations after reopening a project with an active conversion', () => {
  const { call, f, folder, lang, m, layer, input, sourceId, targetId, bridgeId, state } = setup();
  const link = f.call<{ id: string }>('layers.create', {
    manuscriptId: input.manuscriptId,
    key: 'tl',
    sortOrder: 1,
    name: { und: 'Translation' },
    tierType: 'symbolic-association',
    contentType: 'translation',
    hosts: [{ hostLayerId: input.inputLayerId, preferred: true }],
  });
  f.reopen();
  const schemes = f
    .call<{ id: string }[]>('orthographies.list', { languageId: lang })
    .map(({ id }) => ({ id }));
  expect(schemes.map((s) => s.id).sort()).toEqual([sourceId, targetId].sort());
  const members = f.call<{ languageId: string; orthographyId: string | null }[]>(
    'layers.listLanguageMembers',
    { id: input.inputLayerId },
  );
  expect(call(3, 'catalog.listLanguages', folder).error).toBe('busy');
  closeDesktopSession(f.sessionId);
  const initial = state();
  const ajv = new Ajv();
  const catalog = call(0, 'capabilities').capabilities;
  for (const [command, args, expected] of [
    ['catalog.listLanguages', [], [{ id: lang }]],
    ['catalog.getLanguage', ['--language', lang], [{ id: lang, profile: expect.any(Object) }]],
    ['orthographies.list', ['--language', lang], schemes],
    ['bridges.list', [], [{ id: bridgeId, rules: { mappings: [{ from: 'A', to: 'Aʃ' }] } }]],
    [
      'metadata.languageUses',
      [...m, '--ids', lang, '--role', 'object'],
      [{ languageId: lang, role: 'object', layerId: input.inputLayerId }],
    ],
    [
      'metadata.languageRemoval',
      ['--ids', lang],
      [
        {
          id: lang,
          uses: expect.arrayContaining([expect.objectContaining({ kind: 'layer', blocked: true })]),
        },
      ],
    ],
    ['layers.listLinks', m, [{ layerId: link.id, hostLayerId: input.inputLayerId }]],
    ['layers.listLanguageMembers', layer, members],
    [
      'layers.conversionOptions',
      layer,
      [{ directions: [{ targetId, bridgeId, preferred: true }] }],
    ],
    [
      'units.language.get',
      [...layer, '--unit', f.a.unit.id],
      [{ unitId: f.a.unit.id, defaultId: lang, ranges: [] }],
    ],
  ] as const) {
    const entry = catalog.find((c: { command: string }) => c.command === command);
    expect(entry).toMatchObject({ entry: 'cli', effect: 'read' });
    const schema = call(0, 'schema', entry.id).capability;
    const accepts = ajv.compile(schema.inputSchema);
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
  expect(state()).toEqual(initial);
});

it('paginates orthographies and rejects missing, foreign and over-scoped inputs without data', () => {
  const { call, f, folder, lang, m, layer, state } = setup();
  closeDesktopSession(f.sessionId);
  const initial = state();
  const page = ['orthographies.list', folder, '--language', lang, '--limit', '1'];
  const first = call(0, ...page);
  const second = call(0, ...page, '--cursor', first.nextCursor);
  expect(first.items[0].id).not.toBe(second.items[0].id);
  expect(second.nextCursor).toBeNull();
  for (const [command, ...args] of [
    ['catalog.getLanguage', '--language', 'private-sentinel'],
    ['catalog.listLanguages', '--language', lang],
    ['bridges.list', '--status', 'draft'],
    ['metadata.languageRemoval', '--ids', lang + ',' + lang],
    ['metadata.languageUses', '--ids', lang, '--role', 'other'],
    ['layers.listLinks', ...layer],
    ['layers.listLanguageMembers', ...m, '--layer', f.b.unit.layerId],
    ['layers.conversionOptions', ...layer, '--limit', '1'],
    ['units.language.get', ...layer, '--unit', f.b.unit.id],
    ['units.language.get', ...layer, '--unit', f.a.unit.id, '--grant', 'private-sentinel'],
  ] as const) {
    const rejected = call(2, command, folder, ...args);
    expect(rejected).not.toHaveProperty('items');
  }
  expect(state()).toEqual(initial);
});
