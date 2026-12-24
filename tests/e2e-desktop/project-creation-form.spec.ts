import { expectFormType } from './form-typography';
import { expectRecordAppendPosition } from './record-append-layout';
import { setFontScale } from './participant-layout';
import { expectThemeColor } from './appearance-color';
import { expectInlineChoices } from './inline-choice-layout';
import { fieldwork, projectInfoLayout, tabbed } from './fieldwork-flags';
import { interruptSave, type IpcHost } from './fieldwork-interrupt';
import { capturePanelThemes, expectPanelFocus } from './panel-theme-capture';
import { importManuscriptMedia } from './project-flow.fixtures';
import { test, expect, type Locator } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  launch,
  stubFolderDialog,
  desktopCall,
  restoreStartupSession,
} from './project-flow.fixtures';
import type { ProjectLanguage } from '../../src/db/desktop/catalog';
import type { ProjectOverview } from '../../src/db/desktop/projectOverview';
import { buildCreationTestApp } from './creation-test-app';
type TestMapSession = {
  mapRequests: { tiles: number; custom: number; searches: number };
  session: { fromPartition: (name: string) => { fetch: (url: string) => Promise<Response> } };
};
const onlineDistribution = process.env.VITE_DESKTOP_DISTRIBUTION_ONLINE_ENABLED === '1';
const enabled = process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1';
async function checkMetadataFooter(panel: Locator) {
  const footer = panel.locator('.creation-dialog-footer');
  await expect(footer).toHaveCSS('border-top-width', '1px');
  const layout = await footer.evaluate((node) => {
    const root = document.documentElement.style;
    const previous = root.getPropertyValue('--ui-font-scale');
    root.setProperty('--ui-font-scale', '1.4');
    try {
      const stamp = node.querySelector('time')!.getBoundingClientRect();
      const [cancel, save] = Array.from(node.querySelectorAll('button'), (b) =>
        b.getBoundingClientRect(),
      );
      return {
        fits:
          node.scrollWidth <= node.clientWidth &&
          node.getBoundingClientRect().bottom <= innerHeight,
        paired: cancel!.top === save!.top,
        separated: stamp.right <= cancel!.left || stamp.bottom <= cancel!.top,
      };
    } finally {
      root.setProperty('--ui-font-scale', previous);
    }
  });
  expect.soft(layout).toEqual({ fits: true, paired: true, separated: true });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1d-1 project creation form ${locale}`, async () => {
    test.setTimeout(150_000);
    const root = fs.realpathSync.native(
      fs.mkdtempSync(path.join(tmpdir(), 'jieyu-creation-form-')),
    );
    const output = path.resolve('tmp', `creation-form-${randomUUID()}`);
    const profile = path.join(root, 'profile');
    const parent = path.join(root, 'projects');
    fs.mkdirSync(parent);
    const entry = enabled ? await buildCreationTestApp(output) : undefined;
    let app = await launch('creation-form', profile, undefined, undefined, locale, entry);
    const labels =
      locale === 'zh-CN'
        ? {
            title: '新建项目',
            cancel: '取消',
            name: '项目名称（必填）',
            object: '对象语言（至少一种）',
            working: '工作语言（至少一种）',
            choose: '选择位置…',
            english: '英语',
            query: '英语',
            register: '登记新语言…',
            registerTitle: '登记语言',
            languageName: '语言名称（必填）',
            create: '创建项目',
          }
        : {
            title: 'New project',
            cancel: 'Cancel',
            name: 'Project name (required)',
            object: 'Object languages (at least one)',
            working: 'Working languages (at least one)',
            choose: 'Choose location…',
            english: 'English',
            query: 'English',
            register: 'Register a language…',
            registerTitle: 'Register language',
            languageName: 'Language name (required)',
            create: 'Create project',
          };
    try {
      let page = await app.firstWindow();
      const initialWindow = await app.browserWindow(page);
      await initialWindow.evaluate((win) => win.setContentSize(1280, 960));
      if (!enabled) {
        await expect(page.getByRole('button', { name: labels.title, exact: true })).toHaveCount(0);
        return;
      }
      await setFontScale(page, 100);
      await page
        .locator('.desktop-recent-projects')
        .getByRole('button', { name: labels.title, exact: true })
        .click();
      let dialog = page.getByRole('dialog', { name: labels.title, exact: true });
      await expect(dialog.locator('.creation-dialog-body')).toHaveCSS('padding-top', '16px');
      await capturePanelThemes(dialog, 'project-create');
      const projectName = dialog.getByLabel(labels.name);
      await expect(projectName).toBeFocused();
      await expect(dialog.locator('label[for="creation-project-name"]')).toHaveCSS(
        'font-size',
        '13px',
      );
      await expect(dialog.locator('label[for="creation-project-name"]')).toHaveCSS(
        'font-weight',
        '500',
      );
      await expect(projectName).toHaveCSS('min-height', '32px');
      async function expectFocusedField(invalid: boolean) {
        await projectName.focus();
        const appearance = await projectName.evaluate((field, hasError) => {
          const style = getComputedStyle(field);
          const swatch = document.createElement('span');
          swatch.style.color = style.getPropertyValue(
            hasError ? '--state-danger-text' : '--text-secondary',
          );
          field.parentElement!.append(swatch);
          const expectedBorder = getComputedStyle(swatch).color;
          swatch.remove();
          return {
            border: style.borderTopColor,
            expectedBorder,
            outline: style.outlineStyle,
            shadow: style.boxShadow,
          };
        }, invalid);
        expect(appearance.border).toBe(appearance.expectedBorder);
        expect(appearance.outline).toBe('none');
        expect(appearance.shadow).toMatch(/0px 0px 0px 3px$/);
      }
      await expectFocusedField(false);
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await expectFocusedField(false);
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
      await dialog.getByRole('button', { name: labels.create, exact: true }).click();
      await expect(dialog).toBeVisible();
      await expect(dialog.locator('#creation-project-name-error')).toBeVisible();
      await expectFocusedField(true);
      await expect(page.locator('.transcription-toast')).toHaveCount(0);
      await page.screenshot({
        path: path.resolve(`test-results/creation-form-${locale}-validation.png`),
        animations: 'disabled',
      });
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await expectFocusedField(true);
      await page.screenshot({
        path: path.resolve(`test-results/creation-form-${locale}-validation-dark.png`),
        animations: 'disabled',
      });
      await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
      expect(fs.readdirSync(parent)).toEqual([]);
      await dialog
        .getByLabel(labels.name)
        .fill(locale === 'zh-CN' ? '合成田野项目' : 'Synthetic fieldwork');
      await stubFolderDialog(app, parent);
      await dialog.getByRole('button', { name: labels.choose, exact: true }).click();
      const object = dialog.getByRole('combobox', { name: labels.object, exact: true });
      await object.fill(labels.query);
      await dialog.getByRole('option', { name: labels.english, exact: true }).click();
      await dialog.locator('.creation-candidate-confirm').click();
      const appendLanguage = dialog
        .getByRole('region', { name: labels.object })
        .locator('.creation-add-language');
      await appendLanguage.click();
      await object.fill(locale === 'zh-CN' ? '日语' : 'Japanese');
      await expect(
        dialog.getByRole('option', { name: locale === 'zh-CN' ? '日语' : 'Japanese', exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: path.resolve(`test-results/creation-form-${locale}-languages.png`),
        animations: 'disabled',
      });
      await object.press('Escape');
      await expect(dialog.getByRole('listbox')).toHaveCount(0);
      await object.press('Escape');
      await expect(object).toBeHidden();
      const objectGroup = dialog.getByRole('region', { name: labels.object });
      const spelling = objectGroup.locator('select');
      await expect(spelling).toHaveValue('');
      await expect(spelling.locator('option:checked')).toHaveText(/^(Orthography|选择正字法)$/);
      await expect(spelling).toHaveCSS(
        'background-position',
        'calc(100% - 26px) 50%, calc(100% - 10px) 50%',
      );
      await expect(spelling).toHaveCSS('border-color', 'rgba(0, 0, 0, 0)');
      await expect(spelling).toHaveCSS('background-image', /url/);
      expect(
        await spelling.evaluate((select) => getComputedStyle(select, '::picker-icon').display),
      ).toBe('none');
      await expect(spelling).toHaveCSS('padding-right', '34px');
      await spelling.selectOption({ index: 1 });
      const working = dialog.getByRole('combobox', { name: labels.working, exact: true });
      await working.fill(labels.query);
      await dialog.getByRole('option', { name: labels.english, exact: true }).click();
      await dialog.locator('.creation-candidate-confirm').click();
      await appendLanguage.click();
      await object.fill('synthetic-language-not-in-catalog');
      await dialog.getByRole('button', { name: labels.register, exact: true }).click();
      const registration = page.getByRole('dialog', { name: labels.registerTitle, exact: true });
      await capturePanelThemes(registration, 'language-register');
      await registration.getByRole('button', { name: labels.registerTitle, exact: true }).click();
      await expect(registration.locator('#creation-language-name-error')).toBeVisible();
      await expect(page.locator('.transcription-toast')).toHaveCount(0);
      await page.screenshot({
        path: path.resolve(`test-results/creation-form-${locale}-registration.png`),
        animations: 'disabled',
      });
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.screenshot({
        path: path.resolve(`test-results/creation-form-${locale}-registration-dark.png`),
        animations: 'disabled',
      });
      await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
      await registration
        .getByLabel(labels.languageName)
        .fill(locale === 'zh-CN' ? '卡朗语合成示例' : 'Synthetic Karang');
      await registration.getByRole('button', { name: labels.registerTitle, exact: true }).click();
      dialog = page.getByRole('dialog', { name: labels.title, exact: true });
      await expect(appendLanguage).toBeFocused();
      await appendLanguage.click();
      await object.press('Escape');
      await expect(appendLanguage).toBeFocused();
      await expect(dialog).toBeVisible();
      expect(fs.readdirSync(parent)).toEqual([]);
      expect(fs.existsSync(path.join(profile, 'preferences', 'project-creations'))).toBe(false);
      await dialog.locator('.creation-dialog-body').evaluate((body) => {
        body.scrollTop = 0;
      });
      const metrics = await dialog.evaluate((element) => {
        const header = element.querySelector('.creation-dialog-header')!;
        const body = element.querySelector('.creation-dialog-body')!;
        const title = element.querySelector('.dialog-shell__title')!;
        const input = element.querySelector('input')!;
        const button = element.querySelector('.creation-dialog-footer button') as HTMLButtonElement;
        return {
          width: element.getBoundingClientRect().width,
          headerPadding: getComputedStyle(header).padding,
          bodyPadding: getComputedStyle(body).padding,
          titleSize: getComputedStyle(title).fontSize,
          titleLine: getComputedStyle(title).lineHeight,
          inputHeight: input.getBoundingClientRect().height,
          buttonHeight: button.getBoundingClientRect().height,
          buttonDisabled: button.disabled,
          scrollTop: body.scrollTop,
        };
      });
      fs.writeFileSync(
        path.resolve(`test-results/creation-form-${locale}-metrics.json`),
        JSON.stringify(metrics, null, 2),
      );
      expect(metrics.width).toBe(480);
      expect(metrics.titleSize).toBe('16px');
      expect(metrics.titleLine).toBe('24px');
      expect(metrics.inputHeight).toBe(32);
      expect(metrics.buttonHeight).toBe(32);
      expect(metrics.buttonDisabled).toBe(false);
      await page.screenshot({
        path: path.resolve(`test-results/creation-form-${locale}-light.png`),
        animations: 'disabled',
      });
      const window = await app.browserWindow(page);
      await window.evaluate((win) => win.setContentSize(800, 600));
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      const narrowWorking = dialog.getByRole('combobox', { name: labels.working, exact: true });
      const addWorking = dialog
        .getByRole('region', { name: labels.working })
        .locator('.creation-add-language');
      await addWorking.click();
      await expect(dialog.getByRole('listbox')).toHaveCount(0);
      const restingHeight = (await dialog.boundingBox())!.height;
      await narrowWorking.fill(locale === 'zh-CN' ? '日语' : 'Japanese');
      const pageScroll = await page.evaluate(() => globalThis.scrollY);
      const candidate = dialog.getByRole('option', {
        name: locale === 'zh-CN' ? '日语' : 'Japanese',
        exact: true,
      });
      await expect(candidate).toBeInViewport();
      await expect(
        dialog.getByRole('button', { name: labels.register, exact: true }),
      ).toBeInViewport();
      await page.screenshot({
        path: path.resolve(`test-results/creation-form-${locale}-working-narrow.png`),
        animations: 'disabled',
      });
      const popup = (await dialog.locator('.creation-language-popover').boundingBox())!;
      const input = (await narrowWorking.boundingBox())!;
      expect((await dialog.boundingBox())!.height).toBe(restingHeight);
      const below = popup.y >= input.y + input.height - 1;
      const above = popup.y + popup.height <= input.y + 1;
      expect(below || above).toBe(true);
      expect(popup.y).toBeGreaterThanOrEqual(0);
      expect(popup.y + popup.height).toBeLessThanOrEqual(600);
      await narrowWorking.press('Enter');
      await expect(candidate).toHaveAttribute('aria-selected', 'true');
      await dialog.locator('.creation-candidate-confirm').click();
      await expect(
        dialog
          .getByRole('region', { name: labels.working })
          .getByText(`${locale === 'zh-CN' ? '日语' : 'Japanese'}`, {
            exact: true,
          }),
      ).toBeVisible();
      await expect(addWorking).toBeFocused();
      await expect(addWorking).toBeInViewport();
      expect(await page.evaluate(() => globalThis.scrollY)).toBe(pageScroll);
      await page.screenshot({
        path: path.resolve(`test-results/creation-form-${locale}-dark-narrow.png`),
        animations: 'disabled',
      });
      const customLanguage = objectGroup.locator('.creation-language-card').filter({
        hasText: /Synthetic Karang|卡朗语合成示例/,
      });
      const emptyScheme = customLanguage.locator('select');
      await expect(emptyScheme).toBeEnabled();
      await emptyScheme.selectOption('new-scheme');
      await page.locator('#project-info-orthographies input[name="name"]').fill('Draft');
      await page.keyboard.press('Escape');
      await expect(emptyScheme).toHaveValue('');
      await expect(emptyScheme).toBeFocused();
      await emptyScheme.selectOption('new-scheme');
      await page.locator('#project-info-orthographies input[name="name"]').fill('Local writing');
      await page.locator('#project-info-orthographies input[name="script"]').fill('Latn');
      await page.locator('#project-info-orthographies button[type="submit"]').click();
      await expect(emptyScheme.locator('option:checked')).toHaveText('Local writing');
      const remove = customLanguage.getByRole('button', { name: /^(Remove language|移除语言)/ });
      await customLanguage.locator('.creation-language-row').hover();
      await expect(remove).toHaveCSS('opacity', '1');
      await remove.click();
      await expect(customLanguage).toHaveCount(0);
      await expect(spelling).not.toHaveValue('');
      const bounds = await dialog.boundingBox();
      expect(bounds!.height).toBeLessThanOrEqual(600 * 0.85 + 2);
      await dialog.getByRole('button', { name: labels.cancel, exact: true }).click();
      expect(fs.readdirSync(parent)).toEqual([]);
      await page
        .locator('.desktop-recent-projects')
        .getByRole('button', { name: labels.title, exact: true })
        .click();
      dialog = page.getByRole('dialog', { name: labels.title, exact: true });
      await expect(dialog.getByLabel(labels.name)).toHaveValue('');
      // Re-enter the complete form; cancelled language drafts did not become project data.
      const name = locale === 'zh-CN' ? '已创建的合成项目' : 'Created synthetic project';
      await dialog.getByLabel(labels.name).fill(name);
      await dialog.getByRole('button', { name: labels.choose, exact: true }).click();
      for (const role of [labels.object, labels.working]) {
        await dialog.getByRole('combobox', { name: role, exact: true }).fill('eng');
        await dialog.getByRole('option', { name: labels.english, exact: true }).click();
        await dialog.locator('.creation-candidate-confirm').click();
      }
      if (!fieldwork)
        await dialog
          .getByRole('region', { name: labels.object })
          .locator('select')
          .selectOption({ index: 1 });
      await dialog.getByRole('button', { name: labels.create, exact: true }).click();
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
      const folder = path.join(parent, name);
      expect(fs.existsSync(path.join(folder, 'project.sqlite'))).toBe(true);
      const showProjectSidebar = async () => {
        await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 960));
        // Narrow overlays and docked panes keep separate preferences. Wait for both
        // the renderer resize and React's switch to the docked pane before toggling.
        await expect.poll(() => page.evaluate(() => innerWidth)).toBe(1280);
        const pane = page.locator('.app-side-pane');
        await expect(pane).toHaveCount(1);
        await expect(pane).not.toHaveAttribute('tabindex', '-1');
        const toggle = page.locator('.app-left-rail-pane-toggle');
        if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'true');
        await expect(pane).toHaveAttribute('aria-hidden', 'false');
      };
      await showProjectSidebar();
      await capturePanelThemes(page.locator('.app-side-pane'), 'project-info-sidebar');
      await page
        .getByRole('button', {
          name: locale === 'zh-CN' ? '项目信息' : 'Project details',
          exact: true,
        })
        .click();
      const details = page.getByRole(tabbed ? 'region' : 'dialog', {
        name: locale === 'zh-CN' ? '项目信息' : 'Project details',
        exact: true,
      });
      await capturePanelThemes(details, 'project-information');
      if (tabbed) {
        const titleField = details.locator('#metadata-name');
        await titleField.press('Tab');
        await expect(
          details.locator(projectInfoLayout ? '#metadata-location' : '#metadata-description'),
        ).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(titleField).toBeFocused();
        await titleField.fill('');
        await capturePanelThemes(details, 'project-edit');
        await details.locator('.panel-button--primary').click();
        await expect(titleField).toBeFocused();
        await titleField.fill(name);
        await expect(details.locator('.form-action-bar')).toHaveCount(0);
        const moreTabs = details.getByRole('combobox', {
          name: locale === 'zh-CN' ? '更多页签' : 'More tabs',
          exact: true,
        });
        const tabsVisible = (await details.getByRole('tab').count()) > 0;
        if (tabsVisible) {
          await details.getByRole('tab').first().press('ArrowRight');
          await expect(details.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
        } else await moreTabs.selectOption({ index: 1 });
        if (fieldwork) {
          if (projectInfoLayout)
            await details
              .locator('summary')
              .filter({
                hasText: locale === 'zh-CN' ? '项目语言角色' : 'Project language roles',
              })
              .click();
          await expectInlineChoices(details.locator('.language-role-checks .panel-checkbox'), 2);
        }
        await capturePanelThemes(details, 'project-info-languages');
        await expect(details.getByRole('tabpanel')).toBeVisible();
        const tabCount = projectInfoLayout ? 6 : fieldwork ? 5 : 2;
        if (tabsVisible) {
          await expect(details.getByRole('tab')).toHaveCount(tabCount);
          if (fieldwork)
            await expect(details.getByRole('tab').nth(2)).toHaveText(
              locale === 'zh-CN' ? '正字法' : 'Orthographies',
            );
        } else await expect(moreTabs.locator('option')).toHaveCount(tabCount);
        await details.screenshot({
          path: path.resolve(`test-results/project-languages-${locale}.png`),
        });

        if (tabsVisible) await details.getByRole('tab').first().click();
        else await moreTabs.selectOption({ index: 0 });
      }
      const description = '  Cafe\u0301 · 调查记录\n第二行  ';
      const notesLabel = locale === 'zh-CN' ? '说明' : 'Description';
      const descriptionTitle = locale === 'zh-CN' ? '项目说明' : 'Project description';
      if (tabbed) {
        if (projectInfoLayout) {
          await details.locator('summary').filter({ hasText: descriptionTitle }).click();
          await details.getByRole('textbox', { name: notesLabel, exact: true }).fill(description);
        } else await details.locator('#metadata-description').fill(description);
      }
      const renamed = `${name} revised`;
      await details
        .getByLabel(locale === 'zh-CN' ? '名称（必填）' : 'Name (required)')
        .fill(renamed);
      if (tabbed) {
        await page.locator('.dashboard-current-project .dashboard-project-name').click();
        const leave = page.getByRole('dialog');
        await expect(leave).toBeVisible();
        await leave.press('Escape');
        await expect(leave).toBeHidden();
        await expect(details.locator('#metadata-name')).toHaveValue(renamed);
      }
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
      await page.screenshot({
        path: path.resolve(`test-results/metadata-${locale}-light.png`),
        animations: 'disabled',
      });
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.screenshot({
        path: path.resolve(`test-results/metadata-${locale}-dark.png`),
        animations: 'disabled',
      });
      await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
      await details
        .getByRole('button', {
          name: tabbed
            ? locale === 'zh-CN'
              ? '保存修改'
              : 'Save changes'
            : locale === 'zh-CN'
              ? '保存'
              : 'Save',
          exact: true,
        })
        .click();
      await expect(page.getByRole('heading', { name: renamed, exact: true })).toBeVisible();
      expect(fs.existsSync(path.join(folder, 'project.sqlite'))).toBe(true);
      expect(fs.existsSync(path.join(parent, renamed))).toBe(false);
      if (projectInfoLayout) {
        await expect(details.locator('.form-action-bar')).toHaveCount(0);
        await details
          .getByRole('button', { name: locale === 'zh-CN' ? '关闭' : 'Close', exact: true })
          .click();
        await expect(details).toBeHidden();
      }
      await page.locator('.desktop-dashboard h1').click();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+Shift+z');
      await expect(page.getByRole('heading', { name: renamed, exact: true })).toBeVisible();
      await app.close();
      const creationRecords = path.join(profile, 'preferences', 'project-creations');
      fs.writeFileSync(path.join(creationRecords, 'unverified-a.json'), '{');
      fs.writeFileSync(path.join(creationRecords, 'unverified-b.json'), '{');
      app = await launch('creation-form-reopen', profile, undefined, undefined, locale, entry);
      page = await app.firstWindow();
      await expect(page.getByRole('heading', { name: renamed, exact: true })).toBeVisible();
      if (tabbed) {
        await showProjectSidebar();
        await page
          .getByRole('button', {
            name: locale === 'zh-CN' ? '项目信息' : 'Project details',
            exact: true,
          })
          .click();
        if (projectInfoLayout) {
          await page
            .locator('.project-info-page summary')
            .filter({ hasText: descriptionTitle })
            .click();
          await expect(page.getByRole('textbox', { name: notesLabel, exact: true })).toHaveValue(
            description,
          );
        } else await expect(page.locator('#metadata-description')).toHaveValue(description);
        await expect(page.locator('.project-info-page .form-action-bar')).toHaveCount(0);
        await page
          .locator('.project-info-page')
          .getByRole('button', { name: locale === 'zh-CN' ? '关闭' : 'Close', exact: true })
          .click();
      }
      // Creation history remains a recovery API, without a product navigation entry.
      await expect(
        page.getByRole('button', {
          name: locale === 'zh-CN' ? '最近项目更多操作' : 'Recent projects actions',
          exact: true,
        }),
      ).toHaveCount(0);
      const originalDatabase = fs.readFileSync(path.join(folder, 'project.sqlite'));
      const cleared = await page.evaluate(async () => {
        const host = (
          globalThis as unknown as {
            jieyuDesktop: import('../../src/desktop/projectReadHost').DesktopReadHost;
          }
        ).jieyuDesktop;
        const result = await host.listProjectCreations!();
        if (result.status !== 'ready') throw new Error(result.status);
        const unknown = result.view.entries
          .filter((entry) => entry.state === 'unknown')
          .map((entry) => entry.key);
        if (unknown.length !== 2) throw new Error('missing unknown records');
        return host.changeProjectCreationHistory!(result.view.reviewId, 'clear', unknown);
      });
      expect(cleared.status).toBe('updated');
      expect(fs.readFileSync(path.join(folder, 'project.sqlite')).equals(originalDatabase)).toBe(
        true,
      );
      if (await page.locator('.dashboard-pane-backdrop').count())
        await page.keyboard.press('Escape');
      if (fieldwork) {
        const current = await page.evaluate(() =>
          (
            window as unknown as {
              jieyuDesktop: { restoreStartupProject(): Promise<{ sessionId: string }> };
            }
          ).jieyuDesktop.restoreStartupProject(),
        );
        await desktopCall(page, current.sessionId, 'customFields.createDefinition', {
          targetType: 'manuscript',
          fieldType: 'text',
          name: { und: 'Closeout note' },
          required: false,
        });
      }
      await page
        .getByRole('button', {
          name: locale === 'zh-CN' ? '新建文稿' : 'New transcript',
          exact: true,
        })
        .click();
      const manuscript = page.getByRole('dialog', {
        name: locale === 'zh-CN' ? '新建转写稿' : 'New transcript',
        exact: true,
      });
      await expectInlineChoices(
        manuscript.locator('label:has(> input[name="manuscript-recording"])'),
        3,
      );
      await capturePanelThemes(manuscript, 'manuscript-create');
      await manuscript
        .getByLabel(locale === 'zh-CN' ? '转写稿名称（必填）' : 'Transcript name (required)')
        .fill('Synthetic manuscript');
      const manuscriptObjects = manuscript.getByRole('group', { name: labels.object });
      if (fieldwork) {
        await expect(manuscriptObjects.getByRole('checkbox')).toHaveCount(0);
        await expect(manuscriptObjects).toContainText(labels.english);
      } else {
        const english = manuscriptObjects.getByRole('checkbox', {
          name: labels.english,
          exact: true,
        });
        await english.uncheck();
        await expect(english).not.toBeChecked();
        await english.check();
        await expect(english).toBeChecked();
      }
      await manuscript
        .getByLabel(locale === 'zh-CN' ? '转写稿名称（必填）' : 'Transcript name (required)')
        .focus();
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
      await page.screenshot({
        path: path.resolve(`test-results/manuscript-languages-${locale}-light.png`),
        animations: 'disabled',
      });
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.screenshot({
        path: path.resolve(`test-results/manuscript-languages-${locale}-dark.png`),
        animations: 'disabled',
      });
      await page.screenshot({
        path: path.resolve(`test-results/manuscript-new-${locale}-dark.png`),
        animations: 'disabled',
      });
      await manuscript
        .getByRole('button', {
          name: locale === 'zh-CN' ? '创建转写稿' : 'Create transcript',
          exact: true,
        })
        .click();
      await expect(page).toHaveURL(/\/transcription\?manuscriptId=/);
      await expect(page.getByRole('main')).toBeFocused();
      const target = new URL(page.url()).searchParams.get('manuscriptId');
      const session = await page.evaluate(async () =>
        (
          window as unknown as {
            jieyuDesktop: { restoreStartupProject(): Promise<{ sessionId: string }> };
          }
        ).jieyuDesktop.restoreStartupProject(),
      );
      expect(
        await desktopCall(page, session.sessionId, 'manuscripts.metadata.get', { id: target }),
      ).toMatchObject({ title: { und: 'Synthetic manuscript' } });
      await expect(page.locator('.desktop-tx-unit')).toHaveCount(0);
      const home = page.getByRole('link', {
        name: locale === 'zh-CN' ? '项目' : 'Project',
        exact: true,
      });
      await home.click();
      const query = page.getByRole('textbox', {
        name: /^(Search transcript titles|搜索转写稿标题)$/,
      });
      await query.fill('no-such-transcript-072');
      await expect(
        page
          .locator('#dashboard-manuscripts')
          .getByRole('status')
          .getByRole('heading', {
            name: /^(No matching transcripts|没有匹配的转写稿)$/,
          }),
      ).toBeVisible();
      await capturePanelThemes(page.locator('.desktop-dashboard'), 'manuscript-no-results');
      await query.press('Escape');
      await expect(query).toHaveValue('');
      const manuscriptRow = page
        .locator('.dashboard-entry')
        .filter({ hasText: 'Synthetic manuscript' })
        .first();
      await manuscriptRow.click({ position: { x: 4, y: 4 } });
      await expect(manuscriptRow).toBeFocused();
      const titleButton = manuscriptRow.locator('.dashboard-item-title');
      await titleButton.press('Space');
      await expect(titleButton).toBeFocused();
      await titleButton.press('Shift+F10');
      await expect(page.getByRole('menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(titleButton).toBeFocused();
      await manuscriptRow.hover();
      await expect(manuscriptRow).toHaveCSS('box-shadow', 'none');
      await capturePanelThemes(manuscriptRow, 'manuscript-card-actions');
      await page
        .getByRole('button', {
          name: locale === 'zh-CN' ? '新建文稿' : 'New transcript',
          exact: true,
        })
        .click();
      await manuscript
        .getByLabel(locale === 'zh-CN' ? '转写稿名称（必填）' : 'Transcript name (required)')
        .fill('Synthetic audio manuscript');
      const importRecording = manuscript.getByRole('radio', {
        name: locale === 'zh-CN' ? '从本机导入' : 'Import recording',
        exact: true,
      });
      await importRecording.check();
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
      await expectThemeColor(importRecording, 'background-color', '--brand-solid');
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await expectThemeColor(importRecording, 'background-color', '--brand-solid');
      await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
      const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
      if (!seed) throw new Error('missing recording fixture');
      await stubFolderDialog(app, path.join(seed, 'clip.wav'));
      await importManuscriptMedia(page);
      await expect(manuscript.getByText('clip.wav', { exact: true })).toBeVisible();
      await manuscript
        .getByRole('button', {
          name: locale === 'zh-CN' ? '创建转写稿' : 'Create transcript',
          exact: true,
        })
        .click();
      await expect(page).toHaveURL(/\/transcription\?manuscriptId=/);
      const audioTarget = new URL(page.url()).searchParams.get('manuscriptId');
      await home.click();
      const card = page
        .locator('.dashboard-item')
        .filter({ hasText: 'Synthetic audio manuscript' });
      await expect(card).toContainText(locale === 'zh-CN' ? '转写稿' : 'Transcript');
      await card.click({ button: 'right' });
      const recycle = locale === 'zh-CN' ? '移入回收站' : 'Move to recycle bin';
      await page.getByRole('menuitem', { name: recycle, exact: true }).click();
      let recycleDialog = page.getByRole('dialog', {
        name: locale === 'zh-CN' ? '移入回收站？' : 'Move to recycle bin?',
        exact: true,
      });
      await capturePanelThemes(recycleDialog, 'manuscript-recycle');
      await recycleDialog.getByRole('button', { name: labels.cancel, exact: true }).click();
      await expect(page.locator('.dashboard-item')).toHaveCount(2);
      await card.click({ button: 'right' });
      await page.getByRole('menuitem', { name: recycle, exact: true }).click();
      recycleDialog = page.getByRole('dialog', {
        name: locale === 'zh-CN' ? '移入回收站？' : 'Move to recycle bin?',
        exact: true,
      });
      await expect(recycleDialog.getByRole('button', { name: recycle, exact: true })).toBeEnabled();
      await page.screenshot({
        path: path.resolve(`test-results/manuscript-recycle-${locale}.png`),
        animations: 'disabled',
      });
      await recycleDialog.getByRole('button', { name: recycle, exact: true }).click();
      await expect(page.locator('.dashboard-item')).toHaveCount(1);
      const paneToggle = page.locator('.app-left-rail-pane-toggle');
      if ((await paneToggle.getAttribute('aria-expanded')) === 'false') await paneToggle.click();
      await page
        .locator('.dashboard-project-actions')
        .getByRole('button', {
          name: locale === 'zh-CN' ? '回收站' : 'Recycle bin',
          exact: true,
        })
        .click();
      const restoreLabel = locale === 'zh-CN' ? '恢复…' : 'Restore…';
      const deletedManuscript = page
        .locator('.project-center-item')
        .filter({ hasText: 'Synthetic audio manuscript' });
      await deletedManuscript.hover();
      await deletedManuscript.getByRole('button', { name: restoreLabel, exact: true }).click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: restoreLabel, exact: true })
        .click();
      await home.click();
      await expect(page.locator('.dashboard-item')).toHaveCount(2);
      await expect(card).toHaveAttribute('data-manuscript-id', audioTarget!);
      await card.click({ button: 'right' });
      await page
        .getByRole('menuitem', {
          name: locale === 'zh-CN' ? '转写稿信息' : 'Transcript details',
          exact: true,
        })
        .click();
      const manuscriptInfo = page.getByRole('dialog', {
        name: locale === 'zh-CN' ? '转写稿信息' : 'Transcript details',
        exact: true,
      });
      await expect(manuscriptInfo.locator('#metadata-name')).toHaveValue(
        'Synthetic audio manuscript',
      );
      if (fieldwork) {
        const custom = manuscriptInfo.locator('.creation-custom-fields');
        const note = custom.getByLabel(/Closeout note/);
        await expect(note).toBeHidden();
        const customHeader = custom.locator('xpath=ancestor::details').locator('summary');
        await customHeader.press('Space');
        await expect(note).toBeVisible();
        await expect(note).toBeEditable();
        await note.fill('Temporary evidence');
        await expect(note).toHaveValue('Temporary evidence');
        await note.clear();
        await capturePanelThemes(custom, 'manuscript-custom-fields');
      }
      await capturePanelThemes(manuscriptInfo, 'manuscript-information');
      if (fieldwork) {
        await checkMetadataFooter(manuscriptInfo);
        const stamp = manuscriptInfo.locator('time');
        const creation = await stamp.getAttribute('datetime');
        expect(creation).toBeTruthy();
        const view = manuscriptInfo.getByRole('button', {
          name: locale === 'zh-CN' ? '查看来源资料' : 'View source material',
        });
        const description = manuscriptInfo.locator('#metadata-description');
        await expect(view).toBeVisible();
        expect((await view.boundingBox())!.y).toBeLessThan(
          (await manuscriptInfo.locator('.language-multi-field').first().boundingBox())!.y,
        );
        if (!(await description.isVisible()))
          await description.locator('xpath=ancestor::details').locator('summary').click();
        await description.fill('Field notes');
        await view.click();
        await page.keyboard.press('Escape');
        await expect(description).toHaveValue('Field notes');
        await view.click();
        await page
          .getByRole('button', { name: locale === 'zh-CN' ? '保存后前往' : 'Save and continue' })
          .click();
        const asset = page.getByRole('dialog', {
          name: locale === 'zh-CN' ? '资料信息' : 'Asset information',
          exact: true,
        });
        const start = asset.locator('#capture-startDate');
        if (!(await start.isVisible()))
          await start.locator('xpath=ancestor::details').locator('summary').click();
        await expect(start).toBeVisible();
        await checkMetadataFooter(asset);
        const bindings = asset.locator('[data-asset-language-fields]');
        // Import attaches the project's only object language (0b9cd2624).
        await expect(bindings.locator('.token-item')).toHaveCount(1);
        const addLanguage = asset.getByRole('button', {
          name: locale === 'zh-CN' ? '选择项目语言' : 'Select project languages',
          exact: true,
        });
        await expect(addLanguage).toBeVisible();
        await addLanguage.click();
        const picker = page.getByRole('dialog', {
          name: /^(选择项目语言|Select project languages)$/,
        });
        const checkbox = picker.getByRole('checkbox').first();
        const languageId = await checkbox.inputValue();
        await checkbox.check();
        await picker.getByRole('button', { name: /^(确定|Confirm)$/ }).click();
        await expect(addLanguage).toBeEnabled();
        const bound = bindings.locator('.token-item');
        await expect(bound).toHaveAttribute('data-language-id', languageId);
        await expect(bindings.locator('select')).toHaveCount(0);
        await addLanguage.click();
        await expect(checkbox).toBeChecked();
        await picker.getByRole('button', { name: /^(取消|Cancel)$/ }).click();
        await expect(addLanguage).toBeFocused();
        const box = (await addLanguage.boundingBox())!;
        expect(box.width).toBeGreaterThan(200);
        await page.screenshot({ path: test.info().outputPath('audio-binding.png') });
        await start.fill('1985-06');
        await asset.locator('#capture-startTime').fill('09');
        const range = asset.getByRole('checkbox', {
          name: locale === 'zh-CN' ? '添加结束时间' : 'Add end time',
        });
        await range.check();
        await asset.locator('#capture-endDate').fill('1984');
        const save = asset.getByRole('button', {
          name: locale === 'zh-CN' ? '保存' : 'Save',
          exact: true,
        });
        await save.click();
        await expect(asset.locator('#capture-endDate')).toBeFocused();
        await range.click();
        await expect(range).toBeChecked();
        await asset.locator('#capture-endDate').fill('1986');
        await asset.locator('#capture-latitude').fill('0');
        await save.click();
        await expect(asset.locator('#capture-longitude')).toBeFocused();
        await asset.locator('#capture-longitude').fill('120.5');
        await start.focus();
        await expectInlineChoices(asset.locator('.metadata-capture .metadata-range'), 1);
        await capturePanelThemes(asset, 'fieldwork-asset');
        await save.click();
        await expect(description).toHaveValue('Field notes');
        await expect(view).toBeFocused();
        await expect(stamp).toHaveAttribute('datetime', creation!);
        await description.fill('Discard me');
        await view.click();
        await page
          .getByRole('button', { name: locale === 'zh-CN' ? '放弃后前往' : 'Discard and continue' })
          .click();
        await expect(start).toHaveValue('1985-06');
        await expect(bound).toHaveAttribute('data-language-id', languageId);
        await expect(asset.locator('#capture-longitude')).toHaveValue('120.5');
        await asset.getByRole('button', { name: labels.cancel, exact: true }).click();
        await expect(description).toHaveValue('Field notes');
      }
      const schemeSection = manuscriptInfo.locator('.language-orthography details');
      await schemeSection.locator('summary').click();
      await expect(schemeSection.locator('.language-scheme-row')).toHaveCount(2);
      for (const orthography of await manuscriptInfo.locator('.language-scheme-row select').all()) {
        await expect(orthography).toHaveCSS('height', '32px');
        await expect(orthography.locator('selectedcontent')).toHaveCSS('white-space', 'nowrap');
      }
      await capturePanelThemes(manuscriptInfo, 'manuscript-orthography');
      await manuscriptInfo
        .getByLabel(locale === 'zh-CN' ? '名称（必填）' : 'Name (required)')
        .fill('Audio manuscript revised');
      await manuscriptInfo
        .getByRole('button', { name: locale === 'zh-CN' ? '保存' : 'Save', exact: true })
        .click();
      await expect(
        page.locator('.dashboard-item').filter({ hasText: 'Audio manuscript revised' }),
      ).toHaveAttribute('data-manuscript-id', audioTarget!);
      await expect(page.getByRole('heading', { name: renamed, exact: true })).toBeVisible();
      await page
        .getByRole('button', {
          name: locale === 'zh-CN' ? '新建文稿' : 'New transcript',
          exact: true,
        })
        .click();
      await manuscript
        .getByLabel(locale === 'zh-CN' ? '转写稿名称（必填）' : 'Transcript name (required)')
        .fill('Reuse recording');
      await manuscript
        .getByRole('radio', {
          name: locale === 'zh-CN' ? '项目资料' : 'Project assets',
          exact: true,
        })
        .check();
      await manuscript
        .getByRole('button', {
          name: locale === 'zh-CN' ? '选择转写媒体' : 'Choose transcription media',
        })
        .click();
      const mediaPicker = page.getByRole('dialog', {
        name: locale === 'zh-CN' ? '选择转写媒体' : 'Choose transcription media',
      });
      await capturePanelThemes(mediaPicker, 'manuscript-media');
      await mediaPicker.getByRole('radio', { name: /clip.wav/ }).check();
      await mediaPicker
        .getByRole('button', { name: locale === 'zh-CN' ? '使用所选媒体' : 'Use selected media' })
        .click();
      await manuscript
        .getByRole('button', {
          name: locale === 'zh-CN' ? '创建转写稿' : 'Create transcript',
          exact: true,
        })
        .click();
      await expect(page).toHaveURL(/\/transcription\?manuscriptId=/);
      await home.click();
      await expect(page.locator('.dashboard-item')).toHaveCount(3);
      expect(await desktopCall(page, session.sessionId, 'project.overview', {})).toMatchObject({
        recordings: { count: 1 },
      });
      // Separate synthetic response proves the unknown/active-creator shell without claiming a real crash.
      await app.close();
      app = await launch(
        'creation-form-status',
        path.join(root, 'status-profile'),
        undefined,
        undefined,
        locale,
        entry,
      );
      page = await app.firstWindow();
      await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(960, 760));
      await app.evaluate((main) => {
        const { ipcMain } = main as unknown as {
          ipcMain: {
            removeHandler: (channel: string) => void;
            handle: (channel: string, reply: () => unknown) => void;
          };
        };
        ipcMain.removeHandler('desktop:create-configured-project');
        ipcMain.handle('desktop:create-configured-project', () => ({
          state: 'unknown',
          reason: 'creator-busy',
        }));
      });
      await page
        .locator('.desktop-recent-projects')
        .getByRole('button', { name: labels.title, exact: true })
        .click();
      dialog = page.getByRole('dialog', { name: labels.title, exact: true });
      await dialog.getByLabel(labels.name).fill(name);
      await stubFolderDialog(app, parent);
      await dialog.getByRole('button', { name: labels.choose, exact: true }).click();
      for (const role of [labels.object, labels.working]) {
        await dialog.getByRole('combobox', { name: role, exact: true }).fill(labels.query);
        await dialog.getByRole('option', { name: labels.english, exact: true }).click();
        await dialog.locator('.creation-candidate-confirm').click();
      }
      await dialog.getByRole('button', { name: labels.create, exact: true }).click();
      await expect(
        page.getByRole('button', {
          name: locale === 'zh-CN' ? '放弃本次创建' : 'Abandon this creation',
        }),
      ).toBeDisabled();
      await page.screenshot({
        path: path.resolve(`test-results/creation-form-${locale}-unknown-active.png`),
        animations: 'disabled',
      });
      await app.evaluate((main) => {
        const { ipcMain } = main as unknown as {
          ipcMain: {
            on: (name: string, callback: (event: unknown, result: unknown) => void) => void;
          };
        };
        (globalThis as { creationCloseReports?: string[] }).creationCloseReports = [];
        ipcMain.on('desktop:flush-close-result', (_event, result) => {
          (globalThis as { creationCloseReports?: string[] }).creationCloseReports?.push(
            String(result),
          );
        });
      });
      const activeWindow = await app.browserWindow(page);
      await activeWindow.evaluate((win) => win.close());
      await expect
        .poll(() =>
          app.evaluate(
            () => (globalThis as { creationCloseReports?: string[] }).creationCloseReports ?? [],
          ),
        )
        .toContain('stay');
      expect(await activeWindow.evaluate((win) => win.isDestroyed())).toBe(false);
      // This last state is a synthetic active creator with no worker to finish it.
      // Dispose only the isolated test window after proving the real close guard refused.
      await activeWindow.evaluate((win) => win.destroy());
    } finally {
      await app.close();
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(output, { recursive: true, force: true });
    }
  });
}

for (const locale of enabled ? (['en-US', 'zh-CN'] as const) : []) {
  test(`project creation varieties persist after reopening ${locale}`, async () => {
    test.setTimeout(90_000);
    const zh = locale === 'zh-CN';
    const varietyLabel = zh ? '方言与土语' : 'Dialects and local varieties';
    const dialectLabel = zh ? '为「英语」添加方言' : 'Add dialect to English';
    const addLocal = (name: string) =>
      zh ? '为「' + name + '」添加土语' : 'Add local variety to ' + name;
    const labels = zh
      ? {
          title: '新建项目',
          name: '项目名称（必填）',
          choose: '选择位置…',
          object: '对象语言（至少一种）',
          working: '工作语言（至少一种）',
          english: '英语',
          cancel: '取消',
          create: '创建项目',
        }
      : {
          title: 'New project',
          name: 'Project name (required)',
          choose: 'Choose location…',
          object: 'Object languages (at least one)',
          working: 'Working languages (at least one)',
          english: 'English',
          cancel: 'Cancel',
          create: 'Create project',
        };
    const root = fs.realpathSync.native(
      fs.mkdtempSync(path.join(tmpdir(), 'jieyu-creation-varieties-')),
    );
    const output = path.resolve('tmp', `creation-varieties-${randomUUID()}`);
    const profile = path.join(root, 'profile');
    const parent = path.join(root, 'projects');
    fs.mkdirSync(parent);
    const entry = await buildCreationTestApp(output);
    let app = await launch('creation-varieties', profile, undefined, undefined, locale, entry);
    try {
      let page = await app.firstWindow();
      await setFontScale(page, 100);
      const openDialog = async () => {
        await page
          .locator('.desktop-recent-projects')
          .getByRole('button', { name: labels.title, exact: true })
          .click();
        return page.getByRole('dialog', { name: labels.title, exact: true });
      };
      const selectEnglish = async (dialog: Locator, role: string) => {
        await dialog.getByRole('combobox', { name: role, exact: true }).fill('eng');
        await dialog.getByRole('option', { name: labels.english, exact: true }).click();
        await dialog.locator('.creation-candidate-confirm').click();
      };
      let dialog = await openDialog();
      await expect(dialog.locator('[data-dialog-close]')).toHaveCount(0);
      const picker = dialog.getByRole('combobox', { name: labels.object, exact: true });
      const results = dialog.getByRole('listbox', { name: labels.object, exact: true });
      const options = results.getByRole('option');
      const restingHeight = (await dialog.boundingBox())!.height;
      const listButton = zh ? '语言列表' : 'Language list';
      const languageToggle = picker
        .locator('xpath=ancestor::*[contains(@class,"creation-combobox")]')
        .getByRole('button', { name: listButton, exact: true });
      await expect(languageToggle).toHaveCSS('border-top-width', '0px');
      await expect(picker).toHaveCSS('padding-right', '34px');
      const stableSearch = async (field: Locator, role: string) => {
        await field.click();
        await expect(dialog.getByRole('listbox', { name: role, exact: true })).toHaveCount(0);
        expect((await dialog.boundingBox())!.height).toBe(restingHeight);
        await field
          .locator('xpath=ancestor::*[contains(@class,"creation-combobox")]')
          .getByRole('button', { name: listButton, exact: true })
          .click();
        const list = dialog.getByRole('listbox', { name: role, exact: true });
        await expect(list.getByRole('option').nth(4)).toBeAttached();
        expect((await dialog.boundingBox())!.height).toBe(restingHeight);
        const top = (await field.boundingBox())!.y;
        const assertPosition = async () => {
          await expect(field).toBeInViewport();
          expect(Math.abs((await field.boundingBox())!.y - top)).toBeLessThanOrEqual(1);
        };
        // Sample rendered frames, including the debounce interval between result sets.
        const motion = await field.evaluateHandle((node) => {
          const start = node.getBoundingClientRect().top;
          let delta = 0;
          let frame = 0;
          const measure = () => {
            delta = Math.max(delta, Math.abs(node.getBoundingClientRect().top - start));
            frame = requestAnimationFrame(measure);
          };
          measure();
          return () => {
            cancelAnimationFrame(frame);
            return delta;
          };
        });
        await field.fill('xho');
        await expect(list.getByRole('option')).toHaveCount(1);
        await assertPosition();
        await field.fill('no-such-language-fixture');
        await expect(
          dialog.getByText(zh ? '未找到匹配语言' : 'No matching languages'),
        ).toBeVisible();
        await assertPosition();
        await field.fill('');
        await expect(list.getByRole('option').nth(4)).toBeAttached();
        await assertPosition();
        expect(await motion.evaluate((stop) => stop())).toBeLessThanOrEqual(1);
        await motion.dispose();
      };
      await stableSearch(picker, labels.object);
      await picker.press('Escape');
      await expect(dialog.getByRole('listbox')).toHaveCount(0);
      const workingSearch = dialog.getByRole('combobox', { name: labels.working, exact: true });
      await stableSearch(workingSearch, labels.working);
      await workingSearch.press('Escape');
      await expect(dialog.getByRole('listbox')).toHaveCount(0);
      expect((await dialog.boundingBox())!.height).toBe(restingHeight);
      await picker.fill('xho');
      await expect(results.getByRole('option', { name: zh ? '科萨语' : 'Xhosa' })).toBeVisible();
      await expect(options).toHaveCount(1);
      expect((await results.boundingBox())!.height).toBeCloseTo(
        (await options.first().boundingBox())!.height,
        2,
      );
      await expect(dialog.locator('.creation-language-popover')).toHaveCSS('border-radius', '8px');
      await capturePanelThemes(
        dialog.locator('.creation-language-popover'),
        'project-create-language-dropdown',
      );
      await picker.fill('no-such-language-fixture');
      await expect(dialog.getByText(zh ? '未找到匹配语言' : 'No matching languages')).toBeVisible();
      await expect(results).toHaveCSS('height', '0px');
      await picker.fill('');
      await expect(options.nth(4)).toBeAttached();
      await expect(results).toHaveCSS('height', '192px');
      expect(await results.evaluate((list) => list.scrollHeight > list.clientHeight)).toBe(true);
      await picker.press('Escape');
      await expect(results).toBeHidden();
      await expect(picker).toBeFocused();
      await picker.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(
        page
          .locator('.desktop-recent-projects')
          .getByRole('button', { name: labels.title, exact: true }),
      ).toBeFocused();
      dialog = await openDialog();
      await selectEnglish(dialog, labels.object);
      const toggleName = `${labels.english} · ${varietyLabel}`;
      await dialog.getByRole('button', { name: dialectLabel, exact: true }).press('Enter');
      const cancelled = dialog.getByRole('textbox', { name: dialectLabel, exact: true });
      await cancelled.fill('Temporary dialect');
      await cancelled.press('Enter');
      const toggle = dialog.getByRole('button', { name: toggleName });
      await expect(toggle).toBeVisible();
      await dialog.locator('.creation-dialect-row button').click();
      await expect(toggle).toHaveCount(0);
      await dialog.getByRole('button', { name: dialectLabel, exact: true }).click();
      await cancelled.fill('Cancelled variety');
      await cancelled.press('Enter');
      await dialog.getByRole('button', { name: labels.cancel, exact: true }).click();
      await expect(dialog).toBeHidden();
      expect(fs.readdirSync(parent)).toEqual([]);
      dialog = await openDialog();
      const name = zh ? '合成语言项目' : 'Synthetic language project';
      await dialog.getByLabel(labels.name).fill(name);
      await stubFolderDialog(app, parent);
      await dialog.getByRole('button', { name: labels.choose, exact: true }).click();
      await selectEnglish(dialog, labels.object);
      await selectEnglish(dialog, labels.working);
      const objectRole = dialog.getByRole('region', { name: labels.object });
      const workingRole = dialog.getByRole('region', { name: labels.working });
      const objectSpelling = objectRole.locator('select');
      const workingSpelling = workingRole.locator('select');
      expect(
        await objectSpelling.evaluate((node) => getComputedStyle(node).backgroundImage),
      ).toContain('linear-gradient');
      await objectSpelling.selectOption('new-scheme');
      const schemeDialog = page.getByRole('region', { name: /^(Project details|项目信息)$/i });
      await expect(schemeDialog.locator('#project-info-orthographies-tab')).toHaveAttribute(
        'aria-selected',
        'true',
      );
      await schemeDialog
        .locator('#project-info-orthographies input[name="name"]')
        .fill('Field writing');
      await schemeDialog.locator('#project-info-orthographies input[name="script"]').fill('Latn');
      await capturePanelThemes(schemeDialog, 'creation-scheme');
      await schemeDialog.locator('textarea[name="notes"]').fill('Draft scheme notes');
      await schemeDialog.locator('#project-info-orthographies button[type="submit"]').click();
      await expect(objectSpelling.locator('option:checked')).toHaveText('Field writing');
      await expect(workingSpelling.locator('option')).toContainText(['Field writing']);
      const orthographyLabel = await objectSpelling.locator('option:checked').textContent();
      await expect(workingSpelling).toHaveValue('');
      const dialect = 'River Valley';
      const vernacular = 'Stone Bridge';
      const objectToggle = objectRole.getByRole('button', { name: toggleName });
      await expect(dialog.getByRole('button', { name: toggleName })).toHaveCount(0);
      const rowPositions = () =>
        objectRole
          .locator('.creation-language-name, select, .creation-add-dialect')
          .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().x));
      const before = await rowPositions();
      await expect(dialog).not.toContainText('Cancelled variety');
      const add = objectRole.getByRole('button', { name: dialectLabel, exact: true });
      await expect(objectRole.locator('select + .creation-add-dialect')).toHaveCount(1);
      await add.click();
      await expect(objectToggle).toHaveCount(0);
      const dialectInput = objectRole.getByRole('textbox', { name: dialectLabel, exact: true });
      await expect(dialectInput).toBeFocused();
      await expect(objectRole.getByText(dialectLabel, { exact: true })).toHaveCount(0);
      await capturePanelThemes(dialog, 'creation-dialect-input');
      await dialectInput.fill(dialect);
      await dialectInput.press('Enter');
      await expect(objectToggle).toHaveAttribute('aria-expanded', 'true');
      expect(await rowPositions()).toEqual(before);
      const localButton = objectRole.getByRole('button', { name: addLocal(dialect), exact: true });
      await localButton.click();
      const vernacularInput = objectRole.getByRole('textbox', {
        name: addLocal(dialect),
        exact: true,
      });
      await vernacularInput.fill(vernacular);
      await vernacularInput.press('Enter');
      await expect(vernacularInput).toHaveCount(0);
      await expect(localButton).toBeFocused();
      await localButton.click();
      await vernacularInput.fill('Temporary name');
      await objectRole.getByRole('button', { name: zh ? '添加' : 'Add', exact: true }).click();
      await expect(vernacularInput).toHaveCount(0);
      await expect(localButton).toBeFocused();
      await localButton.click();
      await vernacularInput.press('Backspace');
      await expect(objectRole.getByRole('button', { name: /Temporary name/ })).toBeFocused();
      await page.keyboard.press('Backspace');
      await expect(vernacularInput).toBeFocused();
      await vernacularInput.press('Escape');
      await expect(localButton).toBeFocused();
      await expect(localButton).toHaveCSS('width', '24px');
      await expect(workingRole.locator('.creation-language-summary')).toContainText(
        zh ? '1 个土语' : '1 local variety',
      );
      const workingToggle = workingRole.getByRole('button', { name: toggleName });
      await workingToggle.click();
      await expect(workingRole).toContainText(vernacular);
      await workingRole.getByRole('button', { name: dialectLabel, exact: true }).click();
      const workingDialect = workingRole.getByRole('textbox', { name: dialectLabel });
      await workingDialect.fill('Discarded dialect');
      await workingDialect.press('Enter');
      await workingRole.getByRole('button', { name: addLocal('Discarded dialect') }).click();
      const other = workingRole.getByRole('textbox', { name: addLocal('Discarded dialect') });
      await other.fill(vernacular);
      await other.press('Enter');
      await expect(other).toHaveCount(0);
      await expect(objectRole.locator('.creation-variety-tag')).toContainText([
        dialect + ' > ' + vernacular,
        'Discarded dialect > ' + vernacular,
      ]);
      const remove = workingRole.locator('.creation-dialect-row').last().locator('button');
      await workingRole.locator('.creation-dialect-row').last().hover();
      await expect(remove).toHaveCSS('opacity', '1');
      await expect(workingRole.locator('.creation-language-row .creation-row-remove')).toHaveCSS(
        'opacity',
        '0',
      );
      await remove.click();
      const confirmation = page.getByRole('dialog', { name: /Discarded dialect/ });
      await expect(confirmation).toContainText(vernacular);
      await capturePanelThemes(confirmation, 'creation-remove-dialect');
      await confirmation.getByRole('button', { name: labels.cancel, exact: true }).click();
      await expect(objectRole).toContainText('Discarded dialect');
      await remove.press('Enter');
      await confirmation.getByRole('button', { name: zh ? '全部移除' : 'Remove all' }).click();
      await expect(objectRole).not.toContainText('Discarded dialect');
      await expect(
        objectRole.locator('.creation-variety-tag').filter({ hasText: vernacular }),
      ).toHaveCount(1);
      await workingToggle.click();
      const tag = objectRole.locator('.creation-variety-tag');
      await tag.hover();
      await expect(tag.locator('svg')).toHaveCSS('opacity', '1');
      await expect(objectRole.locator('.creation-row-remove').last()).toHaveCSS('opacity', '0');
      await add.click();
      await dialectInput.fill('Highland');
      await dialectInput.press('Enter');
      await objectRole.getByRole('button', { name: addLocal('Highland'), exact: true }).click();
      const secondInput = objectRole.getByRole('textbox', {
        name: addLocal('Highland'),
        exact: true,
      });
      await secondInput.fill(vernacular);
      await secondInput.press('Enter');
      await expect(secondInput).toHaveCount(0);
      await localButton.click();
      await vernacularInput.fill('Ferry');
      await vernacularInput.press('Enter');
      await expect(vernacularInput).toHaveCount(0);
      await expect(localButton).toBeFocused();
      // Identical local names share the same path. Only the draft IDs distinguish them.
      const repeat = async () => {
        await localButton.click();
        await vernacularInput.fill('Ferry');
        await expect(objectRole.getByRole('status').filter({ hasText: 'Ferry' })).toBeVisible();
      };
      await repeat();
      await objectRole
        .getByRole('button', { name: zh ? '新建独立节点' : 'Create a separate node' })
        .click();
      const ferries = objectRole.locator('.creation-variety-tag').filter({ hasText: 'Ferry' });
      await expect(ferries).toHaveCount(2);
      const labelsBefore = await ferries.allTextContents();
      expect(new Set(labelsBefore).size).toBe(2);
      await repeat();
      const reuse = objectRole.getByRole('button', {
        name: zh ? /^复用「.*Ferry/ : /^Use “.*Ferry/,
      });
      await expect(reuse).toHaveCount(2);
      await reuse.nth(1).click();
      await expect(ferries).toHaveText(labelsBefore);
      await repeat();
      await vernacularInput.press('Escape');
      await expect(ferries).toHaveText(labelsBefore);
      await repeat();
      await vernacularInput.press('Enter');
      await expect(ferries).toHaveCount(3);
      await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 960));
      await dialog.locator('.creation-dialog-body').evaluate((body) => {
        body.scrollTop = 0;
      });
      await capturePanelThemes(dialog, 'project-create-varieties');
      await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(800, 600));
      await page.evaluate(() =>
        document.documentElement.style.setProperty('--ui-font-scale', '1.4'),
      );
      await localButton.click();
      await vernacularInput.scrollIntoViewIfNeeded();
      await expect(vernacularInput).toBeInViewport();
      const nameCell = objectRole.locator('.creation-language-name > span');
      expect(
        await nameCell.evaluate(
          (el) =>
            el.getBoundingClientRect().height <=
            Math.ceil(parseFloat(getComputedStyle(el).lineHeight)),
        ),
      ).toBe(true);
      expect(await objectRole.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await expect(add).toBeVisible();
      await capturePanelThemes(dialog, 'project-create-varieties-narrow');
      await vernacularInput.press('Escape');
      await expect(
        dialog.getByRole('button', { name: labels.create, exact: true }),
      ).toBeInViewport();
      await page.evaluate(() => document.documentElement.style.removeProperty('--ui-font-scale'));
      const occupied = 'Occupied project';
      fs.mkdirSync(path.join(parent, occupied));
      await dialog.getByLabel(labels.name).fill(occupied);
      await dialog.getByRole('button', { name: labels.create, exact: true }).click();
      await expect(dialog.getByRole('alert')).toBeVisible();
      if ((await objectToggle.getAttribute('aria-expanded')) === 'false')
        await objectToggle.click();
      await expect(objectRole).toContainText(dialect);
      await expect(objectSpelling.locator('option:checked')).toHaveText(orthographyLabel!);
      await dialog.getByLabel(labels.name).fill(name);
      await dialog.getByRole('button', { name: labels.create, exact: true }).click();
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
      await app.close();
      app = await launch('creation-varieties-reopen', profile, undefined, undefined, locale, entry);
      page = await app.firstWindow();
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
      const reopened = await restoreStartupSession(page);
      const catalog = await desktopCall<ProjectLanguage[]>(
        page,
        reopened,
        'catalog.listLanguages',
        {},
      );
      const language = catalog.find((entry) => entry.iso6393 === 'eng')!;
      const children = catalog.filter((entry) => entry.parentId === language.id);
      expect(children.map((entry) => [entry.varietyKind, entry.name.und])).toEqual(
        expect.arrayContaining([
          ['dialect', dialect],
          ['dialect', 'Highland'],
        ]),
      );
      expect(children).toHaveLength(2);
      const parentId = children.find((child) => child.name.und === dialect)!.id;
      const leaves = catalog.filter((entry) => entry.parentId === parentId);
      expect(leaves.map((entry) => [entry.varietyKind, entry.name.und])).toEqual(
        expect.arrayContaining([
          ['vernacular', vernacular],
          ['vernacular', 'Ferry'],
        ]),
      );
      const highlandId = children.find((child) => child.name.und === 'Highland')!.id;
      expect(
        catalog.filter((entry) => entry.parentId === highlandId).map((entry) => entry.name.und),
      ).toEqual([vernacular]);
      expect(catalog.filter((entry) => entry.varietyKind === 'vernacular')).toHaveLength(5);
      const restoredFerries = leaves.filter((entry) => entry.name.und === 'Ferry');
      expect(new Set(restoredFerries.map((entry) => entry.id)).size).toBe(3);
      expect(catalog.some((entry) => entry.name.und === 'Discarded dialect')).toBe(false);
      const overview = await desktopCall<ProjectOverview>(page, reopened, 'project.overview', {});
      const { object: objects, working: workers } = overview.project.languages!;
      const schemes = await desktopCall<{ id: string; name: { und: string }; scriptTag: string }[]>(
        page,
        reopened,
        'orthographies.list',
        { languageId: language.id },
      );
      expect(schemes).toContainEqual(
        expect.objectContaining({
          name: { und: 'Field writing' },
          scriptTag: 'Latn',
          fields: expect.objectContaining({ notes: 'Draft scheme notes' }),
        }),
      );
      expect(objects.map((entry) => entry.languageId).sort()).toEqual(
        catalog
          .filter((entry) => entry.varietyKind === 'vernacular')
          .map((entry) => entry.id)
          .sort(),
      );
      expect(objects.every((entry) => entry.orthographyId === null)).toBe(true);
      expect(workers).toEqual([
        expect.objectContaining({ languageId: language.id, orthographyId: null }),
      ]);
    } finally {
      await app.close();
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(output, { recursive: true, force: true });
    }
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`project language directory and role bindings persist after reopening ${locale}`, async () => {
    const labels =
      locale === 'zh-CN'
        ? {
            create: '创建项目',
            newProject: '新建项目',
            name: '项目名称（必填）',
            choose: '选择位置…',
            changeLocation: '更改位置…',
            locationEmpty: '尚未选择文件夹',
            object: '对象语言（至少一种）',
            working: '工作语言（至少一种）',
            language: '英语',
            details: '项目信息',
          }
        : {
            create: 'Create project',
            newProject: 'New project',
            name: 'Project name (required)',
            choose: 'Choose location…',
            changeLocation: 'Change location…',
            locationEmpty: 'No folder selected',
            object: 'Object languages (at least one)',
            working: 'Working languages (at least one)',
            language: 'English',
            details: 'Project details',
          };
    test.skip(!enabled, 'Dashboard feature is disabled');
    test.setTimeout(120_000);
    const root = fs.realpathSync.native(fs.mkdtempSync(path.join(tmpdir(), 'jieyu-directory-')));
    const output = path.resolve('tmp', `creation-directory-${randomUUID()}`);
    const profile = path.join(root, 'profile');
    const parent = path.join(root, 'projects');
    fs.mkdirSync(parent);
    const entry = process.env.JIEYU_PACKAGED_APP ? undefined : await buildCreationTestApp(output);
    let app = await launch('creation-directory', profile, undefined, undefined, locale, entry);
    try {
      // Stub the isolated network sessions before opening a project or visiting any tab.
      await app.evaluate((electron) => {
        const api = electron as TestMapSession;
        const counts = { tiles: 0, custom: 0, searches: 0 };
        api.mapRequests = counts;
        api.session.fromPartition('distribution-search').fetch = async (href) => {
          const url = new URL(href);
          if (url.host === 'search.example.test') {
            return url.searchParams.has('key')
              ? new Response(null, { status: 400 })
              : Response.json([{ display_name: 'Self-hosted valley', lat: '12', lon: '23' }]);
          }
          counts.searches++;
          return Response.json([{ display_name: 'Synthetic valley', lat: '12', lon: '23' }]);
        };
        api.session.fromPartition('persist:distribution').fetch = async () => {
          counts.tiles++;
          return new Response(null, { status: 503 });
        };
        api.session.fromPartition('distribution-tiles').fetch = async (href) => {
          if (
            !/^https:\/\/tiles\.example\.test\/\d+\/\d+\/\d+\.png\?key=xyz-synthetic$/.test(href)
          ) {
            return new Response(null, { status: 400 });
          }
          counts.custom++;
          return new Response(
            Buffer.from(
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
              'base64',
            ),
            { headers: { 'content-type': 'image/png' } },
          );
        };
      });
      const requests = () => app.evaluate((electron) => (electron as TestMapSession).mapRequests);
      let page = await app.firstWindow();
      const window = await app.browserWindow(page);
      await window.evaluate((win) => win.setContentSize(1280, 960));
      await setFontScale(page, 100);
      await page
        .locator('.desktop-recent-projects')
        .getByRole('button', { name: labels.newProject, exact: true })
        .click();
      const form = page.getByRole('dialog', { name: labels.newProject });
      const name = form.getByLabel(labels.name);
      await name.fill('Language directory fixture');
      const location = form.locator('#creation-project-location');
      await expect(location).toHaveValue(labels.locationEmpty);
      await stubFolderDialog(app, parent);
      await form.getByRole('button', { name: labels.choose }).click();
      await expect(location).toHaveValue(parent);
      const locationBounds = (await form
        .getByRole('button', { name: labels.changeLocation })
        .boundingBox())!;
      const nameBounds = (await name.boundingBox())!;
      expect(locationBounds.x + locationBounds.width).toBeCloseTo(nameBounds.x + nameBounds.width);
      const object = form.getByRole('region', { name: labels.object });

      const objectPicker = object.getByRole('combobox', { name: labels.object, exact: true });
      await objectPicker.click();
      await expect(object.getByRole('listbox')).toHaveCount(0);
      await object
        .getByRole('button', {
          name: locale === 'zh-CN' ? '语言列表' : 'Language list',
          exact: true,
        })
        .click();
      const hoverCandidate = object.getByRole('option').nth(1);
      const background = () =>
        hoverCandidate.evaluate((row) => getComputedStyle(row).backgroundColor);
      const neutral = await background();
      await hoverCandidate.hover();
      expect(await background()).not.toBe(neutral);
      await hoverCandidate.click();
      await expect(hoverCandidate).toHaveAttribute('aria-selected', 'true');
      const selectedBackground = await background();
      await object.getByRole('option').first().hover();
      expect(await background()).toBe(selectedBackground);
      const pendingTag = object.locator('.creation-combobox-input .creation-pending-language');
      await expect(pendingTag).toBeVisible();
      await page.screenshot({
        path: `test-results/project-language-pending-${locale}.png`,
        animations: 'disabled',
      });
      await pendingTag.getByRole('button').click();
      await expect(hoverCandidate).toHaveAttribute('aria-selected', 'false');
      await expect(object.locator('.creation-candidate-confirm')).toHaveCount(0);
      await expect(pendingTag).toHaveCount(0);
      await hoverCandidate.click();
      await objectPicker.press('Escape');
      await expect(object.getByRole('listbox')).toHaveCount(0);
      await expect(pendingTag).toHaveCount(0);
      await expect(object.locator('.creation-language-member')).toHaveCount(0);
      const japanese = locale === 'zh-CN' ? '日语' : 'Japanese';
      for (const role of [labels.object, labels.working]) {
        const picker = form.getByRole('combobox', { name: role, exact: true });
        await picker.fill(labels.language);
        const englishOption = form.getByRole('option', { name: labels.language, exact: true });
        await englishOption.click();
        await expect(englishOption).toHaveAttribute('aria-selected', 'true');
        await expect(
          form.getByRole('region', { name: role }).locator('.creation-language-member'),
        ).toHaveCount(0);
        if (role === labels.object) {
          await picker.fill(japanese);
          const japaneseOption = form.getByRole('option', { name: japanese, exact: true });
          await expect(japaneseOption).toBeVisible();
          await picker.press('Enter');
          await expect(japaneseOption).toHaveAttribute('aria-selected', 'true');
        }
        const popup = form.locator('.creation-language-popover');
        const count = role === labels.object ? 2 : 1;
        const text =
          locale === 'zh-CN'
            ? `添加 ${count} 种语言`
            : `Add ${count} language${count === 1 ? '' : 's'}`;
        const confirm = popup.getByRole('button', { name: text, exact: true });
        const lastButton = popup.getByRole('button').last();
        await expect(lastButton).toHaveText(text);
        await confirm.click();
        await expect(popup).toHaveCount(0);
        await expect(
          form.getByRole('region', { name: role }).locator('.creation-add-language'),
        ).toBeFocused();
      }
      if (fieldwork) {
        await expect(form.locator('.creation-variety-toggle')).toHaveCount(0);
        await form.getByRole('button', { name: labels.create, exact: true }).click();
        await expect(
          page.getByRole('heading', { name: 'Language directory fixture', exact: true }),
        ).toBeVisible();
        await page
          .getByRole('button', {
            name: locale === 'zh-CN' ? '新建文稿' : 'New transcript',
            exact: true,
          })
          .click();
        const transcript = page.getByRole('dialog', {
          name: locale === 'zh-CN' ? '新建转写稿' : 'New transcript',
          exact: true,
        });
        const choices = transcript
          .getByRole('group', { name: labels.object })
          .getByRole('checkbox');
        await expect(choices).toHaveCount(2);
        await choices.first().uncheck();
        await expect(choices.first()).not.toBeChecked();
        await expect(choices).toHaveCount(2);
        const workingSummary = transcript.getByRole('group', { name: labels.working });
        await expect(workingSummary.getByRole('checkbox')).toHaveCount(0);
        await expect(workingSummary).toContainText(labels.language);
        await page.keyboard.press('Escape');
        await expect(transcript).toHaveCount(0);
        if (
          await page
            .locator('.app-side-pane')
            .evaluate((node) => node.classList.contains('app-side-pane-collapsed'))
        )
          await page.locator('.app-left-rail-pane-toggle').click();
        await page.getByRole('button', { name: labels.details, exact: true }).click();
        const editor = page.getByRole('region', { name: labels.details, exact: true });
        const zh = locale === 'zh-CN';
        const action = (name: string) => editor.getByRole('button', { name, exact: true });
        const cancel = () =>
          editor
            .locator('.directory-footer, .form-action-bar')
            .getByRole('button', { name: zh ? '取消' : 'Cancel' })
            .click();
        if (projectInfoLayout) {
          await editor.locator('.info-detail details:has(.project-summary) > summary').click();
          await expect(editor.locator('.project-summary')).toBeVisible();
          await expect(editor.locator('.project-summary dt')).toHaveCount(4);
        } else await expect(editor.locator('.project-summary dl')).toHaveCount(2);
        await expect(editor.locator('.form-action-bar')).toHaveCount(0);
        const split = editor.locator(
          projectInfoLayout ? '.project-split' : '.project-basic .project-split',
        );
        const before = (await split.boundingBox())!;
        const bar = (await editor.getByRole('tablist').boundingBox())!;
        expect(Math.abs(before.y - bar.y - bar.height)).toBeLessThan(1);
        await page.mouse.move(before.x + 5, before.y + 60);
        await page.mouse.down();
        await page.mouse.move(before.x - 35, before.y + 60, { steps: 4 });
        await page.mouse.up();
        await expect.poll(async () => (await split.boundingBox())!.x).toBeCloseTo(before.x - 40, 0);
        await editor.getByRole('tab').nth(1).click();
        await expect(editor.locator('.directory-choice').first()).toHaveCSS('border-width', '0px');
        await expect(editor.locator('aside input[type=search]')).toHaveCount(0);
        const initialName = editor.locator('.directory-content input[name=name]');
        const initialSize = await window.evaluate((win) => win.getContentSize());
        await initialName.fill('Unsaved during resize');
        try {
          await window.evaluate((win) => win.setContentSize(800, 720));
          await expect(editor.locator('.directory aside')).toBeHidden();
          await expect(initialName).toHaveValue('Unsaved during resize');
          await expect(initialName).toBeVisible();
          await expect(action(zh ? '保存语言' : 'Save language')).toBeInViewport();
          await capturePanelThemes(editor, 'directory-narrow');
          await cancel();
          await expect(initialName).toBeFocused();
          await expect(initialName).toHaveValue(labels.language);
        } finally {
          await window.evaluate((win, size) => win.setContentSize(size[0]!, size[1]!), initialSize);
        }
        await expect(editor.locator('.directory aside')).toBeVisible();
        const selectedRow = editor.locator('.directory-tree-row[data-selected=true]');
        await expect(selectedRow).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expect(selectedRow.locator('.directory-choice')).toHaveCSS(
          'background-color',
          'rgba(0, 0, 0, 0)',
        );
        const selectedChoice = selectedRow.locator('.directory-choice');
        for (const theme of ['light', 'dark'] as const) {
          await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
          await selectedChoice.hover();
          await expect(selectedChoice).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
          await page.mouse.move(0, 0);
          await page.keyboard.press('Tab');
          await selectedChoice.focus();
          await expect(selectedChoice).toHaveCSS('outline-style', 'solid');
          await expect(selectedChoice).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        }
        await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
        const removeLanguage = selectedRow.getByRole('button', {
          name: zh ? /^删除「/ : /^Delete /,
        });
        await editor
          .getByRole('button', { name: zh ? '删除「日语」' : 'Delete Japanese' })
          .press('Enter');
        await expect(selectedChoice).toContainText(japanese);
        await editor.locator('.form-delete-actions button').first().press('Enter');
        await expect(selectedChoice).toContainText(labels.language);
        await removeLanguage.press('Enter');
        await expect(
          editor.getByRole('heading', { name: zh ? /^删除「/ : /^Delete / }),
        ).toBeVisible();
        await capturePanelThemes(editor, 'directory-delete');
        await editor
          .locator('.form-delete-actions')
          .getByRole('button', { name: zh ? '取消' : 'Cancel' })
          .click();
        await expect(selectedChoice).toBeFocused();
        await removeLanguage.focus();
        await capturePanelThemes(editor.locator('aside'), 'directory-navigation');
        const sections = editor.locator('.directory-language-profile .form-disclosure > summary');
        const headings = zh
          ? ['基本信息', '类型与谱系', '方言与土语', '项目语言角色', '默认正字法', '语言标识']
          : [
              'Basic information',
              'Type and family',
              'Dialects and local varieties',
              'Project language roles',
              'Default orthography',
              'Language identifiers',
            ];
        await expect(sections).toHaveCount(headings.length);
        for (const [index, heading] of headings.entries())
          await expect(sections.nth(index)).toContainText(heading);
        const heights = await sections.evaluateAll((nodes) =>
          nodes.map((node) => {
            const box = node.getBoundingClientRect();
            if (node.tagName !== 'SUMMARY') return box.height;
            const style = getComputedStyle(node.parentElement!);
            return (
              box.height +
              parseFloat(style.paddingTop) +
              parseFloat(style.paddingBottom) +
              parseFloat(style.borderTopWidth)
            );
          }),
        );
        expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(1);

        const languageSplit = editor.locator('.directory-split');
        await languageSplit.press('Home');
        await languageSplit.press('ArrowRight');
        const savedWidth = await languageSplit.getAttribute('aria-valuenow');
        await editor.getByRole('tab').nth(2).click();
        await editor.getByRole('tab').nth(1).click();
        await expect(languageSplit).toHaveAttribute('aria-valuenow', savedWidth!);

        const newLanguage = action(zh ? '新建语言' : 'New language');
        for (const theme of ['light', 'dark'] as const) {
          await page.evaluate((value) => (document.documentElement.dataset.theme = value), theme);
          await page.mouse.move(0, 0);
          await expect(newLanguage).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
          await newLanguage.hover();
          await expect(newLanguage).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
          if (theme === 'light')
            await expectThemeColor(newLanguage, 'background-color', '--chrome-context-bg');
          else await expect(newLanguage).toHaveCSS('background-color', /color\(srgb/);
          const hover = await newLanguage.evaluate(
            (button) => getComputedStyle(button).backgroundColor,
          );
          expect(hover).not.toBe('rgba(0, 0, 0, 0)');
          await page.mouse.down();
          try {
            await expect(newLanguage).not.toHaveCSS('background-color', hover);
            await expect(newLanguage).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
          } finally {
            await page.mouse.move(0, 0);
            await page.mouse.up();
          }
        }
        await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
        await newLanguage.click();
        await capturePanelThemes(editor, 'directory-register');
        const languageName = editor.locator('input[name=name]');
        expect(
          await languageName.evaluate((input) =>
            input.dispatchEvent(
              new KeyboardEvent('keydown', {
                key: 'Enter',
                isComposing: true,
                bubbles: true,
                cancelable: true,
              }),
            ),
          ),
        ).toBe(false);
        await expect(action(zh ? '新建语言' : 'New language')).toHaveCSS('border-width', '0px');
        await action(zh ? '保存语言' : 'Save language').click();
        await expect(editor.locator('input[name=name]')).toBeFocused();
        await expect(editor.locator('input[name=name]')).toHaveAccessibleDescription(
          zh ? '请填写此必填项。' : 'Fill in this field.',
        );
        await editor.locator('input[name=name]').fill('Test');
        await expect(editor.locator('.dialog-field-error')).toHaveCount(0);
        const iso = editor.getByLabel('ISO 639-3');
        await iso.fill('ab');
        await action(zh ? '保存语言' : 'Save language').click();
        await expect(iso).toBeFocused();
        await expect(iso).toHaveAccessibleDescription(
          zh
            ? '请输入三个小写英文字母，例如 eng。'
            : 'Enter three lowercase letters, for example eng.',
        );
        const catalogSearch = editor.getByRole('combobox', {
          name: zh
            ? '从语言名称库选择（可选）'
            : 'Choose from the language name catalog (optional)',
        });
        await catalogSearch.fill('fra');
        await editor.getByRole('option', { name: zh ? '法语' : 'French', exact: true }).click();
        await expect(iso).toHaveValue('fra');
        await expect(languageName).toHaveValue(zh ? '法语' : 'French');
        await expect(catalogSearch).toHaveAttribute('aria-expanded', 'false');
        await cancel();
        const editName = editor.locator('.directory-content input[name=name]');
        const saveLanguage = action(zh ? '保存语言' : 'Save language');
        await expect(editName).toBeVisible();
        await expect(editor.locator('.directory-content .directory-properties')).toHaveCount(0);
        await expect(saveLanguage).toHaveCount(0);
        const originalLanguageName = await editName.inputValue();
        await newLanguage.click();
        await languageName.fill('Temporary');
        await saveLanguage.click();
        await expect(editor.getByRole('heading', { name: 'Temporary', exact: true })).toBeVisible();
        await editor
          .getByRole('button', { name: zh ? '删除「Temporary」' : 'Delete Temporary' })
          .click();
        await capturePanelThemes(editor, 'directory-confirm');
        await action(zh ? '删除语言' : 'Delete language').click();
        await expect(
          editor.locator('.directory-choice').filter({ hasText: 'Temporary' }),
        ).toHaveCount(0);
        await editor.locator('.directory-choice').filter({ hasText: labels.language }).click();
        await expect(editName).toHaveValue(originalLanguageName);
        const grid = editor.locator('.directory-language-profile .form-grid').first();
        const columns = await grid.evaluate((node) => {
          const container = node.parentElement!;
          const previous = container.style.cssText;
          try {
            return [944, 624, 304, 660].map((width) => {
              container.style.width = width + 'px';
              if (width === 660) container.style.setProperty('--ui-font-scale', '1.4');
              return getComputedStyle(node).gridTemplateColumns;
            });
          } finally {
            container.style.cssText = previous;
          }
        });
        expect(columns).toEqual(['304px 304px 304px', '304px 304px', '304px', '322px 322px']);
        const languageProfile = editor.locator('.directory-language-profile');
        await expect(editor.locator('.form-action-bar')).toHaveCount(0);
        await capturePanelThemes(editor, 'directory-idle');
        await expect(editor.locator('.project-info-actions')).toHaveText(
          'Language directory fixture',
        );
        await expect(languageProfile.locator('.directory-language-summary')).toContainText(
          zh ? '对象语言' : 'Object languages',
        );
        await expect(editName).toHaveCSS('height', '32px');
        await expect(editName).toHaveCSS('font-size', '14px');
        await expect(grid.locator('.dialog-field').first()).toHaveCSS('display', 'grid');
        await expect(languageProfile.locator('select').first()).toHaveCSS('height', '32px');
        await expect(sections.first()).toHaveCSS('font-size', '16px');
        await expect(sections.first()).toHaveCSS('font-weight', '600');
        const familyField = editor.locator('input[name=family]');
        const originalFamily = await familyField.inputValue();
        await familyField.fill('Preview family');
        await expect(languageProfile.locator('.form-action-bar')).toBeInViewport({ ratio: 0.95 });
        const bottomGap = await languageProfile
          .locator('.form-action-bar')
          .evaluate(
            (bar) =>
              bar.closest('.project-info-scroll')!.getBoundingClientRect().bottom -
              bar.getBoundingClientRect().bottom,
          );
        expect(Math.abs(bottomGap)).toBeLessThan(1);
        await expect(editor.locator('.directory-language-summary')).toContainText('Preview family');
        await familyField.fill(originalFamily);
        const glotto = editor.locator('input[name=glottocode]');
        await glotto.fill('AB');
        await saveLanguage.click();
        await expect(glotto).toBeFocused();
        await expect(glotto).toHaveAttribute('aria-invalid', 'true');
        await capturePanelThemes(editor, 'directory-code-error');
        await glotto.fill('');
        await expect(glotto).toHaveAttribute('aria-invalid', 'false');
        await editName.fill('');
        await sections.first().press('Space');
        await saveLanguage.click();
        await expect(editName).toBeFocused();
        await expect(editName).toHaveAttribute('aria-invalid', 'true');
        await capturePanelThemes(editor, 'directory-profile-error');
        const tops = await grid
          .locator('input')
          .evaluateAll((inputs) =>
            inputs.slice(0, 2).map((input) => input.getBoundingClientRect().top),
          );
        expect(tops[0]).toBe(tops[1]);
        await sections.first().press('Enter');
        await expect(sections.first().locator('.form-caption')).toContainText('1');
        await sections.first().press('Enter');
        await editName.fill(originalLanguageName);
        await expect(saveLanguage).toHaveCount(0);
        const childGroup = editor.locator('.directory-varieties');
        const addChild = childGroup.getByRole('button', {
          name: zh ? '添加方言' : 'Add dialect',
          exact: true,
        });
        await addChild.press('Enter');
        await expect(
          childGroup.getByRole('textbox', { name: zh ? '方言第 1 项' : 'Dialects, entry 1' }),
        ).toBeFocused();
        await childGroup.getByRole('textbox').fill('North');
        await addChild.press('Enter');
        await childGroup.getByRole('textbox').last().fill('South');
        await capturePanelThemes(childGroup, 'directory-children');
        await childGroup.getByRole('button', { name: /North$/ }).press('Enter');
        await expect(childGroup.getByRole('textbox')).toHaveValue('South');
        await expect(childGroup.getByRole('textbox')).toBeFocused();
        await cancel();
        await expect(childGroup.locator('input')).toHaveCount(0);
        await expect(addChild).toBeFocused();
        await addChild.press('Enter');
        const south = zh ? '南部' : 'Trial dialect';
        const river = zh ? '河谷' : 'River';
        const west = zh ? '西部' : 'West';
        await childGroup.getByRole('textbox').fill(south);
        await saveLanguage.click();
        await expect(saveLanguage).toHaveCount(0);
        await expect(childGroup.locator('input')).toHaveCount(0);
        await expect(childGroup.locator('.variety-tree')).toBeVisible();
        const removeChild = childGroup.getByRole('button', {
          name: zh ? '删除「南部」' : 'Delete Trial dialect',
        });
        await expect(editName).toBeFocused();
        await action(south).press('Enter');
        await expect(editName).toHaveValue(south);
        await expect(editName).toBeFocused();
        await editor.locator('.language-parent').press('Enter');
        await expect(action(south)).toBeFocused();
        const localTrigger = action(
          zh ? '为「南部」添加土语' : 'Add local variety to Trial dialect',
        );
        await action(south).hover();
        await expect(localTrigger).toHaveCSS('width', '24px');
        await expect(localTrigger).toHaveCSS('height', '24px');
        await localTrigger.click();
        const localInput = childGroup.getByRole('textbox');
        await expect(localInput).toBeFocused();
        await localInput.fill(river);
        await localInput.press('Enter');
        await expect(localInput).toHaveCount(0);
        await expect(localTrigger).toBeFocused();
        await addChild.press('Enter');
        await childGroup.getByRole('textbox').fill(west);
        await saveLanguage.click();
        await expect(action(river)).toBeVisible();
        await expect(removeChild).toBeDisabled();
        await expect(
          childGroup.getByText(zh ? '请先移除下级条目。' : 'Remove the child entries first.'),
        ).toHaveCount(0);
        await expect(action(west)).toBeVisible();
        const middle = async (name: string) =>
          action(name).evaluate((node) => {
            const box = node.getBoundingClientRect();
            return box.top + box.height / 2;
          });
        expect(Math.abs((await middle(south)) - (await middle(river)))).toBeLessThan(1);
        const fork = await childGroup.locator('.variety-tree').evaluate((tree) => {
          const labels = [...tree.querySelectorAll('.variety-label')];
          const centers = labels.map((label) => {
            const box = label.getBoundingClientRect();
            return box.top + box.height / 2;
          });
          const line = getComputedStyle(labels[0]!, '::after');
          return {
            offset: centers[0]! - (centers[1]! + centers[3]!) / 2,
            gap: line.marginLeft,
            line: line.height,
            arm: getComputedStyle(labels[1]!.parentElement!, '::before').width,
          };
        });
        expect(Math.abs(fork.offset)).toBeLessThan(1);
        expect(fork).toMatchObject({ gap: '8px', line: '1px', arm: '104px' });
        await action(south).press('ArrowRight');
        await expect(action(river)).toBeFocused();
        await action(river).press('ArrowLeft');
        await expect(action(south)).toBeFocused();
        await capturePanelThemes(childGroup, 'directory-varieties');
        await localTrigger.press('Enter');
        await localInput.fill(river);
        await expect(childGroup.getByRole('status').filter({ hasText: river })).toBeVisible();
        await expect(
          childGroup.getByRole('button', { name: zh ? /^复用「/ : /^Use “/ }),
        ).toContainText(river);
        await expect(action(zh ? '新建独立节点' : 'Create a separate node')).toBeEnabled();
        await capturePanelThemes(childGroup, 'directory-same-name');
        await localInput.fill('Lower river');
        const y = (locator: Locator) =>
          locator.evaluate((el) => {
            const rect = el.getBoundingClientRect();
            return rect.top + rect.height / 2;
          });
        const upper = await middle(river);
        const lower = await y(localInput);
        expect(Math.abs((upper + lower) / 2 - (await middle(south)))).toBeLessThan(1);
        expect(Math.abs(lower - upper - 64)).toBeLessThan(1);
        const treeEntry = childGroup.locator('.directory-local-entry');
        const entryBox = await treeEntry.boundingBox();
        const viewport = await childGroup.locator('.variety-scroll').boundingBox();
        const treeFooter = await editor.locator('.form-action-bar').boundingBox();
        expect(entryBox!.x + entryBox!.width).toBeLessThanOrEqual(
          viewport!.x + viewport!.width + 1,
        );
        expect(entryBox!.y + entryBox!.height).toBeLessThanOrEqual(treeFooter!.y);
        await childGroup.evaluate((node) => node.scrollIntoView({ block: 'center' }));
        await capturePanelThemes(childGroup, 'directory-tree-fork');
        await localInput.press('Escape');
        await expect(localTrigger).toBeFocused();
        await expect(saveLanguage).toHaveCount(0);
        await removeChild.focus();
        await expect(
          page.getByText(zh ? '请先移除下级条目。' : 'Remove the child entries first.'),
        ).toBeVisible();
        await action(river).click();
        await expect(editName).toHaveValue(river);
        await editor.getByRole('tab').nth(2).click();
        const schemeTree = editor.locator('aside[data-tab=orthographies]');
        await expect(schemeTree.locator('select')).toHaveCount(0);
        await expect(schemeTree.locator('[aria-current=true]')).toHaveText(river);
        await expect(editor.locator('.scheme-path')).toContainText(south);
        await expect(editor.locator('.scheme-path')).toContainText(river);
        const southPath = labels.language + ' > ' + south;
        const riverPath = southPath + ' > ' + river;
        const dialectName = schemeTree
          .getByRole('button', { name: southPath, exact: true })
          .locator('.directory-node');
        const varietyName = schemeTree
          .getByRole('button', { name: riverPath, exact: true })
          .locator('.directory-node');
        await expect(dialectName).toHaveCSS('font-size', '14px');
        await expect(varietyName).toHaveCSS('font-size', '16px');
        await expect(varietyName).toHaveCSS('font-weight', '600');
        expect((await varietyName.boundingBox())!.x - (await dialectName.boundingBox())!.x).toBe(
          24,
        );
        await expect(schemeTree.locator('.directory-tree-row[data-selected=true]')).toHaveCSS(
          'height',
          '44px',
        );
        await capturePanelThemes(editor, 'directory-scheme-tree');
        const branch = schemeTree.getByRole('button', { name: southPath, exact: true });
        const toggle = schemeTree
          .locator('.directory-tree-row')
          .filter({ has: page.getByRole('button', { name: southPath, exact: true }) })
          .locator('button.directory-tree-toggle');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        // Observe the collapse commit before even a short exit animation can finish.
        await toggle.evaluate((button) => {
          const observer = new MutationObserver(() => {
            observer.disconnect();
            const copy = document.querySelector('.directory-tree-row[data-motion-exit]');
            button.setAttribute('data-exit-copy', String(!!copy));
          });
          observer.observe(button, { attributeFilter: ['aria-expanded'] });
        });
        await toggle.click();
        await expect(toggle).toHaveAttribute('aria-expanded', 'false');
        await expect(varietyName).toHaveCount(0);
        expect(await toggle.getAttribute('data-exit-copy')).toBe('false');
        await expect(toggle).toHaveCSS('outline-style', 'none');
        await toggle.press('Enter');
        await expect(varietyName).toBeVisible();
        await toggle.press('Tab');
        await page.keyboard.press('Shift+Tab');
        await expect(toggle).toBeFocused();
        await expectPanelFocus(toggle, true);
        await capturePanelThemes(schemeTree, 'directory-fold');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await toggle.press('Space');
        await expect(varietyName).toHaveCount(0);
        await expect(toggle.locator('svg')).toHaveCSS('rotate', 'none');
        await toggle.press('Enter');
        await expect(varietyName).toBeVisible();
        await expect(toggle.locator('svg')).toHaveCSS('rotate', '90deg');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await branch.press('ArrowLeft');
        await expect(schemeTree.getByRole('button', { name: riverPath, exact: true })).toBeHidden();
        await branch.press('ArrowRight');
        try {
          await window.evaluate((win) => win.setContentSize(800, 720));
          await expect(editor.locator('.scheme-path')).toBeHidden();
          await schemeTree.getByRole('button', { name: riverPath, exact: true }).click();
          await expect(editor.locator('.scheme-path')).toBeVisible();
          await expect(schemeTree).toBeHidden();
          await capturePanelThemes(editor, 'directory-scheme-tree-narrow');
          await editor.locator('.directory-return').click();
          await expect(
            schemeTree.getByRole('button', { name: riverPath, exact: true }),
          ).toBeFocused();
        } finally {
          await window.evaluate((win, size) => win.setContentSize(size[0]!, size[1]!), initialSize);
        }
        await editor.getByRole('tab').nth(1).click();
        await expect(editName).toHaveValue(river);
        const tree = childGroup.locator('.variety-tree');
        await expect(tree.locator('strong')).toHaveText(river);
        await expect(action(west)).toBeVisible();
        await action(south).click();
        await expect(editName).toHaveValue(south);
        await expect(tree.locator('strong')).toHaveText(south);
        await expect(action(river)).toBeVisible();
        await action(west).click();
        await expect(tree.locator('strong')).toHaveText(west);
        await capturePanelThemes(childGroup, 'directory-selected-dialect');
        await action(river).click();
        await expect(editName).toHaveValue(river);
        const roleChecks = editor.locator('.language-role-checks input');
        const roleHint = editor.locator('.language-role-hint:not([role="status"])');
        await expect(roleHint).toHaveCount(0);
        await expect(roleChecks.first()).toBeChecked();
        await roleChecks.first().uncheck();
        await expect(roleChecks.last()).toBeEnabled();
        await expect(roleChecks.first()).not.toBeChecked();
        await expect(editor.locator('.language-role-hint[role="status"]')).toBeVisible();
        await expect(editor.locator('.language-role-hint[role="status"]')).toHaveCSS(
          'font-size',
          '13px',
        );
        await capturePanelThemes(editor.locator('.language-bindings'), 'directory-role-hint');
        await roleChecks.first().check();
        await expect(editor.locator('.language-role-hint[role="status"]')).toHaveCount(0);
        await expect(saveLanguage).toHaveCount(0);
        await editor.locator('.language-parent').click();
        await expect(editName).toHaveValue(south);
        await editor.locator('.language-parent').click();
        await expect(action(south)).toBeFocused();
        await action(river).hover();
        await action(zh ? '删除「河谷」' : 'Delete River').click();
        await expect(childGroup.getByRole('status')).toContainText(south + ' > ' + river);
        await capturePanelThemes(childGroup, 'directory-local-removal');
        await action(west).hover();
        await action(zh ? '删除「西部」' : 'Delete West').click();
        await saveLanguage.click();
        await expect(removeChild).toBeEnabled();
        await action(south).hover();
        await removeChild.click();
        await expect(childGroup.getByRole('status')).toContainText(south);
        await capturePanelThemes(childGroup, 'directory-removal');
        const pending = zh ? '待移除 1 项' : 'Pending removal (1)';
        await childGroup.locator('summary').press('Space');
        await expect(childGroup.locator('.variety-tree')).toBeHidden();
        await expect(editor.locator('.form-action-bar')).toContainText(pending);
        await childGroup.locator('summary').press('Enter');
        await expect(childGroup.locator('.variety-tree')).toBeVisible();
        await expect(editor.locator('.form-action-bar')).toContainText(pending);
        await expect(childGroup.locator('[data-removed=true]')).toHaveCount(1);
        await capturePanelThemes(editor, 'directory-pending');
        await saveLanguage.click();
        await expect(childGroup.getByText(south, { exact: true })).toHaveCount(0);
        await editName.focus();
        await editor.locator('.project-info-scroll').evaluate((node) => node.scrollTo(0, 0));
        await capturePanelThemes(editor, 'directory-profile');
        await editName.fill('Discard draft');
        await expect(saveLanguage).toBeEnabled();
        await expect(editor.getByRole('tab').nth(2)).toBeDisabled();
        await expect(
          editor.locator('.directory-choice').filter({ hasText: japanese }),
        ).toBeDisabled();
        await cancel();
        await expect(editName).toHaveValue(originalLanguageName);
        await editor.locator('.directory-choice').filter({ hasText: japanese }).click();
        await expect(editName).toHaveValue(japanese);
        await editor.locator('.directory-choice').filter({ hasText: labels.language }).click();
        await expect(editName).toHaveValue(originalLanguageName);
        await editor.getByRole('tab').nth(2).click();
        await action(zh ? '新建正字法' : 'New orthography').click();
        const schemeName = editor.locator('.scheme-editor input[name=name]');
        await expect(schemeName).toBeFocused();
        await expect(editor.locator('.scheme-editor .form-action-bar')).toBeInViewport();
        await capturePanelThemes(editor, 'directory-scheme');
        await action(zh ? '保存正字法' : 'Save orthography').click();
        await expect(editor.locator('input[name=name]')).toBeFocused();
        await capturePanelThemes(editor, 'directory-scheme-error');
        await schemeName.fill('Field script');
        await editor.locator('input[name=script]').fill('Latn');
        const characters = editor.locator('textarea[name=characters]');
        const characterGroup = characters.locator('xpath=ancestor::details');
        if ((await characterGroup.count()) && !(await characters.isVisible()))
          await characterGroup.locator('summary').click();
        await characters.fill('a b c');
        const variants = editor.locator('textarea[name=variantGroups]');
        await variants.fill('a');
        await characterGroup.locator('summary').click();
        await action(zh ? '保存正字法' : 'Save orthography').click();
        await expect(variants).toBeFocused();
        await expect(variants).toHaveAttribute('aria-invalid', 'true');
        await capturePanelThemes(editor, 'directory-variant-error');
        await variants.fill('a ɑ');
        await interruptSave(app, 'after', 'orthographies.create');
        await action(zh ? '保存正字法' : 'Save orthography').click();
        await expect(editor.locator('input[name=name]')).toBeDisabled();
        const saveNotice = page
          .locator('.transcription-toast-text')
          .filter({ hasText: /保存结果尚未确认|save result is unconfirmed/ });
        await expect(saveNotice).toBeInViewport();
        await expect(editor.locator('legend[role=alert]')).toHaveCount(0);
        const retrySave = action(zh ? '重试' : 'Retry');
        await expect(retrySave).toBeInViewport();
        await expect(retrySave).toBeFocused();
        await capturePanelThemes(editor, 'directory-scheme-retry');
        await saveNotice.locator('..').getByRole('button').click();
        await expect(saveNotice).toHaveCount(0);
        await expect(retrySave).toBeEnabled();
        await retrySave.click();
        await expect(saveNotice).toHaveCount(0);
        await expect(editor.locator('.directory-content dl').first()).toBeVisible();
        await expect(editor.locator('.scheme-title select')).toHaveCount(0);
        await expect(editor.getByRole('heading', { name: 'Field script' })).toBeVisible();
        await expect(schemeName).toBeFocused();
        await expect(schemeName).toHaveValue('Field script');
        await expect(editor.locator('.scheme-profile')).toBeVisible();
        await capturePanelThemes(editor, 'directory-scheme-view');
        const saveScheme = action(zh ? '保存正字法' : 'Save orthography');
        await expect(saveScheme).toHaveCount(0);
        const removeScheme = editor.locator('[data-remove-scheme]');
        await schemeName.fill('Draft scheme');
        await expect(editor.locator('aside .directory-choice').first()).toBeDisabled();
        await capturePanelThemes(editor, 'directory-scheme-edit');
        await expect(saveScheme).toBeEnabled();
        if (await removeScheme.count()) await expect(removeScheme).toBeDisabled();
        try {
          await window.evaluate((win) => win.setContentSize(800, 720));
          await expect(editor.locator('.directory aside')).toBeHidden();
          await expect(schemeName).toHaveValue('Draft scheme');
          await expect(saveScheme).toBeInViewport();
          await capturePanelThemes(editor, 'directory-scheme-narrow');
        } finally {
          await window.evaluate((win, size) => win.setContentSize(size[0]!, size[1]!), initialSize);
        }
        await schemeName.fill('Field script');
        await expect(saveScheme).toHaveCount(0);
        if (await removeScheme.count()) {
          await removeScheme.click();
          await capturePanelThemes(editor, 'directory-scheme-delete');
          await editor.locator('.form-delete-actions button').first().press('Enter');
          await expect(removeScheme).toBeFocused();
        }
        await schemeName.fill('Discarded');
        await cancel();
        await expect(schemeName).toBeFocused();
        await expect(schemeName).toHaveValue('Field script');
        await editor.locator('.scheme-profile summary').click();
        const characterPreview = editor.locator('.scheme-example');
        const characterSearch = characterPreview.getByRole('searchbox');
        await capturePanelThemes(characterPreview, 'directory-characters');
        await characterSearch.fill('b');
        await expect(characterPreview.locator('.scheme-preview')).toHaveText('b');
        await characterSearch.fill('z');
        await expect(characterPreview.locator('.scheme-preview')).not.toContainText('a b c');
        await expect(action(zh ? '设为默认' : 'Set default')).toHaveCount(0);
        await expect(editor.locator('.directory-content dd').nth(1)).toHaveText('—');
        await editor.getByRole('tab').nth(1).click();
        const bindings = editor.locator('.language-bindings');
        const workingDefault = bindings.locator('select[name=workingDefault]');
        await workingDefault.selectOption({ label: 'Field script · Latn' });
        await capturePanelThemes(editor, 'directory-scheme-default');
        await saveLanguage.click();
        await expect(saveLanguage).toHaveCount(0);
        await expect(bindings.getByRole('listitem')).toHaveCount(0);
        const manage = bindings.getByRole('button', {
          name: zh ? '管理正字法' : 'Manage orthographies',
        });
        await expect(workingDefault.locator('option:checked')).toHaveText('Field script · Latn');
        await expect(bindings.locator('select')).toHaveCount(2);
        await bindings.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await capturePanelThemes(bindings, 'directory-bindings');
        const bindingSections = bindings.locator('summary');
        const titleBox = (await bindingSections.last().boundingBox())!;
        const manageBox = (await manage.boundingBox())!;
        expect(manageBox.y).toBeGreaterThanOrEqual(titleBox.y + titleBox.height);
        expect(Math.abs(manageBox.x - titleBox.x)).toBeLessThan(2);
        const fieldsBox = (await bindings.locator('.language-scheme-defaults').boundingBox())!;
        expect(manageBox.y).toBeGreaterThan(fieldsBox.y + fieldsBox.height);
        await bindingSections.first().press('Space');
        await expect(bindings.locator('input').first()).toBeHidden();
        await expect(workingDefault).toBeVisible();
        await bindingSections.last().press('Enter');
        await expect(workingDefault).toBeHidden();
        await expect(manage).toBeHidden();
        await bindingSections.first().press('Enter');
        await bindingSections.last().press('Space');
        await expect(workingDefault.locator('option:checked')).toHaveText('Field script · Latn');
        await bindings.locator('input').first().uncheck();
        await expect(manage).toBeDisabled();
        await expect(bindings.locator('select')).toHaveCount(1);
        await capturePanelThemes(bindings, 'directory-single-binding');
        await bindings.locator('input').first().check();
        await expect(saveLanguage).toHaveCount(0);
        await workingDefault.focus();
        await expect(editor.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
        await manage.click();
        await expect(editor.getByRole('tab').nth(2)).toHaveAttribute('aria-selected', 'true');
        await expect(editor.getByRole('heading', { name: 'Field script' })).toBeVisible();
        await schemeName.fill('Impact preview');
        await expect(editor.getByRole('note')).toContainText(
          zh ? '项目默认方案' : 'Project defaults',
        );
        await capturePanelThemes(editor.locator('.scheme-editor'), 'directory-scheme-impact');
        await cancel();
        const longPrefix = zh
          ? '木雅语南部方言沙德土语田野调查口述历史资料整理及转写用国际音标正字法方案'.repeat(2)
          : 'Southern Muya fieldwork oral history transcription and orthographic conventions '.repeat(
              2,
            );
        const names = [longPrefix + ' A', longPrefix + ' B'];
        const picker = editor.locator('.scheme-title select');
        for (const name of names) {
          await editor.locator('[data-create-scheme]').click();
          await schemeName.fill(name);
          await editor.locator('input[name=script]').fill('Latn');
          await saveScheme.click();
          await expect(picker.locator('option:checked')).toContainText(name);
        }
        try {
          await window.evaluate((win) => win.setContentSize(800, 720));
          await expect(editor.locator('.directory aside')).toBeHidden();
          await capturePanelThemes(editor, 'directory-scheme-long');
          const trigger = await picker.boundingBox();
          const firstLabel = editor.locator('.scheme-editor .dialog-field-label').first();
          expect((await firstLabel.boundingBox())!.x).toBeCloseTo(trigger!.x, 0);
          const summary = editor.locator('.scheme-profile dl');
          for (const i of [0, 1]) {
            const label = editor.locator('.scheme-editor .dialog-field-label').nth(i);
            expect((await summary.nth(i).boundingBox())!.x).toBeCloseTo(
              (await label.boundingBox())!.x,
              0,
            );
          }
          const root = page.locator('html');
          const originalTheme = await root.getAttribute('data-theme');
          try {
            for (const theme of ['light', 'dark']) {
              await root.evaluate((el, value) => el.setAttribute('data-theme', value), theme);
              // Keyboard modality is required for the option focus-visible assertion below.
              await picker.press('Space');
              await expect(editor.locator('.scheme-title select:open')).toBeVisible();
              await page.screenshot({
                path: test.info().outputPath('picker-' + theme + '.png'),
                scale: 'css',
              });
              await expectPanelFocus(picker.locator('option:focus-visible'), true);
              const options = await picker.locator('option').evaluateAll((nodes) =>
                nodes.map((node) => {
                  const box = node.getBoundingClientRect();
                  return {
                    fits:
                      node.scrollWidth <= node.clientWidth &&
                      node.scrollHeight <= node.clientHeight,
                    left: box.left,
                    right: box.right,
                  };
                }),
              );
              expect(options).toHaveLength(3);
              for (const option of options) {
                expect(option.fits).toBe(true);
                expect(option.left).toBeGreaterThanOrEqual(trigger!.x);
                expect(option.right).toBeLessThanOrEqual(trigger!.x + trigger!.width);
              }
              await page.keyboard.press('Escape');
              await expect(picker).toBeFocused();
              await expect(schemeName).toHaveValue(names[1]!);
            }
          } finally {
            await root.evaluate((el, value) => {
              if (value === null) el.removeAttribute('data-theme');
              else el.setAttribute('data-theme', value);
            }, originalTheme);
          }
          await picker.click();
          await picker.locator('option').filter({ hasText: names[0]! }).click();
          await expect(schemeName).toHaveValue(names[0]!);
          await picker.click();
          await picker.locator('option').filter({ hasText: 'Field script' }).click();
          await expect(schemeName).toHaveValue('Field script');
          await expect(editor.locator('.directory-content dd').nth(1)).toHaveText(
            zh ? '工作语言' : 'Working languages',
          );
        } finally {
          await window.evaluate((win, size) => win.setContentSize(size[0]!, size[1]!), initialSize);
        }
        await editor.getByRole('tab').nth(4).click();
        const groups = editor.locator('.directory-content details');
        await expect(groups).toHaveCount(5);
        const vitality = groups.nth(1);
        const heading = vitality.locator('summary');
        await expect(vitality).toHaveCSS('height', '48px');
        await expectFormType(heading, 'section');
        await expect(heading).toHaveCSS('height', '36px');
        await expect(heading.locator('svg')).toHaveCSS('width', '16px');
        await expect(heading.locator('.form-caption')).toHaveCount(0);
        const geometry = await heading.evaluate((el) => {
          const row = el.parentElement!.getBoundingClientRect();
          const title = el.firstElementChild!.getBoundingClientRect();
          const arrow = el.lastElementChild!.getBoundingClientRect();
          return [title.left - row.left, row.right - arrow.right];
        });
        expect(geometry).toEqual([0, 0]);
        await heading.press('Space');
        await expect(vitality).toHaveAttribute('open', '');
        await expect(groups.first()).toHaveAttribute('open', '');
        await heading.press('Enter');
        await expect(vitality).not.toHaveAttribute('open');
        await action(zh ? '添加记录' : 'Add record')
          .first()
          .click();
        await expectInlineChoices(editor.locator('.directory-content .panel-checkbox'), 1);
        await capturePanelThemes(editor, 'directory-usage');
        await editor.locator('input[name=speaker_count_l1]').fill('-1');
        await action(zh ? '保存记录' : 'Save record').click();
        await expect(editor.locator('input[name=speaker_count_l1]')).toBeFocused();
        await cancel();
        await expect(action(zh ? '添加记录' : 'Add record').first()).toBeFocused();
        for (const [kind, key, value, source] of [
          ['population', 'speaker_count_l1', '0', 'A'],
          ['vitality', 'aes_status', 'shifting', 'V'],
          ['transmission', 'intergenerational_transmission', 'all_ages', 'T'],
          ['literacy', 'literacy_rate', '0', 'L'],
          ['population', 'speaker_count_l1', '122', 'B'],
        ] as const) {
          {
            const add = editor.locator('#observation-' + kind);
            const section = add.locator('xpath=ancestor::details');
            if (!(await add.isVisible())) await section.locator('summary').click();
            await expectRecordAppendPosition(add, source === 'B');
            await add.click();
          }
          await editor.getByLabel(zh ? '年份（可选）' : 'Year (optional)').fill('2025');
          await editor.locator('input[name=source]').fill(source);
          const input = editor.locator('[name=' + key + ']');
          if (kind === 'vitality' || kind === 'transmission') await input.selectOption(value);
          else await input.fill(value);
          await editor.getByRole('checkbox').check();
          await action(zh ? '保存记录' : 'Save record').click();
          await expect(
            editor.locator('.metric-table td').getByText(source, { exact: true }),
          ).toBeVisible();
        }
        await expect(groups.first().getByRole('table')).toBeVisible();
        await expect(groups.first().getByRole('columnheader')).toHaveCount(6);
        await capturePanelThemes(groups.first().getByRole('table'), 'directory-observations');
        await expect(vitality).toHaveAttribute('open');
        await heading.click();
        await editor.getByRole('tab').nth(2).click();
        await editor.getByRole('tab').nth(4).click();
        await expect(vitality).not.toHaveAttribute('open');
        await expect(vitality.locator('.form-caption')).toContainText('1');
        const sourceRow = editor
          .locator('.metric-table td')
          .getByText('A', { exact: true })
          .locator('xpath=ancestor::tr');
        const moreRecord = sourceRow.locator('button[aria-haspopup=menu]');
        await moreRecord.click();
        await page
          .getByRole('menuitem', { name: zh ? '设为当年首选' : 'Set as preferred' })
          .click();
        await expect(editor.getByRole('checkbox')).toBeChecked();
        await cancel();
        await expect(moreRecord).toBeFocused();
        await moreRecord.click();
        await page.getByRole('menuitem', { name: zh ? '移除' : 'Remove', exact: true }).click();
        await cancel();
        await expect(sourceRow).toBeVisible();
        const research = editor
          .locator('details')
          .filter({ hasText: zh ? '使用与研究记录' : 'Use and documentation' });
        await research.locator('summary').click();
        await research.getByRole('button', { name: zh ? '编辑' : 'Edit' }).click();
        await editor
          .getByRole('textbox', { name: zh ? '使用领域' : 'Domains', exact: true })
          .fill('Home');
        await editor
          .locator('.directory-footer')
          .getByRole('button', { name: zh ? '保存' : 'Save', exact: true })
          .click();
        await expect(
          editor.locator('.metric-table td').getByText('B', { exact: true }),
        ).toBeVisible();
        await editor.getByRole('tab').nth(3).click();
        if (!onlineDistribution) {
          expect(
            await app.evaluate((main) => {
              const handlers = (main as unknown as IpcHost).ipcMain._invokeHandlers;
              return [
                handlers.has('desktop:distribution-tile'),
                handlers.has('desktop:distribution-search'),
                handlers.has('desktop:distribution-basemap'),
                handlers.has('desktop:distribution-set-basemap'),
              ];
            }),
          ).toEqual([false, false, false, false]);
          await expect(editor.locator('.directory-map')).toHaveCount(0);
          await editor.getByRole('button', { name: zh ? '添加地点' : 'Add place' }).click();
          await editor
            .getByLabel(zh ? '行政区划或地点描述' : 'Administrative area or description')
            .fill('Offline valley');
          await expect(
            editor.getByRole('button', { name: zh ? '在线搜索' : 'Search online' }),
          ).toHaveCount(0);
          await editor.getByRole('button', { name: zh ? '保存地点' : 'Save place' }).click();
          await expect(editor.getByText('Offline valley')).toBeVisible();
          expect(await requests()).toEqual({ tiles: 0, custom: 0, searches: 0 });
          return;
        }
        await expect(editor.locator('.directory-narrow')).toBeHidden();
        await expect(editor.locator('.directory-split')).toBeVisible();
        await expect(editor.locator('.directory aside')).toHaveCSS('width', '240px');
        await editor.locator('.directory-split').press('ArrowRight');
        await expect(editor.locator('.directory aside')).toHaveCSS('width', '256px');
        await expect(editor.locator('.directory-split')).toHaveAttribute('aria-valuenow', '256');
        await expect(
          editor.getByRole('button', { name: zh ? '加载地图' : 'Load map' }),
        ).toBeVisible();
        await expect(editor.locator('.directory-map')).toContainText(
          zh ? '仍留在此设备' : 'stay on this device',
        );
        expect(await requests()).toEqual({ tiles: 0, custom: 0, searches: 0 });
        const loadMap = editor.getByRole('button', { name: zh ? '加载地图' : 'Load map' });
        const basemapLabel = zh ? '底图来源' : 'Basemap source';
        const saveBasemap = editor.getByRole('button', { name: zh ? '保存底图' : 'Save basemap' });
        await loadMap.click();
        await expect(saveBasemap).toBeDisabled();
        await expect(editor.getByLabel(basemapLabel)).toBeFocused();
        await editor.getByLabel(basemapLabel).selectOption('osm');
        await saveBasemap.click();
        await expect(loadMap).toBeFocused();
        expect(await requests()).toEqual({ tiles: 0, custom: 0, searches: 0 });
        await loadMap.click();
        await expect(editor.getByRole('button', { name: zh ? '重试' : 'Retry' })).toBeVisible({
          timeout: 12000,
        });
        expect((await requests()).tiles).toBeGreaterThan(0);
        await editor.getByRole('button', { name: zh ? '添加地点' : 'Add place' }).click();
        await capturePanelThemes(editor, 'directory-distribution');
        await editor.getByRole('button', { name: zh ? '在线搜索' : 'Search online' }).click();
        await expect(editor.getByLabel(zh ? '输入地名' : 'Enter a place name')).toHaveCount(0);
        const providerLabel = zh ? '地名搜索服务' : 'Place search provider';
        const saveProvider = editor.getByRole('button', {
          name: zh ? '保存服务' : 'Save provider',
        });
        await editor.getByLabel(providerLabel).selectOption('nominatim');
        await editor
          .getByLabel(zh ? 'HTTPS 搜索端点' : 'HTTPS search endpoint')
          .fill('https://search.example.test/search');
        await saveProvider.click();
        await editor.getByLabel(zh ? '输入地名' : 'Enter a place name').fill('Public village');
        await editor.getByRole('button', { name: zh ? '在线搜索' : 'Search online' }).click();
        await expect(editor.getByText('Self-hosted valley')).toBeVisible();
        await editor.getByRole('button', { name: providerLabel }).click();
        await editor.getByRole('button', { name: zh ? '移除服务' : 'Remove provider' }).click();
        await expect(editor.getByLabel(zh ? '输入地名' : 'Enter a place name')).toHaveCount(0);
        expect(fs.existsSync(path.join(profile, 'preferences', 'place-search.bin'))).toBe(false);
        await editor.getByLabel(providerLabel).selectOption('locationiq');
        await editor
          .getByLabel(zh ? 'LocationIQ API 令牌' : 'LocationIQ API token')
          .fill('pk.synthetic');
        await editor.getByRole('button', { name: zh ? '保存服务' : 'Save provider' }).click();
        await expect(
          editor.getByLabel(zh ? '输入地名' : 'Enter a place name').locator('xpath=ancestor::form'),
        ).toContainText('LocationIQ');
        await expect(
          editor.getByRole('link', { name: 'Search by LocationIQ.com' }),
        ).toHaveAttribute('href', 'https://locationiq.com/');
        await editor.getByLabel(zh ? '输入地名' : 'Enter a place name').fill('Synthetic');
        expect((await requests()).searches).toBe(0);
        // The app-wide cooldown still applies after changing providers.
        await new Promise((resolve) => setTimeout(resolve, 1100));
        await editor.getByRole('button', { name: zh ? '在线搜索' : 'Search online' }).click();
        await editor.getByRole('button', { name: zh ? '选用' : 'Use', exact: true }).click({
          timeout: 5000,
        });
        expect((await requests()).searches).toBe(1);
        await expect(editor.getByLabel(zh ? '纬度（可选）' : 'Latitude (optional)')).toHaveValue(
          '12',
        );
        await editor
          .getByLabel(zh ? '行政区划或地点描述' : 'Administrative area or description')
          .fill('Test valley');
        await editor.getByLabel(zh ? '纬度（可选）' : 'Latitude (optional)').fill('0');
        await editor.getByLabel(zh ? '经度（可选）' : 'Longitude (optional)').fill('0');
        await expect(editor.locator('.directory-footer')).toHaveCSS('border-top-width', '1px');
        await editor.getByRole('button', { name: zh ? '保存地点' : 'Save place' }).click();
        await expect(editor.getByText('Test valley')).toBeVisible();
        const locate = editor.getByRole('button', {
          name: zh ? /^定位 .*Test valley/ : /^Locate .*Test valley/,
        });
        await expect(locate).toHaveCSS('border-width', '0px');
        await expect(locate).toHaveCSS('height', '28px');
        await locate.hover();
        await expect(locate).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await page.mouse.move(0, 0);
        await page.screenshot({ path: test.info().outputPath('distribution.png') });
        await app.evaluate((electron) => {
          const { session } = electron as TestMapSession;
          session.fromPartition('persist:distribution').fetch = async () =>
            new Response(
              Buffer.from(
                'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
                'base64',
              ),
              { headers: { 'content-type': 'image/png' } },
            );
        });
        await editor.getByRole('button', { name: zh ? '重试' : 'Retry' }).click();
        await expect(editor.locator('.directory-canvas[data-loaded=true]')).toBeVisible({
          timeout: 12000,
        });
        expect(
          await editor.locator('.directory-canvas').evaluate((canvas) => {
            const frame = canvas.parentElement!;
            return (
              canvas.clientWidth === frame.clientWidth && canvas.clientHeight === frame.clientHeight
            );
          }),
        ).toBe(true);
        const marker = editor.locator('.directory-canvas .directory-pin');
        await expect(marker).toHaveText('1');
        await marker.click({ timeout: 5000 });
        await expect(editor.locator('.directory-row[aria-current=true]')).toBeFocused();
        await window.evaluate((win) => win.setContentSize(720, 800));
        await expect(editor.locator('.directory-narrow')).toBeVisible();
        await expect(editor.locator('.directory-split')).toBeHidden();
        await page.evaluate(() => {
          document.documentElement.setAttribute('data-theme', 'dark');
          document.documentElement.style.setProperty('--ui-font-scale', '1.4');
        });
        await editor.getByRole('button', { name: zh ? '添加地点' : 'Add place' }).click();
        const footer = editor.locator('.directory-footer');
        await expect(footer).toHaveCSS('border-top-width', '1px');
        await expect(footer).toBeInViewport({ ratio: 0.95 });
        await window.evaluate((win) => win.setContentSize(720, 860));
        await expect(footer).toBeInViewport({ ratio: 0.95 });
        for (const locator of [footer, editor.locator('.directory-content')]) {
          expect(
            await locator.evaluate((el) => el.scrollWidth - el.clientWidth),
          ).toBeLessThanOrEqual(1);
        }
        await page.screenshot({ path: test.info().outputPath('distribution-dark-large.png') });
        await footer.getByRole('button', { name: zh ? '取消' : 'Cancel' }).click();
        await editor.getByRole('tab').nth(1).click();
        await expect(editor.locator('.directory-content')).toBeHidden();
        const firstLanguage = editor.locator('.directory-choice[aria-current="true"]');
        await firstLanguage.click();
        const back = editor.getByRole('button', { name: zh ? '返回目录' : 'Back to directory' });
        await expect(back).toBeFocused();
        await expect(editor.locator('.directory-content input[name=name]')).toBeVisible();
        await back.click();
        await expect(firstLanguage).toBeFocused();
        await editor.getByRole('tab').nth(3).click();
        await app.evaluate((main) => {
          const handlers = (main as unknown as IpcHost).ipcMain._invokeHandlers;
          const key = 'desktop:distribution-search';
          const original = handlers.get(key)!;
          handlers.set(key, async () => {
            handlers.set(key, original);
            await new Promise<void>((resolve) => {
              (globalThis as { releasePlace?: () => void }).releasePlace = resolve;
            });
            return [
              { description: 'Late valley', latitude: 20, longitude: 30, country_code: null },
            ];
          });
        });
        await action(zh ? '添加地点' : 'Add place').click();
        const online = action(zh ? '在线搜索' : 'Search online');
        await online.click();
        const query = editor.getByLabel(zh ? '输入地名' : 'Enter a place name');
        await query.fill('Late valley');
        await online.click();
        await expect
          .poll(() =>
            app.evaluate(() => typeof (globalThis as { releasePlace?: () => void }).releasePlace),
          )
          .toBe('function');
        await cancel();
        const languages = editor.locator('.directory-narrow select');
        await languages.selectOption({ label: japanese });
        await expect(editor.getByRole('heading', { name: japanese, exact: true })).toBeVisible();
        await action(zh ? '添加地点' : 'Add place').click();
        await online.click();
        await app.evaluate(() => (globalThis as { releasePlace?: () => void }).releasePlace!());
        await expect(query).toBeEnabled();
        await expect(editor.getByText('Late valley')).toHaveCount(0);
        await cancel();
        await expect(action(zh ? '加载地图' : 'Load map')).toBeVisible();
        await editor.getByRole('button', { name: basemapLabel }).click();
        await editor.getByRole('button', { name: zh ? '移除底图' : 'Remove basemap' }).click();
        await expect(loadMap).toBeVisible();
        expect(fs.existsSync(path.join(profile, 'preferences', 'basemap.bin'))).toBe(false);
        await loadMap.click();
        await editor.getByLabel(basemapLabel).selectOption('xyz');
        await capturePanelThemes(editor.locator('.directory-map'), 'directory-basemap');
        const tileUrl = editor.getByLabel(zh ? 'XYZ 瓦片地址' : 'XYZ tile URL');
        await tileUrl.fill('http://tiles.example.test/{z}/{x}/{y}.png');
        await editor.getByLabel(zh ? '底图署名' : 'Map attribution').fill('Synthetic tiles ©');
        await saveBasemap.click();
        await expect(editor.getByRole('alert')).toContainText(
          zh ? '无法保存底图' : 'Could not save the basemap',
        );
        await tileUrl.fill('https://tiles.example.test/{z}/{x}/{y}.png?key=xyz-synthetic');
        await saveBasemap.click();
        expect((await requests()).custom).toBe(0);
        await loadMap.click();
        await expect(editor.locator('.directory-canvas[data-loaded=true]')).toBeVisible();
        await expect(editor.getByText('Synthetic tiles ©')).toBeVisible();
        expect((await requests()).custom).toBeGreaterThan(0);
      } else await form.getByRole('button', { name: labels.create, exact: true }).click();
      if (!fieldwork)
        await expect(
          page.getByRole('heading', { name: 'Language directory fixture', exact: true }),
        ).toBeVisible();
      await app.close();
      app = await launch('creation-directory-reopen', profile, undefined, undefined, locale, entry);
      page = await app.firstWindow();
      if (fieldwork && onlineDistribution) {
        const saved = path.join(profile, 'preferences', 'place-search.bin');
        const persisted = fs.existsSync(saved);
        if (persisted) expect(fs.readFileSync(saved).includes('pk.synthetic')).toBe(false);
        const getSummary = () =>
          page.evaluate(() => {
            const host = (
              window as unknown as {
                jieyuDesktop: { getPlaceSearchConfig(): Promise<unknown> };
              }
            ).jieyuDesktop;
            return host.getPlaceSearchConfig();
          });
        expect(await getSummary()).toEqual(persisted ? { provider: 'locationiq' } : null);
        const basemapFile = path.join(profile, 'preferences', 'basemap.bin');
        const basemapPersisted = fs.existsSync(basemapFile);
        if (process.env.JIEYU_VERIFY_MAP_KEYCHAIN === '1') expect(basemapPersisted).toBe(true);
        if (basemapPersisted)
          expect(fs.readFileSync(basemapFile).includes('xyz-synthetic')).toBe(false);
        const getBasemap = () =>
          page.evaluate(() =>
            (
              window as unknown as { jieyuDesktop: { getBasemap(): Promise<unknown> } }
            ).jieyuDesktop.getBasemap(),
          );
        expect(await getBasemap()).toEqual(
          basemapPersisted
            ? {
                provider: 'xyz',
                host: 'tiles.example.test',
                attribution: 'Synthetic tiles ©',
                key: expect.any(String),
              }
            : null,
        );
      }
      await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 960));
      if (
        await page
          .locator('.app-side-pane')
          .evaluate((pane) => pane.classList.contains('app-side-pane-collapsed'))
      )
        await page.locator('.app-left-rail-pane-toggle').click();
      const editProject = page.getByRole('button', { name: labels.details, exact: true });
      await editProject.click();
      const details = page.getByRole(tabbed ? 'region' : 'dialog', { name: labels.details });
      if (fieldwork) {
        // Reopening selects the first role holder; the place was saved on this language.
        await details.getByRole('tab').nth(1).click();
        await details
          .locator('.directory aside .directory-choice')
          .filter({ hasText: labels.language })
          .click();
        await details.getByRole('tab').nth(3).click();
        await expect(details.getByText('Test valley')).toBeVisible();
        await expect(details.getByText('0, 0')).toBeVisible();
        await details.getByRole('tab').nth(4).click();
        for (const source of ['A', 'B', 'V', 'T', 'L']) {
          const record = details.locator('.metric-table td').getByText(source, { exact: true });
          await expect(record).toHaveCount(1);
          await expect(record.locator('xpath=ancestor::tr').locator('th')).toHaveText('2025');
          const section = record.locator('xpath=ancestor::details');
          if (!(await record.isVisible())) await section.locator('summary').click();
          await expect(record).toBeVisible();
          const preferred = locale === 'zh-CN' ? '首选' : 'Preferred';
          const badge = record.locator('..').locator('.observation-preferred');
          if (source === 'A') await expect(badge).toHaveCount(0);
          else await expect(badge).toHaveText(preferred);
        }
        await details
          .getByText(locale === 'zh-CN' ? '使用与研究记录' : 'Use and documentation', {
            exact: true,
          })
          .click();
        await expect(
          details.locator('details[open] dl').getByText('Home', { exact: true }),
        ).toBeVisible();
        await details.getByRole('tab').nth(2).click();
        const reopened = details.locator('.scheme-title select');
        await reopened.click();
        await reopened.locator('option').filter({ hasText: 'Field script' }).click();
        await expect(details.locator('.scheme-editor input[name=name]')).toHaveValue(
          'Field script',
        );
        await expect(details.locator('.directory-content dd').nth(1)).toHaveText(
          locale === 'zh-CN' ? '工作语言' : 'Working languages',
        );
        await details.getByRole('tab').nth(1).click();
        const checks = details.locator('.language-role-checks input');
        await expect(checks).toHaveCount(2);
        await expect(checks.nth(0)).toBeChecked();
        await expect(checks.nth(1)).toBeChecked();
        await expect(details.locator('.language-bindings select')).toHaveCount(2);
        const defaults = details.locator('.language-bindings');
        await expect(defaults.locator('select[name=workingDefault] option:checked')).toHaveText(
          'Field script · Latn',
        );
        await expect(defaults.locator('select[name=objectDefault]')).toHaveValue('');
        await expect(details.locator('.directory aside .directory-choice')).toHaveCount(2);
        await details.locator('.directory aside .directory-choice[aria-current=false]').click();
        await expect(checks.nth(0)).toBeChecked();
        await expect(checks.nth(1)).not.toBeChecked();
      } else {
        if (tabbed) await details.getByRole('tab').nth(1).click();
        await expect(
          details.getByRole('region', { name: labels.object }).locator('.creation-language-member'),
        ).toHaveCount(2);
        await expect(
          details
            .getByRole('region', { name: labels.working })
            .locator('.creation-language-member'),
        ).toHaveCount(1);
      }
      if (process.env.JIEYU_PACKAGED_APP) {
        const { DatabaseSync } = await import('node:sqlite');
        const projects = fs
          .readdirSync(parent, { withFileTypes: true })
          .filter((e) => e.isDirectory());
        expect(projects).toHaveLength(1);
        const db = new DatabaseSync(path.join(parent, projects[0]!.name, 'project.sqlite'), {
          readOnly: true,
        });
        try {
          expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 51 });
          expect(db.prepare('SELECT description FROM language_distribution_places').all()).toEqual([
            { description: 'Test valley' },
          ]);
        } finally {
          db.close();
        }
      }
    } catch (error) {
      // An unsaved draft may veto the normal window close on a failed assertion.
      for (const openPage of app.windows()) {
        const openWindow = await app.browserWindow(openPage);
        await openWindow.evaluate((win) => win.destroy());
      }
      throw error;
    } finally {
      await app.close();
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(output, { recursive: true, force: true });
    }
  });
}
