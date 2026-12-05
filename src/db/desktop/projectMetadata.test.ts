import { withEditReceipt } from './editReceipts';
import { getManuscript } from './manuscripts';
import { createDefinition } from './customFields';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { openProject } from './openProject';
import { createConfiguredProject } from './projectCreation';
import { callDesktopSession } from './desktopCall';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import { type MetadataSnapshot } from './metadataSnapshot';
import { editMetadataBatch, metadataScope, type MetadataUpdate } from './projectMetadata';
import { withHistoryTransaction, rememberHistoryFrame, type historyState } from './sessionHistory';
import type { ConfiguredManuscriptResult } from './projectCreation';

const roots: string[] = [];
afterEach(() => {
  vi.useRealTimers();
  resetDesktopSessions();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function fixture() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-metadata-'));
  roots.push(folder);
  const project = openProject(folder);
  createConfiguredProject(project.db, {
    operationId: 'new-project',
    projectId: 'project',
    authorizedTarget: folder,
    title: { und: 'Original', en: 'Alternate' },
    objectLanguages: [{ languageId: 'lang' }],
    workingLanguages: [{ languageId: 'lang' }],
    newLanguages: [
      {
        draftId: 'lang',
        definition: { name: { und: 'Language without ISO' }, sourceType: 'user-custom' },
      },
    ],
  });
  project.close();
  const { sessionId } = openDesktopSession(folder, [folder]);
  const call = <T = unknown>(method: string, args: unknown = {}) =>
    callDesktopSession(sessionId, method, args) as T;
  const read = (kind: 'project' | 'manuscript', id: string) =>
    call<MetadataSnapshot>(`${kind === 'project' ? 'project' : 'manuscripts'}.metadata.get`, {
      id,
    });
  const state = (scopeId: string) =>
    call<ReturnType<typeof historyState>>('history.state', { scopeId });
  const request = (scopeId: string, direction: 'undo' | 'redo', operationId: string) => {
    const frame = state(scopeId)[direction].at(-1)!;
    return {
      scopeId,
      operationId,
      frameId: frame.frameId,
      revisions: Object.fromEntries(frame.scopeIds.map((scope) => [scope, state(scope).revision])),
    };
  };
  const input = (
    current: MetadataSnapshot,
    title: string,
    operationId: string,
  ): MetadataUpdate => ({
    id: current.id,
    expectedRevision: current.revision,
    operationId,
    patch: {
      title: { und: title },
      objectLanguages: current.objectLanguages,
      workingLanguages: current.workingLanguages,
      newLanguages: [],
    },
  });
  const update = (current: MetadataSnapshot, title: string, operationId: string) =>
    call<MetadataSnapshot>(
      `${current.kind === 'project' ? 'project' : 'manuscripts'}.metadata.update`,
      input(current, title, operationId),
    );
  const make = (name: string, fieldValues: Record<string, unknown> = {}) =>
    call<ConfiguredManuscriptResult>('manuscripts.createConfigured', {
      title: { und: name },
      mode: 'text',
      mediaId: null,
      layerName: { und: 'Text' },
      defaultLanguageId: 'lang',
      objectLanguages: [{ languageId: 'lang' }],
      workingLanguages: [{ languageId: 'lang' }],
      newLanguages: [],
      fieldValues,
      layerFieldValues: {},
      operationId: name,
    });
  return {
    folder,
    sessionId,
    call,
    read,
    state,
    request,
    input,
    update,
    make,
    db: requireDesktopSession(sessionId).db,
  };
}

it('edits project metadata with receipt replay, conflict protection, stable undo/redo and monotonic revisions', () => {
  const f = fixture();
  const initial = f.read('project', 'project');
  const input = f.input(initial, ' Cafe\u0301 ', 'rename');
  const renamed = f.call<MetadataSnapshot>('project.metadata.update', input);
  expect(renamed).toMatchObject({ title: { und: 'Café', en: 'Alternate' }, revision: 1 });
  const after = f.state('project/project');
  expect(f.call('project.metadata.update', input)).toEqual(renamed);
  expect(f.state('project/project')).toEqual(after);
  expect(() =>
    f.call('project.metadata.update', {
      ...input,
      patch: { ...input.patch, title: { und: 'Different' } },
    }),
  ).toThrow('operation id conflict');
  expect(() => f.call('project.metadata.update', { ...input, operationId: 'stale' })).toThrow(
    'revision conflict',
  );
  f.call('history.undo', f.request('project/project', 'undo', 'undo'));
  expect(f.read('project', 'project')).toMatchObject({ title: initial.title, revision: 2 });
  f.call('history.redo', f.request('project/project', 'redo', 'redo'));
  expect(f.read('project', 'project')).toMatchObject({ title: renamed.title, revision: 3 });
  expect(f.state('project/project').undo.at(-1)!.frameId).toBe(after.undo.at(-1)!.frameId);
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(
    callDesktopSession(reopened.sessionId, 'project.metadata.get', { id: 'project' }),
  ).toMatchObject({ title: renamed.title, revision: 3 });
  expect(
    callDesktopSession(reopened.sessionId, 'history.state', { scopeId: 'project/project' }),
  ).toMatchObject({ undo: [], redo: [] });
});

it('keeps manuscript scopes independent and replays successive metadata edits without rewinding revision counters', () => {
  const f = fixture();
  const a = f.make('A').manuscript.id,
    b = f.make('B').manuscript.id;
  const first = f.update(f.read('manuscript', a), 'A1', 'a1');
  f.update(first, 'A2', 'a2');
  f.update(f.read('manuscript', b), 'B1', 'b1');
  f.call('history.undo', f.request(`manuscript/${a}`, 'undo', 'u2'));
  f.call('history.undo', f.request(`manuscript/${a}`, 'undo', 'u1'));
  expect(f.read('manuscript', a)).toMatchObject({ title: { und: 'A' }, revision: 4 });
  expect(f.read('manuscript', b)).toMatchObject({ title: { und: 'B1' }, revision: 1 });
  f.call('history.redo', f.request(`manuscript/${a}`, 'redo', 'r1'));
  f.call('history.redo', f.request(`manuscript/${a}`, 'redo', 'r2'));
  expect(f.read('manuscript', a)).toMatchObject({ title: { und: 'A2' }, revision: 6 });
});

it('rejects removal of a language consumed by a manuscript or layer without leaking its inline registration', () => {
  const f = fixture();
  const made = f.make('A');
  for (const current of [f.read('project', 'project'), f.read('manuscript', made.manuscript.id)]) {
    const input = f.input(current, 'Rejected', `remove-${current.kind}`);
    input.patch.objectLanguages = [{ languageId: 'replacement', orthographyId: null }];
    input.patch.newLanguages = [
      {
        draftId: 'replacement',
        definition: { name: { und: 'Replacement' }, sourceType: 'user-custom' },
      },
    ];
    const before = f.state(metadataScope(current));
    expect(() =>
      f.call(`${current.kind === 'project' ? 'project' : 'manuscripts'}.metadata.update`, input),
    ).toThrow('language is in use');
    expect(
      f.call('metadata.languageUses', {
        id: current.id,
        kind: current.kind,
        objectLanguages: input.patch.objectLanguages,
        workingLanguages: input.patch.workingLanguages,
      }),
    ).toEqual([
      {
        role: 'object',
        languageId: 'lang',
        manuscriptTitle: { und: 'A' },
        layerName: current.kind === 'project' ? null : { und: 'Text' },
      },
    ]);
    expect(f.read(current.kind, current.id)).toEqual(current);
    expect(f.state(metadataScope(current))).toEqual(before);
    expect(f.db.prepare('SELECT id FROM languages WHERE id=?').get('replacement')).toBeUndefined();
  }
});

it('rolls back metadata, registration, receipt and history together when receipt publication fails', () => {
  const f = fixture();
  const before = f.read('project', 'project');
  const history = f.state('project/project');
  f.db.exec(
    "CREATE TRIGGER receipt_fault BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt fault'); END;",
  );
  expect(() => f.update(before, 'Rejected', 'failed')).toThrow('receipt fault');
  expect(f.read('project', 'project')).toEqual(before);
  expect(f.state('project/project')).toEqual(history);
});

it('shares one frame across two real metadata objects, refuses a later edit and invalidates shared redo everywhere', () => {
  const f = fixture();
  const a = f.make('A').manuscript.id,
    b = f.make('B').manuscript.id;
  withHistoryTransaction(f.db, () => {
    const undo = editMetadataBatch(
      f.db,
      [a, b].map((id) => ({
        kind: 'manuscript',
        input: f.input(f.read('manuscript', id), 'Shared', `s-${id}`),
      })),
    );
    rememberHistoryFrame(f.sessionId, { kind: 'metadata', undo }, undo.after.map(metadataScope));
  });
  const scopeA = `manuscript/${a}`,
    scopeB = `manuscript/${b}`;
  const c = f.make('C').manuscript.id;
  const scopeC = `manuscript/${c}`;
  f.update(f.read('manuscript', c), 'C1', 'c1');
  f.call('history.undo', f.request(scopeC, 'undo', 'undo-c'));
  const unrelatedRedo = f.state(scopeC).redo;
  expect(f.state(scopeA).undo.at(-1)!.frameId).toBe(f.state(scopeB).undo.at(-1)!.frameId);
  f.update(f.read('manuscript', a), 'Later', 'later');
  expect(() => f.call('history.undo', f.request(scopeB, 'undo', 'blocked'))).toThrow(
    'revision is stale',
  );
  expect(f.read('manuscript', b).title.und).toBe('Shared');
  f.call('history.undo', f.request(scopeA, 'undo', 'undo-later'));
  f.call('history.undo', f.request(scopeB, 'undo', 'undo-shared'));
  expect(f.read('manuscript', a).title.und).toBe('A');
  expect(f.read('manuscript', b).title.und).toBe('B');
  expect(f.state(scopeA).redo.some((frame) => frame.scopeIds.length === 2)).toBe(true);
  f.update(f.read('manuscript', a), 'Branch', 'branch');
  expect(f.state(scopeB).redo).toEqual([]);
  expect(f.state(scopeC).redo).toEqual(unrelatedRedo);
  expect(f.read('manuscript', b).title.und).toBe('B');
});

it('undoes configured creation through the retained lifecycle and redoes the same manuscript and starting layer', () => {
  const f = fixture();
  const made = f.make('Created');
  const scope = `manuscript/${made.manuscript.id}`;
  const frame = f.state(scope).undo.at(-1)!;
  expect(frame.operationIds).toEqual(['Created']);
  f.call('history.undo', f.request(scope, 'undo', 'undo-create'));
  expect(getManuscript(f.db, made.manuscript.id)).toMatchObject({
    id: made.manuscript.id,
    lifecycleGeneration: 1,
  });
  expect(f.call<{ id: string }[]>('manuscripts.list')).not.toContainEqual(
    expect.objectContaining({ id: made.manuscript.id }),
  );
  f.call('history.redo', f.request(scope, 'redo', 'redo-create'));
  expect(getManuscript(f.db, made.manuscript.id)).toMatchObject({
    deletedAt: null,
    lifecycleGeneration: 2,
  });
  expect(
    f
      .call<{ id: string }[]>('layers.list', { manuscriptId: made.manuscript.id })
      .map((row) => row.id),
  ).toContain(made.layer.id);
  expect(f.state(scope).undo.at(-1)!.frameId).toBe(frame.frameId);
});

it('refuses creation undo after later use, retaining the manuscript, content and stale step', () => {
  const f = fixture();
  const made = f.make('Used');
  const scope = `manuscript/${made.manuscript.id}`;
  const unit = f.call<{ id: string }>('units.create', {
    layerId: made.layer.id,
    startMs: null,
    endMs: null,
    text: 'Keep me',
  });
  f.call('units.dropUndo', { manuscriptId: made.manuscript.id });
  const before = f.state(scope);
  expect(() => f.call('history.undo', f.request(scope, 'undo', 'refused'))).toThrow('is stale');
  expect(f.state(scope)).toEqual(before);
  expect(f.call('units.get', { id: unit.id })).toMatchObject({ text: 'Keep me' });
  expect(getManuscript(f.db, made.manuscript.id)).toMatchObject({ deletedAt: null });
});

it('undoes creation after a metadata edit and its undo restore the original content', () => {
  const f = fixture();
  const field = createDefinition(f.db, {
    targetType: 'manuscript',
    name: { und: 'Optional context' },
    fieldType: 'text',
  });
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-01T00:00:00Z'));
  const made = f.make('Original manuscript', { [field.id]: 'Preserve this context' });
  const scope = `manuscript/${made.manuscript.id}`;
  vi.setSystemTime(new Date('2026-12-02T00:00:00Z'));
  f.update(f.read('manuscript', made.manuscript.id), 'Renamed', 'rename-before-create-undo');
  vi.setSystemTime(new Date('2026-12-03T00:00:00Z'));
  f.call('history.undo', f.request(scope, 'undo', 'undo-rename-before-create'));
  expect(f.read('manuscript', made.manuscript.id)).toMatchObject({
    title: { und: 'Original manuscript' },
    revision: 2,
  });
  f.call('history.undo', f.request(scope, 'undo', 'undo-created-after-rename'));
  expect(f.call<{ id: string }[]>('manuscripts.list')).toEqual([]);
  f.call('history.redo', f.request(scope, 'redo', 'redo-created-after-rename'));
  expect(f.read('manuscript', made.manuscript.id).title.und).toBe('Original manuscript');
  expect(f.read('manuscript', made.manuscript.id).fieldValues).toEqual({
    [field.id]: 'Preserve this context',
  });
});

it('blocks removal of working languages consumed by translation layers, including retained layers', () => {
  const f = fixture();
  const made = f.make('Translation consumer');
  const initial = f.read('manuscript', made.manuscript.id);
  const working = f.input(initial, 'Translation consumer', 'set-working');
  working.patch.workingLanguages = [
    ...initial.workingLanguages,
    { languageId: 'working', orthographyId: null },
  ];
  working.patch.newLanguages = [
    {
      draftId: 'working',
      definition: {
        name: { und: 'Working language' },
        sourceType: 'user-custom',
      },
    },
  ];
  f.call('manuscripts.metadata.update', working);
  const translation = f.call<{ id: string }>('layers.create', {
    manuscriptId: made.manuscript.id,
    key: 'translation',
    name: { und: 'Translation' },
    tierType: 'symbolic-association',
    contentType: 'translation',
    languageId: 'working',
    hosts: [{ hostLayerId: made.layer.id }],
    operationId: 'translation-consumer',
  });
  const before = f.read('manuscript', made.manuscript.id);
  const change = f.input(before, 'Keep title', 'remove-working-consumer');
  change.patch.workingLanguages = [
    ...initial.workingLanguages,
    { languageId: 'replacement', orthographyId: null },
  ];
  change.patch.newLanguages = [
    {
      draftId: 'replacement',
      definition: {
        name: { und: 'Replacement' },
        sourceType: 'user-custom',
      },
    },
  ];
  const uses = () =>
    f.call('metadata.languageUses', {
      id: before.id,
      kind: 'manuscript',
      objectLanguages: change.patch.objectLanguages,
      workingLanguages: change.patch.workingLanguages,
    });
  expect(uses()).toEqual([
    {
      role: 'working',
      languageId: 'working',
      manuscriptTitle: { und: 'Translation consumer' },
      layerName: { und: 'Translation' },
    },
  ]);
  expect(() => f.call('manuscripts.metadata.update', change)).toThrow('language is in use');
  expect(f.read('manuscript', before.id)).toEqual(before);
  expect(f.db.prepare('SELECT id FROM languages WHERE id=?').get('replacement')).toBeUndefined();
  f.call('layers.delete', { id: translation.id, mode: 'soft' });
  expect(uses()).toEqual([expect.objectContaining({ role: 'working', languageId: 'working' })]);
  expect(() => f.call('manuscripts.metadata.update', change)).toThrow('language is in use');
});

it('invalidates an open metadata revision when a custom field is changed through its existing entry', () => {
  const f = fixture();
  const definition = createDefinition(f.db, {
    targetType: 'project',
    name: { und: 'Location' },
    fieldType: 'text',
  });
  const before = f.read('project', 'project');
  f.call('customFields.setValue', {
    targetType: 'project',
    targetId: 'project',
    definitionId: definition.id,
    expectedRevision: definition.revision,
    value: 'Field site',
  });
  expect(f.read('project', 'project')).toMatchObject({
    revision: before.revision + 1,
    fieldValues: { [definition.id]: 'Field site' },
  });
  expect(() => f.update(before, 'Stale draft', 'stale-custom')).toThrow('revision conflict');
});

it('publishes neither object nor shared indices when the shared receipt fails after both SQL writes', () => {
  const f = fixture();
  const ids = [f.make('A').manuscript.id, f.make('B').manuscript.id];
  const before = ids.map((id) => f.read('manuscript', id));
  const books = ids.map((id) => f.state(`manuscript/${id}`));
  f.db.exec(
    "CREATE TRIGGER receipt_fault BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'shared receipt fault'); END;",
  );
  expect(() =>
    withHistoryTransaction(f.db, () =>
      withEditReceipt(
        f.db,
        {
          operationId: 'shared-failed',
          kind: 'shared-fixture',
          payload: { ids },
          manuscriptId: () => null,
        },
        () => {
          const undo = editMetadataBatch(
            f.db,
            before.map((current) => ({
              kind: 'manuscript',
              input: f.input(current, 'Rejected', `shared-${current.id}`),
            })),
          );
          rememberHistoryFrame(
            f.sessionId,
            { kind: 'metadata', undo },
            undo.after.map(metadataScope),
          );
          return undo.after;
        },
      ),
    ),
  ).toThrow('shared receipt fault');
  expect(ids.map((id) => f.read('manuscript', id))).toEqual(before);
  expect(ids.map((id) => f.state(`manuscript/${id}`))).toEqual(books);
});

it('checks deletion receipts before clearing history and rejects a stale lifecycle after restore', async () => {
  const f = fixture();
  const made = f.make('Recycle');
  const id = made.manuscript.id;
  const { createDesktopClient } = await import('./client');
  const client = createDesktopClient({
    desktopCall: async (_session, method, args) => {
      const result = f.call(method, args);
      if (method === 'manuscripts.delete') throw new Error('lost deletion reply');
      return result;
    },
  });
  const deleted = await client.deleteManuscript(f.sessionId, id, 0, 'delete-once');
  expect(deleted.lifecycleGeneration).toBe(1);
  expect(
    f.call<{ lifecycleGeneration: number }[]>('manuscripts.listDeleted')[0]!.lifecycleGeneration,
  ).toBe(1);
  f.update(f.read('project', 'project'), 'Later project change', 'later-project-change');
  const book = f.state('project/project');
  const replay = f.call('manuscripts.delete', {
    id,
    expectedGeneration: 0,
    operationId: 'delete-once',
  });
  expect(replay).toEqual(deleted);
  expect(f.state('project/project')).toEqual(book);
  f.call('manuscripts.restore', { id });
  const restoredBook = f.state('project/project');
  expect(() =>
    f.call('manuscripts.delete', { id, expectedGeneration: 0, operationId: 'stale-delete' }),
  ).toThrow('lifecycle changed');
  expect(f.call<{ id: string }[]>('manuscripts.list').some((row) => row.id === id)).toBe(true);
  expect(f.state('project/project')).toEqual(restoredBook);
});

it('invalidates only the edited manuscript for a non-undoable layer write and never invalidates books on failure or replay', () => {
  const f = fixture();
  const a = f.make('A'),
    b = f.make('B');
  f.update(f.read('project', 'project'), 'Project title', 'project-title');
  f.update(f.read('manuscript', b.manuscript.id), 'B title', 'b-title');
  const project = f.state('project/project'),
    other = f.state(`manuscript/${b.manuscript.id}`);
  const create = {
    manuscriptId: a.manuscript.id,
    key: 'extra',
    name: { und: 'Extra' },
    tierType: 'time-aligned',
    contentType: 'transcription',
    languageId: 'lang',
    operationId: 'extra-layer',
  };
  const layer = f.call('layers.create', create);
  expect(f.state('project/project')).toEqual(project);
  expect(f.state(`manuscript/${b.manuscript.id}`)).toEqual(other);
  expect(f.state(`manuscript/${a.manuscript.id}`).undo).toEqual([]);
  f.update(f.read('manuscript', a.manuscript.id), 'A title', 'a-title');
  const own = f.state(`manuscript/${a.manuscript.id}`);
  expect(f.call('layers.create', create)).toEqual(layer);
  expect(f.state(`manuscript/${a.manuscript.id}`)).toEqual(own);
  expect(() =>
    f.call('layers.create', {
      ...create,
      key: 'bad',
      languageId: 'missing',
      operationId: 'bad-layer',
    }),
  ).toThrow();
  expect(f.state(`manuscript/${a.manuscript.id}`)).toEqual(own);
  expect(f.state(`manuscript/${b.manuscript.id}`)).toEqual(other);
  expect(f.state('project/project')).toEqual(project);
  f.call('history.undo', f.request('project/project', 'undo', 'undo-project'));
  expect(f.read('project', 'project').title.und).toBe('Original');
});

for (const consumer of ['transcription', 'translation', 'note'] as const) {
  it(`removes only the unconsumed role of a shared language used by ${consumer}, persists and replays it`, () => {
    const f = fixture();
    const role = consumer === 'transcription' ? 'working' : 'object';
    const made =
      consumer === 'transcription'
        ? f.make('Shared role')
        : f.call<ConfiguredManuscriptResult>('manuscripts.createConfigured', {
            title: { und: 'Shared role' },
            mode: 'text',
            mediaId: null,
            layerName: { und: 'Other text' },
            defaultLanguageId: 'other',
            objectLanguages: [{ languageId: 'lang' }, { languageId: 'other' }],
            workingLanguages: [{ languageId: 'lang' }],
            layerLanguages: [{ languageId: 'other' }],
            newLanguages: [
              {
                draftId: 'other',
                definition: { name: { und: 'Other' }, sourceType: 'user-custom' },
              },
            ],
            fieldValues: {},
            layerFieldValues: {},
            operationId: 'shared-role',
          });
    if (consumer !== 'transcription')
      f.call('layers.create', {
        manuscriptId: made.manuscript.id,
        key: consumer,
        name: { und: consumer },
        tierType: 'time-aligned',
        contentType: consumer,
        languageId: 'lang',
        operationId: `layer-${consumer}`,
      });
    const before = f.read('manuscript', made.manuscript.id);
    const input = f.input(before, 'Shared role', 'remove-unused-role');
    input.patch[`${role}Languages`] = [{ languageId: 'replacement', orthographyId: null }];
    if (role === 'object')
      input.patch.objectLanguages.push({ languageId: 'other', orthographyId: null });
    input.patch.newLanguages = [
      {
        draftId: 'replacement',
        definition: { name: { und: 'Replacement' }, sourceType: 'user-custom' },
      },
    ];
    expect(
      f.call('metadata.languageUses', {
        id: before.id,
        kind: 'manuscript',
        objectLanguages: input.patch.objectLanguages,
        workingLanguages: input.patch.workingLanguages,
      }),
    ).toEqual([]);
    const saved = f.call<MetadataSnapshot>('manuscripts.metadata.update', input);
    expect(saved[`${role}Languages`].map((m) => m.languageId)).not.toContain('lang');
    expect(saved[`${role === 'object' ? 'working' : 'object'}Languages`]).toEqual(
      before[`${role === 'object' ? 'working' : 'object'}Languages`],
    );
    const scope = metadataScope(before);
    const history = f.state(scope);
    expect(f.call('manuscripts.metadata.update', input)).toEqual(saved);
    expect(f.state(scope)).toEqual(history);
    f.call('history.undo', f.request(scope, 'undo', 'undo-unused-role'));
    expect(f.read('manuscript', before.id)[`${role}Languages`]).toEqual(before[`${role}Languages`]);
    f.call('history.redo', f.request(scope, 'redo', 'redo-unused-role'));
    expect(f.read('manuscript', before.id)[`${role}Languages`]).toEqual(saved[`${role}Languages`]);
    resetDesktopSessions();
    const reopened = openDesktopSession(f.folder, [f.folder]);
    const readback = callDesktopSession(reopened.sessionId, 'manuscripts.metadata.get', {
      id: before.id,
    }) as MetadataSnapshot;
    expect(readback.objectLanguages).toEqual(saved.objectLanguages);
    expect(readback.workingLanguages).toEqual(saved.workingLanguages);
  });
}

for (const role of ['object', 'working'] as const) {
  for (const retained of [false, true]) {
    it(`protects the ${role} consumer of a shared language even when retained=${retained}`, () => {
      const f = fixture();
      const made = f.make('Both consumers');
      const translation = f.call<{ id: string }>('layers.create', {
        manuscriptId: made.manuscript.id,
        key: 'translation',
        name: { und: 'Translation' },
        tierType: 'symbolic-association',
        contentType: 'translation',
        languageId: 'lang',
        hosts: [{ hostLayerId: made.layer.id }],
        operationId: 'shared-translation',
      });
      if (retained)
        f.call('layers.delete', {
          id: role === 'object' ? made.layer.id : translation.id,
          mode: 'soft',
        });
      const before = f.read('manuscript', made.manuscript.id);
      const input = f.input(before, 'Rejected', 'remove-consumed-role');
      input.patch[`${role}Languages`] = [{ languageId: 'replacement', orthographyId: null }];
      input.patch.newLanguages = [
        {
          draftId: 'replacement',
          definition: { name: { und: 'Replacement' }, sourceType: 'user-custom' },
        },
      ];
      const book = f.state(metadataScope(before));
      const receipts = f.db.prepare('SELECT * FROM edit_receipts ORDER BY operation_id').all();
      expect(
        f.call('metadata.languageUses', {
          id: before.id,
          kind: 'manuscript',
          objectLanguages: input.patch.objectLanguages,
          workingLanguages: input.patch.workingLanguages,
        }),
      ).toEqual([
        {
          role,
          languageId: 'lang',
          manuscriptTitle: { und: 'Both consumers' },
          layerName: { und: role === 'object' ? 'Text' : 'Translation' },
        },
      ]);
      expect(() => f.call('manuscripts.metadata.update', input)).toThrow(
        'metadata language is in use',
      );
      expect(f.read('manuscript', before.id)).toEqual(before);
      expect(f.state(metadataScope(before))).toEqual(book);
      expect(f.db.prepare('SELECT * FROM edit_receipts ORDER BY operation_id').all()).toEqual(
        receipts,
      );
      expect(
        f.db.prepare('SELECT id FROM languages WHERE id=?').get('replacement'),
      ).toBeUndefined();
    });
  }
}

for (const contentType of ['gloss', 'pos', 'custom']) {
  it(`retains dependency protection for unclassified ${contentType} consumers`, () => {
    const f = fixture();
    const made = f.make('Unclassified consumer');
    f.call('layers.create', {
      manuscriptId: made.manuscript.id,
      key: contentType,
      name: { und: contentType },
      tierType: 'time-aligned',
      contentType,
      languageId: 'lang',
      operationId: contentType,
    });
    const before = f.read('manuscript', made.manuscript.id);
    const input = f.input(before, 'Rejected', 'remove-unclassified');
    input.patch.workingLanguages = [{ languageId: 'replacement', orthographyId: null }];
    input.patch.newLanguages = [
      {
        draftId: 'replacement',
        definition: { name: { und: 'Replacement' }, sourceType: 'user-custom' },
      },
    ];
    expect(
      f.call('metadata.languageUses', {
        id: before.id,
        kind: 'manuscript',
        objectLanguages: input.patch.objectLanguages,
        workingLanguages: input.patch.workingLanguages,
      }),
    ).toEqual([
      {
        role: 'working',
        languageId: 'lang',
        manuscriptTitle: { und: 'Unclassified consumer' },
        layerName: { und: contentType },
      },
    ]);
    expect(() => f.call('manuscripts.metadata.update', input)).toThrow(
      'metadata language is in use',
    );
    expect(f.read('manuscript', before.id)).toEqual(before);
  });
}
