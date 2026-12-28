import { expect, it } from 'vitest';
import Ajv from 'ajv';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fixture } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession } from '../../db/desktop/projectSession';
import { CreationCatalog } from '../creationCatalog';
import { runDesktopCli } from './runCli';

const catalogRoot = resolve('public/data/language-support');
async function run(code: number, ...args: string[]) {
  const result = await runDesktopCli([...args, '--json'], {
    version: '1',
    logs: 'private',
    systemLocale: 'en-US',
    userData: 'private',
    catalogRoot,
  });
  expect(result.exitCode, result.stdout.slice(0, 100)).toBe(code);
  expect(result.stderr).toBe('');
  expect(result.stdout).not.toMatch(/private|hidden-sentinel|jieyu-history-coverage/);
  return JSON.parse(result.stdout);
}
it('uses only the installed creation catalog, with desktop ranking, locale and page boundaries', async () => {
  const schema = (await run(0, 'schema', 'cli.creationCatalog')).capability;
  const validate = new Ajv().compile(schema.outputSchema);
  for (const query of ['英语', '']) {
    const page = await new CreationCatalog(catalogRoot).search({ query, locale: 'zh-CN' });
    const result = await run(0, schema.command, '--locale', 'zh-CN', '--query', query);
    expect(validate(result)).toBe(true);
    expect(result.items.map((i: { id: string }) => i.id)).toEqual(
      page.entries.map((i) => i.draftId),
    );
    expect(result.total).toBe(page.total);
    if (!query) {
      expect(result.nextOffset).toBe(40);
      const second = await run(0, schema.command, '--locale', 'zh-CN', '--offset', '40');
      expect(second.items[0].id).toBe(
        (await new CreationCatalog(catalogRoot).search({ query, locale: 'zh-CN', offset: 40 }))
          .entries[0]?.draftId,
      );
    }
  }
  for (const args of [
    ['--locale', '../private'],
    ['--offset', '-1'],
    ['--query', 'x', '--query', 'y'],
    ['--project', 'private'],
  ])
    await run(2, schema.command, ...args);
});
it('filters saved segments and active notes in desktop order without exposing drafts, hidden paths or other manuscripts', async () => {
  const f = fixture(),
    a = f.a.unit,
    m = f.a.scope.slice(11);
  const args = ['workspace.filterSegments', f.folder, '--manuscript', m];
  const second = f.call<{ id: string }>('units.create', {
    layerId: a.layerId,
    startMs: 1000,
    endMs: 1500,
    text: 'A second',
  });
  f.call('units.create', {
    layerId: a.layerId,
    startMs: 1500,
    endMs: 2000,
    text: '/Users/hidden-sentinel/audio.wav',
  });
  f.call('notes.create', {
    anchor: { kind: 'unit', unitId: a.id },
    content: { und: 'hidden-sentinel' },
  });
  const speaker = f.call<{ id: string }>('speakers.create', {
    operationId: 's',
    name: 'hidden-sentinel',
  });
  f.call('speakers.assign', { speakerId: speaker.id, unitIds: [a.id] });
  await run(3, ...args);
  f.reopen();
  closeDesktopSession(f.sessionId);
  const file = join(f.folder, 'project.sqlite'),
    before = readFileSync(file);
  const schema = (await run(0, 'schema', 'cli.filterSegments')).capability;
  const first = await run(0, ...args, '--query', 'a', '--limit', '1');
  expect(new Ajv().compile(schema.outputSchema)(first)).toBe(true);
  expect(first).toMatchObject({ total: 2, items: [{ unitId: a.id }] });
  expect(
    (await run(0, ...args, '--query', 'a', '--limit', '1', '--cursor', first.nextCursor)).items[0]
      .unitId,
  ).toBe(second.id);
  expect(
    (await run(2, ...args, '--query', 'b', '--limit', '1', '--cursor', first.nextCursor)).error,
  ).toBe('staleCursor');
  expect(
    (await run(0, ...args, '--speakers', speaker.id, '--notes', 'present')).items,
  ).toMatchObject([{ unitId: a.id }]);
  expect((await run(0, ...args, '--query', 'hidden-sentinel')).total).toBe(0);
  expect((await run(0, ...args, '--query', 'B')).total).toBe(0);
  await run(2, ...args, '--layers', f.b.unit.layerId);
  await run(2, ...args, '--project-id', 'other');
  await run(2, ...args, '--notes', 'oops');
  expect(readFileSync(file).equals(before)).toBe(true);
});

it('counts only public matches across punctuation and keeps phonemes searchable', async () => {
  const f = fixture(),
    args = ['workspace.filterSegments', f.folder, '--manuscript', f.a.scope.slice(11)];
  const texts = [
    '记录：/Users/hidden-sentinel/x',
    'see (file:///tmp/hidden-sentinel)',
    '“C:\\hidden-sentinel\\x”',
    '位置（\\\\server\\hidden-sentinel）',
    '"/tmp/hidden-sentinel"',
    "tag='/tmp/hidden-sentinel'",
    'X,/home/hidden-sentinel',
    '（/ŋ/） /ts/ A / B',
  ];
  texts.forEach((text, i) =>
    f.call('units.create', {
      layerId: f.a.unit.layerId,
      startMs: 1000 + i * 100,
      endMs: 1100 + i * 100,
      text,
    }),
  );
  f.reopen();
  closeDesktopSession(f.sessionId);
  expect(await run(0, ...args, '--query', 'hidden-sentinel', '--limit', '1')).toMatchObject({
    items: [],
    total: 0,
    nextCursor: null,
    truncated: false,
  });
  for (const term of ['ŋ', '/ts/', 'A / B'])
    expect((await run(0, ...args, '--query', term)).total).toBe(1);
});

it('publishes desktop counts on empty documents, zero hits and every page of folded matches', async () => {
  const f = fixture(),
    a = f.a.unit;
  const empty = f.call<{ id: string }>('manuscripts.create', {
    title: { und: 'Empty' },
    mediaId: f.media.id,
  });
  const speaker = f.call<{ id: string }>('speakers.create', {
    operationId: 'speaker',
    name: 'Person',
  });
  f.call('speakers.assign', { speakerId: speaker.id, unitIds: [a.id] });
  f.call('units.create', {
    layerId: a.layerId,
    startMs: 1000,
    endMs: 1500,
    text: 'Another',
    parentUnitId: a.id,
    speakerId: speaker.id,
  });
  f.reopen();
  closeDesktopSession(f.sessionId);
  const schema = (await run(0, 'schema', 'cli.filterSegments')).capability;
  const validate = new Ajv().compile(schema.outputSchema);
  const search = async (id: string, ...args: string[]) => {
    const page = await run(0, schema.command, f.folder, '--manuscript', id, ...args);
    expect(validate(page)).toBe(true);
    return page;
  };
  expect(await search(empty.id, '--query', 'absent')).toMatchObject({
    items: [],
    total: 0,
    hitCount: 0,
    totalCount: 0,
  });
  const m = f.a.scope.slice(11);
  expect(await search(m, '--query', 'absent')).toMatchObject({
    items: [],
    total: 0,
    hitCount: 0,
    totalCount: 2,
  });
  const byPerson = ['--speakers', speaker.id, '--notes', 'absent', '--limit', '1'];
  expect(await search(m, ...byPerson, '--query', 'absent')).toMatchObject({
    total: 0,
    hitCount: 0,
    totalCount: 1,
  });
  expect(await search(m, '--recipients', '@none')).toMatchObject({
    total: 2,
    hitCount: 1,
    totalCount: 1,
  });
  const first = await search(m, ...byPerson);
  expect(first).toMatchObject({ total: 2, hitCount: 1, totalCount: 1, truncated: true });
  const second = await search(m, ...byPerson, '--cursor', first.nextCursor);
  expect(second).toMatchObject({ total: 2, hitCount: 1, totalCount: 1, truncated: false });
  expect(second.items[0].unitId).not.toBe(first.items[0].unitId);
});
