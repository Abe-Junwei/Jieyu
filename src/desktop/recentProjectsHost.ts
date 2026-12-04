import { createDesktopClient } from '../db/desktop/client';
import { callDesktopSession } from '../db/desktop/desktopCall';
import { desktopSessionFolder } from '../db/desktop/projectSession';
import { RecentProjectsStore } from './skeleton/recentProjects';
import type { RecentProject } from './skeleton/recentProjects';

export type RecentProjectsResult =
  { status: 'ok'; entries: RecentProject[] } | { status: 'unavailable' };

/** Only the live, authorized session may contribute project identity and paths. */
export async function rememberCurrentProject(
  store: RecentProjectsStore,
  sessionId: string,
): Promise<RecentProjectsResult> {
  const folder = desktopSessionFolder(sessionId);
  const client = createDesktopClient({
    desktopCall: async (id, method, args) => callDesktopSession(id, method, args),
  });
  const identity = await client.getProject(sessionId);
  if (identity === null) throw new Error('project is missing');
  // The typed business read is async; reject a switch while that read was pending.
  desktopSessionFolder(sessionId);
  return {
    status: 'ok',
    entries: await store.remember({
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

export function registerRecentProjectsHost(handle: Handle, userDataRoot: string) {
  const store = new RecentProjectsStore(userDataRoot);
  const guarded = async (run: () => Promise<RecentProject[]>): Promise<RecentProjectsResult> => {
    try {
      return { status: 'ok', entries: await run() };
    } catch {
      return { status: 'unavailable' };
    }
  };
  handle('desktop:list-recent-projects', () => guarded(() => store.list()));
  handle('desktop:remember-current-project', async (sessionId: unknown) => {
    if (typeof sessionId !== 'string' || !sessionId) throw new Error('empty session');
    // An expired/unauthorized session is an invocation error, not a preferences warning.
    desktopSessionFolder(sessionId);
    try {
      return await rememberCurrentProject(store, sessionId);
    } catch {
      return { status: 'unavailable' };
    }
  });
  handle('desktop:remove-recent-project', (projectId: unknown, absolutePath: unknown) => {
    if (typeof projectId !== 'string' || !projectId || typeof absolutePath !== 'string') {
      throw new Error('invalid recent project');
    }
    return guarded(() => store.remove(projectId, absolutePath));
  });
  return <T extends { sessionId: string }>(opened: T) => rememberOpenedProject(store, opened);
}
