import Ajv from 'ajv';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession } from '../../db/desktop/projectSession';
import { ensureProjectLanguage } from '../../db/desktop/catalog';
import { createDefinition } from '../../db/desktop/customFields';
import { readLayerLanguageMembers } from '../../db/desktop/layerMetadata';
import { receiptOf } from '../../db/desktop/editReceipts';
import { listLayers, listLayerLinks } from '../../db/desktop/layers';
import { runCli } from './runCli';

const method = 'layers.create';
function setup() {
  const f = fixture(),
    projectId = f.call<{ id: string }>('project.get').id;
  const userData = tempFolder('layer-create-'),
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
    expect(result.stdout).not.toContain('PRIVATE');
    return JSON.parse(result.stdout);
  };
  const call = (code: number, request: object, ...args: string[]) => {
    writeFileSync(file, JSON.stringify({ projectId, ...request }));
    return run(code, method, f.folder, '--input', file, ...args);
  };
  const state = () => readFileSync(join(f.folder, 'project.sqlite'), 'base64');
  const manuscriptId = f.a.scope.slice(11),
    languageId = 'synthetic-fixture-language';
  const base = {
    manuscriptId,
    key: 'tx-new',
    name: { und: 'New' },
    operationId: 'layer-create',
    tierType: 'time-aligned',
    contentType: 'transcription',
    languageId,
  };
  const body = {
    ...base,
    key: 'tl-new',
    operationId: 'translation',
    tierType: 'symbolic-association',
    contentType: 'translation',
    hosts: [{ hostLayerId: f.a.unit.layerId, preferred: true }],
  };
  return { f, base, body, run, call, state, projectId };
}
it('creates four desktop layer kinds and reads back their language and host choices across reopens', () => {
  const { f, base, body, run, call, state, projectId } = setup();
  call(3, base);
  closeDesktopSession(f.sessionId);
  const { inputSchema, outputSchema, receipt } = run(0, 'schema', 'cli.layerCreate').capability;
  expect(receipt).toBe('layerCreate');
  const ajv = new Ajv(),
    valid = ajv.compile(inputSchema),
    accepts = ajv.compile(outputSchema);
  const write = (request: object) => {
    expect(valid({ projectId, ...request })).toBe(true);
    const initial = state();
    const preview = call(0, request);
    expect(accepts(preview), JSON.stringify(accepts.errors)).toBe(true);
    call(2, request, '--confirm', preview.confirmation + '0');
    expect(state()).toBe(initial);
    const result = call(0, request, '--confirm', preview.confirmation);
    expect(accepts(result)).toBe(true);
    expect(result).toMatchObject({ status: 'committed', projectId, undo: 'none' });
    const saved = state();
    expect(call(0, request, '--verify')).toEqual(result);
    expect(call(0, request, '--confirm', preview.confirmation)).toEqual(result);
    expect(state()).toBe(saved);
    return result.layerId as string;
  };
  const tx = write(base);
  const tl = write({ ...body, hosts: [...body.hosts, { hostLayerId: tx, linkType: 'literal' }] });
  const spelling = write({
    ...body,
    operationId: 'spelling',
    key: 'parallel',
    contentType: 'transcription',
  });
  const point = write({
    ...base,
    operationId: 'point',
    key: 'pt',
    contentType: 'point',
    languageId: null,
  });
  const all = run(0, 'layers.list', f.folder, '--manuscript', base.manuscriptId);
  expect(all.items.map((l: { id: string }) => l.id)).toEqual([
    f.a.unit.layerId,
    tx,
    tl,
    spelling,
    point,
  ]);
  f.reopen();
  try {
    const layers = listLayers(f.db, base.manuscriptId);
    expect(layers.map((l) => l.id)).toEqual([f.a.unit.layerId, tx, tl, spelling, point]);
    for (const id of [tx, tl, spelling])
      expect(readLayerLanguageMembers(f.db, id)).toEqual([
        { languageId: base.languageId, orthographyId: null },
      ]);
    expect(readLayerLanguageMembers(f.db, point)).toEqual([]);
    expect(listLayerLinks(f.db, base.manuscriptId)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          layerId: tl,
          hostLayerId: tx,
          isPreferred: false,
          linkType: 'literal',
        }),
        expect.objectContaining({ layerId: tl, hostLayerId: f.a.unit.layerId, isPreferred: true }),
        expect.objectContaining({
          layerId: spelling,
          hostLayerId: f.a.unit.layerId,
          isPreferred: true,
        }),
      ]),
    );
    expect(receiptOf(f.db, base.operationId)?.kind).toBe('layerCreate');
  } finally {
    closeDesktopSession(f.sessionId);
  }
});
it('refuses cross-manuscript and invalid layer definitions, stale approval and duplicate keys', () => {
  const { f, base, body, call, state } = setup();
  closeDesktopSession(f.sessionId);
  const initial = state();
  for (const patch of [
    { name: { und: '/tmp/PRIVATE' } },
    { key: 'tx' },
    { name: {} },
    { projectId: 'wrong' },
    { manuscriptId: 'missing' },
    { tierType: 'unknown' },
    { contentType: 'translation' },
    { contentType: 'point' },
    { languageId: 'missing' },
    { languages: [] },
    { sortOrder: 999 },
    { parentId: f.b.unit.layerId },
    { hosts: body.hosts },
    { ...body, hosts: [] },
    { ...body, hosts: [{ hostLayerId: f.b.unit.layerId }] },
    { ...body, hosts: [...body.hosts, ...body.hosts] },
  ])
    call(2, { ...base, ...patch });
  expect(state()).toBe(initial);
  const preview = call(0, base);
  const another = call(0, body);
  call(0, body, '--confirm', another.confirmation);
  const saved = state();
  call(2, base, '--confirm', preview.confirmation);
  call(2, { ...body, operationId: 'new' });
  expect(call(6, { ...body, key: 'another' }, '--verify').status).toBe('conflict');
  expect(state()).toBe(saved);
});
it('checks required layer fields and keeps their content out of previews', () => {
  const { f, base, call } = setup();
  const field = createDefinition(f.db, {
    targetType: 'layer',
    name: { und: 'Origin' },
    fieldType: 'text',
    required: true,
  });
  closeDesktopSession(f.sessionId);
  call(2, base);
  call(2, { ...base, fieldValues: { [field.id]: 42 } });
  const request = { ...base, fieldValues: { [field.id]: 'PRIVATE' } };
  const preview = call(0, request);
  expect(preview.fieldIds).toEqual([field.id]);
  const { layerId } = call(0, request, '--confirm', preview.confirmation);
  f.reopen();
  try {
    expect(
      f.db
        .prepare(
          "SELECT value_json FROM custom_field_values WHERE target_type='layer' AND target_id=? AND definition_id=?",
        )
        .get(layerId, field.id),
    ).toEqual({ value_json: '"PRIVATE"' });
  } finally {
    closeDesktopSession(f.sessionId);
  }
});
it('rolls back the layer, membership, links and receipt on result failure', () => {
  const { f, body, call, state } = setup();
  closeDesktopSession(f.sessionId);
  const initial = state(),
    { confirmation } = call(0, body);
  const stringify = JSON.stringify;
  let interrupted = false;
  const fault = vi.spyOn(JSON, 'stringify').mockImplementation((value) => {
    if (
      value?.key === body.key &&
      typeof value.id === 'string' &&
      value.manuscriptId === body.manuscriptId
    ) {
      interrupted = true;
      throw Error('synthetic receipt failure');
    }
    return stringify(value);
  });
  try {
    call(1, body, '--confirm', confirmation);
  } finally {
    fault.mockRestore();
  }
  expect(interrupted).toBe(true);
  expect(state()).toBe(initial);
  expect(call(0, body, '--verify').status).toBe('not-submitted');
  f.reopen();
  try {
    expect(listLayers(f.db, body.manuscriptId)).toHaveLength(1);
    expect(listLayerLinks(f.db, body.manuscriptId)).toEqual([]);
    expect(receiptOf(f.db, body.operationId)).toBeUndefined();
  } finally {
    closeDesktopSession(f.sessionId);
  }
});

it('verifies a desktop creation receipt and restricts translations to the manuscript working role', () => {
  const { f, base, body, call, projectId, state } = setup();
  const { id: languageId } = ensureProjectLanguage(f.db, {
    id: 'working-only',
    name: { und: 'Working' },
    sourceType: 'user-custom',
  });
  f.db
    .prepare(
      "INSERT INTO project_languages(project_id,role,language_id,sort_order) VALUES(?,'working',?,1)",
    )
    .run(projectId, languageId);
  f.db
    .prepare(
      "UPDATE manuscript_languages SET language_id=? WHERE manuscript_id=? AND role='working'",
    )
    .run(languageId, base.manuscriptId);
  const desktop = {
    ...base,
    sortOrder: 1,
    languages: [{ languageId: base.languageId, orthographyId: null }],
  };
  const { id: layerId } = f.call<{ id: string }>(method, desktop);
  closeDesktopSession(f.sessionId);
  const initial = state();
  expect(call(0, desktop, '--verify')).toMatchObject({ status: 'committed', layerId });
  call(2, body);
  call(2, { ...base, languageId, key: 'tx-other', operationId: 'tx-other' });
  const request = { ...body, languageId };
  const { confirmation, languages } = call(0, request);
  expect(languages).toEqual([{ languageId, orthographyId: null }]);
  expect(state()).toBe(initial);
  const result = call(0, request, '--confirm', confirmation);
  f.reopen();
  try {
    expect(readLayerLanguageMembers(f.db, result.layerId)).toEqual(languages);
  } finally {
    closeDesktopSession(f.sessionId);
  }
});
