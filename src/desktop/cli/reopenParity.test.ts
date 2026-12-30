import { it, expect } from 'vitest';
import { setScopedUnitCertainty } from '../../pages/desktopTranscriptionCertainty';
import { fixture } from '../../db/desktop/historyCoverage.fixture';
import { openDesktopSession, closeDesktopSession } from '../../db/desktop/projectSession';
import { callDesktopSession } from '../../db/desktop/desktopCall';
import { cpSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { withCli } from '../../test/desktopCliProcess';
import { layers } from '../../db/desktop/historyCoverage.layerQueries';
import { savePointMove } from '../../pages/desktopTranscriptionPointOps';
import { createDesktopClient, type DesktopBridge } from '../../db/desktop/client';
it('replays the desktop certainty controller request on a closed copy and compares reopened projects', async () => {
  const f = fixture();
  const projectId = f.call<{ id: string }>('project.get').id;
  const manuscriptId = f.a.scope.slice(11);
  const { id, layerId, textLayerId } = f.a.unit;
  closeDesktopSession(f.sessionId);

  // Copy only after closing SQLite, before either writer starts.

  const requests: unknown[] = [];
  const read = (folder: string) => {
    const { sessionId } = openDesktopSession(folder, [folder]);
    try {
      return [id, f.b.unit.id].map((unitId) => {
        const { selfCertainty, text } = callDesktopSession(sessionId, 'units.get', {
          id: unitId,
        }) as { selfCertainty: string | null; text: string };
        return { selfCertainty, text };
      });
    } finally {
      closeDesktopSession(sessionId);
    }
  };
  await withCli(async (root, invoke) => {
    const copy = join(root, 'copy');
    cpSync(f.folder, copy, { recursive: true });
    const { sessionId } = openDesktopSession(f.folder, [f.folder]);
    try {
      const scope = {
        sessionId,
        manuscriptId,
        locale: 'en-US' as const,
        refresh: async () => {},
        desktopCall: async (owner: string, method: string, args: unknown) => {
          if (method === 'units.setCertainty') requests.push(structuredClone(args));
          return callDesktopSession(owner, method, args);
        },
      };
      await setScopedUnitCertainty(
        () => scope,
        sessionId,
        manuscriptId,
        () => {
          throw Error('desktop rejected certainty');
        },
        [id],
        textLayerId,
        'uncertain',
      );
    } finally {
      closeDesktopSession(sessionId);
    }
    expect(requests).toEqual([
      { operationId: expect.any(String), unitIds: [id], textLayerId, value: 'uncertain' },
    ]);
    const file = join(root, 'request.json');
    writeFileSync(file, JSON.stringify({ projectId, layerId, ...(requests[0] as object) }));
    const run = (...flags: string[]) => {
      const result = invoke(['units.setCertainty', copy, '--input', file, '--json', ...flags]);
      expect(result.status, result.stdout).toBe(0);
      return JSON.parse(result.stdout);
    };
    const preview = run();
    expect(preview.changes).toMatchObject([{ unitId: id, before: null, after: 'uncertain' }]);
    expect(run('--confirm', preview.confirmation).status).toBe('committed');
    expect(run('--verify').unitIds).toEqual([id]);
    const expected = [
      { selfCertainty: 'uncertain', text: 'A' },
      { selfCertainty: null, text: 'B' },
    ];
    expect(read(f.folder)).toEqual(expected);
    expect(read(copy)).toEqual(expected);
  });
}, 60000);

it('replays desktop host and point changes, checks the reopened link, marker and ordered layer list', async () => {
  const { f, manuscriptId, layerId } = layers();
  const projectId = f.call<{ id: string }>('project.get').id;
  const create = (key: string, contentType: string) =>
    f.call<{ id: string }>('layers.create', {
      manuscriptId,
      key,
      name: { und: key },
      tierType: 'time-aligned',
      contentType,
    }).id;
  const host = create('other', 'transcription');
  const pointLayer = create('markers', 'point');
  const marker = f.call<{ id: string }>('points.create', {
    layerId: pointLayer,
    timeMs: 100,
    label: 'clap',
  }).id;
  closeDesktopSession(f.sessionId);
  await withCli(async (root, invoke) => {
    const copy = join(root, 'copy');
    cpSync(f.folder, copy, { recursive: true });
    const requests: { command: string; input: object }[] = [];
    const bridge: DesktopBridge = {
      desktopCall: async (session, command, args) => {
        if (command === 'layers.setHosts' || command === 'points.move')
          requests.push({ command, input: structuredClone(args as object) });
        return callDesktopSession(session, command, args);
      },
    };
    const desktop = createDesktopClient(bridge);
    const { sessionId } = openDesktopSession(f.folder, [f.folder]);
    try {
      await desktop.setLayerHosts(sessionId, {
        layerId,
        hostLayerIds: [host],
        preferredHostLayerId: host,
        linkType: 'literal',
        append: false,
      });
      await savePointMove({
        sessionId,
        desktopCall: bridge.desktopCall,
        pointId: marker,
        timeMs: 500,
        durationSec: 2,
      });
    } finally {
      closeDesktopSession(sessionId);
    }
    expect(requests.map((x) => x.command)).toEqual(['layers.setHosts', 'points.move']);
    const run = (command: string, ...flags: string[]) => {
      const result = invoke([command, copy, ...flags, '--json']);
      expect(result.status, result.stdout).toBe(0);
      return JSON.parse(result.stdout);
    };
    for (const { command, input } of requests) {
      const file = join(root, 'request.json');
      writeFileSync(file, JSON.stringify({ projectId, ...input }));
      const preview = run(command, '--input', file);
      expect(preview.status).toBe('preview');
      const result = run(command, '--input', file, '--confirm', preview.confirmation);
      expect(result.status).toBe('committed');
      expect(run(command, '--input', file, '--verify')).toEqual(result);
    }
    const ids = run('layers.list', '--manuscript', manuscriptId).items.map(
      (item: { id: string }) => item.id,
    );
    expect(ids).toHaveLength(4);
    for (const folder of [f.folder, copy]) {
      const reopened = openDesktopSession(folder, [folder]).sessionId;
      try {
        expect(await desktop.getPoint(reopened, marker)).toMatchObject({
          timeMs: 500,
          label: 'clap',
        });
        expect(
          (await desktop.listLayerLinks(reopened, manuscriptId)).filter(
            (l) => l.layerId === layerId,
          ),
        ).toMatchObject([{ hostLayerId: host, linkType: 'literal', isPreferred: true }]);
        expect((await desktop.listLayers(reopened, manuscriptId)).map((layer) => layer.id)).toEqual(
          ids,
        );
      } finally {
        closeDesktopSession(reopened);
      }
    }
  });
}, 60000);

it('reopens single and batch flags, legacy detach, root order, point creation and label edits', async () => {
  const f = fixture();
  const projectId = f.call<{ id: string }>('project.get').id;
  const manuscriptId = f.a.scope.slice(11);
  const { id, layerId } = f.a.unit;
  const batch = [1000, 1500].map(
    (startMs) =>
      f.call<{ id: string }>('units.create', {
        layerId,
        startMs,
        endMs: startMs + 500,
        text: 'batch',
      }).id,
  );
  const create = (key: string, contentType: string) =>
    f.call<{ id: string }>('layers.create', {
      manuscriptId,
      key,
      name: { und: key },
      tierType: 'time-aligned',
      contentType,
    }).id;
  const legacy = create('legacy', 'transcription');
  const points = create('points', 'point');
  const marker = f.call<{ id: string }>('points.create', {
    layerId: points,
    timeMs: 100,
    label: 'old',
  }).id;
  // Only legacy links on root layers can be detached.
  f.db
    .prepare(
      "INSERT INTO layer_links(id,manuscript_id,layer_id,host_layer_id,link_type,is_preferred,sort_order,created_at) VALUES ('legacy',?,?,?,'direct',1,3,?)",
    )
    .run(manuscriptId, legacy, layerId, new Date().toISOString());
  closeDesktopSession(f.sessionId);
  await withCli(async (root, invoke) => {
    const copy = join(root, 'copy');
    cpSync(f.folder, copy, { recursive: true });
    const requests: { command: string; input: object }[] = [];
    const desktop = createDesktopClient({
      desktopCall: async (session, command, args) => {
        requests.push({ command, input: structuredClone(args as object) });
        return callDesktopSession(session, command, args);
      },
    });
    const { sessionId } = openDesktopSession(f.folder, [f.folder]);
    try {
      await desktop.setUnitSkipProcessing(sessionId, { unitId: id, skip: true });
      await desktop.setManyUnitSkipProcessing(sessionId, { unitIds: batch, skip: true });
      await desktop.clearLayerHosts(sessionId, { layerId: legacy, sortOrder: 0 });
      await desktop.placeLayer(sessionId, { layerId: points, beforeId: layerId });
      await desktop.createPoint(sessionId, { layerId: points, timeMs: 800, label: '第二' });
      await desktop.updatePointLabel(sessionId, { id: marker, label: '第一' });
    } finally {
      closeDesktopSession(sessionId);
    }
    expect(requests.map((r) => r.command)).toEqual([
      'units.setSkipProcessing',
      'units.setManySkipProcessing',
      'layers.clearHosts',
      'layers.place',
      'points.create',
      'points.updateLabel',
    ]);
    for (const { command, input } of requests) {
      const file = join(root, 'request.json');
      writeFileSync(
        file,
        JSON.stringify({
          projectId,
          ...(command.startsWith('units.') ? { layerId } : {}),
          ...input,
        }),
      );
      const run = (...flags: string[]) => {
        const result = invoke([command, copy, '--input', file, '--json', ...flags]);
        expect(result.status, command + result.stdout).toBe(0);
        return JSON.parse(result.stdout);
      };
      const preview = run();
      expect(preview.status).toBe('preview');
      const result = run('--confirm', preview.confirmation);
      expect(result.status).toBe('committed');
      expect(run('--verify')).toEqual(result);
    }
    for (const folder of [f.folder, copy]) {
      const session = openDesktopSession(folder, [folder]).sessionId;
      try {
        for (const target of [id, ...batch])
          expect(await desktop.getUnit(session, target)).toMatchObject({ skipProcessing: true });
        expect(await desktop.getUnit(session, f.b.unit.id)).toMatchObject({
          skipProcessing: false,
        });
        expect(await desktop.listLayerLinks(session, manuscriptId)).toEqual([]);
        expect((await desktop.listLayers(session, manuscriptId)).map((l) => l.id)).toEqual([
          legacy,
          points,
          layerId,
        ]);
        expect(await desktop.listPoints(session, { layerId: points })).toMatchObject([
          { id: marker, timeMs: 100, label: '第一' },
          { timeMs: 800, label: '第二' },
        ]);
      } finally {
        closeDesktopSession(session);
      }
    }
  });
}, 120000);
