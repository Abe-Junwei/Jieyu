import type { historyState } from '../../src/db/desktop/sessionHistory';
import { capturePanelThemes } from './panel-theme-capture';
import { unzipSync, strFromU8 } from 'fflate';
import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { launch, stubFolderDialog, desktopCall } from './project-flow.fixtures';
import { dashboardEnabled } from './desktop-flags';

for (const locale of ['en-US', 'zh-CN'] as const)
  test(`1d-1 annotation creation fields and references ${locale}`, async () => {
    test.skip(!dashboardEnabled, 'Dashboard defaults off');
    test.setTimeout(120_000);
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('missing seed');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-annotation-creation-'));
    const folder = join(root, 'project'),
      profile = join(root, 'profile');
    cpSync(seed, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
    const file = join(root, 'source.flextext');
    writeFileSync(
      file,
      '<document><interlinear-text><paragraphs><paragraph><phrases><phrase speaker="Import contributor" begin-time-offset="0" end-time-offset="1000"><item type="txt" lang="und">Synthetic imported sentence</item></phrase></phrases></paragraph></paragraphs></interlinear-text></document>',
    );
    cpSync(join(seed, 'clip.wav'), join(root, 'source.wav'));
    const before = readFileSync(file);
    const app = await launch('annotation-fields', profile, undefined, undefined, locale);
    try {
      const page = await app.firstWindow();
      const win = await app.browserWindow(page);
      await win.evaluate((w) => w.setContentSize(1280, 960));
      await stubFolderDialog(app, folder);
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…)$/, exact: true })
        .click();
      const session = await page.evaluate(async () => {
        const host = (
          window as unknown as {
            jieyuDesktop: { restoreStartupProject(): Promise<{ sessionId: string }> };
          }
        ).jieyuDesktop;
        return (await host.restoreStartupProject()).sessionId;
      });
      const define = (input: Record<string, unknown>) =>
        desktopCall<{ id: string; options: { id: string }[] }>(
          page,
          session,
          'customFields.createDefinition',
          input,
        );
      const note = await define({
        targetType: 'manuscript',
        fieldType: 'text',
        name: { und: 'Source note' },
        required: true,
      });
      const flag = await define({
        targetType: 'manuscript',
        fieldType: 'boolean',
        name: { und: 'Checked' },
        required: true,
      });
      const number = await define({
        targetType: 'layer',
        fieldType: 'number',
        name: { und: 'Rank' },
        required: true,
        minValue: 0,
      });
      const choice = await define({
        targetType: 'manuscript',
        fieldType: 'select',
        name: { und: 'Genre' },
        required: true,
        options: [{ label: { und: 'Story' } }, { label: { und: 'Conversation' } }],
      });
      const multiple = await define({
        targetType: 'manuscript',
        fieldType: 'multiselect',
        name: { und: 'Tags' },
        required: true,
        options: [{ label: { und: 'Field' } }, { label: { und: 'Checked' } }],
      });
      const decimal = await define({
        targetType: 'manuscript',
        fieldType: 'number',
        name: { und: 'Decimal' },
        required: true,
        minValue: -2,
        maxValue: 2,
      });
      const reference = await define({
        targetType: 'manuscript',
        fieldType: 'ref',
        name: { und: 'Speaker' },
        required: true,
        targetTypes: ['speaker'],
        cardinality: 'one',
      });
      const speaker = await desktopCall<{ id: string }>(page, session, 'speakers.create', {
        operationId: globalThis.crypto.randomUUID(),
        name: 'Synthetic field speaker',
      });
      // Explicit test-only route retains native import/dialog coverage after menu retirement.
      await expect(page.locator('.dashboard-projects')).toHaveAttribute('aria-busy', 'false');
      await expect(
        page.locator('main').getByRole('heading', { name: 'Synthetic flow project', exact: true }),
      ).toBeVisible();
      await page.evaluate(() => {
        history.pushState(null, '', '/?legacy-test-tools=1');
        dispatchEvent(new PopStateEvent('popstate'));
      });
      await app.evaluate((main, chosen) => {
        const host = main as unknown as { dialog: { showOpenDialog(): Promise<unknown> } };
        let first = true;
        host.dialog.showOpenDialog = async () => {
          if (first) {
            first = false;
            return { canceled: false, filePaths: [chosen] };
          }
          return { canceled: true, filePaths: [] };
        };
      }, file);
      await page.getByRole('button', { name: /^(Import file|导入文件)$/ }).click();
      const dialog = page.getByRole('dialog', { name: /^(Import annotation|导入标注)$/ });
      const person = dialog.getByRole('combobox', { name: /Import contributor/ });
      await expect(person).toBeVisible();
      await capturePanelThemes(dialog, 'annotation-import');
      await expect(
        dialog.getByLabel(/^(Transcript name \(required\)|转写稿名称（必填）)$/),
      ).toBeFocused();
      await expect(dialog.getByLabel(/^Source note/)).toBeVisible();
      await dialog.getByRole('button', { name: /^(Import file|导入文件)$/ }).click();
      await expect(person).toBeFocused();
      await expect(person).toHaveAttribute('aria-invalid', 'true');
      await person.selectOption('create');
      await dialog.getByRole('button', { name: /^(Import file|导入文件)$/ }).click();
      await expect(dialog.getByLabel(/^Source note/)).toBeFocused();
      await expect(dialog.locator('.panel-feedback[role="alert"]')).toBeVisible();
      await expect(dialog.locator('.transcription-toast')).toHaveCount(0);
      await dialog.getByLabel(/^Source note/).fill('Observed source');
      await dialog.getByLabel(/^Checked/).selectOption('false');
      await dialog.getByLabel(/^Genre/).selectOption(choice.options[1]!.id);
      await dialog.getByLabel(/^Tags/).selectOption(multiple.options.map((row) => row.id));
      await dialog.getByLabel(/^Rank/).fill('0');
      const decimalInput = dialog.getByLabel(/^Decimal/);
      await decimalInput.pressSequentially('-0.5');
      await expect(decimalInput).toHaveValue('-0.5');
      await decimalInput.fill('');
      await decimalInput.pressSequentially('1e-3');
      await expect(decimalInput).toHaveValue('1e-3');
      await dialog.getByLabel(/^Speaker/).click();
      const picker = page.getByRole('dialog', { name: /^(Choose related objects|选择关联对象)$/ });
      await capturePanelThemes(picker, 'related-objects');
      await picker.getByRole('radio', { name: /Synthetic field speaker/ }).check();
      await expect(picker.getByRole('radio', { name: /Synthetic field speaker/ })).toBeFocused();
      await expect(picker.locator('.transcription-toast')).toHaveCount(0);
      await page.screenshot({
        path: `/tmp/jieyu-reference-picker-${locale}.png`,
        animations: 'disabled',
      });
      await picker.getByRole('button', { name: /^(Apply|应用)$/ }).click();
      await expect(dialog.getByLabel(/^Speaker/)).toBeFocused();
      await dialog.locator('.creation-dialog-body').evaluate((body) => {
        body.scrollTop = 0;
      });
      await page.screenshot({
        path: `/tmp/jieyu-annotation-fields-${locale}.png`,
        animations: 'disabled',
      });
      await win.evaluate((w) => w.setContentSize(960, 720));
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'dark';
        document.documentElement.style.setProperty('--ui-font-scale', '1.4');
      });
      const typography = await dialog.evaluate((element) => ({
        title: parseFloat(
          getComputedStyle(element.querySelector('.creation-dialog-title')!).fontSize,
        ),
        body: parseFloat(
          getComputedStyle(element.querySelector('.creation-dialog-body')!).fontSize,
        ),
        hint: parseFloat(getComputedStyle(element.querySelector('.creation-hint')!).fontSize),
        section: parseFloat(getComputedStyle(element.querySelector('h3')!).fontSize),
      }));
      expect(typography.title).toBeCloseTo(22.4, 1);
      expect(typography.body).toBeCloseTo(19.6, 1);
      expect(typography.hint).toBeCloseTo(16.8, 1);
      expect(typography.section).toBeCloseTo(19.6, 1);
      await dialog.getByLabel(/^Rank/).scrollIntoViewIfNeeded();
      await page.screenshot({
        path: `/tmp/jieyu-annotation-fields-${locale}-dark-narrow.png`,
        animations: 'disabled',
      });
      await dialog.getByRole('button', { name: /^(Import file|导入文件)$/ }).click();
      await expect(dialog).toHaveCount(0);
      const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const imported = manuscripts.find((m) => m.title.und === 'source');
      if (!imported) throw new Error('imported manuscript missing');
      const metadata = await desktopCall<{ fieldValues: Record<string, unknown> }>(
        page,
        session,
        'manuscripts.metadata.get',
        { id: imported.id },
      );
      expect(metadata.fieldValues).toMatchObject({
        [note.id]: 'Observed source',
        [flag.id]: false,
        [decimal.id]: 0.001,
        [choice.id]: choice.options[1]!.id,
        [multiple.id]: multiple.options.map((row) => row.id),
        [reference.id]: { targetType: 'speaker', targetId: speaker.id },
      });
      const layers = await desktopCall<{ id: string; languageId: string }[]>(
        page,
        session,
        'layers.list',
        { manuscriptId: imported.id },
      );
      expect(layers).toHaveLength(1);
      expect(layers[0]!.languageId).toBe('flow-language');
      const exported = join(root, 'readback.jyt');
      await app.evaluate((main, file) => {
        const host = main as unknown as { dialog: { showSaveDialog(): Promise<unknown> } };
        host.dialog.showSaveDialog = async () => ({ canceled: false, filePath: file });
      }, exported);
      await page.getByRole('button', { name: /^(Export JYT|导出 JYT)$/ }).click();
      await expect.poll(() => existsSync(exported)).toBe(true);
      const payload = JSON.parse(
        strFromU8(unzipSync(readFileSync(exported))['data/project.json']!),
      ) as {
        tables: {
          custom_field_values: { definition_id: string; target_id: string; value_json: string }[];
        };
      };
      const rank = payload.tables.custom_field_values.find(
        (row) => row.definition_id === number.id && row.target_id === layers[0]!.id,
      );
      expect(JSON.parse(rank!.value_json)).toBe(0);
      await page.getByRole('link', { name: /^(Project|项目)$/, exact: true }).click();
      const project = await desktopCall<{ id: string }>(page, session, 'project.get', {});
      const replay = async (direction: 'undo' | 'redo') => {
        const scopeId = 'project/' + project.id;
        const state = (scopeId: string) =>
          desktopCall<ReturnType<typeof historyState>>(page, session, 'history.state', { scopeId });
        const frame = (await state(scopeId))[direction].at(-1)!;
        expect(frame.kind).toBe('manuscriptCreate');
        const revisions: Record<string, number> = {};
        for (const scope of frame.scopeIds) revisions[scope] = (await state(scope)).revision;
        await desktopCall(page, session, 'history.' + direction, {
          scopeId,
          frameId: frame.frameId,
          revisions,
          operationId: crypto.randomUUID(),
        });
      };
      const participants = async () =>
        (
          await desktopCall<{ name: string; id: string }[]>(page, session, 'speakers.list', {})
        ).filter((p) => p.name === 'Import contributor');
      const created = await participants();
      expect(created).toHaveLength(1);
      await replay('undo');
      expect(await participants()).toEqual([]);
      await win.evaluate((w) => w.setContentSize(1280, 960));
      // A narrow overlay can still be closing when the native resize resolves.
      await expect.poll(() => page.evaluate(() => innerWidth)).toBe(1280);
      await expect(page.locator('.app-left-rail-pane-toggle')).toHaveAttribute('aria-expanded', 'true');
      await page
        .locator('.dashboard-project-actions')
        .getByRole('button', { name: /^(Recycle bin|回收站)$/ })
        .click();
      const item = page
        .locator('.project-center-item')
        .filter({ hasText: /Import undone|已撤销标注导入/ });
      await expect(item).toBeVisible();
      await expect(item.getByRole('button').first()).toBeDisabled();
      await expect(item.getByRole('button').last()).toBeEnabled();
      await capturePanelThemes(page.locator('.desktop-project-center'), 'retracted-import');
      await replay('redo');
      expect((await participants()).map((p) => p.id)).toEqual(created.map((p) => p.id));
      await page.goBack();
      // desktop-selector-data: source is the synthetic manuscript title, opened through its Dashboard deep link.
      await page
        .locator(`.dashboard-item[data-manuscript-id="${imported.id}"]`)
        .getByRole('button', { name: 'source', exact: true })
        .click();
      await expect(page).toHaveURL(new RegExp(`manuscriptId=${imported.id}`));
      await page.locator('.desktop-tx-layer-name').first().click({ button: 'right' });
      await expect(page.getByRole('dialog', { name: /^(Layer style|层样式)$/ })).toBeVisible();
      await page.getByRole('button', { name: /^(New layer|新建层)$/ }).click();
      await page
        .getByRole('menuitem', { name: /^(New translation layer|新建翻译层)(?:$| · )/ })
        .click();
      const layerForm = page.getByRole('dialog', { name: /^(New text layer|新建文本层)$/ });
      await capturePanelThemes(layerForm, 'text-layer-create');
      await expect(
        layerForm.getByLabel(/^(Text layer name \(required\)|文本层名称（必填）)$/),
      ).toBeFocused();
      await layerForm.getByRole('button', { name: /^(Create|创建)$/, exact: true }).click();
      await expect(layerForm.getByLabel(/^Rank/)).toBeFocused();
      await expect(layerForm.locator('.panel-feedback[role="alert"]')).toBeVisible();
      await expect(layerForm.locator('.transcription-toast')).toHaveCount(0);
      await page.evaluate(() => {
        delete document.documentElement.dataset.theme;
        document.documentElement.style.setProperty('--ui-font-scale', '1');
      });
      await win.evaluate((w) => w.setContentSize(1280, 960));
      await page.screenshot({
        path: `/tmp/jieyu-layer-gate-${locale}.png`,
        animations: 'disabled',
      });
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'dark';
        document.documentElement.style.setProperty('--ui-font-scale', '1.4');
      });
      await win.evaluate((w) => w.setContentSize(960, 720));
      await page.screenshot({
        path: `/tmp/jieyu-layer-gate-${locale}-dark-narrow.png`,
        animations: 'disabled',
      });
      await layerForm.getByLabel(/^Rank/).fill('0');
      await layerForm.getByRole('button', { name: /^(Create|创建)$/, exact: true }).click();
      await expect(layerForm).toHaveCount(0);
      expect(
        await desktopCall(page, session, 'layers.list', { manuscriptId: imported.id }),
      ).toHaveLength(2);
      expect(readFileSync(file).equals(before)).toBe(true);
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
