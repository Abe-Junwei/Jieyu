import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { createDesktopClient } from '../db/desktop/client';
import { callDesktopSession } from '../db/desktop/desktopCall';
import { openDesktopSession, resetDesktopSessions } from '../db/desktop/projectSession';
import {
  rememberOpenedProject,
  registerRecentProjectsHost,
  type RecentProjectsResult,
} from './recentProjectsHost';

let root: string;
let folder: string;
let handlers: Map<string, (...args: unknown[]) => unknown>;
const invoke = async (channel: string, ...args: unknown[]) =>
  handlers.get(`desktop:${channel}`)!(...args);

beforeEach(async () => {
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
  await invoke('remove-recent-project', identity!.id, result.entries[0]!.absolutePath);
  expect(await invoke('list-recent-projects')).toEqual({ status: 'ok', entries: [] });
  expect(await fs.readFile(path.join(folder, 'project.sqlite'))).toEqual(bytes);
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
