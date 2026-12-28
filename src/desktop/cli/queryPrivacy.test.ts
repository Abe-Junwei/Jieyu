import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture } from '../../db/desktop/historyCoverage.fixture';
import type { MetadataSnapshot } from '../../db/desktop/metadataSnapshot';
import type { MaterialEdit, MaterialOptions } from '../../db/desktop/materialTypes';
import { closeDesktopSession } from '../../db/desktop/projectSession';
import { runCli } from './runCli';

type Project = ReturnType<typeof fixture>;
function update(
  f: Project,
  kind: 'project' | 'manuscripts',
  title: string,
  material?: MaterialEdit,
) {
  const id = kind === 'project' ? f.projectScope.slice(8) : f.a.scope.slice(11);
  const { revision, lifecycleGeneration, objectLanguages, workingLanguages } =
    f.call<MetadataSnapshot>(kind + '.metadata.get', { id });
  f.call(kind + '.metadata.update', {
    id,
    expectedRevision: revision,
    ...(kind === 'manuscripts' && { expectedGeneration: lifecycleGeneration }),
    operationId: 'update-' + kind,
    patch: {
      title,
      objectLanguages,
      workingLanguages,
      newLanguages: [],
      ...(material && { material }),
    },
  });
  return id;
}

function query(f: Project, command: string, ...args: string[]) {
  const result = runCli([command, f.folder, ...args, '--json'], {
    userData: f.folder,
    logs: f.folder,
    systemLocale: 'en-US',
    version: '1',
  });
  expect(result.stderr).toBe('');
  expect(result.stdout).not.toContain('path-sentinel');
  expect(result.stdout).not.toContain(f.folder);
  return { code: result.exitCode, data: JSON.parse(result.stdout) };
}

it('keeps a stored absolute title out of the directory, metadata and overview after reopening', () => {
  const f = fixture();
  const title = '/private/path-sentinel/voice.wav';
  const id = update(f, 'manuscripts', title);
  f.reopen();
  expect(f.call('manuscripts.metadata.get', { id })).toMatchObject({ title: { und: title } });
  closeDesktopSession(f.sessionId);
  for (const [command, ...args] of [
    ['manuscripts.list'],
    ['manuscripts.metadata.get', '--manuscript', id],
    ['project.overview'],
  ] as const) {
    const result = query(f, command, ...args);
    expect(result.code).toBe(2);
    expect(result.data).toMatchObject({ error: 'invalidScope' });
    expect(result.data).not.toHaveProperty('items');
  }
});

it('reads shared phoneme keywords on other manuscripts and the original asset', () => {
  const f = fixture();
  const id = update(f, 'manuscripts', 'Fieldwork', {
    people: [],
    genres: [],
    keywords: ['kw'],
    newPeople: [],
    newTerms: [{ draftId: 'kw', kind: 'keyword', label: '/ŋ/' }],
    termRevisions: {},
  });
  f.reopen();
  const options = f.call<MaterialOptions>('material.options', { kind: 'manuscript', id });
  expect(options.terms).toContainEqual(expect.objectContaining({ label: '/ŋ/' }));
  closeDesktopSession(f.sessionId);
  for (const [kind, target] of [
    ['manuscript', id],
    ['manuscript', f.b.scope.slice(11)],
    ['asset', options.source!.assetId],
  ] as const) {
    const { code, data } = query(f, 'material.options', '--kind', kind, '--id', target);
    expect(code).toBe(0);
    expect(data.items[0].terms).toEqual(options.terms);
  }
});

it('keeps phoneme titles and named presets through discovery, paging and preview', () => {
  const f = fixture();
  const title = '/ŋ/ 的分布';
  update(f, 'project', title);
  const id = update(f, 'manuscripts', '/ts/ contrasts');
  for (const [name, prefix] of [
    ['Normal', 'pic'],
    ['/ŋ/ 音系', 'nas'],
  ] as const)
    f.call('naming.edit', { action: 'create', name, prefix, nextNumber: 9, operationId: prefix });
  f.reopen();
  const presets = f.call<{ id: string; name: string }[]>('naming.list');
  expect(presets[0]!.name).toBe('/ŋ/ 音系');
  closeDesktopSession(f.sessionId);
  const bytes = () => readFileSync(join(f.folder, 'project.sqlite'));
  const before = bytes();
  const first = query(f, 'naming.list', '--limit', '1').data;
  expect(first.total).toBe(2);
  const second = query(f, 'naming.list', '--limit', '1', '--cursor', first.nextCursor).data;
  expect([...first.items, ...second.items]).toEqual(presets);
  const preview = query(
    f,
    'naming.preview',
    '--preset',
    first.items[0].id,
    '--filename',
    'Sample.PNG',
  );
  expect(preview.data.items).toMatchObject([{ number: 9, displayName: 'nas0009.png' }]);
  for (const command of ['project.get', 'project.metadata.get'])
    expect(query(f, command).data.items).toMatchObject([{ title: { und: title } }]);
  const overview = query(f, 'project.overview').data.items[0];
  expect(overview.project.title.und).toBe(title);
  expect(overview.manuscripts).toContainEqual(
    expect.objectContaining({ id, title: { und: '/ts/ contrasts' } }),
  );
  expect(query(f, 'manuscripts.list').data.items).toContainEqual({
    id,
    title: { und: '/ts/ contrasts' },
  });
  expect(query(f, 'manuscripts.metadata.get', '--manuscript', id).data.items[0].title.und).toBe(
    '/ts/ contrasts',
  );
  expect(bytes().equals(before)).toBe(true);
});

it('preserves desktop target IDs and exact counts for phoneme searches and references', () => {
  const f = fixture();
  f.call('units.updateText', { unitId: f.a.unit.id, text: '/ŋ/' });
  f.call('units.updateText', { unitId: f.b.unit.id, text: '/ŋ/ vs /n/' });
  const { id } = f.call<{ id: string }>('customFields.createDefinition', {
    operationId: 'field',
    targetType: 'manuscript',
    name: { und: '/ŋ/' },
    fieldType: 'ref',
    targetTypes: ['unit'],
    cardinality: 'one',
  });
  f.reopen();
  const desktop = f.call<{ entries: { target: { id: string }; label: { und: string } }[] }>(
    'assets.targets',
    { kind: 'unit', query: 'ŋ', offset: 0 },
  ).entries;
  expect(desktop).toHaveLength(2);
  closeDesktopSession(f.sessionId);
  const page = (...args: string[]) =>
    query(f, 'assets.targets', '--kind', 'unit', '--query', 'ŋ', '--limit', '1', ...args).data;
  const first = page();
  expect(first).toMatchObject({ total: 2, totalExact: true, truncated: true });
  expect([...first.items, ...page('--cursor', first.nextCursor).items]).toMatchObject(
    desktop.map((row) => ({ id: row.target.id, label: row.label.und })),
  );
  expect(query(f, 'customFields.listDefinitions').data.items).toMatchObject([
    { name: { und: '/ŋ/' } },
  ]);
  const refs = query(f, 'customFields.searchReferences', '--definition', id, '--query', 'ŋ').data
    .items;
  expect(refs).toMatchObject(
    desktop.map((row) => ({ ref: { targetId: row.target.id }, label: row.label })),
  );
});

it('does not recover a file URI through the source of an otherwise visible manuscript', () => {
  const f = fixture();
  const id = f.a.scope.slice(11);
  const { source } = f.call<MetadataSnapshot>('manuscripts.metadata.get', { id });
  // Simulate a legacy display name outside current file name validation.
  f.db
    .prepare('UPDATE project_assets SET display_name=? WHERE id=?')
    .run('记录：（FiLe:path-sentinel.wav）', source!.assetId);
  f.reopen();
  closeDesktopSession(f.sessionId);
  expect(query(f, 'manuscripts.metadata.get', '--manuscript', id).data.items[0].source).toBeNull();
  expect(query(f, 'media.list').data.total).toBe(0);
  expect(query(f, 'assets.catalog').data.total).toBe(0);
  expect(query(f, 'naming.previewManuscript', '--asset', source!.assetId).code).toBe(2);
});

it('does not expose stored paths through alternate layer, speaker, note and transcript queries', () => {
  const f = fixture();
  const { layerId, id: unitId } = f.a.unit;
  f.call('layers.rename', {
    id: layerId,
    name: { und: 'C:\\path-sentinel\\audio.wav' },
    operationId: 'rename',
  });
  f.call('speakers.create', { name: '\\\\server\\path-sentinel', operationId: 'person' });
  f.call('notes.create', {
    anchor: { kind: 'unit', unitId },
    content: { und: 'file:///path-sentinel/notes' },
  });
  f.call('units.updateText', { unitId, text: '/private/path-sentinel/audio.wav' });
  f.reopen();
  closeDesktopSession(f.sessionId);
  const m = ['--manuscript', f.a.scope.slice(11)];
  const layer = [...m, '--layer', layerId];
  const unit = [...layer, '--unit', unitId];
  expect(query(f, 'speakers.list').data.items).toMatchObject([{ name: '' }]);
  expect(query(f, 'participants.directory').data.items).toMatchObject([{ name: null }]);
  for (const [command, ...args] of [
    ['layers.list', ...m],
    ['layers.metadata.get', ...layer],
    ['notes.list', ...unit],
    ['units.list', ...layer],
    ['units.record.get', ...unit],
  ] as const) {
    const { code, data } = query(f, command, ...args);
    expect(code, command).not.toBe(0);
    expect(data).not.toHaveProperty('items');
  }
});

it('keeps phoneme labels on language, layer, speaker, note, recording and point results', () => {
  const f = fixture();
  const manuscriptId = f.a.scope.slice(11);
  const { layerId, id: unitId } = f.a.unit;
  const name = { und: '/ə/' };
  const languageId = 'synthetic-fixture-language';
  f.call('catalog.updateLanguage', {
    id: languageId,
    locale: 'und',
    value: name.und,
    operationId: 'language',
  });
  f.call('layers.rename', { id: layerId, name, operationId: 'rename' });
  f.call('speakers.create', { name: name.und, operationId: 'person' });
  f.call('notes.create', { anchor: { kind: 'unit', unitId }, content: name });
  f.call('units.updateText', { unitId, text: '/ə/ and /ŋ/' });
  const point = f.call<{ id: string }>('layers.create', {
    manuscriptId,
    key: 'point',
    name: { und: 'Events' },
    tierType: 'time-aligned',
    contentType: 'point',
  });
  f.call('points.create', { layerId: point.id, label: name.und, timeMs: 400 });
  const { audioLayerId } = f.call<{ audioLayerId: string }>('recordings.createPair', {
    hostLayerId: layerId,
    kind: 'voice',
    audioName: { und: 'Audio' },
    textName: { und: 'Words' },
  });
  f.reopen();
  closeDesktopSession(f.sessionId);
  const m = ['--manuscript', manuscriptId];
  const layer = [...m, '--layer', layerId];
  const unit = [...layer, '--unit', unitId];
  const items = (command: string, ...args: string[]) => query(f, command, ...args).data.items;
  expect(items('catalog.listLanguages')).toMatchObject([{ name }]);
  expect(items('catalog.getLanguage', '--language', languageId)).toMatchObject([{ name }]);
  expect(items('layers.list', ...m)).toContainEqual(expect.objectContaining({ id: layerId, name }));
  expect(items('layers.metadata.get', ...layer)[0].metadata.name).toEqual(name);
  expect(items('speakers.list')[0].name).toBe(name.und);
  expect(items('participants.directory')[0].name).toBe(name.und);
  expect(items('notes.list', ...unit)[0].content).toEqual(name);
  expect(items('units.list', ...layer)[0].text).toBe('/ə/ and /ŋ/');
  expect(items('points.list', ...m)[0].label).toBe(name.und);
  expect(items('recordings.listTargets', ...m, '--layer', audioLayerId)).toContainEqual(
    expect.objectContaining({ id: layerId, name }),
  );
});

it('does not count targets matched only by a hidden title or a hidden reference label', () => {
  const f = fixture();
  update(f, 'manuscripts', '记录：“/private/path-sentinel/source.wav”');
  f.call('units.updateText', { unitId: f.a.unit.id, text: '/ə/' });
  const { id } = f.call<{ id: string }>('customFields.createDefinition', {
    operationId: 'search',
    targetType: 'manuscript',
    name: { und: 'Targets' },
    fieldType: 'ref',
    targetTypes: ['unit', 'manuscript'],
    cardinality: 'one',
  });
  f.reopen();
  closeDesktopSession(f.sessionId);
  for (const [command, ...scope] of [
    ['assets.targets', '--kind', 'unit'],
    ['customFields.searchReferences', '--definition', id],
  ] as const) {
    const find = (term: string) => query(f, command, ...scope, '--query', term).data;
    expect(find('path-sentinel')).toMatchObject({ items: [], total: 0, totalExact: true });
    expect(find('ə')).toMatchObject({ total: 1, totalExact: true });
  }
});
