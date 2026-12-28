import { formalPage, ReadDenied, StaleCursor } from '../../db/desktop/formalPage';
import { expect, it } from 'vitest';
import Ajv from 'ajv';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { callDesktopFixture } from '../../test/desktopLayerFixture';
import { createDesktopClient } from '../../db/desktop/client';
import { callDesktopSession } from '../../db/desktop/desktopCall';
import { tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession, openDesktopSession } from '../../db/desktop/projectSession';
import { runCli } from './runCli';

function fixture() {
  const folder = tempFolder('formal-cli-');
  const open = () => openDesktopSession(folder, [folder]).sessionId;
  const session = open();
  const client = createDesktopClient({
    desktopCall: async (id, method, args) => callDesktopSession(id, method, args),
  });
  const env = { version: '1', logs: folder, userData: folder, systemLocale: 'en-US' };
  function run(exit: number, ...args: string[]) {
    const r = runCli([...args, '--json'], env);
    expect(r.exitCode, r.stdout.slice(0, 120)).toBe(exit);
    expect(r.stderr).toBe('');
    expect(r.stdout).not.toContain(folder);
    return JSON.parse(r.stdout);
  }
  return { folder, session, open, client, run };
}
it('matches desktop manuscripts, layers, committed units, directory and roster after reopening', async () => {
  const { folder, session, client, run } = fixture();
  const title = { und: '  同名 · title  ' };
  const { id: m } = await client.createManuscript(session, { title });
  await client.createManuscript(session, { title });
  const { id: l } = callDesktopFixture(session, 'layers.create', {
    manuscriptId: m,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const first = await client.createUnit(session, {
    layerId: l,
    startMs: null,
    endMs: null,
    text: 'first',
  });
  await client.createUnit(session, { layerId: l, startMs: null, endMs: null, text: 'second' });
  const who = await client.createSpeaker(session, { name: 'secret-name' });
  await client.createSpeaker(session, { name: 'other' });
  callDesktopFixture(session, 'speakers.assign', { speakerId: who.id, unitIds: [first.id] });
  await client.patchSpeaker(session, {
    id: who.id,
    operationId: 'privacy',
    accessRights: { value: 'confidential', expectedRevision: 0 },
    pseudonym: { value: 'Alias', expectedRevision: 0 },
    phone: { value: 'private-phone', expectedRevision: 0 },
  });
  const basis = await client.prepareTextEdit(session, first.id, l);
  await client.putTextDraft(session, {
    ...basis,
    unitId: first.id,
    textLayerId: l,
    rawInput: 'private-draft',
  });
  const manuscripts = await client.listManuscripts(session),
    layers = await client.listLayers(session, m),
    units = await client.listUnits(session, l),
    speakers = await client.listSpeakers(session);
  const roster = callDesktopSession(session, 'speakers.list', {
    manuscriptId: m,
  }) as typeof speakers;
  expect(run(3, 'manuscripts.list', folder).error).toBe('busy');
  closeDesktopSession(session);
  const state = () => [readdirSync(folder), readFileSync(join(folder, 'project.sqlite'))];
  const initial = state();
  const ajv = new Ajv();
  for (const [command, scope, rows] of [
    ['manuscripts.list', [], manuscripts],
    ['layers.list', ['--manuscript', m], layers],
    ['units.list', ['--manuscript', m, '--layer', l], units],
    ['speakers.list', [], speakers],
    [
      'speakers.list',
      ['--manuscript', m],
      roster.filter((s) => s.manuscriptLastUsed !== undefined),
    ],
  ] as const) {
    const id = 'cli.' + command.split('.')[0];
    const spec = run(0, 'schema', id).capability;
    const accepts = ajv.compile(spec.inputSchema),
      emits = ajv.compile(spec.outputSchema);
    expect(accepts(spec.examples.valid)).toBe(true);
    expect(accepts(spec.examples.invalid)).toBe(false);
    const args = [command, folder, ...scope, '--limit', '1'];
    const items = [];
    let cursor: string | null = null;
    do {
      const page = run(0, ...args, ...(cursor ? ['--cursor', cursor] : []));
      expect(emits(page), JSON.stringify(emits.errors)).toBe(true);
      expect(page.total).toBe(rows.length);
      expect(page.truncated).toBe(Boolean(page.nextCursor));
      expect(JSON.stringify(page)).not.toMatch(
        /private-draft|secret-name|private-phone|draftText|searchName/,
      );
      items.push(...page.items);
      cursor = page.nextCursor;
      expect(items.length).toBeLessThanOrEqual(rows.length);
    } while (cursor);
    expect(items.map((row) => row.id)).toEqual(rows.map((row) => row.id));
    if (command === 'manuscripts.list') expect(items.map((x) => x.title)).toEqual([title, title]);
    if (command === 'units.list') expect(items.map((x) => x.text)).toEqual(['first', 'second']);
    if (command === 'speakers.list' && scope.length)
      expect(items).toEqual([{ id: who.id, name: 'Alias', code: who.code }]);
  }
  expect(state()).toEqual(initial);
});
it('refuses malformed scope, replay across projects and pages after access changes', async () => {
  const { folder, session, client, open, run } = fixture();
  const first = await client.createSpeaker(session, { name: 'revoked-name' });
  await client.createSpeaker(session, { name: 'other' });
  closeDesktopSession(session);
  const args = ['speakers.list', folder, '--limit', '1'];
  const chinese = runCli(['speakers.list', folder], {
    userData: folder,
    logs: folder,
    version: '1',
    systemLocale: 'zh-CN',
  });
  expect(chinese.stdout).toContain('列出项目说话人');
  const english = runCli(['units.list', folder], {
    userData: folder,
    logs: folder,
    version: '1',
    systemLocale: 'en-US',
  });
  expect(english.stdout).toBe('');
  expect(english.stderr).toContain('Invalid query');
  const cursor = run(0, ...args).nextCursor;
  expect(cursor).toBeTruthy();
  expect(run(2, ...args, '--project-id', 'wrong').error).toBe('denied');
  const request = { command: 'speakers.list' as const, limit: 1, cursor };
  expect(() => formalPage(folder, request, () => null)).toThrow(ReadDenied);
  expect(() => formalPage(folder, request, () => 'changed')).toThrow(StaleCursor);
  expect(run(0, ...args, '--cursor', cursor).items).toHaveLength(1);
  for (const extra of [
    ['--cursor', cursor + 'x'],
    ['--limit', '2'],
    ['--grantId', 'x'],
    ['--layer', 'x'],
    ['--entry', 'mcp'],
  ]) {
    expect(run(2, ...args, ...extra)).not.toHaveProperty('items');
  }
  for (const limit of ['0', '101', '-1', '1.5', '1e1'])
    run(2, 'speakers.list', folder, '--limit', limit);
  run(2, 'units.list', folder, '--layer', 'x');
  run(2, 'units.list', folder, '--manuscript', 'x', '--layer', 'y');
  run(2, 'manuscripts.list', folder, '--limit', '1', '--cursor', cursor);
  expect(run(2, 'speakers.list', folder, '--limit', '2', '--cursor', cursor).error).toBe(
    'staleCursor',
  );
  expect(
    run(2, ...args, '--cursor', cursor.slice(0, -1) + (cursor.endsWith('0') ? '1' : '0')).error,
  ).toBe('staleCursor');
  const other = fixture();
  closeDesktopSession(other.session);
  run(2, 'speakers.list', other.folder, '--limit', '1', '--cursor', cursor);
  const reopened = open();
  await client.patchSpeaker(reopened, {
    id: first.id,
    operationId: 'revoke',
    accessRights: { value: 'confidential', expectedRevision: 0 },
  });
  closeDesktopSession(reopened);
  const stale = run(2, ...args, '--cursor', cursor);
  expect(stale.error).toBe('staleCursor');
  expect(stale).not.toHaveProperty('items');
  expect(JSON.stringify(run(0, 'speakers.list', folder))).not.toContain('revoked-name');
});

it('publishes a title contract that accepts linguistic labels but rejects local paths', async () => {
  const { folder, session, client, run } = fixture();
  await client.createManuscript(session, { title: { und: '/ŋ/' } });
  closeDesktopSession(session);
  const validate = new Ajv().compile(run(0, 'schema', 'cli.manuscripts').capability.outputSchema);
  const page = run(0, 'manuscripts.list', folder);
  for (const und of [
    '/ŋ/',
    '/ə/ vs /ts/',
    '/t͡ʃ/ (initial)',
    '/a.b/',
    '/ŋ/→/n/',
    'A/B',
    'A / B',
    '/kʰ/ 的分布',
  ]) {
    page.items[0].title.und = und;
    expect(validate(page), und).toBe(true);
  }
  for (const und of [
    '/private/user/project',
    '/tmp/',
    '//host/share',
    '\\\\host\\share',
    '  c:/Users/test',
    'D:\\Folder\\file',
    'fIlE:///private/file',
    '../data/clip.wav',
    '~/private',
    '/ŋ/ /private/clip.wav',
    'See C:\\private\\file',
  ]) {
    page.items[0].title.und = und;
    expect(validate(page), und).toBe(false);
  }
});
