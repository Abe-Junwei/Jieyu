import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { launch, stubFolderDialog, desktopCall } from './project-flow.fixtures';
import { buildCreationTestApp } from './creation-test-app';
const enabled = process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1';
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
      await page.getByRole('button', { name: labels.title, exact: true }).click();
      let dialog = page.getByRole('dialog', { name: labels.title, exact: true });
      await expect(dialog.getByLabel(labels.name)).toBeFocused();
      await dialog.getByRole('button', { name: labels.create, exact: true }).click();
      await expect(dialog).toBeVisible();
      const toast = page.locator('.transcription-toast');
      await expect(toast).toBeVisible();
      expect(
        await toast.evaluate((element) => {
          const box = element.getBoundingClientRect();
          return element.contains(
            document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2),
          );
        }),
      ).toBe(true);
      await page.screenshot({
        path: path.resolve(`test-results/creation-form-${locale}-validation.png`),
        animations: 'disabled',
      });
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.screenshot({
        path: path.resolve(`test-results/creation-form-${locale}-validation-dark.png`),
        animations: 'disabled',
      });
      await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
      await toast.locator('button').last().click();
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
      await expect(spelling).toHaveValue('');
      await spelling.selectOption({ index: 1 });
      const working = dialog.getByRole('combobox', { name: labels.working, exact: true });
      await working.fill(labels.query);
      await dialog.getByRole('option', { name: labels.english, exact: true }).click();
      await dialog.locator('.creation-candidate-confirm').click();
      await object.fill('synthetic-language-not-in-catalog');
      await dialog.getByRole('button', { name: labels.register, exact: true }).click();
      const registration = page.getByRole('dialog', { name: labels.registerTitle, exact: true });
      await registration.getByRole('button', { name: labels.registerTitle, exact: true }).click();
      await expect(page.locator('.transcription-toast')).toBeVisible();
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
      await page.locator('.transcription-toast button').last().click();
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
      await page.getByRole('button', { name: labels.title, exact: true }).click();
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
      await dialog
        .getByRole('region', { name: labels.object })
        .locator('select')
        .selectOption({ index: 1 });
      await dialog.getByRole('button', { name: labels.create, exact: true }).click();
      await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
      const folder = path.join(parent, name);
      expect(fs.existsSync(path.join(folder, 'project.sqlite'))).toBe(true);
      await page
        .getByRole('button', {
          name: locale === 'zh-CN' ? '查看项目信息' : 'View project details',
          exact: true,
        })
        .click();
      const details = page.getByRole('dialog', {
        name: locale === 'zh-CN' ? '项目信息' : 'Project details',
        exact: true,
      });
      const renamed = `${name} revised`;
      await details
        .getByLabel(locale === 'zh-CN' ? '名称（必填）' : 'Name (required)')
        .fill(renamed);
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
        .getByRole('button', { name: locale === 'zh-CN' ? '保存' : 'Save', exact: true })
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
      await page
        .getByRole('button', {
          name: locale === 'zh-CN' ? '创建记录…' : 'Creation history…',
          exact: true,
        })
        .click();
      const records = page.getByRole('dialog', {
        name: locale === 'zh-CN' ? '创建记录' : 'Creation history',
        exact: true,
      });
      await expect(
        records.getByText(`${name} · ${locale === 'zh-CN' ? '已完成' : 'Completed'}`, {
          exact: true,
        }),
      ).toBeVisible();
      await expect(records.getByText(folder, { exact: true })).toBeVisible();
      await page.screenshot({
        path: path.resolve(`test-results/creation-history-${locale}-light.png`),
        animations: 'disabled',
      });
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.screenshot({
        path: path.resolve(`test-results/creation-history-${locale}-dark.png`),
        animations: 'disabled',
      });
      await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
      await stubFolderDialog(app, parent);
      await records
        .getByRole('button', {
          name: locale === 'zh-CN' ? '核对并打开…' : 'Check and open…',
          exact: true,
        })
        .click();
      const recovered = page.getByRole('dialog', {
        name: locale === 'zh-CN' ? '核对创建结果' : 'Check project creation',
        exact: true,
      });
      await expect(recovered).toBeVisible();
      await recovered
        .getByRole('button', { name: locale === 'zh-CN' ? '完成' : 'Done', exact: true })
        .click();
      const originalDatabase = fs.readFileSync(path.join(folder, 'project.sqlite'));
      await records
        .getByRole('button', {
          name: locale === 'zh-CN' ? '清理记录…' : 'Clear records…',
          exact: true,
        })
        .click();
      const clearing = page.getByRole('dialog', {
        name: locale === 'zh-CN' ? '清理本机创建记录？' : 'Clear local creation records?',
        exact: true,
      });
      await page.keyboard.press('Escape');
      const clearEntry = records.getByRole('button', {
        name: locale === 'zh-CN' ? '清理记录…' : 'Clear records…',
        exact: true,
      });
      await expect(clearEntry).toBeFocused();
      await clearEntry.click();
      await clearing.getByRole('button', { name: labels.cancel, exact: true }).click();
      await expect(clearEntry).toBeFocused();
      await clearEntry.click();
      const confirmClear = clearing.getByRole('button', {
        name: locale === 'zh-CN' ? '清理记录' : 'Clear records',
        exact: true,
      });
      await expect(confirmClear).toBeDisabled();
      const acknowledgements = clearing.getByRole('checkbox');
      await expect(acknowledgements).toHaveCount(2);
      await acknowledgements.nth(0).check();
      await expect(confirmClear).toBeDisabled();
      await acknowledgements.nth(1).check();
      await expect(confirmClear).toBeEnabled();
      await page.screenshot({
        path: path.resolve(`test-results/creation-history-${locale}-clear.png`),
        animations: 'disabled',
      });
      await confirmClear.click();
      await expect(records.getByRole('listitem')).toHaveCount(0);
      expect(fs.readFileSync(path.join(folder, 'project.sqlite')).equals(originalDatabase)).toBe(
        true,
      );
      await records
        .getByRole('button', { name: locale === 'zh-CN' ? '完成' : 'Done', exact: true })
        .click();
      await page
        .getByRole('button', {
          name: locale === 'zh-CN' ? '新建转写稿' : 'New transcript',
          exact: true,
        })
        .click();
      const manuscript = page.getByRole('dialog', {
        name: locale === 'zh-CN' ? '新建转写稿' : 'New transcript',
        exact: true,
      });
      await manuscript
        .getByLabel(locale === 'zh-CN' ? '转写稿名称（必填）' : 'Transcript name (required)')
        .fill('Synthetic manuscript');
      await manuscript
        .getByLabel(
          locale === 'zh-CN'
            ? '起始转写层名称（必填）'
            : 'Initial transcription layer name (required)',
        )
        .fill('Transcription');
      await manuscript
        .getByRole('button', {
          name: locale === 'zh-CN' ? '修改语言…' : 'Modify languages…',
          exact: true,
        })
        .click();
      const languageDialog = page.getByRole('dialog', {
        name: locale === 'zh-CN' ? '修改转写稿语言' : 'Modify transcript languages',
        exact: true,
      });
      const selected = languageDialog.getByRole('checkbox', { name: labels.english, exact: true });
      await selected.focus();
      await page.keyboard.press('Space');
      await expect(selected).not.toBeChecked();
      await expect(selected).toBeFocused();
      await page.keyboard.press('Space');
      await expect(selected).toBeChecked();
      await expect(selected).toBeFocused();
      const workingTab = languageDialog.getByRole('tab', {
        name: locale === 'zh-CN' ? '工作语言' : 'Working languages',
        exact: true,
      });
      await workingTab.focus();
      await page.keyboard.press('Home');
      await expect(
        languageDialog.getByRole('tab', {
          name: locale === 'zh-CN' ? '对象语言' : 'Object languages',
          exact: true,
        }),
      ).toBeFocused();
      await page.keyboard.press('End');
      await expect(workingTab).toBeFocused();
      await expect(workingTab).toHaveAttribute('aria-selected', 'true');
      await expect(languageDialog.getByRole('status')).toHaveCount(0);
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
      expect(await selected.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe(
        'rgb(17, 17, 17)',
      );
      expect(
        await selected.evaluate(
          (element) =>
            element.closest('.metadata-language-selected')!.getBoundingClientRect().height,
        ),
      ).toBe(88);
      await page.screenshot({
        path: path.resolve(`test-results/manuscript-languages-${locale}-light.png`),
        animations: 'disabled',
      });
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await page.screenshot({
        path: path.resolve(`test-results/manuscript-languages-${locale}-dark.png`),
        animations: 'disabled',
      });
      await languageDialog
        .getByRole('button', {
          name: locale === 'zh-CN' ? '应用语言选择' : 'Apply language selection',
          exact: true,
        })
        .click();
      await expect(
        manuscript.getByRole('button', {
          name: locale === 'zh-CN' ? '修改语言…' : 'Modify languages…',
          exact: true,
        }),
      ).toBeFocused();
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
      await page
        .getByRole('button', {
          name: locale === 'zh-CN' ? '新建转写稿' : 'New transcript',
          exact: true,
        })
        .click();
      await manuscript
        .getByLabel(locale === 'zh-CN' ? '转写稿名称（必填）' : 'Transcript name (required)')
        .fill('Synthetic audio manuscript');
      await manuscript
        .getByLabel(
          locale === 'zh-CN'
            ? '起始转写层名称（必填）'
            : 'Initial transcription layer name (required)',
        )
        .fill('Transcription');
      await manuscript
        .getByRole('radio', {
          name: locale === 'zh-CN' ? '导入录音' : 'Import recording',
          exact: true,
        })
        .check();
      const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
      if (!seed) throw new Error('missing recording fixture');
      await stubFolderDialog(app, path.join(seed, 'clip.wav'));
      await manuscript
        .getByRole('button', {
          name: locale === 'zh-CN' ? '选择录音文件…' : 'Choose recording file…',
          exact: true,
        })
        .click();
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
      await page.locator('.dashboard-project-more').click();
      await page
        .getByRole('menuitem', {
          name: locale === 'zh-CN' ? '回收站…' : 'Recycle bin…',
          exact: true,
        })
        .click();
      await page
        .locator('#desktop-recycle')
        .getByRole('button', {
          name: locale === 'zh-CN' ? '恢复转写稿' : 'Restore transcript',
          exact: true,
        })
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
          name: locale === 'zh-CN' ? '新建转写稿' : 'New transcript',
          exact: true,
        })
        .click();
      await manuscript
        .getByLabel(locale === 'zh-CN' ? '转写稿名称（必填）' : 'Transcript name (required)')
        .fill('Reuse recording');
      await manuscript
        .getByLabel(
          locale === 'zh-CN'
            ? '起始转写层名称（必填）'
            : 'Initial transcription layer name (required)',
        )
        .fill('Transcription');
      await manuscript
        .getByRole('radio', {
          name: locale === 'zh-CN' ? '已有录音' : 'Existing recording',
          exact: true,
        })
        .check();
      await manuscript
        .getByRole('combobox', {
          name: locale === 'zh-CN' ? '选择录音…' : 'Choose recording…',
          exact: true,
        })
        .selectOption({ index: 1 });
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
      await page.getByRole('button', { name: labels.title, exact: true }).click();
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
            dialect: '方言（可选）',
            vernacular: '土语（可选）',
            detailsButton: '查看项目信息',
            details: '项目信息',
            save: '保存',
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
            dialect: 'Dialects (optional)',
            vernacular: 'Vernaculars (optional)',
            detailsButton: 'View project details',
            details: 'Project details',
            save: 'Save',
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
      await page.getByRole('button', { name: labels.newProject, exact: true }).click();
      const form = page.getByRole('dialog', { name: labels.newProject });
      const name = form.getByLabel(labels.name);
      await name.fill('Language varieties fixture');
      const location = form.locator('output#creation-project-location');
      await expect(location).toHaveText(labels.locationEmpty);
      await stubFolderDialog(app, parent);
      await form.getByRole('button', { name: labels.choose }).click();
      await expect(location).toHaveText(parent);
      const locationBounds = (await form
        .getByRole('button', { name: labels.changeLocation })
        .boundingBox())!;
      const nameBounds = (await name.boundingBox())!;
      expect(locationBounds.x + locationBounds.width).toBeCloseTo(nameBounds.x + nameBounds.width);
      const object = form.getByRole('region', { name: labels.object });
      const working = form.getByRole('region', { name: labels.working });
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
      const picker = objectPicker;
      const items = object.locator('.creation-language-member');
      const firstItem = items.first();
      const disclosure = firstItem.locator('summary');
      const firstBounds = (await firstItem.boundingBox())!;
      const nextBounds = (await items.nth(1).boundingBox())!;
      expect(nextBounds.y - firstBounds.y - firstBounds.height).toBeCloseTo(16);
      expect((await picker.boundingBox())!.y - nextBounds.y - nextBounds.height).toBeCloseTo(16);
      await disclosure.focus();
      await expect(disclosure).toBeFocused();
      expect((await disclosure.boundingBox())!.width).toBeLessThan(firstBounds.width / 2);
      const row = (await firstItem.locator('.creation-language-row').boundingBox())!;
      expect((await disclosure.boundingBox())!.y - row.y - row.height).toBeCloseTo(4);
      await disclosure.press('Enter');
      const dialect = firstItem.getByLabel(labels.dialect, { exact: true });
      const vernacular = firstItem.getByLabel(labels.vernacular, { exact: true });
      const left = await object
        .locator('.creation-label')
        .evaluate((node) => node.getBoundingClientRect().left);
      expect((await dialect.boundingBox())?.x).toBeCloseTo(left + 16);
      expect((await vernacular.boundingBox())?.x).toBeCloseTo(left + 16);
      expect((await disclosure.boundingBox())?.x).toBeCloseTo(left + 16);
      expect(
        (await object.getByRole('combobox', { name: labels.object, exact: true }).boundingBox())?.x,
      ).toBeCloseTo(left);
      for (const value of ['Northern English', 'Southern English']) {
        await dialect.fill(value);
        await dialect.press('Enter');
      }
      await expect(object.getByText(labels.dialects)).toBeVisible();
      await window.evaluate((win) => win.setContentSize(960, 760));
      await dialect.scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `test-results/project-language-varieties-${locale}.png`,
        animations: 'disabled',
      });
      await disclosure.click();
      await working.locator('summary').click();
      const workingVernacular = working.getByLabel(labels.vernacular, { exact: true });
      await workingVernacular.fill('Local English');
      await workingVernacular.press('Enter');
      await form.getByRole('button', { name: labels.create, exact: true }).click();
      await expect(
        page.getByRole('heading', { name: 'Language varieties fixture', exact: true }),
      ).toBeVisible();

      await app.close();
      app = await launch('creation-varieties-reopen', profile, undefined, undefined, locale, entry);
      page = await app.firstWindow();
      await page.getByRole('button', { name: labels.detailsButton }).click();
      const details = page.getByRole('dialog', { name: labels.details });
      const reopenedObject = details.getByRole('region', { name: labels.object });
      const reopenedWorking = details.getByRole('region', {
        name: labels.working,
      });
      await expect(reopenedObject.getByText(labels.dialects)).toBeVisible();
      await expect(reopenedWorking.getByText(labels.vernaculars)).toBeVisible();
      await reopenedObject.locator('summary').first().click();
      await reopenedObject.getByRole('button', { name: labels.remove }).click();
      await details.getByRole('button', { name: labels.save, exact: true }).click();
      await expect(details).toBeHidden();
      await page.getByRole('button', { name: labels.detailsButton }).click();
      await expect(reopenedObject.getByText(labels.remaining)).toBeVisible();
      await expect(reopenedWorking.getByText(labels.vernaculars)).toBeVisible();
    } finally {
      await app.close();
      fs.rmSync(root, { recursive: true, force: true });
      fs.rmSync(output, { recursive: true, force: true });
    }
  });
}
