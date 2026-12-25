import { checkControlEdges } from './control-edges';
import { expectDisclosureMotion } from './motion-frames';
import type { IpcHost } from './fieldwork-interrupt';
import { checkProofPlayback } from './participant-proof-playback';
import { createParticipantProject, chooseProjectInfoTab } from './participant-project';
import {
  checkConsentPicker,
  checkDirectory,
  checkFocusEdges,
  setFontScale,
} from './participant-layout';
import { participantsEnabled } from './fieldwork-flags';
import type { ParticipantRow, ParticipantDetail } from '../../src/db/desktop/participantTypes';
import { capturePanelThemes, expectPanelFocus } from './panel-theme-capture';
import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { writeSilenceWav } from './manual-support';
import { createHash, randomUUID } from 'node:crypto';
import { launch, restoreStartupSession, desktopCall } from './project-flow.fixtures';
import { buildCreationTestApp } from './creation-test-app';
import { dashboardEnabled } from './desktop-flags';

if (dashboardEnabled && participantsEnabled) {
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
        await createParticipantProject(app, page, parent, zh);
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
        await call('speakers.patch', {
          id: speakerId,
          operationId: randomUUID(),
          projectRoles: { value: ['translator'], expectedRevision: 0 },
        });
        const extraMaterials = [];
        for (let i = 1; i <= 5; i++) {
          const item = await call<{ id: string }>('manuscripts.createText', {
            title: { und: 'Session ' + i },
            operationId: randomUUID(),
          });
          extraMaterials.push(item.id);
        }
        // The material-role editor is not exposed yet. Seed only this independent
        // manuscript assignment in the test's disposable project.
        const fixture = new DatabaseSync(path.join(folder, 'project.sqlite'));
        try {
          fixture.exec('BEGIN IMMEDIATE');
          fixture
            .prepare('INSERT INTO manuscript_people(owner_id,person_id) VALUES(?,?)')
            .run(manuscriptId, speakerId);
          fixture
            .prepare(
              "INSERT INTO manuscript_roles(owner_id,person_id,role) VALUES(?,?,'translator')",
            )
            .run(manuscriptId, speakerId);
          const insert = fixture.prepare(
            'INSERT INTO manuscript_people(owner_id,person_id) VALUES(?,?)',
          );
          for (const id of extraMaterials) insert.run(id, speakerId);
          fixture.exec('COMMIT');
        } finally {
          fixture.close();
        }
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
        const custom = await call<{ id: string }>('customFields.createDefinition', {
          name: { und: 'Field note' },
          targetType: 'speaker',
          fieldType: 'text',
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
            name: zh ? '项目信息' : 'Project details',
            exact: true,
          })
          .click();
        const workspace = page.locator('.info-workspace');
        const button = (name: string) => page.getByRole('button', { name, exact: true });
        const navigation = workspace.locator(
          '.info-heading select:visible, #project-info-people-tab:visible',
        );
        const failRead = (method: 'assets.catalog' | 'assets.uses' | 'participants.detail') =>
          app.evaluate((main, op) => {
            type Handler = (...args: unknown[]) => Promise<unknown>;
            const calls = (
              main as unknown as { ipcMain: { _invokeHandlers: Map<string, Handler> } }
            ).ipcMain._invokeHandlers;
            const original = calls.get('desktop:call')!;
            calls.set('desktop:call', async (...args) => {
              if (args[2] !== op) return original(...args);
              // Fail every read of the selected profile until the new-profile request.
              if (op === 'participants.detail' && (args[3] as { id: string | null }).id !== null)
                throw new Error('interrupted profile read');
              calls.set('desktop:call', original);
              if (op === 'participants.detail') return original(...args);
              throw new Error('interrupted test usage read');
            });
          }, method);
        await expect(navigation).toBeVisible();
        await failRead('participants.detail');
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
        const newProfile = content.getByRole('button', {
          name: zh ? '新建参与者' : 'New participant',
          exact: true,
        });
        const detailError = content.getByRole('alert');
        await expect(detailError.getByRole('button', { name: /^(Retry|重试)$/ })).toBeVisible();
        await expect(
          workspace.locator('.participant-directory .directory-choice').first(),
        ).toBeVisible();
        await expect(newProfile).toBeVisible();
        await checkControlEdges(newProfile);
        await capturePanelThemes(content, 'participant-detail-failure');
        await newProfile.click();
        await expect(code).toBeVisible();
        await cancel.click();
        await expect(heading).toHaveText('Nima');
        await expect(newProfile).toBeVisible();
        await expect(workspace.locator('.participant-directory header button')).toBeHidden();
        await newProfile.click();
        await expect(content.getByRole('checkbox', { checked: true })).toHaveCount(0);
        await cancel.click();
        await expect(heading).toHaveText('Nima');
        await checkDirectory(page, (width) =>
          win.evaluate((w, n) => w.setContentSize(n, 960), width),
        );
        const more = content.getByRole('button', { name: zh ? '更多操作' : 'More actions' });
        const deleteTitle = zh ? '删除人物档案' : 'Delete profile';
        const deleteDialog = page.getByRole('dialog', { name: deleteTitle, exact: true });
        const only = zh ? '仅参与材料' : 'Materials only';
        const translator = zh ? '翻译人' : 'Translator';
        await expect(content.locator('.participant-sub')).toContainText(translator);
        await more.click();
        await page.getByRole('menuitem', { name: zh ? '管理角色' : 'Manage roles' }).click();
        const roleEditor = page.getByRole('dialog', {
          name: zh ? '管理项目角色' : 'Manage project roles',
        });
        await roleEditor.getByRole('checkbox', { name: translator, exact: true }).uncheck();
        await roleEditor
          .getByRole('button', { name: zh ? '应用到草稿' : 'Apply to draft' })
          .click();
        await expect(content.locator('.participant-sub')).toContainText(translator);
        await submit.click();
        await expect(content.locator('.participant-sub')).toContainText(only);
        const materialGroup = workspace.locator('.participant-directory details').filter({
          has: page.locator('summary').filter({ hasText: only }),
        });
        await expect(materialGroup.locator('.directory-choice')).toHaveCount(1);
        await expect(materialGroup.locator('.directory-choice')).toContainText('Nima');
        await expect(workspace.locator('.info-people h2 small')).toHaveText(
          zh ? '2 人' : '2 people',
        );
        expect(
          await call<ParticipantDetail>('participants.detail', { id: speakerId }),
        ).toMatchObject({
          data: { projectRoles: [] },
          materials: expect.arrayContaining([
            expect.objectContaining({
              id: manuscriptId,
              roles: expect.arrayContaining([expect.objectContaining({ id: 'translator' })]),
            }),
          ]),
          referenced: true,
        });
        await capturePanelThemes(workspace, 'participant-material-only');
        await more.click();
        const menu = page.getByRole('menu');
        await expect(menu.getByRole('menuitem')).toHaveText([
          zh ? '管理角色' : 'Manage roles',
          zh ? '查看参与材料' : 'View materials',
          deleteTitle,
        ]);
        await capturePanelThemes(menu, 'participant-more');
        await menu.getByRole('menuitem', { name: deleteTitle }).click();
        await expect(deleteDialog.getByRole('button')).toHaveCount(1);
        await expect(deleteDialog).toContainText(zh ? '无法删除档案' : 'cannot be deleted');
        await capturePanelThemes(deleteDialog, 'participant-delete-blocked');
        await deleteDialog.getByRole('button', { name: zh ? '关闭' : 'Close' }).click();
        await more.click();
        await menu.getByRole('menuitem', { name: zh ? '查看参与材料' : 'View materials' }).click();
        const materialTable = content.locator('.participant-materials tbody');
        const next = content.getByRole('button', { name: zh ? '下一页' : 'Next', exact: true });
        const previous = content.getByRole('button', {
          name: zh ? '上一页' : 'Previous',
          exact: true,
        });
        await expect(materialTable.locator('tr')).toHaveCount(5);
        await expect(previous).toBeDisabled();
        await expect(next).toHaveClass(/panel-button--subtle/);
        const firstPage = await materialTable.locator('td:first-child').allTextContents();
        await next.press('Enter');
        await expect(materialTable.locator('tr')).toHaveCount(1);
        await expect(next).toBeDisabled();
        expect(
          [
            ...firstPage,
            ...(await materialTable.locator('td:first-child').allTextContents()),
          ].sort(),
        ).toEqual(['Field notes', 'Session 1', 'Session 2', 'Session 3', 'Session 4', 'Session 5']);
        await previous.press('Space');
        await expect(materialTable.locator('td:first-child')).toHaveText(firstPage);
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
        const fieldNote = content.getByLabel(/^Field note/);
        await fieldNote.fill('First');
        // Fail only the first lookup. Retry and subsequent choices use the real project.
        await app.evaluate((main) => {
          const handlers = (main as unknown as IpcHost).ipcMain._invokeHandlers;
          const original = handlers.get('desktop:call')!;
          handlers.set('desktop:call', async (...args) => {
            if (args[2] !== 'customFields.searchReferences') return original(...args);
            handlers.set('desktop:call', original);
            throw new Error('Lookup unavailable');
          });
        });
        await content.getByLabel(/^Related person/).click();
        const picker = page.getByRole('dialog', {
          name: /^(Choose related objects|选择关联对象)$/,
        });
        const retryLookup = picker.getByRole('button', { name: /^(Retry|重试)$/ });
        await expect(retryLookup).toHaveClass(/panel-button--subtle/);
        await retryLookup.focus();
        await retryLookup.press('Enter');
        const relatedPerson = picker.getByRole('radio', { name: /Nima/ });
        await expect(relatedPerson).toBeVisible();
        await expect(picker.getByRole('alert')).toHaveCount(0);
        const clearSelection = picker.getByRole('button', { name: /^(Clear selection|清除选择)$/ });
        for (const action of [
          clearSelection,
          picker.getByRole('button', { name: /^(Previous|上一页)$/ }),
          picker.getByRole('button', { name: /^(Next|下一页)$/ }),
        ])
          await expect(action).toHaveClass(/panel-button--subtle/);
        await expect(clearSelection).toBeDisabled();
        await relatedPerson.check();
        await expect(relatedPerson).toBeFocused();
        await clearSelection.click();
        await expect(relatedPerson).not.toBeChecked();
        await expect(clearSelection).toBeDisabled();
        await capturePanelThemes(picker, 'related-objects');
        await page.keyboard.press('Escape');
        await expect(picker).toBeHidden();
        // Leave enough content above the consent controls to reposition them with the summary collapsed.
        await content
          .locator('summary')
          .filter({ hasText: zh ? '地域背景' : 'Geographic background' })
          .click();
        await checkFocusEdges(content.getByLabel(zh ? '籍贯' : 'Ancestral home', { exact: true }));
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
        const before = await method.inputValue();
        await method.press('Space');
        await page.keyboard.press('ArrowDown');
        const focusedOption = method.locator('option:focus-visible');
        await expectPanelFocus(focusedOption, true);
        await capturePanelThemes(focusedOption, 'participant-method-option', {
          target: focusedOption,
          inset: true,
        });
        await page.keyboard.press('Escape');
        await expect(method).toHaveValue(before);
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
        const start = link.getByLabel(zh ? '开始时间' : 'Start time');
        const end = link.getByLabel(zh ? '结束时间' : 'End time');
        const apply = button(zh ? '应用到草稿' : 'Apply to draft');
        await link.getByRole('checkbox').check();
        await expect(start).toHaveValue('');
        await expect(end).toHaveValue('');
        await expect(apply).toBeEnabled();
        await start.fill('00:00:00.500');
        for (const invalid of ['', '00:00:00.250', '00:00:00.500', '00:00:02.500']) {
          await end.fill(invalid);
          await expect(end).toHaveAttribute('aria-invalid', 'true');
          await expect(apply).toBeDisabled();
        }
        await capturePanelThemes(link, 'participant-proof-range-error');
        await end.fill('00:00:01.250');
        await expect(end).toHaveAttribute('aria-invalid', 'false');
        await expect(apply).toBeEnabled();
        await link.getByRole('checkbox').uncheck();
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
        await checkProofPlayback(audio, 0.75);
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
        if (!(await fieldNote.isVisible()))
          await content
            .locator('summary')
            .filter({ hasText: /自定义字段|Custom fields/ })
            .click();
        await expect(fieldNote).toHaveValue('');
        await fieldNote.fill('Second');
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
        await more.click();
        await menu.getByRole('menuitem', { name: deleteTitle }).click();
        await expect(deleteDialog.getByRole('button', { name: deleteTitle })).toBeEnabled();
        await capturePanelThemes(deleteDialog, 'participant-delete-confirm');
        await deleteDialog.getByRole('button', { name: zh ? '取消' : 'Cancel' }).click();
        await content.evaluate((el) => el.style.removeProperty('max-width'));
        await group.locator('summary').hover();
        await group.locator('summary button').click();
        await expect(content.getByRole('checkbox', { name: speaker, exact: true })).toBeChecked();
        await cancel.click();
        await expect(heading).toHaveText('Lin');
        await more.click();
        await page.getByRole('menuitem', { name: zh ? '管理角色' : 'Manage roles' }).click();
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
        await chooseProjectInfoTab(page, 'basic');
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
        const background = languages.locator('..');
        await expectDisclosureMotion(background);
        await expectDisclosureMotion(background);
        await capturePanelThemes(workspace, 'participant-narrow');
        await win.evaluate((w) => w.setContentSize(800, 600));
        await alias.fill('An unusually long participant pseudonym for a field recording');
        await expect(submit).toBeVisible();
        await capturePanelThemes(workspace, 'participant-long');
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await setFontScale(page, 125);
        const inset = await workspace.evaluate((el) => window.innerWidth - el.clientWidth);
        const dockedWidth = await workspace.evaluate((el) =>
          parseFloat(getComputedStyle(el).getPropertyValue('--pane-content-width')),
        );
        for (const width of [1328, 960, 748]) {
          // Recheck the shell inset after docking and the font-scale reflow.
          let outer = Math.round(width + inset + (width + inset > 1024 ? dockedWidth : 0));
          for (let attempt = 0; attempt < 3; attempt++) {
            await win.evaluate((w, size) => w.setContentSize(size, 800), outer);
            await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(outer);
            const actual = await workspace.evaluate(async (el) => {
              await new Promise<void>((done) =>
                requestAnimationFrame(() => requestAnimationFrame(() => done())),
              );
              return el.clientWidth;
            });
            if (actual === width) break;
            outer += width - actual;
          }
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
        // An independent catalog record can share the same stored recording.
        const aliasId = randomUUID();
        const copyDb = new DatabaseSync(path.join(folder, 'project.sqlite'));
        try {
          copyDb
            .prepare(
              `INSERT INTO project_assets(id,media_id,display_name,created_at,updated_at)
            SELECT ?,media_id,'Shared recording',created_at,updated_at FROM project_assets
            WHERE id=(SELECT asset_id FROM speaker_consent_evidence WHERE speaker_id=?)`,
            )
            .run(aliasId, speakerId);
        } finally {
          copyDb.close();
        }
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
        expect(first.data.fieldValues[custom.id]).toEqual('First');
        expect(detail.data.fieldValues[custom.id]).toEqual('Second');
        expect(detail.data.fields).toMatchObject({
          code: 'R20',
          pseudonym: 'River',
          name: 'Private',
        });
        expect(detail.data.projectRoles?.sort()).toEqual(['consultant', 'speaker', 'translator']);
        const proof = first.data.evidence[0]!;
        const { assetId } = proof;
        const saveProof = async (id: string, linked: boolean) => {
          const { data, basis } = await desktopCall<ParticipantDetail>(
            reopened,
            restored,
            'participants.detail',
            { id },
          );
          await desktopCall(reopened, restored, 'participants.save', {
            id,
            basis,
            action: 'save',
            data: { ...data, evidence: linked ? [proof] : [] },
            operationId: randomUUID(),
          });
        };
        await reopened.context().setOffline(true);
        await expect(reopened.getByTestId('app-offline-status')).toBeVisible();
        await saveProof(person.id, true);
        await reopened.getByRole('tab', { name: /^(Project materials|项目资料)$/ }).click();
        const card = reopened.locator(`[data-asset-id="${assetId}"]`);
        const dialog = reopened.getByRole('dialog');
        const openMenu = async (name: RegExp) => {
          await card.locator('.dashboard-item-title').press('Shift+F10');
          await reopened.getByRole('menuitem', { name }).click();
        };
        const consentLabel = zh ? '知情同意证明' : 'Consent evidence';
        const linked = zh ? '已关联 2 人' : 'Linked to 2 people';
        const uses = /^(Usage locations|使用位置)$/;
        const info = /^(Asset information|资料信息)$/;
        const blocked = /^(Move to deleted|移入已删除)$/;
        const close = async () => {
          await reopened.keyboard.press('Escape');
          await expect(dialog).toHaveCount(0);
        };
        await expect(card).toContainText(consentLabel);
        await expect(card).toContainText(zh ? '关联中' : 'Linked');
        await capturePanelThemes(card, 'consent-card');
        const other = reopened.locator(`[data-asset-id="${aliasId}"]`);
        await expect(other).toContainText(/其他记录关联中|Linked on another record/);
        await other.locator('.dashboard-item-title').press('Shift+F10');
        await reopened.getByRole('menuitem', { name: uses }).click();
        await expect(dialog.getByTestId('asset-use-total')).toHaveText(/· 0$/);
        await expect(dialog).toContainText(/其他资料记录中|Another record uses/);
        await expect(dialog).not.toContainText(/当前没有使用|not currently in use|Nima|River|R20/);
        await capturePanelThemes(dialog, 'consent-other-record');
        await close();
        const sensitivityLabel = zh ? '敏感类别' : 'Sensitivity';
        const access = dialog
          .locator('details')
          .filter({ has: reopened.locator('#asset-accessText') });
        const showSensitivity = async () => {
          await openMenu(info);
          const summary = access.locator('summary');
          await expect(summary).toContainText(/访问与共享|Access and sharing/);
          if (!(await access.evaluate((el) => el.hasAttribute('open')))) {
            await expect(summary.locator('.form-caption')).toBeVisible();
            await expect(summary).toContainText(sensitivityLabel);
            await summary.press('Space');
          }
          const sensitivity = access.locator('.desktop-asset-use-group');
          await expect(sensitivity.getByText(sensitivityLabel, { exact: true })).toBeVisible();
          await expect(sensitivity).toContainText(consentLabel);
          await expect(dialog.locator('.desktop-asset-use-group')).toHaveCount(1);
          await expect(summary.locator('.form-caption')).toBeHidden();
          await sensitivity.scrollIntoViewIfNeeded();
          await expect(sensitivity).toBeInViewport({ ratio: 0.99 });
          return sensitivity;
        };
        const activeProof = await showSensitivity();
        await expect(activeProof).toContainText(linked);
        await expect(activeProof).toContainText(/不能删除或替换|cannot be deleted or replaced/);
        await capturePanelThemes(dialog, 'consent-info');
        await close();
        await setFontScale(reopened, 140);
        const proofWindow = await app.browserWindow(reopened);
        await proofWindow.evaluate((w) => w.setContentSize(800, 600));
        await openMenu(blocked);
        await expect(dialog.getByRole('alert')).toContainText(/证明|consent evidence/);
        await expect(dialog.getByRole('button', { name: blocked })).toBeDisabled();
        await capturePanelThemes(dialog, 'consent-blocked');
        await dialog.getByRole('button', { name: uses }).click();
        const checkProof = async () => {
          await expect(dialog.getByTestId('asset-use-total')).toHaveText(/· 1$/);
          await expect(dialog.getByRole('heading', { name: consentLabel + ' · 1' })).toBeVisible();
          await expect(dialog).toContainText(linked);
          await expect(dialog).not.toContainText(/Private|River|Nima|R20/);
          await expect(dialog.getByRole('button')).toHaveCount(1);
          await expect
            .poll(() => dialog.evaluate((el) => el.scrollWidth - el.clientWidth))
            .toBeLessThanOrEqual(1);
        };
        await checkProof();
        await capturePanelThemes(dialog, 'consent-uses');
        await close();
        // A failed refresh must not present the cached count as current, or as zero.
        await failRead('assets.uses');
        await openMenu(uses);
        await expect(dialog.getByRole('alert')).toBeVisible();
        await expect(dialog.getByTestId('asset-use-total')).toHaveCount(0);
        const retry = dialog.getByRole('button', { name: /^(Retry|重试)$/ });
        await retry.focus();
        await capturePanelThemes(dialog, 'consent-retry');
        await retry.press('Enter');
        await checkProof();
        await expect(dialog.getByRole('button', { name: /^(Close|关闭)$/ })).toBeFocused();
        await close();
        await saveProof(person.id, false);
        await openMenu(uses);
        await expect(dialog).toContainText(zh ? '已关联 1 人' : 'Linked to 1 person');
        await close();
        await reopened.getByRole('tab', { name: /^(Transcripts|转写稿)$/ }).click();
        await saveProof(speakerId, false);
        await failRead('assets.catalog');
        await reopened.getByRole('tab', { name: /^(Project materials|项目资料)$/ }).click();
        const refresh = reopened.locator('#dashboard-assets .desktop-collection-state');
        await expect(refresh.getByRole('alert')).toBeVisible();
        await expect(card).toContainText(/敏感类别待核实|Sensitivity unverified/);
        await expect(card).not.toContainText(/关联中|Linked/);
        const retained = await showSensitivity();
        await expect(retained).toContainText(/已解除全部证明关联|All consent links removed/);
        await capturePanelThemes(dialog, 'consent-retained-info');
        await close();
        await refresh.getByRole('button', { name: /^(Retry|重试)$/ }).click();
        await expect(card).toContainText(/已解除关联|Unlinked/);
        for (const p of app.windows())
          await (await app.browserWindow(p)).evaluate((w) => w.destroy());
        await app.close();
        app = await launch(
          'participant-proof-reopen',
          path.join(root, 'profile'),
          undefined,
          undefined,
          locale,
          entry,
        );
        const last = await app.firstWindow();
        const lastSession = await restoreStartupSession(last);
        const state = await desktopCall(last, lastSession, 'assets.uses', { assetId });
        expect(state).toMatchObject({ total: 0, entries: [], sensitivity: { consentPeople: 0 } });
        await last.getByRole('tab', { name: /^(Project materials|项目资料)$/ }).click();
        const historical = last.locator(`[data-asset-id="${assetId}"]`);
        await expect(historical).toContainText(zh ? '已解除关联' : 'Unlinked');
        await expect(historical).toContainText(consentLabel);
        await capturePanelThemes(historical, 'consent-retained-card');
        await historical.locator('.dashboard-item-title').press('Shift+F10');
        await last.getByRole('menuitem', { name: uses }).click();
        const empty = last.getByRole('dialog');
        await expect(empty.getByTestId('asset-use-total')).toHaveText(/· 0$/);
        await expect(empty).toContainText(/仍保留|retains/);
        await expect(empty.getByRole('heading', { name: consentLabel + ' · 1' })).toHaveCount(0);
        await capturePanelThemes(empty, 'consent-retained-uses');
      } finally {
        for (const p of app.windows())
          await (await app.browserWindow(p)).evaluate((w) => w.destroy());
        await app.close();
        fs.rmSync(root, { recursive: true, force: true });
        fs.rmSync(output, { recursive: true, force: true });
      }
    });
}
