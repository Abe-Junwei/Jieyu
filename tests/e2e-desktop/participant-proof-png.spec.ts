import { capturePanelThemes } from './panel-theme-capture';
import {
  createParticipantProject,
  chooseProjectInfoTab,
  checkReopenedDates,
} from './participant-project';
import type { ParticipantDetail } from '../../src/db/desktop/participantTypes';
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import {
  launch,
  stubFolderDialog,
  restoreStartupSession,
  desktopCall,
} from './project-flow.fixtures';
import { buildCreationTestApp } from './creation-test-app';
import { assetImportNameField, assetImportSubmit } from './asset-flags';
import { dashboardEnabled } from './desktop-flags';

if (dashboardEnabled) {
  for (const locale of ['zh-CN', 'en-US'] as const)
    test(`participant project PNG ${locale}`, async () => {
      const zh = locale === 'zh-CN';
      const root = fs.mkdtempSync(path.join(tmpdir(), 'jieyu-info-'));
      const output = path.resolve('tmp', 'info-' + randomUUID());
      const parent = path.join(root, 'projects');
      fs.mkdirSync(parent);
      const entry = await buildCreationTestApp(output);

      const profile = path.join(root, 'profile');
      const startApp = () =>
        launch('participant-proof-png', profile, undefined, undefined, locale, entry);
      let app = await startApp();
      try {
        const page = await app.firstWindow();
        const win = await app.browserWindow(page);
        await win.evaluate((w) => w.setContentSize(1560, 960));
        await createParticipantProject(app, page, parent, zh);
        const sessionId = await restoreStartupSession(page);
        const { id: speakerId } = await desktopCall<{ id: string }>(
          page,
          sessionId,
          'speakers.create',
          {
            name: 'Nima',
            operationId: randomUUID(),
          },
        );
        const call = <T>(method: string, args: unknown) =>
          desktopCall<T>(page, sessionId, method, args);
        await page.context().setOffline(true);
        await expect(page.getByTestId('app-offline-status')).toBeVisible();
        const file = path.join(root, 'Audit24.png');
        fs.writeFileSync(
          file,
          Buffer.from(
            'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aizsAAAAASUVORK5CYII=',
            'base64',
          ),
        );
        const tab = page.getByRole('tab', { name: /^(Project materials|项目资料)$/ });
        await tab.click();
        await stubFolderDialog(app, file);
        const importName = /^(Import asset|导入资料)$/;
        await page.getByRole('button', { name: importName }).click();
        const importer = page.getByRole('dialog', {
          name: /^(Import project asset|导入项目资料)$/,
        });
        await importer.getByRole('textbox', { name: assetImportNameField }).fill('Audit24');
        await importer.getByRole('button', { name: assetImportSubmit }).click();
        await expect(importer).toBeHidden();
        const plate = page.getByRole('button', { name: 'Audit24.png', exact: true });
        await expect(plate).toBeVisible();
        const detail = async () =>
          (await call<ParticipantDetail>('participants.detail', { id: speakerId })).data;
        const inspect = async (total: number, marked: boolean) => {
          await tab.click();
          const card = page.locator('[data-asset-id]').filter({ hasText: 'Audit24.png' }).first();
          const label = /知情同意证明|Consent evidence/;
          if (marked) await expect(card).toContainText(label);
          else await expect(card).not.toContainText(label);
          await card.locator('.dashboard-item-title').press('Shift+F10');
          await page.getByRole('menuitem', { name: /^(Usage locations|使用位置)$/ }).click();
          const dlg = page.getByRole('dialog');
          await expect(dlg.getByTestId('asset-use-total')).toHaveText(
            new RegExp('· ' + total + '$'),
          );
          await expect(dlg).not.toContainText(/Nima|P001/);
          await page.keyboard.press('Escape');
          await expect(dlg).toBeHidden();
        };
        await inspect(0, false);
        const people = async () => {
          await page.getByRole('button', { name: /^(项目信息|Project details)$/ }).click();
          await chooseProjectInfoTab(page, 'people');
          await expect(content).toBeVisible();
        };
        const content = page.locator('.participant-content');
        const expand = async () => {
          const summary = content
            .locator('summary')
            .filter({ hasText: /知情同意与授权|Consent and permissions/ });
          await expect(summary).toBeVisible();
          const details = summary.locator('..');
          if (!(await details.evaluate((el) => el.hasAttribute('open')))) await summary.click();
          await expect(details).toHaveJSProperty('open', true);
          await expect(add).toBeVisible();
        };
        const add = content.getByRole('button', { name: /^(关联证明|Link evidence)$/ });
        const link = page.getByRole('dialog', { name: /^(关联授权证明|Link consent evidence)$/ });
        const apply = link.getByRole('button', { name: /^(应用到草稿|Apply to draft)$/ });
        const save = content.locator('[data-form-command=submit]');
        const cancel = content.locator('[data-form-command=cancel]');
        const row = content
          .locator('.participant-proof-list tr')
          .filter({ hasText: 'Audit24.png' });
        const choose = async () => {
          await expand();
          await add.click();
          await link.getByRole('combobox').selectOption({ label: 'Audit24.png' });
          for (const label of [/^(Start time|开始时间)$/, /^(End time|结束时间)$/])
            await expect(link.getByLabel(label)).toHaveCount(0);
          await expect(apply).toBeDisabled();
          await link.getByRole('checkbox').check();
          await expect(apply).toBeEnabled();
        };
        const view = async () => {
          await expand();
          await row.getByRole('button', { name: /查看|View/ }).click();
          const dlg = page.getByRole('dialog', { name: /^(授权证明|Consent evidence)$/ });
          await expect
            .poll(() => dlg.locator('img').evaluate((el: HTMLImageElement) => el.naturalWidth))
            .toBe(1);
          await page.keyboard.press('Escape');
          await expect(dlg).toBeHidden();
        };
        const unlink = async () => {
          await row.getByRole('button', { name: /解除关联|Unlink/ }).click();
          await expect(row).toHaveCount(0);
          await expect(save).toBeVisible();
        };
        await call('speakers.create', { name: 'Zora', operationId: randomUUID() });
        await people();
        const switchTo = async (n: string) => {
          await page
            .locator('.info-workspace .directory-choice')
            .filter({ hasText: n })
            .first()
            .click();
          await expect(content.getByRole('heading', { level: 2 })).toHaveText(n);
        };
        const roundtrip = async () => {
          await switchTo('Zora');
          await expand();
          await expect(row).toHaveCount(0);
          await switchTo('Nima');
          await expand();
        };
        await switchTo('Nima');
        await expand();
        await content
          .getByRole('combobox', { name: /^(同意状态|Consent status)$/ })
          .selectOption('granted');
        await content
          .getByRole('combobox', { name: /^(同意方式|Method)$/ })
          .selectOption('written');
        const birth = content.getByLabel(/^(出生日期|Date of birth)$/);
        await expect(birth).toHaveAttribute('placeholder', zh ? '年-月-日' : 'YYYY-MM-DD');
        await birth.fill('1987-abc');
        await expect(birth).toHaveAttribute('aria-invalid', 'false');
        await birth.press('Tab');
        await expect(birth).toHaveAccessibleDescription(/请填写四位年份|Enter a year/);
        await expect(birth).toHaveValue('1987-abc');
        await birth.fill('1987-0');
        await expect(birth).toHaveAttribute('aria-invalid', 'false');
        await birth.press('Enter');
        await expect(birth).toHaveAccessibleDescription(/月份应在|Month must/);
        await birth.fill('1987-02-29');
        await expect(birth).toBeFocused();
        await expect(birth).toHaveAccessibleDescription(/日期不存在|does not exist/);
        await birth.fill('1987-13');
        await expect(birth).toBeFocused();
        await expect(birth).toHaveAccessibleDescription(/月份应在|Month must/);
        await birth.press('Tab');
        await expect(birth).toHaveAccessibleDescription(/月份应在|Month must/);
        await save.click();
        await expect(birth).toHaveAccessibleDescription(/月份应在|Month must/);
        await birth.fill('9999');
        await save.click();
        await expect(birth).toHaveAccessibleDescription(/不能晚于今天|cannot be in the future/);
        await birth.fill('1987');
        await expect(birth).toHaveAttribute('aria-invalid', 'false');
        await capturePanelThemes(birth.locator('..'), 'person-birth');
        const confirmation = content.getByLabel(/^(确认日期|Confirmation date)$/);
        await confirmation.fill('wrong');
        await confirmation.press('Tab');
        await expect(confirmation).toHaveAccessibleDescription(/请填写四位年份|Enter a year/);
        await save.click();
        await expect(confirmation).toHaveAccessibleDescription(/请填写四位年份|Enter a year/);
        await confirmation.fill('2025-02-29');
        await expect(confirmation).toHaveAccessibleDescription(/日期不存在|does not exist/);
        await save.click();
        await expect(confirmation).toHaveAccessibleDescription(/日期不存在|does not exist/);
        await confirmation.fill('2026/6/15');
        await capturePanelThemes(confirmation.locator('..'), 'person-date');
        await save.click();
        await expect(save).toBeHidden();
        const original = await detail();
        expect(original.fields).toMatchObject({
          consentStatus: 'granted',
          consentMethod: 'written',
          consentDate: '2026-06-15',
          birthDate: '1987',
        });
        await choose();
        await page.keyboard.press('Escape');
        await expect(link).toBeHidden();
        expect(await detail()).toEqual(original);
        await choose();
        await apply.click();
        await expect(row).toBeVisible();
        await add.click();
        await expect(link.locator('option').filter({ hasText: 'Audit24.png' })).toHaveCount(0);
        await page.keyboard.press('Escape');
        await cancel.click();
        await roundtrip();
        await expect(birth).toHaveValue('1987');
        await expect(confirmation).toHaveValue('2026-06-15');
        await expect(row).toHaveCount(0);
        expect(await detail()).toEqual(original);
        await choose();
        await apply.click();
        await save.click();
        await expect(save).toBeHidden();
        await view();
        const linked = await detail();
        expect(linked.evidence).toHaveLength(1);
        expect(linked.fields).toEqual(original.fields);
        await unlink();
        await cancel.click();
        await view();
        await roundtrip();
        await view();
        expect(await detail()).toEqual(linked);
        await unlink();
        await save.click();
        await expect(save).toBeHidden();
        await roundtrip();
        await expect(row).toHaveCount(0);
        const removed = await detail();
        expect(removed.evidence).toHaveLength(0);
        expect(removed.fields).toEqual(original.fields);
        await choose();
        await page.keyboard.press('Escape');
        await page.locator('.info-heading .icon-btn').last().click();
        await inspect(0, true);
        const history = page.getByRole('button', { name: /^(Operation history|操作历史)/ });
        const replay = async (n: number) => {
          await history.click();
          const panel = page.getByRole('dialog', { name: /^(Operation history|操作历史)$/ });
          const r = panel.locator('.desktop-history-row').nth(n);
          await r.click();
          await expect(r).toHaveAttribute('aria-current', 'step');
          await page.keyboard.press('Escape');
          await expect(panel).toBeHidden();
        };
        await replay(1);
        expect(await detail()).toEqual(linked);
        await inspect(1, true);
        await people();
        await switchTo('Nima');
        await view();
        await page.locator('.info-heading .icon-btn').last().click();
        await replay(0);
        expect(await detail()).toEqual(removed);
        await inspect(0, true);

        await people();
        await switchTo('Nima');
        await expand();
        await birth.fill('1987/6/5');
        await confirmation.fill('2026');
        await save.click();
        await expect(save).toBeHidden();
        await roundtrip();
        await expect(birth).toHaveValue('1987-06-05');
        await expect(content.locator('.participant-age')).not.toHaveText(/约|About/);
        await expect(confirmation).toHaveValue('2026');
        for (const [input, value] of [
          [birth, '1987/6'],
          [confirmation, '2026/6'],
        ] as const) {
          await input.fill(value);
          await input.press('Alt+ArrowDown');
          const panel = page.locator('.date-input-popup[open]');
          await expect(panel.getByRole('button', { name: /^(年月|Month)$/ })).toBeVisible();
          await page.keyboard.press('Enter');
          await expect(panel).toHaveCount(0);
        }
        await expect(content.locator('.participant-age')).toHaveText(/约|About/);
        await save.click();
        await expect(save).toBeHidden();
        await app.close();
        app = await startApp();
        await checkReopenedDates(app, speakerId);
      } finally {
        for (const p of app.windows())
          await (await app.browserWindow(p)).evaluate((w) => w.destroy());
        await app.close();
        fs.rmSync(root, { recursive: true, force: true });
        fs.rmSync(output, { recursive: true, force: true });
      }
    });
}
