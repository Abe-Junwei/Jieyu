import { capturePanelThemes } from './panel-theme-capture';
import { importManuscriptMedia } from './project-flow.fixtures';
import { test, expect, type Locator } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { launch, stubFolderDialog, desktopCall } from './project-flow.fixtures';
import { buildCreationTestApp } from './creation-test-app';
const fieldwork = process.env.VITE_DESKTOP_FIELDWORK_PANELS_ENABLED === '1';
const tabbed = fieldwork || process.env.VITE_DESKTOP_PROJECT_INFO_TABS_ENABLED === '1';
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
      await page
        .locator('.desktop-recent-projects')
        .getByRole('button', { name: labels.title, exact: true })
        .click();
      let dialog = page.getByRole('dialog', { name: labels.title, exact: true });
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
      await object.fill(locale === 'zh-CN' ? '日语' : 'Japanese');
      await expect(
        dialog.getByRole('option', { name: locale === 'zh-CN' ? '日语' : 'Japanese', exact: true }),
      ).toBeVisible();
      await page.screenshot({
        path: path.resolve(`test-results/creation-form-${locale}-languages.png`),
        animations: 'disabled',
      });
      const objectGroup = dialog.getByRole('region', { name: labels.object });
      const spelling = objectGroup.locator('select');
      if (fieldwork) await expect(spelling).toHaveCount(0);
      else {
        await expect(spelling).toHaveValue('');
        await expect(spelling).toHaveCSS(
          'background-position',
          'calc(100% - 26px) 50%, calc(100% - 10px) 50%',
        );
        await expect(spelling).toHaveCSS('background-image', /url/);
        expect(
          await spelling.evaluate((select) => getComputedStyle(select, '::picker-icon').display),
        ).toBe('none');
        await expect(spelling).toHaveCSS('padding-right', '34px');
        await spelling.selectOption({ index: 1 });
      }
      const working = dialog.getByRole('combobox', { name: labels.working, exact: true });
      await working.fill(labels.query);
      await dialog.getByRole('option', { name: labels.english, exact: true }).click();
      await dialog.locator('.creation-candidate-confirm').click();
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
      await expect(
        dialog.getByRole('combobox', { name: labels.object, exact: true }),
      ).toBeFocused();
      await page.keyboard.press('Escape'); // closes only the active language list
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
      await window.evaluate((win) => win.setContentSize(960, 760));
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      const narrowWorking = dialog.getByRole('combobox', { name: labels.working, exact: true });
      await narrowWorking.fill(locale === 'zh-CN' ? '日语' : 'Japanese');
      const anchor = await dialog
        .locator('.creation-dialog-body')
        .evaluate((body) => body.scrollTop);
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
      const popupBottom = await dialog
        .locator('.creation-language-popover')
        .evaluate((element) => element.getBoundingClientRect().bottom);
      const footerTop = await dialog
        .locator('.creation-dialog-footer')
        .evaluate((element) => element.getBoundingClientRect().top);
      expect(popupBottom).toBeLessThanOrEqual(footerTop);
      await narrowWorking.press('Enter');
      await expect(candidate).toHaveAttribute('aria-selected', 'true');
      await dialog.locator('.creation-candidate-confirm').click();
      await expect(
        dialog
          .getByRole('region', { name: labels.working })
          .getByText(locale === 'zh-CN' ? '日语' : 'Japanese', { exact: true }),
      ).toBeVisible();
      await expect(narrowWorking).toBeFocused();
      await expect
        .poll(async () =>
          Math.abs(
            (await dialog.locator('.creation-dialog-body').evaluate((body) => body.scrollTop)) -
              anchor,
          ),
        )
        .toBeLessThanOrEqual(32);
      await page.screenshot({
        path: path.resolve(`test-results/creation-form-${locale}-dark-narrow.png`),
        animations: 'disabled',
      });
      const bounds = await dialog.boundingBox();
      expect(bounds!.height).toBeLessThanOrEqual(760 * 0.85 + 2);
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
        await dialog.getByRole('combobox', { name: role, exact: true }).fill(labels.query);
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
        if (
          await page
            .locator('.app-side-pane')
            .evaluate((pane) => pane.classList.contains('app-side-pane-collapsed'))
        )
          await page.locator('.app-left-rail-pane-toggle').click();
      };
      await showProjectSidebar();
      await capturePanelThemes(page.locator('.app-side-pane'), 'project-info-sidebar');
      await page
        .getByRole('button', {
          name: `${locale === 'zh-CN' ? '编辑项目' : 'Edit project'} ${name}`,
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
        await expect(details.locator('#metadata-description')).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(titleField).toBeFocused();
        await titleField.fill('');
        await details.locator('.panel-button--primary').click();
        await expect(titleField).toBeFocused();
        await titleField.fill(name);
        await details.getByRole('tab').first().press('ArrowRight');
        await expect(details.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'true');
        await capturePanelThemes(details, 'project-info-languages');
        await expect(details.getByRole('tabpanel')).toBeVisible();
        await expect(details.getByRole('tab')).toHaveCount(2);
        await details.screenshot({
          path: path.resolve(`test-results/project-languages-${locale}.png`),
        });

        await details.getByRole('tab').first().click();
      }
      const description = '  Cafe\u0301 · 调查记录\n第二行  ';
      if (tabbed) await details.locator('#metadata-description').fill(description);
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
            name: `${locale === 'zh-CN' ? '编辑项目' : 'Edit project'} ${renamed}`,
            exact: true,
          })
          .click();
        await expect(page.locator('#metadata-description')).toHaveValue(description);
        await page
          .getByRole('button', { name: locale === 'zh-CN' ? '取消' : 'Cancel', exact: true })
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
        name: locale === 'zh-CN' ? '首页' : 'Home',
        exact: true,
      });
      await home.click();
      const query = page.getByRole('textbox', {
        name: /^(Search transcript titles|搜索转写稿标题)$/,
      });
      await query.fill('no-such-transcript-072');
      await expect(page.locator('#dashboard-manuscripts .desktop-collection-state')).toContainText(
        /No matching transcripts|没有匹配的转写稿/,
      );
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
      await expect(importRecording).toHaveCSS('background-color', 'rgb(67, 56, 202)');
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await expect(importRecording).toHaveCSS('background-color', 'rgb(91, 91, 214)');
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
          (await manuscriptInfo.locator('.creation-language-row').first().boundingBox())!.y,
        );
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
        await expect(start).toBeVisible();
        await checkMetadataFooter(asset);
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
        await expect(asset.locator('#capture-longitude')).toHaveValue('120.5');
        await asset.getByRole('button', { name: labels.cancel, exact: true }).click();
        await expect(description).toHaveValue('Field notes');
      }
      for (const orthography of await manuscriptInfo
        .locator('.creation-language-row select')
        .all()) {
        await expect(orthography).toHaveCSS('height', '32px');
        await expect(orthography.locator('selectedcontent')).toHaveCSS('white-space', 'nowrap');
      }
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

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`project language varieties stay aligned and persist by role after reopening ${locale}`, async () => {
    const labels =
      locale === 'zh-CN'
        ? {
            confirm: '确定',
            create: '创建项目',
            newProject: '新建项目',
            name: '项目名称（必填）',
            choose: '选择位置…',
            changeLocation: '更改位置…',
            locationEmpty: '尚未选择文件夹',
            object: '对象语言（至少一种）',
            working: '工作语言（至少一种）',
            language: '英语',
            dialect: '方言',
            vernacular: '土语',
            varieties: '英语 方言和土语',
            detailsButton: '编辑项目 Language varieties fixture',
            details: '项目信息',
            save: tabbed ? '保存修改' : '保存',
            remove: '移除 Northern English',
            dialects: '方言：Northern English、Southern English',
            remaining: '方言：Southern English',
            vernaculars: '土语：Local English',
          }
        : {
            confirm: 'Confirm',
            create: 'Create project',
            newProject: 'New project',
            name: 'Project name (required)',
            choose: 'Choose location…',
            changeLocation: 'Change location…',
            locationEmpty: 'No folder selected',
            object: 'Object languages (at least one)',
            working: 'Working languages (at least one)',
            language: 'English',
            dialect: 'Dialects',
            vernacular: 'Vernaculars',
            varieties: 'English Dialects and vernaculars',
            detailsButton: 'Edit project Language varieties fixture',
            details: 'Project details',
            save: tabbed ? 'Save changes' : 'Save',
            remove: 'Remove Northern English',
            dialects: 'Dialects: Northern English, Southern English',
            remaining: 'Dialects: Southern English',
            vernaculars: 'Vernaculars: Local English',
          };
    test.skip(!enabled, 'Dashboard feature is disabled');
    test.setTimeout(120_000);
    const root = fs.realpathSync.native(fs.mkdtempSync(path.join(tmpdir(), 'jieyu-varieties-')));
    const output = path.resolve('tmp', `creation-varieties-${randomUUID()}`);
    const profile = path.join(root, 'profile');
    const parent = path.join(root, 'projects');
    fs.mkdirSync(parent);
    const entry = await buildCreationTestApp(output);
    let app = await launch('creation-varieties', profile, undefined, undefined, locale, entry);
    try {
      let page = await app.firstWindow();
      const window = await app.browserWindow(page);
      await window.evaluate((win) => win.setContentSize(1280, 960));
      await page
        .locator('.desktop-recent-projects')
        .getByRole('button', { name: labels.newProject, exact: true })
        .click();
      const form = page.getByRole('dialog', { name: labels.newProject });
      const name = form.getByLabel(labels.name);
      await name.fill('Language varieties fixture');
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
      let object = form.getByRole('region', { name: labels.object });
      let working = form.getByRole('region', { name: labels.working });
      const objectPicker = object.getByRole('combobox', { name: labels.object, exact: true });
      await objectPicker.click();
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
      await pendingTag.click();
      await expect(hoverCandidate).toHaveAttribute('aria-selected', 'false');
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
        const confirm = popup.getByRole('button', { name: labels.confirm, exact: true });
        const lastButton = popup.getByRole('button').last();
        await expect(lastButton).toHaveText(labels.confirm);
        await confirm.click();
        await expect(popup).toHaveCount(0);
        await expect(picker).toBeFocused();
      }
      if (fieldwork) {
        await expect(form.locator('.creation-variety-toggle')).toHaveCount(0);
        await form.getByRole('button', { name: labels.create, exact: true }).click();
        await expect(
          page.getByRole('heading', { name: 'Language varieties fixture', exact: true }),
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
        await page.getByRole('button', { name: labels.detailsButton, exact: true }).click();
        const editor = page.getByRole('region', { name: labels.details, exact: true });
        await editor.getByRole('tab').nth(1).click();
        object = editor.getByRole('region', { name: labels.object });
        working = editor.getByRole('region', { name: labels.working });
      }
      const picker = object.getByRole('combobox', { name: labels.object, exact: true });
      const items = object.locator('.creation-language-member');
      const firstItem = items.first();
      const toggle = firstItem.getByRole('button', { name: labels.varieties });
      const firstBounds = (await firstItem.boundingBox())!;
      const nextBounds = (await items.nth(1).boundingBox())!;
      expect(nextBounds.y - firstBounds.y - firstBounds.height).toBeCloseTo(16);
      expect((await picker.boundingBox())!.y - nextBounds.y - nextBounds.height).toBeCloseTo(16);
      await toggle.focus();
      await expect(toggle).toBeFocused();
      const left = await object
        .locator(':scope > .dialog-field-label')
        .evaluate((node) => node.getBoundingClientRect().left);
      expect(firstBounds.x).toBeCloseTo(left);
      expect((await toggle.boundingBox())!.x).toBeGreaterThan(left);
      await toggle.click();
      const dialect = firstItem.getByLabel(labels.dialect, { exact: true });
      const vernacular = firstItem.getByLabel(labels.vernacular, { exact: true });
      expect((await dialect.boundingBox())!.x).toBeGreaterThan(
        (await firstItem.getByText(labels.dialect, { exact: true }).boundingBox())!.x,
      );
      expect((await vernacular.boundingBox())!.x).toBeCloseTo((await dialect.boundingBox())!.x);
      expect(
        (await object.getByRole('combobox', { name: labels.object, exact: true }).boundingBox())?.x,
      ).toBeCloseTo(left);
      for (const value of ['Northern English', 'Southern English']) {
        await dialect.fill(value);
        await dialect.press('Enter');
      }
      await expect(firstItem.getByRole('button', { name: labels.remove })).toBeVisible();
      await window.evaluate((win) => win.setContentSize(960, 760));
      await dialect.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `test-results/project-language-varieties-${locale}.png`,
        animations: 'disabled',
      });
      await toggle.click();
      await expect(object.getByText(labels.dialects)).toBeVisible();
      await working.getByRole('button', { name: labels.varieties }).click();
      const workingVernacular = working.getByLabel(labels.vernacular, { exact: true });
      await workingVernacular.fill('Local English');
      await workingVernacular.press('Enter');
      if (fieldwork) await page.getByRole('button', { name: labels.save, exact: true }).click();
      else await form.getByRole('button', { name: labels.create, exact: true }).click();
      await expect(
        page.getByRole('heading', { name: 'Language varieties fixture', exact: true }),
      ).toBeVisible();

      await app.close();
      app = await launch('creation-varieties-reopen', profile, undefined, undefined, locale, entry);
      page = await app.firstWindow();
      await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 960));
      if (
        await page
          .locator('.app-side-pane')
          .evaluate((pane) => pane.classList.contains('app-side-pane-collapsed'))
      )
        await page.locator('.app-left-rail-pane-toggle').click();
      const editProject = page.getByRole('button', { name: labels.detailsButton, exact: true });
      await editProject.click();
      const details = page.getByRole(tabbed ? 'region' : 'dialog', { name: labels.details });
      if (tabbed) await details.getByRole('tab').nth(1).click();
      const reopenedObject = details.getByRole('region', { name: labels.object });
      const reopenedWorking = details.getByRole('region', {
        name: labels.working,
      });
      await expect(reopenedObject.getByText(labels.dialects)).toBeVisible();
      await expect(reopenedWorking.getByText(labels.vernaculars)).toBeVisible();
      await reopenedObject.getByRole('button', { name: labels.varieties }).click();
      const pendingDialect = reopenedObject.getByLabel(labels.dialect, { exact: true });
      const saveDetails = details.getByRole('button', { name: labels.save, exact: true });
      await pendingDialect.fill('Uncommitted dialect');
      await saveDetails.click();
      await expect(details).toBeVisible();
      await expect(pendingDialect).toBeFocused();
      await expect(pendingDialect).toHaveValue('Uncommitted dialect');
      await pendingDialect.fill('');
      await reopenedObject.getByRole('button', { name: labels.remove }).click();
      await details.getByRole('button', { name: labels.save, exact: true }).click();
      await expect(details).toBeHidden();
      await editProject.click();
      if (tabbed) await details.getByRole('tab').nth(1).click();
      await expect(reopenedObject.getByText(labels.remaining)).toBeVisible();
      await expect(reopenedWorking.getByText(labels.vernaculars)).toBeVisible();
    } finally {
      await app.close();
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(output, { recursive: true, force: true });
    }
  });
}
