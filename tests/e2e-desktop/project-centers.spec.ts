import { test, expect, type Page, type ElectronApplication } from '@playwright/test';
import { realpathSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, stubFolderDialog } from './project-flow.fixtures';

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
    await input.press('Escape');
  }
  await page.getByRole('button', { name: 'Create project', exact: true }).click();
  await expect(page.getByRole('heading', { name: title, exact: true })).toBeVisible();
}
async function addThenDelete(page: Page, title: string) {
  await page.getByRole('button', { name: 'New manuscript', exact: true }).click();
  await page.getByLabel('Manuscript name (required)', { exact: true }).fill(title);
  await page.getByRole('radio', { name: 'No recording', exact: true }).check();
  await page
    .getByLabel('Starting text layer name (required)', { exact: true })
    .fill('Transcription');
  await page.getByRole('button', { name: 'Create manuscript', exact: true }).click();
  await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
  await page.getByRole('link', { name: 'Home', exact: true }).click();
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
    await page
      .getByRole('button', { name: 'Current project actions Center B', exact: true })
      .click();
    const openedMenu = ['Open', 'Project details', 'View saved location…'];
    await expect(page.getByRole('menuitem')).toHaveText(openedMenu);
    await page.screenshot({ path: info.outputPath('current-project-menu.png') });
    await page.keyboard.press('Escape');
    const otherRow = page
      .locator('.dashboard-current-project .dashboard-project-row')
      .filter({ has: page.getByRole('button', { name: 'Center A', exact: true }) });
    await otherRow.click({ button: 'right' });
    await expect(page.getByRole('menuitem')).toHaveText(openedMenu);
    await page.screenshot({ path: info.outputPath('other-project-menu.png') });
    await page.getByRole('menuitem', { name: 'Project details', exact: true }).click();
    const projectInfo = page.getByRole('dialog');
    await expect(projectInfo.getByLabel('Name (required)', { exact: true })).toHaveValue(
      'Center A',
    );
    await expect(page.getByRole('heading', { name: 'Center A', exact: true })).toBeVisible();
    await projectInfo.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page
      .locator('.dashboard-current-project')
      .getByRole('button', { name: 'Center B', exact: true })
      .click();
    await expect(page.getByRole('heading', { name: 'Center B', exact: true })).toBeVisible();
    await addThenDelete(page, 'Deleted from B');
    await app.close();
    app = await launch('centers-reopened', profile);
    page = await app.firstWindow();
    await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 800));
    await expect(page.getByRole('heading', { name: 'Center B', exact: true })).toBeVisible();
    await page
      .locator('.dashboard-recent-section .dashboard-project-list')
      .getByRole('button', { name: 'Center A', exact: true })
      .click();
    await expect(page.getByRole('heading', { name: 'Center A', exact: true })).toBeVisible();
    const session = await activeSession(page);
    const aBytes = readFileSync(join(parent, 'Center A', 'project.sqlite'));
    await page.getByRole('button', { name: 'Project actions Center B', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Remove from recent projects…', exact: true }).click();
    await page
      .getByRole('dialog')
      .getByRole('button', { name: 'Remove recent record', exact: true })
      .click();
    await expect(
      page
        .locator('.dashboard-recent-section .dashboard-project-list')
        .getByRole('button', { name: 'Center B', exact: true }),
    ).toHaveCount(0);
    await page
      .getByRole('button', { name: 'Current project actions Center A', exact: true })
      .click();
    await expect(
      page.getByRole('menuitem', { name: 'Remove from recent projects…', exact: true }),
    ).toHaveCount(0);
    await expect(page.getByRole('menuitem', { name: 'Recycle bin', exact: true })).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page
      .locator('.dashboard-project-actions')
      .getByRole('button', { name: 'Recycle bin', exact: true })
      .click();
    await expect(page.getByRole('heading', { name: 'Recycle bin', exact: true })).toBeVisible();
    const b = page.locator('.project-center-item').filter({ hasText: 'Deleted from B' });
    await expect(b).toContainText('Project: Center B');
    await expect(page.locator('.project-center-item')).toHaveCount(2);
    await page.screenshot({ path: info.outputPath('global-recycle-cards.png') });
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await expect(page.locator('.project-center-items')).toHaveAttribute('data-view', 'list');
    await b.getByRole('button', { name: 'Restore…', exact: true }).click();
    const modal = page.getByRole('dialog', { name: 'Confirm restore', exact: true });
    await expect(modal).toContainText('Project: Center B');
    await modal.getByRole('button', { name: 'Restore…', exact: true }).click();
    await expect(b).toHaveCount(0);
    expect(await activeSession(page)).toBe(session);
    expect(readFileSync(join(parent, 'Center A', 'project.sqlite'))).toEqual(aBytes);
    await page
      .locator('.dashboard-project-actions')
      .getByRole('button', { name: 'Backup center', exact: true })
      .click();
    await expect(page.locator('.project-center-item')).toHaveCount(2);
    const filter = page.getByRole('combobox', { name: 'Filter projects', exact: true });
    const bKey = await filter
      .locator('option')
      .filter({ hasText: 'Center B' })
      .getAttribute('value');
    await filter.selectOption(bKey!);
    await expect(page.locator('.project-center-item')).toHaveCount(1);
    await page.screenshot({ path: info.outputPath('global-backups-cards.png') });
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(960, 720));
    await page.evaluate(() => {
      document.documentElement.dataset.theme = 'dark';
      document.documentElement.style.setProperty('--ui-font-scale', '1.4');
    });
    await page
      .locator('.project-center-item')
      .getByRole('button', { name: 'Restore…', exact: true })
      .click();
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
    await page.screenshot({ path: info.outputPath('backup-success-dark-140.png') });
    await page.getByRole('button', { name: 'Open restored copy', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Center B', exact: true })).toBeVisible();
    await app.close();
    app = await launch('centers-copy-reopened', profile);
    page = await app.firstWindow();
    await expect(page.getByRole('heading', { name: 'Center B', exact: true })).toBeVisible();
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
