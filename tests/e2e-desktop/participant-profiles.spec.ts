import { checkConsentPicker, checkDirectory, setFontScale } from './participant-layout';
import { projectInfoLayout } from './fieldwork-flags';
import type { ParticipantRow, ParticipantDetail } from '../../src/db/desktop/participantTypes';
import { capturePanelThemes } from './panel-theme-capture';
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { writeSilenceWav } from './manual-support';
import { createHash, randomUUID } from 'node:crypto';
import {
  launch,
  stubFolderDialog,
  restoreStartupSession,
  desktopCall,
} from './project-flow.fixtures';
import { buildCreationTestApp } from './creation-test-app';

if (
  process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1' &&
  projectInfoLayout &&
  process.env.VITE_DESKTOP_PARTICIPANTS_ENABLED === '1'
) {
  for (const locale of ['zh-CN', 'en-US'] as const)
    test(`participant profiles ${locale}`, async () => {
      const zh = locale === 'zh-CN';
      const root = fs.mkdtempSync(path.join(tmpdir(), 'jieyu-info-'));
      const output = path.resolve('tmp', 'info-' + randomUUID());
      const parent = path.join(root, 'projects');
      fs.mkdirSync(parent);
      const entry = await buildCreationTestApp(output);

      let app = await launch(
        'participant-profiles',
        path.join(root, 'profile'),
        undefined,
        undefined,
        locale,
        entry,
      );
      try {
        const page = await app.firstWindow();
        const win = await app.browserWindow(page);
        await win.evaluate((w) => w.setContentSize(1560, 960));
        const title = zh ? '新建项目' : 'New project';
        await page
          .locator('.desktop-recent-projects')
          .getByRole('button', { name: title, exact: true })
          .click();
        const form = page.getByRole('dialog', { name: title });
        await form
          .getByLabel(zh ? '项目名称（必填）' : 'Project name (required)')
          .fill('Fieldwork');
        await stubFolderDialog(app, parent);
        await form.getByRole('button', { name: zh ? '选择位置…' : 'Choose location…' }).click();
        for (const role of zh
          ? ['对象语言（至少一种）', '工作语言（至少一种）']
          : ['Object languages (at least one)', 'Working languages (at least one)']) {
          const picker = form.getByRole('combobox', { name: role, exact: true });
          const english = zh ? '英语' : 'English';
          await picker.fill(english);
          await form.getByRole('option', { name: english, exact: true }).click();

          await form.locator('.creation-language-popover').getByRole('button').last().click();
        }
        await form
          .getByRole('button', { name: zh ? '创建项目' : 'Create project', exact: true })
          .click();
        await expect(page.getByRole('heading', { name: 'Fieldwork', exact: true })).toBeVisible();
        await setFontScale(page, 140);
        await expect(page.locator('.desktop-dashboard h1')).toHaveCSS('font-size', '28px');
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
        const folder = path.join(
          parent,
          fs.readdirSync(parent, { withFileTypes: true }).find((entry) => entry.isDirectory())!
            .name,
        );
        const wav = path.join(folder, 'consent.wav');
        writeSilenceWav(wav);
        await call('media.create', {
          relpath: 'consent.wav',
          duration: 2,
          sha256: createHash('sha256').update(fs.readFileSync(wav)).digest('hex'),
        });
        const { id: manuscriptId } = await call<{ id: string }>('manuscripts.createText', {
          title: { und: 'Field notes' },
          operationId: randomUUID(),
        });
        const { id: layerId } = await call<{ id: string }>('layers.create', {
          manuscriptId,
          key: 'tx',
          name: { und: 'Transcription' },
          tierType: 'time-aligned',
          contentType: 'transcription',
          operationId: randomUUID(),
        });
        const { id: unitId } = await call<{ id: string }>('units.create', {
          layerId,
          startMs: null,
          endMs: null,
          text: 'Example',
          operationId: randomUUID(),
        });
        await call('speakers.assign', { unitIds: [unitId], speakerId, operationId: randomUUID() });
        const { id: limited } = await call<{ id: string }>('speakers.create', {
          name: 'Secret',
          operationId: randomUUID(),
        });
        await call('speakers.patch', {
          id: limited,
          pseudonym: { value: 'Zed', expectedRevision: 0 },
          accessRights: { value: 'confidential', expectedRevision: 0 },
          operationId: randomUUID(),
        });
        await call('customFields.createDefinition', {
          name: { und: 'Related person' },
          targetType: 'speaker',
          fieldType: 'ref',
          cardinality: 'one',
          targetTypes: ['speaker'],
        });
        await page
          .getByRole('button', {
            name: zh ? '编辑项目 Fieldwork' : 'Edit project Fieldwork',
            exact: true,
          })
          .click();
        const workspace = page.locator('.info-workspace');
        const button = (name: string) => page.getByRole('button', { name, exact: true });
        const navigation = workspace.locator(
          '.info-heading select:visible, #project-info-people-tab:visible',
        );
        await expect(navigation).toBeVisible();
        if (await navigation.evaluate((el) => el.tagName === 'SELECT'))
          await navigation.selectOption('people');
        else await navigation.click();
        const content = workspace.locator('.participant-content');
        const heading = content.getByRole('heading', { level: 2 });
        const submit = content.locator('[data-form-command=submit]');
        const cancel = content.locator('[data-form-command=cancel]');
        const alias = content.getByLabel(zh ? '化名' : 'Pseudonym', { exact: true });
        const code = content.getByLabel(zh ? '参与者编号' : 'Participant ID', { exact: true });
        const search = workspace.getByRole('searchbox');
        const speaker = zh ? '发音人' : 'Speaker';
        const newProfile = button(zh ? '新建' : 'New');
        await expect(heading).toHaveText('Nima');
        await checkDirectory(page, (width) =>
          win.evaluate((w, n) => w.setContentSize(n, 960), width),
        );
        await content.locator('.participant-materials summary').click();
        await expect(content.locator('.participant-materials table')).toContainText('Field notes');
        const columns = await content
          .locator('.participant-materials table')
          .evaluate((table: HTMLTableElement) =>
            Array.from(table.rows, (row) =>
              Array.from(row.cells, (cell) => [cell.offsetLeft, cell.offsetWidth]),
            ),
          );
        expect(columns[0]).toHaveLength(6);
        expect(columns[1]).toEqual(columns[0]);
        const materialRow = content.locator('.participant-materials tbody tr').first();
        await materialRow.evaluate(async (el) => {
          const disclosure = el.closest('details')!;
          await Promise.allSettled(
            disclosure.getAnimations({ subtree: true }).map((a) => a.finished),
          );
          el.scrollIntoView({ block: 'center', behavior: 'instant' });
        });
        await expect(materialRow).toBeInViewport({ ratio: 1 });
        await capturePanelThemes(workspace, 'participant-materials');
        await content.locator('.participant-materials summary').click();
        await content
          .locator('summary')
          .filter({ hasText: zh ? '自定义字段' : 'Custom fields' })
          .click();
        await content.getByLabel(/^Related person/).click();
        const picker = page.getByRole('dialog', {
          name: /^(Choose related objects|选择关联对象)$/,
        });
        await expect(picker.getByRole('radio', { name: /Nima/ })).toBeVisible();
        await capturePanelThemes(picker, 'related-objects');
        await page.keyboard.press('Escape');
        await expect(picker).toBeHidden();
        // Leave enough content above the consent controls to reposition them with the summary collapsed.
        await content
          .locator('summary')
          .filter({ hasText: zh ? '地域背景' : 'Geographic background' })
          .click();
        await content
          .locator('summary')
          .filter({ hasText: zh ? '社会背景' : 'Social background' })
          .click();
        const consent = content.getByRole('combobox', {
          name: zh ? '同意状态' : 'Consent status',
          exact: true,
        });
        await content
          .locator('summary')
          .filter({ hasText: zh ? '知情同意与授权' : 'Consent and permissions' })
          .click();
        const method = content.getByRole('combobox', {
          name: zh ? '同意方式' : 'Method',
          exact: true,
        });
        await checkConsentPicker(consent);
        await checkConsentPicker(method);
        await setFontScale(page, 140);
        await checkConsentPicker(consent);
        await checkConsentPicker(method);
        await setFontScale(page, 100);
        await consent.selectOption('withdrawn');
        const languages = content.locator('summary').filter({
          hasText: zh ? '语言背景' : 'Language background',
        });
        await languages.click();
        const addLanguage = button(zh ? '添加语言' : 'Add language');
        const linkEvidence = button(zh ? '关联证明' : 'Link evidence');
        for (const action of [addLanguage, linkEvidence]) {
          await expect(action).toBeVisible();
          await expect(action).toHaveClass(/panel-button--subtle/);
          await expect(action.locator('svg')).toBeVisible();
          await expect(action).not.toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
          await expect(action).toHaveCSS('border-top-width', '0px');
        }
        const left = (await addLanguage.locator('svg').boundingBox())!.x;
        expect(Math.abs(left - (await languages.boundingBox())!.x)).toBeLessThanOrEqual(1);
        expect(
          (await addLanguage.boundingBox())!.x - (await content.boundingBox())!.x,
        ).toBeGreaterThanOrEqual(4);
        await addLanguage.focus();
        await capturePanelThemes(content, 'participant-inline-actions');
        await languages.click();
        await linkEvidence.click();
        const link = page.getByRole('dialog', {
          name: zh ? '关联授权证明' : 'Link consent evidence',
        });
        const originalPicker = link.getByRole('combobox');
        await originalPicker.selectOption({ index: 1 });
        await link.getByRole('checkbox').check();
        await link.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
        await expect(link).toBeHidden();
        await expect(content.locator('.participant-proof-list')).toHaveCount(0);
        await linkEvidence.click();
        await expect(originalPicker).toHaveValue('');
        await originalPicker.selectOption({ index: 1 });
        await expect(link.getByRole('checkbox')).not.toBeChecked();
        await link.getByLabel(zh ? '开始时间' : 'Start time').fill('00:00:00.500');
        const end = link.getByLabel(zh ? '结束时间' : 'End time');
        await end.fill('00:00:02.500');
        await expect(end).toHaveAttribute('aria-invalid', 'true');
        await capturePanelThemes(link, 'participant-proof-range-error');
        await end.fill('00:00:01.250');
        await expect(end).toHaveAttribute('aria-invalid', 'false');
        const apply = button(zh ? '应用到草稿' : 'Apply to draft');
        await expect(apply).toBeDisabled();
        await link.getByRole('checkbox').check();
        await capturePanelThemes(link, 'participant-proof');
        await apply.click();
        await submit.click();
        await expect(heading).toHaveText('P001');
        await content.getByLabel(/^Related person/).click();
        await expect(picker.getByRole('radio', { name: /P001/ })).toBeVisible();
        await expect(picker).not.toContainText('Nima');
        await picker.locator('#custom-reference-search').fill('Nima');
        await expect(picker.getByRole('radio')).toHaveCount(0);
        await page.keyboard.press('Escape');
        const original = await content
          .locator('.participant-proof-list tbody tr td')
          .first()
          .innerText();
        expect(original).toBeTruthy();
        const viewEvidence = button((zh ? '查看' : 'View') + ' · ' + original);
        await expect(button((zh ? '解除关联' : 'Unlink') + ' · ' + original)).toBeVisible();
        await viewEvidence.click();
        const preview = page.getByRole('dialog', { name: zh ? '授权证明' : 'Consent evidence' });
        const audio = preview.locator('audio');
        await expect
          .poll(() => audio.evaluate((el: HTMLAudioElement) => el.currentTime))
          .toBeCloseTo(0.5);
        await audio.evaluate(async (el: HTMLAudioElement) => {
          el.muted = true;
          await el.play();
        });
        await expect
          .poll(() => audio.evaluate((el: HTMLAudioElement) => el.paused && el.currentTime))
          .toBe(1.25);
        await capturePanelThemes(preview, 'participant-preview');
        await page.keyboard.press('Escape');
        await expect(viewEvidence).toBeFocused();
        await consent.selectOption('granted');
        const field = (name: string) => content.getByLabel(name, { exact: true });
        await field(zh ? '现居地居住年限' : 'Years at current residence').fill('1.5');
        await field(zh ? '受教育年限' : 'Years of education').fill('12.5');
        await languages.click();
        await addLanguage.click();
        await field(zh ? '语言' : 'Language').selectOption('external');
        await field(zh ? '项目外语言' : 'Language outside this project').fill('Regional');
        await content
          .getByRole('combobox', { name: zh ? '习得年龄' : 'Age acquired', exact: true })
          .selectOption('specificAge');
        const age = content.getByRole('spinbutton', { name: /^(指定年龄|Specific age)/ });
        await age.press('-');
        await submit.click();
        await expect(age).toHaveAttribute('aria-invalid', 'true', { timeout: 3500 });
        await capturePanelThemes(content, 'participant-years-error');
        await age.press('Backspace');
        await age.pressSequentially('0.5');
        await expect(age).toHaveValue('0.5');
        await submit.click();
        await expect(heading).toHaveText('Nima');
        await alias.fill('Temporary');
        await win.evaluate((w) => w.setContentSize(780, 720));
        await expect(submit).toBeVisible();
        await content.locator('.directory-return').click();
        await button(zh ? '继续编辑' : 'Keep editing').click();
        await expect(alias).toHaveValue('Temporary');
        await cancel.click();
        await win.evaluate((w) => w.setContentSize(1560, 960));
        await expect(heading).toHaveText('Nima');
        await workspace.locator('.directory-choice').filter({ hasText: 'Zed' }).first().click();
        await expect(heading).toHaveText('Zed');
        await expect(content).not.toContainText('Secret');
        await expect(alias).toHaveCount(0);
        await capturePanelThemes(workspace, 'participant-restricted');
        await newProfile.click();
        await expect(content.locator('.info-summary')).toHaveCount(0);
        await expect(content.getByRole('checkbox', { checked: true })).toHaveCount(0);
        await content.getByLabel(zh ? '姓名' : 'Name', { exact: true }).fill('Private');
        await alias.fill('Lin');
        await code.fill('Ｐ００１');
        await content.getByRole('checkbox', { name: speaker, exact: true }).check();
        await content
          .getByRole('checkbox', { name: zh ? '语言顾问' : 'Language consultant' })
          .check();
        await capturePanelThemes(workspace, 'participant-create');
        await submit.click();
        await expect(
          content
            .getByText(zh ? '请输入未被占用的编号。' : 'Enter an unused participant ID.')
            .first(),
        ).toBeVisible();
        await expect(alias).toHaveValue('Lin');
        await code.fill('R20');
        await submit.click();
        await expect(heading).toHaveText('Lin');
        await expect(content.getByLabel(zh ? '姓名' : 'Name', { exact: true })).toHaveValue('••••');
        await search.fill('Private');
        await expect(workspace.locator('.info-people h2 small')).toHaveText(
          zh ? '0 / 3 人' : '0 / 3 people',
        );
        await search.fill('ｒ２０');
        await expect(workspace.locator('.info-people h2 small')).toHaveText(
          zh ? '1 / 3 人' : '1 / 3 people',
        );
        await search.clear();
        const group = workspace
          .locator('details')
          .filter({ has: page.locator('summary').filter({ hasText: speaker }) })
          .first();
        await group.locator('summary').click();
        await group.getByRole('button', { name: /Lin/ }).click();
        await expect(workspace.locator('.directory-choice[aria-current=true]')).toHaveCount(1);
        await search.fill('Nima');
        await expect(heading).toHaveText('Nima');
        await workspace.locator('.directory-choice').filter({ hasText: 'Nima' }).first().click();
        await search.clear();
        await expect(heading).toHaveText('Lin');
        await expect(group.locator('[aria-current=true]')).toBeVisible();
        const more = content.getByRole('button', { name: zh ? '更多操作' : 'More actions' });
        await expect(more.locator('span')).toBeVisible();
        await expect(more.locator(':scope > svg')).toBeHidden();
        const basic = content.locator('.participant-fields .form-grid').first();
        const tops = await basic
          .locator('input')
          .evaluateAll((fields) => fields.slice(0, 3).map((el) => el.getBoundingClientRect().top));
        expect(tops).toHaveLength(3);
        expect(Math.max(...tops) - Math.min(...tops)).toBeLessThanOrEqual(1);
        await more.press('Enter');
        await expect(more).toHaveAttribute('aria-expanded', 'true');
        await page.keyboard.press('Escape');
        await expect(more).toBeFocused();
        await capturePanelThemes(workspace, 'participant-profile');
        await content.evaluate((el) => (el.style.maxWidth = '380px'));
        await expect(more.locator('span')).toBeHidden();
        await expect(more.locator(':scope > svg')).toBeVisible();
        await more.press('Enter');
        await expect(more).toHaveAttribute('aria-expanded', 'true');
        await page.keyboard.press('Escape');
        await expect(more).toBeFocused();
        await content.evaluate((el) => el.style.removeProperty('max-width'));
        await group.locator('summary').hover();
        await group.locator('summary button').click();
        await expect(content.getByRole('checkbox', { name: speaker, exact: true })).toBeChecked();
        await cancel.click();
        await expect(heading).toHaveText('Lin');
        await button(zh ? '管理角色' : 'Manage roles').click();
        const roles = page.getByRole('dialog', {
          name: zh ? '管理项目角色' : 'Manage project roles',
        });
        await roles.getByRole('checkbox', { name: zh ? '翻译人' : 'Translator' }).check();
        await capturePanelThemes(roles, 'participant-roles');
        await button(zh ? '应用到草稿' : 'Apply to draft').click();
        await expect(content.locator('.participant-sub')).not.toContainText(
          zh ? '翻译人' : 'Translator',
        );
        await expect(content.locator('.form-action-bar')).toContainText(
          zh ? '翻译人' : 'Translator',
        );
        await alias.fill('River');
        await workspace.locator('#project-info-basic-tab').click();
        await button(zh ? '继续编辑' : 'Keep editing').click();
        await expect(alias).toHaveValue('River');
        await workspace.locator('.directory-choice').filter({ hasText: 'Nima' }).first().click();
        await button(zh ? '保存后前往' : 'Save and continue').click();
        await expect(heading).toHaveText('Nima');
        const list = () =>
          desktopCall<ParticipantRow[]>(page, sessionId, 'participants.directory', {});
        const person = (await list()).find((row) => row.code === 'R20')!;
        expect(person.pseudonym).toBe('River');
        expect(person.roles).toHaveLength(3);
        const project = await desktopCall<{ id: string }>(page, sessionId, 'project.get', {});
        const scopeId = 'project/' + project.id;
        for (const direction of ['undo', 'redo'] as const) {
          const book = await desktopCall<{
            revision: number;
            undo: { frameId: string }[];
            redo: { frameId: string }[];
          }>(page, sessionId, 'history.state', { scopeId });
          await desktopCall(page, sessionId, 'history.' + direction, {
            scopeId,
            frameId: book[direction].at(-1)!.frameId,
            revisions: { [scopeId]: book.revision },
            operationId: randomUUID(),
          });
          const row = (await list()).find((r) => r.id === person.id)!;
          expect([row.pseudonym, row.roles.length]).toEqual(
            direction === 'undo' ? ['Lin', 2] : ['River', 3],
          );
        }
        await win.evaluate((w) => w.setContentSize(780, 820));
        await setFontScale(page, 140);
        await content.locator('.directory-return').click();
        await workspace.locator('.directory-choice').filter({ hasText: 'River' }).first().click();
        await expect(heading).toHaveText('River');
        await expect(content.locator('.directory-return')).toBeVisible();
        await expect
          .poll(() => content.evaluate((el) => el.scrollWidth - el.clientWidth))
          .toBeLessThanOrEqual(1);
        await expect
          .poll(() => alias.evaluate((el) => parseFloat(getComputedStyle(el).fontSize)))
          .toBeGreaterThan(19);
        await capturePanelThemes(workspace, 'participant-narrow');
        await win.evaluate((w) => w.setContentSize(800, 600));
        await alias.fill('An unusually long participant pseudonym for a field recording');
        await expect(submit).toBeVisible();
        await capturePanelThemes(workspace, 'participant-long');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await setFontScale(page, 125);
        const inset = await workspace.evaluate((el) => window.innerWidth - el.clientWidth);
        for (const width of [1328, 960, 748]) {
          await win.evaluate((w, outer) => w.setContentSize(outer, 800), width + inset);
          await expect.poll(() => workspace.evaluate((el) => el.clientWidth)).toBe(width);
          await expect
            .poll(() => content.evaluate((el) => el.scrollWidth - el.clientWidth))
            .toBeLessThanOrEqual(1);
          await expect(alias).toHaveValue(
            'An unusually long participant pseudonym for a field recording',
          );
          await cancel.focus();
          await expect(cancel).toBeInViewport();
          await cancel.press('Tab');
          await expect(submit).toBeFocused();
          await expect(submit).toBeInViewport();
          await submit.press('Shift+Tab');
          await expect(cancel).toBeFocused();
        }
        await win.evaluate((w) => w.setContentSize(800, 600));
        await cancel.click();
        await expect(alias).toHaveValue('River');
        await content.locator('.directory-return').press('Enter');
        await expect(workspace.locator('.directory-choice[aria-current=true]')).toBeFocused();
        await setFontScale(page, 140);
        for (const w of app.windows())
          await (await app.browserWindow(w)).evaluate((w) => w.destroy());
        await app.close();
        app = await launch(
          'participant-profiles-reopen',
          path.join(root, 'profile'),
          undefined,
          undefined,
          locale,
          entry,
        );
        const reopened = await app.firstWindow();
        const restored = await restoreStartupSession(reopened);
        await expect(reopened.locator('.desktop-dashboard h1')).toHaveCSS('font-size', '28px');
        await setFontScale(reopened, 100);
        await expect(reopened.locator('.desktop-dashboard h1')).toHaveCSS('font-size', '20px');
        const first = await desktopCall<ParticipantDetail>(
          reopened,
          restored,
          'participants.detail',
          { id: speakerId },
        );
        expect(first.data.evidence).toMatchObject([{ startMs: 500, endMs: 1250 }]);
        expect(first.data.fields).toMatchObject({ residenceYears: 1.5, schoolYears: 12.5 });
        expect(first.data.languages).toMatchObject([
          { externalLabel: 'Regional', acquiredAge: 0.5 },
        ]);
        const detail = await desktopCall<ParticipantDetail>(
          reopened,
          restored,
          'participants.detail',
          { id: person.id },
        );
        expect(detail.data.fields).toMatchObject({
          code: 'R20',
          pseudonym: 'River',
          name: 'Private',
        });
        expect(detail.data.projectRoles?.sort()).toEqual(['consultant', 'speaker', 'translator']);
      } finally {
        for (const p of app.windows())
          await (await app.browserWindow(p)).evaluate((w) => w.destroy());
        await app.close();
        fs.rmSync(root, { recursive: true, force: true });
        fs.rmSync(output, { recursive: true, force: true });
      }
    });
}
