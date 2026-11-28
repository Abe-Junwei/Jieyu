import { test, expect, type ElectronApplication } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchManualApp, openManualWorkspace } from './manual-support';

type FaultMode = 'none' | 'before' | 'unknown';

// Fault injection stays at the existing IPC boundary; editing and recovery use the real UI.
async function setFault(app: ElectronApplication, mode: FaultMode, choice = 0) {
  await app.evaluate((main, input) => {
    type Handler = (...args: unknown[]) => unknown;
    type Fault = { mode: string; choice: number; writes: number; asks: number; buttons: string[] };
    const host = main as unknown as {
      ipcMain: { _invokeHandlers: Map<string, Handler> };
      dialog: { showMessageBoxSync: (_window: unknown, options: { buttons: string[] }) => number };
    };
    const state = globalThis as unknown as { manualSaveFault?: Fault };
    if (state.manualSaveFault) { Object.assign(state.manualSaveFault, input); return; }
    const fault: Fault = { ...input, writes: 0, asks: 0, buttons: [] };
    state.manualSaveFault = fault;
    const original = host.ipcMain._invokeHandlers.get('desktop:call');
    if (!original) throw new Error('Desktop call handler missing');
    host.ipcMain._invokeHandlers.set('desktop:call', async (...args) => {
      if (args[2] === 'units.inspectTextSave' && fault.mode === 'unknown') throw new Error('Injected inspection failure');
      if (args[2] !== 'units.updateText') return original(...args);
      fault.writes += 1;
      if (fault.mode === 'before') throw new Error('Injected precommit failure');
      const result = await original(...args);
      if (fault.mode === 'unknown') throw new Error('Injected lost receipt');
      return result;
    });
    host.dialog.showMessageBoxSync = (_window, options) => {
      fault.asks += 1;
      fault.buttons = options.buttons;
      return fault.choice;
    };
  }, { mode, choice });
}

async function faultState(app: ElectronApplication) {
  return app.evaluate(() => (globalThis as unknown as {
    manualSaveFault: { asks: number; writes: number; buttons: string[] };
  }).manualSaveFault);
}

async function nativeClose(app: ElectronApplication) {
  await app.evaluate((main) => {
    const host = main as unknown as { BrowserWindow: { getAllWindows(): { close(): void }[] } };
    setTimeout(() => host.BrowserWindow.getAllWindows()[0]?.close(), 0);
  });
}

for (const scenario of [
  { mode: 'before', discard: false, title: 'manual: workspace failed save stays and retry survives reopen' },
  { mode: 'before', discard: true, title: 'manual: workspace discard leaves the original text intact' },
  { mode: 'unknown', discard: false, title: 'manual: workspace unknown result blocks discard and recovers the latest input' },
] as const) {
  test(scenario.title, async () => {
    const source = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!source) throw new Error('Run through test:e2e:desktop-project');
    const folder = mkdtempSync(join(tmpdir(), 'jieyu-manual-recovery-'));
    cpSync(source, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
    let app: ElectronApplication | undefined = await launchManualApp('zh-CN');
    try {
      const page = await openManualWorkspace(app, folder);
      const id = await page.locator('.timeline-annotation[title="two"]').first().getAttribute('data-unit-id');
      expect(id).toBeTruthy();
      const card = page.locator(`.timeline-annotation[data-unit-id="${id}"]`).first();
      await card.click();
      await card.click();
      const input = card.locator('.timeline-annotation-input');
      await setFault(app, scenario.mode);
      await input.fill('recovery draft A');
      // desktop-selector-locale: all recovery scenarios run the actual zh-CN interface.
      await expect(page.getByRole('alert')).toContainText(scenario.mode === 'unknown' ? '还无法核实正文是否已保存' : '正文没有保存，草稿还在');
      if (scenario.mode === 'unknown') await input.fill('recovery latest B');
      const helpOpened = app.waitForEvent('window');
      // desktop-selector-locale: the guide entry is Chinese in these recovery runs.
      await page.getByRole('button', { name: '使用说明', exact: true }).click();
      const help = await helpOpened;
      await expect(help.locator('h1')).toBeVisible();
      await help.close();
      await expect(input).toHaveValue(scenario.mode === 'unknown' ? 'recovery latest B' : 'recovery draft A');
      const expected = scenario.discard ? 'two' : scenario.mode === 'unknown' ? 'recovery latest B' : 'recovery draft A';
      await nativeClose(app);
      await expect.poll(async () => (await faultState(app!)).asks).toBe(1);
      await expect(input).toHaveValue(scenario.mode === 'unknown' ? 'recovery latest B' : 'recovery draft A');
      if (scenario.mode === 'unknown') {
        const state = await faultState(app);
        expect(state.writes).toBe(1);
        expect(state.buttons).not.toContain('放弃修改并关闭');
      } else {
        await expect(card).toHaveAttribute('title', 'two');
      }
      await setFault(app, scenario.discard ? 'before' : 'none', scenario.discard ? 2 : 1);
      await nativeClose(app);
      await expect.poll(() => app!.windows().length).toBe(0);
      await app.close();
      app = await launchManualApp('zh-CN');
      const reopened = await openManualWorkspace(app, folder);
      const restored = reopened.locator(`.timeline-annotation[data-unit-id="${id}"]`).first();
      await expect(restored).toHaveAttribute('title', expected);
      await restored.click();
      await restored.click();
      await expect(restored.locator('.timeline-annotation-input')).toHaveValue(expected);
    } finally {
      if (app) {
        // Only a failed test can leave an injected error and an unsaved scratch draft.
        await app.evaluate((main) => {
          const host = main as unknown as { BrowserWindow: { getAllWindows(): { destroy(): void }[] } };
          for (const window of host.BrowserWindow.getAllWindows()) window.destroy();
        }).catch(() => {});
        await app.close();
      }
      rmSync(folder, { recursive: true, force: true });
    }
  });
}
