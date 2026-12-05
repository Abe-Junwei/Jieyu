import { test, expect } from '@playwright/test';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, stubFolderDialog } from './project-flow.fixtures';

test('1d-1 manual remediation validation collision orthography and narrow project switch', async () => {
  test.skip(process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED !== '1', 'Dashboard defaults off');
  test.setTimeout(120_000);
  const root = mkdtempSync(join(tmpdir(), 'jieyu-manual-remediation-'));
  const parent = join(root, 'projects');
  const profile = join(root, 'profile');
  mkdirSync(parent);
  let app = await launch('manual-remediation', profile);
  try {
    let page = await app.firstWindow();
    await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 800));
    await page.getByRole('button', { name: 'New project', exact: true }).click();
    await page.getByRole('button', { name: 'Create project', exact: true }).click();
    const invalid = page.getByText('Enter a project name that can be used as a folder name.', {
      exact: true,
    });
    await expect(invalid).toBeVisible();
    await page.getByLabel('Project name (required)', { exact: true }).fill('Karang original');
    await expect(invalid).toHaveCount(0);
    await stubFolderDialog(app, parent);
    await page.getByRole('button', { name: 'Choose location…', exact: true }).click();
    for (const role of ['Object languages (at least one)', 'Working languages (at least one)']) {
      await page.getByRole('combobox', { name: role, exact: true }).fill('eng');
      await page.getByRole('option', { name: 'English', exact: true }).click();
    }
    await page.getByRole('heading', { name: 'New project', exact: true }).click();
    await page.getByRole('button', { name: 'Create project', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Karang original', exact: true })).toBeVisible();
    await app.close();
    app = await launch('manual-remediation-reopened', profile);
    page = await app.firstWindow();
    await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 800));
    await page.getByRole('button', { name: 'View project details', exact: true }).click();
    const orthography = page
      .getByRole('combobox', { name: 'English Orthography', exact: true })
      .first();
    await expect(orthography).toBeEnabled();
    await orthography.selectOption({ index: 1 });
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('button', { name: 'New project', exact: true }).click();
    const occupied = join(parent, 'Occupied');
    mkdirSync(occupied);
    writeFileSync(join(occupied, 'keep'), 'original bytes');
    await stubFolderDialog(app, parent);
    await page.getByLabel('Project name (required)', { exact: true }).fill('Occupied');
    await page.getByRole('button', { name: 'Choose location…', exact: true }).click();
    for (const role of ['Object languages (at least one)', 'Working languages (at least one)']) {
      await page.getByRole('combobox', { name: role, exact: true }).fill('eng');
      await page.getByRole('option', { name: 'English', exact: true }).click();
    }
    await page.getByRole('heading', { name: 'New project', exact: true }).click();
    await page.getByRole('button', { name: 'Create project', exact: true }).click();
    await expect(
      page.getByText(
        'A file or folder already exists here. Change the project name or choose another location.',
        { exact: true },
      ),
    ).toBeVisible();
    expect(readdirSync(occupied)).toEqual(['keep']);
    expect(readFileSync(join(occupied, 'keep'), 'utf8')).toBe('original bytes');
    await page.getByLabel('Project name (required)', { exact: true }).fill('Karang corrected');
    await page.getByRole('button', { name: 'Create project', exact: true }).click();
    await expect(
      page.getByRole('heading', { name: 'Karang corrected', exact: true }),
    ).toBeVisible();
    await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(800, 700));
    await page.getByRole('button', { name: 'Expand feature panel', exact: true }).click();
    await page.getByRole('button', { name: 'Karang original', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Karang original', exact: true })).toBeVisible();
    await expect(page.locator('.app-side-pane[aria-modal="true"]')).toHaveCount(0);
    await expect(
      page.getByRole('button', { name: 'Expand feature panel', exact: true }),
    ).toBeFocused();
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
