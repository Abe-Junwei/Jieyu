import { test, expect, type Page } from '@playwright/test';
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
} from './project-flow.fixtures';

async function list(page: Page) {
  return page.evaluate(() =>
    (
      window as unknown as { jieyuDesktop: Required<DesktopReadHost> }
    ).jieyuDesktop.listRecentProjects(),
  );
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1d-1 recent projects host persists across restart without changing project ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('desktop project fixture missing');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-1d1-recent-'));
    let project = join(root, 'project');
    const profile = join(root, 'profile');
    cpSync(seed, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
    let app = await launch(`1d1-recent-${locale}`, profile, undefined, undefined, locale);
    try {
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      let page = await app.firstWindow();
      expect(await list(page)).toEqual({ status: 'ok', entries: [] });
      // desktop-selector-locale: exercise the existing open-folder action in both supported locales.
      await page
        .locator('main')
        .getByRole('button', {
          name: /^(Open folder|打开文件夹|Open project…|打开项目…)$/,
          exact: true,
        })
        .click();
      await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
      const sessionId = await chosenSessionId(app);
      const automatic = await list(page);
      expect(automatic.status).toBe('ok');
      if (automatic.status !== 'ok') throw new Error('automatic recording failed');
      expect(automatic.entries).toHaveLength(1);
      const before = readFileSync(join(project, 'project.sqlite'));
      const saved = await page.evaluate(
        (id) =>
          (
            window as unknown as { jieyuDesktop: Required<DesktopReadHost> }
          ).jieyuDesktop.rememberCurrentProject(id),
        sessionId,
      );
      expect(saved.status).toBe('ok');
      if (saved.status !== 'ok' || !saved.entries[0]) throw new Error('recent project missing');
      expect(saved.entries[0].displayTitle).not.toEqual({});
      expect(readFileSync(join(project, 'project.sqlite'))).toEqual(before);
      let recent = saved.entries[0];
      await app.close();
      const moved = join(root, 'moved-project');
      renameSync(project, moved);
      project = moved;
      app = await launch(`1d1-recent-reopen-${locale}`, profile, undefined, undefined, locale);
      page = await app.firstWindow();
      expect(await list(page)).toEqual(saved);
      const startup = await page.evaluate(() =>
        (
          window as unknown as { jieyuDesktop: Required<DesktopReadHost> }
        ).jieyuDesktop.restoreStartupProject(),
      );
      expect(startup).toMatchObject({
        status: 'failed',
        reason: 'missing',
        projectId: recent.projectId,
        absolutePath: recent.absolutePath,
      });
      await stubFolderDialog(app, project);
      const relocated = await page.evaluate(
        (entry) =>
          (
            window as unknown as { jieyuDesktop: Required<DesktopReadHost> }
          ).jieyuDesktop.relocateRecentProject(entry.projectId, entry.absolutePath),
        recent,
      );
      if (relocated.status !== 'ok' || !relocated.entries[0]) throw new Error('relocation failed');
      expect(relocated.entries[0].lastOpenedAt).toBe(recent.lastOpenedAt);
      recent = relocated.entries[0];
      const openedRecent = await page.evaluate(
        (entry) =>
          (
            window as unknown as { jieyuDesktop: Required<DesktopReadHost> }
          ).jieyuDesktop.openRecentProject(entry.projectId, entry.absolutePath, null),
        recent,
      );
      const identity = await page.evaluate(
        (id) =>
          (
            window as unknown as { jieyuDesktop: Required<DesktopReadHost> }
          ).jieyuDesktop.desktopCall(id, 'project.get', {}),
        openedRecent.sessionId,
      );
      expect(identity).toMatchObject({ id: recent.projectId });
      expect(
        await page.evaluate(
          (entry) =>
            (
              window as unknown as { jieyuDesktop: Required<DesktopReadHost> }
            ).jieyuDesktop.removeRecentProject(entry.projectId, entry.absolutePath),
          recent,
        ),
      ).toEqual({ status: 'ok', entries: [] });
      expect(existsSync(join(project, 'project.sqlite'))).toBe(true);
      expect(readFileSync(join(project, 'project.sqlite'))).toEqual(before);
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
