import { checkControlEdges } from './control-edges';
import { capturePanelThemes } from './panel-theme-capture';
import { tabbed } from './fieldwork-flags';
import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, stubFolderDialog, desktopCall } from './project-flow.fixtures';
import { dashboardEnabled } from './desktop-flags';

test('1d-1 Dashboard browse cards list search and stable manuscript opening', async () => {
  test.skip(!dashboardEnabled, 'Dashboard defaults off');
  const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  if (!seed) throw new Error('project fixture missing');
  const root = mkdtempSync(join(tmpdir(), 'jieyu-dashboard-browse-'));
  const folder = join(root, 'project');
  const profile = join(root, 'profile');
  cpSync(seed, folder, { recursive: true });
  rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
  let app = await launch('dashboard-browse', profile);
  try {
    let page = await app.firstWindow();
    await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1440, 900));
    const projectRail = page.getByRole('group', { name: 'Project', exact: true });
    for (const label of ['Project overview', 'Project details']) {
      const button = projectRail.getByRole('button', { name: label, exact: true });
      await expect(button).toBeVisible();
      await expect(button).toBeDisabled();
      await expect(button).toHaveAccessibleDescription('No project is open');
      await expect(button).not.toHaveAttribute('aria-current', 'page');
    }
    await stubFolderDialog(app, folder);
    await page.locator('main').getByRole('button', { name: 'Open project…', exact: true }).click();
    await expect(page.locator('.dashboard-item')).toHaveCount(2);
    await expect(projectRail.getByRole('button', { name: 'Project overview' })).toBeEnabled();
    await expect(projectRail.getByRole('button', { name: 'Project details' })).toBeEnabled();
    await expect(
      page.getByRole('button', { name: 'Sort, Recent activity: Descending' }),
    ).toBeVisible();
    await checkControlEdges(page.getByRole('button', { name: 'Sort, Recent activity: Descending' }));
    const session = await page.evaluate(async () => {
      const host = (
        window as unknown as {
          jieyuDesktop: { restoreStartupProject(): Promise<{ sessionId?: string }> };
        }
      ).jieyuDesktop;
      const restored = await host.restoreStartupProject();
      if (!restored.sessionId) throw new Error('active session missing');
      return restored.sessionId;
    });
    await page.getByRole('button', { name: 'New transcript', exact: true }).click();
    const create = page.getByRole('dialog', { name: 'New transcript', exact: true });
    await create.getByLabel('Transcript name (required)', { exact: true }).fill('Field notes');
    await create.getByRole('radio', { name: 'No recording', exact: true }).check();
    await create.getByRole('button', { name: 'Create transcript', exact: true }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    await page.getByRole('button', { name: 'Add first paragraph', exact: true }).click();
    const paragraph = page.locator('.timeline-annotation textarea').first();
    await expect(paragraph).toHaveCSS('font-family', /^"?Noto Sans[",]/);
    await paragraph.fill('Saved body from the self-test');
    await paragraph.press('Enter');
    const manuscriptId = new URL(page.url()).searchParams.get('manuscriptId');
    const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
      manuscriptId,
    });
    await expect
      .poll(
        async () =>
          (
            await desktopCall<{ text: string }[]>(page, session, 'units.list', {
              layerId: layers[0]!.id,
            })
          ).length,
      )
      .toBe(2);
    await expect(page.locator('.transcription-toast').filter({ hasText: 'Saved.' })).toHaveCount(0);

    await page.getByRole('link', { name: 'Project', exact: true }).click();
    const items = page.locator('.dashboard-item');
    await expect(items).toHaveCount(3);
    await expect(page.locator('.dashboard-items')).toHaveAttribute('data-view', 'cards');
    await expect(page.getByRole('button', { name: 'New transcript', exact: true })).toBeEnabled();
    await expect(page.locator('.dashboard-projects')).toBeVisible();
    await expect(page.locator('.desktop-rail-fold[data-motion-exit]')).toHaveCount(0);
    await expect(page.locator('.desktop-rail-fold')).toHaveCSS('height', '78px');
    await capturePanelThemes(page.locator('.app-left-rail'), 'home-rail');
    await capturePanelThemes(page.locator('.dashboard-projects'), 'home-projects');
    await expect(items.filter({ hasText: 'Field notes' })).toContainText('Transcript');
    const metrics = await page.locator('.desktop-dashboard').evaluate((element) => {
      const cards = element.querySelector('.dashboard-items')!;
      const title = element.querySelector('h1')!;
      return {
        left: element.getBoundingClientRect().left,
        columns: getComputedStyle(cards).gridTemplateColumns.split(' ').length,
        title: getComputedStyle(title).fontSize,
        overflow: document.documentElement.scrollWidth > innerWidth,
      };
    });
    expect(metrics.columns).toBeGreaterThanOrEqual(4);
    expect(metrics.title).toBe('20px');
    expect(metrics.overflow).toBe(false);
    await page.screenshot({
      animations: 'disabled',
      path: '/tmp/jieyu-dashboard-runtime-cards.png',
    });
    const sort = page.getByRole('button', { name: /^Sort,/ });
    await sort.click();
    await page.getByRole('menuitemradio', { name: 'Title', exact: true }).click();
    await expect(sort).toBeFocused();
    await sort.click();
    await page.getByRole('menuitemradio', { name: 'Ascending', exact: true }).click();
    await expect(page.locator('.dashboard-item .dashboard-item-title')).toHaveText([
      'Clip',
      'Field notes',
      'Take',
    ]);
    const gridOrder = await items.evaluateAll((entries) =>
      entries.map((entry) => entry.getAttribute('data-manuscript-id')),
    );
    const createTrigger = page.getByRole('button', { name: 'New transcript', exact: true });
    await createTrigger.click();
    await create.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(createTrigger).toBeFocused();
    const search = page.getByRole('textbox', { name: 'Search transcript titles', exact: true });
    await search.fill('take');
    await expect(items).toHaveCount(1);
    await expect(items).toContainText('Take');
    await search.fill('no-such-title');
    await expect(items).toHaveCount(0);
    await page.screenshot({
      animations: 'disabled',
      path: '/tmp/jieyu-dashboard-runtime-empty-search.png',
    });
    await search.press('Escape');
    await expect(items).toHaveCount(3);
    await page.getByRole('button', { name: 'List', exact: true }).click();
    await expect(page.locator('.dashboard-items')).toHaveAttribute('data-view', 'list');
    const row = items.filter({ hasText: 'Take' });
    await expect(row.locator('.dashboard-entry-info')).toHaveCSS('font-family', /^system-ui,/);
    await expect(row.locator('.dashboard-entry-info')).not.toContainText('Object languages');
    await expect(row.locator('.dashboard-entry-extra')).toHaveText(/^\d+% · \d+\/\d+$/);
    await expect(row.locator('time')).toHaveCSS('font-variant-numeric', 'tabular-nums');
    expect(
      await items.evaluateAll((entries) =>
        entries.map((entry) => entry.getAttribute('data-manuscript-id')),
      ),
    ).toEqual(gridOrder);
    const preference = join(profile, 'preferences/workspace-view.json');
    await expect
      .poll(() =>
        existsSync(preference)
          ? JSON.parse(readFileSync(preference, 'utf8')).projectContentView
          : null,
      )
      .toBe('list');
    await page.screenshot({
      animations: 'disabled',
      path: '/tmp/jieyu-dashboard-runtime-list.png',
    });
    await row.hover();
    await row.getByRole('button', { name: /^Project actions/ }).click();
    const info = page.getByRole('menuitem', { name: 'Transcript details', exact: true });
    await info.hover();
    expect(await info.evaluate((el) => getComputedStyle(el).borderWidth)).toBe('0px');
    await page.screenshot({
      animations: 'disabled',
      path: '/tmp/jieyu-dashboard-runtime-menu.png',
    });
    await info.click();
    await expect(page.getByRole('dialog').getByLabel('Name (required)')).toHaveValue('Take');
    await page.screenshot({
      animations: 'disabled',
      path: '/tmp/jieyu-dashboard-runtime-info.png',
    });
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    const takeTitle = page.getByRole('button', { name: 'Take', exact: true });
    await takeTitle.focus();
    await takeTitle.press('Space');
    await expect(page.locator('.dashboard-items')).toBeVisible();
    await items.filter({ hasText: 'Take' }).locator('.dashboard-entry-info').dblclick();
    await expect(page.locator('.dashboard-items')).toBeVisible();
    await takeTitle.press('Enter');
    await expect(
      page.locator('.timeline-annotation').filter({ hasText: 'three' }).first(),
    ).toBeVisible();
    await expect(page.locator('.timeline-annotation').filter({ hasText: 'one' })).toHaveCount(0);
    await page.getByRole('link', { name: 'Project', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Sort, Title: Ascending' })).toBeVisible();
    await app.close();
    app = await launch('dashboard-reopen', profile);
    page = await app.firstWindow();
    await page.setViewportSize({ width: 960, height: 720 });
    await expect(
      page.getByRole('button', { name: 'Sort, Recent activity: Descending' }),
    ).toBeVisible();
    await expect(page.locator('.dashboard-items')).toHaveAttribute('data-view', 'list');
    await page.getByRole('button', { name: 'Grid', exact: true }).click();
    await page.evaluate(() => (document.documentElement.dataset.theme = 'dark'));
    await page.screenshot({
      animations: 'disabled',
      path: '/tmp/jieyu-dashboard-runtime-dark.png',
    });
    const toggle = page.locator('.app-left-rail-pane-toggle');
    await toggle.click();
    await expect(page.locator('.app-side-pane[role="dialog"]')).toBeVisible();
    await page.screenshot({
      animations: 'disabled',
      path: '/tmp/jieyu-dashboard-runtime-dark-pane.png',
    });
    const home = page.getByRole('link', { name: 'Project', exact: true });
    const homeGroup = page.locator('.desktop-rail-subnav-host').filter({ has: home });
    await expect(homeGroup).toHaveCSS('height', '122px');
    const overview = homeGroup.getByRole('button', { name: 'Project overview', exact: true });
    await expect(overview).toHaveAttribute('aria-current', 'page');
    const projectInfo = homeGroup.getByRole('button', { name: 'Project details', exact: true });
    await expect(page.getByRole('button', { name: /^Edit project / })).toHaveCount(0);
    await projectInfo.click();
    await expect(page.locator('.dashboard-pane-backdrop')).toHaveCount(0, { timeout: 3000 });
    await expect(projectInfo).toHaveAttribute('aria-current', 'page');
    await expect(
      page.getByRole(tabbed ? 'region' : 'dialog', { name: 'Project details', exact: true }),
    ).toBeVisible();
    await page
      .getByRole(tabbed ? 'region' : 'dialog', { name: 'Project details', exact: true })
      .getByRole('button', { name: tabbed ? 'Close' : 'Cancel', exact: true })
      .click();
    await expect(
      page.getByRole(tabbed ? 'region' : 'dialog', { name: 'Project details', exact: true }),
    ).toHaveCount(0);
    await expect(projectInfo).toBeFocused();
    await expect(projectInfo).not.toHaveAttribute('aria-current', 'page');
    await expect(overview).toHaveAttribute('aria-current', 'page');
    if (tabbed) {
      await projectInfo.click();
      const name = page.locator('#metadata-name');
      await name.fill('Unsaved draft');
      await overview.click();
      const prompt = page.getByRole('dialog');
      await prompt.getByRole('button', { name: 'Keep editing', exact: true }).click();
      await expect(name).toHaveValue('Unsaved draft');
      await expect(projectInfo).toHaveAttribute('aria-current', 'page');
      await overview.click();
      await prompt.getByRole('button', { name: 'Discard changes', exact: true }).click();
      await expect(overview).toHaveAttribute('aria-current', 'page');
      await expect(overview).toBeFocused();
      await expect(page.locator('.dashboard-items')).toBeVisible();
    }
    await toggle.click();
    await expect(page.locator('.app-side-pane[role="dialog"]')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(toggle).toBeFocused();
    await expect(page.locator('.app-side-pane')).toHaveCSS('width', '0px');
    await page.mouse.move(600, 700);
    await page.evaluate(() => document.documentElement.style.setProperty('--ui-font-scale', '1.4'));
    await page.screenshot({ animations: 'disabled', path: '/tmp/jieyu-dashboard-runtime-140.png' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
