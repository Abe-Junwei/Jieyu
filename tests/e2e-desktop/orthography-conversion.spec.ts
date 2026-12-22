import { expect, test } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capturePanelThemes } from './panel-theme-capture';
import {
  launch,
  desktopCall,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  waitForAudio,
  clipLayer,
} from './project-flow.fixtures';

const scale = process.env.JIEYU_CONVERSION_SCALE === '1';
for (const locale of ['zh-CN', 'en-US'] as const)
  test('orthography conversion gate and shared units ' + locale, async () => {
    const zh = locale === 'zh-CN';
    const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER!;
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-conversion-'));
    cpSync(folder, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { force: true, recursive: true });
    const app = await launch('conversion', undefined, undefined, undefined, locale);
    try {
      await stubFolderDialog(app, copy);
      const page = await app.firstWindow();
      await rememberChosenSession(app);
      await page.getByRole('button', { name: /^(Open folder|打开文件夹)$/ }).click();
      await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
      const session = await chosenSessionId(app);
      const { layerId } = await clipLayer(page, session);
      const call = <T = unknown>(key: string, input: object) =>
        desktopCall<T>(page, session, key, input);
      const members = await call<{ languageId: string }[]>('layers.listLanguageMembers', {
        id: layerId,
      });
      const { languageId } = members[0]!;
      const scheme = async (name: string) =>
        (
          await call<{ id: string }>('orthographies.create', {
            languageId,
            name: { und: name },
            scriptTag: 'Latn',
            sourceType: 'user-custom',
          })
        ).id;
      const sourceOrthographyId = await scheme('田野记音'),
        targetOrthographyId = await scheme('校订写法');
      await call('bridges.create', {
        sourceOrthographyId,
        targetOrthographyId,
        sourceRevision: 0,
        targetRevision: 0,
        status: 'active',
        engine: 'table-map',
        rules: { mappings: [{ from: 'one', to: 'wʌn' }] },
        operationId: 'bridge-flow',
      });
      await call('layers.setStyle', {
        id: layerId,
        orthographyId: sourceOrthographyId,
        displayFont: null,
        displayFontSize: 13,
        displayBold: false,
        displayItalic: false,
      });
      await call('customFields.createDefinition', {
        name: { und: '校对次数' },
        fieldType: 'number',
        targetType: 'layer',
        required: true,
      });
      await call('customFields.createDefinition', {
        name: { und: '已定稿' },
        targetType: 'layer',
        fieldType: 'boolean',
        required: true,
        defaultValue: false,
      });
      await call('customFields.createDefinition', {
        name: { und: '对应文稿' },
        targetType: 'layer',
        fieldType: 'ref',
        required: true,
        targetTypes: ['manuscript'],
        cardinality: 'one',
      });
      const loadStart = Date.now();
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const label = page.locator(
        `.desktop-tx-lane[data-layer-id="${layerId}"] .desktop-tx-layer-label`,
      );
      const open = async () => {
        const menu = page.getByRole('dialog', { name: /^(层样式|Layer style)$/ });
        await expect(async () => {
          if (!(await menu.isVisible())) await label.press('Shift+F10');
          await expect(menu).toBeVisible({ timeout: 1500 });
        }).toPass({ timeout: 15000 });
        await menu.getByRole('button', { name: /^(新建层|New layer)$/ }).click();
      };
      await expect(label).toBeVisible({ timeout: 60000 });
      if (scale) console.log('conversion workspace ms', locale, Date.now() - loadStart);
      await open();
      const command = page.getByRole('menuitem', { name: /^(转换正字法|Convert orthography)$/ });
      await expect(
        page.getByRole('menuitem', { name: /添加正字法转写|Add orthographic transcription/ }),
      ).toBeVisible();
      if (
        /^(0|false)$/i.test(process.env.VITE_DESKTOP_ORTHOGRAPHY_CONVERSION_ENABLED?.trim() ?? '')
      ) {
        await expect(command).toHaveCount(0);
        return;
      }
      await command.click();
      const modal = page.getByRole('dialog', {
        name: /转换正字法|转换预览|Convert orthography|Conversion preview/,
      });
      await expect(modal).toBeVisible();
      const name = modal.getByRole('textbox');
      const target = modal.getByRole('combobox');
      await expect(target).toBeFocused();
      await expect(modal.getByRole('checkbox')).toHaveCount(0);
      await expect(name).toHaveValue('校订写法');
      await target.press('Tab');
      await expect(name).toBeFocused();
      const initial = await name.inputValue();
      const ime = await page.context().newCDPSession(page);
      try {
        await name.fill('');
        await ime.send('Input.imeSetComposition', {
          text: '复校',
          selectionStart: 2,
          selectionEnd: 2,
        });
        await expect(name).toHaveValue('复校');
        await name.press('Enter');
        await expect(name).toBeFocused();
        await ime.send('Input.insertText', { text: '复校' });
        await expect(name).toHaveValue('复校');
      } finally {
        await ime.detach();
      }
      await name.fill(initial);
      if (!zh) {
        const win = await app.browserWindow(page);
        await win.evaluate((w) => w.setContentSize(800, 600));
        await page.locator('html').evaluate((el) => el.style.setProperty('--ui-font-scale', '1.4'));
      }
      const fits = async () =>
        expect
          .poll(() =>
            modal.evaluate(
              (el) =>
                el.scrollWidth <= el.clientWidth + 1 &&
                el.getBoundingClientRect().bottom <= window.innerHeight + 1 &&
                el.getBoundingClientRect().top >= -1,
            ),
          )
          .toBe(true);
      await fits();
      await capturePanelThemes(modal, 'conversion-settings');
      const begin = Date.now();
      await modal.getByRole('button', { name: /^(预览转换|Preview conversion)$/ }).click();
      await expect(modal).toContainText('wʌn');
      if (scale) {
        await expect(modal.locator('tbody tr')).toHaveCount(20);
        console.log('conversion preview ms', locale, Date.now() - begin);
      }
      await fits();
      const details = modal.locator('details.form-disclosure');
      const disclosure = details.locator('summary');
      await disclosure.press('Enter');
      await expect(details).toHaveJSProperty('open', false);
      await expect(disclosure).toBeFocused();
      await disclosure.press('Space');
      await expect(details).toHaveJSProperty('open', true);

      await modal.locator('input').first().fill('0');
      // desktop-selector-data: 本项目定义的布尔字段名。
      const finalized = modal.getByLabel(/已定稿/);
      await expect(finalized).toHaveValue('');
      await finalized.selectOption('false');
      // desktop-selector-data: 本项目定义的文稿引用字段名。
      await modal.getByLabel(/对应文稿/).selectOption({ label: 'Clip' });
      await capturePanelThemes(modal, 'conversion-preview');
      await modal.getByRole('button', { name: /^(重新预览|Preview again)$/ }).click();
      const commit = Date.now();
      await modal.getByRole('button', { name: /^(生成新层|Create layer)$/ }).click();
      await expect(modal).toBeHidden();
      await expect(page.locator('.desktop-tx-layer-name', { hasText: initial })).toBeVisible();
      if (scale) console.log('conversion commit to layer ms', locale, Date.now() - commit);
      await open();
      await command.click();
      await expect(modal).toContainText(zh ? '请另取层名' : 'Choose a different name');
      await modal.getByRole('button', { name: /^(取消|Cancel)$/ }).click();
      if (scale) return;
      const spelling = page.locator('.desktop-tx-layer-label').filter({ hasText: initial }).first();
      const layerMenu = page.getByRole('dialog', { name: /^(层样式|Layer style)$/ });
      const deleteItem = layerMenu.getByRole('menuitem', { name: /^(删除|Delete)$/ });
      await label.press('Shift+F10');
      const reason = zh
        ? '有其他层共用此层的语段，无法删除。'
        : 'Other layers share these segments.';
      await expect(deleteItem).toBeDisabled();
      await expect(deleteItem).toHaveAccessibleDescription(reason);
      await expect(page.locator('.transcription-toast')).toHaveCount(0);
      await deleteItem.hover();
      const reasonTip = page.getByText(reason, { exact: true });
      await expect(reasonTip).toBeVisible();
      await expect(reasonTip).toHaveAttribute('data-side', /^(left|right)$/);
      const itemBox = (await deleteItem.boundingBox())!;
      const tipBox = (await reasonTip.boundingBox())!;
      expect(tipBox.x >= itemBox.x + itemBox.width || tipBox.x + tipBox.width <= itemBox.x).toBe(
        true,
      );
      await page.screenshot({ path: test.info().outputPath('source-layer-tip.png') });
      await deleteItem.focus();
      await deleteItem.press('Enter');
      await expect(layerMenu).toBeVisible();
      await expect(page.getByRole('dialog', { name: /无法删除|Cannot delete/ })).toHaveCount(0);
      await capturePanelThemes(layerMenu, 'layer-source-protection');
      await page.keyboard.press('Escape');
      if (await layerMenu.isVisible()) await page.keyboard.press('Escape');
      await spelling.press('Shift+F10');
      await expect(deleteItem).toBeEnabled();
      await deleteItem.click();
      const removal = page.getByRole('dialog', { name: /^(删除「|Delete “)/ });
      await expect(removal).toContainText(/回收站|recycle bin/);
      await capturePanelThemes(removal, 'layer-spelling-delete');
      await removal.getByRole('button', { name: /^(删除|Delete)$/ }).click();
      await expect(spelling).toHaveCount(0);
      await label.press('Shift+F10');
      await expect(deleteItem).toBeEnabled();
      await page.keyboard.press('Escape');
      await page.keyboard.press('ControlOrMeta+z');
      await expect(spelling).toBeVisible();
      await call('customFields.createDefinition', {
        name: { und: '右段次数' },
        fieldType: 'number',
        targetType: 'unit',
        required: true,
      });
      const list = () => call<{ id: string; text: string }[]>('units.list', { layerId });
      const before = await list();
      const second = before.find((row) => row.text === 'two')!;
      const media = page.locator('audio, video[data-testid="desktop-sync-video"]');
      await waitForAudio(page, media);
      const split = async () => {
        await media.evaluate((el) => {
          (el as HTMLMediaElement).currentTime = 0.6;
        });
        await expect(page.getByText('00:00:00.600', { exact: true }).first()).toBeVisible();
        await label.press('ControlOrMeta+Shift+s');
      };
      await split();
      const missing = page.getByRole('dialog', { name: /补充右段信息|Complete the right segment/ });
      await capturePanelThemes(missing, 'split-right-fields');
      const confirm = missing.getByRole('button', { name: /^(Split segment|拆分句段)$/ });
      await expect(confirm).toBeDisabled();
      await page.keyboard.press('Escape');
      expect(await list()).toEqual(before);
      await split();
      await missing.getByRole('spinbutton').fill('0');
      await confirm.click();
      await expect(missing).toHaveCount(0);
      await expect.poll(list).toHaveLength(before.length + 1);
      const at = before.findIndex((row) => row.id === second.id);
      expect((await list()).slice(at, at + 2).map((row) => row.text)).toEqual(['two', '']);
    } finally {
      await app.close();
      rmSync(copy, { force: true, recursive: true });
    }
  });
