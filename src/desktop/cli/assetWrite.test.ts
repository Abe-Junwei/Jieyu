import Ajv from 'ajv';
import { it, expect, vi } from 'vitest';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { image } from '../../db/desktop/historyCoverage.assets';
import {
  openDesktopSession,
  closeDesktopSession,
  requireDesktopSession,
} from '../../db/desktop/projectSession';
import { getProjectAsset } from '../../db/desktop/projectAssets';
import { receiptOf } from '../../db/desktop/editReceipts';
import { assetContentFile } from '../../db/desktop/projectAssetContent';
import { directTextState } from '../../db/desktop/manuscriptDirectText';
import { runCli } from './runCli';
const link = 'assets.link',
  patch = 'assets.patch';
async function setup() {
  const f = fixture(),
    assetId = await image(f),
    projectId = f.call<{ id: string }>('project.get').id;
  const userData = tempFolder('asset-cli-'),
    file = join(userData, 'input.json');
  const run = (code: number, ...args: string[]) => {
    const result = runCli([...args, '--json'], {
      userData,
      logs: userData,
      systemLocale: 'en-US',
      version: '1',
    });
    expect(result.exitCode, result.stdout).toBe(code);
    expect(result.stdout).not.toContain(f.folder);
    expect(result.stdout).not.toContain('test.png');
    return JSON.parse(result.stdout);
  };
  const call = (code: number, command: string, request: object, ...flags: string[]) => {
    writeFileSync(file, JSON.stringify({ projectId, assetId, ...request }));
    return run(code, command, f.folder, '--input', file, ...flags);
  };
  const initial = getProjectAsset(f.db, assetId).asset;
  f.call('assets.patch', {
    assetId,
    operationId: 'setup',
    assetExpectedRevision: initial.metadata_revision,
    assetExpectedGeneration: initial.lifecycle_generation,
    patch: { languages: [] },
  });
  const asset = getProjectAsset(f.db, assetId).asset;
  const state = () => readFileSync(join(f.folder, 'project.sqlite'), 'base64');
  const target = { kind: 'manuscript', id: f.a.scope.slice(11) };
  const base = { operationId: 'attach', target, assetExpectedRevision: asset.metadata_revision };
  const languages = [{ languageId: 'synthetic-fixture-language', orthographyId: null }];
  const edit = {
    operationId: 'language',
    assetExpectedGeneration: asset.lifecycle_generation,
    assetExpectedRevision: asset.metadata_revision,
    patch: { languages },
  };
  return { f, assetId, projectId, base, edit, run, call, state };
}
it('attaches a verified file and changes only its languages across desktop reopens', async () => {
  const { f, assetId, projectId, base, edit, run, call, state } = await setup();
  call(3, link, base);
  closeDesktopSession(f.sessionId);
  const write = (method: string, request: object, id: string) => {
    const spec = run(0, 'schema', id).capability;
    const ajv = new Ajv();
    expect(ajv.compile(spec.inputSchema)({ assetId, projectId, ...request })).toBe(true);
    const valid = ajv.compile(spec.outputSchema);
    const initial = state();
    const preview = call(0, method, request);
    expect(valid(preview)).toBe(true);
    call(2, method, request, '--confirm', preview.confirmation + '0');
    expect(state()).toBe(initial);
    const result = call(0, method, request, '--confirm', preview.confirmation);
    expect(valid(result)).toBe(true);
    expect(result).toMatchObject({ status: 'committed', assetId, undo: 'none' });
    const saved = state();
    expect(call(0, method, request, '--verify')).toEqual(result);
    expect(call(0, method, request, '--confirm', preview.confirmation)).toEqual(result);
    expect(state()).toBe(saved);
  };
  const old = call(0, patch, edit);
  write(link, base, 'cli.assetLink');
  call(2, patch, edit, '--confirm', old.confirmation);
  call(2, patch, edit);
  const next = { ...edit, assetExpectedRevision: edit.assetExpectedRevision + 1 };
  call(2, link, {
    ...base,
    operationId: 'duplicate',
    assetExpectedRevision: next.assetExpectedRevision,
  });
  write(patch, next, 'cli.assetLanguages');
  expect(call(6, patch, { ...next, patch: { languages: [] } }, '--verify').status).toBe('conflict');
  expect(run(0, 'assets.get', f.folder, '--asset', assetId).items[0].languages).toEqual(
    edit.patch.languages,
  );
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  try {
    const db = requireDesktopSession(sessionId).db;
    const row = getProjectAsset(db, assetId);
    expect(row.languages).toEqual(edit.patch.languages);
    expect(row.links).toMatchObject([{ manuscript_id: base.target.id }]);
    expect(row.asset.metadata_revision).toBe(base.assetExpectedRevision + 2);
    expect(receiptOf(db, 'attach')?.kind).toBe(link);
    expect(receiptOf(db, 'language')?.kind).toBe(patch);
  } finally {
    closeDesktopSession(sessionId);
  }
});
it('rejects unsupported targets, language sets and sensitive assets without changes', async () => {
  const { f, assetId, base, edit, call, state } = await setup();
  closeDesktopSession(f.sessionId);
  const initial = state();
  call(2, link, { ...base, target: { kind: 'lexeme', id: 'word' } });
  call(2, link, { ...base, target: { kind: 'manuscript', id: 'missing' } });
  call(2, patch, { ...edit, patch: { sharingAllowed: true } });
  call(2, patch, { ...edit, assetExpectedGeneration: 99 });
  for (const languages of [
    [...edit.patch.languages, ...edit.patch.languages],
    [{ languageId: 'missing', orthographyId: null }],
    [{ languageId: 'synthetic-fixture-language', orthographyId: 'wrong' }],
  ])
    call(2, patch, { ...edit, patch: { languages } });
  expect(state()).toBe(initial);
  f.reopen();
  f.db
    .prepare("INSERT INTO asset_sensitivity(asset_id,category) VALUES(?,'identity')")
    .run(assetId);
  closeDesktopSession(f.sessionId);
  const sensitive = state();
  call(2, link, base);
  call(2, patch, edit);
  expect(state()).toBe(sensitive);
});
it('rolls back all edits and revisions if the asset receipt fails', async () => {
  const { f, assetId, base, edit, call, state } = await setup();
  const material = roster(f);
  closeDesktopSession(f.sessionId);
  for (const [method, input] of [
    [link, base],
    [patch, edit],
    [patch, { ...edit, patch: { displayName: 'Renamed', capturePeriod: { startTime: '09:30' } } }],
    [patch, { ...edit, patch: { material } }],
  ] as const) {
    const initial = state();
    const { confirmation } = call(0, method, input);
    const stringify = JSON.stringify;
    let interrupted = false;
    const fault = vi.spyOn(JSON, 'stringify').mockImplementation((value) => {
      if (
        value?.asset?.id === assetId &&
        value.asset.metadata_revision > base.assetExpectedRevision
      ) {
        interrupted = true;
        throw Error('synthetic receipt fault');
      }
      return stringify(value);
    });
    try {
      call(1, method, input, '--confirm', confirmation);
    } finally {
      fault.mockRestore();
    }
    expect(interrupted).toBe(true);
    expect(state()).toBe(initial);
    expect(call(0, method, input, '--verify').status).toBe('not-submitted');
  }
});

it('rejects an attachment to direct text without resetting cloud permission', async () => {
  const { f, base, call, state } = await setup();
  const roles = [{ languageId: 'synthetic-fixture-language', orthographyId: null }];
  const { id } = f.call<{ manuscript: { id: string } }>('manuscripts.createConfigured', {
    mode: 'text',
    assetId: null,
    objectLanguages: roles,
    workingLanguages: roles,
    newLanguages: [],
    fieldValues: {},
    title: { und: 'Direct' },
    operationId: 'direct',
  }).manuscript;
  f.db.prepare("UPDATE manuscripts SET cloud_processing='allow' WHERE id=?").run(id);
  closeDesktopSession(f.sessionId);
  const initial = state();
  call(2, link, { ...base, target: { kind: 'manuscript', id } });
  expect(state()).toBe(initial);
  f.reopen();
  try {
    expect(directTextState(f.db, id)).toMatchObject({ direct: 1, cloud: 'allow', source: null });
    expect(receiptOf(f.db, base.operationId)).toBeFalsy();
  } finally {
    closeDesktopSession(f.sessionId);
  }
});
it('rejects a changed file after preview without recording an attachment', async () => {
  const { f, assetId, base, call, state } = await setup();
  const path = join(f.folder, assetContentFile(f.db, assetId).relpath);
  closeDesktopSession(f.sessionId);
  const initial = state();
  const { confirmation } = call(0, link, base);
  writeFileSync(path, 'changed synthetic image');
  expect(call(1, link, base, '--confirm', confirmation)).toMatchObject({
    error: 'failed',
    recovery: 'verifySameRequest',
  });
  expect(state()).toBe(initial);
  expect(call(0, link, base, '--verify').status).toBe('not-submitted');
});
function roster(f: ReturnType<typeof fixture>) {
  const input = { operationId: 'speaker', name: 'Private name' };
  const { id: personId } = f.call<{ id: string }>('speakers.create', input);
  return {
    people: [{ personId, roles: ['translator'] }],
    genres: [],
    keywords: [],
    termRevisions: { translator: 0 },
  };
}
it('edits a shared file and its roster without exposing private fields across desktop reopens', async () => {
  const { f, assetId, projectId, edit, run, call, state } = await setup();
  const material = roster(f);
  for (const scope of [f.a.scope, f.b.scope]) {
    f.call('assets.link', {
      assetId,
      operationId: scope,
      target: { kind: 'manuscript', id: scope.slice(11) },
      assetExpectedRevision: getProjectAsset(f.db, assetId).asset.metadata_revision,
    });
  }
  const assetExpectedRevision = getProjectAsset(f.db, assetId).asset.metadata_revision;
  closeDesktopSession(f.sessionId);
  const { inputSchema, outputSchema } = run(0, 'schema', 'cli.assetLanguages').capability;
  const ajv = new Ajv(),
    input = ajv.compile(inputSchema),
    output = ajv.compile(outputSchema);
  function write(request: object) {
    const initial = state();
    expect(input({ assetId, projectId, ...request })).toBe(true);
    const preview = call(0, patch, request);
    expect(output(preview)).toBe(true);
    expect(preview).toMatchObject({ changed: true, linkCount: 2 });
    expect(JSON.stringify(preview)).not.toMatch(/Private name|Private description/);
    expect(JSON.stringify(preview)).not.toContain(material.people[0]!.personId);
    expect(state()).toBe(initial);
    const result = call(0, patch, request, '--confirm', preview.confirmation);
    expect(result).toMatchObject({ status: 'committed', assetId });
    const saved = state();
    expect(call(0, patch, request, '--verify')).toEqual(result);
    expect(call(0, patch, request, '--confirm', preview.confirmation)).toEqual(result);
    expect(state()).toBe(saved);
    f.reopen();
    try {
      return getProjectAsset(f.db, assetId);
    } finally {
      closeDesktopSession(f.sessionId);
    }
  }
  const shared = {
    displayName: 'Shared.PNG',
    description: 'Private description',
    capturePeriod: { startTime: '09:30' },
  };
  const prior = { ...edit, assetExpectedRevision, operationId: 'members', patch: { material } };
  const invalid = { ...material, termRevisions: { translator: '0' } };
  expect(input({ ...prior, assetId, projectId, patch: { material: invalid } })).toBe(false);
  const { confirmation } = call(0, patch, prior);
  const first = write({ ...prior, operationId: 'basic', patch: shared });
  expect(first.asset.display_name).toBe('Shared.png');
  expect(first.asset.description).toBe(shared.description);
  expect(first.capture?.capturePeriod?.start.time).toBe('09:30');
  expect(first.links).toHaveLength(2);
  call(2, patch, prior, '--confirm', confirmation);
  const next = { ...prior, assetExpectedRevision: first.asset.metadata_revision };
  const initial = state();
  for (const value of [
    { sharingAllowed: 1 },
    { licenseText: 'ok' },
    { accessText: 'ok' },
    { coordinates: null },
    { displayName: '/tmp/private' },
    { description: '/tmp/private' },
    { capturePeriod: { startTime: '25:00' } },
    { material: { ...material, newPeople: [] } },
    { material: { ...material, termRevisions: { translator: 1 } } },
    { material: { ...material, people: [...material.people, ...material.people] } },
    { material: { ...material, people: [{ personId: 'missing', roles: ['translator'] }] } },
  ])
    call(2, patch, { ...next, patch: value });
  expect(state()).toBe(initial);
  const second = write(next);
  expect(second.relations?.people).toEqual(material.people);
  expect(second.asset.sharing_allowed).toBe(first.asset.sharing_allowed);
  expect(second.capture).toEqual(first.capture);
  expect(second.links).toEqual(first.links);
  const stored = run(0, 'assets.get', f.folder, '--asset', assetId).items[0];
  expect(stored.relations.people).toEqual(material.people);
});

it('rejects withdrawn people before adding them to a roster', async () => {
  const { f, edit, call, state } = await setup();
  const material = roster(f);
  f.call('speakers.patch', {
    id: material.people[0]!.personId,
    operationId: 'withdraw',
    consentStatus: { expectedRevision: 0, value: 'withdrawn' },
  });
  closeDesktopSession(f.sessionId);
  const initial = state();
  call(2, patch, { ...edit, patch: { material } });
  expect(state()).toBe(initial);
});

it('rejects restricted roster replacements and desktop receipts', async () => {
  const { f, assetId, edit, call, state } = await setup();
  const material = roster(f);
  const request = { ...edit, patch: { material } };
  f.call('assets.patch', {
    ...edit,
    assetId,
    patch: { material: { ...material, newTerms: [], newPeople: [] } },
  });
  f.call('speakers.patch', {
    id: material.people[0]!.personId,
    operationId: 'protect',
    accessRights: { expectedRevision: 0, value: 'restricted' },
  });
  const assetExpectedRevision = getProjectAsset(f.db, assetId).asset.metadata_revision;
  closeDesktopSession(f.sessionId);
  const initial = state();
  expect(call(6, patch, request, '--verify').status).toBe('conflict');
  call(2, patch, {
    ...edit,
    operationId: 'remove',
    assetExpectedRevision,
    patch: { material: { ...material, people: [] } },
  });
  expect(state()).toBe(initial);
});
