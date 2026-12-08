import { wrapPcm16 } from './transcriptionAudio';
import { rmSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, it, expect } from 'vitest';
import { callDesktopSession } from '../db/desktop/desktopCall';
import { requireDesktopSession } from '../db/desktop/projectSession';
import { transcribeProject, cancelProjectTranscription } from './projectTranscription';
import { seed, disposeModelFixtures } from '../test/desktopModelFixture';
afterEach(disposeModelFixtures);
it('returns real HTTP candidates without storing their text, then accepts and reads provenance after reopen', async () => {
  const s = await seed();
  const result = await transcribeProject(s.sessionId, {
    modelId: s.model.id,
    manuscriptId: s.manuscriptId,
    layerId: s.layerId,
    start: 0,
    end: 2,
    requestId: 'run-ok',
  });
  expect(result.status).toBe('ok');
  expect(result.candidates).toHaveLength(2);
  expect(callDesktopSession(s.sessionId, 'units.list', { layerId: s.layerId })).toEqual([]);
  const first = result.candidates[0]!;
  callDesktopSession(s.sessionId, 'modelRuns.accept', {
    operationId: 'flow-accept',
    runId: result.runId,
    chunkIndex: first.chunkIndex,
    segmentIndex: first.segmentIndex,
    mediaStart: first.mediaStart,
    mediaEnd: first.mediaEnd,
    targetFingerprint: first.targetFingerprint,
    text: first.text,
  });
  callDesktopSession(s.sessionId, 'reopen', {});
  expect(callDesktopSession(s.sessionId, 'units.list', { layerId: s.layerId })).toMatchObject([
    { text: 'mock candidate', startMs: 0, endMs: 1000 },
  ]);
  expect(callDesktopSession(s.sessionId, 'modelRuns.get', { runId: result.runId })).toMatchObject({
    status: 'ok',
    acceptedCount: 1,
    pendingCount: 1,
    chunkCount: 2,
  });
  const text = requireDesktopSession(s.sessionId)
    .db.prepare('SELECT provenance_json FROM unit_texts')
    .get() as { provenance_json: string };
  expect(JSON.parse(text.provenance_json)).toMatchObject({
    params: { modelRunId: result.runId },
    reviewStatus: 'confirmed',
  });
});
it('cancels the HTTP request and leaves a cancelled run with no candidate text', async () => {
  let arrived!: () => void;
  const started = new Promise<void>((r) => (arrived = r));
  const s = await seed(() => arrived());
  const pending = transcribeProject(s.sessionId, {
    modelId: s.model.id,
    manuscriptId: s.manuscriptId,
    layerId: s.layerId,
    start: 0,
    end: 1,
    requestId: 'cancel',
  });
  await started;
  cancelProjectTranscription(s.sessionId, 'cancel');
  const result = await pending;
  expect(result.status).toBe('cancelled');
  expect(callDesktopSession(s.sessionId, 'modelRuns.get', { runId: result.runId })).toMatchObject({
    status: 'cancelled',
    pendingCount: 0,
  });
});
it('refuses a fresh preview after a unit is created in flight', async () => {
  let release!: () => void;
  let arrived!: () => void;
  const started = new Promise<void>((r) => (arrived = r));
  const s = await seed((request, res) => {
    arrived();
    release = () =>
      res.end(
        JSON.stringify({
          jieyu: '1',
          requestId: request.requestId,
          status: 'ok',
          model: { id: 'org.example.mock', version: '1' },
          result: { segments: [{ start: 0, end: 1, text: 'late' }] },
        }),
      );
  });
  const pending = transcribeProject(s.sessionId, {
    modelId: s.model.id,
    manuscriptId: s.manuscriptId,
    layerId: s.layerId,
    start: 0,
    end: 1,
    requestId: 'stale',
  });
  await started;
  callDesktopSession(s.sessionId, 'units.create', {
    layerId: s.layerId,
    startMs: 0,
    endMs: 1000,
    text: 'concurrent edit',
  });
  release();
  const result = await pending;
  expect(result.status).toBe('error');
  expect(result.candidates).toEqual([]);
  expect(callDesktopSession(s.sessionId, 'units.list', { layerId: s.layerId })).toMatchObject([
    { text: 'concurrent edit' },
  ]);
});

it('keeps successful zero-output and malformed-response facts without creating units', async () => {
  for (const mode of ['empty', 'bad']) {
    const s = await seed((request, response) =>
      response.end(
        mode === 'bad'
          ? 'invalid JSON'
          : JSON.stringify({
              jieyu: '1',
              requestId: request.requestId,
              status: 'ok',
              model: { id: 'org.example.mock', version: '1' },
              result: { segments: [] },
            }),
      ),
    );
    const result = await transcribeProject(s.sessionId, {
      modelId: s.model.id,
      manuscriptId: s.manuscriptId,
      layerId: s.layerId,
      start: 0,
      end: 1,
      requestId: mode,
    });
    expect(result.status).toBe(mode === 'empty' ? 'ok' : 'error');
    expect(result.candidates).toEqual([]);
    expect(callDesktopSession(s.sessionId, 'modelRuns.get', { runId: result.runId })).toMatchObject(
      { status: mode === 'empty' ? 'ok' : 'error', pendingCount: 0, acceptedCount: 0 },
    );
    expect(callDesktopSession(s.sessionId, 'units.list', { layerId: s.layerId })).toEqual([]);
  }
});

it('returns no candidate from a run stopped before manuscript deletion and restoration', async () => {
  let release!: () => void;
  let arrived!: () => void;
  const started = new Promise<void>((r) => (arrived = r));
  const s = await seed((request, response) => {
    arrived();
    release = () =>
      response.end(
        JSON.stringify({
          jieyu: '1',
          requestId: request.requestId,
          status: 'ok',
          model: { id: 'org.example.mock', version: '1' },
          result: { segments: [{ start: 0, end: 1, text: 'late deleted candidate' }] },
        }),
      );
  });
  const pending = transcribeProject(s.sessionId, {
    modelId: s.model.id,
    manuscriptId: s.manuscriptId,
    layerId: s.layerId,
    start: 0,
    end: 1,
    requestId: 'delete',
  });
  await started;
  callDesktopSession(s.sessionId, 'modelRuns.stopManuscript', { id: s.manuscriptId });
  callDesktopSession(s.sessionId, 'manuscripts.delete', { id: s.manuscriptId });
  callDesktopSession(s.sessionId, 'manuscripts.restore', { id: s.manuscriptId });
  release();
  const result = await pending;
  expect(result.status).toBe('interrupted');
  expect(result.candidates).toEqual([]);
  callDesktopSession(s.sessionId, 'reopen', {});
  expect(callDesktopSession(s.sessionId, 'modelRuns.get', { runId: result.runId })).toMatchObject({
    status: 'interrupted',
    pendingCount: 0,
  });
  expect(callDesktopSession(s.sessionId, 'units.list', { layerId: s.layerId })).toEqual([]);
});

it('records unreadable audio as a failed run without creating text', async () => {
  const s = await seed();
  const row = requireDesktopSession(s.sessionId).db.prepare('SELECT relpath FROM media').get() as {
    relpath: string;
  };
  rmSync(join(s.dir, row.relpath));
  const result = await transcribeProject(s.sessionId, {
    modelId: s.model.id,
    manuscriptId: s.manuscriptId,
    layerId: s.layerId,
    start: 0,
    end: 1,
    requestId: 'missing-audio',
  });
  expect(result.status).toBe('error');
  callDesktopSession(s.sessionId, 'reopen', {});
  expect(callDesktopSession(s.sessionId, 'modelRuns.get', { runId: result.runId })).toMatchObject({
    status: 'error',
    pendingCount: 0,
  });
  expect(callDesktopSession(s.sessionId, 'units.list', { layerId: s.layerId })).toEqual([]);
});

it('does not write a late response into a newly opened project', async () => {
  let release!: () => void;
  let arrived!: () => void;
  const started = new Promise<void>((resolve) => (arrived = resolve));
  const old = await seed((request, response) => {
    arrived();
    release = () =>
      response.end(
        JSON.stringify({
          jieyu: '1',
          requestId: request.requestId,
          status: 'ok',
          model: { id: 'org.example.mock', version: '1' },
          result: { segments: [{ start: 0, end: 1, text: 'old project' }] },
        }),
      );
  });
  const pending = transcribeProject(old.sessionId, {
    modelId: old.model.id,
    manuscriptId: old.manuscriptId,
    layerId: old.layerId,
    start: 0,
    end: 1,
    requestId: 'old-project',
  });
  const rejected = expect(pending).rejects.toThrow('project session expired');
  await started;
  const next = await seed();
  release();
  await rejected;
  expect(callDesktopSession(next.sessionId, 'units.list', { layerId: next.layerId })).toEqual([]);
  expect(
    requireDesktopSession(next.sessionId)
      .db.prepare('SELECT count(*) AS count FROM model_runs')
      .get(),
  ).toEqual({ count: 0 });
});

it('bounds candidate text across chunks and saves no partial preview on overflow', async () => {
  const s = await seed((request, response) =>
    response.end(
      JSON.stringify({
        jieyu: '1',
        requestId: request.requestId,
        status: 'ok',
        model: { id: 'org.example.mock', version: '1' },
        result: { segments: [{ start: 0, end: 1, text: 'x'.repeat(5 * 1024 * 1024) }] },
      }),
    ),
  );
  const result = await transcribeProject(s.sessionId, {
    modelId: s.model.id,
    manuscriptId: s.manuscriptId,
    layerId: s.layerId,
    start: 0,
    end: 2,
    requestId: 'overflow',
  });
  expect(result.status).toBe('error');
  expect(result.candidates).toEqual([]);
  expect(callDesktopSession(s.sessionId, 'modelRuns.get', { runId: result.runId })).toMatchObject({
    status: 'error',
    pendingCount: 0,
  });
  expect(callDesktopSession(s.sessionId, 'units.list', { layerId: s.layerId })).toEqual([]);
});

it('decodes the requested media interval and saves accepted text on the original timeline', async () => {
  const s = await seed();
  const result = await transcribeProject(
    s.sessionId,
    {
      modelId: s.model.id,
      manuscriptId: s.manuscriptId,
      layerId: s.layerId,
      start: 1,
      end: 2,
      requestId: 'decoded-range',
    },
    async (_file, start, end, rate, channels, signal) => {
      expect([start, end, rate, channels]).toEqual([1, 2, 8000, 1]);
      expect(signal.aborted).toBe(false);
      return wrapPcm16(Buffer.alloc(16000), rate, channels);
    },
  );
  expect(result.status).toBe('ok');
  const candidate = result.candidates[0]!;
  expect(candidate).toMatchObject({ mediaStart: 1, mediaEnd: 2 });
  callDesktopSession(s.sessionId, 'modelRuns.accept', {
    operationId: 'decoded-accept',
    runId: result.runId,
    chunkIndex: candidate.chunkIndex,
    segmentIndex: candidate.segmentIndex,
    mediaStart: candidate.mediaStart,
    mediaEnd: candidate.mediaEnd,
    targetFingerprint: candidate.targetFingerprint,
    text: candidate.text,
  });
  callDesktopSession(s.sessionId, 'reopen', {});
  expect(callDesktopSession(s.sessionId, 'units.list', { layerId: s.layerId })).toMatchObject([
    { text: 'mock candidate', startMs: 1000, endMs: 2000 },
  ]);
});
it('cancels decoding before invoking the model and leaves no candidates or text', async () => {
  const s = await seed();
  const entered = Promise.withResolvers<void>();
  const pending = transcribeProject(
    s.sessionId,
    {
      modelId: s.model.id,
      manuscriptId: s.manuscriptId,
      layerId: s.layerId,
      start: 0,
      end: 1,
      requestId: 'cancel-decoder',
    },
    async (_file, _start, _end, _rate, _channels, signal) => {
      entered.resolve();
      return new Promise((_resolve, reject) =>
        signal.addEventListener('abort', () => reject(signal.reason), { once: true }),
      );
    },
  );
  await entered.promise;
  cancelProjectTranscription(s.sessionId, 'cancel-decoder');
  const result = await pending;
  expect(result).toMatchObject({ status: 'cancelled', candidates: [] });
  callDesktopSession(s.sessionId, 'reopen', {});
  expect(callDesktopSession(s.sessionId, 'modelRuns.get', { runId: result.runId })).toMatchObject({
    status: 'cancelled',
    pendingCount: 0,
  });
  expect(callDesktopSession(s.sessionId, 'units.list', { layerId: s.layerId })).toEqual([]);
});

it.each(['wrong-duration', 'changed-source', 'changed-model'])(
  'rejects %s without saving candidate text',
  async (mode) => {
    const s = await seed();
    const result = await transcribeProject(
      s.sessionId,
      {
        modelId: s.model.id,
        manuscriptId: s.manuscriptId,
        layerId: s.layerId,
        start: 0,
        end: 1,
        requestId: `reject-${mode}`,
      },
      async (_file, _start, _end, rate, channels) => {
        if (mode === 'changed-source') writeFileSync(join(s.dir, 'clip.wav'), 'changed original');
        if (mode === 'changed-model') {
          const declaration = join(s.dir, 'jieyu-model.json');
          const value = JSON.parse(readFileSync(declaration, 'utf8'));
          value.version = '2';
          writeFileSync(declaration, JSON.stringify(value));
        }
        return wrapPcm16(Buffer.alloc(mode === 'wrong-duration' ? 8000 : 16000), rate, channels);
      },
    );
    expect(result).toMatchObject({ status: 'error', candidates: [] });
    if (mode === 'changed-model') expect(result.code).toBe('model_changed');
    callDesktopSession(s.sessionId, 'reopen', {});
    expect(callDesktopSession(s.sessionId, 'modelRuns.get', { runId: result.runId })).toMatchObject(
      { status: 'error', pendingCount: 0 },
    );
    expect(callDesktopSession(s.sessionId, 'units.list', { layerId: s.layerId })).toEqual([]);
  },
);
