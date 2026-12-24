import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vitest';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';
import { openProject } from './openProject';

export function registrationProject() {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-registration-'));
  let opened: ReturnType<typeof openProject> = openConfiguredFixture(folder);
  onTestFinished(() => {
    opened.close();
    rmSync(folder, { recursive: true, force: true });
  });
  const { id } = opened.db.prepare('SELECT id FROM project').get() as { id: string };
  return {
    folder,
    scopeId: `project/${id}` as const,
    get db() {
      return opened.db;
    },
    reopen() {
      opened.close();
      opened = openProject(folder);
      return opened.db;
    },
  };
}
