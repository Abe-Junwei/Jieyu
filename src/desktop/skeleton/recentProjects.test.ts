import nodeFs from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { RecentProjectsStore, type RecentProject } from './recentProjects';
import {
  PROJECT_LOCK_STALE_MS,
  projectFolderLockedByThisProcess,
  releaseProjectLock,
  tryAcquireProjectLock,
} from './projectLock';

let root: string;
let store: RecentProjectsStore;
const entry = (folder: string, id = 'project-a'): RecentProject => ({
  projectId: id,
  absolutePath: folder,
  displayTitle: { und: 'Field notes' },
  lastOpenedAt: '2026-12-04T00:00:00.000Z',
});
const file = () => path.join(root, 'profile', 'preferences', 'recent-projects.json');

beforeEach(async () => {
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'jieyu-recent-'));
  store = new RecentProjectsStore(path.join(root, 'profile'));
});
afterEach(async () => {
  vi.restoreAllMocks();
  await fs.rm(root, { recursive: true, force: true });
});

async function project(name: string) {
  const folder = path.join(root, name);
  await fs.mkdir(folder);
  await fs.writeFile(path.join(folder, 'project.sqlite'), 'untouched project bytes');
  return folder;
}

it('persists outside the project, reads back after reopening, and removes only the record', async () => {
  const folder = await project('a');
  expect(await store.list()).toEqual([]);
  await store.remember(entry(folder));
  store = new RecentProjectsStore(path.join(root, 'profile'));
  expect(await store.list()).toEqual([entry(await fs.realpath(folder))]);
  expect(JSON.parse(await fs.readFile(file(), 'utf8')).schemaVersion).toBe(1);
  if (process.platform !== 'win32') expect((await fs.stat(file())).mode & 0o777).toBe(0o600);
  await store.remove('project-a', (await store.list())[0]!.absolutePath);
  expect(await new RecentProjectsStore(path.join(root, 'profile')).list()).toEqual([]);
  expect(await fs.readFile(path.join(folder, 'project.sqlite'), 'utf8')).toBe(
    'untouched project bytes',
  );
  expect(await fs.readdir(path.dirname(file()))).toEqual(['recent-projects.json']);
});

it.each([true, false])(
  'keeps removal after concurrent center seeding (remove first: %s)',
  async (removeFirst) => {
    const [row] = await store.remember(entry(await project('removed')));
    const registry = store.registry();
    await registry.seedFromRecent();
    expect(await registry.list()).toEqual([row]);
    const remove = () => store.unregister(row!.projectId, row!.absolutePath);
    const seed = () => registry.seedFromRecent();
    await Promise.all(removeFirst ? [remove(), seed()] : [seed(), remove()]);
    const reopened = new RecentProjectsStore(path.join(root, 'profile'));
    expect(await reopened.list()).toEqual([]);
    expect(await reopened.registry().list()).toEqual([]);
  },
);

it('serializes concurrent writers across store instances and keeps at most twenty entries', async () => {
  const folders = await Promise.all(Array.from({ length: 24 }, (_, i) => project(`p${i}`)));
  const second = new RecentProjectsStore(path.join(root, 'profile'));
  await Promise.all(
    folders.map((folder, i) => (i % 2 ? store : second).remember(entry(folder, `p${i}`))),
  );
  const kept = await store.list();
  expect(kept.map((row) => row.projectId)).toEqual(
    Array.from({ length: 20 }, (_, i) => `p${23 - i}`),
  );
  await store.remember({ ...entry(folders[10]!, 'p10'), displayTitle: { und: 'Renamed' } });
  expect((await store.list())[0]?.displayTitle).toEqual({ und: 'Renamed' });
  expect((await store.list()).filter((row) => row.projectId === 'p10')).toHaveLength(1);
});

it('keeps copied projects with the same identity at different paths separate', async () => {
  const a = await project('a');
  const b = await project('b');
  await store.remember(entry(a));
  await store.remember(entry(b));
  expect(await store.list()).toHaveLength(2);
  await store.remove('project-a', await fs.realpath(a));
  expect((await store.list())[0]?.absolutePath).toBe(await fs.realpath(b));
});

it('retains disconnected paths without probing or pruning and refuses identity replacement', async () => {
  const folder = await project('a');
  await store.remember(entry(folder));
  const original = await fs.readFile(file());
  await expect(store.remember(entry(folder, 'different-project'))).rejects.toThrow(
    'identity changed',
  );
  await expect(store.remove('different-project', await fs.realpath(folder))).rejects.toThrow(
    'identity changed',
  );
  expect(await fs.readFile(file())).toEqual(original);
  await fs.rm(folder, { recursive: true });
  expect(await store.list()).toHaveLength(1);
});

it.each(['{broken', '{"schemaVersion":2,"entries":[]}', '{"schemaVersion":1,"entries":[{}]}'])(
  'preserves malformed or future data byte for byte and refuses all mutations: %s',
  async (raw) => {
    const folder = await project('a');
    await fs.mkdir(path.dirname(file()), { recursive: true });
    await fs.writeFile(file(), raw);
    await expect(store.list()).rejects.toThrow('invalid or unsupported');
    await expect(store.remember(entry(folder))).rejects.toThrow('invalid or unsupported');
    await expect(store.remove('project-a', folder)).rejects.toThrow('invalid or unsupported');
    expect(await fs.readFile(file(), 'utf8')).toBe(raw);
    expect(await fs.readdir(path.dirname(file()))).toEqual(['recent-projects.json']);
  },
);

it('rejects invalid input without poisoning later queued writes', async () => {
  const folder = await project('a');
  await expect(store.remember({ ...entry(folder), absolutePath: 'relative' })).rejects.toThrow();
  await expect(store.remember({ ...entry(folder), displayTitle: {} })).rejects.toThrow();
  await expect(store.remember({ ...entry(folder), lastOpenedAt: 'never' })).rejects.toThrow();
  await store.remember(entry(folder));
  expect(await store.list()).toHaveLength(1);
});

it('keeps the previous file intact on publication failure and cleans only its own temporary file', async () => {
  const a = await project('a');
  const b = await project('b');
  await store.remember(entry(a));
  const original = await fs.readFile(file());
  const rename = vi.spyOn(fs, 'rename').mockRejectedValueOnce(new Error('publication failed'));
  await expect(store.remember(entry(b, 'b'))).rejects.toThrow('publication failed');
  rename.mockRestore();
  expect(await fs.readFile(file())).toEqual(original);
  expect(await fs.readdir(path.dirname(file()))).toEqual(['recent-projects.json']);
  await store.remember(entry(b, 'b'));
  expect(await store.list()).toHaveLength(2);
});

it('canonicalizes aliases to the same location without merging independent copies', async () => {
  const a = await project('a');
  const alias = path.join(root, 'alias');
  await fs.symlink(a, alias, 'junction');
  await store.remember(entry(a));
  await store.remember(entry(alias));
  const registry = store.registry();
  await registry.remember(entry(alias));
  await registry.remember(entry(await fs.realpath(a)));
  expect((await registry.list())[0]?.backupPaths).toEqual(
    expect.arrayContaining([alias, await fs.realpath(a)]),
  );
  expect(await store.list()).toHaveLength(1);
  expect((await store.list())[0]?.absolutePath).toBe(await fs.realpath(a));
});

it('does not clean a temporary path it failed to create exclusively', async () => {
  const a = await project('a');
  const create = vi.spyOn(fs, 'open').mockRejectedValueOnce(new Error('exclusive create failed'));
  const remove = vi.spyOn(fs, 'rm');
  await expect(store.remember(entry(a))).rejects.toThrow('exclusive create failed');
  expect(remove).not.toHaveBeenCalled();
  create.mockRestore();
  remove.mockRestore();
  expect(await store.list()).toEqual([]);
});

it('refuses a competing preferences writer without losing the existing list', async () => {
  const a = await project('a');
  await store.remember(entry(a));
  const original = await fs.readFile(file());
  const folder = path.dirname(file());
  expect(tryAcquireProjectLock(folder).ok).toBe(true);
  try {
    await expect(store.remember(entry(a))).rejects.toThrow('store is busy');
    expect(await store.list()).toHaveLength(1);
    expect(await fs.readFile(file())).toEqual(original);
  } finally {
    releaseProjectLock(folder);
  }
  expect(await store.list()).toHaveLength(1);
});

it('refuses to place local metadata inside a chosen project', async () => {
  const projectRoot = await project('profile');
  await expect(store.remember(entry(projectRoot))).rejects.toThrow('location is inside project');
  expect(await fs.readdir(projectRoot)).toEqual(['project.sqlite']);
});

it('does not merge independently recorded copies when relocating', async () => {
  const a = await project('a');
  const b = await project('b');
  await store.remember(entry(a));
  await store.remember(entry(b));
  const before = await store.list();
  await expect(store.relocate('project-a', await fs.realpath(a), b)).rejects.toThrow(
    'already recorded',
  );
  expect(await store.list()).toEqual(before);
});

it('keeps all registered projects beyond the recent cap and independent of recent removal', async () => {
  const registry = store.registry();
  for (let index = 0; index < 22; index++) {
    const row = entry(await project(`registered-${index}`), `id-${index}`);
    await registry.remember(row);
    await store.remember(row);
  }
  expect(await store.list()).toHaveLength(20);
  expect(await registry.list()).toHaveLength(22);
  const first = (await store.list())[0]!;
  await store.remove(first.projectId, first.absolutePath);
  expect(await new RecentProjectsStore(path.join(root, 'profile')).registry().list()).toHaveLength(
    22,
  );
});

it('recovers recent-project writes after a transient release failure without renewing the old lock', async () => {
  const a = await project('a');
  const b = await project('b');
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  try {
    const remove = vi.spyOn(nodeFs, 'rmSync').mockImplementationOnce(() => {
      throw Object.assign(Error('preferences release'), { code: 'EIO' });
    });
    await expect(store.remember(entry(a))).rejects.toMatchObject({ code: 'EIO' });
    remove.mockRestore();
    const renew = vi.spyOn(nodeFs, 'utimesSync');
    vi.advanceTimersByTime(PROJECT_LOCK_STALE_MS * 2);
    expect(renew).not.toHaveBeenCalled();
    expect(projectFolderLockedByThisProcess(path.dirname(file()))).toBe(false);
    await store.remember(entry(b, 'project-b'));
    expect(await new RecentProjectsStore(path.join(root, 'profile')).list()).toEqual([
      entry(await fs.realpath(b), 'project-b'),
      entry(await fs.realpath(a)),
    ]);
  } finally {
    vi.useRealTimers();
  }
});
