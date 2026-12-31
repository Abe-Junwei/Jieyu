import { expectInlineChoices } from './inline-choice-layout';
import { expectFormType, expectMaterialType } from './form-typography';
import { capturePanelThemes, expectPanelFocus } from './panel-theme-capture';
import { interruptSave, type IpcHost } from './fieldwork-interrupt';
import { expect, test, type ElectronApplication } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MetadataSnapshot } from '../../src/db/desktop/metadataSnapshot';
import {
  chosenSessionId,
  desktopCall,
  launch,
  rememberChosenSession,
  restoreStartupSession,
  stubFolderDialog,
} from './project-flow.fixtures';
import { dashboardEnabled } from './desktop-flags';

type Held = { releaseSource?: () => void };
async function holdSourceReply(app: ElectronApplication) {
  await app.evaluate((main) => {
    const calls = (main as unknown as IpcHost).ipcMain._invokeHandlers;
    const original = calls.get('desktop:call')!;
    calls.set('desktop:call', async (...args) => {
      if (args[2] !== 'assets.catalog' || !(args[3] as { assetId?: string }).assetId)
        return original(...args);
      calls.set('desktop:call', original);
      const result = await original(...args);
      await new Promise<void>((resolve) => {
        (globalThis as Held).releaseSource = resolve;
      });
      return result;
    });
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1d-6 fieldwork save recovery, conflict and source replacement ${locale}`, async () => {
    test.skip(!dashboardEnabled, 'Requires the dashboard harness');

    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER!;
    const root = mkdtempSync(join(tmpdir(), 'jieyu-fieldwork-'));
    const folder = join(root, 'project');
    cpSync(seed, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
    let app = await launch('fieldwork', join(root, 'profile'), undefined, undefined, locale);
    try {
      const page = await app.firstWindow();
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…)$/ })
        .click();
      await page.setViewportSize({ width: 800, height: 568 });
      const settings = page.getByRole('button', { name: /^(设置|Settings)$/ });
      await settings.click();
      await expect(page.locator('.desktop-palette input[value="qing"]')).toBeChecked();
      if (locale === 'en-US') {
        await page.getByRole('button', { name: 'Manual', exact: true }).click();
        await page.locator('.settings-font-scale-slider').press('End');
      }
      await page.keyboard.press('Escape');
      const session = await chosenSessionId(app);
      const card = page
        .locator('.dashboard-item')
        .filter({ has: page.getByText('Take', { exact: true }) });
      await expect(card).toBeVisible();
      const id = (await card.getAttribute('data-manuscript-id'))!;
      const read = () =>
        desktopCall<MetadataSnapshot>(page, session, 'manuscripts.metadata.get', { id });
      // Seed through the public API before opening an editor without roster controls.
      const hidden = false;
      if (hidden) {
        const { id: personId } = await desktopCall<{ id: string }>(
          page,
          session,
          'speakers.create',
          {
            name: 'Hidden participant',
            operationId: randomUUID(),
          },
        );
        const base = await read();
        await desktopCall(page, session, 'manuscripts.metadata.update', {
          id,
          operationId: randomUUID(),
          expectedRevision: base.revision,
          expectedGeneration: base.lifecycleGeneration,
          patch: {
            title: 'Take',
            objectLanguages: base.objectLanguages,
            workingLanguages: base.workingLanguages,
            newLanguages: [],
            material: {
              people: [{ personId, roles: ['speaker'] }],
              genres: [],
              keywords: ['kw'],
              newPeople: [],
              newTerms: [{ draftId: 'kw', kind: 'keyword', label: 'Hidden keyword' }],
              termRevisions: { speaker: 0 },
            },
          },
        });
      }
      const projectId = (await desktopCall<{ id: string }>(page, session, 'project.get', {})).id;
      const baseProject = await desktopCall<MetadataSnapshot>(
        page,
        session,
        'project.metadata.get',
        { id: projectId },
      );
      const additional = ['Object A', 'Object B', 'Working C', 'Working D'].map((name) => ({
        draftId: randomUUID(),
        definition: { name: { und: name }, sourceType: 'user-custom' },
      }));
      const members = additional.map(({ draftId }) => ({
        languageId: draftId,
        orthographyId: null,
      }));
      const project = await desktopCall<MetadataSnapshot>(
        page,
        session,
        'project.metadata.update',
        {
          id: projectId,
          expectedRevision: baseProject.revision,
          operationId: randomUUID(),
          patch: {
            objectLanguages: [...baseProject.objectLanguages, ...members.slice(0, 2)],
            workingLanguages: [...baseProject.workingLanguages, ...members.slice(2)],
            newLanguages: additional,
          },
        },
      );
      const schemeLanguage = project.objectLanguages.at(-1)!.languageId;
      const scheme = await desktopCall<{ id: string }>(page, session, 'orthographies.create', {
        languageId: schemeLanguage,
        name: { und: 'Field Latin' },
        scriptTag: 'Latn',
        sourceType: 'user-custom',
      });
      const originalSchemes = await desktopCall<{ id: string }[]>(
        page,
        session,
        'orthographies.list',
        {
          languageId: schemeLanguage,
        },
      );
      const initial = await read();
      if (hidden) {
        expect(initial.relations?.people).toHaveLength(1);
        expect(initial.relations?.keywords).toHaveLength(1);
      }
      await card.click({ button: 'right' });
      const details = locale === 'zh-CN' ? /^转写稿信息$/ : /^Transcript details$/;
      await page.getByRole('menuitem', { name: details }).click();
      const dialog = page.getByRole('dialog', { name: details });
      if (hidden) {
        await expect(dialog).toBeVisible();
        await expect(
          dialog.getByText(/^(Participants|参与者|Genres and keywords|体裁与关键词)$/),
        ).toHaveCount(0);
      }
      const notes = dialog.locator('#metadata-description');
      const view = dialog.getByRole('button', { name: /^(View source material|查看来源资料)$/ });
      const saveGo = page.getByRole('button', { name: /^(Save and continue|保存后前往)$/ });
      const sourceGroup = notes.locator('xpath=ancestor::details');
      await expect(sourceGroup).toHaveJSProperty('open', false);
      await expectMaterialType(dialog);
      await capturePanelThemes(dialog, 'material-transcript-top');
      await expect(dialog.getByRole('heading', { name: /^(Languages|语言信息)$/ })).toHaveCount(0);
      await expect(dialog.getByRole('searchbox')).toHaveCount(0);
      for (const role of ['object', 'working'] as const) {
        const field = dialog.locator('[data-metadata-role="' + role + '"]');
        const select = field.getByRole('button', {
          name:
            role === 'object'
              ? /^(选择对象语言|Select object languages)$/
              : /^(选择工作语言|Select working languages)$/,
        });
        // The field centre can coincide with a selected language's remove button.
        const arrow = await select.locator('svg').evaluate((icon) => {
          const field = icon.closest('button')!.getBoundingClientRect();
          const box = icon.getBoundingClientRect();
          return {
            x: box.left - field.left + box.width / 2,
            y: box.top - field.top + box.height / 2,
          };
        });
        await select.click({ position: arrow });
        const picker = page.getByRole('dialog', {
          name:
            role === 'object'
              ? /^(选择对象语言|Select object languages)$/
              : /^(选择工作语言|Select working languages)$/,
        });
        const choices = picker.getByRole('checkbox');
        await expect(choices).toHaveCount(
          project[(role + 'Languages') as 'objectLanguages' | 'workingLanguages'].length,
        );
        const currentChoice = picker.getByRole('checkbox', { name: 'Synthetic language' });
        await expect(currentChoice).toBeChecked();
        await currentChoice.uncheck();
        await expect(picker.getByRole('button', { name: /^(确定|Confirm)$/ })).toBeDisabled();
        await currentChoice.check();
        const names = role === 'object' ? ['Object A', 'Object B'] : ['Working C', 'Working D'];
        await expect(
          picker.getByRole('checkbox', { name: role === 'object' ? /Working C/ : /Object A/ }),
        ).toHaveCount(0);
        for (const name of names) await picker.getByRole('checkbox', { name }).check();
        if (role === 'object') await capturePanelThemes(picker, 'transcript-language-picker');
        await picker.getByRole('button', { name: /^(确定|Confirm)$/ }).click();
        for (const name of names) await expect(field).toContainText(name);
      }
      const schemes = dialog.locator('.language-orthography details');
      await expect(schemes).toHaveJSProperty('open', false);
      await expect(schemes.locator('select')).toBeHidden();
      await schemes.locator('summary').click();
      await expect(schemes.locator('.language-scheme-row')).toHaveCount(6);
      const spelling = schemes.getByRole('combobox');
      await expect(spelling).toHaveCount(1);
      await spelling.selectOption(scheme.id);
      await expect(spelling).toHaveValue(scheme.id);
      await capturePanelThemes(dialog, 'transcript-schemes');
      await schemes.locator('summary').click();
      await sourceGroup.locator('summary').press('Enter');
      await expect(notes).toBeVisible();
      expect(await read()).toEqual(initial);
      await notes.fill('First');
      await view.click();
      await page.keyboard.press('Escape');
      await expect(view).toBeFocused({ timeout: 3000 });
      await expect(notes).toHaveValue('First');
      await view.click();
      await page.getByRole('button', { name: /^(留在文稿|Stay in transcript)$/ }).click();
      await expect(view).toBeFocused({ timeout: 3000 });
      await view.click();
      await interruptSave(app, 'before');
      await saveGo.click();
      await expect(dialog.getByRole('alert')).toContainText(/Could not save|保存未成功/);
      await expect(notes).toHaveValue('First');
      expect(await read()).toEqual(initial);
      await view.click();
      await interruptSave(app, 'after');
      await saveGo.click();
      const check = dialog.getByRole('button', { name: /^(Check save result|查询保存结果)$/ });
      await expect(check).toBeEnabled();
      await expect(view).toBeDisabled();
      const saved = await read();
      expect(saved).toMatchObject({ description: 'First', revision: initial.revision + 1 });
      for (const key of ['objectLanguages', 'workingLanguages'] as const) {
        expect(saved[key]).toEqual([
          ...initial[key],
          ...project[key].slice(-2).map(({ languageId, orthographyId }) => ({
            languageId,
            orthographyId: languageId === schemeLanguage ? scheme.id : orthographyId,
          })),
        ]);
      }
      const change = async (base: MetadataSnapshot, description: string) =>
        desktopCall<MetadataSnapshot>(page, session, 'manuscripts.metadata.update', {
          id,
          operationId: randomUUID(),
          expectedRevision: base.revision,
          expectedGeneration: base.lifecycleGeneration,
          patch: {
            title: 'Take',
            description,
            objectLanguages: base.objectLanguages,
            workingLanguages: base.workingLanguages,
            newLanguages: [],
          },
        });
      const newer = await change(saved, 'Second');
      // The error notification persists until dismissed. Recovery must remain available afterwards.
      const warning = dialog.locator('.transcription-toast').filter({
        hasText: /The save result is unconfirmed|保存结果尚未确认/,
      });
      await expect(warning).toBeVisible();
      for (const colorScheme of ['light', 'dark'] as const) {
        await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
        await expect
          .poll(() => page.evaluate(() => document.documentElement.dataset.theme === 'dark'))
          .toBe(colorScheme === 'dark');
        await page.screenshot({
          path: test.info().outputPath('warning-' + colorScheme + '.png'),
          animations: 'disabled',
          scale: 'css',
        });
        const toastBox = (await warning.boundingBox())!;
        const buttonBox = (await check.boundingBox())!;
        expect(buttonBox.y + buttonBox.height).toBeLessThan(toastBox.y);
        expect(toastBox.y + toastBox.height).toBeCloseTo(568 - 64, 0);
        await check.click({ trial: true });
      }
      if (locale === 'zh-CN') {
        // Start with a real key even if focus was restored to the former Save button.
        await page.keyboard.press('Tab');
        for (
          let n = 0;
          n < 20 && !(await check.evaluate((el) => el === document.activeElement));
          n++
        )
          await page.keyboard.press('Tab');
        await expect(check).toBeFocused();
        await capturePanelThemes(dialog, 'metadata-recovery', { target: check, inset: false });
        await expect(warning).toBeVisible();
        await page.keyboard.press('Enter');
      } else {
        await warning.locator('.transcription-toast-close').click();
        await expect(warning).toHaveCount(0);
        await expect(check).toBeEnabled();
        await check.click();
      }
      const asset = page.getByRole('dialog', { name: /^(Asset information|资料信息)$/ });
      await asset.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
      await expect(notes).toHaveValue('Second');
      expect((await read()).revision).toBe(newer.revision);

      await notes.fill('Private draft');
      const longNote = '  田野记录 / e\u0301 · ʂa˥˩  \n'.repeat(60);
      await change(newer, longNote);
      await view.click();
      await saveGo.click();
      const latest = dialog.getByRole('button', { name: /^(Load latest content|载入最新内容)$/ });
      await expect(latest).toBeVisible();
      await expect(notes).toHaveValue('Private draft');
      await latest.click();
      await expect(notes).toHaveValue(longNote);
      await holdSourceReply(app);
      await view.click();
      await expect.poll(() => app.evaluate(() => !!(globalThis as Held).releaseSource)).toBe(true);
      await page.keyboard.press('Escape');
      await expect(view).toBeFocused();
      await notes.fill('After cancellation');
      await app.evaluate(() => {
        (globalThis as Held).releaseSource!();
        delete (globalThis as Held).releaseSource;
      });
      await holdSourceReply(app);
      await view.click();
      await page.getByRole('button', { name: /^(Discard and continue|放弃后前往)$/ }).click();
      await expect.poll(() => app.evaluate(() => !!(globalThis as Held).releaseSource)).toBe(true);
      const clip = page
        .locator('.dashboard-item')
        .filter({ has: page.getByText('Clip', { exact: true }) });
      const other = await desktopCall<MetadataSnapshot>(page, session, 'manuscripts.metadata.get', {
        id: await clip.getAttribute('data-manuscript-id'),
      });
      const input = { id, assetId: other.source!.assetId, intent: 'sameRecordingVersion' };
      const preview = await desktopCall<{ baseline: string }>(
        page,
        session,
        'manuscripts.attachMediaPreview',
        input,
      );
      await desktopCall(page, session, 'manuscripts.attachMedia', {
        ...input,
        baseline: preview.baseline,
        confirmed: true,
        operationId: randomUUID(),
      });
      await app.evaluate(() => {
        (globalThis as Held).releaseSource!();
      });
      await expect(view).toBeFocused();
      await expect(
        dialog.locator('.metadata-source').filter({
          has: page.getByRole('button', { name: /^(View source material|查看来源资料)$/ }),
        }),
      ).toContainText(other.source!.displayName);
      const changedSource = dialog.locator('.toast-warning').filter({
        hasText: /The source has changed|来源已变化/,
      });
      await changedSource.locator('.transcription-toast-close').click();
      await expect(changedSource).toHaveCount(0);
      await expect(notes).toHaveValue(longNote);
      await expect(dialog.locator('time')).toHaveAttribute('datetime', initial.createdAt!);
      await view.click();
      const sourceName = other.source!.displayName;
      const editableName = sourceName.slice(0, sourceName.lastIndexOf('.'));
      await expect(asset.locator('#asset-displayName')).toHaveValue(editableName);
      await expect(asset.locator('#asset-suffix')).toHaveText('.wav');
      const captureDate = asset.locator('#capture-startDate');
      await expect(asset.locator('#asset-description')).toBeHidden();
      const captureGroup = captureDate.locator('xpath=ancestor::details');
      await expect(captureGroup).toHaveJSProperty('open', false);
      await expect(asset.locator('.metadata-original')).toContainText(/录音|Audio/);
      await expectMaterialType(asset);
      await expect(asset.getByText(/^(敏感类别|Sensitivity)$/, { exact: true })).toHaveCount(0);
      await expect(asset.locator('.desktop-asset-use-group')).toHaveCount(0);
      const addLanguage = asset.getByRole('button', {
        name: /^(选择项目语言|Select project languages)$/,
      });
      const languageHeading = asset.getByRole('heading', { name: /^(语言信息|Languages)$/ });
      await expect(addLanguage).toBeVisible();
      await expect(languageHeading).toHaveCount(0);
      await expect(asset.locator('[data-asset-language-fields] .token-item')).toHaveCount(0);
      await expect(addLanguage.locator('xpath=preceding::h3[1]')).toHaveText(
        /^(基本信息|Basic information)$/,
      );
      await capturePanelThemes(asset, 'material-asset-top');
      const sharing = asset.locator('#asset-sharing-allowed');
      const accessToggle = sharing.locator('xpath=ancestor::details').locator('summary');
      await accessToggle.click();
      const sharingRow = sharing.locator('xpath=parent::label');
      await expectInlineChoices(sharingRow, 1);
      await sharingRow.locator('span').click();
      await expect(sharing).toBeChecked();
      await capturePanelThemes(asset, 'asset-sharing-choice');
      await sharing.press('Space');
      await expect(sharing).not.toBeChecked();
      await accessToggle.click();
      await addLanguage.press('Enter');
      const picker = page.getByRole('dialog', {
        name: /^(选择项目语言|Select project languages)$/,
      });
      await picker.getByRole('checkbox').first().press('Space');
      await page.keyboard.press('Escape');
      await expect(addLanguage).toBeFocused();
      await addLanguage.press('Enter');
      await expect(picker.getByRole('checkbox').first()).not.toBeChecked();
      await picker.getByRole('checkbox').first().press('Space');
      await capturePanelThemes(picker, 'material-language-picker');
      await picker.getByRole('button', { name: /^(确定|Confirm)$/ }).click();
      await expect(languageHeading).toHaveCount(0);
      const linked = asset.locator('[data-asset-language-fields]');
      await expectFormType(linked.locator('.dialog-field-label'), 'label');
      await expect(linked.locator('select')).toHaveCount(0);
      await addLanguage.focus();
      await capturePanelThemes(asset, 'material-asset-bound');
      await linked.getByRole('button', { name: /^(移除|Remove) · / }).click();
      await expect(languageHeading).toHaveCount(0);
      await expect(addLanguage).toBeVisible();
      await captureGroup.locator('summary').press('Space');
      await expect(captureDate).toBeVisible();
      await captureDate.focus();
      await captureDate.press('Tab');
      await captureDate.fill('1');
      await expect(captureDate).toHaveAttribute('aria-invalid', 'false');
      await captureDate.fill('1987-13');
      await expect(captureDate).toHaveAccessibleDescription(/月份应在|Month must/);
      await captureDate.fill('1987-02-0');
      await expect(captureDate).toHaveAttribute('aria-invalid', 'false');
      await captureDate.fill('1995-2-29');
      await expect(captureDate).toHaveAccessibleDescription(/日期不存在|does not exist/);
      await captureDate.press('Tab');
      await expect(asset.locator('#capture-startDate-error')).toContainText(
        /日期不存在|does not exist/,
      );
      const dateError = asset.locator('#capture-startDate-error');
      await expect(dateError).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
      await expect(dateError).toHaveCSS('border-top-width', '0px');
      await expect(dateError).toHaveCSS('padding-left', '0px');
      await expect(captureDate).toHaveAttribute('aria-describedby', 'capture-startDate-error');
      await captureDate.focus();
      const dates = asset.locator('.metadata-dates');
      await capturePanelThemes(dates, 'capture-date-error');
      await captureDate.press('Tab');
      await expect(dates.locator('.date-input-clear')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(
        dates.getByRole('button', {
          name: locale === 'zh-CN' ? '选择日期' : 'Select Date',
          exact: true,
        }),
      ).toBeFocused();
      await captureDate.press('Shift+Tab');
      const rangeToggle = dates.getByRole('checkbox');
      await expect(rangeToggle).toBeFocused();
      await expectPanelFocus(rangeToggle, false);
      // Under reduced motion the 0.01ms transition still needs a paint before reading outlines.
      for (const box of await asset.locator('input[type=checkbox]:visible:enabled').all()) {
        await box.focus();
        await expectPanelFocus(box, false);
      }
      await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'dark' });
      await captureDate.focus();
      await capturePanelThemes(asset, 'capture-form');
      await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });
      await captureGroup.locator('summary').press('Space');
      await expect(captureDate).toBeHidden();
      await asset.getByRole('button', { name: /^(Save|保存)$/ }).click();
      await expect(captureDate).toBeFocused();
      await captureDate.fill('1996-2-29');
      await expect(captureDate).toHaveValue('1996-2-29');
      await expect(captureDate).toHaveAttribute('aria-invalid', 'false');
      await captureDate.press('Tab');
      await expect(captureDate).toHaveValue('1996-02-29');
      await asset.locator('#capture-locationText').fill('合成地点 / Field A');
      await asset.locator('#capture-latitude').focus();
      await asset.locator('#capture-locationText').focus();
      await asset.locator('#capture-latitude').fill('0.0000001');
      await asset.locator('#capture-longitude').focus();
      await expect(asset.locator('#capture-longitude-error')).toHaveCount(0);
      await asset.locator('#capture-longitude').fill('-0.0000005');
      // Check the full panel under normal motion after the reduced-motion checks above.
      await page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'dark' });
      const rosterEnabled = locale === 'en-US';
      const roster = (scope: typeof asset) => scope.locator('.metadata-groups');
      const checkActions = async (fields: typeof asset) => {
        const rows = fields.locator('.material-person .form-list-row:visible');
        const offsets = await rows.evaluateAll((items) =>
          items.flatMap((row) => {
            const action = row.querySelector(':scope > button:last-child');
            if (!action) return [];
            const rect = action.getBoundingClientRect();
            return [
              Math.abs(rect.right - row.getBoundingClientRect().right),
              Math.max(0, row.scrollWidth - row.clientWidth),
            ];
          }),
        );
        expect(offsets.length).toBeGreaterThan(0);
        expect(Math.max(...offsets)).toBeLessThanOrEqual(1);
      };
      if (rosterEnabled) {
        const fields = roster(asset);
        await expect(fields.locator(':scope > details').first()).toHaveJSProperty('open', true);
        await fields.getByRole('button', { name: 'Add participant' }).press('Enter');
        const picker = page.getByRole('dialog', { name: 'Add participant' });
        const footer = picker.locator('.dialog-footer');
        const cancelPerson = footer.getByRole('button', { name: 'Cancel' });
        const createPerson = footer.getByRole('button', { name: 'New participant' });
        await expect(cancelPerson).toHaveCSS('border-top-color', 'rgba(0, 0, 0, 0)');
        await expect(createPerson).toHaveClass(/panel-button--primary/);
        const cancelBox = (await cancelPerson.boundingBox())!;
        const createBox = (await createPerson.boundingBox())!;
        expect(createBox.y).toBe(cancelBox.y);
        expect(createBox.x - cancelBox.x - cancelBox.width).toBeCloseTo(8);
        await capturePanelThemes(picker, 'material-person-picker');
        await picker.getByRole('textbox', { name: 'Name (optional)' }).fill('Private name');
        await picker.getByRole('textbox', { name: 'Pseudonym (optional)' }).fill('River');
        await capturePanelThemes(picker, 'material-quick');
        await createPerson.click();
        await expect(picker).toHaveCount(0);
        await expect(fields).not.toContainText('Private name');
        const role = fields.getByRole('combobox', { name: /Material role/ });
        await role.focus();
        const first = fields
          .getByRole('listbox', { name: 'Material role' })
          .getByRole('option')
          .first();
        await expect(first).toHaveAttribute('aria-selected', 'false');
        await expect(first).toBeInViewport();
        await role.fill('Speaker');
        await role.press('Enter');
        await role.fill('Translator');
        await role.press('Enter');
        const chips = fields.locator('.material-person .token-item');
        await expect(chips).toHaveCount(2);
        const clear = chips.first().getByRole('button');
        await expect(clear).toHaveCSS('width', '24px');
        await expect(clear).toHaveCSS('height', '24px');
        await expect(clear).toHaveCSS('border-top-width', '0px');
        await expect(clear.locator('svg')).toHaveCSS('width', '16px');
        const removePerson = fields.getByRole('button', { name: /Remove.*River/ });
        await removePerson.press('Enter');
        await fields.getByRole('button', { name: /Keep.*River/ }).press('Enter');
        await expect(chips).toHaveCount(2);
        await checkActions(fields);
        await fields
          .locator('.material-person')
          .evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await capturePanelThemes(asset, 'material-actions');
        await fields.evaluate((el) => (el.style.maxWidth = '300px'));
        await checkActions(fields);
        await capturePanelThemes(asset, 'material-actions-wrap');
        await fields.evaluate((el) => el.style.removeProperty('max-width'));
        const genre = fields.getByRole('combobox', { name: 'Genre', exact: true });
        await genre.fill('Narrative');
        expect((await genre.boundingBox())!.width).toBeGreaterThan(240);
        await expect(fields.getByRole('option', { name: 'Create “Narrative”' })).toBeInViewport({
          ratio: 1,
        });
        await expect(fields.getByRole('option', { name: 'Create “Narrative”' })).toBeVisible();
        await capturePanelThemes(asset, 'material-term');
        await genre.press('Enter');
        await expect(
          fields.locator('.material-term-field:not(.material-person *)').first(),
        ).toContainText('Narrative');
        await fields
          .locator('.material-term-field:not(.material-person *)')
          .first()
          .evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await capturePanelThemes(asset, 'material-asset');
        await fields.locator('summary').first().press('Enter');
        await expect(role).toBeHidden();
      }
      await asset.getByRole('button', { name: /^(Save|保存)$/ }).click();
      await expect(view).toBeFocused();
      if (rosterEnabled) {
        const fields = roster(dialog);
        await expect(fields.locator(':scope > details').first()).toHaveJSProperty('open', true);
        const management = fields.getByRole('button', { name: 'Delete unused term' });
        await management.evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await capturePanelThemes(dialog, 'material-management');
        await management.press('Enter');
        const remove = page.getByRole('dialog', { name: 'Delete unused term' });
        await remove.getByRole('combobox').selectOption({ index: 1 });
        await remove.getByRole('button', { name: 'Delete term', exact: true }).click();
        await expect(remove.getByRole('alert')).toBeVisible();
        await capturePanelThemes(remove, 'material-correction');
        await remove.getByRole('button', { name: 'Cancel' }).click();
        const add = fields.getByRole('button', { name: 'Add participant' });
        const sources = fields.getByRole('button', { name: 'From source' });
        expect((await add.boundingBox())!.x).toEqual((await sources.boundingBox())!.x);
        // The English scenario sets the font slider to its maximum. Compare with the scaled design token.
        const padding = await sources.evaluate((button) => {
          const probe = document.createElement('span');
          probe.style.paddingRight = 'var(--control-12)';
          button.append(probe);
          const value = getComputedStyle(probe).paddingRight;
          probe.remove();
          return value;
        });
        expect(parseFloat(padding)).toBeGreaterThan(12);
        await expect(sources).toHaveCSS('padding-right', padding);
        await fields.getByRole('button', { name: 'From source' }).press('Enter');
        const previewDialog = page.getByRole('dialog', { name: 'From source' });
        await previewDialog.getByRole('checkbox', { name: /River/ }).check();
        await expect(previewDialog.getByRole('checkbox', { checked: true })).toHaveCount(3);
        const checks = previewDialog.getByRole('checkbox');
        await checks.first().press('Tab');
        await expect(checks.nth(1)).toBeFocused();
        await checks.nth(1).press('Space');
        await expect(checks.nth(1)).not.toBeChecked();
        await checks.nth(1).press('Space');
        await expect(checks.nth(1)).toBeChecked();
        // Check each focus ring after an actual keyboard transition, including both roles.
        for (const item of [
          checks.nth(1),
          checks.nth(2),
          previewDialog.getByRole('button', { name: 'Cancel' }),
          previewDialog.getByRole('button', { name: 'Add to draft' }),
          checks.first(),
        ]) {
          await expect(item).toBeFocused();
          await expectPanelFocus(item, false);
          await page.keyboard.press('Tab');
        }
        await capturePanelThemes(previewDialog, 'material-preview', {
          target: checks.nth(1),
          inset: false,
        });
        await previewDialog.getByRole('button', { name: 'Add to draft' }).click();
        await expect(fields).toContainText('River');
        await fields
          .getByRole('button', { name: 'From source' })
          .evaluate((el) => el.scrollIntoView({ block: 'center' }));
        await checkActions(fields);
        await capturePanelThemes(dialog, 'material-manuscript');
        await dialog.getByRole('button', { name: 'Save', exact: true }).click();
      } else await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      if (rosterEnabled)
        expect((await read()).relations).toEqual({
          people: [{ personId: expect.any(String), roles: ['speaker', 'translator'] }],
          genres: [],
          keywords: [],
        });
      await app.close();
      const nextLocale = locale === 'zh-CN' ? 'en-US' : 'zh-CN';
      const nextDetails = nextLocale === 'zh-CN' ? /^转写稿信息$/ : /^Transcript details$/;
      app = await launch(
        'fieldwork-reopen',
        join(root, 'profile'),
        undefined,
        undefined,
        nextLocale,
      );
      const reopened = await app.firstWindow();
      await reopened
        .locator(`.dashboard-item[data-manuscript-id="${id}"]`)
        .click({ button: 'right' });
      await reopened.getByRole('menuitem', { name: nextDetails }).click();
      const restored = reopened.getByRole('dialog', { name: nextDetails });
      const afterSession = await restoreStartupSession(reopened);
      const after = await desktopCall<MetadataSnapshot>(
        reopened,
        afterSession,
        'manuscripts.metadata.get',
        { id },
      );
      const stillProject = await desktopCall<MetadataSnapshot>(
        reopened,
        afterSession,
        'project.metadata.get',
        { id: projectId },
      );
      for (const key of ['objectLanguages', 'workingLanguages'] as const) {
        expect(after[key]).toEqual(saved[key]);
        expect(stillProject[key]).toEqual(project[key]);
      }
      expect(
        await desktopCall(reopened, afterSession, 'orthographies.list', {
          languageId: schemeLanguage,
        }),
      ).toEqual(
        originalSchemes.map((item) =>
          item.id === scheme.id ? { ...item, references: ['schemeManuscript'] } : item,
        ),
      );
      await expect(restored.locator('.language-orthography select')).toHaveValue(scheme.id);
      await expect(restored.locator('#metadata-description')).toBeVisible();
      await expect(restored.locator('#metadata-description')).toHaveValue(longNote);
      if (hidden) {
        const current = await desktopCall<MetadataSnapshot>(
          reopened,
          await restoreStartupSession(reopened),
          'manuscripts.metadata.get',
          { id },
        );
        expect(current.description).toBe(longNote);
        expect(current.relations).toEqual(initial.relations);
      }
      if (rosterEnabled) {
        // desktop-selector-locale: This branch reopens the English project in zh-CN.
        await expect(restored.locator('.metadata-groups > details').first()).toHaveJSProperty(
          'open',
          true,
        );
        await expect(restored).toContainText('River');
      }
      await expect(restored.locator('time')).toHaveAttribute('datetime', initial.createdAt!);
      await restored.getByRole('button', { name: /^(View source material|查看来源资料)$/ }).click();
      await expect(reopened.locator('#asset-displayName')).toHaveValue(editableName);
      await expect(reopened.locator('#asset-suffix')).toHaveText('.wav');
      const restoredDate = reopened.locator('#capture-startDate');
      await expect(restoredDate).toHaveValue('1996-02-29');
      await expect(restoredDate).toBeHidden();
      await restoredDate.locator('xpath=ancestor::details').locator('summary').press('Enter');
      await expect(restoredDate).toBeVisible();
      if (rosterEnabled) {
        const groupedAsset = reopened.locator('.metadata-groups');
        await expect(groupedAsset.locator('details').first()).toHaveJSProperty('open', false);
        await expect(
          groupedAsset.locator('.material-term-field:not(.material-person *)').first(),
        ).toContainText('Narrative');
      }
      const place = reopened.locator('#capture-locationText');
      await expect(place).toHaveValue('合成地点 / Field A');
      await expect(reopened.locator('#capture-latitude')).toHaveValue('0.0000001');
      await expect(reopened.locator('#capture-longitude')).toHaveValue('-0.0000005');
      await place.fill('Field B');
      await reopened
        .getByRole('dialog', { name: /^(Asset information|资料信息)$/ })
        .getByRole('button', { name: /^(Save|保存)$/ })
        .click();
      const sourceButton = restored.getByRole('button', {
        name: /^(View source material|查看来源资料)$/,
      });
      await expect(sourceButton).toBeFocused();
      await sourceButton.click();
      await expect(place).toHaveValue('Field B');
      await expect(reopened.locator('#capture-latitude')).toHaveValue('0.0000001');
      await expect(reopened.locator('#capture-longitude')).toHaveValue('-0.0000005');
    } finally {
      for (const page of app.windows()) {
        const window = await app.browserWindow(page);
        await window.evaluate((win) => win.destroy());
      }
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
