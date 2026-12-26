import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, expect, it } from 'vitest';
import { ProjectCreationHost } from './projectCreationHost';
import { executeProjectCreation } from './skeleton/projectCreationCommands';
import { ProjectCreation } from './skeleton/projectCreation';
import { CreationHistory } from './skeleton/projectCreationHistory';
import { CreationFiles } from './skeleton/projectCreationFiles';
import {
  openDesktopSession,
  liveDesktopSession,
  resetDesktopSessions,
} from '../db/desktop/projectSession';
import { callDesktopSession } from '../db/desktop/desktopCall';
import { tryAcquireProjectLock, releaseProjectLock } from './skeleton/projectLock';
import type { CreationAction, CreationReply, CreationAuthority } from './projectCreationTypes';

const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true });
});
const fields = () => ({
  title: { und: 'Fieldwork' },
  objectLanguages: [{ languageId: 'karang' }],
  workingLanguages: [{ languageId: 'karang' }],
  newLanguages: [
    { draftId: 'karang', definition: { name: { und: 'Karang' }, sourceType: 'user-custom' } },
  ],
  fieldValues: {},
});
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
function fixture() {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'jieyu-create-host-')));
  roots.push(root);
  const profile = path.join(root, 'profile');
  const parent = path.join(root, 'projects');
  fs.mkdirSync(profile);
  fs.mkdirSync(parent);
  const engine = new ProjectCreation(profile);
  const history = new CreationHistory(new CreationFiles(profile));
  const worker = async (
    action: CreationAction,
    input: unknown,
    authority?: CreationAuthority,
  ): Promise<CreationReply> => {
    if (action === 'prepare-history')
      return { state: 'history-ready', generation: history.prepare() };
    if (!authority) throw new Error('authority missing');
    if (action === 'create' || action === 'resume')
      return engine.create(input, authority, action === 'resume');
    if (action === 'inspect') return engine.inspect(input, authority);
    if (action === 'cancel') return engine.cancel(input, authority);
    if (action === 'abandon') return engine.abandon(input, authority);
    throw new Error('unexpected action');
  };
  const host = (choose = async () => parent as string | null, run = worker) =>
    new ProjectCreationHost(
      profile,
      choose,
      run,
      () => undefined,
      async (opened) => opened,
    );
  const existing = () => {
    const folder = path.join(root, 'existing');
    return openDesktopSession(folder, [folder]);
  };
  return { root, profile, parent, worker, host, existing };
}
async function granted(host: ProjectCreationHost, sessionId: string | null = null) {
  const selected = await host.choose(1, sessionId);
  if (selected.status !== 'granted') throw new Error('selection failed');
  return selected;
}
it('creates without navigating, then explicitly opens a verified project and replays the open', async () => {
  const f = fixture();
  const old = f.existing();
  const host = f.host();
  const grant = await granted(host, old.sessionId);
  const result = await host.submit(1, grant.grantId, fields());
  expect(result.state).toBe('committed');
  expect(liveDesktopSession()?.sessionId).toBe(old.sessionId);
  const opened = await host.open(1, grant.grantId);
  expect(opened.status).toBe('opened');
  if (opened.status !== 'opened') throw new Error('not opened');
  expect(callDesktopSession(opened.sessionId, 'project.get', {})).toMatchObject({
    title: { und: 'Fieldwork' },
  });
  expect(await host.open(1, grant.grantId)).toEqual(opened);
  expect(await host.command(1, grant.grantId, 'inspect')).toMatchObject({ state: 'committed' });
  resetDesktopSessions();
  const folder = path.join(f.parent, 'Fieldwork');
  const reloaded = openDesktopSession(folder, [folder]);
  expect(callDesktopSession(reloaded.sessionId, 'project.get', {})).toMatchObject({
    title: { und: 'Fieldwork' },
  });
});
it('shares concurrent submissions, seals the canonical payload and writes one receipted project', async () => {
  const f = fixture();
  const gate = deferred<void>();
  const host = f.host(undefined, async (action, input, authority) => {
    if (action === 'create') await gate.promise;
    return f.worker(action, input, authority);
  });
  const grant = await granted(host);
  const first = host.submit(1, grant.grantId, fields());
  const second = host.submit(1, grant.grantId, fields());
  expect(
    await host.submit(1, grant.grantId, { ...fields(), title: { und: 'Changed' } }),
  ).toMatchObject({ state: 'rejected' });
  expect(await host.open(1, grant.grantId)).toEqual({ status: 'not-ready' });
  gate.resolve();
  expect(await first).toEqual(await second);
  expect((await host.submit(1, grant.grantId, fields())).state).toBe('committed');
  expect(fs.readdirSync(f.parent)).toEqual(['Fieldwork']);
  expect((await host.open(1, grant.grantId)).status).toBe('opened');
  const id = liveDesktopSession()!.sessionId;
  expect(callDesktopSession(id, 'project.get', {})).toMatchObject({ title: { und: 'Fieldwork' } });
});
it('cancellation preserves an earlier grant and does not create private records or a project', async () => {
  const f = fixture();
  let picked: string | null = f.parent;
  const host = f.host(async () => picked);
  const grant = await granted(host);
  picked = null;
  expect(await host.choose(1, null)).toEqual({ status: 'cancelled' });
  expect(fs.readdirSync(f.parent)).toEqual([]);
  expect(fs.readdirSync(f.profile)).toEqual([]);
  expect((await host.submit(1, grant.grantId, fields())).state).toBe('committed');
});
it.each(['../escape', 'a/b', 'a\\b', 'CON', 'project.', 'x'.repeat(256)])(
  'refuses unsafe folder name %s before any worker mutation',
  async (name) => {
    const f = fixture();
    const host = f.host();
    const grant = await granted(host);
    expect(
      await host.submit(1, grant.grantId, { ...fields(), title: { und: name } }),
    ).toMatchObject({ state: 'rejected', code: 'invalid-request' });
    expect(fs.readdirSync(f.profile)).toEqual([]);
    expect(fs.readdirSync(f.parent)).toEqual([]);
  },
);
it('rejects forged paths, identity, private actions and another window grant', async () => {
  const f = fixture();
  const host = f.host();
  const grant = await granted(host);
  for (const extra of [
    { authorizedTarget: f.root },
    { projectId: 'forged' },
    { operationId: 'forged' },
  ])
    expect(await host.submit(1, grant.grantId, { ...fields(), ...extra })).toMatchObject({
      state: 'rejected',
    });
  expect(await host.submit(2, grant.grantId, fields())).toMatchObject({ state: 'rejected' });
  expect(await host.command(1, grant.grantId, 'clear-history')).toMatchObject({
    state: 'rejected',
  });
  expect(fs.readdirSync(f.profile)).toEqual([]);
  expect((await host.submit(1, grant.grantId, fields())).state).toBe('committed');
  expect(await host.command(1, grant.grantId, 'clear-history')).toMatchObject({
    state: 'rejected',
  });
  expect(await host.command(1, grant.grantId, 'inspect')).toMatchObject({ state: 'committed' });
});
it.each([false, true])(
  'refuses a late native selection after a session cycle (picker fails: %s)',
  async (fails) => {
    const f = fixture();
    const pick = deferred<string | null>();
    const host = f.host(async () => {
      const value = await pick.promise;
      if (fails) throw new Error('picker failed');
      return value;
    });
    const pending = host.choose(1, null);
    f.existing();
    resetDesktopSessions();
    pick.resolve(f.parent);
    expect(await pending).toEqual({ status: 'stale' });
    expect(fs.readdirSync(f.parent)).toEqual([]);
  },
);
it('does not revive a destroyed window or let an older dialog replace its newer selection', async () => {
  const f = fixture();
  const pick = deferred<string | null>();
  let count = 0;
  const host = f.host(() => (++count === 1 ? pick.promise : Promise.resolve(f.parent)));
  const old = host.choose(1, null);
  const fresh = await granted(host);
  pick.resolve(f.parent);
  expect(await old).toEqual({ status: 'stale' });
  host.revokeOwner(1);
  expect(await host.submit(1, fresh.grantId, fields())).toMatchObject({ state: 'rejected' });
});
it('does not start creation if the session changes while preparing durable authorization', async () => {
  const f = fixture();
  const gate = deferred<void>();
  const host = f.host(undefined, async (action, input, authority) => {
    if (action === 'prepare-history') await gate.promise;
    return f.worker(action, input, authority);
  });
  const grant = await granted(host);
  const pending = host.submit(1, grant.grantId, fields());
  const other = f.existing();
  gate.resolve();
  expect(await pending).toEqual({ state: 'stale' });
  expect(fs.readdirSync(f.parent)).toEqual([]);
  expect(liveDesktopSession()?.sessionId).toBe(other.sessionId);
});
it.each([false, true])(
  'keeps a background project after a session change (lost acknowledgement: %s)',
  async (loseAck) => {
    const f = fixture();
    const gate = deferred<void>();
    const created = deferred<void>();
    const host = f.host(undefined, async (action, input, authority) => {
      const result = await f.worker(action, input, authority);
      if (action === 'create') {
        created.resolve();
        await gate.promise;
        if (loseAck) throw new Error('worker acknowledgement lost');
      }
      return result;
    });
    const grant = await granted(host);
    const pending = host.submit(1, grant.grantId, fields());
    await created.promise;
    const other = f.existing();
    gate.resolve();
    expect(await pending).toEqual({ state: 'stale' });
    expect(fs.existsSync(path.join(f.parent, 'Fieldwork', 'project.sqlite'))).toBe(true);
    expect(await host.open(1, grant.grantId)).toEqual({ status: 'stale' });
    expect(liveDesktopSession()?.sessionId).toBe(other.sessionId);
  },
);
it('preserves the old session when the created project becomes busy before opening', async () => {
  const f = fixture();
  const old = f.existing();
  const host = f.host();
  const grant = await granted(host, old.sessionId);
  await host.submit(1, grant.grantId, fields());
  const folder = path.join(f.parent, 'Fieldwork');
  expect(tryAcquireProjectLock(folder)).toEqual({ ok: true });
  try {
    expect(await host.open(1, grant.grantId)).toEqual({ status: 'unavailable' });
    expect(liveDesktopSession()?.sessionId).toBe(old.sessionId);
  } finally {
    releaseProjectLock(folder);
  }
});
it.each([false, true])(
  'rechecks the session after publication inspection (inspection fails: %s)',
  async (fails) => {
    const f = fixture();
    const gate = deferred<void>();
    const inspecting = deferred<void>();
    const host = f.host(undefined, async (action, input, authority) => {
      if (action === 'inspect') {
        inspecting.resolve();
        await gate.promise;
        if (fails) throw new Error('worker failed');
      }
      return f.worker(action, input, authority);
    });
    const grant = await granted(host);
    await host.submit(1, grant.grantId, fields());
    const pending = host.open(1, grant.grantId);
    await inspecting.promise;
    const other = f.existing();
    gate.resolve();
    expect(await pending).toEqual({ status: 'stale' });
    expect(liveDesktopSession()?.sessionId).toBe(other.sessionId);
  },
  15_000,
);

it('refuses a parent directory replaced after native selection without initializing the replacement', async () => {
  const f = fixture();
  const host = f.host();
  const grant = await granted(host);
  fs.renameSync(f.parent, path.join(f.root, 'original-parent'));
  fs.mkdirSync(f.parent);
  expect(await host.submit(1, grant.grantId, fields())).toMatchObject({ state: 'unknown' });
  expect(fs.readdirSync(f.parent)).toEqual([]);
  expect(fs.readdirSync(path.join(f.root, 'original-parent'))).toEqual([]);
  expect(liveDesktopSession()).toBe(null);
});

it('does not let an already stale picker request cancel a valid pending choice', async () => {
  const f = fixture();
  const pick = deferred<string | null>();
  const host = f.host(() => pick.promise);
  const pending = host.choose(1, null);
  expect(await host.choose(1, 'expired-session')).toEqual({ status: 'stale' });
  pick.resolve(f.parent);
  expect(await pending).toMatchObject({ status: 'granted' });
});

it('permits a corrected name under the same directory grant only after definite target rejection', async () => {
  const f = fixture();
  const occupied = path.join(f.parent, 'Fieldwork');
  fs.mkdirSync(occupied);
  fs.writeFileSync(path.join(occupied, 'keep'), 'original');
  const host = f.host(undefined, async (action, input, authority) =>
    executeProjectCreation(f.profile, { action, input, ...(authority ? { authority } : {}) }),
  );
  const grant = await host.choose(1, null);
  if (grant.status !== 'granted') throw new Error('grant missing');
  expect(await host.submit(1, grant.grantId, fields())).toEqual({
    state: 'rejected',
    code: 'target-exists',
  });
  expect(
    await host.submit(1, grant.grantId, { ...fields(), title: { und: 'Corrected' } }),
  ).toMatchObject({ state: 'committed' });
  const opened = await host.open(1, grant.grantId);
  if (opened.status !== 'opened') throw new Error('corrected project did not open');
  expect(callDesktopSession(opened.sessionId, 'project.get', {})).toMatchObject({
    title: { und: 'Corrected' },
  });
  expect(fs.readdirSync(occupied)).toEqual(['keep']);
  expect(fs.readFileSync(path.join(occupied, 'keep'), 'utf8')).toBe('original');
});

it('releases the request only when the create command was not delivered', async () => {
  const f = fixture();
  let creates = 0;
  const host = f.host(undefined, async (action, input, authority) => {
    if (action === 'create' && creates++ === 0) return { state: 'rejected', code: 'not-delivered' };
    return f.worker(action, input, authority);
  });
  const grant = await granted(host);
  expect(await host.submit(1, grant.grantId, fields())).toEqual({
    state: 'rejected',
    code: 'not-delivered',
  });
  expect(fs.readdirSync(f.parent)).toEqual([]);
  expect(
    (await host.submit(1, grant.grantId, { ...fields(), title: { und: 'Renamed' } })).state,
  ).toBe('committed');
  expect(fs.readdirSync(f.parent)).toEqual(['Renamed']);
});

it('keeps a request bound when the create result is unknown', async () => {
  const f = fixture();
  const host = f.host(undefined, async (action, input, authority) => {
    if (action === 'create') return { state: 'unknown', reason: 'unverified' };
    return f.worker(action, input, authority);
  });
  const grant = await granted(host);
  expect(await host.submit(1, grant.grantId, fields())).toMatchObject({
    state: 'unknown',
    reason: 'unverified',
  });
  expect(
    await host.submit(1, grant.grantId, { ...fields(), title: { und: 'Renamed' } }),
  ).toMatchObject({ state: 'rejected', code: 'invalid-request' });
  expect(fs.readdirSync(f.parent)).toEqual([]);
});

it('rejects an unregistered language before remembering the request', async () => {
  const f = fixture();
  const host = f.host();
  const grant = await granted(host);
  const registered = fields();
  expect(
    await host.submit(1, grant.grantId, {
      ...registered,
      objectLanguages: [{ languageId: 'missing' }],
      workingLanguages: [{ languageId: 'missing' }],
    }),
  ).toMatchObject({ state: 'rejected', code: 'invalid-request' });
  expect(fs.readdirSync(f.parent)).toEqual([]);
  expect((await host.submit(1, grant.grantId, registered)).state).toBe('committed');
});

it('rejects a display setting outside the directory before creating anything', async () => {
  const f = fixture();
  const host = f.host();
  const grant = await granted(host);
  const display = (languageId: string) => ({
    ...fields(),
    languageDisplays: [{ languageId, mode: 'custom', customValue: '展示名' }],
  });
  expect(await host.submit(1, grant.grantId, display('absent'))).toMatchObject({
    state: 'rejected',
    code: 'invalid-request',
  });
  expect(fs.readdirSync(f.parent)).toEqual([]);
  expect((await host.submit(1, grant.grantId, display('karang'))).state).toBe('committed');
  const folder = path.join(f.parent, 'Fieldwork');
  const { sessionId } = openDesktopSession(folder, [folder]);
  const { id } = callDesktopSession(sessionId, 'project.get', {}) as { id: string };
  expect(callDesktopSession(sessionId, 'project.metadata.get', { id })).toMatchObject({
    languageDisplays: [{ languageId: 'karang', mode: 'custom', customValue: '展示名' }],
  });
});
