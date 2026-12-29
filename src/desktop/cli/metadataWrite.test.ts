import Ajv from 'ajv';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { fixture, tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession, openDesktopSession } from '../../db/desktop/projectSession';
import { callDesktopSession } from '../../db/desktop/desktopCall';
import type { LayerMetadataView } from '../../db/desktop/layerMetadata';
import type { MetadataSnapshot } from '../../db/desktop/metadataSnapshot';
import { receiptOf } from '../../db/desktop/editReceipts';
import { withReadOnlyProject } from '../../db/desktop/readOnlyProject';
import { runCli } from './runCli';

const project = 'project.metadata.update';
const manuscript = 'manuscripts.metadata.update';
const layer = 'layers.metadata.update';
function setup() {
  const f = fixture(),
    projectId = f.call<{ id: string }>('project.get').id,
    manuscriptId = f.a.scope.slice(11),
    layerId = f.a.unit.layerId;
  const userData = tempFolder('metadata-cli-');
  const file = join(userData, 'request.json');
  const run = (code: number, ...args: string[]) => {
    const result = runCli([...args, '--json'], {
      userData,
      logs: userData,
      systemLocale: 'en-US',
      version: '1',
    });
    expect(result.exitCode, result.stdout.slice(0, 140)).toBe(code);
    expect(result.stderr).toBe('');
    expect(result.stdout).not.toContain(f.folder);
    expect(result.stdout).not.toMatch(
      /private-sentinel|participantLabel|fieldValues|availableLayers|languageUseLocations/,
    );
    return JSON.parse(result.stdout);
  };
  const call = (code: number, command: string, payload: object, ...args: string[]) => {
    writeFileSync(file, JSON.stringify({ projectId, ...payload }));
    return run(code, command, f.folder, '--input', file, ...args);
  };
  const state = () => readFileSync(join(f.folder, 'project.sqlite'), 'base64');
  const p = f.call<MetadataSnapshot>('project.metadata.get', { id: projectId });
  const m = f.call<MetadataSnapshot>('manuscripts.metadata.get', { id: manuscriptId });
  const { baseline } = f.call<LayerMetadataView>('layers.metadata.get', { id: layerId });
  const l = f.call<LayerMetadataView>(layer, {
    id: layerId,
    baseline,
    operationId: 'person',
    patch: { participantLabel: 'private-sentinel' },
  });
  const a = {
    id: projectId,
    operationId: 'project',
    expectedRevision: p.revision,
    patch: { title: 'New project', description: 'P' },
  };
  const b = {
    id: manuscriptId,
    operationId: 'manuscript',
    expectedRevision: m.revision,
    expectedGeneration: m.lifecycleGeneration,
    patch: { title: 'Document', description: 'M' },
  };
  const c = {
    id: layerId,
    operationId: 'layer',
    editRevision: l.baseline,
    patch: { dataCategory: 'Texts', delimiter: '-' },
  };
  return { f, projectId, manuscriptId, layerId, run, call, state, p, m, l, a, b, c };
}

it('discovers, previews and verifies basic metadata updates with a desktop reopen', () => {
  const { f, projectId, manuscriptId, layerId, run, call, state, p, m, l, a, b, c } = setup();
  const catalog = run(0, 'capabilities').capabilities;
  const ajv = new Ajv();
  const write = (command: string, request: typeof a | typeof b | typeof c) => {
    const entry = catalog.find((item: { command: string }) => item.command === command);
    expect(entry).toMatchObject({ effect: 'projectWrite', entry: 'cli' });
    const spec = run(0, 'schema', entry.id).capability;
    const accepts = ajv.compile(spec.inputSchema);
    const emits = ajv.compile(spec.outputSchema);
    expect(accepts(spec.examples.valid)).toBe(true);
    expect(accepts({ projectId, ...request })).toBe(true);
    expect(accepts({ projectId, ...request, patch: {} })).toBe(false);
    const initial = state();
    expect(call(0, command, request, '--verify').status).toBe('not-submitted');
    const preview = call(0, command, request);
    expect(preview).toMatchObject({
      metadataId: request.id,
      status: 'preview',
      after: request.patch,
      changed: true,
    });
    expect(emits(preview), JSON.stringify(emits.errors)).toBe(true);
    call(2, command, { ...request, operationId: 'changed' }, '--confirm', preview.confirmation);
    expect(state()).toBe(initial);
    const result = call(0, command, request, '--confirm', preview.confirmation);
    expect(result).toMatchObject({ status: 'committed', metadataId: request.id, undo: 'none' });
    expect(emits(result), JSON.stringify(emits.errors)).toBe(true);
    const saved = state();
    expect(call(0, command, request, '--verify')).toEqual(result);
    expect(call(0, command, request, '--confirm', preview.confirmation)).toEqual(result);
    expect(state()).toBe(saved);
    return result;
  };
  call(3, project, a);
  closeDesktopSession(f.sessionId);
  const layerRead = () =>
    run(0, 'layers.metadata.get', f.folder, '--manuscript', manuscriptId, '--layer', layerId)
      .items[0];
  expect(layerRead().editRevision).toBe(l.baseline);
  const first = write(project, a);
  call(2, layer, c);
  const next = { ...c, editRevision: layerRead().editRevision };
  write(layer, next);
  write(manuscript, b);
  call(2, layer, { ...next, operationId: 'stale' });
  expect(call(6, project, { ...a, patch: { description: 'other' } }, '--verify').status).toBe(
    'conflict',
  );
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  try {
    const read = (method: string, id: string) => callDesktopSession(sessionId, method, { id });
    expect(read('project.metadata.get', projectId)).toEqual({
      ...p,
      title: { und: a.patch.title },
      description: 'P',
      revision: p.revision + 1,
    });
    expect(read('manuscripts.metadata.get', manuscriptId)).toEqual({
      ...m,
      title: { und: b.patch.title },
      description: 'M',
      revision: m.revision + 1,
    });
    expect(read('layers.metadata.get', layerId)).toMatchObject({
      metadata: { ...c.patch, participantLabel: 'private-sentinel' },
      members: l.members,
      hosts: l.hosts,
    });
  } finally {
    closeDesktopSession(sessionId);
  }
  expect(call(0, project, a, '--verify')).toEqual(first);
});

it('denies cross-target, stale, private, language, roster and structural edits before writing', () => {
  const { f, call, state, a, b, c } = setup();
  closeDesktopSession(f.sessionId);
  const initial = state();
  for (const extra of [
    { expectedRevision: a.expectedRevision + 1 },
    { id: b.id },
    { projectId: b.id },
    { patch: {} },
    { patch: { title: '/tmp/private-sentinel' } },
    { patch: { description: 'file:///private-sentinel' } },
    { patch: { removeLanguages: [] } },
    { patch: { objectLanguages: [] } },
    { patch: { languageDisplays: [] } },
    { patch: { fieldValues: {} } },
  ])
    call(2, project, { ...a, ...extra });
  for (const extra of [
    { expectedGeneration: 99 },
    { expectedRevision: 99 },
    { patch: { material: {} } },
    { patch: { workingLanguages: [] } },
    { patch: { title: 'B' } },
  ])
    call(2, manuscript, { ...b, ...extra });
  for (const patch of [
    { participantLabel: 'private-sentinel' },
    { languageId: 'x' },
    { parentId: null },
    { hosts: [] },
    { isDefault: true },
    { delimiter: 'file:///private-sentinel' },
  ])
    call(2, layer, { ...c, patch });
  expect(state()).toBe(initial);
});

it('rolls back a metadata update when writing its receipt fails', () => {
  const { f, call, state, a } = setup();
  closeDesktopSession(f.sessionId);
  const initial = state();
  const { confirmation } = call(0, project, a);
  let interrupted = false;
  const stringify = JSON.stringify;
  const fault = vi.spyOn(JSON, 'stringify').mockImplementation((value) => {
    if (
      value?.kind === 'project' &&
      value.id === a.id &&
      value.revision === a.expectedRevision + 1
    ) {
      interrupted = true;
      throw Error('synthetic receipt fault');
    }
    return stringify(value);
  });
  try {
    call(1, project, a, '--confirm', confirmation);
  } finally {
    fault.mockRestore();
  }
  expect(interrupted).toBe(true);
  expect(state()).toBe(initial);
  withReadOnlyProject(f.folder, (db) => {
    expect(receiptOf(db, a.operationId)).toBeUndefined();
  });
});

it('preserves the title on a description edit and leaves revisions unchanged on a no-op', () => {
  const { f, a, b, p, call, run } = setup();
  closeDesktopSession(f.sessionId);
  const noop = { ...a, operationId: 'noop', patch: { description: p.description } };
  const preview = call(0, project, noop);
  expect(preview.changed).toBe(false);
  call(0, project, noop, '--confirm', preview.confirmation);
  const edit = { ...a, patch: { description: 'More notes' } };
  const old = call(0, project, edit);
  call(0, manuscript, b, '--confirm', call(0, manuscript, b).confirmation);
  call(2, project, edit, '--confirm', old.confirmation);
  expect(run(0, 'project.metadata.get', f.folder).items[0].revision).toBe(p.revision);
  call(0, project, edit, '--confirm', call(0, project, edit).confirmation);
  const { sessionId } = openDesktopSession(f.folder, [f.folder]);
  try {
    expect(callDesktopSession(sessionId, 'project.metadata.get', { id: a.id })).toEqual({
      ...p,
      revision: p.revision + 1,
      description: 'More notes',
    });
  } finally {
    closeDesktopSession(sessionId);
  }
});
