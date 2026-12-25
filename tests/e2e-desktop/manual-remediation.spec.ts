import { test, expect } from '@playwright/test';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, stubFolderDialog } from './project-flow.fixtures';
import { dashboardEnabled } from './desktop-flags';
import { languageDisplayEnabled } from './asset-flags';

test('1d-1 manual remediation validation collision orthography and narrow project switch', async ({}, testInfo) => {
  test.skip(!dashboardEnabled, 'Dashboard defaults off');
  test.setTimeout(120_000);
  const root = mkdtempSync(join(tmpdir(), 'jieyu-manual-remediation-'));
  const parent = join(root, 'projects');
  const profile = join(root, 'profile');
  mkdirSync(parent);
  let app = await launch('manual-remediation', profile);
  try {
    let page = await app.firstWindow();
    await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 800));
    await page.getByRole('button', { name: 'New project', exact: true }).first().click();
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
      await page.locator('.creation-candidate-confirm').click();
    }
    await page.getByRole('heading', { name: 'New project', exact: true }).click();
    if (languageDisplayEnabled) {
      await expect(page.locator('.creation-display-card')).toHaveCount(2);
      await expect(page.locator('.creation-language-row')).toHaveCount(0);
    } else {
      await expect(page.locator('.creation-display-card')).toHaveCount(0);
      await expect(page.locator('.creation-language-row')).toHaveCount(2);
    }
    for (const variant of [
      { width: 1280, scale: '1', theme: 'light' },
      { width: 960, scale: '1', theme: 'light' },
      { width: 960, scale: '1.4', theme: 'dark' },
    ]) {
      await (
        await app.browserWindow(page)
      ).evaluate((win, width) => win.setContentSize(width, 800), variant.width);
      await page.evaluate(({ scale, theme }) => {
        document.documentElement.style.setProperty('--ui-font-scale', scale);
        document.documentElement.setAttribute('data-theme', theme);
      }, variant);
      const geometry = await page.getByRole('dialog').evaluate((dialog, displayOn) => {
        const rows = [
          ...dialog.querySelectorAll(displayOn ? '.creation-display-card' : '.creation-language-row'),
        ];
        const firstSelect = rows[0]!.querySelector('select')!.getBoundingClientRect();
        const body = dialog.querySelector('.creation-dialog-body')!;
        return {
          aligned: rows.every(
            (row) =>
              Math.abs(row.querySelector('select')!.getBoundingClientRect().left - firstSelect.left) < 1,
          ),
          noOverflow: body.scrollWidth <= body.clientWidth,
          codes: rows.map((row) => row.querySelector('small')?.textContent),
        };
      }, languageDisplayEnabled);
      expect(geometry).toEqual({ aligned: true, noOverflow: true, codes: ['eng', 'eng'] });
      await page.screenshot({
        path: testInfo.outputPath(
          `language-A-${variant.width}-${variant.theme}-${variant.scale}.png`,
        ),
      });
    }
    const addLanguage = page
      .getByRole('region', { name: 'Object languages (at least one)' })
      .getByRole('button', { name: 'Add language', exact: true });
    await addLanguage.click();
    const languageSearch = page.getByRole('combobox', {
      name: 'Object languages (at least one)',
      exact: true,
    });
    await languageSearch.fill('deu');
    await expect(page.getByRole('option', { name: 'German', exact: true })).toBeVisible();
    const body = page.locator('.creation-dialog-body');
    const scrollBefore = await body.evaluate((element) => element.scrollTop);
    await languageSearch.fill('fra');
    await expect(page.getByRole('option', { name: 'French', exact: true })).toBeVisible();
    expect(await body.evaluate((element) => element.scrollTop)).toBe(scrollBefore);
    await languageSearch.press('Escape');
    await expect(page.getByRole('listbox')).toHaveCount(0);
    await languageSearch.press('Escape');
    await expect(addLanguage).toBeFocused();
    await expect(addLanguage).toBeInViewport();
    // Removing in-flow results can shorten the scroll range at large font sizes.
    const scroll = await body.evaluate((element) => ({
      top: element.scrollTop,
      maximum: element.scrollHeight - element.clientHeight,
    }));
    // scrollHeight and clientHeight round independently at 140% scale.
    expect(Math.abs(scroll.top - Math.min(scrollBefore, scroll.maximum))).toBeLessThanOrEqual(1);
    await page.evaluate(() => {
      document.documentElement.style.removeProperty('--ui-font-scale');
      document.documentElement.removeAttribute('data-theme');
    });
    await page.getByRole('button', { name: 'Create project', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Karang original', exact: true })).toBeVisible();
    await app.close();
    app = await launch('manual-remediation-reopened', profile);
    page = await app.firstWindow();
    await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 800));
    await expect(page.getByRole('heading', { name: 'Karang original', exact: true })).toBeVisible();
    if (await page.locator('.app-side-pane').evaluate((pane) => pane.classList.contains('app-side-pane-collapsed'))) {
      await page.locator('.app-left-rail-pane-toggle').click();
    }
    await page.getByRole('button', { name: 'Project details', exact: true }).click();
    const details = page.getByRole('region', { name: 'Project details' });
    const moreTabs = details.getByRole('combobox', { name: 'More tabs', exact: true });
    const openDetailsTab = async (label: string) => {
      if (await moreTabs.count()) await moreTabs.selectOption({ label });
      else await details.getByRole('tab', { name: label, exact: true }).click();
    };
    await openDetailsTab('Project languages');
    const schemes = details.locator('[data-language-scheme-overview]');
    const manage = schemes.getByRole('button', { name: 'Manage orthographies', exact: true });
    if (!(await manage.isVisible())) await schemes.locator('summary').click();
    await manage.click();
    await details.locator('[data-create-scheme]').click();
    const editor = details.locator('.scheme-editor');
    await editor.locator('[name=name]').fill('Latin');
    await editor.locator('[name=script]').fill('Latn');
    await details.locator('.form-action-bar [data-form-command=submit]').click();
    await expect(details.locator('.scheme-profile')).toBeVisible();
    await openDetailsTab('Project languages');
    const orthography = schemes.locator('select[name="objectDefault"]');
    if (!(await orthography.isVisible())) await schemes.locator('summary').click();
    await expect(orthography).toBeEnabled();
    await orthography.selectOption({ label: 'Latin · Latn' });
    await details.locator('.form-action-bar [data-form-command=submit]').click();
    await expect(details.locator('.form-action-bar [data-form-command=submit]')).toBeHidden();
    const expand = page.getByRole('button', { name: 'Expand feature panel', exact: true });
    if (await expand.isVisible()) await expand.click();
    await page.getByRole('button', { name: 'New project', exact: true }).first().click();
    const occupied = join(parent, 'Occupied');
    mkdirSync(occupied);
    writeFileSync(join(occupied, 'keep'), 'original bytes');
    await stubFolderDialog(app, parent);
    await page.getByLabel('Project name (required)', { exact: true }).fill('Occupied');
    await page.getByRole('button', { name: 'Choose location…', exact: true }).click();
    for (const role of ['Object languages (at least one)', 'Working languages (at least one)']) {
      await page.getByRole('combobox', { name: role, exact: true }).fill('eng');
      await page.getByRole('option', { name: 'English', exact: true }).click();
      await page.locator('.creation-candidate-confirm').click();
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
    await page
      .locator('.dashboard-recent-section .dashboard-project-row')
      .filter({ has: page.getByRole('button', { name: 'Karang original', exact: true }) })
      .click({ position: { x: 160, y: 46 } });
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
