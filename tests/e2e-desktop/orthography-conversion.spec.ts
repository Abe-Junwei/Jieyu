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
  clipLayer,
} from './project-flow.fixtures';

test('orthography conversion gate and shared units', async () => {
  const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER!;
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-conversion-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { force: true, recursive: true });
  const app = await launch('conversion', undefined, undefined, undefined, 'zh-CN');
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
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    const label = page.locator(
      `.desktop-tx-lane[data-layer-id="${layerId}"] .desktop-tx-layer-label`,
    );
    const open = async () => {
      await label.press('Shift+F10');
      await page
        .getByRole('dialog', { name: /^(层样式|Layer style)$/ })
        .getByRole('button', { name: /^(新建层|New layer)$/ })
        .click();
    };
    await open();
    const command = page.getByRole('menuitem', { name: /^(转换正字法|Convert orthography)$/ });
    await expect(
      page.getByRole('menuitem', { name: /添加正字法转写|Add orthographic transcription/ }),
    ).toBeVisible();
    if (!['1', 'true'].includes(process.env.VITE_DESKTOP_ORTHOGRAPHY_CONVERSION_ENABLED ?? '')) {
      await expect(command).toHaveCount(0);
      return;
    }
    await command.click();
    const modal = page.getByRole('dialog', {
      name: /转换正字法|转换预览|Convert orthography|Conversion preview/,
    });
    await expect(modal).toBeVisible();
    await capturePanelThemes(modal, 'conversion-settings');
    await modal.getByRole('button', { name: /^(预览转换|Preview conversion)$/ }).click();
    await expect(modal).toContainText('wʌn');
    await modal.locator('input').first().fill('0');
    // desktop-selector-data: 本项目定义的布尔字段名。
    const finalized = modal.getByLabel(/已定稿/);
    await expect(finalized).toHaveValue('');
    await finalized.selectOption('false');
    // desktop-selector-data: 本项目定义的文稿引用字段名。
    await modal.getByLabel(/对应文稿/).selectOption({ label: 'Clip' });
    await capturePanelThemes(modal, 'conversion-preview');
    await modal.getByRole('button', { name: /^(重新预览|Preview again)$/ }).click();
    await modal.getByRole('button', { name: /^(生成新层|Create layer)$/ }).click();
    await expect(modal).toBeHidden();
    // desktop-selector-locale: 中文环境按目标方案生成建议层名。
    await expect(page.locator('.desktop-tx-layer-name', { hasText: '校订写法层' })).toBeVisible();
    await open();
    await command.click();
    await expect(modal).toContainText('请另取层名');
    await modal.getByRole('button', { name: /^(取消|Cancel)$/ }).click();
  } finally {
    await app.close();
    rmSync(copy, { force: true, recursive: true });
  }
});
