import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import Ajv from 'ajv';
import { expect, it } from 'vitest';
import { conversionFixture } from '../../db/desktop/historyCoverage.conversion';
import { closeDesktopSession } from '../../db/desktop/projectSession';
import { runCli } from './runCli';

const command = 'layers.previewConversion';
function setup() {
  const { f, input, preview, bridgeId } = conversionFixture();
  const args = [
    command,
    f.folder,
    '--manuscript',
    input.manuscriptId,
    '--layer',
    input.inputLayerId,
    '--name',
    input.name,
    '--targets',
    JSON.stringify(input.targets),
  ];
  function call(code: number, ...argv: string[]) {
    const result = runCli([...argv, '--json'], {
      userData: f.folder,
      logs: f.folder,
      version: '1',
      systemLocale: 'en-US',
    });
    expect(result.exitCode, result.stdout.slice(0, 120)).toBe(code);
    expect(result.stderr).toBe('');
    expect(result.stdout).not.toMatch(
      /private-sentinel|"(baseline|existingNames|definitions|sourceDigest)":/,
    );
    return JSON.parse(result.stdout);
  }
  const add = (text: string) =>
    f.call('units.create', {
      layerId: input.inputLayerId,
      startMs: 1100,
      endMs: 1600,
      text,
    });
  return { f, input, preview, call, args, add, bridgeId };
}

it('previews saved conversion differences in desktop order after restart, without creating a layer', () => {
  const { f, args, preview, call, add } = setup();
  add('/ŋ/ A');
  f.reopen();
  const { rows, directions, compatibility, hits, unmatched, blocked, invalidFields, hostLayerId } =
    preview();
  expect(rows).toHaveLength(2);
  expect(call(3, ...args).error).toBe('busy');
  closeDesktopSession(f.sessionId);
  const bytes = () => readFileSync(join(f.folder, 'project.sqlite'));
  const before = bytes();
  const discovered = call(0, 'capabilities').capabilities.find(
    (s: { command: string }) => s.command === command,
  );
  expect(discovered).toMatchObject({ effect: 'read', entry: 'cli' });
  const schema = call(0, 'schema', discovered.id).capability;
  const ajv = new Ajv();
  expect(ajv.compile(schema.inputSchema)(schema.examples.valid)).toBe(true);
  const valid = ajv.compile(schema.outputSchema);
  const first = call(0, ...args, '--limit', '1');
  expect(valid(first), JSON.stringify(valid.errors)).toBe(true);
  expect(first).toMatchObject({
    total: 2,
    truncated: true,
    conversion: { directions, compatibility, hits, unmatched, blocked, invalidFields, hostLayerId },
  });
  const next = ['--limit', '1', '--cursor', first.nextCursor];
  const last = call(0, ...args, ...next);
  expect(last.conversion).toEqual(first.conversion);
  expect(last.nextCursor).toBeNull();
  expect([...first.items, ...last.items]).toEqual(rows);
  expect(call(2, ...args, '--field-values', '{"x":0}', ...next).error).toBe('staleCursor');
  expect(call(2, ...args, '--project-id', 'wrong').error).toBe('denied');
  expect(bytes().equals(before)).toBe(true);

  f.reopen();
  f.call('units.putTextDraft', {
    unitId: f.a.unit.id,
    textLayerId: f.a.unit.layerId,
    rawInput: 'private-sentinel',
    baseBody: 'A',
  });
  const blockedPreview = preview();
  closeDesktopSession(f.sessionId);
  expect(call(2, ...args, ...next).error).toBe('staleCursor');
  const reloaded = call(0, ...args);
  expect(reloaded.conversion).toMatchObject({
    blocked: 'source',
    firstBlocked: { index: 0, unitId: f.a.unit.id },
  });
  expect(reloaded.items).toEqual(blockedPreview.rows);
});

it('rejects mismatched layers, malformed targets, duplicate languages and unexpected arguments', () => {
  const { f, args, call, input } = setup();
  closeDesktopSession(f.sessionId);
  const foreign = [...args];
  foreign[5] = f.b.unit.layerId;
  const targets = args.slice(0, -1);
  for (const argv of [
    foreign,
    [...targets, '[]'],
    [...targets, '[{}]'],
    [...targets, JSON.stringify([...input.targets, ...input.targets])],
    [...args, '--field-values', '[]'],
    [...args, '--commit'],
  ])
    expect(call(2, ...argv)).not.toHaveProperty('items');
});

it('withholds the full preview including counts when a later page contains a private path', () => {
  const { f, args, call, add } = setup();
  add('/Users/private-sentinel/secret.wav');
  closeDesktopSession(f.sessionId);
  const result = call(2, ...args, '--limit', '1');
  expect(result.error).toBe('invalidScope');
  expect(result).not.toHaveProperty('conversion');
  expect(result).not.toHaveProperty('total');
});

it('rejects a generated path even when the input text is public', () => {
  const { f, args, call, preview, bridgeId } = setup();
  const to = '/Users/private-sentinel';
  f.db
    .prepare('UPDATE orthography_bridges SET rules_json=? WHERE id=?')
    .run(JSON.stringify({ mappings: [{ from: 'A', to }] }), bridgeId);
  expect(preview().rows[0]).toMatchObject({ before: 'A', after: to });
  closeDesktopSession(f.sessionId);
  expect(call(2, ...args).error).toBe('invalidScope');
});

it('retains the exact text offsets across desktop page boundaries when the CLI page is larger', () => {
  const { f, args, input, preview, call } = setup();
  const layerId = input.inputLayerId;
  for (let i = 0; i < 20; i++) {
    f.call('units.create', {
      layerId,
      startMs: 1000 + i * 50,
      endMs: 1050 + i * 50,
      text: 'AA /ŋ/ ' + i,
    });
  }
  const first = preview();
  const next = f.call<typeof first>('layers.previewConversion', { ...input, page: 1 });
  expect(next.rows).toHaveLength(1);
  closeDesktopSession(f.sessionId);
  const page = call(0, ...args, '--limit', '21');
  expect(page.items).toEqual([...first.rows, ...next.rows]);
  expect(page.total).toBe(21);
  expect(page.nextCursor).toBeNull();
});
