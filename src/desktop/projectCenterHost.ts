import { createHash, randomUUID } from 'node:crypto';
import { realpathSync, readdirSync } from 'node:fs';
import { RecentProjectsStore, type RecentProject } from './skeleton/recentProjects';
import { centerBackups, checkRestoreLocation } from './projectCenterBackups';
import { assertExistingProjectIdentity } from '../db/desktop/openProject';
import {
  purgeProjectCenterItem,
  readProjectCenter,
  restoreProjectCenterItem,
} from '../db/desktop/projectCenterAccess';
import type { MediaTrash } from '../db/desktop/mediaCleanup';
import { liveDesktopSession } from '../db/desktop/projectSession';
import type {
  CenterProject,
  ProjectCenterRequest,
  ProjectCenterResult,
  RecycleKind,
} from './projectCenterTypes';

export function centerProjectKey(entry: RecentProject): string {
  return createHash('sha256').update(`${entry.projectId}\0${entry.absolutePath}`).digest('hex');
}
function request(raw: unknown): ProjectCenterRequest {
  if (!raw || typeof raw !== 'object') throw new Error('invalid center request');
  const value = raw as Record<string, unknown>;
  const text = (key: string) =>
    typeof value[key] === 'string' && value[key].length > 0 && value[key].length < 512;
  if (value.action === 'list') {
    const scope = value.scope === undefined ? 'recycle' : value.scope;
    if (scope !== 'recycle' && scope !== 'backups') throw new Error('invalid center list scope');
    return { action: 'list', scope };
  }
  if (
    value.action === 'open-restored' &&
    text('token') &&
    (value.expectedSessionId === null || text('expectedSessionId'))
  )
    return {
      action: 'open-restored',
      token: value.token as string,
      expectedSessionId: value.expectedSessionId as string | null,
    };
  if (!text('projectKey')) throw new Error('invalid center request');
  const projectKey = value.projectKey as string;
  if (value.action === 'relocate') return { action: 'relocate', projectKey };
  if (value.action === 'restore-backup' && text('backupId'))
    return { action: 'restore-backup', projectKey, backupId: value.backupId as string };
  if (
    value.action === 'restore-item' &&
    text('id') &&
    ['manuscript', 'layer', 'recording', 'asset'].includes(String(value.kind))
  ) {
    const raw = value.defaultConflict;
    let defaultConflict: Extract<
      ProjectCenterRequest,
      { action: 'restore-item' }
    >['defaultConflict'];
    if (raw !== undefined) {
      if (
        value.kind !== 'layer' ||
        raw === null ||
        typeof raw !== 'object' ||
        !('choice' in raw) ||
        (raw.choice !== 'keep' && raw.choice !== 'replace') ||
        !('expectedId' in raw) ||
        typeof raw.expectedId !== 'string' ||
        !raw.expectedId
      )
        throw new Error('invalid layer default restore choice');
      defaultConflict = { choice: raw.choice, expectedId: raw.expectedId };
    }
    return {
      action: 'restore-item',
      projectKey,
      id: value.id as string,
      kind: value.kind as RecycleKind,
      ...(defaultConflict ? { defaultConflict } : {}),
    };
  }
  if (
    value.action === 'purge-item' &&
    text('id') &&
    (value.kind === 'asset' || value.kind === 'manuscript')
  ) {
    const version = value.version;
    if (!version || typeof version !== 'object') throw new Error('missing purge version');
    const { generation, revision } = version as Record<string, unknown>;
    if (
      typeof generation !== 'number' ||
      !Number.isSafeInteger(generation) ||
      generation < 0 ||
      (value.kind === 'manuscript'
        ? revision !== null
        : typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0)
    )
      throw new Error('invalid purge version');
    return {
      action: 'purge-item',
      projectKey,
      kind: value.kind,
      id: value.id as string,
      version: { generation, revision: typeof revision === 'number' ? revision : null },
    };
  }
  throw new Error('invalid center request');
}
function failure(error: unknown): CenterProject['status'] {
  const message = error instanceof Error ? error.message : '';
  return /busy/.test(message)
    ? 'busy'
    : /identity changed/.test(message)
      ? 'identity'
      : /ENOENT|missing/.test(message)
        ? 'missing'
        : 'failed';
}

/** Main-only catalog authority; independent access never adopts a new active session. */
export class ProjectCenterHost {
  private readonly recent: RecentProjectsStore;
  private readonly registry: RecentProjectsStore;
  private readonly backupActions = new Set<number>();
  private readonly copies = new Map<
    string,
    { owner: number; projectId: string; folder: string; projectKey: string; backupId: string }
  >();
  constructor(
    private readonly root: string,
    private readonly chooseFolder: () => Promise<string | null>,
    private readonly openCopy: (
      folder: string,
      expectedProjectId: string,
    ) => Promise<{ sessionId: string }>,
    private readonly trash?: MediaTrash,
  ) {
    this.recent = new RecentProjectsStore(root);
    this.registry = this.recent.registry();
  }
  private async entries() {
    await this.registry.seed(await this.recent.list());
    return this.registry.list();
  }
  async run(owner: number, raw: unknown): Promise<ProjectCenterResult> {
    const input = request(raw);
    if (input.action === 'open-restored') {
      const copy = this.copies.get(input.token);
      if (!copy || copy.owner !== owner) throw new Error('restored project is not granted');
      if ((liveDesktopSession()?.sessionId ?? null) !== input.expectedSessionId)
        throw new Error('project session changed');
      if (this.backupActions.has(owner)) throw new Error('backup restore already in progress');
      this.backupActions.add(owner);
      try {
        if (realpathSync(copy.folder) !== copy.folder)
          throw new Error('restored project location changed');
        assertExistingProjectIdentity(copy.folder, copy.projectId);
        const opened = await this.openCopy(copy.folder, copy.projectId);
        this.copies.delete(input.token);
        return { status: 'opened', ...opened };
      } finally {
        this.backupActions.delete(owner);
      }
    }
    const entries = await this.entries();
    if (input.action === 'list') {
      const projects: CenterProject[] = await Promise.all(
        entries.map(async (entry) => {
          const row: CenterProject = {
            key: centerProjectKey(entry),
            projectId: entry.projectId,
            location: entry.absolutePath,
            title: entry.displayTitle,
            status: 'ready',
            backupStatus: 'ready',
            deleted: [],
            backups: [],
          };
          try {
            Object.assign(row, readProjectCenter(entry, input.scope));
          } catch (error) {
            row.status = failure(error);
          }
          if (input.scope === 'recycle') return row;
          const catalog = await centerBackups(this.root, entry);
          row.backups = catalog.backups.map(({ item }) => item);
          if (catalog.failed) row.backupStatus = 'failed';
          return row;
        }),
      );
      const previous =
        input.scope === 'backups' && [...this.copies].find(([, copy]) => copy.owner === owner);
      return {
        status: 'listed',
        snapshot: {
          projects,
          ...(previous
            ? {
                lastRestore: {
                  token: previous[0],
                  folder: previous[1].folder,
                  projectKey: previous[1].projectKey,
                  backupId: previous[1].backupId,
                },
              }
            : {}),
        },
      };
    }
    const entry = entries.find((row) => centerProjectKey(row) === input.projectKey);
    if (!entry) throw new Error('project is not registered');
    if (input.action === 'restore-item') {
      const affectedSessionId = restoreProjectCenterItem(
        entry,
        input.kind,
        input.id,
        input.defaultConflict,
      );
      return { status: 'done', ...(affectedSessionId ? { affectedSessionId } : {}) };
    }
    if (input.action === 'purge-item') {
      const affectedSessionId = await purgeProjectCenterItem(
        entry,
        input.kind,
        input.id,
        input.version,
        this.trash,
      );
      return { status: 'done', ...(affectedSessionId ? { affectedSessionId } : {}) };
    }
    if (input.action === 'relocate') {
      const picked = await this.chooseFolder();
      if (!picked) return { status: 'cancelled' };
      const folder = realpathSync(picked);
      readProjectCenter({ ...entry, absolutePath: folder });
      await this.registry.relocate(entry.projectId, entry.absolutePath, folder);
      if (
        (await this.recent.list()).some(
          (row) => row.projectId === entry.projectId && row.absolutePath === entry.absolutePath,
        )
      )
        await this.recent.relocate(entry.projectId, entry.absolutePath, folder);
      return { status: 'done', relocatedFrom: entry.absolutePath, relocatedTo: folder };
    }
    if (this.backupActions.has(owner)) throw new Error('backup restore already in progress');
    this.backupActions.add(owner);
    try {
      return await this.restore(owner, entry, input);
    } finally {
      this.backupActions.delete(owner);
    }
  }
  private async restore(
    owner: number,
    entry: RecentProject,
    input: Extract<ProjectCenterRequest, { action: 'restore-backup' }>,
  ): Promise<ProjectCenterResult> {
    const backup = (await centerBackups(this.root, entry)).backups.find(
      ({ item }) => item.id === input.backupId,
    );
    if (!backup) throw new Error('backup is missing');
    const selectedDestination = await this.chooseFolder();
    if (!selectedDestination) return { status: 'cancelled' };
    const destination = realpathSync(selectedDestination);
    // Reject the chosen input before package parsing; keep the importer check for races.
    if (readdirSync(destination).length > 0)
      return { status: 'rejected', reason: 'destination-not-empty', folder: destination };
    const entries = await this.entries();
    const active = liveDesktopSession();
    const extra = Array.from(this.copies.values(), (copy) => copy.folder);
    if (active) extra.push(active.folder);
    checkRestoreLocation(this.root, [entry, ...entries], destination, extra);
    try {
      await backup.restore(destination);
    } catch (error) {
      if (
        error instanceof Error &&
        /^(import|restore) destination is not empty$/.test(error.message)
      )
        return { status: 'rejected', reason: 'destination-not-empty', folder: destination };
      throw error;
    }
    for (const [key, copy] of this.copies) if (copy.owner === owner) this.copies.delete(key);
    const token = randomUUID();
    this.copies.set(token, {
      owner,
      projectId: entry.projectId,
      folder: destination,
      projectKey: input.projectKey,
      backupId: input.backupId,
    });
    return { status: 'restored', token, folder: destination };
  }
}
