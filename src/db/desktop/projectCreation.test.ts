import { createHash } from 'node:crypto';
import { registerMediaAsset } from './projectAssets';
/** Full candidate-37 domain transactions; no format cutover or filesystem publication is claimed. */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { createConfiguredProject, configuredProjectDigest } from './projectCreation';
import { openProject } from './openProject';
import { getProjectIdentity } from './projectIdentity';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import { callDesktopSession } from './desktopCall';
import { createDesktopClient } from './client';
import { createOrthography } from './catalog';
import { listManuscripts } from './manuscripts';
import type { ConfiguredManuscriptInput, ConfiguredManuscriptResult } from './projectCreation';
import type { CreationCatalogLanguage } from '../../desktop/creationCatalogTypes';
import { appendCreationVariety, replaceCreationRole } from '../../pages/desktopLanguageRoleDraft';
import { creationFields } from '../../pages/desktopProjectCreationDraft';

const roots: string[] = [];
const projects: ReturnType<typeof openProject>[] = [];
afterEach(() => {
  resetDesktopSessions();
  for (const project of projects.splice(0)) project.close();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
function empty() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-configured-'));
  roots.push(folder);
  const project = openProject(folder);
  projects.push(project);
  return { folder, project, db: project.db };
}
function projectRequest(folder: string) {
  return {
    operationId: 'project-create',
    projectId: 'host-project-id',
    authorizedTarget: folder,
    title: { und: ' Cafe\u0301 ' },
    objectLanguages: [{ languageId: 'karang' }, { languageId: 'english-draft' }],
    workingLanguages: [{ languageId: 'english-draft' }],
    newLanguages: [
      { draftId: 'karang', definition: { name: { und: 'Karang' }, sourceType: 'user-custom' } },
      {
        draftId: 'english-draft',
        definition: { name: { en: 'English' }, sourceType: 'built-in-reviewed', iso6393: ' ENG ' },
      },
    ],
  };
}
function openConfigured() {
  const item = empty();
  const request = projectRequest(item.folder);
  const created = createConfiguredProject(item.db, request);
  item.project.close();
  projects.splice(projects.indexOf(item.project), 1);
  const { sessionId } = openDesktopSession(item.folder, [item.folder]);
  return { folder: item.folder, sessionId, db: requireDesktopSession(sessionId).db, created };
}
function manuscriptRequest(
  item: ReturnType<typeof openConfigured>,
): Omit<ConfiguredManuscriptInput, 'operationId' | 'encodingVersion'> {
  return {
    title: { und: ' Text ' },
    mode: 'text',
    assetId: null,
    objectLanguages: item.created.objectLanguages,
    workingLanguages: item.created.workingLanguages,
    newLanguages: [],
    fieldValues: {},
  };
}
function count(db: ReturnType<typeof openProject>['db'], table: string): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n;
}

it('creates nested local varieties and rejects invalid parent chains without writing', () => {
  const { folder, db } = empty();
  const req = projectRequest(folder);
  const child = (draftId: string, parentId: string, varietyKind: string) => ({
    draftId,
    parentId,
    varietyKind,
    definition: { name: { und: draftId }, sourceType: 'user-custom' },
  });
  const dialect = child('valley', 'english-draft', 'dialect');
  const leaf = child('village', 'valley', 'vernacular');
  const both = [{ languageId: 'valley' }, { languageId: 'village' }];
  const input = {
    ...req,
    objectLanguages: [...req.objectLanguages, ...both],
    workingLanguages: [...req.workingLanguages, ...both],
  };
  for (const pair of [
    [dialect, { ...leaf, parentId: 'english-draft' }],
    [dialect, { ...leaf, varietyKind: 'dialect' }],
    [{ ...dialect, parentId: 'village' }, leaf],
    [{ ...dialect, varietyKind: 'vernacular' }, leaf],
    [dialect, { ...leaf, parentId: 'missing' }],
  ]) {
    expect(() =>
      createConfiguredProject(db, { ...input, newLanguages: [...req.newLanguages, ...pair] }),
    ).toThrow();
    expect(count(db, 'languages')).toBe(0);
  }
  const valid = { ...input, newLanguages: [...req.newLanguages, leaf, dialect] };
  const result = createConfiguredProject(db, valid);
  expect(createConfiguredProject(db, valid)).toEqual(result);
  expect(
    db
      .prepare(
        'SELECT c.variety_kind child,p.variety_kind parent,l.iso6393 root FROM languages c JOIN languages p ON p.id=c.parent_id JOIN languages l ON l.id=p.parent_id',
      )
      .all(),
  ).toEqual([{ child: 'vernacular', parent: 'dialect', root: 'eng' }]);
});

it('keeps same-name siblings distinct and preflights repeated Glottocodes', () => {
  const { folder, db } = empty();
  const req = projectRequest(folder);
  const siblings = ['east', 'west'].map((draftId) => ({
    draftId,
    parentId: 'english-draft',
    varietyKind: 'dialect',
    definition: { name: { und: 'Shared' }, sourceType: 'user-custom', iso6393: 'eng' },
  }));
  const members = siblings.map(({ draftId: languageId }) => ({ languageId }));
  const input = {
    ...req,
    objectLanguages: [...req.objectLanguages, ...members],
    workingLanguages: [...req.workingLanguages, ...members],
    newLanguages: [...req.newLanguages, ...siblings],
  };
  expect(() =>
    createConfiguredProject(db, {
      ...input,
      newLanguages: [
        ...req.newLanguages,
        ...siblings.map((entry, index) => ({
          ...entry,
          definition: { ...entry.definition, glottocode: index === 1 ? 'same1234' : 'SAME1234' },
        })),
      ],
    }),
  ).toThrow('language glottocode is occupied');
  expect(count(db, 'languages')).toBe(0);
  const result = createConfiguredProject(db, input);
  expect(createConfiguredProject(db, input)).toEqual(result);
  expect(
    db
      .prepare(
        "SELECT count(DISTINCT id) AS n FROM languages WHERE variety_kind='dialect' AND iso6393='eng'",
      )
      .get(),
  ).toEqual({ n: 2 });
});

it('keeps a fresh project variety role on the most specific node and the ancestor in the directory', () => {
  const { folder, db } = empty();
  const request = projectRequest(folder);
  const draftId = 'dialect-draft';
  const created = createConfiguredProject(db, {
    ...request,
    objectLanguages: [...request.objectLanguages, { languageId: draftId }],
    newLanguages: [
      ...request.newLanguages,
      {
        draftId,
        parentId: 'english-draft',
        varietyKind: 'dialect',
        definition: { name: { und: 'River Valley' }, sourceType: 'user-custom' },
      },
    ],
  });
  expect(created.objectLanguages.map((row) => row.languageId)).toEqual(['karang', draftId]);
  const englishId = created.workingLanguages[0]!.languageId;
  expect(created.workingLanguages).toHaveLength(1);
  expect(englishId).not.toBe(draftId);
  expect(db.prepare('SELECT parent_id AS parentId FROM languages WHERE id=?').get(draftId)).toEqual(
    {
      parentId: englishId,
    },
  );
  expect(db.prepare('SELECT id FROM languages WHERE id=?').get(englishId)).toEqual({
    id: englishId,
  });
});

it('keeps a root writing scheme after the object role moves to a child variety', () => {
  const { folder, project, db } = empty();
  const request = projectRequest(folder);
  const draftId = 'dialect-draft';
  const created = createConfiguredProject(db, {
    ...request,
    objectLanguages: [
      { languageId: 'karang', orthographyId: null },
      { languageId: draftId, orthographyId: null },
    ],
    workingLanguages: [{ languageId: 'english-draft', orthographyId: null }],
    newLanguages: [
      ...request.newLanguages,
      {
        draftId,
        parentId: 'english-draft',
        varietyKind: 'dialect',
        definition: { name: { und: 'River Valley' }, sourceType: 'user-custom' },
      },
    ],
    newOrthographies: [
      {
        draftId: 'field-writing',
        definition: {
          languageId: 'english-draft',
          name: { und: 'Field writing' },
          scriptTag: 'Latn',
          sourceType: 'user-custom',
        },
      },
    ],
  });
  expect(created.objectLanguages).toEqual([
    { languageId: 'karang', orthographyId: null },
    { languageId: draftId, orthographyId: null },
  ]);
  const englishId = created.workingLanguages[0]!.languageId;
  project.close();
  projects.splice(projects.indexOf(project), 1);
  const reopened = openProject(folder);
  projects.push(reopened);
  expect(
    reopened.db
      .prepare('SELECT name_json AS name, language_id AS languageId FROM orthographies')
      .all(),
  ).toEqual([{ name: JSON.stringify({ und: 'Field writing' }), languageId: englishId }]);
  expect(
    reopened.db
      .prepare(
        'SELECT language_id AS languageId FROM project_languages WHERE role=? ORDER BY language_id',
      )
      .all('object'),
  ).toEqual([{ languageId: draftId }, { languageId: 'karang' }]);
});

it('reads candidate-37 configured role lists and revisions through the unified overview and after reopen', async () => {
  const item = openConfigured();
  const client = createDesktopClient({
    desktopCall: async (id, method, input) => callDesktopSession(id, method, input),
  });
  const request = manuscriptRequest(item);
  const orthography = await client.createOrthography(item.sessionId, {
    languageId: 'karang',
    name: { und: 'Karang spelling' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  });
  const made = await client.createConfiguredManuscript(
    item.sessionId,
    {
      ...request,
      objectLanguages: [...request.objectLanguages]
        .reverse()
        .map((entry) =>
          entry.languageId === 'karang' ? { ...entry, orthographyId: orthography.id } : entry,
        ),
    },
    'overview-configured',
  );
  const result = await client.getProjectOverview(item.sessionId);
  expect(result.project.metadataRevision).toBe(0);
  expect(result.project.languages?.object.map((entry) => entry.languageId)).toEqual(
    item.created.objectLanguages.map((entry) => entry.languageId),
  );
  expect(result.project.languages?.object[0]).toMatchObject({
    name: { und: 'Karang' },
    iso6393: null,
  });
  const summary = result.manuscripts.find((entry) => entry.id === made.manuscript.id)!;
  expect(summary).toMatchObject({
    kind: 'text',
    metadataRevision: 0,
    progress: { state: 'unknown', reason: 'no-transcription-layer' },
  });
  expect(summary.languages?.object.map((entry) => entry.languageId)).toEqual(
    [...request.objectLanguages].reverse().map((entry) => entry.languageId),
  );
  expect(summary.languages?.object.find((entry) => entry.languageId === 'karang')).toMatchObject({
    orthographyId: orthography.id,
    orthographyName: { und: 'Karang spelling' },
  });
  expect(result.project.languages?.object[0]?.orthographyId).toBeNull();
  await client.reopen(item.sessionId);
  expect(await client.getProjectOverview(item.sessionId)).toEqual(result);
});

it('creates only the configured project and language lists with the host identity and matching receipt digest', () => {
  const item = empty();
  const input = projectRequest(item.folder);
  const result = createConfiguredProject(item.db, input);
  expect(result.project).toMatchObject({ id: input.projectId, title: input.title });
  expect(result.metadataRevision).toBe(0);
  expect(result.objectLanguages.map((row) => row.languageId)).toEqual([
    'karang',
    result.workingLanguages[0]!.languageId,
  ]);
  expect(result.workingLanguages[0]?.languageId).not.toBe('english-draft');
  expect(count(item.db, 'manuscripts')).toBe(0);
  expect(readFileSync(join(item.folder, 'project.sqlite')).includes(Buffer.from(item.folder))).toBe(
    false,
  );
  expect(
    item.db.prepare('SELECT project_id,manuscript_id,digest,result_json FROM edit_receipts').get(),
  ).toEqual({
    project_id: input.projectId,
    manuscript_id: null,
    digest: configuredProjectDigest(input),
    result_json: JSON.stringify(result),
  });
  expect(
    JSON.stringify(item.db.prepare('SELECT result_json FROM edit_receipts').all()),
  ).not.toContain(item.folder);
  expect(() => createConfiguredProject(item.db, { ...input, title: { und: 'Café' } })).toThrow();
  expect(() =>
    createConfiguredProject(item.db, { ...input, title: { en: '  ', und: 'Café' } }),
  ).toThrow();
  expect(() =>
    createConfiguredProject(item.db, {
      ...input,
      objectLanguages: [...input.objectLanguages].reverse(),
    }),
  ).toThrow('operation id conflict');
  expect(() => createConfiguredProject(item.db, { ...input, title: { und: 'Changed' } })).toThrow(
    'operation id conflict',
  );
  expect(() =>
    createConfiguredProject(item.db, { ...input, authorizedTarget: `${item.folder}-other` }),
  ).toThrow('operation id conflict');
  expect(() => createConfiguredProject(item.db, { ...input, projectId: 'other-project' })).toThrow(
    'operation id conflict',
  );
  expect(
    createConfiguredProject(item.db, Object.fromEntries(Object.entries(input).reverse())),
  ).toEqual(result);
  expect(() => createConfiguredProject(item.db, { ...input, operationId: 'another' })).toThrow(
    'already initialized',
  );
  item.project.close();
  projects.splice(projects.indexOf(item.project), 1);
  const reopened = openProject(item.folder);
  projects.push(reopened);
  expect(getProjectIdentity(reopened.db)).toEqual(result.project);
  expect(createConfiguredProject(reopened.db, input)).toEqual(result);
  expect(count(reopened.db, 'languages')).toBe(2);
  reopened.db
    .prepare('UPDATE project SET title_json=?,metadata_revision=metadata_revision+1')
    .run(JSON.stringify({ und: 'Later name' }));
  expect(createConfiguredProject(reopened.db, input)).toEqual(result);
  expect(getProjectIdentity(reopened.db)?.title).toEqual({ und: 'Later name' });
  expect(reopened.db.prepare('SELECT metadata_revision FROM project').get()).toEqual({
    metadata_revision: 1,
  });
});

it('rolls back identity, inline catalog, both lists and receipt together after a late failure', () => {
  const item = empty();
  const input = projectRequest(item.folder);
  item.db.exec(
    "CREATE TRIGGER fail_creation BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'late receipt failure'); END;",
  );
  expect(() => createConfiguredProject(item.db, input)).toThrow('late receipt failure');
  for (const table of [
    'project',
    'languages',
    'language_display_names',
    'language_catalog_history',
    'project_languages',
    'edit_receipts',
  ])
    expect(count(item.db, table)).toBe(0);
  item.db.exec('DROP TRIGGER fail_creation');
  expect(createConfiguredProject(item.db, input).project.id).toBe(input.projectId);
});

it('requires nonempty names and both roles, rejects duplicate or unresolved choices and keeps an empty staging DB', () => {
  const item = empty();
  const input = projectRequest(item.folder);
  for (const patch of [
    { title: {} },
    { title: { und: ' ' } },
    { objectLanguages: [] },
    { workingLanguages: [] },
    { objectLanguages: [{ languageId: 'karang' }, { languageId: 'karang' }] },
    { workingLanguages: [{ languageId: 'missing' }] },
    {
      newLanguages: [
        ...input.newLanguages,
        { draftId: 'unused', definition: { name: { und: 'Unused' }, sourceType: 'user-custom' } },
      ],
    },
    { newLanguages: [input.newLanguages[0], input.newLanguages[0]] },
    { projectId: '' },
    { authorizedTarget: '' },
    { unexpected: true },
  ]) {
    expect(() => createConfiguredProject(item.db, { ...input, ...patch })).toThrow();
    expect(count(item.db, 'project')).toBe(0);
    expect(count(item.db, 'languages')).toBe(0);
  }
});

it('creates text manuscripts through the registered operation, without a layer or invented segments', async () => {
  const item = openConfigured();
  const api = createDesktopClient({
    desktopCall: async (id, method, args) => callDesktopSession(id, method, args),
  });
  const input = manuscriptRequest(item);
  const result = await api.createConfiguredManuscript(item.sessionId, input, 'text-create');
  expect(result.mode).toBe('text');
  expect(result.manuscript).toMatchObject({ title: { und: ' Text ' }, assetId: null });
  expect(result).not.toHaveProperty('layer');
  expect(result.metadataRevision).toBe(0);
  expect(count(item.db, 'layers')).toBe(0);
  expect(count(item.db, 'units')).toBe(0);
  expect(listManuscripts(item.db)).toEqual([
    expect.objectContaining({ id: result.manuscript.id, textOrigin: true }),
  ]);
  expect(await api.createConfiguredManuscript(item.sessionId, input, 'text-create')).toEqual(
    result,
  );
  expect(() =>
    callDesktopSession(item.sessionId, 'manuscripts.createConfigured', {
      ...input,
      operationId: 'text-create',
      title: { und: 'Other' },
    }),
  ).toThrow('operation id conflict');
  resetDesktopSessions();
  const again = openDesktopSession(item.folder, [item.folder]);
  expect(await api.createConfiguredManuscript(again.sessionId, input, 'text-create')).toEqual(
    result,
  );
  expect(listManuscripts(requireDesktopSession(again.sessionId).db)[0]?.textOrigin).toBe(true);
});

it('recovers a lost response through inspection without registering the inline language or creating the manuscript twice', async () => {
  const item = openConfigured();
  let lose = true;
  const api = createDesktopClient({
    desktopCall: async (id, method, args) => {
      const result = callDesktopSession(id, method, args);
      if (method === 'manuscripts.createConfigured' && lose) {
        lose = false;
        throw new Error('lost reply');
      }
      return result;
    },
  });
  const project = callDesktopSession(item.sessionId, 'project.metadata.get', {
    id: item.created.project.id,
  }) as import('./metadataSnapshot').MetadataSnapshot;
  callDesktopSession(item.sessionId, 'project.metadata.update', {
    id: item.created.project.id,
    expectedRevision: project.revision,
    operationId: 'register-local-new',
    patch: {
      title: project.title.und,
      objectLanguages: [
        ...project.objectLanguages,
        { languageId: 'local-new', orthographyId: null },
      ],
      workingLanguages: project.workingLanguages,
      newLanguages: [
        {
          draftId: 'local-new',
          definition: { name: { und: 'New' }, sourceType: 'user-custom', glottocode: 'newl1234' },
        },
      ],
    },
  });
  const known = new Set(item.created.objectLanguages.map((row) => row.languageId));
  const localNew = (
    callDesktopSession(item.sessionId, 'project.metadata.get', {
      id: item.created.project.id,
    }) as import('./metadataSnapshot').MetadataSnapshot
  ).objectLanguages.find((row) => !known.has(row.languageId));
  const input = {
    ...manuscriptRequest(item),
    objectLanguages: [{ languageId: localNew!.languageId, orthographyId: null }],
    newLanguages: [],
  };
  const result = await api.createConfiguredManuscript(item.sessionId, input, 'lost-response');
  expect(result.objectLanguages[0]?.languageId).toBe(localNew!.languageId);
  expect(result).not.toHaveProperty('layer');
  expect(count(item.db, 'languages')).toBe(3);
  expect(count(item.db, 'manuscripts')).toBe(1);
  expect(count(item.db, 'language_catalog_history')).toBe(3);
});

it('reuses a registered recording without copying it and rolls back all rows for a missing recording', () => {
  const item = openConfigured();
  const body = Buffer.from('existing recording');
  writeFileSync(join(item.folder, 'recording.wav'), body);
  item.db
    .prepare(
      'INSERT INTO media (id,relpath,sha256,filename,duration,created_at) VALUES (?,?,?,?,?,?)',
    )
    .run(
      'recording',
      'recording.wav',
      createHash('sha256').update(body).digest('hex'),
      'recording.wav',
      1,
      't',
    );
  registerMediaAsset(item.db, 'recording', 'recording.wav');
  const assetId = (
    item.db.prepare("SELECT id FROM project_assets WHERE media_id='recording'").get() as {
      id: string;
    }
  ).id;
  const input = {
    ...manuscriptRequest(item),
    mode: 'recording',
    assetId,
    operationId: 'recording-create',
  };
  const result = callDesktopSession(
    item.sessionId,
    'manuscripts.createConfigured',
    input,
  ) as ConfiguredManuscriptResult;
  expect(result.mode).toBe('recording');
  expect(result.manuscript.mediaId).toBe('recording');
  expect(listManuscripts(item.db)[0]?.textOrigin).toBeUndefined();
  expect(count(item.db, 'media')).toBe(1);
  expect(readFileSync(join(item.folder, 'recording.wav'))).toEqual(body);
  expect(() =>
    callDesktopSession(item.sessionId, 'manuscripts.createConfigured', {
      ...input,
      operationId: 'missing',
      assetId: 'missing',
      objectLanguages: [{ languageId: 'new-failure' }],
      newLanguages: [
        {
          draftId: 'new-failure',
          definition: { name: { und: 'Fail' }, sourceType: 'user-custom' },
        },
      ],
    }),
  ).toThrow('transcription asset is unavailable');
  expect(count(item.db, 'languages')).toBe(2);
  expect(count(item.db, 'manuscripts')).toBe(1);
  expect(count(item.db, 'layers')).toBe(0);
});

it('validates orthography ownership per role and keeps the manuscript copy independent of the project', () => {
  const item = openConfigured();
  const first = createOrthography(item.db, {
    languageId: 'karang',
    name: { und: 'First' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  });
  const second = createOrthography(item.db, {
    languageId: 'karang',
    name: { und: 'Second' },
    scriptTag: 'Latn',
    sourceType: 'user-custom',
  });
  const input = {
    ...manuscriptRequest(item),
    objectLanguages: [{ languageId: 'karang', orthographyId: first.id }],
    workingLanguages: [{ languageId: 'karang', orthographyId: second.id }],
    operationId: 'orthographies',
  };
  const result = callDesktopSession(
    item.sessionId,
    'manuscripts.createConfigured',
    input,
  ) as ConfiguredManuscriptResult;
  expect(
    item.db.prepare("SELECT orthography_id FROM manuscript_languages WHERE role='object'").get(),
  ).toEqual({ orthography_id: first.id });
  expect(result.workingLanguages[0]?.orthographyId).toBe(second.id);
  expect(
    item.db
      .prepare(
        "SELECT orthography_id FROM project_languages WHERE role='object' AND language_id='karang'",
      )
      .get(),
  ).toEqual({ orthography_id: null });
  expect(() =>
    callDesktopSession(item.sessionId, 'manuscripts.createConfigured', {
      ...input,
      operationId: 'wrong-orthography',
      workingLanguages: [
        { languageId: item.created.workingLanguages[0]!.languageId, orthographyId: first.id },
      ],
    }),
  ).toThrow('orthography language does not match');
  expect(count(item.db, 'manuscripts')).toBe(1);
});

it('rolls back new catalog and manuscript rows when receipt persistence fails', () => {
  const item = openConfigured();
  const input = {
    ...manuscriptRequest(item),
    objectLanguages: [{ languageId: 'karang', orthographyId: null }],
    newLanguages: [],
    operationId: 'failure',
  };
  item.db.exec(
    `CREATE TRIGGER fail_write BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'write failed'); END;`,
  );
  expect(() => callDesktopSession(item.sessionId, 'manuscripts.createConfigured', input)).toThrow(
    'write failed',
  );
  expect(count(item.db, 'manuscripts')).toBe(0);
  expect(count(item.db, 'manuscript_languages')).toBe(0);
  expect(count(item.db, 'layers')).toBe(0);
  expect(count(item.db, 'languages')).toBe(2);
  expect(count(item.db, 'edit_receipts')).toBe(1);
});

it('rejects invalid default/mode/name/missing operation id and does not leak a draft into the project', () => {
  const item = openConfigured();
  const input = manuscriptRequest(item);
  for (const patch of [
    { defaultLanguageId: 'missing' },
    { mode: 'text', mediaId: 'recording' },
    { mode: 'recording', assetId: null },
    { layerName: {} },
    { title: {} },
    { objectLanguages: [] },
    { workingLanguages: [] },
    { unexpected: true },
    { encodingVersion: 2 },
  ])
    expect(() =>
      callDesktopSession(item.sessionId, 'manuscripts.createConfigured', {
        ...input,
        operationId: 'bad',
        ...patch,
      }),
    ).toThrow();
  expect(() => callDesktopSession(item.sessionId, 'manuscripts.createConfigured', input)).toThrow(
    'operation id is required',
  );
  expect(count(item.db, 'manuscripts')).toBe(0);
  expect(count(item.db, 'layers')).toBe(0);
});

it('creates independent same-code language nodes for distinct project drafts', () => {
  const item = openConfigured();
  const input = {
    ...manuscriptRequest(item),
    objectLanguages: [
      { languageId: 'a', orthographyId: null },
      { languageId: 'b', orthographyId: null },
    ],
    newLanguages: ['a', 'b'].map((draftId) => ({
      draftId,
      definition: { name: { und: 'English' }, sourceType: 'built-in-reviewed', iso6393: 'eng' },
    })),
    operationId: 'duplicate-resolution',
  };
  const project = empty();
  const created = createConfiguredProject(project.db, {
    ...projectRequest(project.folder),
    objectLanguages: input.objectLanguages,
    workingLanguages: [input.objectLanguages[0]!],
    newLanguages: input.newLanguages,
  });
  expect(new Set(created.objectLanguages.map((m) => m.languageId)).size).toBe(2);
  expect(created.objectLanguages[0]?.languageId).toBe(created.workingLanguages[0]?.languageId);
  expect(count(project.db, 'languages')).toBe(2);
});

it('keeps same-name code-less registrations distinct through manuscript and layer creation', () => {
  const item = openConfigured();
  const project = callDesktopSession(item.sessionId, 'project.metadata.get', {
    id: item.created.project.id,
  }) as import('./metadataSnapshot').MetadataSnapshot;
  callDesktopSession(item.sessionId, 'project.metadata.update', {
    id: item.created.project.id,
    expectedRevision: project.revision,
    operationId: 'register-xy',
    patch: {
      title: project.title.und,
      objectLanguages: [
        ...project.objectLanguages,
        ...['x', 'y'].map((languageId) => ({ languageId, orthographyId: null })),
      ],
      workingLanguages: project.workingLanguages,
      newLanguages: ['x', 'y'].map((draftId) => ({
        draftId,
        definition: { name: { und: 'Same name' }, sourceType: 'user-custom' },
      })),
    },
  });
  const input = {
    ...manuscriptRequest(item),
    objectLanguages: ['x', 'y'].map((languageId) => ({ languageId, orthographyId: null })),
    newLanguages: [],
    operationId: 'distinct-identities',
  };
  const result = callDesktopSession(
    item.sessionId,
    'manuscripts.createConfigured',
    input,
  ) as ConfiguredManuscriptResult;
  expect(result.objectLanguages.map((row) => row.languageId)).toEqual(['x', 'y']);
  expect(count(item.db, 'layers')).toBe(0);
  expect(count(item.db, 'languages')).toBe(4);
});

it('rejects non-JSON custom values before hashing rather than colliding with omitted fields', () => {
  const item = empty();
  const input = projectRequest(item.folder);
  const cycle: Record<string, unknown> = {};
  cycle.self = cycle;
  for (const value of [
    undefined,
    Number.NaN,
    Number.POSITIVE_INFINITY,
    new Date(),
    [undefined],
    cycle,
  ])
    expect(() => configuredProjectDigest({ ...input, fieldValues: { value } })).toThrow(
      'creation field values must be JSON',
    );
  expect(count(item.db, 'project')).toBe(0);
});

it('registers selected orthography drafts atomically and preserves empty-list encoding-v1 digests', () => {
  const item = empty();
  const input = projectRequest(item.folder);
  expect(configuredProjectDigest({ ...input, newOrthographies: [] })).toBe(
    configuredProjectDigest(input),
  );
  const configured = {
    ...input,
    objectLanguages: [{ languageId: 'karang', orthographyId: 'spelling' }],
    newOrthographies: [
      {
        draftId: 'spelling',
        definition: {
          languageId: 'karang',
          name: { und: 'Karang spelling' },
          scriptTag: 'Latn',
          sourceType: 'user-custom',
        },
      },
    ],
  };
  const withFields = {
    ...configured,
    newOrthographies: configured.newOrthographies.map((row) => ({
      ...row,
      definition: { ...row.definition, fields: { direction: 'rtl', notes: 'Field notes' } },
    })),
  };
  expect(configuredProjectDigest(withFields)).not.toBe(configuredProjectDigest(configured));
  const result = createConfiguredProject(item.db, withFields);
  const id = result.objectLanguages[0]!.orthographyId;
  expect(id).not.toBe('spelling');
  expect(
    item.db.prepare('SELECT language_id,name_json FROM orthographies WHERE id=?').get(id),
  ).toEqual({ language_id: 'karang', name_json: JSON.stringify({ und: 'Karang spelling' }) });
  expect(
    item.db.prepare('SELECT direction,notes_json FROM orthographies WHERE id=?').get(id),
  ).toEqual({ direction: 'rtl', notes_json: JSON.stringify({ und: 'Field notes' }) });
  expect(createConfiguredProject(item.db, withFields)).toEqual(result);
  expect(item.db.prepare('SELECT COUNT(*) AS n FROM orthographies').get()).toEqual({ n: 1 });
});
it('rolls back all creation rows when a new orthography belongs to another selected language', () => {
  const item = empty();
  const input = projectRequest(item.folder);
  expect(() =>
    createConfiguredProject(item.db, {
      ...input,
      objectLanguages: [{ languageId: 'karang', orthographyId: 'spelling' }],
      newOrthographies: [
        {
          draftId: 'spelling',
          definition: {
            languageId: 'english-draft',
            name: { und: 'Spelling' },
            scriptTag: 'Latn',
            sourceType: 'user-custom',
          },
        },
      ],
    }),
  ).toThrow('orthography language does not match');
  for (const table of [
    'project',
    'languages',
    'orthographies',
    'project_languages',
    'edit_receipts',
  ])
    expect(count(item.db, table)).toBe(0);
});

it('still accepts and validates legacy starting-layer payloads without creating a layer with its own orthography and rejects defaults outside that subset', () => {
  const item = openConfigured();
  const input = {
    ...manuscriptRequest(item),
    operationId: 'subset',
    layerName: { und: 'Transcription' },
    defaultLanguageId: 'karang',
    layerFieldValues: {},
    layerLanguages: [{ languageId: 'karang', orthographyId: 'spelling' }],
    newOrthographies: [
      {
        draftId: 'spelling',
        definition: {
          languageId: 'karang',
          name: { und: 'Layer spelling' },
          scriptTag: 'Latn',
          sourceType: 'user-custom',
        },
      },
    ],
  };
  const created = callDesktopSession(
    item.sessionId,
    'manuscripts.createConfigured',
    input,
  ) as ConfiguredManuscriptResult;
  expect(count(item.db, 'layers')).toBe(0);
  expect(item.db.prepare('SELECT language_id,name_json FROM orthographies').all()).toEqual([
    { language_id: 'karang', name_json: '{"und":"Layer spelling"}' },
  ]);
  expect(created.objectLanguages).toHaveLength(2);
  const before = count(item.db, 'manuscripts');
  expect(() =>
    callDesktopSession(item.sessionId, 'manuscripts.createConfigured', {
      ...input,
      operationId: 'outside',
      defaultLanguageId: item.created.objectLanguages[1]!.languageId,
    }),
  ).toThrow('layer language');
  expect(count(item.db, 'manuscripts')).toBe(before);
});

it('preserves role-specific language IDs through project creation, edit, undo, and reopen', () => {
  const item = empty();
  const request = projectRequest(item.folder);
  const created = createConfiguredProject(item.db, {
    ...request,
    objectLanguages: [request.objectLanguages[0], { languageId: 'english-draft' }],
    workingLanguages: [{ languageId: 'english-draft' }],
  });
  item.project.close();
  projects.splice(projects.indexOf(item.project), 1);
  const session = () => openDesktopSession(item.folder, [item.folder]).sessionId;
  let sessionId = session();
  const read = () =>
    callDesktopSession(sessionId, 'project.metadata.get', {
      id: created.project.id,
    }) as import('./metadataSnapshot').MetadataSnapshot;
  const before = read();
  callDesktopSession(sessionId, 'project.metadata.update', {
    id: created.project.id,
    expectedRevision: before.revision,
    operationId: 'remove-member',
    patch: {
      title: before.title.und,
      objectLanguages: [before.objectLanguages[0]],
      workingLanguages: before.workingLanguages,
      newLanguages: [],
    },
  });
  expect(read().objectLanguages).toHaveLength(1);
  const scopeId = `project/${created.project.id}`;
  const state = callDesktopSession(sessionId, 'history.state', { scopeId }) as {
    revision: number;
    undo: { frameId: string }[];
  };
  callDesktopSession(sessionId, 'history.undo', {
    scopeId,
    frameId: state.undo.at(-1)!.frameId,
    revisions: { [scopeId]: state.revision },
    operationId: 'undo-remove-member',
  });
  resetDesktopSessions();
  sessionId = session();
  expect(read().objectLanguages).toEqual(before.objectLanguages);
  expect(read().workingLanguages).toEqual(before.workingLanguages);
});

it('creates a local variety added from the object card under a working-only dialect and reopens', () => {
  const item = empty();
  const request = projectRequest(item.folder);
  const created = createConfiguredProject(item.db, {
    ...request,
    objectLanguages: [
      { languageId: 'karang' },
      { languageId: 'east' },
      { languageId: 'stoneford' },
    ],
    workingLanguages: [{ languageId: 'west' }],
    newLanguages: [
      request.newLanguages[0]!,
      {
        draftId: 'east',
        parentId: 'karang',
        varietyKind: 'dialect',
        definition: { name: { und: 'East' }, sourceType: 'user-custom' },
      },
      {
        draftId: 'west',
        parentId: 'karang',
        varietyKind: 'dialect',
        definition: { name: { und: 'West' }, sourceType: 'user-custom' },
      },
      {
        draftId: 'stoneford',
        parentId: 'west',
        varietyKind: 'vernacular',
        definition: { name: { und: 'Stoneford' }, sourceType: 'user-custom' },
      },
    ],
  });
  expect(created.objectLanguages.map((row) => row.languageId)).toEqual(['east', 'stoneford']);
  item.project.close();
  projects.splice(projects.indexOf(item.project), 1);
  const { sessionId } = openDesktopSession(item.folder, [item.folder]);
  expect(
    callDesktopSession(sessionId, 'project.metadata.get', { id: created.project.id }),
  ).toMatchObject({
    objectLanguages: [
      { languageId: 'east', orthographyId: null },
      { languageId: 'stoneford', orthographyId: null },
    ],
    workingLanguages: [{ languageId: 'west', orthographyId: null }],
  });
});

it('keeps the working role on a dialect after the object card adds a child on fresh creation', () => {
  const item = empty();
  const request = projectRequest(item.folder);
  const created = createConfiguredProject(item.db, {
    ...request,
    objectLanguages: [{ languageId: 'karang' }, { languageId: 'stoneford' }],
    workingLanguages: [{ languageId: 'west' }],
    newLanguages: [
      ...request.newLanguages.filter((row) => row.draftId === 'karang'),
      {
        draftId: 'west',
        parentId: 'karang',
        varietyKind: 'dialect',
        definition: { name: { und: 'West' }, sourceType: 'user-custom' },
      },
      {
        draftId: 'stoneford',
        parentId: 'west',
        varietyKind: 'vernacular',
        definition: { name: { und: 'Stoneford' }, sourceType: 'user-custom' },
      },
    ],
  });
  item.project.close();
  projects.splice(projects.indexOf(item.project), 1);
  const { sessionId } = openDesktopSession(item.folder, [item.folder]);
  expect(
    callDesktopSession(sessionId, 'project.metadata.get', { id: created.project.id }),
  ).toMatchObject({
    objectLanguages: [{ languageId: 'stoneford', orthographyId: null }],
    workingLanguages: [{ languageId: 'west', orthographyId: null }],
  });
});

it('creates a project after a leftover dialect loses its object role and reopens', () => {
  const karang: CreationCatalogLanguage = {
    draftId: 'karang',
    label: 'Karang',
    english: 'Karang',
    iso6393: null,
    orthographies: [],
    definition: { name: { und: 'Karang' }, sourceType: 'user-custom' },
  };
  const river: CreationCatalogLanguage = {
    draftId: 'river',
    label: 'River',
    english: 'River',
    iso6393: null,
    orthographies: [],
    definition: { name: { und: 'River' }, sourceType: 'user-custom' },
  };
  const drafted = appendCreationVariety(
    {
      lists: {
        object: [
          { language: karang, orthographyId: null },
          { language: river, orthographyId: null },
        ],
        working: [{ language: karang, orthographyId: null }],
      },
      varieties: {},
    },
    [karang, river],
    'karang',
    { draftId: 'east', name: 'East' },
    'object',
  );
  const withoutKarangObject = replaceCreationRole(drafted, 'object', [
    { language: river, orthographyId: null },
  ]);
  const item = empty();
  const created = createConfiguredProject(item.db, {
    operationId: 'project-create-leftover-dialect',
    projectId: 'host-project-id',
    authorizedTarget: item.folder,
    ...creationFields('Field', withoutKarangObject.lists, withoutKarangObject.varieties),
  });
  expect(created.objectLanguages.map((row) => row.languageId)).toEqual(['river']);
  expect(created.workingLanguages.map((row) => row.languageId)).toEqual(['karang']);
  item.project.close();
  projects.splice(projects.indexOf(item.project), 1);
  resetDesktopSessions();
  const { sessionId } = openDesktopSession(item.folder, [item.folder]);
  expect(
    callDesktopSession(sessionId, 'project.metadata.get', { id: created.project.id }),
  ).toMatchObject({
    objectLanguages: [{ languageId: 'river', orthographyId: null }],
    workingLanguages: [{ languageId: 'karang', orthographyId: null }],
  });
  expect(callDesktopSession(sessionId, 'catalog.getLanguage', { id: 'east' })).toBeNull();
  expect(callDesktopSession(sessionId, 'catalog.getLanguage', { id: 'karang' })).toMatchObject({
    id: 'karang',
  });
});
