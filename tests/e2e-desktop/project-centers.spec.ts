import { tabbed } from './fieldwork-flags';
import { capturePanelThemes } from './panel-theme-capture';
import { test, expect, type Page, type ElectronApplication } from '@playwright/test';
import {
  cpSync,
  realpathSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  rmSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, stubFolderDialog } from './project-flow.fixtures';

// Reject before dispatch so the retry can prove the item was not lost or duplicated.
async function failCenterOnce(app: ElectronApplication, action: 'restore-item' | 'purge-item') {
  await app.evaluate((main, wanted) => {
    type Handler = (event: unknown, input: { action: string }) => unknown;
    const handlers = (main as unknown as { ipcMain: { _invokeHandlers: Map<string, Handler> } })
      .ipcMain._invokeHandlers;
    const channel = 'desktop:project-center';
    const original = handlers.get(channel);
    if (!original) throw new Error('Missing project center handler');
    handlers.set(channel, (event, input) => {
      if (input.action !== wanted) return original(event, input);
      handlers.set(channel, original);
      throw new Error('Simulated storage failure');
    });
  }, action);
}

async function createProject(page: Page, app: ElectronApplication, parent: string, title: string) {
  await page
    .locator('.dashboard-project-actions')
    .getByRole('button', { name: 'New project', exact: true })
    .click();
  await page.getByLabel('Project name (required)', { exact: true }).fill(title);
  await stubFolderDialog(app, parent);
  await page.getByRole('button', { name: 'Choose location…', exact: true }).click();
  for (const name of ['Object languages (at least one)', 'Working languages (at least one)']) {
    const input = page.getByRole('combobox', { name, exact: true });
    await input.fill('eng');
    await page.getByRole('option', { name: 'English', exact: true }).click();
    await page.getByRole('button', { name: 'Add 1 language', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
}
async function addThenDelete(page: Page, title: string) {
  await page.getByRole('button', { name: 'New transcript', exact: true }).click();
  await page.getByLabel('Transcript name (required)', { exact: true }).fill(title);
  await page.getByRole('radio', { name: 'No recording', exact: true }).check();
  await page.getByRole('button', { name: 'Create transcript', exact: true }).click();
  await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
  await page.getByRole('link', { name: 'Project', exact: true }).click();
  await page.getByRole('button', { name: title, exact: true }).hover();
  await page.getByRole('button', { name: `Project actions ${title}`, exact: true }).click();
  await page.getByRole('menuitem', { name: 'Move to recycle bin', exact: true }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Move to recycle bin', exact: true })
    .click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.locator('.dashboard-recycle-feedback')).toContainText(
    `Moved “${title}” to the recycle bin.`,
  );
}
async function activeSession(page: Page) {
  return page.evaluate(async () => {
    const r = await (
      window as unknown as {
        jieyuDesktop: { restoreStartupProject(): Promise<{ sessionId?: string }> };
      }
    ).jieyuDesktop.restoreStartupProject();
    return r.sessionId;
  });
}
test('1d-1 global project centers restore B while A stays open and preserve registered projects', async ({}, info) => {
  test.skip(process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED !== '1', 'Dashboard defaults off');
  test.setTimeout(150_000);
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'jieyu-centers-ui-')));
  const parent = join(root, 'projects');
  const profile = join(root, 'profile');
  mkdirSync(parent);
  let app = await launch('centers', profile);
  try {
    let page = await app.firstWindow();
    await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 800));
    const home = await page.locator('.desktop-recent-projects').boundingBox();
    const sidebar = await page.locator('.app-side-pane').boundingBox();
    expect(home!.x).toBeGreaterThanOrEqual(sidebar!.x + sidebar!.width);
    await createProject(page, app, parent, 'Center A');
    await addThenDelete(page, 'Deleted from A');
    await createProject(page, app, parent, 'Center B');
    await expect(page.locator('.dashboard-current-project .dashboard-project-row')).toHaveCount(2);
    await expect(
      page.getByRole('button', { name: 'Recent projects actions', exact: true }),
    ).toHaveCount(0);
    const actions = page.getByRole('button', {
      name: 'Current project actions Center B',
      exact: true,
    });
    if (/^(0|false)$/i.test(process.env.VITE_DESKTOP_PROJECT_CLOSE_ENABLED?.trim() ?? '')) {
      await expect(actions).toHaveCount(0);
    } else {
      await expect(actions).toBeVisible();
      await actions.click();
      await expect(
        page.getByRole('menuitem', { name: 'Close project', exact: true }),
      ).toBeEnabled();
      await page.keyboard.press('Escape');
      await expect(actions).toBeFocused();
    }
    await page
      .locator('.dashboard-current-project')
      .getByRole('button', { name: 'Center A', exact: true })
      .click();
    await expect(page.getByRole('heading', { name: 'Center A', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Project details', exact: true }).click();
    const projectInfo = page.getByRole(tabbed ? 'region' : 'dialog', {
      name: 'Project details',
      exact: true,
    });
    await expect(projectInfo.getByLabel('Name (required)', { exact: true })).toHaveValue(
      'Center A',
    );
    await expect(page.getByRole('heading', { name: 'Center A', exact: true })).toBeVisible();
    await projectInfo
      .getByRole('button', { name: tabbed ? 'Close' : 'Cancel', exact: true })
      .click();
    await page
      .locator('.dashboard-current-project')
      .getByRole('button', { name: 'Center B', exact: true })
      .click();
    await expect(
      page.getByRole('heading', { name: 'Center B', exact: true, level: 1 }),
    ).toBeVisible();
    await addThenDelete(page, 'Deleted from B');
    await app.close();
    app = await launch('centers-reopened', profile);
    page = await app.firstWindow();
    await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 800));
    await expect(
      page.getByRole('heading', { name: 'Center B', exact: true, level: 1 }),
    ).toBeVisible();
    await page
      .locator('.dashboard-recent-section .dashboard-project-list')
      .getByRole('button', { name: 'Center A', exact: true })
      .click();
    await expect(page.getByRole('heading', { name: 'Center A', exact: true })).toBeVisible();
    const session = await activeSession(page);
    const aBytes = readFileSync(join(parent, 'Center A', 'project.sqlite'));
    await expect(page.getByRole('button', { name: 'Project details', exact: true })).toBeVisible();
    await page.screenshot({ path: info.outputPath('sidebar-edit-actions.png') });
    // Keep B registered while inactive. Explicit removal unregisters it under ADR-0177.
    await page
      .locator('.dashboard-project-actions')
      .getByRole('button', { name: 'Recycle bin', exact: true })
      .click();
    await expect(page.getByRole('heading', { name: 'Recycle bin', exact: true })).toBeVisible();
    const b = page.locator('.project-center-item').filter({ hasText: 'Deleted from B' });
    await expect(b).toContainText('Project: Center B');
    await expect(page.locator('.project-center-item')).toHaveCount(2);
    await capturePanelThemes(page.locator('.desktop-project-center'), 'recycle-header');
    await page.screenshot({ path: info.outputPath('global-recycle-cards.png') });
    await b.getByRole('button', { name: 'Restore…', exact: true }).focus();
    await page.keyboard.press('Tab');
    const purge = b.locator('.project-center-icon-action--danger');
    await expect(purge).toBeFocused();
    await expect(purge).not.toHaveAttribute('title');
    await expect(page.locator('.jieyu-icon-tip')).toHaveText('Permanently purge');
    await page.keyboard.press('Escape');
    await expect(purge).toBeFocused();
    await expect(page.locator('.jieyu-icon-tip')).toHaveCount(0);
    await capturePanelThemes(b, 'recycle-card-actions');
    await expect(b.locator('.project-center-item-actions')).toHaveCSS('opacity', '1');
    await expect(purge).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await expect(page.locator('.project-center-items')).toHaveAttribute('data-view', 'list');
    await b.getByRole('button', { name: 'Restore…', exact: true }).click();
    const modal = page.getByRole('dialog', { name: 'Confirm restore', exact: true });
    await capturePanelThemes(modal, 'project-restore');
    await expect(modal).toContainText('Project: Center B');
    await failCenterOnce(app, 'restore-item');
    await modal.getByRole('button', { name: 'Restore…', exact: true }).click();
    const failure = page
      .locator('.desktop-project-center')
      .getByRole('alert')
      .filter({ hasText: 'The result could not be confirmed' });
    await expect(failure).toBeVisible();
    await expect(modal).toHaveCount(0);
    await expect(b).toHaveCount(1);
    await expect(page.locator('.transcription-toast.toast-error')).toHaveCount(0);
    await capturePanelThemes(failure, 'center-restore-failure');
    await failure.getByRole('button').click();
    await expect(failure).toHaveCount(0);
    await b.getByRole('button', { name: 'Restore…', exact: true }).click();
    await modal.getByRole('button', { name: 'Restore…', exact: true }).click();
    await expect(b).toHaveCount(0);
    expect(await activeSession(page)).toBe(session);
    expect(readFileSync(join(parent, 'Center A', 'project.sqlite'))).toEqual(aBytes);
    await expect(page.getByRole('button', { name: 'Backup center', exact: true })).toHaveCount(0);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('tab', { name: 'Backups', exact: true }).click();
    const settings = page.locator('.settings-backups');
    await expect(settings.locator('.settings-backup')).toHaveCount(2);
    const filter = settings.getByRole('combobox', { name: 'Filter projects', exact: true });
    await filter.selectOption({ label: 'Center B' });
    await expect(settings.locator('.settings-backup')).toHaveCount(1);
    await settings.getByRole('button', { name: 'Grid', exact: true }).click();
    await capturePanelThemes(settings, 'backups-header');
    await page.screenshot({ path: info.outputPath('global-backups-cards.png') });
    await settings.getByRole('button', { name: 'List', exact: true }).click();
    await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(960, 720));
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'dark';
      document.documentElement.style.setProperty('--ui-font-scale', '1.4');
    });
    await settings.getByRole('button', { name: 'Restore as a copy', exact: true }).click();
    await expect(
      page.getByRole('dialog', { name: 'Restore this backup?', exact: true }),
    ).toContainText('Project: Center B');
    await page.screenshot({ path: info.outputPath('global-backup-modal-dark-140.png') });
    const occupied = join(root, 'occupied');
    mkdirSync(occupied);
    const marker = join(occupied, 'keep');
    writeFileSync(marker, 'original content');
    await stubFolderDialog(app, occupied);
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Choose empty folder…', exact: true })
      .click();
    await expect(
      page.getByRole('dialog', { name: 'The selected folder is not empty', exact: true }),
    ).toBeVisible();
    await expect(page.getByRole('alert')).toContainText('Restoration has not started');
    expect(readFileSync(marker, 'utf8')).toBe('original content');
    await page.screenshot({ path: info.outputPath('backup-nonempty-dark-140.png') });
    const destination = join(root, 'recovered');
    mkdirSync(destination);
    await stubFolderDialog(app, destination);
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Choose another folder…', exact: true })
      .click();
    await expect(
      page.getByText(`Restored to ${destination}. You can open the recovered copy.`, {
        exact: true,
      }),
    ).toBeVisible();
    expect(await activeSession(page)).toBe(session);
    expect(readFileSync(join(parent, 'Center A', 'project.sqlite'))).toEqual(aBytes);
    await expect(page.locator('.project-center-copy .panel-button--primary')).toBeVisible();
    const copyAction = page.locator('.project-center-copy .panel-button--primary');
    const actionBox = await copyAction.boundingBox();
    for (const notice of await page.locator('.transcription-toast').all()) {
      const noticeBox = await notice.boundingBox();
      if (noticeBox && actionBox)
        expect(actionBox.y + actionBox.height).toBeLessThanOrEqual(noticeBox.y);
    }
    await capturePanelThemes(page.locator('.project-center-copy'), 'backup-copy-result');
    await page.screenshot({ path: info.outputPath('backup-success-dark-140.png') });
    await page.getByRole('button', { name: 'Open restored copy', exact: true }).click();
    await expect(settings).toBeHidden();
    await expect.poll(() => activeSession(page)).not.toBe(session);
    const recent = () =>
      JSON.parse(readFileSync(join(profile, 'preferences', 'recent-projects.json'), 'utf8'))
        .entries[0].absolutePath;
    await expect.poll(recent).toBe(realpathSync(destination));
    await expect(
      page.getByRole('heading', { name: 'Center B', exact: true, level: 1 }),
    ).toBeVisible();
    await app.close();
    app = await launch('centers-copy-reopened', profile);
    page = await app.firstWindow();
    await expect(
      page.getByRole('heading', { name: 'Center B', exact: true, level: 1 }),
    ).toBeVisible();
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('manual purge through the recycle bin survives restart', async () => {
  test.skip(process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED !== '1', 'Dashboard defaults off');
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'jieyu-purge-ui-')));
  const parent = join(root, 'projects');
  const profile = join(root, 'profile');
  mkdirSync(parent);
  let app = await launch('centers-purge', profile);
  try {
    let page = await app.firstWindow();
    await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 800));
    await createProject(page, app, parent, 'Center A');
    await addThenDelete(page, 'Deleted from A');
    const openBin = async () => {
      await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 800));
      await expect(page.getByRole('heading', { name: 'Center A', exact: true })).toBeVisible();
      const toggle = page.locator('.app-left-rail-pane-toggle');
      if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
      await page
        .locator('.dashboard-project-actions')
        .getByRole('button', { name: 'Recycle bin', exact: true })
        .click();
      await expect(page.getByRole('heading', { name: 'Recycle bin', exact: true })).toBeVisible();
    };
    await openBin();
    const a = page.locator('.project-center-item').filter({ hasText: 'Deleted from A' });
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await a.getByRole('button', { name: 'Permanently purge', exact: true }).click();
    const confirmation = page.getByRole('dialog', { name: 'Permanently purge', exact: true });
    await capturePanelThemes(confirmation, 'project-purge');
    await expect(confirmation).toContainText('Deleted from A');
    await failCenterOnce(app, 'purge-item');
    await confirmation.getByRole('button', { name: 'Permanently purge', exact: true }).click();
    const failure = page
      .locator('.desktop-project-center')
      .getByRole('alert')
      .filter({ hasText: 'The result could not be confirmed' });
    await expect(failure).toBeVisible();
    await expect(confirmation).toHaveCount(0);
    await expect(a).toHaveCount(1);
    await expect(page.locator('.transcription-toast.toast-error')).toHaveCount(0);
    await capturePanelThemes(failure, 'center-purge-failure');
    await failure.getByRole('button').click();
    await expect(failure).toHaveCount(0);
    await a.getByRole('button', { name: 'Permanently purge', exact: true }).click();
    await confirmation.getByRole('button', { name: 'Permanently purge', exact: true }).click();
    await expect(a).toHaveCount(0);
    await app.close();
    app = await launch('centers-purge-reopened', profile);
    page = await app.firstWindow();
    await openBin();
    await expect(page.getByText('The recycle bin is empty', { exact: true })).toBeVisible();
    await capturePanelThemes(page.locator('.desktop-project-center'), 'recycle-empty');
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('backup list remains dismissible and a lost restore receipt never repeats the write', async () => {
  test.skip(process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED !== '1', 'Dashboard harness');
  const root = mkdtempSync(join(tmpdir(), 'center-latency-'));
  const original = join(root, 'original');
  const destination = join(root, 'copy');
  cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, original, { recursive: true });
  rmSync(join(original, '.jieyu.lock'), { recursive: true, force: true });
  mkdirSync(destination);
  const app = await launch('backup-latency');
  try {
    const page = await app.firstWindow();
    await stubFolderDialog(app, original);
    await page.locator('main').getByRole('button', { name: 'Open project…', exact: true }).click();
    await expect(page.locator('.dashboard-item').first()).toBeVisible();
    await app.evaluate((main) => {
      type Handler = (event: unknown, input: { action: string; scope?: string }) => unknown;
      const handlers = (main as unknown as { ipcMain: { _invokeHandlers: Map<string, Handler> } })
        .ipcMain._invokeHandlers;
      const channel = 'desktop:project-center';
      const original = handlers.get(channel)!;
      const state = globalThis as { releaseScan?: () => void; restores?: number };
      let paused = true;
      const pending: Array<() => void> = [];
      state.restores = 0;
      handlers.set(channel, async (event, input) => {
        if (paused && input.action === 'list' && input.scope === 'backups') {
          return new Promise((_resolve, reject) => {
            pending.push(() => reject(new Error('Late list failure')));
            state.releaseScan = () => {
              paused = false;
              for (const fail of pending.splice(0)) fail();
            };
          });
        }
        if (input.action !== 'restore-backup') return original(event, input);
        state.restores!++;
        const result = (await original(event, input)) as { status: string };
        if (result.status !== 'restored') return result;
        throw new Error('Lost restore reply');
      });
    });
    const settings = page.getByRole('button', { name: 'Settings', exact: true });
    const backups = page.getByRole('tab', { name: 'Backups', exact: true });
    await settings.click();
    await backups.click();
    await expect
      .poll(() => app.evaluate(() => !!(globalThis as { releaseScan?: unknown }).releaseScan))
      .toBe(true);
    await expect(page.locator('.settings-backups')).toHaveAttribute('aria-busy', 'true');
    await page.keyboard.press('Escape');
    await expect(settings).toBeFocused();
    await app.evaluate(() => (globalThis as unknown as { releaseScan(): void }).releaseScan());
    await settings.click();
    await backups.click();
    const restore = page.getByRole('button', { name: 'Restore as a copy', exact: true });
    await expect(restore).toBeEnabled();
    await restore.click();
    await stubFolderDialog(app, destination);
    await page.getByRole('button', { name: 'Choose empty folder…', exact: true }).click();
    const section = page.locator('.settings-backups');
    await expect(section.getByRole('alert')).toBeVisible();
    const open = section.getByRole('button', { name: 'Open restored copy', exact: true });
    await expect(open).toBeEnabled();
    await section.getByRole('button', { name: 'Retry', exact: true }).click();
    await expect(section.getByRole('alert')).toHaveCount(0);
    await expect(open).toBeEnabled();
    expect(await app.evaluate(() => (globalThis as { restores?: number }).restores)).toBe(1);
    const before = await activeSession(page);
    await open.click();
    await expect(section).toBeHidden();
    await expect.poll(() => activeSession(page)).not.toBe(before);
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
