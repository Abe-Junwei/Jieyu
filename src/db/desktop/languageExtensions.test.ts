import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, expect, onTestFinished } from 'vitest';
import { openProject } from './openProject';
import { createConfiguredProject } from './projectCreation';
import { callDesktopSession } from './desktopCall';
import { openDesktopSession, resetDesktopSessions } from './projectSession';
import { createDefinition } from './customFields';
import type { ProjectLanguage } from './catalog';
import type { MetadataSnapshot } from './metadataSnapshot';
import type { historyState } from './sessionHistory';

function fixture() {
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-language-extensions-'));
  onTestFinished(() => {
    resetDesktopSessions();
    rmSync(dir, { recursive: true, force: true });
  });
  const project = openProject(dir);
  const db = project.db;
  const note = createDefinition(db, {
    targetType: 'language',
    name: { und: 'Note' },
    fieldType: 'text',
    required: true,
  });
  const count = createDefinition(db, {
    targetType: 'language',
    name: { und: 'Count' },
    fieldType: 'number',
    minValue: 0,
  });
  const ref = createDefinition(db, {
    targetType: 'language',
    name: { und: 'Link' },
    fieldType: 'ref',
    cardinality: 'one',
    targetTypes: ['language'],
  });
  const title = createDefinition(db, {
    targetType: 'project',
    name: { und: 'Title' },
    fieldType: 'text',
  });
  createConfiguredProject(db, {
    operationId: 'create',
    projectId: 'project',
    authorizedTarget: dir,
    title: { und: 'Original' },
    fieldValues: { [title.id]: 'Unchanged' },
    objectLanguages: [{ languageId: 'lang' }],
    workingLanguages: [{ languageId: 'other' }],
    newLanguages: ['lang', 'other'].map((draftId) => ({
      draftId,
      definition: {
        name: { und: draftId },
        sourceType: 'user-custom',
        fieldValues: { [note.id]: 'Original', [count.id]: 2 },
        aliases: ['search', 'display', 'legacy', 'short', 'variant'].map((aliasType) => ({
          alias: 'Shared',
          aliasType,
        })),
      },
    })),
  });
  db.prepare(
    `INSERT INTO language_aliases(id,language_id,alias,normalized_alias,alias_type,source_type,created_at,updated_at)
   VALUES('protected','lang','Shared','shared','search','built-in-reviewed','2026','2026')`,
  ).run();
  db.prepare("UPDATE languages SET glottocode='same1234' WHERE id='other'").run();
  project.close();
  let session = openDesktopSession(dir, [dir]);
  const call = <T>(method: string, args: unknown) =>
    callDesktopSession(session.sessionId, method, args) as T;
  const language = (id = 'lang') => call<ProjectLanguage>('catalog.getLanguage', { id });
  const read = () => call<MetadataSnapshot>('project.metadata.get', { id: 'project' });
  const scopeId = 'project/project';
  const state = () => call<ReturnType<typeof historyState>>('history.state', { scopeId });
  const replay = async (direction: 'undo' | 'redo') => {
    const frame = state()[direction].at(-1)!;
    await call('history.' + direction, {
      scopeId,
      operationId: direction,
      frameId: frame.frameId,
      revisions: { [scopeId]: state().revision },
    });
  };
  const reopen = () => {
    resetDesktopSessions();
    session = openDesktopSession(dir, [dir]);
  };
  const saved = read();
  const original = language();
  const save = (patch: object, operationId = 'save') =>
    call('project.metadata.update', {
      id: saved.id,
      expectedRevision: saved.revision,
      operationId,
      patch: {
        objectLanguages: saved.objectLanguages,
        workingLanguages: saved.workingLanguages,
        newLanguages: [],
        languageProfile: {
          id: original.id,
          expectedRevision: original.revision,
          change: { action: 'profile', fields: {}, ...patch },
        },
      },
    });
  return { language, save, read, original, state, replay, reopen, note, count, title, ref };
}

it('updates only owned search rows and language fields in one retriable undo step across reopen', async () => {
  const f = fixture();
  const row = f.original.aliases.find(
    (a) => a.aliasType === 'search' && a.sourceType === 'user-custom',
  )!;
  const protectedRows = f.original.aliases.filter((a) => a.id !== row.id);
  const other = f.language('other');
  const patch = {
    searchAliasChanges: [
      { id: row.id, alias: '  ＡＢＣ  ' },
      { id: null, alias: 'Shared' },
    ],
    fieldChanges: [
      { definitionId: f.note.id, expectedRevision: f.note.revision, value: 'Edited' },
      { definitionId: f.count.id, expectedRevision: f.count.revision, value: null },
      {
        definitionId: f.ref.id,
        expectedRevision: f.ref.revision,
        value: { targetType: 'language', targetId: 'other' },
      },
    ],
  };
  f.save(patch);
  f.save(patch);
  const saved = f.language();
  expect(f.state().undo).toHaveLength(1);
  expect(saved.revision).toBe(f.original.revision! + 1);
  expect(saved.aliases).toHaveLength(protectedRows.length + 2);
  expect(saved.aliases).toEqual(
    expect.arrayContaining([...protectedRows, { ...row, alias: 'ＡＢＣ', normalizedAlias: 'abc' }]),
  );
  expect(saved.profile?.fieldValues).toEqual({
    [f.note.id]: 'Edited',
    [f.ref.id]: { targetType: 'language', targetId: 'other' },
  });
  expect(f.read().fieldValues).toEqual({ [f.title.id]: 'Unchanged' });
  await f.replay('undo');
  expect(f.language()).toEqual({ ...f.original, revision: expect.any(Number) });
  await f.replay('redo');
  f.reopen();
  expect(f.language()).toEqual({ ...saved, revision: expect.any(Number) });
  expect(f.language('other')).toEqual(other);
  expect(f.read().fieldValues).toEqual({ [f.title.id]: 'Unchanged' });
});

it('rejects protected or foreign alias ids, stale definitions, invalid references and occupied codes atomically', () => {
  const f = fixture();
  const original = f.read();
  const state = f.state();
  const add = { id: null, alias: 'Transient' };
  for (const row of [
    ...f.original.aliases.filter((a) => a.sourceType !== 'user-custom' || a.aliasType !== 'search'),
    ...f.language('other').aliases,
  ]) {
    for (const alias of [null, 'Forged'])
      expect(() => f.save({ searchAliasChanges: [add, { id: row.id, alias }] })).toThrow(
        'protected',
      );
  }
  for (const [definition, value, revision] of [
    [f.note, null, f.note.revision],
    [f.title, 'Overwrite', f.title.revision],
    [f.count, -1, f.count.revision],
    [f.ref, { targetType: 'language', targetId: 'absent' }, f.ref.revision],
    [f.note, 'Stale', f.note.revision + 1],
  ] as const)
    expect(() =>
      f.save({
        searchAliasChanges: [add],
        fieldChanges: [{ definitionId: definition.id, expectedRevision: revision, value }],
      }),
    ).toThrow();
  expect(() => f.save({ searchAliasChanges: [add], fields: { glottocode: 'same1234' } })).toThrow(
    'language glottocode is occupied',
  );
  expect(f.read()).toEqual(original);
  expect(f.state()).toEqual(state);
  expect(f.language()).toEqual(f.original);
  f.reopen();
  expect(f.language()).toEqual(f.original);
});
