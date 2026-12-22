import { checkControlEdges } from './control-edges';
import { capturePanelThemes } from './panel-theme-capture';
import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MetadataSnapshot } from '../../src/db/desktop/metadataSnapshot';
import type { historyState } from '../../src/db/desktop/sessionHistory';
import { interruptSave, type IpcHost } from './fieldwork-interrupt';
import { projectInfoLayout } from './fieldwork-flags';
import {
  launch,
  historyUiEnabled,
  desktopCall,
  stubFolderDialog,
  restoreStartupSession,
} from './project-flow.fixtures';

async function smallHeader(app: Awaited<ReturnType<typeof launch>>, locale: 'zh' | 'en') {
  const page = await app.firstWindow();
  const win = await app.browserWindow(page);
  const width = await page.evaluate(() => window.innerWidth);
  await win.evaluate((w) => w.setContentSize(800, 600));
  const root = page.locator('html');
  const scale = await root.evaluate((el) => {
    const previous = el.style.getPropertyValue('--ui-font-scale');
    el.style.setProperty('--ui-font-scale', '1.4');
    return previous;
  });
  const header = page.locator('.info-heading');
  await expect(header.locator('select')).toBeVisible();
  await expect(header.locator('.desktop-history-trigger')).toBeInViewport({ ratio: 1 });
  await expect(header.locator('button').last()).toBeInViewport({ ratio: 1 });
  await expect
    .poll(() => header.evaluate((el) => el.scrollWidth - el.clientWidth))
    .toBeLessThanOrEqual(1);
  await checkControlEdges(header.locator('.desktop-history-trigger'));
  if (locale === 'zh') await capturePanelThemes(header, 'history-zh-narrow');
  else await capturePanelThemes(header, 'history-en-narrow');
  await root.evaluate((el, value) => el.style.setProperty('--ui-font-scale', value), scale);
  await win.evaluate((w, width) => w.setContentSize(width, 900), width);
  await expect(header.getByRole('tab').first()).toBeVisible();
}

const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
if (historyUiEnabled && projectInfoLayout)
  for (const direction of ['undo', 'redo'] as const) {
    test('project info cross-tab history ' + direction, async () => {
      const root = mkdtempSync(join(tmpdir(), 'jieyu-info-history-'));
      const folder = join(root, 'project');
      cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
      rmSync(join(folder, '.jieyu.lock'), { force: true, recursive: true });
      const app = await launch('info-history', join(root, 'profile'));
      try {
        const page = await app.firstWindow();
        await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1620, 900));
        await stubFolderDialog(app, folder);
        await page
          .locator('main')
          .getByRole('button', { name: 'Open project…', exact: true })
          .click();
        await expect(
          page.getByRole('heading', { name: 'Synthetic flow project', exact: true }),
        ).toBeVisible();
        if (direction === 'undo')
          await capturePanelThemes(page.locator('body'), 'history-dashboard');
        const session = await restoreStartupSession(page);
        const call = <T>(method: string, args: unknown) =>
          desktopCall<T>(page, session, method, args);
        const { id } = await call<{ id: string }>('project.get', {});
        const scopeId = 'project/' + id;
        const read = () => call<MetadataSnapshot>('project.metadata.get', { id });
        const state = () => call<ReturnType<typeof historyState>>('history.state', { scopeId });
        const before = await read();
        await call('project.metadata.update', {
          id,
          operationId: randomUUID(),
          expectedRevision: before.revision,
          patch: {
            title: 'Revised title',
            objectLanguages: before.objectLanguages,
            workingLanguages: before.workingLanguages,
            newLanguages: [],
          },
        });
        const saved = await state();
        const frameId = saved.undo.at(-1)!.frameId;
        const inverse = direction === 'undo' ? 'redo' : 'undo';
        const move = async (action: 'undo' | 'redo') => {
          const { revision } = await state();
          await call('history.' + action, {
            scopeId,
            frameId,
            revisions: { [scopeId]: revision },
            operationId: randomUUID(),
          });
        };
        if (direction === 'redo') await move('undo');
        await page.getByRole('button', { name: 'Project details', exact: true }).click();
        const name = page.locator('#metadata-name');
        const initial = direction === 'undo' ? 'Revised title' : 'Synthetic flow project';
        const result = direction === 'undo' ? 'Synthetic flow project' : 'Revised title';
        await expect(name).toHaveValue(initial);
        const tools = page.locator('.info-heading .history-tools');
        const undo = tools.getByRole('button', { name: /^Undo/ });
        const redo = tools.getByRole('button', { name: /^Redo/ });
        const history = tools.getByRole('button', { name: /^Operation history/ });
        await expect(history).toBeInViewport();
        if (direction === 'undo') {
          await expect(redo).toBeDisabled();
          await expect(undo).toBeEnabled();
          await capturePanelThemes(page.locator('.info-heading'), 'history-heading');
          await smallHeader(app, 'en');
          await undo.click();
          await expect(name).toHaveValue(result);
          await expect(undo).toBeDisabled();
          await redo.click();
          await expect(name).toHaveValue(initial);
          await history.click();
          const panel = page.getByRole('dialog', { name: 'Operation history' });
          await expect(panel.getByRole('combobox')).toHaveValue(scopeId);
          await panel.getByRole('button', { name: /Start of available history/ }).click();
          await expect(name).toHaveValue(result);
          await page.keyboard.press('Escape');
          await expect(history).toBeFocused();
          await redo.click();
          await expect(name).toHaveValue(initial);
        }
        if (direction === 'undo') {
          await tools.locator('..').getByRole('button', { name: 'Close', exact: true }).click();
          const home = page.locator('.dashboard-header');
          await home.getByRole('button', { name: /^Undo/ }).click();
          await expect(home.getByRole('heading')).toHaveText(result);
          await home.getByRole('button', { name: /^Redo/ }).click();
          await expect(home.getByRole('heading')).toHaveText(initial);
          await page.getByRole('button', { name: 'Project details', exact: true }).click();
          await expect(name).toHaveValue(initial);
        }
        for (const tab of [
          'languages',
          'orthographies',
          'distribution',
          'usage',
          'people',
          'basic',
        ]) {
          const target = page.locator('#project-info-' + tab + '-tab');
          await target.click();
          // A short disabled pulse is easy to miss in screenshots taken after readback.
          if (tab === 'usage')
            await expect(
              page.locator('aside[data-tab=usage] .directory-choice').first(),
            ).toBeEnabled();
          const watch =
            tab === 'usage'
              ? await page.evaluateHandle(() => {
                  const nodes = [
                    ...document.querySelectorAll(
                      '#project-info-basic-tab, aside[data-tab=usage] .directory-choice',
                    ),
                  ];
                  const dimmed = new Set<string>();
                  const observer = new MutationObserver((records) => {
                    for (const r of records) dimmed.add((r.target as HTMLElement).className);
                  });
                  for (const el of nodes) observer.observe(el, { attributeFilter: ['disabled'] });
                  return () => {
                    observer.disconnect();
                    return {
                      dimmed: [...dimmed],
                      replaced: nodes.filter((el) => !el.isConnected).length,
                    };
                  };
                })
              : null;
          const baseline = await state();
          expect(baseline[direction].at(-1)?.frameId).toBe(frameId);
          await target.press(
            mod + (direction === 'undo' ? '+z' : tab === 'people' ? '+y' : '+Shift+z'),
          );
          await expect.poll(async () => (await state())[inverse].at(-1)?.frameId).toBe(frameId);
          expect((await state()).revision).toBe(baseline.revision + 1);
          expect((await read()).title.und).toBe(result);
          if (watch) {
            await expect(tools.getByRole('button', { name: /^Operation history/ })).toBeEnabled();
            expect(await watch.evaluate((read) => read())).toEqual({ dimmed: [], replaced: 0 });
            await watch.dispose();
          }
          await page.locator('#project-info-basic-tab').click();
          await expect(name).toHaveValue(result);
          await page
            .locator('#project-info-basic-tab')
            .press(mod + (inverse === 'undo' ? '+z' : '+Shift+z'));
          await expect(name).toHaveValue(initial);
          expect((await state())[direction].at(-1)?.frameId).toBe(frameId);
        }
        const basic = page.locator('#project-info-basic-tab');
        const start = await state();
        await interruptSave(app, 'after', 'history.' + direction);
        await basic.press(mod + (direction === 'undo' ? '+z' : '+Shift+z'));
        const check = page.getByRole('button', { name: 'Check result' });
        await expect(check).toBeVisible();
        if (direction === 'undo')
          await capturePanelThemes(page.getByRole('dialog'), 'history-check-result');
        const moved = await state();
        expect(moved.revision).toBe(start.revision + 1);
        await page.keyboard.press(mod + '+z');
        await check.click();
        await expect(name).toHaveValue(result);
        expect(await state()).toEqual(moved);
        await app.evaluate((main) => {
          const calls = (main as unknown as IpcHost).ipcMain._invokeHandlers;
          const original = calls.get('desktop:call')!;
          calls.set('desktop:call', async (...args) => {
            if (args[2] === 'project.metadata.get') {
              calls.set('desktop:call', original);
              throw new Error('Read unavailable');
            }
            return original(...args);
          });
        });
        await page.evaluate(
          (action) =>
            localStorage.setItem('jieyu-keybindings', JSON.stringify({ [action]: 'mod+shift+j' })),
          inverse,
        );
        await basic.press(mod + '+Shift+j');
        const retry = page.getByRole('alert').getByRole('button', { name: 'Retry' });
        await expect(retry).toBeVisible();
        const committed = await state();
        expect(committed.revision).toBe(moved.revision + 1);
        await retry.click();
        await expect(name).toHaveValue(initial);
        expect(await state()).toEqual(committed);
      } finally {
        await app.close();
        rmSync(root, { recursive: true, force: true });
      }
    });
  }

if (historyUiEnabled && projectInfoLayout)
  test('project info history protects drafts and replays a language rename across restart', async () => {
    const root = mkdtempSync(join(tmpdir(), 'jieyu-rename-history-'));
    const folder = join(root, 'project');
    cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { force: true, recursive: true });
    const start = () =>
      launch('rename-history', join(root, 'profile'), undefined, undefined, 'zh-CN');
    let app = await start();
    try {
      let page = await app.firstWindow();
      await stubFolderDialog(app, folder);
      await page
        .locator('main')
        .getByRole('button', { name: /^(打开项目…|Open project…)$/ })
        .click();
      const open = async () => {
        await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1500, 900));
        await page.getByRole('button', { name: /^(项目信息|Project details)$/ }).click();
        await page.locator('#project-info-languages-tab').click();
        return page.locator('.directory-content input[name=name]').first();
      };
      const field = await open();
      await expect(field).toHaveValue('Synthetic language');
      let session = await restoreStartupSession(page);
      const call = <T>(method: string, args: unknown) =>
        desktopCall<T>(page, session, method, args);
      const { id } = await call<{ id: string }>('project.get', {});
      const scopeId = 'project/' + id;
      const state = () => call<ReturnType<typeof historyState>>('history.state', { scopeId });
      const metadata = () => call<MetadataSnapshot>('project.metadata.get', { id });
      const { objectLanguages, workingLanguages } = await metadata();
      const languageId = objectLanguages[0]!.languageId;
      const read = async () =>
        (await call<{ name: { und: string } }>('catalog.getLanguage', { id: languageId })).name.und;
      const tab = page.locator('#project-info-languages-tab');
      const save = page.locator('.form-action-bar [data-form-command=submit]');
      await field.fill('东岸甲');
      await save.click();
      await expect(save).toHaveCount(0);
      await expect.poll(read).toBe('东岸甲');
      const saved = await state();
      const frameId = saved.undo.at(-1)!.frameId;
      const summary = await call<{ rows: { change?: string }[] }>('history.readSummary', {
        scopeId,
      });
      expect(summary.rows.at(-1)?.change).toBe('languageName');
      expect(JSON.stringify(summary.rows)).not.toContain('东岸甲');
      const toolbar = page.locator('.info-heading .history-tools');
      await expect(toolbar.getByRole('button', { name: /^(撤销|Undo)/ })).toBeEnabled();
      await field.fill('未保存的输入');
      await expect(toolbar.getByRole('button', { name: /^(撤销|Undo)/ })).toBeDisabled();
      await expect(
        toolbar.getByRole('button', { name: /^(操作历史|Operation history)/ }),
      ).toBeDisabled();
      await expect(save).toBeEnabled();
      await tab.focus();
      await expect(tab).toBeFocused();
      await expect(field).toHaveValue('未保存的输入');
      await tab.press(mod + '+z');
      await expect(field).toHaveValue('未保存的输入');
      expect(await state()).toEqual(saved);
      await page.locator('.form-action-bar [data-form-command=cancel]').click();
      await expect(field).toHaveValue('东岸甲');
      await tab.click();
      await tab.focus();
      await expect(tab).toBeFocused();
      await page.keyboard.press(mod + '+z');
      await expect
        .poll(async () => (await state()).redo.at(-1)?.frameId, { timeout: 4000 })
        .toBe(frameId);
      expect(await read()).toBe('Synthetic language');
      await expect(field).toHaveValue('Synthetic language', { timeout: 5000 });
      await capturePanelThemes(page.locator('.project-info-page'), 'history-language');
      await smallHeader(app, 'zh');
      expect((await state()).redo.at(-1)?.frameId).toBe(frameId);
      await tab.press(mod + '+Shift+z');
      await expect(field).toHaveValue('东岸甲');
      expect(await read()).toBe('东岸甲');
      expect((await state()).undo.at(-1)?.frameId).toBe(frameId);
      await app.close();
      app = await start();
      page = await app.firstWindow();
      await expect(await open()).toHaveValue('东岸甲');
      session = await restoreStartupSession(page);
      expect(await read()).toBe('东岸甲');
      expect(await metadata()).toMatchObject({ objectLanguages, workingLanguages });
      expect((await state()).undo).toEqual([]);
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
