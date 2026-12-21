import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { releaseProjectLock, tryAcquireProjectLock } from './skeleton/projectLock';

export type ProjectContentView = 'cards' | 'list';
export interface WorkspaceViewResult {
  view: ProjectContentView;
  available: boolean;
}

/** Local appearance preference, never project data. Corrupt/unknown files stay untouched. */
export class WorkspaceViewStore {
  private readonly file: string;
  private pending: Promise<unknown> = Promise.resolve();
  constructor(root: string) {
    this.file = path.join(root, 'preferences', 'workspace-view.json');
  }
  async read(): Promise<WorkspaceViewResult> {
    try {
      const value: unknown = JSON.parse(await fs.readFile(this.file, 'utf8'));
      if (
        !value ||
        typeof value !== 'object' ||
        !('schemaVersion' in value) ||
        value.schemaVersion !== 1 ||
        !('projectContentView' in value) ||
        (value.projectContentView !== 'cards' && value.projectContentView !== 'list')
      )
        throw new Error('invalid preference');
      return { view: value.projectContentView, available: true };
    } catch (error) {
      return {
        view: 'cards',
        available:
          typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT',
      };
    }
  }
  write(view: unknown): Promise<WorkspaceViewResult> {
    if (view !== 'cards' && view !== 'list')
      return Promise.resolve({ view: 'cards', available: false });
    const run = async (): Promise<WorkspaceViewResult> => {
      const folder = path.dirname(this.file);
      if (!tryAcquireProjectLock(folder).ok) return { view, available: false };
      const temporary = `${this.file}.${randomUUID()}.tmp`;
      let owned = false;
      try {
        if (!(await this.read()).available) return { view, available: false };
        const handle = await fs.open(temporary, 'wx', 0o600);
        owned = true;
        try {
          await handle.writeFile(
            JSON.stringify({ schemaVersion: 1, projectContentView: view }) + '\n',
          );
          await handle.sync();
        } finally {
          await handle.close();
        }
        await fs.rename(temporary, this.file);
        if (process.platform !== 'win32') {
          const directory = await fs.open(folder, 'r');
          try {
            await directory.sync();
          } finally {
            await directory.close();
          }
        }
        return { view, available: true };
      } catch {
        return { view, available: false };
      } finally {
        if (owned) await fs.rm(temporary, { force: true }).catch(() => undefined);
        releaseProjectLock(folder, 'temporary');
      }
    };
    const next = this.pending.then(run, run);
    this.pending = next;
    return next;
  }
}
