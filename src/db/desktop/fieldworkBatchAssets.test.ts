import { assertProjectBusinessIntegrity } from './projectIntegrity';
import { expect, it } from 'vitest';
import { ensureProjectLanguage } from './catalog';
import { fixture, linkSharedAsset } from './historyCoverage.fixture';
import type { BatchRead, BatchInput, BatchResult } from './fieldworkBatchTypes';
import type { MetadataSnapshot } from './metadataSnapshot';
import { checkBatchInput } from './fieldworkBatchInput';
import { planBatchTarget } from './fieldworkBatchPlan';

const zh = 'synthetic-fixture-language',
  en = 'english';
const add = { action: 'add', values: [zh, en, en] } as const;
const year = (value: string) => ({ value, precision: 'year' }) as const;
function setup() {
  const f = fixture(),
    projectId = f.projectScope.slice(8);
  const first = linkSharedAsset(f).assetId;
  f.call('attachments.publish', {
    lexemeId: 'coverage-entry',
    displayName: 'Second',
    kind: 'document',
    mimeType: 'text/plain',
    bytes: Buffer.from('other bytes'),
    operationId: 'second',
  });
  const second = (
    f.db.prepare("SELECT id FROM project_assets WHERE display_name='Second'").get() as {
      id: string;
    }
  ).id;
  const audio = (
    f.db.prepare('SELECT asset_id id FROM manuscripts WHERE id=?').get(f.a.scope.slice(11)) as {
      id: string;
    }
  ).id;
  const ids = [first, second].sort();
  ensureProjectLanguage(f.db, { id: en, name: { und: 'English' }, sourceType: 'user-custom' });
  const scheme = (languageId: string, name: string) =>
    f.call<{ id: string }>('orthographies.create', {
      languageId,
      name: { und: name },
      scriptTag: 'Latn',
      sourceType: 'user-custom',
    }).id;
  f.db.prepare("INSERT INTO project_languages VALUES(?,'object',?,NULL,1)").run(projectId, en);
  f.db
    .prepare('UPDATE project_languages SET orthography_id=? WHERE language_id=?')
    .run(scheme(en, 'Default'), en);
  const read = (selected = ids) =>
    f.call<BatchRead>('fieldwork.read', { projectId, kind: 'asset', ids: selected }).targets;
  const single = (id: string, patch: unknown, operationId: string) => {
    const basis = read([id])[0]!;
    f.call('assets.patch', {
      assetId: id,
      assetExpectedRevision: basis.expectedRevision,
      assetExpectedGeneration: basis.expectedGeneration,
      operationId,
      patch,
    });
  };
  const request = (
    operationId: string,
    patch: BatchInput['patch'],
    selected = ids,
  ): BatchInput => ({
    operationId,
    kind: 'asset',
    projectId,
    targets: read(selected).map(({ id, expectedRevision, expectedGeneration }) => ({
      id,
      expectedRevision,
      expectedGeneration,
    })),
    termRevisions: {},
    patch,
  });
  const save = (input: BatchInput) => f.call<BatchResult>('fieldwork.batch', input);
  const step = (direction: 'undo' | 'redo', operationId: string) =>
    f.call('history.' + direction, f.request(f.projectScope, direction, operationId));
  return { f, ids, audio, scheme, read, single, request, save, step };
}
it('adds only absent language IDs with no scheme, protects existing schemes and preserves the actual subset across replay and reopen', () => {
  const { f, ids, audio, scheme, read, single, request, save, step } = setup();
  const schemes = [scheme(zh, 'Alpha'), scheme(zh, 'Beta')];
  ids.forEach((id, i) =>
    single(id, { languages: [{ languageId: zh, orthographyId: schemes[i] }] }, 'scheme' + i),
  );
  const selected = [...ids, audio];
  const before = read(selected);
  f.db.exec(
    "CREATE TEMP TRIGGER protect_scheme BEFORE DELETE ON fieldwork_asset_languages WHEN OLD.orthography_id IS NOT NULL BEGIN SELECT RAISE(ABORT,'lost scheme'); END",
  );
  const patch = { languages: { action: 'add' as const, values: [...add.values] } };
  expect(before.map((row) => planBatchTarget(row, patch).changed)).toEqual([true, true, true]);
  const input = request('append', patch, selected);
  const result = save(input);
  expect(result.changedCount).toBe(3);
  const saved = read(selected);
  for (const row of saved) {
    const original = ids.indexOf(row.id);
    expect(row.languages).toEqual([
      { languageId: en, orthographyId: null },
      { languageId: zh, orthographyId: original < 0 ? null : schemes[original] },
    ]);
  }
  const history = f.histories();
  expect(save(request('noop', patch, selected))).toMatchObject({ frameId: null, changedCount: 0 });
  expect(f.histories()).toEqual(history);
  expect(read(selected)).toEqual(saved);
  step('undo', 'undo');
  expect(read(selected).map((t) => t.languages)).toEqual(before.map((t) => t.languages));
  step('redo', 'redo');
  const after = read(selected);
  expect(after.map((t) => t.languages)).toEqual(saved.map((t) => t.languages));
  f.reopen();
  expect(read(selected)).toEqual(after);
  expect(save(input)).toEqual(result);
});
it('merges dates with each original time, zone, estimate and range; clear is explicit and revision includes capture triggers', () => {
  const { ids, read, single, request, save, step, f } = setup();
  const id = ids[0]!;
  single(
    id,
    {
      capturePeriod: {
        startDate: year('2020'),
        startTime: '11',
        endDate: year('2025'),
        endTime: '18',
        range: true,
        timeZone: '+08:00',
        estimated: true,
      },
    },
    'prime',
  );
  const before = read();
  const patch = {
    capturePeriod: { startDate: { action: 'set' as const, value: year('2021') } },
    locationText: { action: 'set' as const, value: 'Private site' },
    coordinates: { action: 'set' as const, value: { latitude: 0, longitude: 0 } },
  };
  const result = save(request('date', patch));
  expect(JSON.stringify(result)).not.toContain('Private');
  const saved = read();
  saved.forEach((row, i) => {
    expect(result.changed[i]?.expectedRevision).toBe(row.expectedRevision);
    expect(row.expectedRevision).toBe(before[i]!.expectedRevision + 2);
    expect(row.capture).toMatchObject({
      locationText: 'Private site',
      coordinates: { latitude: 0, longitude: 0 },
      capturePeriod: {
        start: { date: year('2021'), time: i === 0 ? '11' : null },
        timeZone: i === 0 ? '+08:00' : null,
        estimated: i === 0,
      },
    });
  });
  expect(saved[0]?.capture?.capturePeriod?.end).toEqual(before[0]?.capture?.capturePeriod?.end);
  expect(saved[1]?.capture?.capturePeriod?.end).toBeNull();
  step('undo', 'back');
  expect(read().map((t) => t.capture)).toEqual(before.map((t) => t.capture));
  step('redo', 'forward');
  expect(read().map((t) => t.capture)).toEqual(saved.map((t) => t.capture));
  save(request('clear-location', { locationText: { action: 'clear' } }));
  for (const row of read())
    expect(row.capture).toMatchObject({
      locationText: null,
      coordinates: { latitude: 0, longitude: 0 },
    });
  step('undo', 'restore-location');
  expect(read().map((row) => row.capture)).toEqual(saved.map((row) => row.capture));
  save(
    request('clear', {
      capturePeriod: { startDate: { action: 'clear' } },
      coordinates: { action: 'clear' },
    }),
  );
  const cleared = read();
  expect(cleared[0]?.capture).toMatchObject({
    locationText: 'Private site',
    coordinates: null,
    capturePeriod: { start: { date: null, time: '11' }, timeZone: '+08:00' },
  });
  expect(cleared[1]?.capture?.capturePeriod).toBeNull();
  f.reopen();
  expect(read()).toEqual(cleared);
});
it('rejects expired references and incompatible ranges; lost final inserts roll back the entire batch', () => {
  const { f, ids, read, single, request, save } = setup();
  single(
    ids[1]!,
    { capturePeriod: { endDate: year('2002'), endTime: '11', range: true } },
    'prime',
  );
  const before = read(),
    history = f.histories();
  expect(() =>
    save(
      request('reversed', { capturePeriod: { startDate: { action: 'set', value: year('2020') } } }),
    ),
  ).toThrow(ids[1]);
  expect(() =>
    save(request('truncate', { capturePeriod: { endDate: { action: 'clear' }, range: false } })),
  ).toThrow(/INVALID_PATCH/);
  expect(() =>
    save(request('bad', { languages: { action: 'add', values: [en, 'missing'] } })),
  ).toThrow(/MISSING_LANGUAGE/);
  f.db.exec(
    `CREATE TEMP TRIGGER lose_language BEFORE INSERT ON fieldwork_asset_languages WHEN NEW.asset_id='${ids[1]}' BEGIN SELECT RAISE(IGNORE); END`,
  );
  const input = request('last', {
    locationText: { action: 'set', value: 'Field' },
    languages: { action: 'add', values: [en] },
  });
  expect(() => save(input)).toThrow();
  expect(read()).toEqual(before);
  expect(f.histories()).toEqual(history);
  f.db.exec('DROP TRIGGER lose_language');
  expect(save(input).changedCount).toBe(2);
});
it('touches only missing bindings and retargets an interleaved single edit', () => {
  const { ids, single, request, save, read, step } = setup();
  single(ids[0]!, { languages: [{ languageId: en, orthographyId: null }] }, 'prime');
  const before = read();
  const input = request('partial', { languages: { action: 'add', values: [en] } });
  expect(save(input).changed.map((t) => t.id)).toEqual([ids[1]]);
  expect(read()[0]).toEqual(before[0]);
  single(ids[1]!, { locationText: 'Location' }, 'single');
  step('undo', 'single-back');
  step('undo', 'batch-back');
  expect(read()[1]?.languages).toEqual([]);
  step('redo', 'batch-forward');
  step('redo', 'single-forward');
  expect(read()[1]?.capture?.locationText).toBe('Location');
});
it('rejects non-asset fields, scheme payloads, invalid scalar shapes and forbidden timing changes', () => {
  const input = {
    projectId: 'p',
    operationId: 'op',
    targets: [{ id: 'id', expectedRevision: 1, expectedGeneration: 1 }],
    termRevisions: {},
  };
  for (const patch of [
    { languages: add },
    { capturePeriod: { range: true } },
    { locationText: { action: 'clear' } },
    { coordinates: { action: 'keep' } },
  ])
    expect(() => checkBatchInput({ ...input, kind: 'manuscript', patch })).toThrow();
  for (const languages of [
    { action: 'replace', values: ['id'] },
    { action: 'clear' },
    { action: 'remove', values: ['id'] },
    { action: 'add', values: [{ languageId: 'id', orthographyId: null }] },
    { ...add, orthographyId: 'bad' },
  ])
    expect(() => checkBatchInput({ ...input, kind: 'asset', patch: { languages } })).toThrow();
  for (const patch of [
    { locationText: { action: 'set', value: '' } },
    { coordinates: { action: 'set', value: { latitude: 1 } } },
    { coordinates: { action: 'set', value: { latitude: 91, longitude: 0 } } },
    { capturePeriod: { range: null } },
    ...['timeZone', 'startTime', 'endTime', 'estimated'].map((key) => ({
      capturePeriod: { [key]: { action: 'clear' } },
    })),
  ])
    expect(() => checkBatchInput({ ...input, kind: 'asset', patch })).toThrow();
});
it.each(['jyt', 'jym', 'backup'] as const)(
  'reopens %s with batch capture and each original scheme intact',
  async (format) => {
    const { f, ids, read, scheme, single, request, save } = setup();
    const { tempFolder } = await import('./historyCoverage.fixture');
    const { exportDesktopJyt, importDesktopJyt, exportDesktopJym, importDesktopJym } =
      await import('./projectExchange');
    const { openDesktopSession, closeDesktopSession } = await import('./projectSession');
    const { callDesktopSession } = await import('./desktopCall');
    for (const [i, id] of ids.entries())
      single(
        id,
        { languages: [{ languageId: zh, orthographyId: scheme(zh, 'Local ' + i) }] },
        'single' + i,
      );
    save(
      request('bulk', {
        languages: { action: 'add', values: [zh, en] },
        locationText: { action: 'set', value: 'North' },
        capturePeriod: { startDate: { action: 'set', value: year('2025') } },
      }),
    );
    const expected = read();
    const folder = tempFolder('batch-roundtrip-');
    if (format === 'jyt') importDesktopJyt(folder, exportDesktopJyt(f.db));
    else
      importDesktopJym(
        folder,
        exportDesktopJym(f.db, f.folder, format === 'backup' ? 'backup' : 'exchange'),
      );
    const open = () => openDesktopSession(folder, [folder]).sessionId;
    closeDesktopSession(open());
    const session = open();
    try {
      for (const { id, capture, languages } of expected)
        expect(callDesktopSession(session, 'assets.get', { assetId: id })).toMatchObject({
          capture,
          languages,
        });
    } finally {
      closeDesktopSession(session);
    }
  },
);
it('reports the edited endpoint and target when a range cannot be saved', () => {
  const { ids, single, save, request, read } = setup();
  single(
    ids[0]!,
    { capturePeriod: { startDate: year('2019'), endDate: year('2023'), range: true } },
    'prime',
  );
  const before = read();
  const startDate = { action: 'set' as const, value: year('2025') };
  const endDate = { action: 'set' as const, value: year('2018') };
  for (const [period, field] of [
    [{ startDate }, 'startDate'],
    [{ endDate }, 'endDate'],
    [{ startDate, endDate }, 'endDate'],
    [
      { startDate, endDate: { action: 'set', value: { precision: 'day', value: '2023-02-29' } } },
      'endDate',
    ],
  ] as const) {
    expect(() =>
      save(request('invalid-range', { capturePeriod: { ...period, range: true } })),
    ).toThrow(
      expect.objectContaining({
        fieldPath: 'patch.capturePeriod.' + field,
        target: { kind: 'asset', id: ids[0] },
      }),
    );
  }
  expect(read()).toEqual(before);
});

it('keeps asset language citations after a project role is removed and still rejects a missing language', () => {
  const { f, read, request, save, step } = setup();
  const snapshot = () =>
    f.call<import('./metadataSnapshot').MetadataSnapshot>('project.metadata.get', {
      id: f.projectScope.slice(8),
    });
  const draft = snapshot();
  const input = request('attach-language', { languages: { action: 'add', values: [en] } });
  save(input);
  const before = snapshot();
  expect(before).toEqual(draft);
  const saved = read();
  const removed = f.call<MetadataSnapshot>('project.metadata.update', {
    id: before.id,
    expectedRevision: draft.revision,
    operationId: 'remove-role',
    patch: {
      title: before.title.und,
      objectLanguages: before.objectLanguages.filter((r) => r.languageId !== en),
      workingLanguages: before.workingLanguages,
      newLanguages: [],
    },
  });
  expect(removed.objectLanguages.some((row) => row.languageId === en)).toBe(false);
  expect(read()).toEqual(saved);
  assertProjectBusinessIntegrity(f.db);
  const languageRow = f.db.prepare('SELECT * FROM languages WHERE id=?').get(en);
  f.db.pragma('foreign_keys = OFF');
  f.db.prepare('DELETE FROM languages WHERE id=?').run(en);
  expect(() => assertProjectBusinessIntegrity(f.db)).toThrow('invalid project language references');
  f.db
    .prepare(
      `INSERT INTO languages(${Object.keys(languageRow as object).join(',')}) VALUES(${Object.keys(
        languageRow as object,
      )
        .map(() => '?')
        .join(',')})`,
    )
    .run(...Object.values(languageRow as object));
  f.db.pragma('foreign_keys = ON');
  step('undo', 'undo-role');
  step('undo', 'undo-language');
  const history = f.histories(),
    rows = read();
  f.db.pragma('foreign_keys = OFF');
  f.db.prepare('DELETE FROM orthographies WHERE language_id=?').run(en);
  f.db.prepare('DELETE FROM languages WHERE id=?').run(en);
  f.db.pragma('foreign_keys = ON');
  expect(() => step('redo', 'blocked-redo')).toThrow(/MISSING_LANGUAGE/);
  expect(f.histories()).toEqual(history);
  expect(read()).toEqual(rows);
});

it('undoes clearing an asset language after the cited node lost its project role', () => {
  const { f, ids, single, read, step } = setup();
  const id = ids[0]!;
  single(id, { languages: [{ languageId: en, orthographyId: null }] }, 'cite-english');
  const before = f.call<MetadataSnapshot>('project.metadata.get', {
    id: f.projectScope.slice(8),
  });
  f.call('project.metadata.update', {
    id: before.id,
    expectedRevision: before.revision,
    operationId: 'move-english-role',
    patch: {
      title: before.title.und,
      objectLanguages: before.objectLanguages.map((row) =>
        row.languageId === en ? { languageId: 'east', orthographyId: null } : row,
      ),
      workingLanguages: before.workingLanguages,
      newLanguages: [
        {
          draftId: 'east',
          parentId: en,
          varietyKind: 'dialect',
          definition: { name: { und: 'East' }, sourceType: 'user-custom' },
        },
      ],
    },
  });
  expect(read([id])[0]?.languages).toEqual([{ languageId: en, orthographyId: null }]);
  single(id, { languages: [] }, 'clear-english');
  expect(read([id])[0]?.languages).toEqual([]);
  step('undo', 'undo-clear');
  expect(read([id])[0]?.languages).toEqual([{ languageId: en, orthographyId: null }]);
  f.reopen();
  expect(read([id])[0]?.languages).toEqual([{ languageId: en, orthographyId: null }]);
});

it('rejects a new batch language that is no longer a current project role', () => {
  const { f, read, request, save } = setup();
  const before = f.call<MetadataSnapshot>('project.metadata.get', {
    id: f.projectScope.slice(8),
  });
  f.call('project.metadata.update', {
    id: before.id,
    expectedRevision: before.revision,
    operationId: 'drop-english-role',
    patch: {
      title: before.title.und,
      objectLanguages: before.objectLanguages.filter((row) => row.languageId !== en),
      workingLanguages: before.workingLanguages,
      newLanguages: [],
    },
  });
  expect(() =>
    save(request('add-roleless', { languages: { action: 'add', values: [en] } })),
  ).toThrow(/MISSING_LANGUAGE/);
  expect(read().every((row) => (row.languages ?? []).every((item) => item.languageId !== en))).toBe(
    true,
  );
  f.reopen();
  expect(read().every((row) => (row.languages ?? []).every((item) => item.languageId !== en))).toBe(
    true,
  );
});

it('does not relabel a non-date capture failure as a date error', () => {
  const row = setup().read()[0]!;
  const failure = new Error('capture read failed');
  Object.defineProperty(row, 'capture', {
    get() {
      throw failure;
    },
  });
  expect(() =>
    planBatchTarget(row, { capturePeriod: { startDate: { action: 'set', value: year('2024') } } }),
  ).toThrow(failure);
});

it('protects an appended language given a scheme by a later single edit', () => {
  const { f, ids, scheme, single, request, save, read, step } = setup();
  const id = ids[1]!,
    orthographyId = scheme(en, 'Later');
  save(request('append', { languages: { action: 'add', values: [en] } }));
  const earlier = f.request(f.projectScope, 'undo', 'skip-later');
  single(id, { languages: [{ languageId: en, orthographyId }] }, 'assign');
  const assigned = read(),
    history = f.histories();
  expect(assigned[1]?.languages).toEqual([{ languageId: en, orthographyId }]);
  expect(() => f.call('history.undo', earlier)).toThrow(/stale/);
  expect(read()).toEqual(assigned);
  expect(f.histories()).toEqual(history);
  step('undo', 'undo-assign');
  // Reproduce the same binding without a new frame or revision to exercise the content guard.
  const bind = f.db.prepare(
    'UPDATE fieldwork_asset_languages SET orthography_id=? WHERE asset_id=? AND language_id=?',
  );
  expect(bind.run(orthographyId, id, en).changes).toBe(1);
  const before = read(),
    stack = f.histories();
  expect(() => step('undo', 'blocked-append')).toThrow(/fieldwork content is stale/);
  expect(read()).toEqual(before);
  expect(f.histories()).toEqual(stack);
  bind.run(null, id, en);
  step('undo', 'undo-append');
  expect(read().map((row) => row.languages)).toEqual([[], []]);
  step('redo', 'redo-append');
  step('redo', 'redo-assign');
  f.reopen();
  expect(read().map((row) => row.languages)).toEqual(assigned.map((row) => row.languages));
});
