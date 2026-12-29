import Ajv from 'ajv';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import { layers } from '../../db/desktop/historyCoverage.layerQueries';
import { tempFolder } from '../../db/desktop/historyCoverage.fixture';
import { closeDesktopSession } from '../../db/desktop/projectSession';
import { listLayers, listLayerLinks } from '../../db/desktop/layers';
import { receiptOf } from '../../db/desktop/editReceipts';
import { runCli } from './runCli';

const set = 'layers.setHosts',
  clear = 'layers.clearHosts',
  place = 'layers.place';
function setup() {
  const { f, manuscriptId, id: host, layerId } = layers();
  const projectId = f.call<{ id: string }>('project.get').id;
  const create = (key: string, translation = false) =>
    f.call<{ id: string }>('layers.create', {
      manuscriptId,
      key,
      name: { und: key },
      tierType: translation ? 'symbolic-association' : 'time-aligned',
      contentType: translation ? 'translation' : 'transcription',
      ...(translation ? { hosts: [{ hostLayerId: host }] } : {}),
    }).id;
  const other = create('other'),
    legacy = create('legacy'),
    sibling = create('sibling', true);
  f.db
    .prepare(
      "INSERT INTO layer_links(id,manuscript_id,layer_id,host_layer_id,link_type,is_preferred,sort_order,created_at) VALUES ('legacy',?,?,?,'direct',1,3,?)",
    )
    .run(manuscriptId, legacy, host, new Date().toISOString());
  const userData = tempFolder('cli-hosts-'),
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
    return JSON.parse(result.stdout);
  };
  const state = () => readFileSync(join(f.folder, 'project.sqlite'), 'base64');
  const call = (code: number, method: string, request: object, ...flags: string[]) => {
    writeFileSync(file, JSON.stringify({ projectId, ...request }));
    return run(code, method, f.folder, '--input', file, ...flags);
  };
  const replace = {
    operationId: 'set',
    layerId,
    hostLayerIds: [other],
    preferredHostLayerId: other,
    linkType: 'literal',
  };
  const unlink = { operationId: 'clear', layerId: legacy, sortOrder: 0 };
  const reorder = { operationId: 'place', layerId: other, beforeId: host };
  const close = () => closeDesktopSession(f.sessionId);
  return {
    f,
    host,
    other,
    legacy,
    layerId,
    sibling,
    manuscriptId,
    projectId,
    call,
    run,
    state,
    replace,
    unlink,
    reorder,
    close,
  };
}
it('previews, writes and verifies links, child order, legacy detach and root order across desktop reopens', () => {
  const {
    f,
    host,
    other,
    legacy,
    layerId,
    sibling,
    manuscriptId,
    projectId,
    call,
    run,
    state,
    replace,
    unlink,
    reorder,
    close,
  } = setup();
  call(3, place, reorder);
  close();
  function write<T extends { operationId: string; layerId: string }>(
    method: string,
    request: T,
    schema: string,
  ) {
    const spec = run(0, 'schema', schema).capability;
    const ajv = new Ajv();
    expect(ajv.compile(spec.inputSchema)({ projectId, ...request })).toBe(true);
    const valid = ajv.compile(spec.outputSchema);
    const initial = state();
    const preview = call(0, method, request);
    expect(valid(preview)).toBe(true);
    expect(preview.manuscriptId).toBe(manuscriptId);
    call(2, method, request, '--confirm', preview.confirmation + '0');
    expect(state()).toBe(initial);
    const result = call(0, method, request, '--confirm', preview.confirmation);
    expect(valid(result)).toBe(true);
    expect(result).toMatchObject({ status: 'committed', layerId: request.layerId, undo: 'none' });
    const saved = state();
    expect(call(0, method, request, '--verify')).toEqual(result);
    expect(call(0, method, request, '--confirm', preview.confirmation)).toEqual(result);
    expect(state()).toBe(saved);
    f.reopen();
    try {
      expect(receiptOf(f.db, request.operationId)?.kind).toBe(method);
      const links = listLayerLinks(f.db, manuscriptId);
      const roots = listLayers(f.db, manuscriptId)
        .filter((l) => !links.some((link) => link.layerId === l.id))
        .map((l) => l.id);
      return { preview, links, roots };
    } finally {
      close();
    }
  }
  const stale = call(0, set, replace);
  const child = write(
    place,
    { ...reorder, operationId: 'child', layerId: sibling, hostLayerId: host, beforeId: layerId },
    'cli.layerPlace',
  );
  expect(child.preview.after).toEqual([sibling, layerId, legacy]);
  expect(child.links.find((l) => l.layerId === sibling)?.sortOrder).toBe(0);
  call(2, set, replace, '--confirm', stale.confirmation);
  const moved = write(set, replace, 'cli.layerSetHosts');
  expect(moved.preview.before[0].hostLayerId).toBe(host);
  expect(moved.links.filter((l) => l.layerId === layerId)).toMatchObject([
    { hostLayerId: other, isPreferred: true, linkType: 'literal' },
  ]);
  const detached = write(clear, unlink, 'cli.layerClearHosts');
  expect(detached.links.some((l) => l.layerId === legacy)).toBe(false);
  expect(detached.roots).toEqual(detached.preview.after);
  expect(detached.roots[0]).toBe(legacy);
  const root = write(place, reorder, 'cli.layerPlace');
  expect(root.roots).toEqual([legacy, other, host]);
  expect(root.roots).toEqual(root.preview.after);
  expect(call(6, place, { ...reorder, beforeId: legacy }, '--verify').status).toBe('conflict');
});
it('rejects foreign, duplicate and invalid targets and preserves texts and drafts', () => {
  const { f, host, other, sibling, layerId, replace, reorder, unlink, state, call, close } =
    setup();
  const unitId = f.a.unit.id;
  f.call('units.updateText', { unitId, textLayerId: layerId, text: 'Saved' });
  f.call('units.putTextDraft', { unitId, textLayerId: sibling, rawInput: 'Draft', baseBody: '' });
  close();
  const initial = state();
  const foreign = f.b.unit.layerId;
  for (const input of [
    replace,
    { ...replace, layerId: sibling },
    { ...replace, hostLayerIds: [foreign], preferredHostLayerId: foreign },
    { ...replace, hostLayerIds: [host, host], preferredHostLayerId: host },
    { ...replace, projectId: 'wrong' },
    { ...replace, layerId: other },
    { ...replace, append: 'true' },
  ])
    call(2, set, input);
  for (const input of [
    { ...unlink, layerId },
    { ...unlink, layerId: host },
    { ...unlink, sortOrder: 99 },
    { ...unlink, sortOrder: -1 },
  ])
    call(2, clear, input);
  for (const input of [
    { ...reorder, beforeId: foreign },
    { ...reorder, beforeId: other },
    { ...reorder, hostLayerId: host },
    { ...reorder, layerId },
    { ...reorder, beforeId: sibling },
  ])
    call(2, place, input);
  expect(state()).toBe(initial);
  f.reopen();
  try {
    expect(listLayerLinks(f.db, f.a.scope.slice(11)).every((l) => l.hostLayerId === host)).toBe(
      true,
    );
    expect(receiptOf(f.db, replace.operationId)).toBeUndefined();
  } finally {
    close();
  }
});
it('verifies desktop host edits and preserves unselected links on multi-host child placement', () => {
  const { f, host, other, sibling, layerId, replace, call, manuscriptId, close } = setup();
  const multi = { ...replace, hostLayerIds: [host, other], preferredHostLayerId: host };
  f.call(set, multi);
  close();
  expect(call(0, set, multi, '--verify')).toMatchObject({ status: 'committed', layerId });
  const move = { operationId: 'reorder-child', layerId, hostLayerId: host };
  const preview = call(0, place, move);
  expect(preview.after[0]).toBe(sibling);
  call(0, place, move, '--confirm', preview.confirmation);
  f.reopen();
  try {
    const links = listLayerLinks(f.db, manuscriptId).filter((l) => l.layerId === layerId);
    expect(links).toHaveLength(2);
    expect(links.find((l) => l.hostLayerId === other)).toMatchObject({
      isPreferred: false,
      linkType: 'literal',
    });
  } finally {
    close();
  }
});
it('rolls back hosts and ordering with each failed receipt', () => {
  const { replace, unlink, reorder, state, call, close } = setup();
  close();
  for (const [method, input] of [
    [set, replace],
    [clear, unlink],
    [place, reorder],
  ] as const) {
    const initial = state();
    const { confirmation } = call(0, method, input);
    const stringify = JSON.stringify;
    let interrupted = false;
    const fault = vi.spyOn(JSON, 'stringify').mockImplementation((value) => {
      if (
        Array.isArray(value)
          ? value[0]?.layerId === input.layerId && value[0]?.sortOrder !== undefined
          : value?.layerId === input.layerId && Object.keys(value).length === 1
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
