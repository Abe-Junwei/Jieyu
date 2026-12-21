import fs, { existsSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it, vi } from 'vitest';
import * as attachments from '../src/db/desktop/attachments';
import { fixture, tempFolder } from '../src/db/desktop/historyCoverage.fixture';
import { start } from '../src/db/desktop/historyCoverage.runReads';
import { acquireProjectWriteBarrier } from '../src/db/desktop/sourceAlignmentBackup';
import {
  closeDesktopSession,
  liveDesktopSession,
  openDesktopSession,
  requireDesktopSession,
} from '../src/db/desktop/projectSession';
import {
  bindDesktopMediaSession,
  grantDesktopMedia,
  resolveDesktopMedia,
} from '../src/desktop/skeleton/desktopMediaGrant';
import {
  projectFolderLockedByThisProcess,
  PROJECT_LOCK_NAME,
  PROJECT_LOCK_STALE_MS,
} from '../src/desktop/skeleton/projectLock';
import { grantExchangePath, previewExchangePath } from '../src/desktop/exchangePathGrant';
import { callDesktopFixture } from '../src/test/desktopLayerFixture';
import {
  closeProjectSession,
  inspectProjectClose,
  pendingProjectClose,
  runStartupProjectTask,
  projectTask,
} from './projectClose';
import * as media from './projectMedia';
import { streamDesktopVadPcm } from './mediaWaveformPeaks';

const close = (id: string, allowHistory = true) =>
  closeProjectSession(id, allowHistory, async () => 'unknown');
function pending() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

it('closes exactly once, revokes grants, releases streams and lock, and reopens with saved content only', async () => {
  const f = fixture();
  const id = f.sessionId;
  const db = f.db;
  const file = join(f.folder, 'audio.wav');
  const saved = f.call('units.get', { id: f.a.unit.id });
  bindDesktopMediaSession(id);
  const token = grantDesktopMedia(id, file);
  const pathGrant = grantExchangePath(id, file, 'import');
  const signal = media.mediaSignal(new AbortController().signal);
  const stream = media.mediaRangeStream(file, 0, 0);
  expect(await inspectProjectClose(id)).toEqual({ state: 'ready', hasHistory: true });
  const original = f.histories();
  expect(await close(id, false)).toEqual({ state: 'busy' });
  expect(f.histories()).toEqual(original);
  expect(resolveDesktopMedia(token)).toBe(file);
  const one = close(id);
  const two = close(id);
  expect(two).toBe(one);
  const receipt = inspectProjectClose(id);
  expect(await one).toEqual({ state: 'closed' });
  expect(await receipt).toEqual({ state: 'closed', hasHistory: false });
  expect(await close(id)).toEqual({ state: 'closed' });
  expect(pendingProjectClose()).toBeUndefined();
  expect(signal.aborted).toBe(true);
  expect(stream.closed).toBe(true);
  expect(resolveDesktopMedia(token)).toBeNull();
  expect(() => previewExchangePath(id, pathGrant, 'import')).toThrow();
  expect(liveDesktopSession()).toBeNull();
  expect(() => db.prepare('SELECT 1')).toThrow();
  expect(projectFolderLockedByThisProcess(f.folder)).toBe(false);
  expect(existsSync(join(f.folder, PROJECT_LOCK_NAME))).toBe(false);
  expect(existsSync(file)).toBe(true);
  f.reopen();
  expect(f.sessionId).not.toBe(id);
  expect(f.call('units.get', { id: f.a.unit.id })).toEqual(saved);
  for (const scopeId of [f.projectScope, f.a.scope, f.b.scope])
    expect(f.call('history.readSummary', { scopeId })).toMatchObject({ rows: [], current: null });
  expect(await close(id)).toEqual({ state: 'stale' });
  expect(await inspectProjectClose(id)).toEqual({ state: 'stale', hasHistory: false });
  expect(await close(f.sessionId, false)).toEqual({ state: 'closed' });
});

it.skipIf(process.platform === 'win32')(
  'waits for the decoder to exit with a paused VAD reader even if it ignores SIGTERM',
  async () => {
    const f = fixture();
    const file = join(f.folder, 'audio.wav');
    const decoder = join(f.folder, 'test-decoder');
    fs.writeFileSync(
      decoder,
      [
        '#!' + process.execPath,
        'const fs = require("node:fs");',
        'fs.openSync(process.argv[process.argv.indexOf("-i") + 1], "r");',
        'process.on("SIGTERM", () => {});',
        'const pid = Buffer.alloc(4);',
        'pid.writeUInt32LE(process.pid);',
        'process.stdout.write(pid);',
        'setTimeout(() => process.exit(1), 8000);',
      ].join('\n'),
      { mode: 0o700 },
    );
    const signal = media.mediaSignal(new AbortController().signal);
    const reader = streamDesktopVadPcm(decoder, file, 1, signal).getReader();
    const { value } = await reader.read();
    const pid = Buffer.from(value!).readUInt32LE();
    expect(() => process.kill(pid, 0)).not.toThrow();
    expect(await close(f.sessionId)).toEqual({ state: 'closed' });
    expect(() => process.kill(pid, 0)).toThrow(/ESRCH/);
    await reader.cancel();
  },
);

it('recognizes a redo-only manuscript and a final write made after inspection', async () => {
  const f = fixture();
  f.reopen();
  const id = f.sessionId;
  expect(await inspectProjectClose(id)).toEqual({ state: 'ready', hasHistory: false });
  f.call('units.setSkipProcessing', f.input);
  f.call('history.undo', f.request(f.a.scope, 'undo', 'undo'));
  expect(f.state(f.a.scope).undo).toEqual([]);
  expect(await close(id, false)).toEqual({ state: 'busy' });
  expect(await inspectProjectClose(id)).toEqual({ state: 'ready', hasHistory: true });
  f.call('history.redo', f.request(f.a.scope, 'redo', 'redo'));
  expect(await close(id)).toEqual({ state: 'closed' });
  f.reopen();
  expect(f.call('units.get', { id: f.a.unit.id })).toMatchObject({ skipProcessing: true });
});

it('blocks in-flight work, write barriers, running models and queued sweeps without auto-closing', async () => {
  const f = fixture();
  const id = f.sessionId;
  const blocked = async () => {
    expect(await inspectProjectClose(id)).toEqual({ state: 'busy', hasHistory: true });
    expect(await close(id)).toEqual({ state: 'busy' });
    expect(liveDesktopSession()?.sessionId).toBe(id);
  };
  const task = pending();
  const write = projectTask(async () => {
    await task.promise;
    f.call('units.setSkipProcessing', f.input);
  })();
  await blocked();
  task.release();
  await write;
  const release = await acquireProjectWriteBarrier(id);
  try {
    await blocked();
  } finally {
    release();
  }
  const sweep = pending();
  attachments.queueAttachmentSweep(sweep.promise);
  await blocked();
  sweep.release();
  await attachments.attachmentSweepSettled();
  const runId = start(f);
  await blocked();
  f.call('modelRuns.finish', { runId, status: 'cancelled', chunkCount: 0 });
  expect(await inspectProjectClose(id)).toEqual({ state: 'ready', hasHistory: true });
  expect(f.call('units.get', { id: f.a.unit.id })).toMatchObject({ skipProcessing: true });
});

it('rechecks identity and task changes before releasing anything', async () => {
  const f = fixture();
  const id = f.sessionId;
  const busy = close(id);
  const release = await acquireProjectWriteBarrier(id);
  expect(await busy).toEqual({ state: 'busy' });
  release();
  const stale = close(id);
  const other = tempFolder('new-project-');
  const next = openDesktopSession(other, [other]);
  expect(await stale).toEqual({ state: 'stale' });
  expect(requireDesktopSession(next.sessionId).db.prepare('SELECT 1').get()).toBeTruthy();
  expect(projectFolderLockedByThisProcess(other)).toBe(true);
});

it('reports a pre-release failure without touching history and accepts edits afterwards', async () => {
  const f = fixture();
  const prior = f.histories();
  attachments.queueAttachmentSweep(Promise.reject(Error('failed preflight')));
  await Promise.resolve();
  expect(await close(f.sessionId)).toEqual({ state: 'failed' });
  expect(f.histories()).toEqual(prior);
  expect(await inspectProjectClose(f.sessionId)).toMatchObject({ state: 'ready' });
  f.call('units.setSkipProcessing', f.input);
  expect(await close(f.sessionId)).toEqual({ state: 'closed' });
});

it('retains ownership across failing heartbeats and verifies the owner on retry', async () => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  const f = fixture();
  const dir = join(f.folder, PROJECT_LOCK_NAME);
  const owner = join(dir, 'owner');
  const original = fs.readFileSync;
  const failure = Object.assign(Error('disk unavailable'), { code: 'EIO' });
  let offline = true;
  const read = vi.spyOn(fs, 'readFileSync').mockImplementation((file, options) => {
    if (file === owner && offline) throw failure;
    return original(file, options);
  });
  expect(await close(f.sessionId)).toEqual({ state: 'partial' });
  vi.advanceTimersByTime(PROJECT_LOCK_STALE_MS / 2);
  expect(projectFolderLockedByThisProcess(f.folder)).toBe(true);
  offline = false;
  const update = vi.spyOn(fs, 'utimesSync').mockImplementationOnce(() => {
    throw failure;
  });
  vi.advanceTimersByTime(PROJECT_LOCK_STALE_MS / 2);
  expect(update).toHaveBeenCalled();
  expect(projectFolderLockedByThisProcess(f.folder)).toBe(true);
  expect(existsSync(owner)).toBe(true);
  read.mockClear();
  expect(await close(f.sessionId)).toEqual({ state: 'closed' });
  expect(read).toHaveBeenCalledWith(owner, 'utf8');
  expect(existsSync(dir)).toBe(false);
  f.reopen();
  expect(f.call('units.get', { id: f.a.unit.id })).toMatchObject({ id: f.a.unit.id });
});

it.each(['before', 'after'])(
  'protects the writer and retries only lock removal on a failure %s unlinking its token',
  async (when) => {
    const f = fixture();
    const id = f.sessionId;
    const dbClose = vi.spyOn(f.db, 'close');
    const stop = vi.spyOn(media, 'stopProjectMedia');
    const remove = vi.spyOn(fs, 'rmSync').mockImplementationOnce(() => {
      if (when === 'after') fs.unlinkSync(join(f.folder, PROJECT_LOCK_NAME, 'owner'));
      throw Error('locked');
    });
    expect(await close(id)).toEqual({ state: 'partial' });
    remove.mockRestore();
    expect(await inspectProjectClose(id)).toEqual({ state: 'partial', hasHistory: false });
    expect(projectFolderLockedByThisProcess(f.folder)).toBe(true);
    expect(() => callDesktopFixture(id, 'project.get', {})).toThrow(/closing/);
    expect(() => openDesktopSession(f.folder, [f.folder])).toThrow(/closing/);
    await expect(projectTask(() => 1)()).rejects.toThrow(/closing/);
    expect(await close(id)).toEqual({ state: 'closed' });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(dbClose).toHaveBeenCalledTimes(1);
    expect(existsSync(join(f.folder, PROJECT_LOCK_NAME))).toBe(false);
    expect(await inspectProjectClose(id)).toEqual({ state: 'closed', hasHistory: false });
    closeDesktopSession(id);
    f.reopen();
    expect(f.call('units.get', { id: f.a.unit.id })).toMatchObject({ id: f.a.unit.id });
  },
);

it('reports partial release to a reactivated window even when the previous window closed mid-flight', async () => {
  const f = fixture();
  const saved = f.call('units.get', { id: f.a.unit.id });
  const startup = vi.fn(() => ({ status: 'skipped' as const }));
  const remove = vi.spyOn(fs, 'rmSync').mockImplementationOnce(() => {
    throw Object.assign(Error('disk unavailable'), { code: 'EIO' });
  });
  const closing = close(f.sessionId);
  const reactivated = runStartupProjectTask(startup);
  expect(await closing).toEqual({ state: 'partial' });
  remove.mockRestore();
  const partial = { status: 'release-pending', sessionId: f.sessionId };
  expect(await reactivated).toEqual(partial);
  expect(await runStartupProjectTask(startup)).toEqual(partial);
  expect(startup).not.toHaveBeenCalled();
  await expect(projectTask(() => 1)()).rejects.toThrow(/closing/);
  expect(await close(f.sessionId, false)).toEqual({ state: 'closed' });
  expect(await runStartupProjectTask(startup)).toEqual({ status: 'skipped' });
  await projectTask(() => f.reopen())();
  expect(f.call('units.get', { id: f.a.unit.id })).toEqual(saved);
});
