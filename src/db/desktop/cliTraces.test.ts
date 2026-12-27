import { expect, it } from 'vitest';
import { recoverProjectTranscriptions } from '../../desktop/projectTranscription';
import { createDesktopClient } from './client';
import { callDesktopSessionWithVerifiedFiles } from './desktopCall';
import { image } from './historyCoverage.assets';
import { fixture } from './historyCoverage.fixture';
import { start } from './historyCoverage.runReads';

// Exercise the production client and main-process dispatcher in process.
// Record method and input shape only. Do not collect payloads or project paths.
function trace() {
  const calls: { method: string; fields: string[] }[] = [];
  const client = createDesktopClient({
    desktopCall: async (sessionId, method, input) => {
      calls.push({ method, fields: Object.keys(input ?? {}).sort() });
      return callDesktopSessionWithVerifiedFiles(sessionId, method, input);
    },
  });
  return { client, calls };
}

it.each(['undo', 'redo'] as const)(
  'drops a %s frame via global history without changing text state',
  async (direction) => {
    const f = fixture();
    const { client, calls } = trace();
    const scopeId = f.a.scope;
    f.call('units.setSkipProcessing', f.input);
    if (direction === 'redo') f.call('history.undo', f.request(scopeId, 'undo', 'prepare'));
    const { epoch } = await client.readHistorySummary(f.sessionId, scopeId);
    const { frameId, revisions } = f.request(scopeId, direction, 'probe');
    await client.dropHistory(f.sessionId, { scopeId, direction, epoch, frameId, revisions });
    expect(calls.map((c) => c.method)).toEqual(['history.readSummary', 'history.drop']);
    expect(calls[1]?.fields).toEqual(['direction', 'epoch', 'frameId', 'revisions', 'scopeId']);
    expect(f.state(scopeId)[direction].some((frame) => frame.frameId === frameId)).toBe(false);
    f.reopen();
    expect(f.call('units.get', { id: f.a.unit.id })).toMatchObject({
      skipProcessing: direction === 'undo',
    });
  },
);

it('recycles an asset through asset-specific preview and delete, preserving recording identity', async () => {
  const f = fixture();
  const { client, calls } = trace();
  const assetId = await image(f);
  const { snapshot, canDelete } = await client.previewAssetDeletion(f.sessionId, assetId);
  expect(canDelete).toBe(true);
  const saved = await client.deleteProjectAsset(f.sessionId, {
    assetId,
    assetExpectedGeneration: snapshot.asset.lifecycle_generation,
    assetExpectedRevision: snapshot.asset.metadata_revision,
  });
  expect(calls.map((c) => c.method)).toEqual(['assets.previewDelete', 'assets.delete']);
  expect(calls[1]?.fields).toContain('operationId');
  expect(saved.asset.deleted_at).toEqual(expect.any(String));
  f.reopen();
  expect((await client.getProjectAsset(f.sessionId, assetId)).asset.deleted_at).toBe(
    saved.asset.deleted_at,
  );
  expect(f.call('media.list')).toContainEqual(expect.objectContaining({ id: f.media.id }));
});

it('on startup the host interrupts unfinished runs without invoking the renderer operation', () => {
  const f = fixture();
  const runId = start(f);
  f.reopen();
  expect(f.call('modelRuns.get', { runId })).toMatchObject({ status: 'running' });
  recoverProjectTranscriptions(f.sessionId);
  f.reopen();
  expect(f.call('modelRuns.get', { runId })).toMatchObject({
    status: 'interrupted',
    pendingCount: 0,
  });
});
