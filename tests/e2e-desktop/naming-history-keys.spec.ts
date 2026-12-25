import { expect, test } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { NamingPreset } from '../../src/db/desktop/namingPresets';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  desktopCall,
} from './project-flow.fixtures';
import { assetNamingEnabled } from './asset-flags';

test('1d6b project shortcuts undo and redo a preset deletion without stealing native text edits', async () => {
  test.skip(!assetNamingEnabled, 'Requires naming');
  const root = mkdtempSync(join(tmpdir(), 'jieyu-preset-keys-'));
  const folder = join(root, 'project');
  cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
  rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('preset-keys', join(root, 'profile'), undefined, undefined, 'en-US');
  try {
    const page = await app.firstWindow();
    page.setDefaultTimeout(8000);
    await stubFolderDialog(app, folder);
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: 'Open project…' }).click();
    const id = await chosenSessionId(app);
    await page.getByRole('tab', { name: 'Project materials' }).click();
    const saved = await desktopCall<NamingPreset>(page, id, 'naming.edit', {
      action: 'create',
      name: 'Temporary',
      prefix: 'temp',
      nextNumber: 1,
      operationId: 'preset-keys-create',
    });
    const read = async () =>
      (await desktopCall<NamingPreset[]>(page, id, 'naming.list', {})).map((row) => row.id);
    const button = (name: string) => page.getByRole('button', { name, exact: true });
    const more = page.locator('.preset-overflow');
    await more.click();
    await page.getByRole('menuitem', { name: 'Manage naming presets…' }).click();
    await button('New preset…').click();
    const name = page.locator('#preset-name');
    await name.pressSequentially('Local');
    await name.press('ControlOrMeta+z');
    await expect(name).toHaveValue('');
    await name.press('ControlOrMeta+Shift+z');
    await expect(name).toHaveValue('Local');
    expect(await read()).toEqual([saved.id]);
    await button('Cancel').click();
    await button('Delete “Temporary”').click();
    await button('Delete').click();
    await expect.poll(read).toEqual([]);
    await button('Done').click();
    await expect(more).toBeFocused();
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(read).toEqual([saved.id]);
    await expect(page.locator('.history-tools button').nth(1)).toBeEnabled();
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect.poll(read).toEqual([]);
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});
