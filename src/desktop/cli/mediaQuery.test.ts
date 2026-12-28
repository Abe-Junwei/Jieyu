import { expect, it } from 'vitest';
import Ajv from 'ajv';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession } from '../../db/desktop/projectSession';
import { seedCliMedia } from '../../test/desktopCliMediaFixture';
import { runCli } from './runCli';

async function setup() {
  const f = fixture();
  const { folder } = f;
  const manuscriptId = f.a.scope.slice(11);
  const { id: unitId, layerId } = f.a.unit;
  const { audioLayerId, audioId, fileId, pointLayerId } = await seedCliMedia(
    f.sessionId,
    manuscriptId,
    layerId,
    unitId,
    Buffer.from('private-recording'),
  );
  const m = ['--manuscript', manuscriptId];
  const note = [...m, '--layer', layerId, '--unit', unitId];
  const audio = [...m, '--layer', audioLayerId];
  const plan = [...audio, '--unit', unitId, '--target-layer', layerId];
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
    expect(result.stdout).not.toContain(fileId);
    expect(result.stdout).not.toMatch(/"relpath":|"sha256":|"provenance":|private-recording/);
    return JSON.parse(result.stdout);
  };
  const state = () => [readdirSync(folder), readFileSync(join(folder, 'project.sqlite'), 'base64')];
  return { call, f, folder, m, note, audio, plan, layerId, unitId, audioId, pointLayerId, state };
}
it('discovers six commands and verifies seven results after a desktop session reopen', async () => {
  const { call, f, folder, m, note, audio, plan, layerId, unitId, audioId, state } = await setup();
  f.reopen();
  expect(call(3, 'media.list', folder).error).toBe('busy');
  closeDesktopSession(f.sessionId);
  const initial = state();
  const ajv = new Ajv();
  const catalog = call(0, 'capabilities').capabilities;
  for (const [command, args, expected] of [
    ['media.list', [], [{ id: f.media.id, displayName: 'audio.wav' }]],
    ['notes.list', note, [{ unitId, anchorKind: 'unit', content: { und: 'Unit note' } }]],
    [
      'notes.list',
      [...note, '--kind', 'body'],
      [{ unitId, anchorKind: 'unit_text', content: { und: 'Body note' } }],
    ],
    ['points.list', m, [{ timeMs: 400 }, { timeMs: 500 }]],
    ['recordings.list', audio, [{ id: audioId, unitId }]],
    ['recordings.listTargets', audio, [{ id: layerId, host: true }]],
    [
      'recordings.planTranscription',
      plan,
      [{ action: 'write', unitId, textLayerId: layerId, host: true, hasBody: true }],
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
it('binds point cursors to the exact layer filter and refuses foreign or unpublished targets', async () => {
  const { call, f, folder, m, note, audio, plan, layerId, unitId, pointLayerId, state } =
    await setup();
  closeDesktopSession(f.sessionId);
  const initial = state();
  const page = ['points.list', folder, ...m, '--limit', '1'];
  const first = call(0, ...page);
  const next = [...page, '--cursor', first.nextCursor];
  expect(call(0, ...next).items[0].timeMs).toBe(500);
  const stale = call(2, ...next, '--layer', pointLayerId);
  expect(stale.error).toBe('staleCursor');
  for (const [command, ...args] of [
    ['media.list', '--deleted'],
    ['notes.list', ...note, '--kind', 'token'],
    ['notes.list', ...m, '--layer', layerId, '--unit', f.b.unit.id],
    ['points.list', ...m, '--layer', layerId],
    ['recordings.list', ...m, '--layer', f.b.unit.layerId],
    ['recordings.listTargets', ...m, '--layer', layerId],
    [
      'recordings.planTranscription',
      ...audio,
      '--unit',
      unitId,
      '--target-layer',
      f.b.unit.layerId,
    ],
    ['recordings.planTranscription', ...plan, '--confirm'],
    ['recordings.planTranscription', ...plan, '--limit', '1'],
  ] as const) {
    const rejected = call(2, command, folder, ...args);
    expect(rejected).not.toHaveProperty('items');
  }
  expect(state()).toEqual(initial);
});
