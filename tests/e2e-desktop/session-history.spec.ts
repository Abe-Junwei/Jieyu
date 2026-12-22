import { interruptSave } from './fieldwork-interrupt';
import { capturePanelThemes } from './panel-theme-capture';
import { test, expect } from '@playwright/test';
import { createHash } from 'node:crypto';
import { cpSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  launch,
  historyUiEnabled,
  stubFolderDialog,
  desktopCall,
  clipLayer,
  restoreStartupSession,
} from './project-flow.fixtures';
import type { AssetSnapshot } from '../../src/db/desktop/projectAssets';
import type { readHistorySummary } from '../../src/db/desktop/historyJump';
import type { historyState } from '../../src/db/desktop/sessionHistory';

test('1d-1 input history grouping survives idle saves and native undo redo', async () => {
  const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  if (!seed) throw new Error('project fixture missing');
  const root = mkdtempSync(join(tmpdir(), 'jieyu-input-history-'));
  const folder = join(root, 'project');
  cpSync(seed, folder, { recursive: true });
  rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
  const profile = join(root, 'profile');
  let app = await launch('input-history', profile);
  try {
    const page = await app.firstWindow();
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const rejections = await page.evaluateHandle(() => {
      const reasons: string[] = [];
      window.addEventListener('unhandledrejection', (event) => {
        reasons.push(event.reason instanceof Error ? event.reason.message : String(event.reason));
      });
      return reasons;
    });
    await stubFolderDialog(app, folder);
    await page
      .locator('main')
      .getByRole('button', { name: /^(Open project…|Open folder)$/ })
      .click();
    await page.getByRole('button', { name: 'Clip', exact: true }).click();
    if (!page.url().includes('/transcription'))
      await page.getByRole('link', { name: 'Transcription', exact: true }).click();
    await expect(
      page.locator('.timeline-annotation').filter({ hasText: 'one' }).first(),
    ).toBeVisible();
    const sessionId = await page.evaluate(async () => {
      const host = (
        window as unknown as {
          jieyuDesktop: { restoreStartupProject(): Promise<{ sessionId?: string }> };
        }
      ).jieyuDesktop;
      const result = await host.restoreStartupProject();
      if (!result.sessionId) throw new Error('active session missing');
      return result.sessionId;
    });
    const { layerId } = await clipLayer(page, sessionId);
    const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
      page,
      sessionId,
      'manuscripts.list',
      {},
    );
    const manuscriptId = manuscripts.find((item) => item.title.und === 'Clip')!.id;
    const units = await desktopCall<{ id: string; text: string }[]>(page, sessionId, 'units.list', {
      layerId,
    });
    const unitId = units.find((unit) => unit.text === 'one')!.id;
    const annotation = page.locator(`.timeline-annotation[data-unit-id="${unitId}"]`).first();
    await annotation.click();
    const editor = annotation.locator('textarea,input.timeline-annotation-input').first();
    if (!(await editor.isVisible())) await annotation.getByText('one', { exact: true }).click();
    await expect(editor).toBeVisible();
    // Virtualize renderer time only: IPC, better-sqlite3 commits and UI remain real Electron.
    await page.clock.install();
    const body = async () =>
      (await desktopCall<{ text: string }>(page, sessionId, 'units.get', { id: unitId })).text;
    const draftTarget = { unitId, textLayerId: layerId };
    const readDraft = () => desktopCall(page, sessionId, 'units.readTextDraft', draftTarget);
    const state = () =>
      desktopCall<ReturnType<typeof historyState>>(page, sessionId, 'history.state', {
        scopeId: `manuscript/${manuscriptId}`,
      });
    const initial = await state();
    await editor.fill('alpha');
    await page.clock.runFor(600);
    await expect.poll(body).toBe('alpha');
    const first = await state();
    expect(first.undo).toHaveLength(initial.undo.length + 1);
    const firstFrame = first.undo.at(-1)!;
    expect(firstFrame.kind).toBe('text');
    expect(firstFrame.groupId).toBeTruthy();
    expect(firstFrame.operationIds).toHaveLength(1);
    await editor.pressSequentially('b');
    await page.clock.runFor(600);
    await expect.poll(body).toBe('alphab');
    const grouped = await state();
    expect(grouped.undo.length).toBe(first.undo.length);
    expect(grouped.undo.at(-1)!.frameId).toBe(first.undo.at(-1)!.frameId);
    expect(grouped.undo.at(-1)!.operationIds).toHaveLength(2);
    const merged = grouped.undo.at(-1)!;
    expect(merged.groupId).toBe(firstFrame.groupId);
    expect(merged.operationIds[0]).toBe(firstFrame.operationIds[0]);
    expect(new Set(merged.operationIds).size).toBe(2);
    await page.clock.runFor(1101);
    await editor.pressSequentially('c');
    await page.clock.runFor(600);
    await expect.poll(body).toBe('alphabc');
    const paused = await state();
    expect(paused.undo.length).toBe(grouped.undo.length + 1);
    expect(paused.undo.at(-1)!.groupId).not.toBe(merged.groupId);
    expect(paused.undo.at(-1)!.frameId).not.toBe(merged.frameId);
    await editor.blur();
    const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
    await page.keyboard.press(`${modifier}+z`);
    await expect.poll(body).toBe('alphab');
    await page.keyboard.press(`${modifier}+z`);
    await expect.poll(body).toBe('one');
    await page.keyboard.press(`${modifier}+Shift+z`);
    await expect.poll(body).toBe('alphab');
    await page.keyboard.press(`${modifier}+Shift+z`);
    await expect.poll(body).toBe('alphabc');
    expect((await state()).undo.at(-1)!.frameId).toBe(paused.undo.at(-1)!.frameId);
    await expect(editor).toHaveCount(0);
    await annotation.getByText('alphabc', { exact: true }).click();
    await expect(editor).toBeVisible();
    const beforeIme = await state();
    await editor.dispatchEvent('compositionstart');
    await editor.fill('你');
    await page.clock.runFor(2000);
    expect(await body()).toBe('alphabc');
    expect(await state()).toEqual(beforeIme);
    await editor.fill('你好');
    // Cross the five-second cap as well as the idle timer while the IME is still active.
    await page.clock.runFor(3200);
    expect(await body()).toBe('alphabc');
    expect(await state()).toEqual(beforeIme);
    await editor.dispatchEvent('compositionend');
    await page.clock.runFor(600);
    await expect.poll(body).toBe('你好');
    expect((await state()).undo.length).toBe(paused.undo.length + 1);
    const composed = await state();
    expect(composed.undo).toHaveLength(beforeIme.undo.length + 1);
    expect(composed.undo.slice(0, -1)).toEqual(beforeIme.undo);
    const imeFrame = composed.undo.at(-1)!;
    expect(imeFrame.kind).toBe('text');
    expect(imeFrame.groupId).toBeTruthy();
    expect(imeFrame.groupId).not.toBe(beforeIme.undo.at(-1)!.groupId);
    expect(imeFrame.operationIds).toHaveLength(1);
    expect(errors).toEqual([]);
    // Also catch stale writes if the renderer handles their rejections.
    const draftFailures = await app.evaluateHandle((electron) => {
      const failures: string[] = [];
      const ipc = (
        electron as unknown as {
          ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> };
        }
      ).ipcMain;
      const original = ipc._invokeHandlers.get('desktop:call')!;
      let release!: () => void;
      const held = new Promise<void>((resolve) => {
        release = resolve;
      });
      (globalThis as { releaseHistoryReply?: () => void }).releaseHistoryReply = release;
      ipc._invokeHandlers.set('desktop:call', async (...args) => {
        if (args[2] === 'units.putTextDraft') {
          try {
            return await original(...args);
          } catch (error) {
            failures.push(String(error));
            throw error;
          }
        }
        const value = await original(...args);
        if (args[2] === 'units.updateText' && (args[3] as { text?: string }).text === 'draft') {
          await held;
          throw new Error('synthetic lost reply after SQL commit');
        }
        return value;
      });
      return failures;
    });
    const beforeQueued = await state();
    await editor.fill('draft');
    await editor.press('Home');
    await editor.pressSequentially('A');
    await editor.press('End');
    await editor.pressSequentially('B');
    await expect.poll(body).toBe('draft');
    // The first SQL commit is visible but its IPC reply is still held.
    await expect(editor).toHaveValue('AdraftB');
    expect((await state()).undo).toHaveLength(beforeQueued.undo.length + 1);
    await expect
      .poll(() =>
        desktopCall(page, sessionId, 'units.readTextDraft', { unitId, textLayerId: layerId }),
      )
      .toMatchObject({ rawInput: 'AdraftB', baseBody: 'draft', matchesCurrent: true });
    await app.evaluate(() =>
      (globalThis as { releaseHistoryReply?: () => void }).releaseHistoryReply?.(),
    );
    await page.clock.runFor(600);
    await expect.poll(body).toBe('AdraftB');
    expect(await readDraft()).toBeNull();
    expect((await state()).undo.length).toBe(beforeQueued.undo.length + 3);
    await editor.blur();
    for (const text of ['Adraft', 'draft', '你好']) {
      await page.keyboard.press(`${modifier}+z`);
      await expect.poll(body).toBe(text);
    }
    await expect(editor).toHaveCount(0);
    await page.keyboard.press(`${modifier}+z`);
    await expect.poll(body).toBe('alphabc');
    expect((await state()).redo.at(-1)).toEqual(imeFrame);
    await page.keyboard.press(`${modifier}+Shift+z`);
    await expect.poll(body).toBe('你好');
    expect((await state()).undo.at(-1)).toEqual(imeFrame);
    // desktop-selector-data: the saved body from the preceding composition.
    await annotation.getByText('你好', { exact: true }).click();
    await expect(editor).toBeVisible();
    await expect(editor).toHaveValue('你好');
    const beforeCancel = await state();
    // Let SQLite round trips finish without racing the 500 ms idle save.
    await page.clock.pauseAt(new Date((await page.evaluate(() => Date.now())) + 1000));
    await editor.fill('cancelled before autosave');
    await expect.poll(readDraft).toMatchObject({
      rawInput: 'cancelled before autosave',
      baseBody: '你好',
      matchesCurrent: true,
    });
    await editor.press('Escape');
    await expect.poll(readDraft).toBeNull();
    await page.clock.resume();
    await page.clock.runFor(600);
    expect(await body()).toBe('你好');
    expect(await state()).toEqual(beforeCancel);
    expect(await readDraft()).toBeNull();
    await expect(editor).toHaveCount(0);

    // Start a new history branch after undo. The cancelled draft must not reappear.
    await page.keyboard.press(`${modifier}+z`);
    await expect.poll(body).toBe('alphabc');
    await annotation.getByText('alphabc', { exact: true }).click();
    await expect(editor).toHaveValue('alphabc');
    await editor.fill('after undo');
    await page.clock.runFor(600);
    await expect.poll(body).toBe('after undo');
    await editor.blur();
    expect((await state()).redo).toEqual([]);
    expect(await readDraft()).toBeNull();
    expect(await rejections.jsonValue()).toEqual([]);
    expect(await draftFailures.jsonValue()).toEqual([]);
    expect(errors).toEqual([]);

    await app.close();
    app = await launch('input-history-reopen', profile);
    const reopened = await app.firstWindow();
    reopened.on('pageerror', (error) => errors.push(error.message));
    const next = await restoreStartupSession(reopened);
    expect(await desktopCall(reopened, next, 'units.get', { id: unitId })).toMatchObject({
      text: 'after undo',
    });
    expect(await desktopCall(reopened, next, 'units.readTextDraft', draftTarget)).toBeNull();
    expect(errors).toEqual([]);
  } finally {
    if (app.windows().length)
      await app.evaluate((electron) => {
        (globalThis as { releaseHistoryReply?: () => void }).releaseHistoryReply?.();
        const host = electron as unknown as {
          BrowserWindow: { getAllWindows: () => { destroy: () => void }[] };
        };
        for (const window of host.BrowserWindow.getAllWindows()) window.destroy();
      });
    await app.close().catch(() => {});
    rmSync(root, { recursive: true, force: true });
  }
});

interface HistoryMenuHost {
  BrowserWindow: { getAllWindows(): unknown[] };
  Menu: {
    getApplicationMenu(): {
      getMenuItemById(
        id: string,
      ): { accelerator: string; click(item: unknown, win: unknown, event: unknown): void } | null;
    } | null;
  };
}

test('1d-5 writer IPC jumps both directions and retains history after a message', async () => {
  const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  if (!seed) throw new Error('project fixture missing');
  const root = mkdtempSync(join(tmpdir(), 'jieyu-jump-'));
  const folder = join(root, 'project');
  cpSync(seed, folder, { recursive: true });
  rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
  const mediaHash = () =>
    createHash('sha256')
      .update(readFileSync(join(folder, 'clip.wav')))
      .digest('hex');
  const originalHash = mediaHash();
  const profile = join(root, 'profile');
  let app = await launch('jump-history', profile);
  try {
    const page = await app.firstWindow();
    await stubFolderDialog(app, folder);
    await page
      .locator('main')
      .getByRole('button', { name: /^(Open project…|Open folder)$/ })
      .click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const entry = page.getByRole('button', { name: /^Operation history/ });
    page.setDefaultTimeout(6000);
    const panel = page.getByRole('dialog', { name: 'Operation history' });
    const enabled = historyUiEnabled;
    if (enabled) {
      await expect(
        page.locator('.dashboard-header').getByRole('button', { name: /^Operation history/ }),
      ).toBeInViewport();
      await entry.click({ timeout: 5000 });
      await expect(panel.getByRole('combobox')).toContainText('Project');
      const closeEmptyHistory = async () => {
        // Escape belongs to the modal only once focus has entered it.
        await expect(panel.getByRole('combobox')).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(panel).toHaveCount(0);
        await expect(entry).toBeFocused({ timeout: 3000 });
      };
      await closeEmptyHistory();
      expect(
        await app.evaluate((main) => {
          const { Menu, BrowserWindow } = main as unknown as HistoryMenuHost;
          const item = Menu.getApplicationMenu()?.getMenuItemById('operation-history');
          if (!item) return null;
          item.click(item, BrowserWindow.getAllWindows()[0], {});
          return item.accelerator;
        }),
      ).toBe('CommandOrControl+Alt+Z');
      await expect(panel).toBeVisible();
      await closeEmptyHistory();
    } else {
      await expect(entry).toHaveCount(0);
      expect(
        await app.evaluate(
          (main) =>
            !!(main as unknown as HistoryMenuHost).Menu.getApplicationMenu()?.getMenuItemById(
              'operation-history',
            ),
        ),
      ).toBe(false);
    }
    const sessionId = await restoreStartupSession(page);
    if (enabled) {
      await page.getByRole('button', { name: 'New transcript', exact: true }).click();
      const form = page.getByRole('dialog', { name: 'New transcript', exact: true });
      await form.getByLabel('Transcript name (required)', { exact: true }).fill('Field notes');
      await form.getByRole('radio', { name: 'No recording', exact: true }).check();
      await form.getByRole('button', { name: 'Create transcript', exact: true }).click();
      await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
      await expect(
        page
          .getByTestId('desktop-playback-bar')
          .getByRole('button', { name: /^Operation history/ }),
      ).toBeInViewport();
      await entry.click();
      await panel.getByRole('button', { name: /Start of available history/ }).click();
      const created = panel.getByRole('button', { name: /Create manuscript.*Can redo/ });
      await expect(created).toBeVisible({ timeout: 5000 });
      const titles = async () =>
        (
          await desktopCall<{ title: Record<string, string> }[]>(
            page,
            sessionId,
            'manuscripts.list',
            {},
          )
        ).map((m) => m.title.und);
      expect(await titles()).not.toContain('Field notes');
      await created.click();
      await expect(panel.locator('[aria-current="step"]')).toContainText('Create manuscript', {
        timeout: 5000,
      });
      expect(await titles()).toContain('Field notes');
      await panel.getByRole('button', { name: /Edit layers.*Can redo/ }).click();
      await expect(panel.locator('[aria-current="step"]')).toContainText('Edit layers', {
        timeout: 5000,
      });
      await page.keyboard.press('Escape');
      await expect(
        page.getByRole('button', { name: 'Add first paragraph', exact: true }),
      ).toBeVisible({ timeout: 5000 });
      await page.getByRole('link', { name: 'Project', exact: true }).click();
    }
    const call = <T = unknown>(method: string, args: unknown) =>
      desktopCall<T>(page, sessionId, method, args);
    const manuscripts = await call<{ id: string; title: Record<string, string> }[]>(
      'manuscripts.list',
      {},
    );
    const clipId = manuscripts.find((m) => m.title.und === 'Clip')!.id;
    const scopeId = 'manuscript/' + clipId;
    const manuscriptId = enabled
      ? manuscripts.find((m) => m.title.und === 'Field notes')!.id
      : clipId;
    const layers = await call<unknown[]>('layers.list', { manuscriptId });
    expect(layers.length).toBeGreaterThan(0);
    const languages = await call('catalog.listLanguages', {});
    const { layerId } = await clipLayer(page, sessionId);
    const units = await call<{ id: string; skipProcessing: boolean }[]>('units.list', { layerId });
    const selected = units.slice(0, 2);
    expect(selected).toHaveLength(2);
    const flags = () =>
      Promise.all(
        selected.map(
          async ({ id }) =>
            (await call<{ skipProcessing: boolean }>('units.get', { id })).skipProcessing,
        ),
      );
    const original = await flags();
    for (const { id, skipProcessing } of selected)
      await call('units.setSkipProcessing', {
        unitId: id,
        skip: !skipProcessing,
        operationId: 'skip-' + id,
      });
    const read = () =>
      call<ReturnType<typeof readHistorySummary>>('history.readSummary', { scopeId });
    const before = await read();
    const { id: conversationId } = await call<{ id: string }>('conversations.create', {
      title: 'Test',
    });
    await call('messages.append', { conversationId, role: 'user', body: 'hello' });
    expect(await read()).toEqual(before);
    const jump = async (target: unknown, operationId: string) => {
      const { epoch, revisions } = await read();
      return call('history.jump', { scopeId, epoch, revisions, target, operationId });
    };
    expect(await jump({ kind: 'initial' }, 'back')).toMatchObject({ moved: 2 });
    expect(await flags()).toEqual(original);
    expect(await jump({ kind: 'after', frameId: before.current }, 'forward')).toMatchObject({
      moved: 2,
    });
    expect(await flags()).toEqual(original.map((value) => !value));

    // Restore the real transcript before testing text visibility in the workspace.
    expect(await jump({ kind: 'initial' }, 'restore-visible')).toMatchObject({ moved: 2 });
    expect(await flags()).toEqual(original);
    const assets = await call<AssetSnapshot['asset'][]>('assets.list', {});
    const clip = assets.find((asset) => asset.display_name === 'clip.wav')!;
    const linked = await call<AssetSnapshot>('assets.link', {
      assetId: clip.id,
      assetExpectedRevision: clip.metadata_revision,
      operationId: 'link-clip',
      target: { kind: 'manuscript', id: scopeId.slice('manuscript/'.length) },
    });
    const projectScope = 'project/' + (await call<{ id: string }>('project.get', {})).id;
    const project = () =>
      call<ReturnType<typeof readHistorySummary>>('history.readSummary', { scopeId: projectScope });
    const prior = (await project()).current;
    await call('assets.patch', {
      assetId: clip.id,
      assetExpectedRevision: linked.asset.metadata_revision,
      assetExpectedGeneration: linked.asset.lifecycle_generation,
      operationId: 'rename-clip',
      patch: { displayName: 'Shared clip' },
    });
    await call('units.updateText', {
      unitId: selected[0]!.id,
      text: 'Later',
      operationId: 'later',
    });
    const snapshot = await project();
    expect(
      await call('history.jump', {
        scopeId: projectScope,
        epoch: snapshot.epoch,
        revisions: snapshot.revisions,
        target: { kind: 'after', frameId: prior },
        operationId: 'blocked',
      }),
    ).toMatchObject({
      status: 'blocked',
      reason: 'shared',
      scopeId,
      frameId: snapshot.current,
      safeSteps: 0,
      safeTarget: null,
    });
    expect(await project()).toEqual(snapshot);
    expect(await call('assets.get', { assetId: clip.id })).toMatchObject({
      asset: { display_name: 'Shared clip' },
    });
    expect(await call('units.get', { id: selected[0]!.id })).toMatchObject({ text: 'Later' });
    if (enabled) {
      await entry.click({ timeout: 5000 });
      await panel
        .getByRole('button', { name: /Start of available history/ })
        .click({ timeout: 5000 });
      await capturePanelThemes(panel, 'history-confirm');
      await panel.getByRole('button', { name: 'Cancel' }).click({ timeout: 5000 });
      expect(await project()).toEqual(snapshot);
      await panel
        .getByRole('button', { name: /Start of available history/ })
        .click({ timeout: 5000 });
      await panel.getByRole('button', { name: /^Undo / }).click({ timeout: 5000 });
      await panel.getByRole('button', { name: 'View related history' }).click({ timeout: 5000 });
      await expect(panel.getByRole('combobox')).toHaveValue(scopeId);
      await page.keyboard.press('Escape');
      const clipRow = page.getByRole('button', { name: 'Clip', exact: true });
      const home = page.locator('.dashboard-header .history-tools');
      const homeUndo = home.getByRole('button', { name: /^Undo/ });
      await clipRow.focus();
      await expect(homeUndo).toBeEnabled();
      await page.locator('.dashboard-header h1').click();
      await expect(homeUndo).toBeDisabled();
      await clipRow.focus();
      await homeUndo.click();
      await expect(home.getByRole('button', { name: /^Redo/ })).toBeEnabled();
      expect(await call('units.get', { id: selected[0]!.id })).not.toMatchObject({ text: 'Later' });
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+Shift+z');
      await expect
        .poll(() => call('units.get', { id: selected[0]!.id }))
        .toMatchObject({ text: 'Later' });
      expect((await project()).current).toBe(snapshot.current);
      await clipRow.click({ timeout: 5000 });
      await expect(
        page
          .getByTestId('desktop-playback-bar')
          .getByRole('button', { name: /^Operation history/ }),
      ).toBeInViewport();
      const bar = page.getByTestId('desktop-playback-bar');
      const tools = bar.locator('.history-tools');
      await expect(
        page.getByTestId('desktop-transcription-status').locator('.history-tools'),
      ).toHaveCount(0);
      const undo = tools.getByRole('button', { name: /^Undo/ });
      const redo = tools.getByRole('button', { name: /^Redo/ });
      await expect(undo).toBeEnabled();
      await expect(redo).toBeDisabled();
      await capturePanelThemes(tools, 'history-tx-tools');
      await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1620, 900));
      await page.mouse.move(2, 2);
      await expect(undo).toBeInViewport({ ratio: 1 });
      await capturePanelThemes(bar, 'history-tx-bar');
      await interruptSave(app, 'after', 'units.undo');
      await undo.click();
      const check = page.getByRole('button', { name: 'Check result' });
      await expect(check).toBeVisible();
      await capturePanelThemes(panel, 'history-tx-receipt');
      const once = await call('history.state', { scopeId });
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
      await check.click();
      await expect(redo).toBeEnabled();
      expect(await call('history.state', { scopeId })).toEqual(once);
      expect(await call('units.get', { id: selected[0]!.id })).not.toMatchObject({ text: 'Later' });
      await redo.click();
      await expect(redo).toBeDisabled();
      await expect
        .poll(() => call('units.get', { id: selected[0]!.id }))
        .toMatchObject({ text: 'Later' });
      await entry.click({ timeout: 5000 });
      await expect(panel.getByRole('combobox')).toHaveValue(scopeId);
      const current = panel.locator('[aria-current="step"]');
      await expect(current).toContainText('Edit text');
      await capturePanelThemes(panel, 'operation-history');
      await current.press('ArrowDown');
      await expect(panel.locator('.desktop-history-hint')).toHaveText('Undo 1 step');
      await page.keyboard.press('Enter');
      await expect(current).toContainText('Rename material · Shared clip');
      expect(await call('units.get', { id: selected[0]!.id })).not.toMatchObject({ text: 'Later' });
      const redoRow = panel.getByRole('button', { name: /Edit text.*Can redo/ });
      await redoRow.hover();
      await expect(panel.locator('.desktop-history-hint')).toHaveText('Redo 1 step');
      await capturePanelThemes(panel, 'history-redo');
      await redoRow.click({ timeout: 5000 });
      await expect(current).toContainText('Edit text');
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      for (const close of ['Escape', 'button']) {
        if (close === 'button') await entry.click();
        await expect(panel.getByRole('combobox')).toHaveValue(scopeId);
        const exit = await page.evaluateHandle(() => {
          const values: string[] = [];
          const observer = new MutationObserver(() => {
            const select = document.querySelector<HTMLSelectElement>(
              '[data-motion-exit] .desktop-history-scope select',
            );
            if (select) values.push(select.value);
          });
          observer.observe(document.body, { childList: true });
          return () => {
            observer.disconnect();
            return [...new Set(values)];
          };
        });
        if (close === 'Escape') await page.keyboard.press('Escape');
        else await panel.locator('[data-dialog-close]').click();
        await expect(panel).toHaveCount(0);
        expect(await exit.evaluate((read) => read())).toEqual([scopeId]);
        await exit.dispose();
        await expect(entry).toBeFocused();
      }
      await expect
        .poll(() => entry.evaluate((el) => el === document.activeElement), { timeout: 3000 })
        .toBe(true);
      expect(await call('units.get', { id: selected[0]!.id })).toMatchObject({ text: 'Later' });
      await expect(
        page.locator('.timeline-annotation').filter({ hasText: 'Later' }).first(),
      ).toBeVisible({ timeout: 5000 });
      const card = page.locator(`.timeline-annotation[data-unit-id="${selected[0]!.id}"]`).first();
      await card.click();
      const editor = card.locator('textarea,input.timeline-annotation-input').first();
      if (!(await editor.isVisible())) await card.getByText('Later', { exact: true }).click();
      await editor.fill('After redo');
      await editor.press('Enter');
      await expect
        .poll(() => call('units.get', { id: selected[0]!.id }), { timeout: 5000 })
        .toMatchObject({ text: 'After redo' });

      // An odd number of toggles makes the two ends distinguishable on readback.
      const unitId = selected[1]!.id;
      const previousRows = (await read()).rows.length;
      for (let i = 0; i < 101; i++) {
        await call('units.setSkipProcessing', {
          unitId,
          skip: i % 2 === 0 ? !original[1] : original[1],
          operationId: 'toggle-' + i,
        });
      }
      await entry.click();
      await expect(panel.locator('.desktop-history-row')).toHaveCount(previousRows + 101 + 1);
      await expect(current).toBeInViewport();
      await current.press('End');
      const start = panel.getByRole('button', { name: /Start of available history/ });
      await expect(start).toBeFocused();
      await expect(start).toBeInViewport();
      await page.keyboard.press('Home');
      await expect(current).toBeFocused();
      await expect(current).toBeInViewport();
      expect((await flags())[1]).toBe(!original[1]);
      await panel
        .getByRole('button', { name: /Edit text/ })
        .first()
        .click();
      await expect(current).toContainText('Edit text');
      expect(await flags()).toEqual(original);
      await page.keyboard.press('Escape');
    }
    await app.close();
    app = await launch('jump-history-reopen', profile);
    const reopened = await app.firstWindow();
    const next = await restoreStartupSession(reopened);
    const readBack = (method: string, args: unknown) => desktopCall(reopened, next, method, args);
    expect(await readBack('layers.list', { manuscriptId })).toEqual(layers);
    expect(await readBack('catalog.listLanguages', {})).toEqual(languages);
    expect(await readBack('units.get', { id: selected[0]!.id })).toMatchObject({
      text: enabled ? 'After redo' : 'Later',
    });
    expect(await readBack('assets.get', { assetId: clip.id })).toMatchObject({
      asset: { display_name: 'Shared clip' },
    });
    for (const id of [scopeId, projectScope])
      expect(await readBack('history.readSummary', { scopeId: id })).toMatchObject({
        rows: [],
        current: null,
      });
    expect(mediaHash()).toBe(originalHash);
  } finally {
    await app.close().catch(() => {});
    rmSync(root, { recursive: true, force: true });
  }
});
