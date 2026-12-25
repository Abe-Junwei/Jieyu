import { openRailRoute } from './desktop-layout';
import { capturePanelThemes } from './panel-theme-capture';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { completeProjectCreation } from './configured-creation.fixtures';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import {
  chosenSessionId,
  expandContextPane,
  prepareManuscriptForm,
  desktopCall,
  launch,
  rememberChosenSession,
  stubFolderDialog,
} from './project-flow.fixtures';

test('片段搜索 hides misses, keeps a broken match until refresh, and clears before merge', async () => {
  test.setTimeout(180_000);
  const title = `jieyu-segment-search-${crypto.randomUUID()}`;
  let folder = '';
  let app: ElectronApplication | undefined = await launch(
    'segment-search',
    undefined,
    undefined,
    [],
    'zh-CN',
  );
  let again: ElectronApplication | undefined;
  try {
    folder = join(mkdtempSync(join(tmpdir(), 'jieyu-search-')), title);
    const page = await app.firstWindow();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await capturePanelThemes(page.getByTestId('desktop-no-audio'), 'transcription-entry');
    await page
      .getByTestId('desktop-no-audio')
      .getByRole('button', { name: /^(New transcript|新建转写稿)$/ })
      .click();
    await completeProjectCreation(page, app, dirname(folder), title);
    await prepareManuscriptForm(page);
    await page
      .getByRole('dialog')
      .getByLabel(/^(Transcript name \(required\)|转写稿名称（必填）)$/)
      .fill(title);
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^(Create transcript|创建转写稿)$/ })
      .click();
    await expandContextPane(page);
    await page.getByRole('button', { name: /^(Paste text|粘贴文字)$/ }).click();
    const dialog = page.getByRole('dialog');
    await capturePanelThemes(dialog, 'untimed-paste');
    await dialog.getByRole('textbox').fill('老人一段\n\n另一段');
    await dialog.getByRole('button', { name: /^(Create 2 paragraphs|新建 2 段)$/ }).click();
    await expect(dialog).toHaveCount(0);
    const session = await chosenSessionId(app);
    const segments = page.locator('[data-section="segments"]');
    const search = page.getByRole('searchbox', { name: /^(Search segments|搜索句段)$/ });
    await expect(segments).toBeVisible();
    await expect(page.locator('.timeline-annotation textarea').first()).toBeFocused();
    await page.keyboard.press('ControlOrMeta+f');
    await expect(search).toBeFocused();
    await capturePanelThemes(segments, 'segment-search-side-pane');
    const filter = page.getByTestId('desktop-segment-filter');
    const layers = filter.locator('.desktop-tx-segment__layers');
    const funnel = filter.locator('.desktop-tx-segment__funnel');
    const menu = filter.locator('.desktop-tx-segment__menu');
    await layers.click();
    await expect(menu.getByRole('radio').first()).toBeChecked();
    await capturePanelThemes(menu, 'segment-layer-options');
    await menu.getByRole('radio').first().press('Escape');
    await expect(layers).toBeFocused();
    await funnel.click();
    const criterion = menu.getByRole('checkbox').first();
    await criterion.check();
    await expect(criterion).toBeChecked();
    await capturePanelThemes(menu, 'segment-criteria');
    await criterion.uncheck();
    await criterion.press('Escape');
    await expect(funnel).toBeFocused();
    await page.keyboard.press('ControlOrMeta+f');
    await expect(search).toBeFocused();
    await page.keyboard.type('段');
    await expect(search).toHaveValue('段');
    // desktop-selector-data: pasted transcript text, not an interface label.
    const first = segments.getByRole('button', { name: /老人/ });
    // desktop-selector-data: pasted transcript text, not an interface label.
    const second = segments.getByRole('button', { name: /另一/ });
    await expect(first).toBeVisible();
    await expect(second).toBeVisible();
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('老人');
    await expect(search).toHaveValue('老人');
    await expect(first).toBeVisible();
    await expect(second).toHaveCount(0);
    const editor = page.locator('.timeline-annotation').getByRole('textbox').first();
    await editor.fill('改过');
    await search.click();
    await expect(segments.getByText(/No longer matches|已不符合/)).toBeVisible();
    await segments.getByRole('button', { name: /^(Refresh filter|刷新筛选)$/ }).click();
    await expect(
      page.getByRole('heading', { name: /^(Start transcribing|开始转写)$/ }),
    ).toHaveCount(0);
    await expect(segments.getByText(/No matching segments|没有符合条件的句段/)).toBeVisible();
    await segments
      .getByRole('button', { name: /^(Clear filters|清除条件)$/ })
      .first()
      .click();
    await page.keyboard.press('ControlOrMeta+f');
    await page.keyboard.type('改');
    await expect(search).toHaveValue('改');
    // desktop-selector-data: edited transcript text, not an interface label.
    await segments.getByRole('button', { name: /改/ }).click();
    await page.keyboard.press('ControlOrMeta+m');
    await expect(search).toHaveValue('');
    await page
      .getByRole('dialog')
      .getByRole('button', { name: /^(Merge|合并)( and save drafts|并保存草稿)?$/ })
      .click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => (await layerUnits(page, session)).length).toBe(1);
    const merged = await layerUnits(page, session);
    expect(merged[0]?.text).toContain('改过');
    expect(merged[0]?.text).toContain('另一段');
    await app.close();
    app = undefined;
    again = await launch('segment-search-again', undefined, undefined, [], 'zh-CN');
    await stubFolderDialog(again, folder);
    await rememberChosenSession(again);
    const reopened = await again.firstWindow();
    await reopened.locator('main').getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…)$/ }).click();
    await reopened.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    const next = await chosenSessionId(again);
    const read = await layerUnits(reopened, next);
    expect(read).toHaveLength(1);
    expect(read[0]?.text).toContain('改过');
    expect(read[0]?.text).toContain('另一段');
    const manuscripts = await desktopCall<{ id: string }[]>(reopened, next, 'manuscripts.list', {});
    const ipa = await desktopCall<{ id: string }>(reopened, next, 'layers.create', {
      manuscriptId: manuscripts[0]!.id,
      key: 'independent-ipa',
      sortOrder: 10,
      name: { und: 'Independent IPA' },
      tierType: 'time-aligned',
      contentType: 'transcription',
    });
    const ipaUnit = await desktopCall<{ id: string }>(reopened, next, 'units.create', {
      layerId: ipa.id,
      text: '独立核对',
    });
    await openRailRoute(reopened, 'lexicon');
    await reopened.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(reopened.getByTestId('desktop-transcription-workspace')).toBeVisible();
    await expandContextPane(reopened);
    await expect(reopened.locator('[data-section="segments"]')).toBeVisible();
    await reopened.keyboard.press('ControlOrMeta+f');
    const nextSearch = reopened.getByRole('searchbox', { name: /^(Search segments|搜索句段)$/ });
    await expect(nextSearch).toBeFocused();
    await reopened.keyboard.type('独立核对');
    await reopened.getByRole('button', { name: /^(All layers|所有层)$/ }).click();
    await reopened.getByRole('radio', { name: 'Independent IPA' }).click();
    const tracks = reopened.locator('[data-drag-surface="timeline"][data-layer-id]');
    await expect(tracks).toHaveCount(1);
    await expect(tracks).toHaveAttribute('data-layer-id', ipa.id);
    // desktop-selector-data: synthetic independent-layer transcript, not an interface label.
    await reopened
      .locator('[data-section="segments"]')
      .getByRole('button', { name: /独立核对/ })
      .click();
    await expect(reopened.getByTestId('desktop-readonly-timeline')).toHaveAttribute(
      'data-layer-id',
      ipa.id,
    );
    await tracks.locator(`.timeline-annotation[data-unit-id="${ipaUnit.id}"]`).click();
    const ipaEditor = tracks.getByRole('textbox').first();
    await expect(ipaEditor).toBeVisible();
    await expect(tracks).toHaveCount(1);
    await expect(tracks).toHaveAttribute('data-layer-id', ipa.id);
    await ipaEditor.fill('独立核对已编辑');
    await nextSearch.click();
    await expect
      .poll(async () => {
        const units = await desktopCall<{ text: string }[]>(reopened, next, 'units.list', {
          layerId: ipa.id,
        });
        return units[0]?.text;
      })
      .toBe('独立核对已编辑');
  } finally {
    await app?.close();
    await again?.close();
    if (folder) rmSync(dirname(folder), { recursive: true, force: true });
  }
});

async function layerUnits(page: Page, session: string): Promise<{ id: string; text: string }[]> {
  const manuscripts = await desktopCall<{ id: string }[]>(page, session, 'manuscripts.list', {});
  const manuscript = manuscripts[0];
  if (manuscript === undefined) return [];
  const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
    manuscriptId: manuscript.id,
  });
  const layer = layers[0];
  if (layer === undefined) return [];
  return desktopCall(page, session, 'units.list', { layerId: layer.id });
}
