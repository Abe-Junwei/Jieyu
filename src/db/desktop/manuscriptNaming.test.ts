import { expect, it } from 'vitest';
import { createDesktopClient } from './client';
import { callDesktopSession } from './desktopCall';
import { fixture } from './historyCoverage.fixture';
import { registerProjectAsset, type AssetSnapshot } from './projectAssets';
import type { MetadataSnapshot } from './metadataSnapshot';
import { manuscriptScope } from './sessionHistory';

function setup() {
  const f = fixture();
  const source = (name: string) => {
    const id = registerProjectAsset(f.db, { kind: 'media', id: f.media.id }, name);
    f.db.prepare("UPDATE project_assets SET media_qualification_status='ready' WHERE id=?").run(id);
    return id;
  };
  const calls: string[] = [];
  const client = createDesktopClient({
    async desktopCall(id, method, args) {
      calls.push(method);
      const result = await callDesktopSession(id, method, args);
      if (method === 'manuscripts.createConfigured') throw Error('lost');
      return result;
    },
  });
  const preview = (assetId: string | null, name?: string) =>
    client.previewManuscriptName(f.sessionId, name === undefined ? { assetId } : { assetId, name });
  const roles = [{ languageId: 'synthetic-fixture-language', orthographyId: null }];
  const save = (
    assetId: string | null,
    { name, sourceName }: { name: string; sourceName: string | null },
    op: string,
    mode: 'suggested' | 'manual' | 'prefilled' = 'suggested',
  ) =>
    client.createConfiguredManuscript(
      f.sessionId,
      {
        title: { und: name },
        mode: assetId === null ? 'text' : 'recording',
        assetId,
        naming: { mode, sourceName },
        objectLanguages: roles,
        workingLanguages: roles,
        newLanguages: [],
        fieldValues: {},
      },
      op,
    );
  return { f, source, calls, preview, save, client };
}

it('counts drafts by exact source even after a rename, replays a lost receipt and rejects competing previews', async () => {
  const { f, source, calls, preview, save, client } = setup();
  const asset = source('Story.wav');
  const preset = await client.editNamingPreset(
    f.sessionId,
    { action: 'create', name: 'Words', prefix: 'words', nextNumber: 39 },
    'words',
  );
  const initial = await preview(asset);
  expect(initial).toEqual({ sourceName: 'Story.wav', name: 'Story' });
  const first = await save(asset, initial, 'first');
  expect(calls.slice(-2)).toEqual(['manuscripts.createConfigured', 'units.inspectEdit']);
  await expect(save(asset, initial, 'race')).rejects.toThrow('naming preview stale');
  expect(calls.filter((v) => v === 'manuscripts.createConfigured')).toHaveLength(2);
  expect(
    f.db.prepare("SELECT 1 FROM edit_receipts WHERE operation_id='race'").get(),
  ).toBeUndefined();
  const id = first.manuscript.id;
  const m = f.call<MetadataSnapshot>('manuscripts.metadata.get', { id });
  f.call('manuscripts.metadata.update', {
    id,
    operationId: 'rename',
    expectedRevision: m.revision,
    expectedGeneration: m.lifecycleGeneration,
    patch: {
      title: 'Renamed',
      objectLanguages: m.objectLanguages,
      workingLanguages: m.workingLanguages,
      newLanguages: [],
    },
  });
  expect((await preview(asset)).name).toEqual('Story-01');
  await save(null, await preview(null, 'STORY-01'), 'manual', 'manual');
  const second = await preview(asset);
  expect(second.name).toEqual('Story-02');
  await save(asset, second, 'second');
  f.reopen();
  expect((await preview(asset)).name).toEqual('Story-03');
  expect(await client.listNamingPresets(f.sessionId)).toEqual([preset]);
  expect((await save(asset, initial, 'first')).manuscript.id).toBe(id);
  expect(f.call('manuscripts.list')).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ id, title: { und: 'Renamed' } }),
      expect.objectContaining({ assetId: asset, title: { und: 'Story-02' } }),
    ]),
  );
});
it('avoids occupied whole names, normalizes Unicode and refuses changed source names', async () => {
  const { f, source, preview, save } = setup();
  const asset = source('Café.wav');
  const manual = await preview(null, 'CAFE\u0301');
  expect(manual).toEqual({ name: 'CAFÉ', sourceName: null });
  await save(null, manual, 'text', 'manual');
  await expect(preview(asset, 'café')).rejects.toThrow('naming filename conflict');
  await expect(preview(null, 'CAFÉ.wav')).rejects.toThrow('naming filename conflict');
  const suggestion = await preview(asset);
  expect(suggestion.name).toEqual('Café (2)');
  const { asset: a } = f.call<AssetSnapshot>('assets.get', { assetId: asset });
  f.call('assets.patch', {
    assetId: asset,
    operationId: 'rename-source',
    assetExpectedRevision: a.metadata_revision,
    assetExpectedGeneration: a.lifecycle_generation,
    patch: { displayName: 'New.wav' },
  });
  await expect(save(asset, suggestion, 'stale')).rejects.toThrow('naming preview stale');
  expect((await preview(asset)).name).toBe('New');
  for (const invalid of ['', ' ', 'a/b', 'NUL', 'a.', 'x'.repeat(201)])
    await expect(preview(null, invalid)).rejects.toThrow('naming filename invalid');
});
it('reserves suffix space by code point only for suggested names', async () => {
  const { source, preview, save } = setup();
  const root = '𐀀'.repeat(200);
  const asset = source(root + '.wav');
  await save(asset, await preview(asset), 'long');
  expect((await preview(asset)).name).toEqual(root.slice(0, 394) + '-01');
});
it('blocks a redo when a new draft takes the old name', async () => {
  const { f, source, preview, save } = setup();
  const asset = source('Story.wav');
  const first = await save(asset, await preview(asset), 'initial');
  const scope = manuscriptScope(first.manuscript.id);
  const summary = () =>
    f.call<ReturnType<typeof import('./historyJump').readHistorySummary>>('history.readSummary', {
      scopeId: scope,
    });
  const frameId = summary().current;
  f.call('history.undo', f.request(scope, 'undo', 'undo'));
  const next = await save(null, await preview(null, 'story'), 'other', 'manual');
  const before = summary();
  expect(
    f.call('history.jump', {
      scopeId: scope,
      epoch: before.epoch,
      revisions: before.revisions,
      target: { kind: 'after', frameId },
      operationId: 'jump',
    }),
  ).toMatchObject({ status: 'blocked', reason: 'filenameConflict', frameId });
  expect(summary()).toEqual(before);
  expect(() => f.call('history.redo', f.request(scope, 'redo', 'redo'))).toThrow(
    'naming filename conflict',
  );
  f.call('history.undo', f.request(manuscriptScope(next.manuscript.id), 'undo', 'other-undo'));
  f.call('history.redo', f.request(scope, 'redo', 'redo-2'));
  expect((await preview(asset)).name).toEqual('Story-01');
});

it('does not copy a protected name via a second record or a stale preview', async () => {
  const { f, source, preview, save } = setup();
  const asset = source('Private.wav'),
    alias = source('Alias.wav');
  const suggestion = await preview(alias);
  f.db.prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')").run(asset);
  await expect(save(alias, suggestion, 'legacy', 'prefilled')).rejects.toThrow(
    'naming preview stale',
  );
  await expect(save(alias, suggestion, 'late')).rejects.toThrow('naming preview stale');
  for (const id of [alias, asset])
    expect(await preview(id)).toEqual({ name: '', sourceName: null });
  const manual = await preview(alias, 'Independent');
  expect(manual.sourceName).toBeNull();
  expect((await save(alias, manual, 'manual', 'manual')).manuscript.title.und).toBe('Independent');
});

it('tracks all live source bindings after a rename without charging cancelled previews', async () => {
  const { f, source, preview, save } = setup();
  const asset = source('Before.WAV');
  for (const op of ['one', 'two']) await save(asset, await preview(asset), op);
  const rename = (displayName: string) => {
    const { asset: a } = f.call<AssetSnapshot>('assets.get', { assetId: asset });
    return f.call('assets.patch', {
      assetId: asset,
      operationId: crypto.randomUUID(),
      assetExpectedRevision: a.metadata_revision,
      assetExpectedGeneration: a.lifecycle_generation,
      patch: { displayName },
    });
  };
  expect(() => rename('After.wav.WAV')).toThrow('naming filename invalid');
  expect(() => rename('A/B.WAV')).toThrow('naming filename invalid');
  rename('After.WAV');
  expect((await preview(asset)).name).toBe('After-02');
  expect((await preview(asset)).name).toBe('After-02');
  await save(asset, await preview(asset, 'Different'), 'three', 'manual');
  expect((await preview(asset)).name).toBe('After-03');
  source('Café.wav');
  expect(() => rename('CAFE\u0301.WAV')).toThrow('naming filename conflict');
  expect((await preview(asset)).sourceName).toBe('After.WAV');
  rename('AFTER.WAV');
  expect((await preview(asset)).sourceName).toBe('AFTER.WAV');
});

it('rejects a manuscript rename to an occupied material name, even after NFC and case folding', async () => {
  const { f, source, save, preview } = setup();
  const asset = source('Café.WAV');
  const id = (await save(asset, await preview(asset), 'own')).manuscript.id;
  const m = f.call<MetadataSnapshot>('manuscripts.metadata.get', { id });
  expect(() =>
    f.call('manuscripts.metadata.update', {
      id,
      operationId: 'collision',
      expectedRevision: m.revision,
      expectedGeneration: m.lifecycleGeneration,
      patch: {
        title: 'CAFE\u0301.wav',
        objectLanguages: m.objectLanguages,
        workingLanguages: m.workingLanguages,
        newLanguages: [],
      },
    }),
  ).toThrow('naming filename conflict');
  expect(f.call<MetadataSnapshot>('manuscripts.metadata.get', { id }).title).toEqual(m.title);
});
