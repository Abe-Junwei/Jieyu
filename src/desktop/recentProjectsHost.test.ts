import nodeFs, { existsSync } from 'node:fs';
import { openConfiguredFixture } from '../test/desktopConfiguredFixture';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createDesktopClient } from '../db/desktop/client';
import { callDesktopSession } from '../db/desktop/desktopCall';
import {
  closeDesktopSession,
  liveDesktopSession,
  openDesktopSession as openProductionSession,
  requireDesktopSession,
  resetDesktopSessions,
} from '../db/desktop/projectSession';
import {
  rememberOpenedProject,
  registerRecentProjectsHost,
  type RecentProjectsResult,
} from './recentProjectsHost';
import { RecentProjectsStore } from './skeleton/recentProjects';
import {
  PROJECT_LOCK_NAME,
  PROJECT_LOCK_STALE_MS,
  projectFolderLockedByThisProcess,
  tryAcquireProjectLock,
} from './skeleton/projectLock';

// Reuse only closed synthetic databases. Each test owns its copies and session locks.
const templates: string[] = [];
let templateRoot: string;
let nextTemplate: number;
beforeAll(async () => {
  templateRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'jieyu-recent-templates-'));
  for (const name of ['first', 'second']) {
    const source = path.join(templateRoot, name);
    openConfiguredFixture(source).close();
    templates.push(path.join(source, 'project.sqlite'));
  }
});
afterAll(async () => {
  if (templateRoot) await fs.rm(templateRoot, { recursive: true, force: true });
});

function openDesktopSession(...args: Parameters<typeof openProductionSession>) {
  const file = path.join(args[0], 'project.sqlite');
  if (!existsSync(file)) {
    const source = templates[nextTemplate++];
    if (source) {
      nodeFs.mkdirSync(args[0], { recursive: true });
      nodeFs.copyFileSync(source, file, nodeFs.constants.COPYFILE_EXCL);
    } else openConfiguredFixture(args[0]).close();
  }
  return openProductionSession(...args);
}
let root: string;
let folder: string;
let handlers: Map<string, (...args: unknown[]) => unknown>;
const invoke = async (channel: string, ...args: unknown[]) =>
  handlers.get(`desktop:${channel}`)!(...args);

beforeEach(async () => {
  nextTemplate = 0;
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'jieyu-recent-host-'));
  folder = path.join(root, 'project');
  await fs.mkdir(folder);
  handlers = new Map();
  registerRecentProjectsHost((name, run) => handlers.set(name, run), path.join(root, 'profile'));
});
afterEach(async () => {
  resetDesktopSessions();
  await fs.rm(root, { recursive: true, force: true });
});

it('records the live business identity, persists across host recreation and removes only local metadata', async () => {
  const { sessionId } = openDesktopSession(folder, [folder]);
  const client = createDesktopClient({
    desktopCall: async (id, method, args) => callDesktopSession(id, method, args),
  });
  const identity = await client.getProject(sessionId);
  const bytes = await fs.readFile(path.join(folder, 'project.sqlite'));
  const result = (await invoke('remember-current-project', sessionId)) as RecentProjectsResult;
  expect(result.status).toBe('ok');
  if (result.status !== 'ok') throw new Error('record was not saved');
  expect(result.entries[0]).toMatchObject({
    projectId: identity!.id,
    displayTitle: identity!.title,
  });
  handlers.clear();
  registerRecentProjectsHost((name, run) => handlers.set(name, run), path.join(root, 'profile'));
  expect(await invoke('list-recent-projects')).toEqual(result);
  const registry = new RecentProjectsStore(path.join(root, 'profile')).registry();
  expect((await registry.list()).map((row) => row.projectId)).toEqual([identity!.id]);
  await invoke('remove-recent-project', identity!.id, result.entries[0]!.absolutePath);
  expect(await invoke('list-recent-projects')).toEqual({ status: 'ok', entries: [] });
  expect(await registry.list()).toEqual([]);
  expect((await fs.readFile(path.join(folder, 'project.sqlite'))).equals(bytes)).toBe(true);
  expect(await client.getProject(sessionId)).toEqual(identity);
});

it('refuses expired sessions rather than accepting a renderer identity or path', async () => {
  const first = openDesktopSession(folder, [folder]);
  resetDesktopSessions();
  await expect(invoke('remember-current-project', first.sessionId)).rejects.toThrow(
    'session expired',
  );
  await expect(
    invoke('remember-current-project', { projectId: 'forged', absolutePath: folder }),
  ).rejects.toThrow('empty session');
  expect(await invoke('list-recent-projects')).toEqual({ status: 'ok', entries: [] });
});

it('reports a preferences failure separately and keeps the opened project usable', async () => {
  const { sessionId } = openDesktopSession(folder, [folder]);
  const file = path.join(root, 'profile', 'preferences', 'recent-projects.json');
  await fs.mkdir(path.dirname(file), { recursive: true });
  const original = '{"schemaVersion":999,"entries":[]}';
  await fs.writeFile(file, original);
  expect(await invoke('remember-current-project', sessionId)).toEqual({ status: 'unavailable' });
  expect(await invoke('list-recent-projects')).toEqual({ status: 'unavailable' });
  expect(callDesktopSession(sessionId, 'project.get', {})).not.toBeNull();
  expect(await fs.readFile(file, 'utf8')).toBe(original);
});

it('automatically records a successful open and returns a separate preferences warning', async () => {
  const { RecentProjectsStore } = await import('./skeleton/recentProjects');
  const store = new RecentProjectsStore(path.join(root, 'profile'));
  const opened = openDesktopSession(folder, [folder]);
  expect(await rememberOpenedProject(store, opened)).toEqual(opened);
  expect(await store.list()).toHaveLength(1);
  const file = path.join(root, 'profile', 'preferences', 'recent-projects.json');
  await fs.writeFile(file, '{broken');
  expect(await rememberOpenedProject(store, opened)).toEqual({
    ...opened,
    recentProjectsUnavailable: true,
  });
  expect(callDesktopSession(opened.sessionId, 'project.get', {})).not.toBeNull();
  expect(await fs.readFile(file, 'utf8')).toBe('{broken');
});

it('does not return an expired open after asynchronous preference work', async () => {
  const { RecentProjectsStore } = await import('./skeleton/recentProjects');
  const opened = openDesktopSession(folder, [folder]);
  const remembering = rememberOpenedProject(
    new RecentProjectsStore(path.join(root, 'profile')),
    opened,
  );
  resetDesktopSessions();
  await expect(remembering).rejects.toThrow('session expired');
});

async function rememberProject() {
  const source = openDesktopSession(folder, [folder]);
  const remembered = (await invoke(
    'remember-current-project',
    source.sessionId,
  )) as RecentProjectsResult;
  if (remembered.status !== 'ok' || !remembered.entries[0]) throw new Error('missing recent');
  return remembered.entries[0];
}

async function recentWithAnotherSession() {
  const entry = await rememberProject();
  const other = path.join(root, 'other');
  await fs.mkdir(other);
  const current = openDesktopSession(other, [other]);
  return { entry, current };
}

it('opens an authorized recent project only after checking its identity, then remembers it', async () => {
  const { entry, current } = await recentWithAnotherSession();
  const result = (await invoke(
    'open-recent-project',
    entry.projectId,
    entry.absolutePath,
    current.sessionId,
  )) as { sessionId: string };
  expect(callDesktopSession(result.sessionId, 'project.get', {})).toMatchObject({
    id: entry.projectId,
  });
  expect(() => callDesktopSession(current.sessionId, 'project.get', {})).toThrow('expired');
});

it.each(['EACCES', 'EIO'])(
  'returns the new session and retries the retired lock after %s reading its owner',
  async (code) => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      const { entry, current } = await recentWithAnotherSession();
      const old = liveDesktopSession()!;
      const oldDb = requireDesktopSession(current.sessionId).db;
      const owner = path.join(
        old.folder,
        PROJECT_LOCK_NAME,
        nodeFs.readdirSync(path.join(old.folder, PROJECT_LOCK_NAME))[0]!,
      );
      const originalRead = nodeFs.readFileSync;
      const read = vi.spyOn(nodeFs, 'readFileSync').mockImplementation((file, options) => {
        if (file === owner) throw Object.assign(Error('owner unavailable'), { code });
        return originalRead(file, options);
      });
      const result = (await invoke(
        'open-recent-project',
        entry.projectId,
        entry.absolutePath,
        current.sessionId,
      )) as { sessionId: string };
      expect(liveDesktopSession()?.sessionId).toBe(result.sessionId);
      expect(callDesktopSession(result.sessionId, 'project.get', {})).toMatchObject({
        id: entry.projectId,
      });
      expect(() => callDesktopSession(current.sessionId, 'project.get', {})).toThrow('expired');
      expect(() => oldDb.prepare('SELECT 1')).toThrow();
      expect(projectFolderLockedByThisProcess(old.folder)).toBe(true);
      expect(tryAcquireProjectLock(old.folder)).toMatchObject({ ok: false });
      read.mockRestore();
      if (code === 'EIO') {
        vi.advanceTimersByTime(PROJECT_LOCK_STALE_MS / 2);
        expect(projectFolderLockedByThisProcess(old.folder)).toBe(false);
        expect(existsSync(owner)).toBe(false);
      }
      expect(liveDesktopSession()?.sessionId).toBe(result.sessionId);
      const reopened = openDesktopSession(old.folder, [old.folder]);
      expect(callDesktopSession(reopened.sessionId, 'project.get', {})).not.toBeNull();
    } finally {
      vi.restoreAllMocks();
      vi.useRealTimers();
    }
  },
);

it('keeps the old session and never recreates a missing recent project', async () => {
  const { entry, current } = await recentWithAnotherSession();
  await fs.rm(folder, { recursive: true });
  await expect(
    invoke('open-recent-project', entry.projectId, entry.absolutePath, current.sessionId),
  ).rejects.toThrow('missing');
  expect(callDesktopSession(current.sessionId, 'project.get', {})).not.toBeNull();
  await expect(fs.stat(folder)).rejects.toMatchObject({ code: 'ENOENT' });
});

it('refuses identity mismatch without touching project bytes or dropping the current session', async () => {
  const { entry, current } = await recentWithAnotherSession();
  const { openProject } = await import('../db/desktop/openProject');
  const changed = openProject(folder);
  changed.db.transaction(() => {
    changed.db.exec('PRAGMA defer_foreign_keys=ON');
    changed.db.prepare('UPDATE project SET id=?').run('different-project');
    changed.db.prepare('UPDATE project_languages SET project_id=?').run('different-project');
  })();
  changed.close();
  const file = path.join(folder, 'project.sqlite');
  const before = await fs.readFile(file);
  await expect(
    invoke('open-recent-project', entry.projectId, entry.absolutePath, current.sessionId),
  ).rejects.toThrow('identity changed');
  expect((await fs.readFile(file)).equals(before)).toBe(true);
  expect(callDesktopSession(current.sessionId, 'project.get', {})).not.toBeNull();
});

it('refuses a busy recent project, forged path and stale caller without replacing the current session', async () => {
  const { entry, current } = await recentWithAnotherSession();
  const { openProject } = await import('../db/desktop/openProject');
  const held = openProject(folder);
  try {
    await expect(
      invoke('open-recent-project', entry.projectId, entry.absolutePath, current.sessionId),
    ).rejects.toThrow('busy');
    await expect(
      invoke('open-recent-project', entry.projectId, root, current.sessionId),
    ).rejects.toThrow('missing');
    await expect(
      invoke('open-recent-project', entry.projectId, entry.absolutePath, null),
    ).rejects.toThrow('session changed');
    expect(callDesktopSession(current.sessionId, 'project.get', {})).not.toBeNull();
  } finally {
    held.close();
  }
});

it('shares one startup open across concurrent requests and never reopens after a later switch', async () => {
  const entry = await rememberProject();
  resetDesktopSessions();
  const [first, second] = (await Promise.all([
    invoke('restore-startup-project'),
    invoke('restore-startup-project'),
  ])) as { status: string; sessionId: string }[];
  expect(first).toEqual(second);
  expect(first!.status).toBe('opened');
  expect(callDesktopSession(first!.sessionId, 'project.get', {})).toMatchObject({
    id: entry.projectId,
  });
  const other = path.join(root, 'later');
  await fs.mkdir(other);
  const current = openDesktopSession(other, [other]);
  expect(await invoke('restore-startup-project')).toEqual({
    status: 'skipped',
    sessionId: current.sessionId,
  });
  expect(callDesktopSession(current.sessionId, 'project.get', {})).not.toBeNull();
});

it('tries only the first record and keeps missing entries without falling through or retrying', async () => {
  const { entry, current } = await recentWithAnotherSession();
  await invoke('remember-current-project', current.sessionId);
  resetDesktopSessions();
  const { RecentProjectsStore } = await import('./skeleton/recentProjects');
  const store = new RecentProjectsStore(path.join(root, 'profile'));
  await store.remember(entry);
  await fs.rm(folder, { recursive: true });
  const before = await store.list();
  expect(await invoke('restore-startup-project')).toMatchObject({
    status: 'failed',
    reason: 'missing',
  });
  expect(await store.list()).toEqual(before);
  await fs.mkdir(folder);
  expect(await invoke('restore-startup-project')).toMatchObject({
    status: 'failed',
    reason: 'missing',
  });
  expect(await fs.readdir(folder)).toEqual([]);
  const { liveDesktopSession } = await import('../db/desktop/projectSession');
  expect(liveDesktopSession()).toBeNull();
});

it('skips startup recovery when a project is already open, even if it later closes', async () => {
  const { current } = await recentWithAnotherSession();
  expect(await invoke('restore-startup-project')).toMatchObject({ status: 'skipped' });
  expect(callDesktopSession(current.sessionId, 'project.get', {})).not.toBeNull();
  resetDesktopSessions();
  expect(await invoke('restore-startup-project')).toMatchObject({ status: 'skipped' });
});

it('keeps the recent record without opening it when the first startup check follows explicit close', async () => {
  const { sessionId } = openDesktopSession(folder, [folder]);
  const original = await invoke('remember-current-project', sessionId);
  closeDesktopSession(sessionId);
  expect(await invoke('restore-startup-project')).toEqual({ status: 'skipped' });
  expect(await invoke('list-recent-projects')).toEqual(original);
});

it('preserves an unreadable recent list and returns an explicit startup failure', async () => {
  const file = path.join(root, 'profile', 'preferences', 'recent-projects.json');
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, '{broken');
  expect(await invoke('restore-startup-project')).toEqual({
    status: 'failed',
    reason: 'preferences-unavailable',
  });
  expect(await fs.readFile(file, 'utf8')).toBe('{broken');
  await fs.writeFile(file, '{"schemaVersion":1,"entries":[]}');
  expect(await invoke('restore-startup-project')).toEqual({
    status: 'failed',
    reason: 'preferences-unavailable',
  });
});

it('does not reopen after a user opens and closes another session during startup I/O', async () => {
  await recentWithAnotherSession();
  resetDesktopSessions();
  const later = path.join(root, 'manual');
  await fs.mkdir(later);
  const startup = invoke('restore-startup-project');
  openDesktopSession(later, [later]);
  resetDesktopSessions();
  expect(await startup).toEqual({ status: 'skipped' });
});

function relocationPicker(pick: () => Promise<string | null>) {
  registerRecentProjectsHost(
    (name, run) => handlers.set(name, run),
    path.join(root, 'profile'),
    undefined,
    pick,
  );
}

it('relocates a moved project by identity without opening it or changing project bytes', async () => {
  const { entry, current } = await recentWithAnotherSession();
  const moved = path.join(root, 'moved');
  await fs.rename(folder, moved);
  const before = await fs.readFile(path.join(moved, 'project.sqlite'));
  relocationPicker(async () => moved);
  const result = (await invoke(
    'relocate-recent-project',
    entry.projectId,
    entry.absolutePath,
  )) as RecentProjectsResult;
  expect(result.status).toBe('ok');
  if (result.status !== 'ok') throw new Error('relocation failed');
  expect(result.entries).toEqual([{ ...entry, absolutePath: await fs.realpath(moved) }]);
  expect((await fs.readFile(path.join(moved, 'project.sqlite'))).equals(before)).toBe(true);
  expect(callDesktopSession(current.sessionId, 'project.get', {})).not.toBeNull();
  handlers.clear();
  relocationPicker(async () => null);
  expect(await invoke('list-recent-projects')).toEqual(result);
});

it('preserves the record on picker cancellation and identity mismatch', async () => {
  const { entry, current } = await recentWithAnotherSession();
  const before = await invoke('list-recent-projects');
  relocationPicker(async () => null);
  expect(await invoke('relocate-recent-project', entry.projectId, entry.absolutePath)).toEqual({
    status: 'cancelled',
  });
  relocationPicker(async () => path.join(root, 'other'));
  await expect(
    invoke('relocate-recent-project', entry.projectId, entry.absolutePath),
  ).rejects.toThrow('identity changed');
  expect(await invoke('list-recent-projects')).toEqual(before);
  expect(callDesktopSession(current.sessionId, 'project.get', {})).not.toBeNull();
});

it('rejects a busy relocation target and an old picker result after a session switch', async () => {
  const { entry } = await recentWithAnotherSession();
  const before = await invoke('list-recent-projects');
  const { openProject } = await import('../db/desktop/openProject');
  const held = openProject(folder);
  try {
    relocationPicker(async () => folder);
    await expect(
      invoke('relocate-recent-project', entry.projectId, entry.absolutePath),
    ).rejects.toThrow('busy');
  } finally {
    held.close();
  }
  relocationPicker(async () => {
    resetDesktopSessions();
    return folder;
  });
  await expect(
    invoke('relocate-recent-project', entry.projectId, entry.absolutePath),
  ).rejects.toThrow('session changed');
  expect(await invoke('list-recent-projects')).toEqual(before);
});

it('does not resurrect an entry removed while the relocation picker was open', async () => {
  const { entry } = await recentWithAnotherSession();
  relocationPicker(async () => {
    await invoke('remove-recent-project', entry.projectId, entry.absolutePath);
    return folder;
  });
  await expect(
    invoke('relocate-recent-project', entry.projectId, entry.absolutePath),
  ).rejects.toThrow('missing');
  expect(await invoke('list-recent-projects')).toEqual({ status: 'ok', entries: [] });
});

it('does not expose selected filesystem paths in relocation errors', async () => {
  const { entry } = await recentWithAnotherSession();
  relocationPicker(async () => path.join(root, 'private-missing-location'));
  await expect(
    invoke('relocate-recent-project', entry.projectId, entry.absolutePath),
  ).rejects.toThrow(/^recent project relocation failed$/);
});

it('native existing-project selection rejects an empty folder without creating or replacing anything', async () => {
  const { sessionId } = openDesktopSession(folder, [folder]);
  const empty = path.join(root, 'empty');
  await fs.mkdir(empty);
  registerRecentProjectsHost(
    (name, run) => handlers.set(name, run),
    path.join(root, 'profile'),
    undefined,
    async () => empty,
  );
  await expect(invoke('choose-existing-project', sessionId)).rejects.toThrow('missing');
  await expect(fs.stat(path.join(empty, 'project.sqlite'))).rejects.toMatchObject({
    code: 'ENOENT',
  });
  expect(callDesktopSession(sessionId, 'project.get', {})).not.toBeNull();
  expect(await invoke('list-recent-projects')).toEqual({ status: 'ok', entries: [] });
});

it('native existing-project selection opens and remembers an existing library, then exposes the live session on reload', async () => {
  const original = openDesktopSession(folder, [folder]);
  const identity = callDesktopSession(original.sessionId, 'project.get', {});
  resetDesktopSessions();
  registerRecentProjectsHost(
    (name, run) => handlers.set(name, run),
    path.join(root, 'profile'),
    undefined,
    async () => folder,
  );
  const opened = (await invoke('choose-existing-project', null)) as { sessionId: string };
  expect(callDesktopSession(opened.sessionId, 'project.get', {})).toEqual(identity);
  expect(await invoke('list-recent-projects')).toMatchObject({
    status: 'ok',
    entries: [{ absolutePath: await fs.realpath(folder) }],
  });
  expect(await invoke('restore-startup-project')).toEqual({
    status: 'skipped',
    sessionId: opened.sessionId,
  });
});

it('choosing the project this window already has open returns that session', async () => {
  const opened = openDesktopSession(folder, [folder]);
  relocationPicker(async () => folder);
  const result = (await invoke('choose-existing-project', opened.sessionId)) as {
    sessionId: string;
  };
  expect(result.sessionId).toBe(opened.sessionId);
  expect(callDesktopSession(opened.sessionId, 'project.get', {})).not.toBeNull();
});

it('native existing-project selection cancellation preserves the live session and recent records', async () => {
  const opened = openDesktopSession(folder, [folder]);
  expect(await invoke('choose-existing-project', opened.sessionId)).toEqual({ cancelled: true });
  expect(callDesktopSession(opened.sessionId, 'project.get', {})).not.toBeNull();
  expect(await invoke('list-recent-projects')).toEqual({ status: 'ok', entries: [] });
});

it('refreshes a saved title without changing order or resurrecting a removed recent entry', async () => {
  const { sessionId } = openDesktopSession(folder, [folder]);
  const client = createDesktopClient({
    desktopCall: async (id, method, args) => callDesktopSession(id, method, args),
  });
  const identity = (await client.getProject(sessionId))!;
  const original = (await invoke('remember-current-project', sessionId)) as Extract<
    RecentProjectsResult,
    { status: 'ok' }
  >;
  const profile = path.join(root, 'profile');
  const registry = new RecentProjectsStore(profile).registry();
  const [registered] = await registry.list();
  const metadata = await client.getProjectMetadata(sessionId, identity.id);
  await client.updateProjectMetadata(sessionId, {
    id: identity.id,
    expectedRevision: metadata.revision,
    patch: {
      title: 'Renamed',
      objectLanguages: metadata.objectLanguages,
      workingLanguages: metadata.workingLanguages,
      newLanguages: [],
      fieldValues: metadata.fieldValues,
    },
  });
  const refreshed = (await invoke('remember-current-project', sessionId, true)) as Extract<
    RecentProjectsResult,
    { status: 'ok' }
  >;
  expect(refreshed.entries).toEqual([
    { ...original.entries[0]!, displayTitle: { und: 'Renamed' } },
  ]);
  expect(await registry.list()).toEqual([{ ...registered, displayTitle: { und: 'Renamed' } }]);
  await invoke('remove-recent-project', identity.id, refreshed.entries[0]!.absolutePath);
  expect(await invoke('remember-current-project', sessionId, true)).toEqual({
    status: 'ok',
    entries: [],
  });
  await expect(invoke('remember-current-project', sessionId, false)).rejects.toThrow(
    'invalid recent refresh',
  );

  resetDesktopSessions();
  handlers.clear();
  registerRecentProjectsHost(
    (name, run) => handlers.set(name, run),
    profile,
    undefined,
    async () => folder,
  );
  expect(await invoke('list-recent-projects')).toEqual({ status: 'ok', entries: [] });
  expect(await new RecentProjectsStore(profile).registry().list()).toEqual([]);

  const { ProjectCenterHost } = await import('./projectCenterHost');
  const center = new ProjectCenterHost(
    profile,
    async () => null,
    async () => {
      throw new Error('unexpected open');
    },
  );
  for (const scope of ['recycle', 'backups']) {
    expect(await center.run(1, { action: 'list', scope })).toMatchObject({
      status: 'listed',
      snapshot: { projects: [] },
    });
  }

  await invoke('choose-existing-project', null);
  expect(await registry.list()).toMatchObject([
    { projectId: identity.id, displayTitle: { und: 'Renamed' } },
  ]);
});

it('reopens a registered project whose recent record is gone without bypassing identity, and explicit removal unregisters it', async () => {
  const { entry, current } = await recentWithAnotherSession();
  const store = new RecentProjectsStore(path.join(root, 'profile'));
  await store.remove(entry.projectId, entry.absolutePath);
  expect(await invoke('list-recent-projects')).toEqual({ status: 'ok', entries: [] });
  await expect(
    invoke('open-recent-project', 'forged-id', entry.absolutePath, current.sessionId),
  ).rejects.toThrow('missing');
  const next = (await invoke(
    'open-recent-project',
    entry.projectId,
    entry.absolutePath,
    current.sessionId,
  )) as { sessionId: string };
  expect(callDesktopSession(next.sessionId, 'project.get', {})).toMatchObject({
    id: entry.projectId,
  });
  await invoke('remove-recent-project', entry.projectId, entry.absolutePath);
  expect(await store.registry().list()).toEqual([]);
  await expect(
    invoke('open-recent-project', entry.projectId, entry.absolutePath, next.sessionId),
  ).rejects.toThrow('missing');
});

it('choosing another project still works when the live project folder was moved away', async () => {
  const other = path.join(root, 'other');
  openDesktopSession(other, [other]);
  resetDesktopSessions();
  const opened = openDesktopSession(folder, [folder]);
  await fs.rename(folder, path.join(root, 'moved'));
  relocationPicker(async () => other);
  const result = (await invoke('choose-existing-project', opened.sessionId)) as {
    sessionId: string;
  };
  expect(result.sessionId).not.toBe(opened.sessionId);
});

it('stops renewing an identity probe lock after a transient release failure and opens on retry', async () => {
  const original = openDesktopSession(folder, [folder]);
  const identity = callDesktopSession(original.sessionId, 'project.get', {});
  resetDesktopSessions();
  relocationPicker(async () => folder);
  const canonical = await fs.realpath(folder);
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  try {
    const remove = vi.spyOn(nodeFs, 'rmSync').mockImplementationOnce(() => {
      throw Object.assign(Error('probe release'), { code: 'EIO' });
    });
    await expect(invoke('choose-existing-project', null)).rejects.toMatchObject({ code: 'EIO' });
    remove.mockRestore();
    expect(liveDesktopSession()).toBeNull();
    const renew = vi.spyOn(nodeFs, 'utimesSync');
    vi.advanceTimersByTime(PROJECT_LOCK_STALE_MS * 2);
    expect(renew).not.toHaveBeenCalled();
    expect(projectFolderLockedByThisProcess(canonical)).toBe(false);
    const opened = (await invoke('choose-existing-project', null)) as { sessionId: string };
    expect(callDesktopSession(opened.sessionId, 'project.get', {})).toEqual(identity);
  } finally {
    vi.restoreAllMocks();
    vi.useRealTimers();
  }
});
