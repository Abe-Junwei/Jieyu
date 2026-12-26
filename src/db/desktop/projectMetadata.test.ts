import { assertProjectBusinessIntegrity } from './projectIntegrity';
import { ensureProjectLanguage } from './catalog';
import { useDiagnosticStore } from './diagnosticDelivery';
import { strFromU8, unzipSync } from 'fflate';
import {
  exportDesktopJym,
  exportDesktopJyt,
  exportDesktopManuscriptJyt,
  importDesktopJym,
  importDesktopJyt,
} from './projectExchange';
import { historyPath, type readHistorySummary } from './historyJump';
import { interruptHistory, manuscriptScope, readCommittedHistory } from './sessionHistory';
import { withEditReceipt } from './editReceipts';
import { getManuscript } from './manuscripts';
import { createDefinition } from './customFields';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
    const project = read('project', 'project');
    const objectLanguages = project.objectLanguages;
    const workingLanguages = project.workingLanguages;
    const made = call<ConfiguredManuscriptResult>('manuscripts.createConfigured', {
      title: { und: name },
      mode: 'text',
      assetId: null,
      layerName: { und: 'Text' },
      defaultLanguageId: objectLanguages[0]!.languageId,
      objectLanguages,
      workingLanguages,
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
      languageId: objectLanguages[0]!.languageId,
      operationId: `${name}-layer`,
    });
    return { ...made, layer };
  }
  const addProjectLanguages = (ids: string[], operationId: string) => {
    const current = read('project', 'project');
    const members = ids.map((languageId) => ({ languageId, orthographyId: null }));
    const change = input(current, current.title.und ?? 'Original', operationId);
    change.patch.objectLanguages = [...current.objectLanguages, ...members];
    change.patch.workingLanguages = [...current.workingLanguages, ...members];
    change.patch.newLanguages = ids.map((draftId) => ({
      draftId,
      definition: { name: { und: draftId }, sourceType: 'user-custom' as const },
    }));
    call('project.metadata.update', change);
  };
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
    addProjectLanguages,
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

it('keeps layer protection when removing a manuscript role and rolls back inline registration', () => {
  const f = fixture();
  const made = f.make('A');
  f.addProjectLanguages(['replacement'], 'add-replacement');
  const current = f.read('manuscript', made.manuscript.id);
  const input = f.input(current, 'Rejected', `remove-${current.kind}`);
  input.patch.objectLanguages = [{ languageId: 'replacement', orthographyId: null }];
  input.patch.newLanguages = [];
  const before = f.state(metadataScope(current));
  expect(() => f.call('manuscripts.metadata.update', input)).toThrow('language is in use');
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
      layerName: { und: 'Text' },
    },
  ]);
  expect(f.read(current.kind, current.id)).toEqual(current);
  expect(f.state(metadataScope(current))).toEqual(before);
  expect(f.db.prepare('SELECT id FROM languages WHERE id=?').get('replacement')).toEqual({
    id: 'replacement',
  });
});

it('removes both project roles without touching existing transcripts, layers or their history', () => {
  const f = fixture();
  const a = f.make('A');
  const b = f.make('B');
  const { id: orthographyId } = f.call<{ id: string }>('orthographies.create', {
    languageId: 'lang',
    name: { en: 'Practical' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  });
  const bind = f.input(f.read('manuscript', a.manuscript.id), 'A', 'bind-scheme');
  bind.patch.workingLanguages = [{ languageId: 'lang', orthographyId }];
  f.call('manuscripts.metadata.update', bind);
  expect(f.read('manuscript', a.manuscript.id).workingLanguages).toEqual(
    bind.patch.workingLanguages,
  );
  const project = () => f.read('project', 'project');
  // The concurrency token includes the project revision even when layer data is unchanged.
  const layerData = ({
    baseline: _baseline,
    ...data
  }: import('./layerMetadata').LayerMetadataView) => data;
  const readConsumers = () =>
    [a, b].map(({ manuscript, layer }) => ({
      metadata: f.read('manuscript', manuscript.id),
      layerId: layer.id,
      layer: layerData(f.call('layers.metadata.get', { id: layer.id })),
      history: f.state('manuscript/' + manuscript.id),
    }));
  const before = project();
  const consumers = readConsumers();
  const change = f.input(before, 'Original', 'remove-project-roles');
  change.patch.newLanguages = [
    {
      draftId: 'replacement',
      definition: { name: { und: 'Replacement' }, sourceType: 'user-custom' },
    },
  ];
  const members = [{ languageId: 'replacement', orthographyId: null }];
  change.patch.objectLanguages = change.patch.workingLanguages = members;
  expect(
    f.call('metadata.languageUses', {
      id: 'project',
      kind: 'project',
      objectLanguages: members,
      workingLanguages: members,
    }),
  ).toMatchObject([
    { role: 'object', languageId: 'lang', manuscriptCount: 2 },
    { role: 'working', languageId: 'lang', manuscriptCount: 2 },
  ]);
  const write = () => f.call('project.metadata.update', change);
  const saved = write();
  expect(write()).toEqual(saved);
  expect(project()).toMatchObject({ objectLanguages: members, workingLanguages: members });
  expect(readConsumers()).toEqual(consumers);
  f.call('history.undo', f.request('project/project', 'undo', 'undo-roles'));
  expect(project()).toMatchObject({
    objectLanguages: before.objectLanguages,
    workingLanguages: before.workingLanguages,
  });
  expect(readConsumers()).toEqual(consumers);
  f.call('history.redo', f.request('project/project', 'redo', 'redo-roles'));
  expect(project()).toMatchObject({ objectLanguages: members, workingLanguages: members });
  expect(readConsumers()).toEqual(consumers);
  const folder = f.folder;
  resetDesktopSessions();
  const reopened = openDesktopSession(folder, [folder]);
  const defaults = callDesktopSession(reopened.sessionId, 'project.metadata.get', {
    id: 'project',
  }) as MetadataSnapshot;
  expect(defaults).toMatchObject({ objectLanguages: members, workingLanguages: members });
  const created = callDesktopSession(reopened.sessionId, 'manuscripts.createConfigured', {
    title: { und: 'New transcript' },
    mode: 'text',
    assetId: null,
    layerName: { und: 'Text' },
    defaultLanguageId: defaults.objectLanguages[0]!.languageId,
    objectLanguages: defaults.objectLanguages,
    workingLanguages: defaults.workingLanguages,
    newLanguages: [],
    fieldValues: {},
    layerFieldValues: {},
    operationId: 'new-transcript',
  }) as ConfiguredManuscriptResult;
  expect(
    callDesktopSession(reopened.sessionId, 'manuscripts.metadata.get', {
      id: created.manuscript.id,
    }),
  ).toMatchObject({ objectLanguages: members, workingLanguages: members });
  for (const { metadata, layer, layerId } of consumers) {
    expect(
      callDesktopSession(reopened.sessionId, 'manuscripts.metadata.get', { id: metadata.id }),
    ).toEqual(metadata);
    expect(
      layerData(
        callDesktopSession(reopened.sessionId, 'layers.metadata.get', {
          id: layerId,
        }) as import('./layerMetadata').LayerMetadataView,
      ),
    ).toEqual(layer);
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
        input: f.input(f.read('manuscript', id), 'Shared-' + id, `s-${id}`),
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
  expect(f.read('manuscript', b).title.und).toBe('Shared-' + b);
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
  const project = f.input(f.read('project', 'project'), 'Original', 'add-working-role');
  project.patch.workingLanguages = [
    ...project.patch.workingLanguages,
    { languageId: 'working', orthographyId: null },
  ];
  project.patch.newLanguages = [
    {
      draftId: 'working',
      definition: {
        name: { und: 'Working language' },
        sourceType: 'user-custom',
      },
    },
  ];
  f.call('project.metadata.update', project);
  const working = f.input(initial, 'Translation consumer', 'set-working');
  working.patch.workingLanguages = [
    ...initial.workingLanguages,
    { languageId: 'working', orthographyId: null },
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
  f.addProjectLanguages(['replacement'], 'add-replacement');
  const before = f.read('manuscript', made.manuscript.id);
  const change = f.input(before, 'Keep title', 'remove-working-consumer');
  change.patch.workingLanguages = [
    ...initial.workingLanguages,
    { languageId: 'replacement', orthographyId: null },
  ];
  change.patch.newLanguages = [];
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
  expect(f.db.prepare('SELECT id FROM languages WHERE id=?').get('replacement')).toEqual({
    id: 'replacement',
  });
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
              input: f.input(current, 'Rejected-' + current.id, `shared-${current.id}`),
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
    if (consumer !== 'transcription') f.addProjectLanguages(['other'], `add-other-${consumer}`);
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
            newLanguages: [],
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
    f.addProjectLanguages(['replacement'], `add-replacement-${consumer}`);
    const input = f.input(
      f.read('manuscript', made.manuscript.id),
      'Shared role',
      'remove-unused-role',
    );
    input.patch[`${role}Languages`] = [{ languageId: 'replacement', orthographyId: null }];
    if (role === 'object')
      input.patch.objectLanguages.push({ languageId: 'other', orthographyId: null });
    input.patch.newLanguages = [];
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
      f.addProjectLanguages(['replacement'], `add-replacement-${role}-${retained}`);
      const before = f.read('manuscript', made.manuscript.id);
      const input = f.input(before, 'Rejected', 'remove-consumed-role');
      input.patch[`${role}Languages`] = [{ languageId: 'replacement', orthographyId: null }];
      input.patch.newLanguages = [];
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
      expect(f.db.prepare('SELECT id FROM languages WHERE id=?').get('replacement')).toEqual({
        id: 'replacement',
      });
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
    f.addProjectLanguages(['replacement'], `add-replacement-${contentType}`);
    const before = f.read('manuscript', made.manuscript.id);
    const input = f.input(before, 'Rejected', 'remove-unclassified');
    input.patch.workingLanguages = [{ languageId: 'replacement', orthographyId: null }];
    input.patch.newLanguages = [];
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

it('rejects retired variety keys before mutating membership', () => {
  const f = fixture();
  const before = f.read('project', 'project');
  const change = f.input(before, 'Project', 'legacy-variety');
  for (const key of ['dialects', 'vernaculars']) {
    expect(() =>
      f.call('project.metadata.update', {
        ...change,
        patch: {
          ...change.patch,
          objectLanguages: [{ languageId: 'lang', orthographyId: null, [key]: ['North'] }],
        },
      }),
    ).toThrow();
  }
  expect(f.read('project', 'project')).toEqual(before);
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
    patch: { ungrammatical: 'suspect', actualForm: 'ta' },
  };
  const record = f.call<import('./unitRecords').UnitRecord>('units.record.update', update);
  expect(f.call('units.record.update', update)).toEqual(record);
  const preview = f.call<import('./unitSplitTextPlan').SplitTextPreview>('units.splitPreview', {
    unitId: unit.id,
  });
  expect(preview.recordFields).toHaveLength(2);
  const args = { ...target, cutIndex: 2, rawInput: 'tata', baseline: preview.baseline };
  expect(() => f.call('units.split', args)).toThrow('split record choices are incomplete');
  expect(f.call('units.record.get', target)).toEqual(record);
  const split = f.call<{ left: { id: string }; right: { id: string } }>('units.split', {
    ...args,
    recordChoices: preview.recordFields?.map(({ unitId, layerId, field }) => ({
      unitId,
      layerId,
      field,
      side: 'right',
    })),
  });
  const read = (unitId: string) => f.call('units.record.get', { unitId, textLayerId: layerId });
  expect(read(split.left.id)).toMatchObject({
    actualForm: null,
    ungrammatical: false,
  });
  expect(read(split.right.id)).toMatchObject({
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
  expect(read(merged.id)).toMatchObject({ actualForm: 'ta', ungrammatical: false });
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

it('round-trips layer language references and segment records through manuscript JYT and JYM', () => {
  const f = fixture();
  const made = f.make('Exchange records');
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
    engine: 'table-map',
    sourceRevision: 0,
    targetRevision: 0,
    status: 'active',
    rules: { mappings: [{ from: 'a', to: 'b' }] },
  }).id;
  const layerId = made.layer.id;
  const view = f.call<import('./layerMetadata').LayerMetadataView>('layers.metadata.get', {
    id: layerId,
  });
  const patch = {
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
  // The same database guards apply to replay, including layers in the recycle bin.
  const otherScheme = orthography('Replacement');
  const use = f.call('layers.metadata.get', { id: layerId });
  expect(() =>
    f.db.prepare("UPDATE orthography_bridges SET status='deprecated' WHERE id=?").run(bridgeId),
  ).toThrow('layer bridge is in use');
  const changeRecycled = f.db.transaction(() => {
    f.db
      .prepare('UPDATE layers SET deleted_at=?,retain_until=? WHERE id=?')
      .run('2026-01-01T00:00:00.000Z', '2026-02-01T00:00:00.000Z', layerId);
    f.db
      .prepare('UPDATE orthography_bridges SET source_orthography_id=? WHERE id=?')
      .run(otherScheme, bridgeId);
  });
  expect(changeRecycled).toThrow('layer bridge is in use');
  expect(f.call('layers.metadata.get', { id: layerId })).toEqual(use);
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
    patch: { ungrammatical: true, targetForm: 'mãe' },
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
}, 15_000);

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
        input: f.input(f.read('manuscript', id), 'Shared-' + id, 'shared-' + id),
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
  expect(f.read('manuscript', b.manuscript.id).title.und).toBe('Shared-' + b.manuscript.id);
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
        input: f.input(f.read('manuscript', id), 'Both-' + id, 'both-' + id),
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
  expect(f.read('manuscript', a).title.und).toBe('Both-' + a);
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
  expect(f.read('manuscript', b).title.und).toBe('Both-' + b);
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

it('persists language places and restores both sides of a preferred-record switch in one step', () => {
  const f = fixture();
  const read = () =>
    f.call<import('./catalog').ProjectLanguage>('catalog.getLanguage', { id: 'lang' });
  const save = (change: import('./languageProfile').ProfileChange, operationId: string) =>
    f.call('catalog.updateLanguage', {
      operationId,
      id: 'lang',
      expectedRevision: read().revision,
      change,
    });
  const place = { id: '', description: 'Valley', country_code: null, latitude: 0, longitude: 0 };
  const initial = read().revision;
  save({ action: 'place', value: place }, 'place');
  const stored = read().profile!.places[0]!;
  expect(stored.latitude).toBe(0);
  expect(() =>
    f.call('catalog.updateLanguage', {
      operationId: 'stale',
      id: 'lang',
      expectedRevision: initial,
      change: { action: 'removePlace', recordId: stored.id },
    }),
  ).toThrow('conflict');
  const obs = {
    id: '',
    kind: 'population',
    year: 2025,
    source: 'A',
    is_preferred: 1,
    values: { speaker_count_l1: 0 },
  } as const;
  save({ action: 'observation', value: obs }, 'A');
  save({ action: 'observation', value: { ...obs, source: 'B' } }, 'B');
  const after = read();
  expect(after.profile!.observations.map((v) => v.source)).toEqual(['B', 'A']);
  expect(() =>
    save({ action: 'observation', value: { ...obs, values: { speaker_count_l1: -1 } } }, 'bad'),
  ).toThrow();
  expect(read()).toEqual(after);
  f.call('history.undo', f.request('project/project', 'undo', 'undo'));
  expect(read().profile!.observations).toMatchObject([{ source: 'A', is_preferred: 1 }]);
  f.call('history.redo', f.request('project/project', 'redo', 'redo'));
  const replayed = read();
  expect(replayed.revision!).toBeGreaterThan(after.revision!);
  expect(replayed.profile).toEqual(after.profile);
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: 'lang' })).toEqual(
    replayed,
  );
});

it.each(['deactivate', 'change-source'] as const)(
  'joint closeout blocks bridge %s after undo before a layer redo',
  (action) => {
    const f = fixture();
    const made = f.make('Bridge guard');
    const scope = 'manuscript/' + made.manuscript.id;
    const scheme = (name: string) =>
      f.call<{ id: string }>('orthographies.create', {
        languageId: 'lang',
        name: { und: name },
        scriptTag: 'Latn',
        sourceType: 'user-custom',
      }).id;
    const source = scheme('Source'),
      target = scheme('Target'),
      other = scheme('Other');
    const bridge = f.call<{ id: string }>('bridges.create', {
      sourceOrthographyId: source,
      targetOrthographyId: target,
      engine: 'table-map',
      sourceRevision: 0,
      targetRevision: 0,
      status: 'active',
      rules: { mappings: [{ from: 'a', to: 'b' }] },
    });
    const id = made.layer.id;
    const read = () =>
      f.call<import('./layerMetadata').LayerMetadataView>('layers.metadata.get', { id });
    f.call('layers.metadata.update', {
      id,
      baseline: read().baseline,
      patch: { orthographyId: source, bridgeId: bridge.id },
      operationId: 'use-bridge',
    });
    expect(() => f.db.prepare('DELETE FROM orthography_bridges WHERE id=?').run(bridge.id)).toThrow(
      /FOREIGN KEY/i,
    );
    f.call('history.undo', f.request(scope, 'undo', 'undo-bridge'));
    if (action === 'deactivate')
      f.db.prepare("UPDATE orthography_bridges SET status='deprecated' WHERE id=?").run(bridge.id);
    else
      f.db
        .prepare('UPDATE orthography_bridges SET source_orthography_id=? WHERE id=?')
        .run(other, bridge.id);
    const before = read(),
      stack = f.state(scope);
    // Simulate a package that restores its layer after importing an obsolete bridge.
    const restore = f.db.transaction(() => {
      f.db.prepare('UPDATE layer_languages SET orthography_id=? WHERE layer_id=?').run(source, id);
      f.db.prepare('UPDATE layers SET bridge_id=? WHERE id=?').run(bridge.id, id);
      if (action === 'change-source')
        f.db
          .prepare(
            "UPDATE layers SET deleted_at='2026-01-01T00:00:00.000Z',retain_until='2026-01-15T00:00:00.000Z' WHERE id=?",
          )
          .run(id);
      expect(f.db.pragma('foreign_key_check')).toEqual([]);
      assertProjectBusinessIntegrity(f.db);
    });
    expect(restore).toThrow('invalid bridge references');
    expect(read()).toEqual(before);
    expect(() => f.call('history.redo', f.request(scope, 'redo', 'redo-bridge'))).toThrow();
    expect(read()).toEqual(before);
    expect(f.state(scope)).toEqual(stack);
    f.db
      .prepare("UPDATE orthography_bridges SET source_orthography_id=?, status='active' WHERE id=?")
      .run(source, bridge.id);
    f.call('history.redo', f.request(scope, 'redo', 'retry-valid-bridge'));
    expect(read().metadata).toMatchObject({ bridgeId: bridge.id, orthographyId: source });
    f.call('reopen');
    expect(read().metadata).toMatchObject({ bridgeId: bridge.id, orthographyId: source });
    assertProjectBusinessIntegrity(f.db);
  },
);
it.each([
  ['population', 'speaker_count_l1', 0],
  ['vitality', 'aes_status', 'shifting'],
] as const)('joint closeout enforces %s year bounds on SQL and RPC', (kind, column, metric) => {
  const f = fixture();
  const read = () =>
    f.call<import('./catalog').ProjectLanguage>('catalog.getLanguage', { id: 'lang' });
  const write = (year: unknown) =>
    f.call('catalog.updateLanguage', {
      id: 'lang',
      expectedRevision: read().revision,
      operationId: crypto.randomUUID(),
      change: {
        action: 'observation',
        value: { id: '', kind, year, is_preferred: 1, source: 'RPC', values: { [column]: metric } },
      },
    });
  const direct = f.db.prepare(
    'INSERT INTO language_observations (id,language_id,kind,year,is_preferred,source,' +
      column +
      ") VALUES (?,'lang',?,?,0,'SQL',?)",
  );
  for (const year of [null, 1, 9999]) {
    direct.run(crypto.randomUUID(), kind, year, metric);
    write(year);
  }
  const before = read(),
    history = f.state('project/project');
  for (const year of [0, 10000, 1.5]) {
    expect(() => direct.run(crypto.randomUUID(), kind, year, metric)).toThrow();
    expect(() => write(year)).toThrow();
  }
  expect(() => write('2000')).toThrow();
  expect(read()).toEqual(before);
  expect(f.state('project/project')).toEqual(history);
  for (const source of ['RPC', 'SQL'])
    expect(
      before.profile!.observations.filter((x) => x.source === source).map((x) => x.year),
    ).toEqual([9999, 1, null]);
});
it('joint closeout rejects textual variety keys at project and layer RPC boundaries', () => {
  const f = fixture(),
    { layer } = f.make('Text');
  const original = f.read('project', 'project');
  for (const key of ['dialects', 'vernaculars', 'dialects_json', 'vernaculars_json']) {
    const request = f.input(original, 'Should not persist', 'legacy-' + key);
    request.patch.objectLanguages = [{ ...original.objectLanguages[0]!, [key]: ['West'] }];
    expect(() => f.call('project.metadata.update', request)).toThrow();
  }
  const read = () =>
    f.call<import('./layerMetadata').LayerMetadataView>('layers.metadata.get', { id: layer.id });
  const before = read();
  for (const key of ['dialect', 'vernacular', 'varietyRole', 'variety_role']) {
    expect(() =>
      f.call('layers.metadata.update', {
        id: layer.id,
        baseline: before.baseline,
        patch: { [key]: 'West' },
        operationId: 'layer-' + key,
      }),
    ).toThrow();
  }
  expect(read()).toEqual(before);
  expect(f.read('project', 'project')).toEqual(original);
});
it.each([true, false])(
  'joint closeout keeps identical schemes on the chosen twin language (ISO=%s) across rename, replay and reopen',
  (iso) => {
    const f = fixture(),
      scope = 'project/project';
    const add = f.input(f.read('project', 'project'), 'Original', 'add-twins');
    for (const draftId of ['first', 'second']) {
      add.patch.newLanguages.push({
        draftId,
        definition: {
          name: { und: 'Twin' },
          sourceType: 'user-custom',
          ...(iso ? { iso6393: 'eng' } : {}),
        },
      });
      for (const list of [add.patch.objectLanguages, add.patch.workingLanguages])
        list.push({ languageId: draftId, orthographyId: null });
    }
    const saved = f.call<MetadataSnapshot>('project.metadata.update', add);
    const first = saved.objectLanguages[1]!.languageId,
      second = saved.objectLanguages[2]!.languageId;
    expect(first).not.toBe(second);
    const scheme = (languageId: string) =>
      f.call<{ id: string }>('orthographies.create', {
        languageId,
        name: { und: 'Latin' },
        scriptTag: 'Latn',
        sourceType: 'user-custom',
      }).id;
    const foreign = scheme(first),
      a = scheme(second),
      b = scheme(second);
    expect(a).not.toBe(b);
    const change = f.input(saved, 'Original', 'defaults');
    change.patch.objectLanguages[2]!.orthographyId = a;
    change.patch.workingLanguages[2]!.orthographyId = b;
    const defaults = f.call<MetadataSnapshot>('project.metadata.update', change);
    const made = f.call<ConfiguredManuscriptResult>('manuscripts.createConfigured', {
      title: { und: 'Dual' },
      mode: 'text',
      assetId: null,
      layerName: { und: 'Text' },
      defaultLanguageId: second,
      objectLanguages: [{ languageId: second, orthographyId: a }],
      workingLanguages: [{ languageId: second, orthographyId: b }],
      newLanguages: [],
      layerFieldValues: {},
      operationId: 'make-dual',
    });
    const layer = f.call<Layer>('layers.create', {
      manuscriptId: made.manuscript.id,
      key: 'tx',
      name: { und: 'Text' },
      tierType: 'time-aligned',
      contentType: 'transcription',
      languageId: second,
      operationId: 'create-tx',
    });
    const read = () =>
      f.call<import('./layerMetadata').LayerMetadataView>('layers.metadata.get', { id: layer.id });
    const bind = (orthographyId: string) =>
      f.call('layers.metadata.update', {
        id: layer.id,
        baseline: read().baseline,
        patch: { orthographyId },
        operationId: 'bind-' + orthographyId,
      });
    bind(b);
    const prior = read(),
      stack = f.state(scope);
    expect(() => bind(foreign)).toThrow();
    expect(() =>
      f.call('orthographies.update', {
        id: b,
        remove: true,
        expectedRevision: 0,
        scriptTag: 'Latn',
        operationId: 'delete-used',
      }),
    ).toThrow();
    expect(read()).toEqual(prior);
    expect(f.state(scope)).toEqual(stack);
    const current = () =>
      f.call<import('./catalog').ProjectLanguage>('catalog.getLanguage', { id: second });
    f.call('catalog.updateLanguage', {
      id: second,
      expectedRevision: current().revision,
      operationId: 'rename-twin',
      change: { action: 'profile', fields: {}, rename: { locale: 'und', value: 'Renamed' } },
    });
    for (const dir of ['undo', 'redo'] as const) {
      f.call('history.' + dir, f.request(scope, dir, dir + '-twin'));
      expect(current().name.und).toBe(dir === 'undo' ? 'Twin' : 'Renamed');
      expect(read().metadata.orthographyId).toBe(b);
    }
    resetDesktopSessions();
    const { sessionId } = openDesktopSession(f.folder, [f.folder]);
    expect(callDesktopSession(sessionId, 'project.metadata.get', { id: 'project' })).toMatchObject({
      objectLanguages: defaults.objectLanguages,
      workingLanguages: defaults.workingLanguages,
    });
    expect(callDesktopSession(sessionId, 'catalog.getLanguage', { id: first })).toMatchObject({
      name: { und: 'Twin' },
    });
    expect(callDesktopSession(sessionId, 'catalog.getLanguage', { id: second })).toMatchObject({
      name: { und: 'Renamed' },
    });
    expect(callDesktopSession(sessionId, 'layers.metadata.get', { id: layer.id })).toMatchObject({
      members: [{ languageId: second, orthographyId: b }],
    });
  },
);
it('registers two same-code nodes without merging, with atomic role undo and durable redo', () => {
  const f = fixture();
  const snapshot = f.read('project', 'project');
  const input = f.input(snapshot, 'Original', 'register-nodes');
  for (const draftId of ['north', 'south']) {
    input.patch.newLanguages.push({
      draftId,
      definition: { name: { und: draftId }, iso6393: 'eng', sourceType: 'user-custom' },
    });
    input.patch.objectLanguages.push({ languageId: draftId, orthographyId: null });
    input.patch.workingLanguages.push({ languageId: draftId, orthographyId: null });
  }
  const result = f.call<MetadataSnapshot>('project.metadata.update', input);
  expect(f.call('project.metadata.update', input)).toEqual(result);
  const ids = result.objectLanguages.slice(-2).map((x) => x.languageId);
  expect(new Set(ids).size).toBe(2);
  expect(result.workingLanguages.slice(-2)).toEqual(result.objectLanguages.slice(-2));
  f.call('history.undo', f.request('project/project', 'undo', 'undo-add'));
  for (const id of ids) expect(f.call('catalog.getLanguage', { id })).toBeNull();
  f.call('history.redo', f.request('project/project', 'redo', 'redo-add'));
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  for (const id of ids)
    expect(callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id })).toMatchObject({
      id,
      iso6393: 'eng',
    });
});

it('checks scheme revisions, preserves other config and applies both project defaults without rebinding existing texts', () => {
  const f = fixture();
  const made = f.make('Independent');
  const read = () =>
    f.call<import('./catalog').ProjectOrthography[]>('orthographies.list', {
      languageId: 'lang',
    })[0]!;
  const scheme = f.call<import('./catalog').ProjectOrthography>('orthographies.create', {
    name: { und: 'A', en: 'Alternate' },
    languageId: 'lang',
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  });
  f.db
    .prepare(
      "UPDATE orthographies SET catalog_metadata_json=json_set(catalog_metadata_json,'$.retained',42) WHERE id=?",
    )
    .run(scheme.id);
  const update = {
    id: scheme.id,
    scriptTag: 'Latn',
    expectedRevision: 0,
    name: { und: 'B' },
    operationId: 'update-scheme',
    fields: {
      variantGroups: 'a A\nb B',
      characters: 'a b',
      font: 'Serif',
      normalization: 'NFC',
      collation: 'a < b',
      direction: 'ltr',
    },
  };
  expect(() =>
    f.call('orthographies.update', { ...update, fields: { variantGroups: 'a b\nb c' } }),
  ).toThrow();
  expect(read().revision).toBe(0);
  const saved = f.call('orthographies.update', update);
  expect(read()).toMatchObject({
    fields: update.fields,
    name: { en: 'Alternate', und: 'B' },
    revision: 1,
  });
  expect(f.call('orthographies.update', update)).toEqual(saved);
  expect(() => f.call('orthographies.update', { ...update, operationId: 'stale' })).toThrow(
    'revision',
  );
  expect(
    f.db
      .prepare(
        "SELECT json_extract(catalog_metadata_json,'$.retained') AS value FROM orthographies WHERE id=?",
      )
      .get(scheme.id),
  ).toEqual({ value: 42 });
  const roles = [{ languageId: 'lang', orthographyId: scheme.id }];
  f.call('project.metadata.update', {
    id: 'project',
    expectedRevision: 0,
    patch: { objectLanguages: roles, workingLanguages: roles, newLanguages: [] },
    operationId: 'defaults',
  });
  const verify = () =>
    expect(f.read('project', 'project')).toMatchObject({
      objectLanguages: roles,
      workingLanguages: roles,
    });
  verify();
  expect(f.read('manuscript', made.manuscript.id).objectLanguages[0]!.orthographyId).toBeNull();
  expect(
    f.db.prepare('SELECT orthography_id FROM layer_languages WHERE layer_id=?').get(made.layer.id),
  ).toEqual({ orthography_id: null });
  f.call('history.undo', f.request('project/project', 'undo', 'reset-defaults'));
  expect(f.read('project', 'project').workingLanguages[0]!.orthographyId).toBeNull();
  f.call('history.undo', f.request('project/project', 'undo', 'reset-scheme'));
  expect(read()).toMatchObject({ revision: 2, name: { und: 'A' } });
  f.call('history.redo', f.request('project/project', 'redo', 'restore-scheme'));
  f.call('history.redo', f.request('project/project', 'redo', 'restore-defaults'));
  verify();
  const id = made.layer.id;
  const layer = f.call<import('./layerMetadata').LayerMetadataView>('layers.metadata.get', { id });
  f.call('layers.metadata.update', {
    id,
    baseline: layer.baseline,
    operationId: 'bind-font',
    patch: { orthographyId: scheme.id },
  });
  const input = { manuscriptId: made.manuscript.id };
  expect(f.call('layers.list', input)).toMatchObject([
    { id, orthographyFont: 'Serif', displayFont: null },
  ]);
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(reopened.sessionId, 'layers.list', input)).toMatchObject([
    { id, orthographyFont: 'Serif', displayFont: null },
  ]);
  expect(
    callDesktopSession(reopened.sessionId, 'orthographies.list', { languageId: 'lang' }),
  ).toMatchObject([{ fields: update.fields, revision: 3 }]);
});

it('rejects stale or held scheme removal and restores a free scheme by id', () => {
  const f = fixture();
  const { id } = f.call<{ id: string }>('orthographies.create', {
    name: { und: 'A' },
    languageId: 'lang',
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  });
  const input = {
    id,
    scriptTag: 'Latn',
    expectedRevision: 0,
    remove: true,
    operationId: 'remove-scheme',
  };
  expect(() => f.call('orthographies.update', input)).toThrow('history');
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  const call = (method: string, args: unknown) =>
    callDesktopSession(reopened.sessionId, method, args);
  const read = () => call('orthographies.list', { languageId: 'lang' });
  expect(() => call('orthographies.update', { ...input, expectedRevision: 7 })).toThrow();
  expect(call('orthographies.update', input)).toMatchObject({ id, removed: true });
  expect(read()).toEqual([]);
  const scopeId = 'project/project';
  const state = call('history.state', { scopeId }) as ReturnType<typeof historyState>;
  call('history.undo', {
    scopeId,
    frameId: state.undo.at(-1)!.frameId,
    revisions: { [scopeId]: state.revision },
    operationId: 'undo-remove',
  });
  expect(read()).toMatchObject([{ id, name: { und: 'A' } }]);
});

it('rejects malformed observation years, preserves unknown years and boundary percentages', () => {
  const f = fixture();
  const read = () =>
    f.call<import('./catalog').ProjectLanguage>('catalog.getLanguage', { id: 'lang' });
  const write = (year: unknown, rate: number) =>
    f.call('catalog.updateLanguage', {
      id: 'lang',
      expectedRevision: read().revision,
      operationId: 'test-' + String(year) + '-' + rate,
      change: {
        action: 'observation',
        value: {
          id: '',
          kind: 'literacy',
          year,
          source: null,
          is_preferred: 1,
          values: { literacy_rate: rate },
        },
      },
    });
  for (const year of [0, 10000, 1.1, '2001']) expect(() => write(year, 10)).toThrow();
  for (const rate of [-1, 101]) expect(() => write(null, rate)).toThrow();
  write(null, 0);
  write(1, 100);
  write(9999, 50);
  expect(read().profile!.observations.map((r) => [r.year, r.values.literacy_rate])).toEqual([
    [9999, 50],
    [1, 100],
    [null, 0],
  ]);
});
it('registers dialects and allows local varieties only below dialects on reopen', () => {
  const f = fixture();
  const input = f.input(f.read('project', 'project'), 'Original', 'register-varieties');
  const scope = 'project/project';
  const kinds = ['dialect'] as const;
  for (const kind of kinds) {
    input.patch.newLanguages.push({
      draftId: kind,
      parentId: 'lang',
      varietyKind: kind,
      definition: { name: { und: kind }, sourceType: 'user-custom' },
    });
    input.patch.objectLanguages.push({ languageId: kind, orthographyId: null });
    input.patch.workingLanguages.push({ languageId: kind, orthographyId: null });
  }
  const saved = f.call<MetadataSnapshot>('project.metadata.update', input);
  expect(saved.objectLanguages.map((row) => row.languageId)).toEqual(['dialect']);
  expect(saved.workingLanguages.map((row) => row.languageId)).toEqual(['lang', 'dialect']);
  expect(f.call('catalog.getLanguage', { id: 'lang' })).toMatchObject({ id: 'lang' });
  expect(f.call('project.metadata.update', input)).toEqual(saved);
  f.call('history.undo', f.request(scope, 'undo', 'undo-varieties'));
  for (const kind of kinds) expect(f.call('catalog.getLanguage', { id: kind })).toBeNull();
  f.call('history.redo', f.request(scope, 'redo', 'redo-varieties'));
  const registerUnder = (parentId: string, varietyKind: 'dialect' | 'vernacular') => {
    const input = f.input(f.read('project', 'project'), 'Original', 'nested-variety');
    const entry = { languageId: 'nested', orthographyId: null };
    input.patch.objectLanguages.push(entry);
    input.patch.workingLanguages.push(entry);
    input.patch.newLanguages.push({
      draftId: entry.languageId,
      parentId,
      varietyKind,
      definition: { name: { und: 'Nested' }, sourceType: 'user-custom' },
    });
    return f.call('project.metadata.update', input);
  };
  expect(() => registerUnder('dialect', 'dialect')).toThrow('hierarchy is invalid');
  expect(() => registerUnder('lang', 'vernacular')).toThrow('hierarchy is invalid');
  expect(f.call('catalog.getLanguage', { id: 'nested' })).toBeNull();
  registerUnder('dialect', 'vernacular');
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  for (const kind of kinds)
    expect(
      callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: kind }),
    ).toMatchObject({
      parentId: 'lang',
      varietyKind: kind,
      iso6393: null,
    });
  expect(
    callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: 'nested' }),
  ).toMatchObject({ parentId: 'dialect', varietyKind: 'vernacular' });
  expect(
    callDesktopSession(reopened.sessionId, 'project.metadata.get', { id: 'project' }),
  ).toMatchObject({
    objectLanguages: [{ languageId: 'nested', orthographyId: null }],
    workingLanguages: ['lang', 'dialect', 'nested'].map((languageId) => ({
      languageId,
      orthographyId: null,
    })),
  });
});

it('rejects legacy moves and preserves unclassified children, short aliases and family on reopen', () => {
  const f = fixture();
  const before = f.read('project', 'project');
  const input = f.input(before, 'Original', 'register-child');
  input.patch.objectLanguages.push({ languageId: 'child', orthographyId: null });
  input.patch.newLanguages.push({
    draftId: 'child',
    parentId: 'lang',
    definition: {
      name: { und: 'Child' },
      sourceType: 'user-custom',
      aliases: [{ alias: 'Sibling', aliasType: 'search' }],
    },
  });
  expect(() => f.call('project.metadata.update', input)).toThrow('hierarchy is invalid');
  // A pre-existing unclassified child stays readable and editable.
  ensureProjectLanguage(f.db, { id: 'child', ...input.patch.newLanguages[0]!.definition });
  f.db.prepare("UPDATE languages SET parent_id='lang' WHERE id='child'").run();
  input.patch.newLanguages = [];
  f.call('project.metadata.update', input);
  const read = (id: string) =>
    f.call<import('./catalog').ProjectLanguage>('catalog.getLanguage', { id });
  const write = (
    id: string,
    change: import('./languageProfile').ProfileChange,
    operationId: string,
  ) =>
    f.call('catalog.updateLanguage', {
      id,
      change,
      expectedRevision: read(id).revision,
      operationId,
    });
  expect(read('child').parentId).toBe('lang');
  expect(() =>
    f.call('catalog.updateLanguage', {
      id: 'child',
      change: { action: 'move', parentId: null },
      expectedRevision: read('child').revision,
      operationId: 'retired-move',
    }),
  ).toThrow('invalid language operation');
  expect(read('child').parentId).toBe('lang');
  write(
    'child',
    {
      action: 'profile',
      fields: { family: 'Test family' },
      abbreviation: 'Ch',
      rename: { locale: 'und', value: 'Named child' },
    },
    'profile',
  );
  expect(read('child').aliases.map((a) => a.alias)).toEqual(['Ch', 'Sibling']);
  const samples: import('./languageProfile').Observation[] = [
    {
      id: '',
      kind: 'population',
      year: 2025,
      source: 'A',
      is_preferred: 1,
      values: { speaker_count_l1: 0 },
    },
    {
      id: '',
      kind: 'population',
      year: 2024,
      source: 'A',
      is_preferred: 1,
      values: { speaker_count_l1: 100 },
    },
    {
      id: '',
      kind: 'population',
      year: null,
      source: 'Archive',
      is_preferred: 1,
      values: { speaker_count_l1: 80 },
    },
    {
      id: '',
      kind: 'vitality',
      year: 2025,
      source: 'A',
      is_preferred: 1,
      values: { aes_status: 'shifting' },
    },
    {
      id: '',
      kind: 'transmission',
      year: 2025,
      source: 'A',
      is_preferred: 1,
      values: { intergenerational_transmission: 'all_ages' },
    },
    {
      id: '',
      kind: 'literacy',
      year: 2025,
      source: 'A',
      is_preferred: 1,
      values: { literacy_rate: 0 },
    },
    {
      id: '',
      kind: 'population',
      year: 2025,
      source: 'B',
      is_preferred: 1,
      values: { speaker_count_l1: 120 },
    },
  ];
  const stale = read('child').revision;
  for (const [i, value] of samples.entries())
    write('child', { action: 'observation', value }, 'sample-' + i);
  const observations = read('child').profile!.observations;
  expect(observations).toHaveLength(samples.length);
  for (const [i, sample] of samples.entries()) {
    const row = observations.find(
      (r) => r.kind === sample.kind && r.year === sample.year && r.source === sample.source,
    );
    expect(row).toMatchObject({ ...sample, id: expect.any(String), is_preferred: i === 0 ? 0 : 1 });
  }
  expect(() =>
    f.call('catalog.updateLanguage', {
      id: 'child',
      operationId: 'stale-choice',
      expectedRevision: stale,
      change: { action: 'observation', value: samples[0] },
    }),
  ).toThrow('conflict');
  expect(read('child').profile!.observations).toEqual(observations);
  expect(read('lang').profile!.observations).toEqual([]);
  const replay = (direction: 'undo' | 'redo', action: string) =>
    f.call(
      'history.' + direction,
      f.request('project/project', direction, direction + '-' + action),
    );
  const domains_json = '["Home"]';
  write('child', { action: 'profile', fields: { domains_json } }, 'edit-domains');
  const saved = read('child').profile!;
  expect(saved.fields.domains_json).toBe(domains_json);
  replay('undo', 'domains');
  expect(read('child').profile!.observations).toEqual(observations);
  replay('undo', 'preferred');
  const previous = read('child').profile!.observations;
  expect(previous).toHaveLength(samples.length - 1);
  expect(previous).toEqual(
    expect.arrayContaining(
      observations.filter((o) => o.source !== 'B').map((o) => ({ ...o, is_preferred: 1 })),
    ),
  );
  expect(read('lang').profile!.observations).toEqual([]);
  replay('redo', 'preferred');
  expect(read('child').profile!.observations).toEqual(observations);
  replay('redo', 'domains');
  expect(read('child').profile).toEqual(saved);
  resetDesktopSessions();
  const opened = openDesktopSession(f.folder, [f.folder]);
  expect(
    callDesktopSession(opened.sessionId, 'catalog.getLanguage', { id: 'child' }),
  ).toMatchObject({
    parentId: 'lang',
    varietyKind: null,
    name: { und: 'Named child' },
    profile: { abbreviation: 'Ch', fields: { family: 'Test family', domains_json }, observations },
  });
});

it('keeps multiple places by stable id across edit, delete, undo, redo and reopen', () => {
  const f = fixture();
  const read = () =>
    f.call<import('./catalog').ProjectLanguage>('catalog.getLanguage', { id: 'lang' });
  const save = (change: import('./languageProfile').ProfileChange) =>
    f.call('catalog.updateLanguage', {
      id: 'lang',
      expectedRevision: read().revision,
      operationId: crypto.randomUUID(),
      change,
    });
  const first = { id: '', description: 'A', country_code: 'CN', latitude: 0, longitude: 0 };
  for (const value of [
    first,
    { ...first, description: 'B' },
    { ...first, country_code: 'LA', description: 'C', latitude: 12, longitude: 100 },
    { ...first, country_code: null, description: 'D', latitude: null, longitude: null },
  ]) {
    save({ action: 'place', value });
  }
  const initial = read().profile!.places;
  expect(new Set(initial.map((row) => row.id)).size).toBe(4);
  for (const value of [
    { ...first, latitude: null },
    { ...first, longitude: -181 },
    { ...first, latitude: 91 },
  ]) {
    expect(() => save({ action: 'place', value })).toThrow();
  }
  expect(read().profile!.places).toEqual(initial);
  const second = { ...initial[1]!, description: 'B2' };
  save({ action: 'place', value: second });
  save({ action: 'removePlace', recordId: initial[0]!.id });
  const result = [second, ...initial.slice(2)];
  expect(read().profile!.places).toEqual(result);
  for (const direction of ['undo', 'redo'] as const) {
    for (const n of [1, 2])
      f.call(
        'history.' + direction,
        f.request('project/project', direction, direction + '-place-' + n),
      );
    expect(read().profile!.places).toEqual(direction === 'undo' ? initial : result);
  }
  resetDesktopSessions();
  const opened = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(opened.sessionId, 'catalog.getLanguage', { id: 'lang' })).toMatchObject(
    { profile: { places: result } },
  );
});

it('keeps family and usage edits separate from preferred observations through history', () => {
  const f = fixture();
  const read = () =>
    f.call<import('./catalog').ProjectLanguage>('catalog.getLanguage', { id: 'lang' });
  const save = (change: import('./languageProfile').ProfileChange) =>
    f.call('catalog.updateLanguage', {
      id: 'lang',
      expectedRevision: read().revision,
      operationId: crypto.randomUUID(),
      change,
    });
  const before = read();
  expect(() => save({ action: 'profile', fields: { genus: 'Old' } })).toThrow();
  expect(read()).toEqual(before);
  save({ action: 'profile', fields: { family: 'Example', documentation_level: 'fair' } });
  const fields = read().profile!.fields;
  const value = {
    id: '',
    kind: 'population',
    source: 'Census',
    year: 2020,
    is_preferred: 1,
    values: { speaker_count_l1: 0 },
  } as const;
  save({ action: 'observation', value });
  expect(read().profile!.fields).toEqual(fields);
  const observations = read().profile!.observations;
  save({ action: 'profile', fields: { domains_json: '["Home"]' } });
  expect(read().profile!.observations).toEqual(observations);
  f.call('history.undo', f.request('project/project', 'undo', 'undo-usage'));
  expect(read().profile).toMatchObject({ fields, observations });
  f.call('history.undo', f.request('project/project', 'undo', 'undo-population'));
  expect(read().profile).toMatchObject({ fields, observations: [] });
});

it('keeps role-specific defaults independent through stale edits, undo, redo and reopen', () => {
  const f = fixture();
  const binding = (name: string) => {
    const { id } = f.call<{ id: string }>('orthographies.create', {
      name: { und: name },
      languageId: 'lang',
      scriptTag: 'Latn',
      sourceType: 'user-custom',
    });
    return [{ languageId: 'lang', orthographyId: id }];
  };
  const objectLanguages = binding('Object');
  const workingLanguages = binding('Working');
  const read = () => f.read('project', 'project');
  const initial = read();
  const save = (expectedRevision: number, patch: object, operationId: string) =>
    f.call('project.metadata.update', {
      id: 'project',
      expectedRevision,
      patch: { ...patch, newLanguages: [] },
      operationId,
    });
  save(
    initial.revision,
    { objectLanguages, workingLanguages: initial.workingLanguages },
    'set-object',
  );
  const first = read();
  expect(first).toMatchObject({ objectLanguages, workingLanguages: initial.workingLanguages });
  expect(() =>
    save(
      initial.revision,
      { objectLanguages: initial.objectLanguages, workingLanguages },
      'stale-working',
    ),
  ).toThrow();
  expect(read()).toEqual(first);
  save(first.revision, { objectLanguages, workingLanguages }, 'set-working');
  expect(read()).toMatchObject({ objectLanguages, workingLanguages });
  f.call('history.undo', f.request('project/project', 'undo', 'undo-working'));
  expect(read()).toMatchObject({ objectLanguages, workingLanguages: initial.workingLanguages });
  f.call('history.redo', f.request('project/project', 'redo', 'redo-working'));
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(
    callDesktopSession(reopened.sessionId, 'project.metadata.get', { id: 'project' }),
  ).toMatchObject({ objectLanguages, workingLanguages });
});

it('commits profile, default, role changes and child replacement once, rolls back late failure and reopens', () => {
  const f = fixture(),
    scope = 'project/project';
  const read = () => f.read('project', 'project');
  const language = (id: string) =>
    f.call<import('./catalog').ProjectLanguage>('catalog.getLanguage', { id });
  const member = (languageId: string) => ({ languageId, orthographyId: null });
  const child = (draftId: string) => ({
    draftId,
    parentId: 'lang',
    varietyKind: 'dialect' as const,
    definition: { name: { und: draftId }, sourceType: 'user-custom' },
  });
  const seed = f.input(read(), 'Original', 'seed');
  seed.patch.newLanguages = [
    child('old'),
    { draftId: 'other', definition: { name: { und: 'Other' }, sourceType: 'user-custom' } },
  ];
  seed.patch.objectLanguages.push(member('old'));
  seed.patch.workingLanguages.push(member('old'), member('other'));
  f.call('project.metadata.update', seed);
  const scheme = f.call<{ id: string }>('orthographies.create', {
    name: { und: 'Latin' },
    languageId: 'lang',
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  });
  const initial = read(),
    before = language('lang'),
    old = language('old'),
    frames = f.state(scope).undo.length;
  const input = f.input(read(), 'Original', 'combined');
  input.patch.languageProfile = {
    id: 'lang',
    expectedRevision: before.revision!,
    change: {
      action: 'profile',
      rename: { locale: 'und', value: 'Renamed' },
      fields: { family: 'Family' },
      abbreviation: 'RN',
    },
  };
  input.patch.objectLanguages = [{ languageId: 'lang', orthographyId: scheme.id }, member('new')];
  input.patch.workingLanguages = [member('other'), member('new')];
  input.patch.newLanguages = [child('new')];
  input.patch.removeLanguages = [{ id: 'old', expectedRevision: old.revision! }];
  const write = () => f.call('project.metadata.update', input);
  f.db.exec(
    "CREATE TRIGGER fail_delete BEFORE DELETE ON languages WHEN OLD.id='old' BEGIN SELECT RAISE(ABORT,'late failure'); END",
  );
  expect(write).toThrow('late failure');
  expect(read()).toEqual(initial);
  expect(language('lang')).toEqual(before);
  expect(language('old')).toEqual(old);
  expect(language('new')).toBeNull();
  expect(f.state(scope).undo).toHaveLength(frames);
  f.db.exec('DROP TRIGGER fail_delete');
  const saved = write();
  expect(write()).toEqual(saved);
  expect(f.state(scope).undo).toHaveLength(frames + 1);
  expect(language('old')).toBeNull();
  expect(language('new')).toMatchObject({ parentId: 'lang' });
  f.call('history.undo', f.request(scope, 'undo', 'undo-all'));
  expect(language('old')).toEqual(old);
  expect(language('new')).toBeNull();
  expect(language('lang').name).toEqual(before.name);
  expect(read()).toMatchObject({
    objectLanguages: initial.objectLanguages,
    workingLanguages: initial.workingLanguages,
  });
  f.call('history.redo', f.request(scope, 'redo', 'redo-all'));
  resetDesktopSessions();
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  const get = (id: string) => callDesktopSession(sessionId, 'catalog.getLanguage', { id });
  expect(get('lang')).toMatchObject({
    name: { und: 'Renamed' },
    profile: { abbreviation: 'RN', fields: { family: 'Family' } },
  });
  expect(get('old')).toBeNull();
  expect(get('new')).toMatchObject({ parentId: 'lang', varietyKind: 'dialect' });
  expect(callDesktopSession(sessionId, 'project.metadata.get', { id: 'project' })).toMatchObject({
    objectLanguages: [member('new')],
    workingLanguages: [
      { languageId: 'other', orthographyId: null },
      { languageId: 'new', orthographyId: null },
    ],
  });
});

it('rejects a stale or referenced language deletion even after role removal', () => {
  const f = fixture();
  const change = f.input(f.read('project', 'project'), 'Original', 'remove');
  const target = { id: 'lang', expectedRevision: 99 };
  change.patch.removeLanguages = [target];
  change.patch.newLanguages = [
    { draftId: 'next', definition: { name: { und: 'Next' }, sourceType: 'user-custom' } },
  ];
  change.patch.objectLanguages = change.patch.workingLanguages = [
    { languageId: 'next', orthographyId: null },
  ];
  const write = () => f.call('project.metadata.update', change);
  expect(write).toThrow('revision');
  target.expectedRevision = 0;
  f.call('orthographies.create', {
    name: { und: 'Latin' },
    languageId: 'lang',
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  });
  expect(write).toThrow('in use');
  expect(f.call('catalog.getLanguage', { id: 'next' })).toBeNull();
  expect(f.read('project', 'project').revision).toBe(0);
});

it.each(['speaker', 'default', 'value'])(
  'guards %s language references during physical removal',
  (source) => {
    const f = fixture();
    const ref = { targetType: 'language', targetId: 'lang' };
    const input = f.input(f.read('project', 'project'), 'Original', 'delete-ref');
    if (source === 'speaker') {
      const { id } = f.call<{ id: string }>('speakers.create', {
        name: 'S',
        operationId: 'create-reference',
      });
      f.call('speakers.patch', {
        id,
        operationId: 'reference',
        catalogLanguages: { expectedRevision: 0, value: ['lang'] },
      });
    } else {
      const definition = createDefinition(f.db, {
        targetType: 'project',
        fieldType: 'ref',
        targetTypes: ['language'],
        cardinality: 'one',
        name: { und: 'Language' },
        ...(source === 'default' ? { defaultValue: ref } : {}),
      });
      if (source === 'value') input.patch.fieldValues = { [definition.id]: ref };
    }
    input.patch.removeLanguages = [{ id: 'lang', expectedRevision: 0 }];
    input.patch.newLanguages = [
      { draftId: 'next', definition: { name: { und: 'Next' }, sourceType: 'user-custom' } },
    ];
    input.patch.objectLanguages = input.patch.workingLanguages = [
      { languageId: 'next', orthographyId: null },
    ];
    expect(() => f.call('project.metadata.update', input)).toThrow('in use');
    expect(f.call('catalog.getLanguage', { id: 'lang' })).not.toBeNull();
    expect(f.call('catalog.getLanguage', { id: 'next' })).toBeNull();
  },
);

function referencedVariety() {
  const f = fixture();
  const member = { languageId: 'dialect', orthographyId: null };
  const project = () => f.read('project', 'project');
  const seed = f.input(project(), 'Original', 'add-dialect');
  seed.patch.newLanguages = [
    {
      draftId: 'dialect',
      parentId: 'lang',
      varietyKind: 'dialect',
      definition: { name: { und: 'West' }, sourceType: 'user-custom' },
    },
  ];
  seed.patch.objectLanguages.push(member);
  seed.patch.workingLanguages.push(member);
  const made = f.make('Transcript');
  f.call('project.metadata.update', seed);
  const manuscriptId = made.manuscript.id,
    layerId = made.layer.id;
  const manuscript = () => f.read('manuscript', manuscriptId);
  const bind = f.input(manuscript(), 'Transcript', 'bind-transcript');
  bind.patch.objectLanguages.push(member);
  f.call('manuscripts.metadata.update', bind);
  const layer = () =>
    f.call<import('./layerMetadata').LayerMetadataView>('layers.metadata.get', { id: layerId });
  f.call('layers.metadata.update', {
    id: layerId,
    baseline: layer().baseline,
    patch: { languages: [...layer().members, member] },
    operationId: 'bind-layer',
  });
  const preview = () =>
    f.call<import('./languageRemoval').LanguageRemoval[]>('metadata.languageRemoval', {
      ids: ['dialect'],
    })[0]!;
  const original = project();
  const remove = (confirmation?: string) => {
    const change = f.input(original, 'Original', 'remove-dialect');
    change.patch.objectLanguages = change.patch.workingLanguages = [
      { languageId: 'lang', orthographyId: null },
    ];
    change.patch.removeLanguages = [
      {
        id: 'dialect',
        expectedRevision: 0,
        ...(confirmation !== undefined ? { confirmation } : {}),
      },
    ];
    return f.call<MetadataSnapshot>('project.metadata.update', change);
  };
  return { f, member, manuscriptId, layerId, manuscript, layer, project, preview, remove };
}

it('confirms exact language uses, detaches atomically and restores all scopes in one undo before redo and reopen', () => {
  const { f, member, manuscriptId, layerId, manuscript, layer, project, preview, remove } =
    referencedVariety();
  f.call('units.create', { layerId, text: 'preserved' });
  const initial = preview();
  expect(initial.uses).toEqual([
    { kind: 'manuscript', name: 'Transcript', manuscriptId, role: 'object', blocked: false },
    { kind: 'layer', name: 'Transcript', manuscriptId, layerId, layerName: 'Text', blocked: false },
  ]);
  expect(() => remove()).toThrow('in use');
  f.update(manuscript(), 'Changed', 'rename-transcript');
  expect(() => remove(initial.token)).toThrow('in use');
  const { token } = preview();
  const scope = 'project/project';
  const intact = () => {
    expect(project().objectLanguages).toContainEqual(member);
    expect(manuscript().objectLanguages).toContainEqual(member);
    expect(layer().members).toContainEqual(member);
  };
  f.db.exec(
    "CREATE TRIGGER fail_remove BEFORE DELETE ON languages WHEN OLD.id='dialect' BEGIN SELECT RAISE(ABORT,'late failure'); END",
  );
  expect(() => remove(token)).toThrow('late failure');
  intact();
  f.db.exec('DROP TRIGGER fail_remove');
  const saved = remove(token);
  expect(remove(token)).toEqual(saved);
  expect(saved.objectLanguages).not.toContainEqual(member);
  expect(manuscript().objectLanguages).not.toContainEqual(member);
  expect(layer().members).not.toContainEqual(member);
  expect(f.state(scope).undo.at(-1)?.scopeIds).toContain(manuscriptScope(manuscriptId));
  f.call('history.undo', f.request(scope, 'undo', 'restore-dialect'));
  intact();
  f.call('history.redo', f.request(scope, 'redo', 'retire-dialect'));
  resetDesktopSessions();
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(sessionId, 'catalog.getLanguage', { id: 'dialect' })).toBeNull();
  const expected = [{ languageId: 'lang', orthographyId: null }];
  expect(
    callDesktopSession(sessionId, 'manuscripts.metadata.get', { id: manuscriptId }),
  ).toMatchObject({ objectLanguages: expected });
  expect(callDesktopSession(sessionId, 'layers.metadata.get', { id: layerId })).toMatchObject({
    members: expected,
  });
  expect(
    requireDesktopSession(sessionId)
      .db.prepare('SELECT body FROM unit_texts WHERE layer_id=?')
      .get(layerId),
  ).toEqual({ body: 'preserved' });
});

it('protects implicit default language use and explicit marks or pending evidence despite confirmation', () => {
  const { f, layerId, layer, preview, remove } = referencedVariety();
  const setDefault = (languageId: string) =>
    f.call('layers.metadata.update', {
      id: layerId,
      baseline: layer().baseline,
      patch: { languageId },
      operationId: 'set-' + languageId,
    });
  setDefault('dialect');
  expect(preview().uses).toContainEqual(
    expect.objectContaining({ kind: 'layer', replacement: 'Language without ISO' }),
  );
  f.call('units.create', { layerId, text: 'marked' });
  expect(preview().uses).toContainEqual(
    expect.objectContaining({ kind: 'text', reason: 'implicit', blocked: true }),
  );
  expect(() => remove(preview().token)).toThrow('in use');
  setDefault('lang');
  f.db
    .prepare(
      "INSERT INTO unit_text_language_ranges SELECT 'range',id,layer_id,0,6,'confirmed','dialect',NULL FROM unit_texts WHERE layer_id=?",
    )
    .run(layerId);
  expect(preview().uses).toContainEqual(expect.objectContaining({ kind: 'text', blocked: true }));
  expect(() => remove(preview().token)).toThrow('in use');
  f.db.exec(
    "UPDATE unit_text_language_ranges SET language_id=NULL,state='pending',reason='merge' WHERE id='range'",
  );
  f.db
    .prepare(
      "INSERT INTO unit_text_language_evidence VALUES('old','range',?,'dialect','old-range',1,'marked',0,6)",
    )
    .run(layerId);
  expect(preview().uses).toContainEqual(
    expect.objectContaining({ kind: 'evidence', blocked: true }),
  );
  expect(() => remove(preview().token)).toThrow('in use');
});

it('previews all removals together and replaces a default only when no text inherits it', () => {
  const { f, layerId, layer, preview, remove } = referencedVariety();
  const both = f.call<import('./languageRemoval').LanguageRemoval[]>('metadata.languageRemoval', {
    ids: ['lang', 'dialect'],
  });
  expect(both.find((item) => item.id === 'dialect')?.uses).toEqual([
    expect.objectContaining({ kind: 'manuscript', reason: 'required', blocked: true }),
    expect.objectContaining({ kind: 'layer', reason: 'required', blocked: true }),
  ]);
  f.call('layers.metadata.update', {
    id: layerId,
    baseline: layer().baseline,
    patch: { languageId: 'dialect' },
    operationId: 'change-default',
  });
  f.call('units.create', { layerId, text: 'a🙂' });
  f.db
    .prepare(
      "INSERT INTO unit_text_language_ranges SELECT 'range',id,layer_id,0,3,'confirmed','lang',NULL FROM unit_texts WHERE layer_id=?",
    )
    .run(layerId);
  expect(preview().uses.some((use) => use.blocked)).toBe(false);
  remove(preview().token);
  expect(layer().metadata.languageId).toBe('lang');
  f.call(
    'history.undo',
    f.request(manuscriptScope(layer().metadata.manuscriptId), 'undo', 'undo-at-transcript'),
  );
  expect(layer().metadata.languageId).toBe('dialect');
  expect(
    f.db.prepare("SELECT language_id FROM unit_text_language_ranges WHERE id='range'").get(),
  ).toEqual({ language_id: 'lang' });
});

it('sorts an inline dialect before its child and refuses undo with another surviving child', () => {
  const f = fixture();
  const input = f.input(f.read('project', 'project'), 'Original', 'register-tree');
  for (const [draftId, parentId, varietyKind] of [
    ['river', 'south', 'vernacular'],
    ['south', 'lang', 'dialect'],
  ] as const) {
    input.patch.newLanguages.push({
      draftId,
      parentId,
      varietyKind,
      definition: { name: { und: draftId }, sourceType: 'user-custom' },
    });
    input.patch.objectLanguages.push({ languageId: draftId, orthographyId: null });
    input.patch.workingLanguages.push({ languageId: draftId, orthographyId: null });
  }
  const saved = f.call('project.metadata.update', input);
  expect(f.call('project.metadata.update', input)).toEqual(saved);
  const request = f.request('project/project', 'undo', 'undo-with-other-child');
  // Simulate another writer registering a catalog child outside this undo frame.
  ensureProjectLanguage(f.db, { id: 'hill', name: { und: 'Hill' }, sourceType: 'user-custom' });
  f.db
    .prepare("UPDATE languages SET parent_id='south',variety_kind='vernacular' WHERE id='hill'")
    .run();
  expect(() => f.call('history.undo', request)).toThrow('metadata undo is stale');
  expect(f.read('project', 'project')).toEqual(saved);
  for (const id of ['river', 'hill'])
    expect(f.call('catalog.getLanguage', { id })).toMatchObject({
      parentId: 'south',
      varietyKind: 'vernacular',
    });
  expect(f.call('catalog.getLanguage', { id: 'south' })).toMatchObject({
    parentId: 'lang',
    varietyKind: 'dialect',
  });
});

it.each(['place', 'removePlace'] as const)(
  'matches an imported place id byte for byte on %s',
  (action) => {
    const f = fixture();
    f.db.exec(`INSERT INTO language_distribution_places(id,language_id,description,sort_order)
            VALUES ('p','lang','Valley',0), (' p ','lang','Harbor',1)`);
    const read = () =>
      f.call<import('./catalog').ProjectLanguage>('catalog.getLanguage', { id: 'lang' });
    const before = read().profile!.places;
    const changed = { ...before[1]!, description: 'Port' };
    const after = action === 'place' ? [before[0], changed] : [before[0]];
    f.call('catalog.updateLanguage', {
      id: 'lang',
      expectedRevision: read().revision,
      operationId: crypto.randomUUID(),
      change: action === 'place' ? { action, value: changed } : { action, recordId: changed.id },
    });
    expect(read().profile!.places).toEqual(after);
    for (const direction of ['undo', 'redo'] as const) {
      f.call('history.' + direction, f.request('project/project', direction, direction + '-place'));
      expect(read().profile!.places).toEqual(direction === 'undo' ? before : after);
    }
    resetDesktopSessions();
    const opened = openDesktopSession(f.folder, [f.folder]);
    expect(
      callDesktopSession(opened.sessionId, 'catalog.getLanguage', { id: 'lang' }),
    ).toMatchObject({
      profile: { places: after },
    });
  },
);

it('rejects a stale preferred observation and retries the winner once across reopen', () => {
  const f = fixture();
  const read = () =>
    f.call<import('./catalog').ProjectLanguage>('catalog.getLanguage', { id: 'lang' });
  const expectedRevision = read().revision;
  const write = (source: string) =>
    f.call('catalog.updateLanguage', {
      id: 'lang',
      expectedRevision,
      operationId: source,
      change: {
        action: 'observation',
        value: {
          id: '',
          kind: 'population',
          year: 2025,
          source,
          is_preferred: 1,
          values: { speaker_count_l1: 0 },
        },
      },
    });
  write('winner');
  const after = read();
  expect(() => write('stale')).toThrow('conflict');
  write('winner');
  expect(read()).toEqual(after);
  expect(after.profile!.observations).toMatchObject([
    { source: 'winner', is_preferred: 1, values: { speaker_count_l1: 0 } },
  ]);
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: 'lang' })).toEqual(
    after,
  );
});

it.each(['jyt', 'selected', 'jym', 'backup'])(
  'keeps current people and text origin when reopening %s, with private edit results only in backups',
  (kind) => {
    const f = fixture();
    const { manuscript, layer } = f.make('Retired title');
    f.update(f.read('manuscript', manuscript.id), 'Current title', 'rename-title');
    const { id } = f.call<{ id: string }>('units.create', { layerId: layer.id, text: 'Hello' });
    const { speaker } = f.call<{ speaker: { id: string } }>('speakers.createAndAssign', {
      name: 'Retired name',
      unitIds: [id],
      operationId: 'assign-person',
    });
    useDiagnosticStore(join(f.folder, 'diagnostic.sqlite'));
    try {
      f.call('speakers.patch', {
        id: speaker.id,
        operationId: 'rename-person',
        name: { value: 'Current name', expectedRevision: 0 },
        pseudonym: { value: 'Alias', expectedRevision: 0 },
      });
    } finally {
      useDiagnosticStore(null);
    }
    const target = { unitId: id, textLayerId: layer.id };
    const listener = f.call<{ id: string }>('speakers.create', {
      name: 'Current listener',
      operationId: 'new-listener',
    });
    f.call('speakers.assign', { unitIds: [id], recipientIds: [listener.id], audience: null });
    for (const [index, actualForm] of ['Previous form', 'Current form'].entries()) {
      f.call('units.record.update', {
        ...target,
        baseline: f.call('units.record.get', target),
        patch: { actualForm },
        operationId: `recipient-${index}`,
      });
    }
    const receipts = () => f.db.prepare('SELECT * FROM edit_receipts ORDER BY operation_id').all();
    const diagnostics = f.db.prepare('SELECT * FROM diagnostic_deliveries').all();
    expect(diagnostics).toHaveLength(1);
    const people = f.call('speakers.list');
    expect(people).toContainEqual(
      expect.objectContaining({ id: speaker.id, name: 'Alias', pseudonym: 'Alias' }),
    );
    const original = receipts();
    const bytes =
      kind === 'selected'
        ? exportDesktopManuscriptJyt(f.db, [manuscript.id])
        : kind === 'jyt'
          ? exportDesktopJyt(f.db)
          : exportDesktopJym(f.db, f.folder, kind === 'backup' ? 'backup' : 'exchange');
    expect(receipts()).toEqual(original);
    const payload = strFromU8(unzipSync(bytes)['data/project.json']!);
    if (kind !== 'backup') expect(payload).not.toContain('Retired name');
    for (const old of ['Previous form', 'Retired title']) {
      expect(payload.includes(old)).toBe(kind === 'backup');
    }
    const dir = mkdtempSync(join(tmpdir(), 'jieyu-people-readback-'));
    roots.push(dir);
    const install = kind === 'jyt' || kind === 'selected' ? importDesktopJyt : importDesktopJym;
    install(dir, bytes);
    const session = openDesktopSession(dir, [dir]).sessionId;
    expect(
      requireDesktopSession(session).db.prepare('SELECT * FROM diagnostic_deliveries').all(),
    ).toEqual(kind === 'backup' ? diagnostics : []);
    expect(callDesktopSession(session, 'manuscripts.list', {})).toMatchObject([
      { id: manuscript.id, title: { und: 'Current title' }, textOrigin: true },
    ]);
    expect(callDesktopSession(session, 'speakers.list', {})).toEqual(people);
    expect(callDesktopSession(session, 'units.get', { id })).toMatchObject({
      speakerId: speaker.id,
      recipientIds: [listener.id],
    });
    expect(callDesktopSession(session, 'units.record.get', target)).toMatchObject({
      actualForm: 'Current form',
    });
    if (kind === 'backup') {
      expect(
        requireDesktopSession(session)
          .db.prepare('SELECT * FROM edit_receipts ORDER BY operation_id')
          .all(),
      ).toEqual(original);
    }
  },
);

it('separates explicit registration, exact identity, selection and retry on the public catalog RPC', () => {
  const f = fixture();
  const scope = 'project/project';
  const ensure = (operationId: string, glottocode?: string) =>
    f.call<import('./catalog').ProjectLanguage>('catalog.ensureProjectDefinition', {
      operationId,
      name: { und: operationId },
      iso6393: 'ENG',
      sourceType: 'user-custom',
      ...(glottocode !== undefined ? { glottocode } : {}),
    });
  const original = ensure('iso-first');
  const snapshot = () => ({
    catalog: f.call('catalog.listLanguages'),
    history: f.state(scope),
    metadata: f.read('project', 'project'),
    receipts: f.db.prepare('SELECT operation_id FROM edit_receipts ORDER BY operation_id').all(),
  });
  const unchanged = (action: () => void, reason: string) => {
    const before = snapshot();
    expect(action).toThrow(reason);
    expect(snapshot()).toEqual(before);
  };
  unchanged(() => ensure('one'), 'language choice required');
  const a = ensure('A', 'abcd1234');
  const b = ensure('B', 'bcde1234');
  unchanged(() => ensure('many'), 'language choice required');
  const before = f.state(scope);
  expect(ensure('iso-first')).toEqual(original);
  expect(ensure('B-again', 'BCDE1234')).toEqual(b);
  const reuse = (existingId: string, glottocode?: string) =>
    f.call('catalog.ensureProjectDefinition', {
      operationId: 'reuse-' + existingId,
      intent: 'reuse',
      existingId,
      name: { und: 'Unchanged' },
      sourceType: 'user-custom',
      ...(glottocode !== undefined ? { glottocode } : {}),
    });
  unchanged(() => reuse('no-such-node'), 'language is missing');
  unchanged(() => reuse(b.id, 'abcd1234'), 'language identity conflicts');
  expect(reuse(b.id, 'bcde1234')).toEqual(b);
  expect(f.state(scope)).toEqual(before);
  const explicit = (glottocode?: string) =>
    f.call<import('./catalog').ProjectLanguage>('catalog.ensureProjectDefinition', {
      operationId: 'create-distinct',
      intent: 'create',
      iso6393: 'eng',
      name: { und: 'B' },
      sourceType: 'user-custom',
      ...(glottocode !== undefined ? { glottocode } : {}),
    });
  unchanged(() => explicit('bcde1234'), 'language glottocode is occupied');
  const distinct = explicit();
  expect(explicit()).toEqual(distinct);
  const register = (draftId: string, glottocode?: string) => {
    const input = f.input(f.read('project', 'project'), 'Original', draftId);
    input.patch.newLanguages.push({
      draftId,
      definition: {
        name: { und: 'B' },
        iso6393: 'eng',
        sourceType: 'user-custom',
        ...(glottocode !== undefined ? { glottocode } : {}),
      },
    });
    input.patch.objectLanguages = [b.id, draftId].map((languageId) => ({
      languageId,
      orthographyId: null,
    }));
    return f.call<MetadataSnapshot>('project.metadata.update', input);
  };
  unchanged(() => register('occupied', 'bcde1234'), 'language glottocode is occupied');
  const missing = f.input(f.read('project', 'project'), 'Original', 'missing');
  missing.patch.objectLanguages = [{ languageId: 'foreign', orthographyId: null }];
  unchanged(() => f.call('project.metadata.update', missing), 'language is missing');
  const corrected = register('corrected', 'cdef1234');
  const saved = register('cleared');
  expect(saved.objectLanguages[0]?.languageId).toBe(b.id);
  const ids = [
    original.id,
    distinct.id,
    a.id,
    b.id,
    corrected.objectLanguages[1]!.languageId,
    saved.objectLanguages[1]!.languageId,
  ];
  expect(new Set(ids).size).toBe(6);
  resetDesktopSessions();
  const opened = openDesktopSession(f.folder, [f.folder]);
  const rows = callDesktopSession(
    opened.sessionId,
    'catalog.listLanguages',
    {},
  ) as import('./catalog').ProjectLanguage[];
  expect(
    rows
      .filter((row) => row.iso6393 === 'eng')
      .map((row) => row.id)
      .sort(),
  ).toEqual(ids.sort());
  expect(callDesktopSession(opened.sessionId, 'project.metadata.get', { id: 'project' })).toEqual(
    saved,
  );
});

it.each([true, false])(
  'keeps same-path vernacular IDs through reuse, create, rename, undo/redo and reopen (ISO=%s)',
  (coded) => {
    const f = fixture();
    const scope = 'project/project';
    const read = () => f.read('project', 'project');
    const add = (id: string, parentId: string, kind: 'dialect' | 'vernacular') => {
      const input = f.input(read(), 'Original', 'add-' + id);
      for (const role of [input.patch.objectLanguages, input.patch.workingLanguages])
        role.push({ languageId: id, orthographyId: null });
      input.patch.newLanguages.push({
        draftId: id,
        parentId,
        varietyKind: kind,
        definition: {
          name: { und: kind },
          sourceType: 'user-custom',
          ...(coded && { iso6393: 'eng' }),
        },
      });
      const saved = f.call<MetadataSnapshot>('project.metadata.update', input);
      expect(f.call('project.metadata.update', input)).toEqual(saved);
      return saved.objectLanguages.at(-1)!.languageId;
    };
    const parent = add('valley', 'lang', 'dialect');
    const a = add('village-1', parent, 'vernacular');
    const b = add('village-2', parent, 'vernacular');
    const m = f.make('Doc', {}, false).manuscript.id;
    const choose = f.input(f.read('manuscript', m), 'Doc', 'choose-second');
    choose.patch.objectLanguages = [{ languageId: b, orthographyId: null }];
    f.call('manuscripts.metadata.update', choose);
    const c = add('village-3', parent, 'vernacular');
    expect(new Set([a, b, c]).size).toBe(3);
    const node = (id: string) =>
      f.call<import('./catalog').ProjectLanguage>('catalog.getLanguage', { id });
    f.call('catalog.updateLanguage', {
      id: b,
      operationId: 'rename-b',
      expectedRevision: node(b).revision,
      change: { action: 'profile', fields: {}, rename: { locale: 'und', value: 'Renamed' } },
    });
    for (const direction of ['undo', 'redo'] as const) {
      f.call('history.' + direction, f.request(scope, direction, direction + '-rename'));
      expect(node(b).name.und).toBe(direction === 'undo' ? 'vernacular' : 'Renamed');
      expect(f.read('manuscript', m).objectLanguages).toEqual(choose.patch.objectLanguages);
    }
    const saved = read();
    resetDesktopSessions();
    const opened = openDesktopSession(f.folder, [f.folder]);
    for (const id of [a, b, c])
      expect(callDesktopSession(opened.sessionId, 'catalog.getLanguage', { id })).toMatchObject({
        id,
        parentId: parent,
        varietyKind: 'vernacular',
        name: { und: id === b ? 'Renamed' : 'vernacular' },
      });
    expect(callDesktopSession(opened.sessionId, 'project.metadata.get', { id: 'project' })).toEqual(
      saved,
    );
    expect(
      callDesktopSession(opened.sessionId, 'manuscripts.metadata.get', { id: m }),
    ).toMatchObject({ objectLanguages: choose.patch.objectLanguages });
  },
);

it('M1 keeps four preferred series and unknown years isolated through a source switch, usage replay and reopen', () => {
  const f = fixture();
  const read = () =>
    f.call<import('./catalog').ProjectLanguage>('catalog.getLanguage', { id: 'lang' });
  const save = (change: import('./languageProfile').ProfileChange) =>
    f.call('catalog.updateLanguage', {
      id: 'lang',
      expectedRevision: read().revision,
      operationId: crypto.randomUUID(),
      change,
    });
  const fields = {
    family: 'Family',
    subfamily: 'Sub',
    branch: 'Branch',
    classification_path: 'Family / Sub / Branch',
    iso6393: 'abc',
    glottocode: 'abcd1234',
    autonym: 'River',
    language_type: 'living',
    scope: 'individual',
    modality: 'spoken',
    macroarea: 'Eurasia',
    documentation_level: 'fair',
    official_status: 'regional',
    domains_json: '["School"]',
    countries_official_json: '["CN"]',
    writing_systems_json: '["Latn"]',
    notes_json: '{"und":"Field notes"}',
    canonical_tag: 'abc',
    language_code: 'local',
    iso6391: 'aa',
    iso6392b: 'aaa',
    iso6392t: 'aaa',
    wikidata_id: 'Q1',
    macrolanguage: 'xyz',
  };
  save({
    action: 'profile',
    fields,
    abbreviation: 'R',
    searchAliasChanges: [{ id: null, alias: 'Valley' }],
  });
  expect(read().profile!.fields).toEqual(fields);
  const series = [
    ['population', 'speaker_count_l1', 0],
    ['vitality', 'aes_status', 'shifting'],
    ['transmission', 'intergenerational_transmission', 'all_ages'],
    ['literacy', 'literacy_rate', 100],
  ] as const;
  for (const [kind, key, metric] of series) {
    for (const [year, source, is_preferred] of [
      [2025, 'A', 1],
      [2025, 'B', 0],
      [null, 'C', 1],
    ] as const) {
      save({
        action: 'observation',
        value: {
          id: '',
          kind,
          source,
          year,
          is_preferred,
          values: {
            [key]: metric,
            ...(kind === 'population' ? { speaker_count_l2: 45, speaker_trend: 'stable' } : {}),
            ...(kind === 'vitality' ? { egids: '6b', endangerment_level: 'vulnerable' } : {}),
          },
        },
      });
    }
  }
  const before = read().profile!;
  const preferred = () =>
    read()
      .profile!.observations.filter((r) => r.is_preferred === 1)
      .map((r) => [r.kind, r.source])
      .sort();
  expect(preferred()).toEqual(
    series
      .flatMap(([kind]) => [
        [kind, 'A'],
        [kind, 'C'],
      ])
      .sort(),
  );
  const second = before.observations.find((r) => r.kind === 'population' && r.source === 'B')!;
  save({
    action: 'observation',
    value: { ...second, is_preferred: 1, values: { speaker_count_l1: 122 } },
  });
  expect(preferred()).toEqual(
    series
      .flatMap(([kind]) => [
        [kind, kind === 'population' ? 'B' : 'A'],
        [kind, 'C'],
      ])
      .sort(),
  );
  const switched = read().profile!;
  save({ action: 'profile', fields: { domains_json: '["Home"]' } });
  const final = read().profile!;
  expect(final.observations).toEqual(switched.observations);
  expect(final.fields.domains_json).toBe('["Home"]');
  for (const [direction, expected] of [
    ['undo', switched],
    ['undo', before],
    ['redo', switched],
    ['redo', final],
  ] as const) {
    f.call('history.' + direction, f.request('project/project', direction, crypto.randomUUID()));
    expect(read().profile).toEqual(expected);
  }
  save({ action: 'profile', fields: {}, rename: { locale: 'und', value: 'Renamed' } });
  expect(read().profile).toEqual(final);
  resetDesktopSessions();
  const opened = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(opened.sessionId, 'catalog.getLanguage', { id: 'lang' })).toMatchObject(
    { id: 'lang', profile: final },
  );
});

it('keeps the submitted roles when a child is registered and reopens', () => {
  const f = fixture();
  const dialect = f.input(f.read('project', 'project'), 'Original', 'register-east-keep-parent');
  dialect.patch.newLanguages = [
    {
      draftId: 'east',
      parentId: 'lang',
      varietyKind: 'dialect',
      definition: { name: { und: 'East' }, sourceType: 'user-custom' },
    },
  ];
  dialect.patch.objectLanguages = [{ languageId: 'east', orthographyId: null }];
  f.call('project.metadata.update', dialect);
  const west = f.input(f.read('project', 'project'), 'Original', 'register-west-no-role');
  west.patch.newLanguages = [
    {
      draftId: 'west',
      parentId: 'lang',
      varietyKind: 'dialect',
      definition: { name: { und: 'West' }, sourceType: 'user-custom' },
    },
  ];
  f.call('project.metadata.update', west);
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(
    callDesktopSession(reopened.sessionId, 'project.metadata.get', { id: 'project' }),
  ).toMatchObject({
    objectLanguages: [{ languageId: 'east', orthographyId: null }],
    workingLanguages: [{ languageId: 'lang', orthographyId: null }],
  });
  expect(
    callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: 'west' }),
  ).toMatchObject({ id: 'west', parentId: 'lang' });
  expect(
    callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: 'east' }),
  ).toMatchObject({ id: 'east', parentId: 'lang' });
});

it('replaces ancestor roles with a newly registered grandchild and keeps old citations', () => {
  const f = fixture();
  const made = f.make('Cited');
  const dialect = f.input(f.read('project', 'project'), 'Original', 'register-east');
  dialect.patch.newLanguages = [
    {
      draftId: 'east',
      parentId: 'lang',
      varietyKind: 'dialect',
      definition: { name: { und: 'East' }, sourceType: 'user-custom' },
    },
  ];
  dialect.patch.objectLanguages = [{ languageId: 'east', orthographyId: null }];
  f.call('project.metadata.update', dialect);
  const restore = f.input(f.read('project', 'project'), 'Original', 'restore-root-role');
  restore.patch.workingLanguages = [{ languageId: 'lang', orthographyId: null }];
  f.call('project.metadata.update', restore);
  const grandchild = f.input(f.read('project', 'project'), 'Original', 'register-stoneford');
  grandchild.patch.newLanguages = [
    {
      draftId: 'stoneford',
      parentId: 'east',
      varietyKind: 'vernacular',
      definition: { name: { und: 'Stoneford' }, sourceType: 'user-custom' },
    },
  ];
  grandchild.patch.objectLanguages = [{ languageId: 'stoneford', orthographyId: null }];
  grandchild.patch.workingLanguages = [{ languageId: 'stoneford', orthographyId: null }];
  f.call('project.metadata.update', grandchild);
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(
    callDesktopSession(reopened.sessionId, 'project.metadata.get', { id: 'project' }),
  ).toMatchObject({
    objectLanguages: [{ languageId: 'stoneford', orthographyId: null }],
    workingLanguages: [{ languageId: 'stoneford', orthographyId: null }],
  });
  expect(
    callDesktopSession(reopened.sessionId, 'manuscripts.metadata.get', {
      id: made.manuscript.id,
    }),
  ).toMatchObject({ objectLanguages: [{ languageId: 'lang', orthographyId: null }] });
  const rename = {
    id: made.manuscript.id,
    expectedRevision: (
      callDesktopSession(reopened.sessionId, 'manuscripts.metadata.get', {
        id: made.manuscript.id,
      }) as MetadataSnapshot
    ).revision,
    expectedGeneration: (
      callDesktopSession(reopened.sessionId, 'manuscripts.metadata.get', {
        id: made.manuscript.id,
      }) as MetadataSnapshot
    ).lifecycleGeneration,
    operationId: 'keep-citation',
    patch: {
      title: 'Cited still',
      objectLanguages: [{ languageId: 'lang', orthographyId: null }],
      workingLanguages: [{ languageId: 'lang', orthographyId: null }],
      newLanguages: [],
    },
  };
  callDesktopSession(reopened.sessionId, 'manuscripts.metadata.update', rename);
  expect(() =>
    callDesktopSession(reopened.sessionId, 'manuscripts.createConfigured', {
      title: { und: 'New transcript' },
      mode: 'text',
      assetId: null,
      layerName: { und: 'Text' },
      defaultLanguageId: 'lang',
      objectLanguages: [{ languageId: 'lang' }],
      workingLanguages: [{ languageId: 'lang' }],
      newLanguages: [],
      fieldValues: {},
      layerFieldValues: {},
      operationId: 'new-roleless',
    }),
  ).toThrow('language is not a current project role');
  expect(() =>
    callDesktopSession(reopened.sessionId, 'layers.create', {
      manuscriptId: made.manuscript.id,
      key: 'note',
      name: { und: 'Note' },
      tierType: 'time-aligned',
      contentType: 'note',
      languageId: 'east',
      operationId: 'roleless-layer',
    }),
  ).toThrow('language is not a current project role');
  expect(() =>
    callDesktopSession(reopened.sessionId, 'layers.create', {
      manuscriptId: made.manuscript.id,
      key: 'note-root',
      name: { und: 'Note root' },
      tierType: 'time-aligned',
      contentType: 'note',
      languageId: 'lang',
      operationId: 'retained-manuscript-layer',
    }),
  ).toThrow('language is not a current project role');
});

it('rejects a manuscript that registers and cites a language that is not a current project role', () => {
  const f = fixture();
  expect(() =>
    f.call('manuscripts.createConfigured', {
      title: { und: 'New transcript' },
      mode: 'text',
      assetId: null,
      objectLanguages: [{ languageId: 'extra' }],
      workingLanguages: [{ languageId: 'lang' }],
      newLanguages: [
        {
          draftId: 'extra',
          definition: { name: { und: 'Extra' }, sourceType: 'user-custom' },
        },
      ],
      fieldValues: {},
      operationId: 'register-extra',
    }),
  ).toThrow('language is not a current project role');
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(
    callDesktopSession(reopened.sessionId, 'project.metadata.get', { id: 'project' }),
  ).toMatchObject({
    objectLanguages: [{ languageId: 'lang', orthographyId: null }],
    workingLanguages: [{ languageId: 'lang', orthographyId: null }],
  });
  expect(callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: 'extra' })).toBeNull();
  expect(callDesktopSession(reopened.sessionId, 'manuscripts.list', {})).toEqual([]);
});

it('does not copy a sibling role onto a later dialect registration and reopens', () => {
  const f = fixture();
  const east = f.input(f.read('project', 'project'), 'Original', 'register-east');
  east.patch.newLanguages = [
    {
      draftId: 'east',
      parentId: 'lang',
      varietyKind: 'dialect',
      definition: { name: { und: 'East' }, sourceType: 'user-custom' },
    },
  ];
  east.patch.objectLanguages = [{ languageId: 'east', orthographyId: null }];
  east.patch.workingLanguages = [{ languageId: 'east', orthographyId: null }];
  f.call('project.metadata.update', east);
  const west = f.input(f.read('project', 'project'), 'Original', 'register-west');
  west.patch.newLanguages = [
    {
      draftId: 'west',
      parentId: 'lang',
      varietyKind: 'dialect',
      definition: { name: { und: 'West' }, sourceType: 'user-custom' },
    },
  ];
  f.call('project.metadata.update', west);
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(
    callDesktopSession(reopened.sessionId, 'project.metadata.get', { id: 'project' }),
  ).toMatchObject({
    objectLanguages: [{ languageId: 'east', orthographyId: null }],
    workingLanguages: [{ languageId: 'east', orthographyId: null }],
  });
  expect(
    callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: 'west' }),
  ).toMatchObject({ id: 'west', parentId: 'lang' });
});

it('rejects registering a dialect under a catalog-only parent and reopens', () => {
  const f = fixture();
  f.call('catalog.ensureProjectDefinition', {
    operationId: 'ensure-bridge',
    id: 'bridge',
    name: { und: 'Stone Bridge' },
    sourceType: 'user-custom',
  });
  const update = f.input(f.read('project', 'project'), 'Original', 'register-under-catalog');
  update.patch.newLanguages = [
    {
      draftId: 'river',
      parentId: 'bridge',
      varietyKind: 'dialect',
      definition: { name: { und: 'River Valley' }, sourceType: 'user-custom' },
    },
  ];
  expect(() => f.call('project.metadata.update', update)).toThrow('unused language registration');
  update.operationId = 'register-under-catalog-as-role';
  update.expectedRevision = f.read('project', 'project').revision;
  update.patch.objectLanguages = [{ languageId: 'river', orthographyId: null }];
  expect(() => f.call('project.metadata.update', update)).toThrow(
    'language is outside the project directory',
  );
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: 'river' })).toBeNull();
  expect(
    callDesktopSession(reopened.sessionId, 'project.metadata.get', { id: 'project' }),
  ).toMatchObject({
    objectLanguages: [{ languageId: 'lang', orthographyId: null }],
    workingLanguages: [{ languageId: 'lang', orthographyId: null }],
  });
});

it('rejects an outside catalog dialect role or orthography and reopens unchanged', () => {
  const f = fixture();
  f.call('catalog.ensureProjectDefinition', {
    operationId: 'ensure-bridge',
    id: 'bridge',
    name: { und: 'Stone Bridge' },
    sourceType: 'user-custom',
  });
  f.call('catalog.ensureProjectDefinition', {
    operationId: 'ensure-ford',
    id: 'ford',
    name: { und: 'Ford' },
    sourceType: 'user-custom',
  });
  f.db
    .prepare("UPDATE languages SET parent_id='bridge', variety_kind='dialect' WHERE id='ford'")
    .run();
  const role = f.input(f.read('project', 'project'), 'Original', 'outside-dialect-role');
  role.patch.objectLanguages = [{ languageId: 'ford', orthographyId: null }];
  expect(() => f.call('project.metadata.update', role)).toThrow(
    'language is outside the project directory',
  );
  const scheme = f.input(f.read('project', 'project'), 'Original', 'outside-orthography');
  scheme.patch.newOrthographies = [
    {
      draftId: 'bridge-latin',
      definition: {
        languageId: 'bridge',
        name: { und: 'Latin' },
        scriptTag: 'Latn',
        sourceType: 'user-custom',
      },
    },
  ];
  expect(() => f.call('project.metadata.update', scheme)).toThrow(
    'unused or duplicate orthography registration',
  );
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(
    callDesktopSession(reopened.sessionId, 'project.metadata.get', { id: 'project' }),
  ).toMatchObject({
    objectLanguages: [{ languageId: 'lang', orthographyId: null }],
    workingLanguages: [{ languageId: 'lang', orthographyId: null }],
  });
  expect(
    requireDesktopSession(reopened.sessionId).db.prepare('SELECT id FROM orthographies').all(),
  ).toEqual([]);
});

it('rejects a project whose role is held by both a language and its dialect', () => {
  const f = fixture();
  const east = f.input(f.read('project', 'project'), 'Original', 'register-east');
  east.patch.newLanguages = [
    {
      draftId: 'east',
      parentId: 'lang',
      varietyKind: 'dialect',
      definition: { name: { und: 'East' }, sourceType: 'user-custom' },
    },
  ];
  east.patch.objectLanguages = [{ languageId: 'east', orthographyId: null }];
  f.call('project.metadata.update', east);
  expect(() => assertProjectBusinessIntegrity(f.db)).not.toThrow();
  f.db
    .prepare(
      "INSERT INTO project_languages(project_id,role,language_id,orthography_id,sort_order) VALUES ('project','object','lang',NULL,1)",
    )
    .run();
  expect(() => assertProjectBusinessIntegrity(f.db)).toThrow(
    'project object language role includes an ancestor of another object language',
  );
});

it('rejects a project whose object language still has a child and leaves the file unchanged', () => {
  const f = fixture();
  const east = f.input(f.read('project', 'project'), 'Original', 'register-east-leaf');
  east.patch.newLanguages = [
    {
      draftId: 'east',
      parentId: 'lang',
      varietyKind: 'dialect',
      definition: { name: { und: 'East' }, sourceType: 'user-custom' },
    },
  ];
  east.patch.objectLanguages = [{ languageId: 'east', orthographyId: null }];
  f.call('project.metadata.update', east);
  expect(() => assertProjectBusinessIntegrity(f.db)).not.toThrow();
  resetDesktopSessions();
  expect(readExistingProjectIdentity(f.folder)).toBe('project');
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(
    callDesktopSession(reopened.sessionId, 'project.metadata.get', { id: 'project' }),
  ).toMatchObject({
    objectLanguages: [{ languageId: 'east', orthographyId: null }],
    workingLanguages: [{ languageId: 'lang', orthographyId: null }],
  });
  requireDesktopSession(reopened.sessionId)
    .db.prepare(
      "UPDATE project_languages SET language_id='lang' WHERE project_id='project' AND role='object' AND language_id='east'",
    )
    .run();
  expect(() =>
    assertProjectBusinessIntegrity(requireDesktopSession(reopened.sessionId).db),
  ).toThrow('project object language still has a child language');
  resetDesktopSessions();
  const before = readFileSync(join(f.folder, 'project.sqlite'));
  expect(() => readExistingProjectIdentity(f.folder)).toThrow(
    'project object language still has a child language',
  );
  expect(readFileSync(join(f.folder, 'project.sqlite')).equals(before)).toBe(true);
});

it('rolls a deleted child role back to the remaining most specific node and reopens', () => {
  const f = fixture();
  const seed = f.input(f.read('project', 'project'), 'Original', 'seed-east-other');
  seed.patch.newLanguages = [
    {
      draftId: 'east',
      parentId: 'lang',
      varietyKind: 'dialect',
      definition: { name: { und: 'East' }, sourceType: 'user-custom' },
    },
    { draftId: 'other', definition: { name: { und: 'Other' }, sourceType: 'user-custom' } },
  ];
  seed.patch.objectLanguages = [
    { languageId: 'east', orthographyId: null },
    { languageId: 'other', orthographyId: null },
  ];
  seed.patch.workingLanguages = [
    { languageId: 'east', orthographyId: null },
    { languageId: 'other', orthographyId: null },
  ];
  f.call('project.metadata.update', seed);
  const east = f.call<{ revision?: number }>('catalog.getLanguage', { id: 'east' });
  const remove = f.input(f.read('project', 'project'), 'Original', 'remove-east');
  remove.patch.objectLanguages = [{ languageId: 'other', orthographyId: null }];
  remove.patch.workingLanguages = [{ languageId: 'other', orthographyId: null }];
  remove.patch.removeLanguages = [{ id: 'east', expectedRevision: east.revision ?? 0 }];
  f.call('project.metadata.update', remove);
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(callDesktopSession(reopened.sessionId, 'catalog.getLanguage', { id: 'east' })).toBeNull();
  expect(
    callDesktopSession(reopened.sessionId, 'project.metadata.get', { id: 'project' }),
  ).toMatchObject({
    objectLanguages: [
      { languageId: 'other', orthographyId: null },
      { languageId: 'lang', orthographyId: null },
    ],
    workingLanguages: [
      { languageId: 'other', orthographyId: null },
      { languageId: 'lang', orthographyId: null },
    ],
  });
});
