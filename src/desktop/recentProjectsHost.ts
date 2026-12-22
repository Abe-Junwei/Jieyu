import { createDesktopClient } from '../db/desktop/client';
import { callDesktopSession } from '../db/desktop/desktopCall';
import {
  desktopSessionFolder,
  desktopSessionEpoch,
  lastClosedDesktopSession,
  liveDesktopSession,
  openPreparedDesktopSession,
} from '../db/desktop/projectSession';
import { projectBackupDir } from './skeleton/userDataLayout';
import { RecentProjectsStore } from './skeleton/recentProjects';
import type { RecentProject } from './skeleton/recentProjects';
import fs from 'node:fs/promises';
import {
  assertExistingProjectIdentity,
  readExistingProjectIdentity,
} from '../db/desktop/openProject';
import { releaseProjectLock, tryAcquireProjectLock } from './skeleton/projectLock';

export type RecentProjectsResult =
  { status: 'ok'; entries: RecentProject[] } | { status: 'unavailable' };

export type RecentProjectStartupResult =
  | { status: 'release-pending'; sessionId: string }
  | { status: 'opened'; sessionId: string; recentProjectsUnavailable?: true }
  | { status: 'skipped'; sessionId?: string }
  | {
      status: 'failed';
      projectId?: string;
      absolutePath?: string;
      reason:
        | 'preferences-unavailable'
        | 'identity-changed'
        | 'busy'
        | 'missing'
        | 'incompatible'
        | 'open-failed';
    };

/** Only the live, authorized session may contribute project identity and paths. */
export async function rememberCurrentProject(
  store: RecentProjectsStore,
  sessionId: string,
  refreshOnly = false,
): Promise<RecentProjectsResult> {
  const folder = desktopSessionFolder(sessionId);
  const client = createDesktopClient({
    desktopCall: async (id, method, args) => callDesktopSession(id, method, args),
  });
  const identity = await client.getProject(sessionId);
  if (identity === null) throw new Error('project is missing');
  // The typed business read is async; reject a switch while that read was pending.
  desktopSessionFolder(sessionId);
  await store.registry().remember({
    projectId: identity.id,
    absolutePath: folder,
    displayTitle: identity.title,
    lastOpenedAt: new Date().toISOString(),
  });
  return {
    status: 'ok',
    entries: refreshOnly
      ? await store.refreshTitle(identity.id, folder, identity.title)
      : await store.remember({
          projectId: identity.id,
          absolutePath: folder,
          displayTitle: identity.title,
          lastOpenedAt: new Date().toISOString(),
        }),
  };
}

type Handle = (channel: string, listener: (...args: unknown[]) => unknown) => void;

export async function rememberOpenedProject<T extends { sessionId: string }>(
  store: RecentProjectsStore,
  opened: T,
): Promise<T & { recentProjectsUnavailable?: true }> {
  let unavailable = false;
  try {
    await rememberCurrentProject(store, opened.sessionId);
  } catch {
    unavailable = true;
  }
  // Preference I/O must neither fail a valid open nor return an expired session after a switch.
  desktopSessionFolder(opened.sessionId);
  return unavailable ? { ...opened, recentProjectsUnavailable: true } : opened;
}

export function registerRecentProjectsHost(
  handle: Handle,
  userDataRoot: string,
  onOpened: (sessionId: string) => void | Promise<void> = () => undefined,
  chooseRelocation: () => Promise<string | null> = async () => null,
) {
  const store = new RecentProjectsStore(userDataRoot);
  const guarded = async (run: () => Promise<RecentProject[]>): Promise<RecentProjectsResult> => {
    try {
      return { status: 'ok', entries: await run() };
    } catch {
      return { status: 'unavailable' };
    }
  };
  handle('desktop:list-recent-projects', () => guarded(() => store.list()));
  handle('desktop:choose-existing-project', async (expectedSessionId: unknown) => {
    if (expectedSessionId !== null && typeof expectedSessionId !== 'string')
      throw new Error('invalid session');
    const epoch = desktopSessionEpoch();
    const assertCurrent = () => {
      if (
        desktopSessionEpoch() !== epoch ||
        (liveDesktopSession()?.sessionId ?? null) !== expectedSessionId
      )
        throw new Error('project session changed');
    };
    assertCurrent();
    const picked = await chooseRelocation();
    if (picked === null) return { cancelled: true };
    const folder = await fs.realpath(picked);
    const live = liveDesktopSession();
    const liveFolder = live === null ? null : await fs.realpath(live.folder).catch(() => null);
    assertCurrent();
    if (live && liveFolder === folder) {
      await onOpened(live.sessionId);
      return rememberOpenedProject(store, { sessionId: live.sessionId });
    }
    if (!tryAcquireProjectLock(folder, { createFolder: false }).ok)
      throw new Error('project folder is busy');
    let projectId: string;
    try {
      projectId = readExistingProjectIdentity(folder);
    } finally {
      releaseProjectLock(folder, 'temporary');
    }
    assertCurrent();
    const opened = openPreparedDesktopSession(
      folder,
      [folder],
      { dir: projectBackupDir(userDataRoot, folder) },
      projectId,
    );
    await onOpened(opened.sessionId);
    return rememberOpenedProject(store, opened);
  });

  handle('desktop:relocate-recent-project', async (projectId: unknown, previousPath: unknown) => {
    try {
      if (typeof projectId !== 'string' || typeof previousPath !== 'string')
        throw new Error('invalid recent project');
      const epoch = desktopSessionEpoch();
      const entry = (await store.list()).find(
        (row) => row.projectId === projectId && row.absolutePath === previousPath,
      );
      if (!entry) throw new Error('recent project is missing');
      if (desktopSessionEpoch() !== epoch) throw new Error('project session changed');
      const picked = await chooseRelocation();
      if (picked === null) return { status: 'cancelled' };
      const folder = await fs.realpath(picked);
      const live = liveDesktopSession();
      const liveFolder = live === null ? null : await fs.realpath(live.folder);
      if (desktopSessionEpoch() !== epoch) throw new Error('project session changed');
      const alreadyHeld = liveFolder === folder;
      if (!alreadyHeld && !tryAcquireProjectLock(folder, { createFolder: false }).ok)
        throw new Error('project folder is busy');
      try {
        assertExistingProjectIdentity(folder, projectId);
        const registry = store.registry();
        await registry.seed(await store.list());
        await registry.relocate(projectId, previousPath, folder);
        const entries = await store.relocate(projectId, previousPath, folder);
        return { status: 'ok', entries };
      } finally {
        if (!alreadyHeld) releaseProjectLock(folder, 'temporary');
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      const safe = [
        'invalid recent project',
        'recent project is missing',
        'recent project identity changed',
        'recent project file is missing',
        'project session changed',
        'project folder is busy',
        'recent project location is already recorded',
        'recent projects location is inside project',
      ];
      throw new Error(safe.includes(message) ? message : 'recent project relocation failed');
    }
  });
  const openRecent = async (
    projectId: unknown,
    absolutePath: unknown,
    expectedSessionId: unknown,
    expectedEpoch = desktopSessionEpoch(),
  ) => {
    if (
      typeof projectId !== 'string' ||
      typeof absolutePath !== 'string' ||
      (expectedSessionId !== null && typeof expectedSessionId !== 'string')
    ) {
      throw new Error('invalid recent project');
    }
    const assertCurrent = () => {
      if (
        desktopSessionEpoch() !== expectedEpoch ||
        (liveDesktopSession()?.sessionId ?? null) !== expectedSessionId
      )
        throw new Error('project session changed');
    };
    assertCurrent();
    const matches = (row: RecentProject) =>
      row.projectId === projectId && row.absolutePath === absolutePath;
    const entry =
      (await store.list()).find(matches) ?? (await store.registry().list()).find(matches);
    if (!entry) throw new Error('recent project is missing');
    assertCurrent();
    const opened = openPreparedDesktopSession(
      entry.absolutePath,
      [entry.absolutePath],
      {
        dir: projectBackupDir(userDataRoot, entry.absolutePath),
      },
      entry.projectId,
    );
    await onOpened(opened.sessionId);
    return rememberOpenedProject(store, opened);
  };
  handle('desktop:open-recent-project', (id, folder, sessionId) =>
    openRecent(id, folder, sessionId),
  );

  let startup: Promise<RecentProjectStartupResult> | undefined;
  const skipped = (): RecentProjectStartupResult => {
    const current = liveDesktopSession();
    return current ? { status: 'skipped', sessionId: current.sessionId } : { status: 'skipped' };
  };
  handle('desktop:restore-startup-project', async () => {
    if (startup === undefined) {
      startup = (async (): Promise<RecentProjectStartupResult> => {
        if (liveDesktopSession() !== null || lastClosedDesktopSession() !== null)
          return { status: 'skipped' };
        const epoch = desktopSessionEpoch();
        let first: RecentProject | undefined;
        try {
          first = (await store.list())[0];
        } catch {
          return { status: 'failed', reason: 'preferences-unavailable' };
        }
        if (desktopSessionEpoch() !== epoch || liveDesktopSession() !== null)
          return { status: 'skipped' };
        if (first === undefined) return { status: 'skipped' };
        try {
          return {
            status: 'opened',
            ...(await openRecent(first.projectId, first.absolutePath, null, epoch)),
          };
        } catch (error) {
          const message = error instanceof Error ? error.message : '';
          const reason = message.includes('identity changed')
            ? 'identity-changed'
            : message.includes('busy')
              ? 'busy'
              : /missing|ENOENT/.test(message)
                ? 'missing'
                : message.includes('not a Jieyu project library')
                  ? 'incompatible'
                  : 'open-failed';
          return {
            status: 'failed',
            reason,
            projectId: first.projectId,
            absolutePath: first.absolutePath,
          };
        }
      })();
    }
    const result = await startup;
    if (result.status === 'skipped') return skipped();
    if (result.status === 'opened' && liveDesktopSession()?.sessionId !== result.sessionId) {
      return skipped();
    }
    if (result.status === 'failed' && liveDesktopSession() !== null) return skipped();
    return result;
  });
  handle('desktop:remember-current-project', async (sessionId: unknown, refreshOnly: unknown) => {
    if (refreshOnly !== undefined && refreshOnly !== true)
      throw new Error('invalid recent refresh');
    if (typeof sessionId !== 'string' || !sessionId) throw new Error('empty session');
    // An expired/unauthorized session is an invocation error, not a preferences warning.
    desktopSessionFolder(sessionId);
    try {
      return await rememberCurrentProject(store, sessionId, refreshOnly === true);
    } catch {
      return { status: 'unavailable' };
    }
  });
  handle('desktop:remove-recent-project', (projectId: unknown, absolutePath: unknown) => {
    if (typeof projectId !== 'string' || !projectId || typeof absolutePath !== 'string') {
      throw new Error('invalid recent project');
    }
    // Explicit removal also unregisters (ADR-0177); recent-cap eviction keeps registration.
    // Registry goes first so a failed recent write is re-seeded instead of leaving an orphan.
    return guarded(async () => {
      await store.registry().remove(projectId, absolutePath);
      return store.remove(projectId, absolutePath);
    });
  });
  return <T extends { sessionId: string }>(opened: T) => rememberOpenedProject(store, opened);
}
