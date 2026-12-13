import {
  exportDesktopJym,
  exportDesktopManuscriptJyt,
  importDesktopJym,
  importDesktopJyt,
} from './projectExchange';
import { historyPath, type readHistorySummary } from './historyJump';
import { interruptHistory, manuscriptScope, readCommittedHistory } from './sessionHistory';
import { withEditReceipt } from './editReceipts';
import { getManuscript } from './manuscripts';
import { createDefinition } from './customFields';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { openProject, readExistingProjectIdentity } from './openProject';
import { createConfiguredProject } from './projectCreation';
import { callDesktopFixture as callDesktopSession } from '../../test/desktopLayerFixture';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import { type MetadataSnapshot } from './metadataSnapshot';
import { editMetadataBatch, metadataScope, type MetadataUpdate } from './projectMetadata';
import { withHistoryTransaction, rememberHistoryFrame, type historyState } from './sessionHistory';
import type { ConfiguredManuscriptResult } from './projectCreation';
import type { Layer } from './layers';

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
    title: { und: 'Original' },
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
    ...(current.kind === 'manuscript' ? { expectedGeneration: current.lifecycleGeneration! } : {}),
    operationId,
    patch: {
      title,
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
  function make(
    name: string,
    fieldValues?: Record<string, unknown>,
  ): ConfiguredManuscriptResult & { layer: Layer };
  function make(
    name: string,
    fieldValues: Record<string, unknown>,
    withLayer: false,
  ): ConfiguredManuscriptResult;
  function make(name: string, fieldValues: Record<string, unknown> = {}, withLayer = true) {
    const made = call<ConfiguredManuscriptResult>('manuscripts.createConfigured', {
      title: { und: name },
      mode: 'text',
      assetId: null,
      layerName: { und: 'Text' },
      defaultLanguageId: 'lang',
      objectLanguages: [{ languageId: 'lang' }],
      workingLanguages: [{ languageId: 'lang' }],
      newLanguages: [],
      fieldValues,
      layerFieldValues: {},
      operationId: name,
    });
    if (!withLayer) return made;
    const layer = call<Layer>('layers.create', {
      manuscriptId: made.manuscript.id,
      key: 'tx',
      name: { und: 'Text' },
      tierType: 'time-aligned',
      contentType: 'transcription',
      languageId: 'lang',
      operationId: `${name}-layer`,
    });
    return { ...made, layer };
  }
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
    get db() {
      return requireDesktopSession(sessionId).db;
    },
  };
}

it.each([
  ['project', 'project_title_nonempty_update', '{"und":"Original","zh":"Other"}'],
  ['manuscripts', 'fieldwork_manuscript_title_update', '{"und":"First","und":"Other"}'],
])('rejects ambiguous %s titles on reopen even with intact triggers', (table, trigger, title) => {
  const f = fixture();
  f.make('Original');
  const { sql } = f.db.prepare('SELECT sql FROM sqlite_master WHERE name=?').get(trigger) as {
    sql: string;
  };
  f.db.exec(`DROP TRIGGER ${trigger}`);
  f.db.prepare(`UPDATE ${table} SET title_json=?`).run(title);
  f.db.exec(sql);
  resetDesktopSessions();
  expect(() => readExistingProjectIdentity(f.folder)).toThrow(/title/);
});

it('rejects non-original title patches before changing project or manuscript metadata', () => {
  const f = fixture();
  const id = f.make('Original').manuscript.id;
  for (const current of [f.read('project', 'project'), f.read('manuscript', id)]) {
    const method =
      current.kind === 'project' ? 'project.metadata.update' : 'manuscripts.metadata.update';
    const input = f.input(current, 'Original', 'invalid-title');
    for (const title of [{ und: 'Other' }, 'A\0B', '　']) {
      expect(() => f.call(method, { ...input, patch: { ...input.patch, title } })).toThrow(/title/);
    }
    expect(f.read(current.kind, current.id)).toEqual(current);
  }
});

it('edits project metadata with receipt replay, conflict protection, stable undo/redo and monotonic revisions', () => {
  const f = fixture();
  const initial = f.read('project', 'project');
  const input = f.input(initial, ' Cafe\u0301 ', 'rename');
  const renamed = f.call<MetadataSnapshot>('project.metadata.update', input);
  expect(renamed).toMatchObject({ title: { und: ' Cafe\u0301 ' }, revision: 1 });
  const after = f.state('project/project');
  expect(f.call('project.metadata.update', input)).toEqual(renamed);
  expect(f.state('project/project')).toEqual(after);
  expect(() =>
    f.call('project.metadata.update', {
      ...input,
      patch: { ...input.patch, title: 'Different' },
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

it('undoes configured creation through the retained lifecycle and redoes the manuscript without a layer', () => {
  const f = fixture();
  const made = f.call<ConfiguredManuscriptResult>('manuscripts.createConfigured', {
    title: { und: 'Created' },
    mode: 'text',
    assetId: null,
    layerName: { und: 'Text' },
    defaultLanguageId: 'lang',
    objectLanguages: [{ languageId: 'lang' }],
    workingLanguages: [{ languageId: 'lang' }],
    newLanguages: [],
    fieldValues: {},
    layerFieldValues: {},
    operationId: 'Created',
  });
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
  expect(f.call<{ id: string }[]>('layers.list', { manuscriptId: made.manuscript.id })).toEqual([]);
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
  const made = f.make('Original manuscript', { [field.id]: 'Preserve this context' }, false);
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

it('records layer creation only in the edited manuscript and preserves books on failure or replay', () => {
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
  expect(f.state(`manuscript/${a.manuscript.id}`).undo.at(-1)?.operationIds).toEqual([
    'extra-layer',
  ]);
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
            assetId: null,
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

it('blocks removal of a selected variety, renames all references and replays the shared history', () => {
  const f = fixture();
  const made = f.make('Variety manuscript');
  const retained = f.make('Recoverable layer');
  const initialized = f.input(f.read('project', 'project'), 'Project', 'add-varieties');
  initialized.patch.objectLanguages = [
    { languageId: 'lang', orthographyId: null, dialects: ['North'] },
  ];
  initialized.patch.workingLanguages = [
    { languageId: 'lang', orthographyId: null, dialects: ['South'] },
  ];
  f.call('project.metadata.update', initialized);

  const get = (id = made.layer.id) =>
    f.call<import('./layerMetadata').LayerMetadataView>('layers.metadata.get', {
      id,
    });
  f.db.prepare("UPDATE layers SET access_rights = 'restricted' WHERE id = ?").run(made.layer.id);
  expect(get().metadata).not.toHaveProperty('accessRights');
  expect(() =>
    f.call('layers.metadata.update', {
      id: made.layer.id,
      baseline: get().baseline,
      operationId: 'set-layer-access',
      patch: { accessRights: 'open' },
    }),
  ).toThrow('desktop call field accessRights is not supported');
  const layerWrite = {
    id: made.layer.id,
    baseline: get().baseline,
    operationId: 'bind-north',
    patch: { dialect: 'North', varietyRole: 'object' },
  };
  const changed = f.call('layers.metadata.update', layerWrite);
  expect(f.call('layers.metadata.update', layerWrite)).toEqual(changed);
  expect(get().metadata.dialect).toBe('North');
  expect(f.db.prepare('SELECT access_rights FROM layers WHERE id = ?').get(made.layer.id)).toEqual({
    access_rights: 'restricted',
  });
  expect(() =>
    f.call('layers.metadata.update', { ...layerWrite, operationId: 'stale-north' }),
  ).toThrow('layer metadata base changed');

  f.call('layers.metadata.update', {
    ...layerWrite,
    id: retained.layer.id,
    baseline: get(retained.layer.id).baseline,
    operationId: 'bind-north-recoverable',
  });
  f.call('layers.delete', { id: retained.layer.id, mode: 'soft' });
  const remove = f.input(f.read('project', 'project'), 'Project', 'remove-north');
  remove.patch.objectLanguages = [{ languageId: 'lang', orthographyId: null }];
  expect(() => f.call('project.metadata.update', remove)).toThrow('variety is in use');
  expect(get().metadata.dialect).toBe('North');

  const rename = f.input(f.read('project', 'project'), 'Project', 'rename-north');
  rename.patch.objectLanguages = [
    { languageId: 'lang', orthographyId: null, dialects: ['Northern'] },
  ];
  rename.patch.varietyRenames = [
    { role: 'object', languageId: 'lang', field: 'dialect', from: 'North', to: 'Northern' },
  ];
  const impact = f.call<{ basis: string; uses: unknown[] }>('metadata.varietyUses', {
    objectLanguages: rename.patch.objectLanguages,
    workingLanguages: rename.patch.workingLanguages,
    renames: rename.patch.varietyRenames,
  });
  expect(impact.uses).toHaveLength(2);
  expect(impact.uses).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        id: made.layer.id,
        name: 'North',
        replacement: 'Northern',
        deleted: false,
      }),
      expect.objectContaining({
        id: retained.layer.id,
        name: 'North',
        replacement: 'Northern',
        deleted: true,
      }),
    ]),
  );
  rename.patch.varietyBasis = impact.basis;
  f.call('project.metadata.update', rename);
  expect(get().metadata.dialect).toBe('Northern');
  expect(f.state('project/project').undo.at(-1)?.frameId).toBe(
    f.state(`manuscript/${made.manuscript.id}`).undo.at(-1)?.frameId,
  );
  f.call('history.undo', f.request('project/project', 'undo', 'undo-rename'));
  expect(get().metadata.dialect).toBe('North');
  f.call('history.redo', f.request('project/project', 'redo', 'redo-rename'));
  f.call('reopen');
  expect(get().metadata).toMatchObject({ dialect: 'Northern', varietyRole: 'object' });
  expect(f.read('project', 'project').objectLanguages[0]?.dialects).toEqual(['Northern']);
  expect(f.read('project', 'project').workingLanguages[0]?.dialects).toEqual(['South']);
  f.call('layers.restore', { id: retained.layer.id });
  expect(get(retained.layer.id).metadata.dialect).toBe('Northern');
});

it('saves two dialect renames and two vernacular renames for one language together', () => {
  const f = fixture();
  const seed = f.input(f.read('project', 'project'), 'Project', 'seed-two-varieties');
  seed.patch.objectLanguages = [
    { languageId: 'lang', orthographyId: null, dialects: ['a', 'b'], vernaculars: ['p', 'q'] },
  ];
  f.call('project.metadata.update', seed);
  const rename = f.input(f.read('project', 'project'), 'Project', 'rename-two-varieties');
  rename.patch.objectLanguages = [
    { languageId: 'lang', orthographyId: null, dialects: ['c', 'd'], vernaculars: ['r', 's'] },
  ];
  const renames = [
    { role: 'object' as const, languageId: 'lang', field: 'dialect' as const, from: 'a', to: 'c' },
    { role: 'object' as const, languageId: 'lang', field: 'dialect' as const, from: 'b', to: 'd' },
    {
      role: 'object' as const,
      languageId: 'lang',
      field: 'vernacular' as const,
      from: 'p',
      to: 'r',
    },
    {
      role: 'object' as const,
      languageId: 'lang',
      field: 'vernacular' as const,
      from: 'q',
      to: 's',
    },
  ];
  const impact = f.call<{ basis: string }>('metadata.varietyUses', {
    objectLanguages: rename.patch.objectLanguages,
    workingLanguages: rename.patch.workingLanguages,
    renames,
  });
  rename.patch.varietyRenames = renames;
  rename.patch.varietyBasis = impact.basis;
  f.call('project.metadata.update', rename);
  expect(f.read('project', 'project').objectLanguages[0]).toMatchObject({
    dialects: ['c', 'd'],
    vernaculars: ['r', 's'],
  });
});

it('requires explicit record choices before splitting and merging, and restores the record on undo', () => {
  const f = fixture();
  const made = f.make('Record manuscript');
  const layerId = made.layer.id;
  const unit = f.call<{ id: string }>('units.create', { layerId, text: 'tata' });
  const target = { unitId: unit.id, textLayerId: layerId };
  const initial = f.call<import('./unitRecords').UnitRecord>('units.record.get', target);
  const update = {
    ...target,
    operationId: 'record',
    baseline: initial,
    patch: { addressee: 'A', ungrammatical: 'suspect', actualForm: 'ta' },
  };
  const record = f.call<import('./unitRecords').UnitRecord>('units.record.update', update);
  expect(f.call('units.record.update', update)).toEqual(record);
  const preview = f.call<import('./unitSplitTextPlan').SplitTextPreview>('units.splitPreview', {
    unitId: unit.id,
  });
  expect(preview.recordFields).toHaveLength(3);
  const args = { ...target, cutIndex: 2, rawInput: 'tata', baseline: preview.baseline };
  expect(() => f.call('units.split', args)).toThrow('split record choices are incomplete');
  expect(f.call('units.record.get', target)).toEqual(record);
  const split = f.call<{ left: { id: string }; right: { id: string } }>('units.split', {
    ...args,
    recordChoices: preview.recordFields?.map(({ unitId, layerId, field }) => ({
      unitId,
      layerId,
      field,
      side: field === 'addressee' ? 'both' : 'right',
    })),
  });
  const read = (unitId: string) => f.call('units.record.get', { unitId, textLayerId: layerId });
  expect(read(split.left.id)).toMatchObject({
    addressee: 'A',
    actualForm: null,
    ungrammatical: false,
  });
  expect(read(split.right.id)).toMatchObject({
    addressee: 'A',
    actualForm: 'ta',
    ungrammatical: 'suspect',
  });
  const pair = { keepId: split.left.id, removeId: split.right.id };
  const merge = f.call<import('./unitMerge').MergePreview>('units.mergePreview', pair);
  expect(merge.recordConflicts).toHaveLength(2);
  expect(() => f.call('units.merge', { ...pair, baseline: merge.baseline })).toThrow(
    'merge record choices are incomplete',
  );
  const merged = f.call<{ id: string }>('units.merge', {
    ...pair,
    baseline: merge.baseline,
    recordChoices: merge.recordConflicts?.map(({ layerId, field }) => ({
      layerId,
      field,
      value: field === 'ungrammatical' ? false : 'ta',
    })),
  });
  expect(read(merged.id)).toMatchObject({ addressee: 'A', actualForm: 'ta', ungrammatical: false });
  f.call('history.undo', f.request(`manuscript/${made.manuscript.id}`, 'undo', 'undo-merge'));
  expect(read(split.right.id)).toMatchObject({ actualForm: 'ta', ungrammatical: 'suspect' });
  f.call('history.redo', f.request(`manuscript/${made.manuscript.id}`, 'redo', 'redo-merge'));
  f.call('reopen');
  expect(read(merged.id)).toMatchObject({ actualForm: 'ta', ungrammatical: false });
});

it('preserves selected form history across body edits, a cross-cut split, and reopen', () => {
  const f = fixture();
  const made = f.make('Selected forms');
  const layerId = made.layer.id;
  const unit = f.call<{ id: string }>('units.create', { layerId, text: 'tak mora' });
  const scope = `manuscript/${made.manuscript.id}`;
  const target = (unitId: string) => ({ unitId, textLayerId: layerId, includeForms: true });
  const read = (unitId = unit.id) =>
    f.call<import('./unitRecords').UnitRecord>('units.record.get', target(unitId));
  const save = (unitId: string, operationId: string, baseline = read(unitId), end = 3) =>
    f.call('units.record.update', {
      unitId,
      textLayerId: layerId,
      operationId,
      baseline,
      patch: {},
      formEdit: {
        type: 'save',
        textId: baseline.forms?.textId,
        revision: baseline.forms?.revision,
        id: 'selected-tak',
        start: 0,
        end,
        side: 'actual',
        counterpart: 'tek',
      },
    });
  save(unit.id, 'save-form');
  const snapshot = read();
  const expectRange = (unitId: string, shape: object) =>
    expect(read(unitId).forms?.ranges).toEqual([expect.objectContaining(shape)]);
  expectRange(unit.id, { start: 0, end: 3, selected: 'tak', needsReview: false });
  const write = (text: string, operationId: string) =>
    f.call('units.updateText', { unitId: unit.id, textLayerId: layerId, text, operationId });
  write('x tak mora', 'prefix');
  expectRange(unit.id, { start: 2, end: 5, needsReview: false });
  write('tak mora', 'remove-prefix');
  expect(() => save(unit.id, 'stale-form', snapshot)).toThrow('selection changed');
  write('tok mora', 'inside-form');
  expectRange(unit.id, { selected: 'tak', counterpart: 'tek', needsReview: true });
  f.call('history.undo', f.request(scope, 'undo', 'undo-inside'));
  expectRange(unit.id, { selected: 'tak', needsReview: false });
  const preview = f.call<import('./unitSplitTextPlan').SplitTextPreview>('units.splitPreview', {
    unitId: unit.id,
  });
  const split = f.call<{ left: { id: string }; right: { id: string } }>('units.split', {
    unitId: unit.id,
    textLayerId: layerId,
    rawInput: 'tak mora',
    cutIndex: 2,
    baseline: preview.baseline,
    operationId: 'split-form',
  });
  for (const id of [split.left.id, split.right.id])
    expectRange(id, { id: 'selected-tak', selected: 'tak', needsReview: true });
  save(split.left.id, 'resolve-form', read(split.left.id), 2);
  expectRange(split.left.id, { selected: 'ta', needsReview: false });
  expect(read(split.right.id).forms?.ranges).toEqual([]);
  f.call('history.undo', f.request(scope, 'undo', 'undo-form-resolution'));
  expectRange(split.right.id, { id: 'selected-tak', needsReview: true });
  f.call('history.redo', f.request(scope, 'redo', 'redo-form-resolution'));
  f.call('reopen');
  expectRange(split.left.id, { selected: 'ta', counterpart: 'tek', needsReview: false });
  expect(read(split.right.id).forms?.ranges).toEqual([]);
  const pair = { keepId: split.left.id, removeId: split.right.id };
  const merge = f.call<import('./unitMerge').MergePreview>('units.mergePreview', pair);
  const merged = f.call<{ id: string }>('units.merge', {
    ...pair,
    baseline: merge.baseline,
    operationId: 'merge-form',
  });
  expectRange(merged.id, { start: 0, end: 2, selected: 'ta', needsReview: false });
  f.call('history.undo', f.request(scope, 'undo', 'undo-merge-form'));
  expectRange(split.left.id, { selected: 'ta', counterpart: 'tek', needsReview: false });
});

it('replays translation-layer migration, retaining the record carrier identity', () => {
  const f = fixture();
  const made = f.make('Layer migration');
  const makeTranslation = (key: string) =>
    f.call<{ id: string }>('layers.create', {
      manuscriptId: made.manuscript.id,
      key,
      name: { en: key },
      tierType: 'symbolic-association',
      contentType: 'translation',
      languageId: 'lang',
      hosts: [{ hostLayerId: made.layer.id, preferred: true }],
    }).id;
  const source = makeTranslation('source');
  const target = makeTranslation('target');
  const unit = f.call<{ id: string }>('units.create', { layerId: made.layer.id, text: 'ma' });
  const read = (textLayerId: string) =>
    f.call<import('./unitRecords').UnitRecord>('units.record.get', {
      unitId: unit.id,
      textLayerId,
    });
  const record = f.call('units.record.update', {
    unitId: unit.id,
    textLayerId: source,
    baseline: read(source),
    patch: { actualForm: 'form' },
    operationId: 'translation-record',
  });
  const args = { id: source, mode: 'migrate', targetLayerId: target, operationId: 'move-record' };
  const scope = `manuscript/${made.manuscript.id}`;
  const moved = f.call('layers.delete', args);
  const after = f.state(scope);
  expect(f.call('layers.delete', args)).toEqual(moved);
  expect(f.state(scope)).toEqual(after);
  expect(
    f.call('units.inspectEdit', {
      kind: 'layers.delete',
      operationId: args.operationId,
      payload: args,
    }),
  ).toEqual({ status: 'committed', result: moved });
  expect(read(target)).toEqual(record);
  f.call('history.undo', f.request(scope, 'undo', 'undo-move-record'));
  expect(read(source)).toEqual(record);
  expect(read(target)).toMatchObject({ textId: null, actualForm: null, ungrammatical: false });
  f.call('history.redo', f.request(scope, 'redo', 'redo-move-record'));
  f.call('reopen');
  expect(read(target)).toEqual(record);
});

it('restores a deleted default only with an explicit current-default decision', () => {
  const f = fixture();
  const made = f.make('Default conflict');
  const one = made.layer.id;
  const two = f.call<{ id: string }>('layers.create', {
    manuscriptId: made.manuscript.id,
    key: 'another',
    name: { en: 'Another' },
    tierType: 'time-aligned',
    contentType: 'transcription',
    languageId: 'lang',
  }).id;
  const read = (id: string) =>
    f.call<import('./layerMetadata').LayerMetadataView>('layers.metadata.get', { id });
  const choose = (id: string, operationId: string) =>
    f.call('layers.metadata.update', {
      id,
      operationId,
      baseline: read(id).baseline,
      patch: { isDefault: true },
    });
  choose(one, 'default-first');
  f.call('layers.delete', { id: one, mode: 'soft' });
  choose(two, 'default-second');
  expect(f.call('layers.listDeleted')).toMatchObject([{ id: one, defaultConflict: { id: two } }]);
  expect(() => f.call('layers.restore', { id: one })).toThrow(/default/);
  expect(() =>
    f.call('layers.restore', { id: one, defaultConflict: { expectedId: one, choice: 'replace' } }),
  ).toThrow(/default/);
  f.call('layers.restore', { id: one, defaultConflict: { expectedId: two, choice: 'replace' } });
  expect(read(one).metadata.isDefault).toBe(true);
  expect(read(two).metadata.isDefault).toBe(false);
  const scope = `manuscript/${made.manuscript.id}`;
  f.call('history.undo', f.request(scope, 'undo', 'undo-default-restore'));
  expect(read(two).metadata.isDefault).toBe(true);
  f.call('history.redo', f.request(scope, 'redo', 'redo-default-restore'));
  f.call('reopen');
  expect(read(one).metadata.isDefault).toBe(true);
});

it('keeps layer records through an ordinary clear and through segment deletion recovery', () => {
  const f = fixture();
  const made = f.make('Record carrier');
  const layerId = f.call<{ id: string }>('layers.create', {
    manuscriptId: made.manuscript.id,
    key: 'translation',
    name: { en: 'Translation' },
    contentType: 'translation',
    tierType: 'symbolic-association',
    languageId: 'lang',
    hosts: [{ hostLayerId: made.layer.id, preferred: true }],
  }).id;
  const unit = f.call<{ id: string }>('units.create', { layerId: made.layer.id, text: 'original' });
  const target = { unitId: unit.id, textLayerId: layerId };
  const read = () => f.call('units.record.get', target);
  const record = f.call('units.record.update', {
    ...target,
    baseline: read(),
    patch: { targetForm: 'preferred' },
    operationId: 'translation-only',
  });
  expect(f.call('units.record.get', { ...target, textLayerId: made.layer.id })).toMatchObject({
    ungrammatical: false,
    targetForm: null,
  });
  f.call('units.updateText', { ...target, text: 'Translation' });
  expect(() =>
    f.call('units.record.update', {
      ...target,
      baseline: read(),
      patch: { ungrammatical: 'suspect' },
      operationId: 'reject-translation-grammar',
    }),
  ).toThrow('grammar marks only apply to transcription');
  const clear = f.call<{ fingerprint: string }>('units.deletePreview', target);
  f.call('units.delete', {
    ...target,
    fingerprint: clear.fingerprint,
    operationId: 'clear-translation-text',
  });
  expect(read()).toEqual(record);
  const scope = `manuscript/${made.manuscript.id}`;
  f.call('history.undo', f.request(scope, 'undo', 'undo-clear-translation'));
  expect(read()).toEqual(record);
  expect(f.call('units.list', { layerId })).toMatchObject([{ id: unit.id, text: 'Translation' }]);
  const full = { unitId: unit.id };
  const remove = f.call<{ fingerprint: string }>('units.deletePreview', full);
  f.call('units.delete', {
    ...full,
    fingerprint: remove.fingerprint,
    operationId: 'delete-with-translation',
  });
  f.call('history.undo', f.request(scope, 'undo', 'undo-delete-with-translation'));
  expect(read()).toEqual(record);
});

it('round-trips layer variety references and segment records through manuscript JYT and JYM', () => {
  const f = fixture();
  const made = f.make('Exchange records');
  const change = f.input(f.read('project', 'project'), 'Project', 'seed-varieties');
  change.patch.objectLanguages = [
    {
      languageId: 'lang',
      orthographyId: null,
      dialects: ['North'],
      vernaculars: ['Harbour'],
    },
  ];
  f.call('project.metadata.update', change);
  const orthography = (label: string) =>
    f.call<{ id: string }>('orthographies.create', {
      languageId: 'lang',
      name: { en: label },
      scriptTag: 'Latn',
      sourceType: 'user-custom',
    }).id;
  const orthographyId = orthography('Practical');
  const bridgeId = f.call<{ id: string }>('bridges.create', {
    sourceOrthographyId: orthographyId,
    targetOrthographyId: orthography('Phonetic'),
    engine: 'manual',
    rules: {},
  }).id;
  const layerId = made.layer.id;
  const view = f.call<import('./layerMetadata').LayerMetadataView>('layers.metadata.get', {
    id: layerId,
  });
  const patch = {
    dialect: 'North',
    vernacular: 'Harbour',
    varietyRole: 'object',
    isDefault: true,
    orthographyId,
    bridgeId,
    dataCategory: 'Field notes',
    participantLabel: 'P1',
    delimiter: ' \t ',
  };
  f.call('layers.metadata.update', {
    id: layerId,
    baseline: view.baseline,
    patch,
    operationId: 'pack-layer',
  });
  const style = {
    id: layerId,
    displayFont: null,
    displayFontSize: null,
    displayBold: false,
    displayItalic: false,
  };
  expect(() => f.call('layers.setStyle', { ...style, orthographyId: null, reset: true })).toThrow(
    'layer bridge does not match its orthography',
  );
  expect(() =>
    f.call('layers.setStyle', { ...style, orthographyId: orthography('Other') }),
  ).toThrow('layer bridge does not match its orthography');
  f.call('reopen');
  expect(f.call('layers.metadata.get', { id: layerId })).toMatchObject({
    metadata: { orthographyId, bridgeId },
  });
  const unit = f.call<{ id: string }>('units.create', { layerId, text: 'ma' });
  const target = { unitId: unit.id, textLayerId: layerId };
  const saved = f.call('units.record.update', {
    ...target,
    baseline: f.call('units.record.get', target),
    operationId: 'pack-record',
    patch: { addressee: 'A', ungrammatical: true, targetForm: 'mãe' },
  });
  const getForms = { ...target, includeForms: true };
  const current = f.call<import('./unitRecords').UnitRecord>('units.record.get', getForms);
  f.call('units.record.update', {
    ...target,
    baseline: current,
    operationId: 'pack-form-range',
    patch: {},
    formEdit: {
      type: 'save',
      id: 'exchange-form',
      textId: current.forms?.textId,
      revision: current.forms?.revision,
      start: 0,
      end: 2,
      side: 'actual',
      counterpart: 'mãe',
    },
  });
  const packages = [
    [exportDesktopManuscriptJyt(f.db, [made.manuscript.id]), importDesktopJyt],
    [exportDesktopJym(f.db, f.folder), importDesktopJym],
  ] as const;
  for (const [bytes, install] of packages) {
    const destination = mkdtempSync(join(tmpdir(), 'jieyu-record-import-'));
    roots.push(destination);
    install(destination, bytes);
    const session = openDesktopSession(destination, [destination]).sessionId;
    expect(callDesktopSession(session, 'layers.metadata.get', { id: layerId })).toMatchObject({
      metadata: patch,
    });
    expect(callDesktopSession(session, 'units.record.get', target)).toEqual(saved);
    expect(callDesktopSession(session, 'units.record.get', getForms)).toMatchObject({
      forms: {
        body: 'ma',
        ranges: [{ id: 'exchange-form', selected: 'ma', counterpart: 'mãe' }],
      },
    });
  }
});

it.each([false, true])(
  'replays record edits after redoing their split (empty carrier: %s)',
  (empty) => {
    const f = fixture();
    const made = f.make('Record after split');
    const textLayerId = made.layer.id;
    const recordedLayerId = empty
      ? f.call<{ id: string }>('layers.create', {
          manuscriptId: made.manuscript.id,
          key: 'translation',
          name: { und: 'Translation' },
          tierType: 'symbolic-association',
          contentType: 'translation',
          languageId: 'lang',
          hosts: [{ hostLayerId: textLayerId, preferred: true }],
        }).id
      : textLayerId;
    const unit = f.call<{ id: string }>('units.create', { layerId: textLayerId, text: 'tata' });
    const { right } = f.call<{ right: { id: string } }>('units.split', {
      unitId: unit.id,
      textLayerId,
      cutIndex: 2,
      rawInput: 'tata',
      operationId: 'split-for-record',
    });
    const target = { unitId: right.id, textLayerId: recordedLayerId };
    const read = () => f.call<import('./unitRecords').UnitRecord>('units.record.get', target);
    const before = read();
    expect(before.textId === null).toBe(empty);
    const saved = f.call('units.record.update', {
      ...target,
      baseline: before,
      patch: { actualForm: 'ta' },
      operationId: 'record-after-split',
    });
    const scope = `manuscript/${made.manuscript.id}`;
    f.call('history.undo', f.request(scope, 'undo', 'undo-record'));
    expect(read()).toEqual({
      ...before,
      textId: empty ? (saved as { textId: string }).textId : before.textId,
    });
    f.call('history.undo', f.request(scope, 'undo', 'undo-split'));
    f.call('history.redo', f.request(scope, 'redo', 'redo-split'));
    expect(read()).toEqual(before);
    f.call('history.redo', f.request(scope, 'redo', 'redo-record'));
    f.call('reopen');
    expect(read()).toEqual(saved);
  },
);

it('replays migration of interleaved timed units with their IDs and records', () => {
  const f = fixture();
  const made = f.make('Timed layer migration');
  const source = made.layer.id;
  const target = f.call<{ id: string }>('layers.create', {
    manuscriptId: made.manuscript.id,
    key: 'target',
    name: { und: 'Target' },
    tierType: 'time-aligned',
    contentType: 'transcription',
    languageId: 'lang',
  }).id;
  const make = (layerId: string, startMs: number) =>
    f.call<{ id: string }>('units.create', {
      layerId,
      startMs,
      endMs: startMs + 500,
      text: String(startMs),
    });
  const first = make(source, 0);
  const last = make(source, 2000);
  const middle = make(target, 1000);
  const record = { unitId: last.id, textLayerId: source };
  const saved = f.call('units.record.update', {
    ...record,
    baseline: f.call('units.record.get', record),
    patch: { actualForm: 'ta' },
    operationId: 'save-timed-record',
  });
  const list = (layerId: string) =>
    f.call<{ id: string }[]>('units.list', { layerId }).map(({ id }) => id);
  const scope = `manuscript/${made.manuscript.id}`;
  f.call('layers.delete', {
    id: source,
    mode: 'migrate',
    targetLayerId: target,
    operationId: 'migrate-timed',
  });
  expect(list(target)).toEqual([first.id, middle.id, last.id]);
  f.call('history.undo', f.request(scope, 'undo', 'undo-migrate-timed'));
  expect(list(source)).toEqual([first.id, last.id]);
  expect(list(target)).toEqual([middle.id]);
  f.call('history.redo', f.request(scope, 'redo', 'redo-migrate-timed'));
  f.call('reopen');
  expect(list(target)).toEqual([first.id, middle.id, last.id]);
  expect(f.call('units.record.get', { ...record, textLayerId: target })).toEqual(saved);
});

it('records conversation and message steps without affecting manuscripts and records analysis only on its host', () => {
  const f = fixture();
  const a = f.make('A');
  const b = f.make('B');
  const project = 'project/project';
  const first = 'manuscript/' + a.manuscript.id;
  const second = manuscriptScope(b.manuscript.id);
  const { id: unitId } = f.call<{ id: string }>('units.create', {
    layerId: a.layer.id,
    startMs: null,
    endMs: null,
    text: 'word',
  });
  const [word] = f.call<{ id: string }[]>('analysis.segmentWords', { unitId });
  f.update(f.read('project', 'project'), 'New', 'project-title');
  f.update(f.read('manuscript', a.manuscript.id), 'New A', 'aa');
  f.update(f.read('manuscript', b.manuscript.id), 'New B', 'bb');
  f.call('history.undo', f.request(second, 'undo', 'undo-b'));
  const histories = () => [project, first, second].map(f.state);
  const before = histories();
  const { id: conversationId } = f.call<{ id: string }>('conversations.create', {
    title: 'Messages',
  });
  const created = histories();
  expect(created[0]!.undo.slice(0, -1)).toEqual(before[0]!.undo);
  expect(created[0]!.undo.at(-1)?.kind).toBe('projectRecord');
  expect(created.slice(1)).toEqual(before.slice(1));
  const message = { conversationId, role: 'user', body: 'hello' };
  expect(() => f.call('messages.append', { ...message, conversationId: 'missing' })).toThrow(
    'conversation is missing',
  );
  f.db.exec(
    "CREATE TRIGGER fail_message AFTER INSERT ON messages BEGIN SELECT RAISE(ABORT,'message fault'); END;",
  );
  expect(() => f.call('messages.append', message)).toThrow('message fault');
  f.db.exec('DROP TRIGGER fail_message');
  expect(f.call('messages.list', { conversationId })).toEqual([]);
  expect(histories()).toEqual(created);
  f.call('messages.append', message);
  expect(f.call('messages.list', { conversationId })).toMatchObject([{ body: 'hello' }]);
  const appended = histories();
  expect(appended[0]!.undo.slice(0, -1)).toEqual(created[0]!.undo);
  expect(appended[0]!.undo.at(-1)?.kind).toBe('projectRecord');
  expect(appended.slice(1)).toEqual(before.slice(1));
  f.call('analysis.segmentWords', { unitId });
  expect(histories()).toEqual(appended);
  const { manuscriptGeneration, analysisGeneration, graphFingerprint } = f.call<{
    manuscriptGeneration: number;
    analysisGeneration: number;
    graphFingerprint: string;
  }>('analysis.readState', { unitId });
  f.call('analysis.apply', {
    unitId,
    expected: { manuscriptGeneration, analysisGeneration, graphFingerprint },
    changes: [{ action: 'node.setField', nodeId: word!.id, field: 'pos', value: 'v' }],
  });
  expect(f.state(first).undo.slice(0, -1)).toEqual(before[1]!.undo);
  expect(f.state(first).undo.at(-1)?.kind).toBe('analysis');
  expect(f.state(second)).toEqual(before[2]);
  expect(f.state(project)).toEqual(appended[0]);
  f.call('history.redo', f.request(second, 'redo', 'redo-b'));
  f.call('history.undo', f.request(project, 'undo', 'undo-message'));
  expect(f.call('messages.list', { conversationId })).toEqual([]);
  f.call('history.undo', f.request(project, 'undo', 'undo-conversation'));
  expect(f.call('conversations.list', {})).toEqual([]);
  f.call('history.undo', f.request(project, 'undo', 'undo-p'));
  expect(f.read('manuscript', b.manuscript.id).title.und).toBe('New B');
  expect(f.read('project', 'project').title.und).toBe('Original');
});

it('cuts only through a shared step, leaves later independent edits reachable and rolls back an interruption', () => {
  const f = fixture();
  const a = f.make('First');
  const b = f.make('Second');
  const first = 'manuscript/' + a.manuscript.id;
  const second = manuscriptScope(b.manuscript.id);
  withHistoryTransaction(f.db, () => {
    const undo = editMetadataBatch(
      f.db,
      [a, b].map(({ manuscript: { id } }) => ({
        kind: 'manuscript',
        input: f.input(f.read('manuscript', id), 'Shared', 'shared-' + id),
      })),
    );
    rememberHistoryFrame(f.sessionId, { kind: 'metadata', undo }, undo.after.map(metadataScope));
  });
  f.update(f.read('manuscript', b.manuscript.id), 'Later', 'later');
  const before = [f.state(first), f.state(second)];
  const summary = () =>
    f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', { scopeId: second });
  const snapshot = summary();
  expect(snapshot.revisions).toEqual({
    [first]: before[0]!.revision,
    [second]: before[1]!.revision,
  });
  const path = (revisions: Record<string, number>) =>
    historyPath(readCommittedHistory().books.get(f.sessionId), snapshot.epoch, {
      scopeId: second,
      epoch: snapshot.epoch,
      revisions,
      target: { kind: 'initial' },
    });
  expect(path(snapshot.revisions).frames.map((frame) => frame.frameId)).toEqual(
    before[1]!.undo.map((frame) => frame.frameId).reverse(),
  );
  expect(() => path({ [second]: before[1]!.revision })).toThrow('revision is stale');
  expect(() => path({ ...snapshot.revisions, 'project/project': 0 })).toThrow('revision is stale');
  const input = {
    anchor: { kind: 'layer', layerId: a.layer.id },
    content: { und: 'note' },
    operationId: 'note',
  };
  f.db.exec(
    "CREATE TABLE deferred_failure (id TEXT REFERENCES manuscripts(id) DEFERRABLE INITIALLY DEFERRED); CREATE TRIGGER reject_note AFTER INSERT ON notes BEGIN INSERT INTO deferred_failure VALUES ('missing'); END;",
  );
  expect(() => f.call('notes.create', input)).toThrow(/FOREIGN KEY/i);
  expect([f.state(first), f.state(second)]).toEqual(before);
  expect(f.db.prepare('SELECT id FROM notes').all()).toEqual([]);
  f.db.exec('DROP TRIGGER reject_note; DROP TABLE deferred_failure');
  expect(summary()).toEqual(snapshot);
  const note = f.call<{ id: string }>('notes.create', input);
  expect(summary().interruption).toBeNull();
  expect(f.state(first).undo.slice(0, -1)).toEqual(before[0]!.undo);
  expect(f.state(first).undo.at(-1)?.kind).toBe('notes');
  expect(f.state(second)).toEqual(before[1]);
  expect(() => path(snapshot.revisions)).toThrow('revision is stale');

  // Exercise the legacy shared-prefix cut separately from the undoable note edit.
  withHistoryTransaction(f.db, () =>
    interruptHistory(f.sessionId, [manuscriptScope(a.manuscript.id)], 'notes.create'),
  );
  expect(summary().interruption).toEqual({
    method: 'notes.create',
    scopes: [first, second],
    revision: f.state(second).revision,
  });
  expect(() => path(snapshot.revisions)).toThrow('revision is stale');
  expect(f.state(first).undo).toEqual([]);
  expect(f.state(second).undo).toEqual(before[1]!.undo.slice(-1));
  f.call('history.undo', f.request(second, 'undo', 'undo-later'));
  expect(f.read('manuscript', b.manuscript.id).title.und).toBe('Shared');
  expect(f.state(second).undo).toEqual([]);
  f.update(f.read('manuscript', a.manuscript.id), 'Again', 'again');
  const after = f.state(first);
  f.call('notes.create', input);
  f.call('notes.update', { id: note.id, content: input.content });
  expect(f.state(first)).toEqual(after);
  f.call('notes.delete', { id: note.id });
  expect(f.state(first).undo.slice(0, -1)).toEqual(after.undo);
  expect(f.state(first).undo.at(-1)?.kind).toBe('notes');
  expect(f.state(second).redo).toHaveLength(1);
  withHistoryTransaction(f.db, () =>
    interruptHistory(f.sessionId, [manuscriptScope(a.manuscript.id)], 'notes.delete'),
  );
  expect(f.state(first).undo).toEqual([]);
  expect(f.state(second).redo).toHaveLength(1);
});

it('rolls back a blocked second step in both directions and commits only confirmed prefixes', () => {
  const f = fixture();
  const a = f.make('Original A').manuscript.id;
  const b = f.make('Original B').manuscript.id;
  const first = 'manuscript/' + a;
  const second = 'manuscript/' + b;
  const summary = () =>
    f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', { scopeId: first });
  f.update(f.read('manuscript', a), 'Alpha', 'a-0');
  f.update(f.read('manuscript', b), 'Beta', 'b-0');
  const prior = summary().current!;
  withHistoryTransaction(f.db, () => {
    const undo = editMetadataBatch(
      f.db,
      [a, b].map((id) => ({
        kind: 'manuscript',
        input: f.input(f.read('manuscript', id), 'Both', 'both-' + id),
      })),
    );
    rememberHistoryFrame(f.sessionId, { kind: 'metadata', undo }, undo.after.map(metadataScope));
  });
  const shared = summary().current!;
  f.update(f.read('manuscript', b), 'Later B', 'b-1');
  f.update(f.read('manuscript', a), 'Later A', 'a-1');
  const before = summary();
  const current = () => [
    summary(),
    f.state(second),
    f.db
      .prepare('SELECT id,updated_at,title_json,metadata_revision FROM manuscripts ORDER BY id')
      .all(),
  ];
  const original = current();
  const jump = (operationId: string, frameId: string) => {
    const { scopeId, epoch, revisions } = summary();
    return { scopeId, epoch, revisions, target: { kind: 'after', frameId }, operationId };
  };
  const blocked = jump('blocked', prior);
  expect(f.call('history.jump', blocked)).toEqual({
    status: 'blocked',
    reason: 'shared',
    frameId: shared,
    scopeId: second,
    safeSteps: 1,
    safeTarget: { kind: 'after', frameId: shared },
  });
  expect(current()).toEqual(original);
  const safe = { ...jump('safe', shared), revisions: { [first]: before.revisions[first] } };
  expect(f.call('history.jump', safe)).toMatchObject({ status: 'committed', moved: 1 });
  expect(f.read('manuscript', a).title.und).toBe('Both');
  expect(f.read('manuscript', b).title.und).toBe('Later B');
  expect(f.call('history.jump', jump('still-blocked', prior))).toMatchObject({
    status: 'blocked',
    safeSteps: 0,
    safeTarget: null,
  });
  f.call('history.undo', f.request(second, 'undo', 'undo-b'));
  expect(f.call('history.jump', jump('shared', prior))).toMatchObject({ moved: 1 });
  expect(f.read('manuscript', b).title.und).toBe('Beta');
  f.call('history.undo', f.request(first, 'undo', 'undo-alpha'));
  f.call('history.undo', f.request(second, 'undo', 'undo-beta'));
  const beforeRedo = current();
  expect(f.call('history.jump', jump('blocked-redo', shared))).toEqual({
    status: 'blocked',
    reason: 'shared',
    frameId: shared,
    scopeId: second,
    safeSteps: 1,
    safeTarget: { kind: 'after', frameId: prior },
  });
  expect(current()).toEqual(beforeRedo);
  const prefix = jump('prefix', prior);
  prefix.revisions = { [first]: prefix.revisions[first]! };
  expect(f.call('history.jump', prefix)).toMatchObject({ moved: 1 });
  expect(f.read('manuscript', a).title.und).toBe('Alpha');
  expect(f.read('manuscript', b).title.und).toBe('Original B');
  f.call('history.redo', f.request(second, 'redo', 'redo-beta'));
  const redo = jump('return', before.current!);
  const rolledBack = current();
  f.db.exec(
    "CREATE TRIGGER reject_jump BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt fault'); END;",
  );
  expect(() => f.call('history.jump', redo)).toThrow('receipt fault');
  expect(current()).toEqual(rolledBack);
  f.db.exec('DROP TRIGGER reject_jump');
  f.db.exec(
    "CREATE TABLE jump_failure (id TEXT REFERENCES manuscripts(id) DEFERRABLE INITIALLY DEFERRED); CREATE TRIGGER fail_commit AFTER INSERT ON edit_receipts BEGIN INSERT INTO jump_failure VALUES ('missing'); END;",
  );
  expect(() => f.call('history.jump', redo)).toThrow(/FOREIGN KEY/i);
  expect(current()).toEqual(rolledBack);
  expect(
    f.db
      .prepare('SELECT operation_id FROM edit_receipts WHERE operation_id=?')
      .get(redo.operationId),
  ).toBeUndefined();
  f.db.exec('DROP TRIGGER fail_commit; DROP TABLE jump_failure');
  const result = f.call('history.jump', redo);
  expect(result).toMatchObject({ status: 'committed', moved: 2 });
  expect(f.call('history.jump', redo)).toEqual(result);
  expect(
    f.call('units.inspectEdit', {
      operationId: redo.operationId,
      kind: 'historyJump',
      payload: redo,
    }),
  ).toEqual({ status: 'committed', result });
  expect(() => f.call('history.jump', { ...redo, target: { kind: 'initial' } })).toThrow(
    'operation id conflict',
  );
  expect(
    f.db
      .prepare(
        "SELECT operation_id FROM edit_receipts WHERE kind='historyJump' ORDER BY operation_id",
      )
      .all(),
  ).toEqual(['prefix', 'return', 'safe', 'shared'].map((operation_id) => ({ operation_id })));
  expect(f.state(second).undo.at(-1)?.frameId).toBe(shared);
  f.call('reopen');
  expect(f.read('manuscript', a).title.und).toBe('Later A');
  expect(f.read('manuscript', b).title.und).toBe('Both');
  expect(summary().epoch).not.toBe(before.epoch);
  expect(() => f.call('history.jump', { ...redo, operationId: 'stale-connection' })).toThrow(
    'session is stale',
  );
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(
    callDesktopSession(reopened.sessionId, 'history.readSummary', { scopeId: first }),
  ).toMatchObject({ rows: [], current: null });
  expect(
    callDesktopSession(reopened.sessionId, 'manuscripts.metadata.get', { id: a }),
  ).toMatchObject({ title: { und: 'Later A' } });
});

it.each(['project', 'manuscript'] as const)(
  'keeps %s undo usable after an identical field write and isolates lexeme links',
  (targetType) => {
    const f = fixture();
    const a = f.make('A');
    const b = f.make('B');
    const first = manuscriptScope(a.manuscript.id);
    const second = manuscriptScope(b.manuscript.id);
    const project = 'project/project';
    const targetId = targetType === 'project' ? 'project' : a.manuscript.id;
    const scope = targetType === 'project' ? project : first;
    const other = targetType === 'project' ? first : project;
    const definition = createDefinition(f.db, {
      targetType,
      name: { und: 'Location' },
      fieldType: 'text',
    });
    const { id: unitId } = f.call<{ id: string }>('units.create', {
      layerId: a.layer.id,
      startMs: null,
      endMs: null,
      text: 'word',
    });
    const [token] = f.call<{ id: string }[]>('analysis.segmentWords', { unitId });
    const tokenId = token!.id;
    f.update(f.read('manuscript', a.manuscript.id), 'Changed A', 'edit-a');
    f.update(f.read('manuscript', b.manuscript.id), 'Changed B', 'edit-b');
    f.call('history.undo', f.request(second, 'undo', 'undo-b'));
    f.update(f.read('project', 'project'), 'New', 'edit-p');
    const histories = () => [first, second, project].map(f.state);
    const before = histories();
    f.call('lexicon.saveEntry', {
      id: 'lex',
      entry: { headword: 'word', senses: [{ id: 'sense', definitions: [{ text: 'word' }] }] },
    });
    const afterEntry = histories();
    expect(afterEntry.slice(0, 2)).toEqual(before.slice(0, 2));
    expect(f.state(project).undo.slice(0, -1)).toEqual(before[2]!.undo);
    expect(f.state(project).undo.at(-1)?.kind).toBe('lexicon');
    f.call('lexicon.clearTokenLink', { tokenId });
    expect(histories()).toEqual(afterEntry);
    f.call('lexicon.replaceTokenLink', { tokenId, lexemeId: 'lex', senseId: 'sense' });
    expect(f.state(first).undo.slice(0, -1)).toEqual(before[0]!.undo);
    expect(f.state(first).undo.at(-1)?.kind).toBe('lexicon');
    expect(histories().slice(1)).toEqual(afterEntry.slice(1));
    f.update(f.read('manuscript', a.manuscript.id), 'Again', 'again-a');
    const afterLink = f.state(other);
    const field = {
      targetType,
      targetId,
      definitionId: definition.id,
      expectedRevision: definition.revision,
      value: 'Site',
    };
    const priorSteps = f.state(scope).undo;
    f.call('customFields.setValue', field);
    expect(f.state(scope).undo.slice(0, -1)).toEqual(priorSteps);
    expect(f.state(scope).undo.at(-1)).toMatchObject({ kind: 'fieldValue' });
    expect(f.state(other)).toEqual(afterLink);
    const saved = f.update(f.read(targetType, targetId), 'After field', 'after-field');
    const afterField = histories();
    f.call('customFields.setValue', field);
    expect(histories()).toEqual(afterField);
    expect(f.read(targetType, targetId)).toEqual(saved);
    f.call('history.undo', f.request(scope, 'undo', 'undo-field'));
    expect(f.read(targetType, targetId).fieldValues[definition.id]).toBe('Site');
    f.call('history.undo', f.request(scope, 'undo', 'undo-value'));
    expect(f.read(targetType, targetId).fieldValues[definition.id]).toBeUndefined();
    expect(f.state(scope).undo).toEqual(priorSteps);
    f.call('history.redo', f.request(scope, 'redo', 'redo-value'));
    expect(f.read(targetType, targetId).fieldValues[definition.id]).toBe('Site');
    f.call('history.redo', f.request(second, 'redo', 'redo-b'));
    expect(f.read('manuscript', b.manuscript.id).title.und).toBe('Changed B');
  },
);

it('checks manuscript generation after receipt lookup even when restoring leaves the metadata revision unchanged', () => {
  const f = fixture();
  const id = f.make('Generation').manuscript.id;
  const read = () => f.read('manuscript', id);
  const method = 'manuscripts.metadata.update';
  const initial = read();
  expect(initial).toMatchObject({
    createdAt: (
      f.db.prepare('SELECT created_at AS time FROM manuscripts WHERE id=?').get(id) as {
        time: string;
      }
    ).time,
    source: null,
  });
  const input = f.input(initial, 'Saved', 'generation-first');
  for (const key of ['createdAt', 'source', 'capturePeriod', 'coordinates', 'locationText']) {
    expect(() => f.call(method, { ...input, patch: { ...input.patch, [key]: null } })).toThrow();
  }
  expect(read()).toEqual(initial);
  for (const expectedGeneration of [undefined, null, -1, 0.5, '0', 2 ** 53]) {
    expect(() => f.call(method, { ...input, expectedGeneration })).toThrow('generation');
  }
  const committed = f.call<MetadataSnapshot>(method, input);
  const stale = f.input(committed, 'After restore', 'generation-second');
  f.call('manuscripts.delete', { id, expectedGeneration: 0, operationId: 'generation-delete' });
  expect(f.call(method, input)).toEqual(committed);
  f.call('manuscripts.restore', { id });
  expect(read()).toMatchObject({ revision: committed.revision, lifecycleGeneration: 2 });
  const history = f.state(manuscriptScope(id));
  expect(() => f.call(method, stale)).toThrow('lifecycle');
  expect(f.state(manuscriptScope(id))).toEqual(history);
  expect(read().title).toEqual(committed.title);
  expect(f.call(method, { ...stale, expectedGeneration: 2 })).toMatchObject({
    createdAt: initial.createdAt,
    title: { und: 'After restore' },
  });
});

it('keeps description and original title in one receipted step, including undo, redo, clear and reopen', () => {
  const f = fixture(),
    id = 'project';
  const read = () => f.read('project', id);
  const write = (description: string | null) => {
    const input = f.input(read(), ' Cafe\u0301 ', 'description-' + crypto.randomUUID());
    input.patch.description = description;
    const saved = f.call<MetadataSnapshot>('project.metadata.update', input);
    expect(f.call('project.metadata.update', input)).toEqual(saved);
    return saved;
  };
  const original = '  多行\n说明  ';
  const saved = write(original);
  expect(saved.description).toBe(original);
  expect(saved.title.und).toBe(' Cafe\u0301 ');
  const state = f.state('project/project');
  expect(write(original)).toEqual(saved);
  expect(f.state('project/project')).toEqual(state);
  f.call('history.undo', f.request('project/project', 'undo', 'undo-description'));
  expect(read().description).toBeNull();
  f.call('history.redo', f.request('project/project', 'redo', 'redo-description'));
  expect(read().description).toBe(original);
  expect(write('   ').description).toBeNull();
  f.call('history.undo', f.request('project/project', 'undo', 'undo-clear'));
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(reopened.sessionId, 'project.metadata.get', { id })).toMatchObject({
    description: original,
  });
});
