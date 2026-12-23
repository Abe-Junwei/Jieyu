import { expect, test } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capturePanelThemes } from './panel-theme-capture';
import { hourClip } from './timeline-navigation.fixtures';
import {
  launch,
  desktopCall,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  clipLayer,
} from './project-flow.fixtures';

test('dense timeline candidates and pending keyboard return', async () => {
  test.setTimeout(60000);
  const folder = mkdtempSync(join(tmpdir(), 'jy-dense-'));
  cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
  rmSync(join(folder, '.jieyu.lock'), { force: true });
  hourClip(folder);
  const app = await launch('dense', undefined, undefined, undefined, 'zh-CN');
  try {
    await stubFolderDialog(app, folder);
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1000, height: 740 });
    await rememberChosenSession(app);
    await page
      .locator('main')
      .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
      .click();
    await expect(page.getByText('Clip', { exact: true }).first()).toBeVisible();
    const session = await chosenSessionId(app);
    const { layerId } = await clipLayer(page, session);
    for (let i = 0; i < 16; i++)
      await desktopCall(page, session, 'units.create', {
        layerId,
        startMs: 1800000 + i * 3000,
        endMs: 1803000 + i * 3000,
        text: 'Span ' + i,
      });
    const rows = await desktopCall<{ id: string }[]>(page, session, 'units.createUntimed', {
      layerId,
      texts: Array.from({ length: 120 }, (_, i) => 'Pending ' + i),
    });
    const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
      page,
      session,
      'manuscripts.list',
      {},
    );
    const alternate = await desktopCall<{ id: string }>(page, session, 'layers.create', {
      manuscriptId: manuscripts.find((item) => item.title.und === 'Clip')!.id,
      key: 'alternate',
      name: { und: 'Alternate' },
      tierType: 'symbolic-association',
      contentType: 'transcription',
      hosts: [{ hostLayerId: layerId }],
    });
    await desktopCall(page, session, 'units.updateText', {
      unitId: rows[119]!.id,
      textLayerId: alternate.id,
      text: 'Alternate last',
    });
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    const lane = page.locator(`.desktop-tx-lane[data-layer-id="${layerId}"]`);
    const band = lane.locator('.desktop-tx-density').last();
    if (/^(0|false)$/i.test(process.env.VITE_DESKTOP_DENSE_TIMELINE_ENABLED?.trim() ?? '')) {
      await expect(lane.locator('.timeline-annotation')).toHaveCount(18);
      await expect(band).toHaveCount(0);
      return;
    }
    await expect(band).toBeVisible({ timeout: 12000 });
    await band.click();
    const pop = page.locator('.desktop-tx-density-popover');
    const header = pop.locator('button[aria-expanded]');
    await expect(header).toBeFocused();
    await page.keyboard.press('ArrowDown');
    const near = pop.locator('[data-nearest]');
    await expect(near).toBeFocused();
    await capturePanelThemes(pop, 'timeline-density');
    await page.keyboard.press('Escape');
    await expect(band).toBeFocused();
    await expect(pop).toHaveCount(0);
    await band.click();
    await header.press('Enter');
    await expect(near).toBeFocused();
    const expected = await near.locator('span').innerText();
    await page.keyboard.press('Enter');
    const selected = page.locator('.timeline-annotation:focus');
    await expect(selected).toHaveCount(1);
    await page.keyboard.press('F2');
    const editor = page.locator('.timeline-annotation-input');
    await expect(editor).toBeFocused();
    await expect(editor).toHaveValue(expected);
    await editor.press('Escape');
    await expect(selected).toHaveCount(1);
    const pending = page.locator('.desktop-tx-alignment-content').first();
    await pending.click();
    await pending.press('End');
    const last = page.locator('.desktop-tx-alignment-content:focus');
    await expect(last).toContainText('Pending 119');
    await capturePanelThemes(
      page.locator('.desktop-tx-alignment-list li:focus-within'),
      'timeline-pending-end',
    );
    await last.press('F2');
    const draft = page.locator('.desktop-tx-alignment-editor');
    await expect(draft).toBeFocused();
    await expect(draft).toHaveValue('Pending 119');
    await capturePanelThemes(
      page.locator('.desktop-tx-alignment-list li:focus-within'),
      'pending-inline-edit',
    );
    await draft.press('Escape');
    await expect(last).toContainText('Pending 119');
    const detail = page.locator(
      `[data-related-layer="${alternate.id}"] .desktop-tx-alignment-content`,
    );
    await expect(detail).toHaveText('Alternate last');
    await detail.press('Enter');
    await expect(draft).toHaveValue('Alternate last');
    await expect(draft).toHaveAttribute('data-layer-id', alternate.id);
    await draft.press('Escape');
    await expect(detail).toHaveText('Alternate last');
  } finally {
    await app.close();
    rmSync(folder, { recursive: true, force: true });
  }
});
