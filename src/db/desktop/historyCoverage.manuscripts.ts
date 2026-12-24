import { captureCoverage } from './historyCoverage.cases';
import { readProjectCenter, purgeProjectCenterItem } from './projectCenterAccess';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { assetBytesHash } from './projectAssetFiles';
import { change } from './historyCoverage.layers';
import { expect, it } from 'vitest';
import { exportDesktopJym, importDesktopJym } from './projectExchange';
import { readMetadata, type MetadataSnapshot } from './metadataSnapshot';
import { openProject } from './openProject';
import { fixture, linkSharedAsset, tempFolder } from './historyCoverage.fixture';
import { readEffect } from './historyCoverage.queries';
import type { VerifyCoverageEffect } from './historyCoverage.cases';

function removed() {
  const f = fixture(),
    id = f.c.scope.slice(11);
  f.call('manuscripts.delete', { id });
  return { f, id };
}
export function replacement(f: ReturnType<typeof fixture>) {
  const bytes = Buffer.from('alternate');
  writeFileSync(join(f.folder, 'alternate.wav'), bytes);
  const media = f.call<{ id: string }>('media.create', {
    relpath: 'alternate.wav',
    sha256: assetBytesHash(bytes),
    duration: 2,
  });
  const { id: assetId } = f.db
    .prepare('SELECT id FROM project_assets WHERE media_id=?')
    .get(media.id) as { id: string };
  return { media, params: { id: f.a.scope.slice(11), assetId, intent: 'sameRecordingVersion' } };
}
function currentMedia(f: ReturnType<typeof fixture>, id: string) {
  return f
    .call<Array<{ id: string; mediaId: string | null }>>('manuscripts.list')
    .find((m) => m.id === id)!.mediaId;
}
export const coverageScenarios = {
  'manuscripts.purge|expired|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.scope.slice(11);
    const { assetId } = linkSharedAsset(f);
    f.call('manuscripts.delete', { id });
    const before = f.histories();
    expect(() => f.call('manuscripts.purge', { id })).toThrow('reminder has not been shown');
    expect(f.histories()).toEqual(before);
    f.call('manuscripts.showReminder', { id });
    expect(() => f.call('manuscripts.purge', { id })).toThrow('retention window');
    f.db
      .prepare('UPDATE manuscripts SET retain_until=?,reminder_shown_at=? WHERE id=?')
      .run('2020-01-01T00:00:00.000Z', '2020-01-01T00:00:00.000Z', id);
    const remaining = f.histories();
    delete remaining[f.a.scope];
    for (const book of Object.values(remaining)) {
      const size = book.undo.length + book.redo.length;
      for (const stack of ['undo', 'redo'] as const)
        book[stack] = book[stack].filter((frame) => !frame.scopeIds.includes(f.a.scope));
      if (size !== book.undo.length + book.redo.length) book.revision++;
    }
    const exists = () =>
      f.db.prepare('SELECT id FROM manuscripts WHERE id=?').get(id) !== undefined;
    const capture = () => {
      const value = exists();
      const histories = value
        ? f.histories()
        : {
            [f.projectScope]: f.state(f.projectScope),
            [f.b.scope]: f.state(f.b.scope),
            [f.c.scope]: f.state(f.c.scope),
          };
      return captureCoverage(f.db, value, histories);
    };
    expect(
      verify({
        db: f.db,
        sessionId: f.sessionId,
        input: { id },
        capture,
        remaining,
        expected: { ...f.expected, value: false },
      }),
    ).toEqual({ id });
    expect(
      f.db
        .prepare(
          'SELECT manuscript_id FROM project_asset_links WHERE asset_id=? AND manuscript_id IS NOT NULL',
        )
        .all(assetId),
    ).toEqual([{ manuscript_id: f.b.scope.slice(11) }]);
    f.call('history.undo', f.request(f.c.scope, 'undo', 'independent'));
    f.call('history.redo', f.request(f.c.scope, 'redo', 'independent-redo'));
    f.reopen();
    expect(exists()).toBe(false);
    expect(f.call('units.get', { id: f.c.unit.id })).toMatchObject({ text: 'C' });
  },

  'manuscripts.retime|timed|desktop:call': (verify) => {
    const f = fixture(),
      manuscriptId = f.a.scope.slice(11);
    const c = change(
      f,
      { manuscriptId, offsetMs: 100, scale: 1 },
      () => f.call<{ endMs: number }>('units.get', { id: f.a.unit.id }).endMs,
      1100,
      'retime',
    );
    expect(verify(c.effect)).toEqual({ count: 1 });
    c.replay(() => f.call('manuscripts.retime', c.effect.input));
  },
  'manuscripts.attachMedia|replacement|desktop:call': (verify) => {
    const f = fixture(),
      { params, media } = replacement(f);
    const { baseline } = f.call<{ baseline: string }>('manuscripts.attachMediaPreview', params);
    const c = change(
      f,
      { ...params, baseline, confirmed: true },
      () => currentMedia(f, params.id),
      media.id,
      'attachMedia',
    );
    expect(verify(c.effect)).toMatchObject({ mediaId: media.id });
    c.replay(() => f.call('manuscripts.attachMedia', c.effect.input));
  },
  'manuscripts.detachMedia|timed|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.scope.slice(11);
    const { baseline } = f.call<{ baseline: string }>('manuscripts.detachMediaPreview', { id });
    const c = change(f, { id, baseline }, () => currentMedia(f, id), null, 'detachMedia');
    expect(verify(c.effect)).toMatchObject({ mediaId: null });
    c.replay(() => f.call('manuscripts.detachMedia', c.effect.input));
  },

  'manuscripts.attachMediaPreview|replacement|desktop:call': (verify) => {
    const f = fixture(),
      { params, media } = replacement(f);
    expect(verify(readEffect(f, params))).toMatchObject({
      ...params,
      mediaId: media.id,
      baseline: expect.any(String),
    });
    expect(f.call('manuscripts.list')).toHaveLength(3);
  },
  'manuscripts.detachMediaPreview|timed|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.scope.slice(11);
    expect(verify(readEffect(f, { id }))).toMatchObject({
      id,
      timedUnitCount: 1,
      pointCount: 0,
      baseline: expect.any(String),
    });
    expect(f.call('manuscripts.list')).toHaveLength(3);
  },

  'manuscripts.delete|retained|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.scope.slice(11);
    const c = change(
      f,
      { id, expectedGeneration: 0 },
      () => f.call<{ alreadyDeleted: boolean }>('manuscripts.previewDelete', { id }).alreadyDeleted,
      true,
      'manuscriptLifecycle',
    );
    expect(verify(c.effect)).toMatchObject({ id, lifecycleGeneration: 1 });
    c.replay(() => f.call('manuscripts.delete', c.effect.input));
    expect(f.call('manuscripts.listDeleted')).toMatchObject([{ id, lifecycleGeneration: 3 }]);
  },
  'manuscripts.restore|retained|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.scope.slice(11);
    f.call('manuscripts.delete', { id });
    const reminder = f.call('manuscripts.showReminder', { id });
    const c = change(
      f,
      { id },
      () => f.call<{ alreadyDeleted: boolean }>('manuscripts.previewDelete', { id }).alreadyDeleted,
      false,
      'manuscriptLifecycle',
    );
    expect(verify(c.effect)).toMatchObject({ id, lifecycleGeneration: 2 });
    const saved = c.effect.capture();
    f.call('manuscripts.restore', c.effect.input);
    expect(c.effect.capture()).toEqual(saved);
    f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-restore'));
    expect(f.call('manuscripts.listDeleted')).toMatchObject([reminder]);
    f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-delete'));
    expect(f.call('manuscripts.listDeleted')).toEqual([]);
    f.call('history.redo', f.request(f.a.scope, 'redo', 'redo-delete'));
    expect(f.call('manuscripts.listDeleted')).toMatchObject([reminder]);
    f.call('history.redo', f.request(f.a.scope, 'redo', 'redo-restore'));
    f.reopen();
    expect(f.call('manuscripts.listDeleted')).toEqual([]);
    expect(f.call('manuscripts.previewDelete', { id })).toMatchObject({
      lifecycleGeneration: 6,
      alreadyDeleted: false,
    });
  },

  'manuscripts.list|active|desktop:call': (verify) => {
    const { f, id } = removed();
    const active = verify(readEffect(f));
    expect(active).toHaveLength(2);
    expect(active).toEqual(
      expect.arrayContaining(
        [f.a, f.b].map((item) =>
          expect.objectContaining({ id: item.scope.slice(11), mediaId: f.media.id }),
        ),
      ),
    );
    expect(f.call('manuscripts.listDeleted')).toMatchObject([{ id }]);
  },
  'manuscripts.listDeleted|retained|desktop:call': (verify) => {
    const { f, id } = removed();
    expect(verify(readEffect(f))).toMatchObject([
      {
        id,
        mediaId: f.media.id,
        lifecycleGeneration: 1,
        deletedAt: expect.any(String),
        retainUntil: expect.any(String),
      },
    ]);
    expect(f.call('manuscripts.previewDelete', { id })).toMatchObject({ alreadyDeleted: true });
  },
  'manuscripts.previewDelete|linked|desktop:call': (verify) => {
    const f = fixture(),
      id = f.a.scope.slice(11);
    expect(verify(readEffect(f, { id }))).toMatchObject({
      id,
      alreadyDeleted: false,
      lifecycleGeneration: 0,
      running: false,
      mediaId: f.media.id,
      mediaRelpath: 'audio.wav',
    });
    expect(f.call('manuscripts.listDeleted')).toEqual([]);
  },
} satisfies Record<string, (verify: VerifyCoverageEffect) => void>;

it('does not hide shared media when a second manuscript has been restored', () => {
  const f = fixture(),
    id = f.a.scope.slice(11);
  f.call('media.delete', { id: f.media.id });
  f.call('manuscripts.restore', { id });
  f.call('manuscripts.restore', { id: f.b.scope.slice(11) });
  const before = f.histories();
  expect(() => f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-first-restore'))).toThrow(
    /stale/,
  );
  expect(f.histories()).toEqual(before);
  expect(f.call('media.list')).toMatchObject([{ id: f.media.id }]);
  expect(f.call('manuscripts.list')).toHaveLength(2);
  f.call('history.undo', f.request(f.b.scope, 'undo', 'undo-other-restore'));
  f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-first-restore'));
  expect(f.call('media.list')).toEqual([]);
  f.call('history.undo', f.request(f.projectScope, 'undo', 'undo-media-delete'));
  expect(f.call('manuscripts.list')).toHaveLength(3);
});

it('keeps retime generations across consecutive edits and refuses changed timings', () => {
  const f = fixture(),
    manuscriptId = f.a.scope.slice(11);
  const retime = (offsetMs: number) =>
    f.call('manuscripts.retime', { manuscriptId, offsetMs, scale: 1 });
  const end = () => f.call<{ endMs: number }>('units.get', { id: f.a.unit.id }).endMs;
  const initial = f.histories();
  expect(retime(0)).toEqual({ count: 0 });
  expect(f.histories()).toEqual(initial);
  retime(100);
  retime(200);
  for (const [direction, expected] of [
    ['undo', 1100],
    ['undo', 1000],
    ['redo', 1100],
    ['redo', 1300],
  ] as const) {
    f.call('history.' + direction, f.request(f.a.scope, direction, direction + expected));
    expect(end()).toBe(expected);
  }
  const before = f.histories();
  f.db.prepare('UPDATE units SET end_ms=1400 WHERE id=?').run(f.a.unit.id);
  expect(() => f.call('history.undo', f.request(f.a.scope, 'undo', 'changed'))).toThrow();
  expect(end()).toBe(1400);
  expect(f.histories()).toEqual(before);
});

it('keeps history on stale manual confirmation and removes the live book on success', async () => {
  const f = fixture(),
    id = f.a.scope.slice(11);
  const entry = {
    projectId: f.projectScope.slice(8),
    absolutePath: f.folder,
    displayTitle: { und: 'Test' },
    lastOpenedAt: new Date().toISOString(),
  };
  f.call('manuscripts.delete', { id });
  const item = readProjectCenter(entry).deleted.find((row) => row.id === id)!;
  const before = f.histories();
  await expect(
    purgeProjectCenterItem(entry, 'manuscript', id, { ...item.version!, generation: 0 }, undefined),
  ).rejects.toThrow('lifecycle changed');
  expect(f.histories()).toEqual(before);
  expect(await purgeProjectCenterItem(entry, 'manuscript', id, item.version!, undefined)).toBe(
    f.sessionId,
  );
  expect(readProjectCenter(entry).deleted).toEqual([]);
  expect(f.state(f.b.scope)).toEqual(before[f.b.scope]);
  f.call('history.redo', f.request(f.b.scope, 'redo', 'survives-manual'));
  expect(f.call('units.get', { id: f.b.unit.id })).toMatchObject({ skipProcessing: true });
});

it('preserves creation time and metadata history across a source replacement and its reversal', () => {
  verifySourceHistory(false);
});
it('keeps the protected source identity for undo after a source replacement without exposing its name', () => {
  verifySourceHistory(true);
});
function verifySourceHistory(protectedSource: boolean) {
  const f = fixture();
  const { params } = replacement(f);
  const { id } = params;
  const read = () => f.call<MetadataSnapshot>('manuscripts.metadata.get', { id });
  if (protectedSource) {
    const { assetId } = read().source!;
    f.db
      .prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')")
      .run(assetId);
    expect(read().source).toBeNull();
  }
  const initial = read();
  const patch = {
    title: 'Before replacement',
    description: 'Context',
    objectLanguages: initial.objectLanguages,
    workingLanguages: initial.workingLanguages,
    newLanguages: [],
  };
  const result = f.call<MetadataSnapshot>('manuscripts.metadata.update', {
    id,
    operationId: 'context',
    patch,
    expectedRevision: initial.revision,
    expectedGeneration: initial.lifecycleGeneration,
  });
  expect(result.source).toEqual(initial.source);
  const saved = read();
  const { baseline } = f.call<{ baseline: string }>('manuscripts.attachMediaPreview', params);
  f.call('manuscripts.attachMedia', {
    ...params,
    baseline,
    confirmed: true,
    operationId: 'switch',
  });
  expect(read()).toMatchObject({
    createdAt: initial.createdAt,
    source: { assetId: params.assetId },
  });
  f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-switch'));
  expect(read()).toMatchObject({ createdAt: initial.createdAt, source: initial.source });
  expect(() =>
    f.call('manuscripts.metadata.update', {
      id,
      operationId: 'stale',
      patch,
      expectedRevision: saved.revision,
      expectedGeneration: saved.lifecycleGeneration,
    }),
  ).toThrow('lifecycle');
  f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-context'));
  expect(read()).toMatchObject({
    title: initial.title,
    description: null,
    createdAt: initial.createdAt,
  });
  f.call('history.redo', f.request(f.a.scope, 'redo', 'redo-context'));
  f.call('history.redo', f.request(f.a.scope, 'redo', 'redo-switch'));
  f.reopen();
  expect(read()).toMatchObject({
    title: saved.title,
    description: saved.description,
    createdAt: initial.createdAt,
    source: { assetId: params.assetId },
  });
  const backup = tempFolder('after-replacement-');
  importDesktopJym(backup, exportDesktopJym(f.db, f.folder, 'backup'));
  const restored = openProject(backup);
  try {
    expect(readMetadata(restored.db, 'manuscript', id)).toEqual(read());
  } finally {
    restored.close();
  }
}

it('replays only the current visible label of the original manuscript source without rewriting the receipt', () => {
  const f = fixture();
  const { params } = replacement(f);
  const { id } = params;
  const initial = f.call<MetadataSnapshot>('manuscripts.metadata.get', { id });
  const { assetId } = initial.source!;
  const input = {
    id,
    expectedRevision: initial.revision,
    expectedGeneration: initial.lifecycleGeneration,
    operationId: 'context-rename',
    patch: {
      title: 'Committed edit',
      objectLanguages: initial.objectLanguages,
      workingLanguages: initial.workingLanguages,
      newLanguages: [],
    },
  };
  const submit = () => f.call<MetadataSnapshot>('manuscripts.metadata.update', input);
  const saved = submit();
  const stored = () =>
    f.db
      .prepare('SELECT result_json FROM edit_receipts WHERE operation_id=?')
      .get(input.operationId);
  const before = stored();
  const check = (source: MetadataSnapshot['source']) => {
    const expected = { ...saved, source };
    expect(submit()).toEqual(expected);
    expect(
      f.call('units.inspectEdit', {
        kind: 'manuscriptMetadata',
        operationId: input.operationId,
        payload: input,
      }),
    ).toEqual({ status: 'committed', result: expected });
    expect(stored()).toEqual(before);
  };
  const { asset } = f.call<import('./projectAssets').AssetSnapshot>('assets.get', { assetId });
  f.call('assets.patch', {
    assetId,
    assetExpectedGeneration: asset.lifecycle_generation,
    assetExpectedRevision: asset.metadata_revision,
    operationId: 'rename-media',
    patch: { displayName: 'current.wav' },
  });
  f.reopen();
  check({ assetId, displayName: 'current.wav' });
  const { baseline } = f.call<{ baseline: string }>('manuscripts.attachMediaPreview', params);
  f.call('manuscripts.attachMedia', {
    ...params,
    baseline,
    confirmed: true,
    operationId: 'replace',
  });
  check(null);
  f.call('history.undo', f.request(f.a.scope, 'undo', 'undo-replace'));
  check({ assetId, displayName: 'current.wav' });
  f.db
    .prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')")
    .run(assetId);
  check(null);
});
