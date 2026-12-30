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
}, 30000);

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
