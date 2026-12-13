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
  stubFolderDialog,
} from './project-flow.fixtures';

type IpcHost = {
  ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => Promise<unknown>> };
};

// Fail both pre-commit attempts, or drop replies after the real SQLite commit.
async function interruptSave(app: ElectronApplication, mode: 'before' | 'after') {
  await app.evaluate((main, mode) => {
    const calls = (main as unknown as IpcHost).ipcMain._invokeHandlers;
    const original = calls.get('desktop:call')!;
    let lost = false;
    let attempts = 0;
    calls.set('desktop:call', async (...args) => {
      if (mode === 'before' && args[2] === 'manuscripts.metadata.update') {
        if (++attempts === 2) calls.set('desktop:call', original);
        throw new Error('Write unavailable');
      }
      const result = await original(...args);
      if (args[2] === 'manuscripts.metadata.update' && !lost) {
        lost = true;
        throw new Error('Lost save reply');
      }
      if (lost && args[2] === 'units.inspectEdit') {
        calls.set('desktop:call', original);
        throw new Error('Lost inspection reply');
      }
      return result;
    });
  }, mode);
}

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
    test.skip(process.env.VITE_DESKTOP_FIELDWORK_PANELS_ENABLED !== '1', 'Fieldwork UI is off');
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
      const session = await chosenSessionId(app);
      const card = page
        .locator('.dashboard-item')
        .filter({ has: page.getByText('Take', { exact: true }) });
      await expect(card).toBeVisible();
      const id = (await card.getAttribute('data-manuscript-id'))!;
      const read = () =>
        desktopCall<MetadataSnapshot>(page, session, 'manuscripts.metadata.get', { id });
      const initial = await read();
      await card.click({ button: 'right' });
      const details = locale === 'zh-CN' ? /^转写稿信息$/ : /^Transcript details$/;
      await page.getByRole('menuitem', { name: details }).click();
      const dialog = page.getByRole('dialog', { name: details });
      const notes = dialog.locator('#metadata-description');
      const view = dialog.getByRole('button', { name: /^(View source material|查看来源资料)$/ });
      const saveGo = page.getByRole('button', { name: /^(Save and continue|保存后前往)$/ });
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
      await check.click();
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
      await expect(dialog.locator('.metadata-source')).toContainText(other.source!.displayName);
      await expect(notes).toHaveValue(longNote);
      await expect(dialog.locator('time')).toHaveAttribute('datetime', initial.createdAt!);
      await view.click();
      await expect(asset.locator('#asset-displayName')).toHaveValue(other.source!.displayName);
      await asset.locator('#capture-startDate').fill('1996-02-29');
      await asset.locator('#capture-locationText').fill('合成地点 / Field A');
      await asset.getByRole('button', { name: /^(Save|保存)$/ }).click();
      await expect(view).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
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
      await expect(restored.locator('#metadata-description')).toHaveValue(longNote);
      await expect(restored.locator('time')).toHaveAttribute('datetime', initial.createdAt!);
      await restored.getByRole('button', { name: /^(View source material|查看来源资料)$/ }).click();
      await expect(reopened.locator('#asset-displayName')).toHaveValue(other.source!.displayName);
      await expect(reopened.locator('#capture-startDate')).toHaveValue('1996-02-29');
      await expect(reopened.locator('#capture-locationText')).toHaveValue('合成地点 / Field A');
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
