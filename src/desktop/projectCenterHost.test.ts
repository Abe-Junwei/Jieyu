import {
  readdirSync,
  realpathSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  mkdirSync,
  renameSync,
  copyFileSync,
  cpSync,
  writeFileSync,
  utimesSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest';
import * as catalog from './projectCenterBackups';
import { openConfiguredFixture } from '../test/desktopConfiguredFixture';
import { getProjectIdentity } from '../db/desktop/projectIdentity';
import { deleteManuscript } from '../db/desktop/manuscripts';
import {
  openPreparedDesktopSession,
  liveDesktopSession,
  requireDesktopSession,
  resetDesktopSessions,
} from '../db/desktop/projectSession';
import { saveDailyProjectBackup } from '../db/desktop/dailyBackup';
import { DESKTOP_PROJECT_USER_VERSION } from '../db/desktop/schema';
import { projectBackupDir } from './skeleton/userDataLayout';
import { RecentProjectsStore } from './skeleton/recentProjects';
import { ProjectCenterHost, centerProjectKey } from './projectCenterHost';
import { tryAcquireProjectLock, releaseAllProjectLocks } from './skeleton/projectLock';
import type { CenterSnapshot } from './projectCenterTypes';

const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  releaseAllProjectLocks();
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});
// Generate real backups once, then give each test independent writable projects and archives.
const templates: { name: string; projectId: string; manuscriptId: string }[] = [];
let templateRoot: string;
beforeAll(() => {
  templateRoot = realpathSync(mkdtempSync(join(tmpdir(), 'jieyu-center-templates-')));
  for (const name of ['A', 'B']) {
    const folder = join(templateRoot, name);
    const project = openConfiguredFixture(folder);
    const identity = getProjectIdentity(project.db)!;
    const manuscript = project.manuscripts.create({ title: { und: `${name} deleted` } });
    deleteManuscript(project.db, manuscript.id);
    saveDailyProjectBackup({
      db: project.db,
      folder,
      backupDir: join(templateRoot, 'archives', name),
      now: new Date(2026, 11, 5),
    });
    project.close();
    templates.push({ name, projectId: identity.id, manuscriptId: manuscript.id });
  }
});
afterAll(() => {
  if (templateRoot) rmSync(templateRoot, { recursive: true, force: true });
});

async function setup() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'jieyu-center-')));
  roots.push(root);
  const profile = join(root, 'profile');
  const recent = new RecentProjectsStore(profile);
  const entries = [];
  for (const { name, projectId, manuscriptId } of templates) {
    const folder = join(root, name);
    cpSync(join(templateRoot, name), folder, { recursive: true });
    cpSync(join(templateRoot, 'archives', name), projectBackupDir(profile, folder), {
      recursive: true,
    });
    const entry = {
      projectId,
      absolutePath: folder,
      displayTitle: { und: name },
      lastOpenedAt: new Date().toISOString(),
    };
    await recent.remember(entry);
    await recent.registry().remember(entry);
    entries.push({ ...entry, manuscriptId });
  }
  let choice: string | null = null;
  const host = new ProjectCenterHost(
    profile,
    async () => choice,
    async (folder) => openPreparedDesktopSession(folder, [folder]),
  );
  const snapshot = async (scope: 'recycle' | 'backups' = 'recycle'): Promise<CenterSnapshot> => {
    const r = await host.run(1, { action: 'list', scope });
    if (r.status !== 'listed') throw new Error('no snapshot');
    return r.snapshot;
  };
  return {
    root,
    profile,
    recent,
    entries,
    host,
    snapshot,
    choose: (value: string | null) => {
      choice = value;
    },
  };
}
it('aggregates independent projects, retains a removed recent record, and restores B while A stays unchanged', async () => {
  const x = await setup();
  const [a, b] = x.entries;
  if (!a || !b) throw new Error('fixture missing');
  const opened = openPreparedDesktopSession(a.absolutePath, [a.absolutePath]);
  const bytes = readFileSync(join(a.absolutePath, 'project.sqlite'));
  await x.recent.remove(b.projectId, b.absolutePath);
  expect((await x.snapshot()).projects.map((p) => p.deleted.length)).toEqual([1, 1]);
  await x.host.run(1, {
    action: 'restore-item',
    projectKey: centerProjectKey(b),
    kind: 'manuscript',
    id: b.manuscriptId,
  });
  expect(liveDesktopSession()?.sessionId).toBe(opened.sessionId);
  expect(readFileSync(join(a.absolutePath, 'project.sqlite')).equals(bytes)).toBe(true);
  const result = await x.snapshot();
  expect(result.projects.find((p) => p.key === centerProjectKey(b))?.deleted).toEqual([]);
  resetDesktopSessions();
  const reopened = openPreparedDesktopSession(b.absolutePath, [b.absolutePath]);
  expect(
    requireDesktopSession(reopened.sessionId).manuscripts.get(b.manuscriptId)?.deletedAt,
  ).toBeNull();
  resetDesktopSessions();
  expect((await x.snapshot()).projects).toHaveLength(2);
});
it('reports occupied and missing projects without pretending they are empty, and refuses unregistered targets', async () => {
  const x = await setup();
  const [a, b] = x.entries;
  if (!a || !b) throw new Error('fixture missing');
  expect(tryAcquireProjectLock(b.absolutePath, { createFolder: false }).ok).toBe(true);
  renameSync(a.absolutePath, `${a.absolutePath}-moved`);
  const rows = (await x.snapshot()).projects;
  expect(rows.find((p) => p.key === centerProjectKey(a))?.status).toBe('missing');
  expect(rows.find((p) => p.key === centerProjectKey(b))?.status).toBe('busy');
  await expect(
    x.host.run(1, {
      action: 'restore-item',
      projectKey: 'unregistered',
      kind: 'manuscript',
      id: b.manuscriptId,
    }),
  ).rejects.toThrow('not registered');
  await expect(
    x.host.run(1, {
      action: 'restore-item',
      projectKey: centerProjectKey(b),
      kind: 'manuscript',
      id: b.manuscriptId,
    }),
  ).rejects.toThrow('busy');
});
it('restores a verified B snapshot to a new directory, owner-binds opening, and preserves both originals', async () => {
  const x = await setup();
  const [a, b] = x.entries;
  if (!a || !b) throw new Error('fixture missing');
  const opened = openPreparedDesktopSession(a.absolutePath, [a.absolutePath]);
  const originals = x.entries.map((e) => readFileSync(join(e.absolutePath, 'project.sqlite')));
  const item = (await x.snapshot('backups')).projects.find((p) => p.key === centerProjectKey(b))!
    .backups[0]!;
  const destination = join(x.root, 'copy');
  mkdirSync(destination);
  x.choose(destination);
  const restored = await x.host.run(1, {
    action: 'restore-backup',
    projectKey: centerProjectKey(b),
    backupId: item.id,
  });
  if (restored.status !== 'restored') throw new Error('copy missing');
  expect(liveDesktopSession()?.sessionId).toBe(opened.sessionId);
  expect((await x.snapshot('backups')).lastRestore).toMatchObject({
    token: restored.token,
    folder: destination,
    projectKey: centerProjectKey(b),
  });
  const otherOwner = await x.host.run(2, { action: 'list', scope: 'backups' });
  if (otherOwner.status === 'listed') expect(otherOwner.snapshot.lastRestore).toBeUndefined();
  x.entries.forEach((e, i) =>
    expect(readFileSync(join(e.absolutePath, 'project.sqlite')).equals(originals[i]!)).toBe(true),
  );
  await expect(
    x.host.run(2, {
      action: 'open-restored',
      token: restored.token,
      expectedSessionId: opened.sessionId,
    }),
  ).rejects.toThrow('not granted');
  const next = await x.host.run(1, {
    action: 'open-restored',
    token: restored.token,
    expectedSessionId: opened.sessionId,
  });
  expect(next.status).toBe('opened');
  const live = liveDesktopSession()!;
  expect(requireDesktopSession(live.sessionId).manuscripts.get(b.manuscriptId)).not.toBeNull();
  expect(requireDesktopSession(live.sessionId).manuscripts.get(a.manuscriptId)).toBeNull();
  const copyEntry = { ...b, absolutePath: destination };
  await x.recent.registry().remember(copyEntry);
  const sameIdentity = (await x.snapshot()).projects.filter((p) => p.projectId === b.projectId);
  expect(sameIdentity).toHaveLength(2);
  expect(new Set(sameIdentity.map((p) => p.key)).size).toBe(2);
  await x.host.run(1, {
    action: 'restore-item',
    projectKey: centerProjectKey(copyEntry),
    kind: 'manuscript',
    id: b.manuscriptId,
  });
  expect(
    requireDesktopSession(live.sessionId).manuscripts.get(b.manuscriptId)?.deletedAt,
  ).toBeNull();
  expect(
    (await x.snapshot()).projects.find((p) => p.key === centerProjectKey(b))?.deleted,
  ).toHaveLength(1);
  expect(readFileSync(join(b.absolutePath, 'project.sqlite')).equals(originals[1]!)).toBe(true);
  // Real SQLite snapshots and native file publication share the CI disk with other workers.
}, 30_000);

it('retains historical backup locators after verified relocation', async () => {
  const x = await setup();
  const b = x.entries[1]!;
  const moved = join(x.root, 'B-moved');
  renameSync(b.absolutePath, moved);
  x.choose(moved);
  await x.host.run(1, { action: 'relocate', projectKey: centerProjectKey(b) });
  const rows = (await x.snapshot('backups')).projects;
  expect(rows.find((p) => p.key === centerProjectKey({ ...b, absolutePath: moved }))).toMatchObject(
    { status: 'ready', backups: [{ kind: 'backup' }] },
  );
  expect(rows).toHaveLength(2);
});

it('does not list or restore a snapshot carrying another registered project identity', async () => {
  const x = await setup();
  const [a, b] = x.entries;
  if (!a || !b) throw new Error('fixture missing');
  const before = (await x.snapshot('backups')).projects.find((p) => p.key === centerProjectKey(a))!
    .backups[0]!;
  copyFileSync(
    join(
      projectBackupDir(x.profile, b.absolutePath),
      `format-${DESKTOP_PROJECT_USER_VERSION}`,
      '2026-12-05.jym',
    ),
    join(
      projectBackupDir(x.profile, a.absolutePath),
      `format-${DESKTOP_PROJECT_USER_VERSION}`,
      '2026-12-05.jym',
    ),
  );
  expect(
    (await x.snapshot('backups')).projects.find((p) => p.key === centerProjectKey(a))!.backups,
  ).toEqual([]);
  await expect(
    x.host.run(1, {
      action: 'restore-backup',
      projectKey: centerProjectKey(a),
      backupId: before.id,
    }),
  ).rejects.toThrow('backup is missing');
});

it('refuses an empty restore destination inside another project', async () => {
  const x = await setup();
  const projectKey = centerProjectKey(x.entries[1]!);
  const backupId = (await x.snapshot('backups')).projects.find((p) => p.key === projectKey)!
    .backups[0]!.id;
  const request = { action: 'restore-backup', projectKey, backupId };
  const nested = join(x.entries[0]!.absolutePath, 'empty');
  mkdirSync(nested);
  x.choose(nested);
  await expect(x.host.run(1, request)).rejects.toThrow('overlaps project');
  expect(readdirSync(nested)).toEqual([]);
});

it('rejects a nonempty restore target before writing and allows a corrected target', async () => {
  const x = await setup();
  const b = x.entries[1]!;
  const backup = (await x.snapshot('backups')).projects.find((p) => p.key === centerProjectKey(b))!
    .backups[0]!;
  const occupied = join(x.root, 'occupied');
  mkdirSync(occupied);
  copyFileSync(join(b.absolutePath, 'project.sqlite'), join(occupied, 'keep.sqlite'));
  const original = readFileSync(join(occupied, 'keep.sqlite'));
  x.choose(occupied);
  const request = {
    action: 'restore-backup',
    projectKey: centerProjectKey(b),
    backupId: backup.id,
  } as const;
  await expect(x.host.run(1, request)).resolves.toEqual({
    status: 'rejected',
    reason: 'destination-not-empty',
    folder: occupied,
  });
  expect(readFileSync(join(occupied, 'keep.sqlite')).equals(original)).toBe(true);
  expect((await x.snapshot('backups')).lastRestore).toBeUndefined();
  const empty = join(x.root, 'corrected');
  mkdirSync(empty);
  x.choose(empty);
  expect((await x.host.run(1, request)).status).toBe('restored');
  resetDesktopSessions();
  const session = openPreparedDesktopSession(empty, [empty]);
  expect(requireDesktopSession(session.sessionId).manuscripts.get(b.manuscriptId)).not.toBeNull();
});

it('rejects even a hidden-file destination before a changed package can mask the input error', async () => {
  const x = await setup();
  const b = x.entries[1]!;
  const backup = (await x.snapshot('backups')).projects.find((p) => p.key === centerProjectKey(b))!
    .backups[0]!;
  const occupied = join(x.root, 'hidden-only');
  mkdirSync(occupied);
  const marker = join(occupied, '.DS_Store');
  writeFileSync(marker, 'keep');
  // A file-picker round trip may outlive the verified catalog snapshot.
  const host = new ProjectCenterHost(
    x.profile,
    async () => {
      writeFileSync(
        join(
          projectBackupDir(x.profile, b.absolutePath),
          `format-${DESKTOP_PROJECT_USER_VERSION}`,
          '2026-12-05.jym',
        ),
        'changed package',
      );
      return occupied;
    },
    async (folder) => openPreparedDesktopSession(folder, [folder]),
  );
  await expect(
    host.run(1, { action: 'restore-backup', projectKey: centerProjectKey(b), backupId: backup.id }),
  ).resolves.toEqual({
    status: 'rejected',
    reason: 'destination-not-empty',
    folder: occupied,
  });
  expect(readFileSync(marker, 'utf8')).toBe('keep');
});

it('reads the package creation time after reopening the catalog, independent of filesystem time', async () => {
  const x = await setup();
  const b = x.entries[1]!;
  const backup = (await x.snapshot('backups')).projects.find((p) => p.key === centerProjectKey(b))!
    .backups[0]!;
  expect(Number.isFinite(Date.parse(backup.createdAt!))).toBe(true);
  utimesSync(
    join(
      projectBackupDir(x.profile, b.absolutePath),
      `format-${DESKTOP_PROJECT_USER_VERSION}`,
      '2026-12-05.jym',
    ),
    new Date(0),
    new Date(0),
  );
  const reopened = new ProjectCenterHost(
    x.profile,
    async () => null,
    async (folder) => openPreparedDesktopSession(folder, [folder]),
  );
  const result = await reopened.run(1, { action: 'list', scope: 'backups' });
  if (result.status !== 'listed') throw new Error('no catalog');
  expect(
    result.snapshot.projects.find((p) => p.key === centerProjectKey(b))!.backups[0]!.createdAt,
  ).toBe(backup.createdAt);
});

it('requires fresh confirmation after restore and re-delete, then allows immediate manual purge', async () => {
  const x = await setup();
  const entry = x.entries[0]!;
  const projectKey = centerProjectKey(entry);
  const current = async () =>
    (await x.snapshot()).projects.find((p) => p.key === projectKey)!.deleted[0]!;
  const purge = { action: 'purge-item', projectKey, kind: 'manuscript', id: entry.manuscriptId };
  const original = await current();
  await x.host.run(1, { ...purge, action: 'restore-item' });
  const project = openConfiguredFixture(entry.absolutePath);
  deleteManuscript(project.db, entry.manuscriptId);
  project.close();
  await expect(x.host.run(1, { ...purge, version: original.version })).rejects.toThrow();
  await expect(x.host.run(1, purge)).rejects.toThrow();
  const latest = await current();
  expect(latest.version).not.toEqual(original.version);
  await x.host.run(1, { ...purge, version: latest.version });
  expect(await current()).toBeUndefined();
});

it('blocks duplicate restores during the chooser and preserves the opening grant if the copy changes identity', async () => {
  const x = await setup();
  const a = x.entries[0]!;
  const b = x.entries[1]!;
  const projectKey = centerProjectKey(a);
  const backupId = (await x.snapshot('backups')).projects.find((p) => p.key === projectKey)!
    .backups[0]!.id;
  const request = { action: 'restore-backup', projectKey, backupId };
  const destination = join(x.root, 'copy');
  mkdirSync(destination);
  let picks = 0;
  const host = new ProjectCenterHost(
    x.profile,
    async () => {
      picks++;
      if (picks === 1) await expect(host.run(1, request)).rejects.toThrow('already in progress');
      return destination;
    },
    async (folder, expected) => openPreparedDesktopSession(folder, [folder], undefined, expected),
  );
  const restored = await host.run(1, request);
  expect(picks).toBe(1);
  if (restored.status !== 'restored') throw new Error('copy missing');
  const open = { action: 'open-restored', token: restored.token, expectedSessionId: null };
  const target = join(destination, 'project.sqlite');
  renameSync(target, target + '.original');
  copyFileSync(join(b.absolutePath, 'project.sqlite'), target);
  await expect(host.run(1, open)).rejects.toThrow('identity changed');
  expect(liveDesktopSession()).toBeNull();
  renameSync(target + '.original', target);
  expect(await host.run(1, open)).toMatchObject({ status: 'opened' });
  await expect(host.run(1, open)).rejects.toThrow('not granted');
});

it('loads backups only on demand and keeps recycle rows out of the backup response', async () => {
  const x = await setup();
  const scan = vi.spyOn(catalog, 'centerBackups');
  try {
    await expect(x.host.run(1, { action: 'list', scope: 'invalid' })).rejects.toThrow(
      'invalid center list scope',
    );
    const bin = await x.snapshot();
    expect(bin.projects.map((row) => [row.deleted.length, row.backups.length])).toEqual([
      [1, 0],
      [1, 0],
    ]);
    expect(scan).not.toHaveBeenCalled();
    const backups = await x.snapshot('backups');
    expect(scan).toHaveBeenCalledTimes(2);
    expect(backups.projects.map((row) => [row.deleted.length, row.backups.length])).toEqual([
      [0, 1],
      [0, 1],
    ]);
  } finally {
    scan.mockRestore();
  }
});
