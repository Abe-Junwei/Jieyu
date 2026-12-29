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
it('rolls back both edits and revision if the asset receipt fails', async () => {
  const { f, assetId, base, edit, call, state } = await setup();
  closeDesktopSession(f.sessionId);
  for (const [method, input] of [
    [link, base],
    [patch, edit],
  ] as const) {
    const initial = state();
    const { confirmation } = call(0, method, input);
    const stringify = JSON.stringify;
    let interrupted = false;
    const fault = vi.spyOn(JSON, 'stringify').mockImplementation((value) => {
      if (
        value?.asset?.id === assetId &&
        value.asset.metadata_revision === base.assetExpectedRevision + 1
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
