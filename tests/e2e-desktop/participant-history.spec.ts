import { participantsEnabled } from './fieldwork-flags';
import { expect, test, type ElectronApplication, type Locator } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { ParticipantDetail } from '../../src/db/desktop/participantTypes';
import { interruptSave, type IpcHost } from './fieldwork-interrupt';
import { capturePanelThemes } from './panel-theme-capture';
import { setFontScale } from './participant-layout';
import {
  clipLayer,
  desktopCall,
  historyUiEnabled,
  launch,
  restoreStartupSession,
  stubFolderDialog,
} from './project-flow.fixtures';

// Hold only the readback after a real jump. A fast local read otherwise hides the loading frame.
async function holdReadback(app: ElectronApplication) {
  await app.evaluate((main) => {
    const calls = (main as unknown as IpcHost).ipcMain._invokeHandlers;
    const handler = calls.get('desktop:call')!;
    const gate = new Promise<boolean>((release) => {
      (globalThis as { releaseHistory?: (fail: boolean) => void }).releaseHistory = release;
    });
    calls.set('desktop:call', async (...args) => {
      if (args[2] === 'history.readSummary') {
        calls.set('desktop:call', handler);
        if (await gate) throw Error('Readback unavailable');
      }
      return handler(...args);
    });
  });
  return (fail = false) =>
    app.evaluate(
      (_main, failed) =>
        (globalThis as { releaseHistory?: (fail: boolean) => void }).releaseHistory!(failed),
      fail,
    );
}

function positions(panel: Locator) {
  return panel.evaluate((el) => {
    const box = (node: Element) => {
      const { x, y, width, height } = node.getBoundingClientRect();
      return { x, y, width, height };
    };
    const list = el.querySelector('.desktop-history-list')!;
    return {
      panel: box(el),
      title: box(el.querySelector('h2')!),
      scope: box(el.querySelector('select')!),
      list: box(list),
      rows: Array.from(list.querySelectorAll('.desktop-history-row'), (row) => ({
        ...box(row),
        y: box(row).y + list.scrollTop,
      })),
      hint: box(el.querySelector('.desktop-history-hint')!),
    };
  });
}

if (historyUiEnabled && participantsEnabled)
  for (const locale of ['zh-CN', 'en-US'] as const)
    test(`participant profiles operation history ${locale}`, async () => {
      const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
      if (!seed) throw Error('missing fixture');
      const root = mkdtempSync(join(tmpdir(), 'jieyu-history-'));
      const project = join(root, 'project');
      const profile = join(root, 'profile');
      cpSync(seed, project, { recursive: true });
      rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
      const start = () => launch('participant-history', profile, undefined, undefined, locale);
      let app = await start();
      try {
        const page = await app.firstWindow();
        await page.setViewportSize({ width: 1440, height: 900 });
        await stubFolderDialog(app, project);
        await page
          .locator('main')
          .getByRole('button', {
            name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/,
          })
          .click();
        const entry = page.getByRole('button', { name: /^(Operation history|操作历史)/ });
        await expect(entry).toBeVisible();
        const session = await restoreStartupSession(page);
        const call = <T>(method: string, args: unknown) =>
          desktopCall<T>(page, session, method, args);
        const detail = (id: string | null) =>
          call<ParticipantDetail>('participants.detail', { id });
        const blank = await detail(null);
        const alias = locale === 'zh-CN' ? '山鹰' : 'Eagle';
        const { id } = await call<{ id: string }>('participants.save', {
          id: null,
          action: 'save',
          basis: blank.basis,
          operationId: randomUUID(),
          data: {
            ...blank.data,
            fields: {
              code: 'P003',
              name: 'PrivateName',
              pseudonym: alias,
              consentStatus: 'withdrawn',
            },
          },
        });
        const first = await detail(id);
        await call('participants.save', {
          id,
          action: 'save',
          basis: first.basis,
          operationId: randomUUID(),
          data: {
            ...first.data,
            projectRoles: ['translator'],
            fields: {
              ...first.data.fields,
              phone: 'PrivatePhone',
              consentStatus: 'granted',
              consentNote: 'PrivateConsent',
              notes: { en: 'PrivateNote' },
            },
          },
        });
        const second = await detail(id);
        const panel = page.getByRole('dialog', { name: /^(Operation history|操作历史)$/ });
        const scope = panel.getByRole('combobox');
        const rows = panel.locator('.desktop-history-row');
        const current = panel.locator('[aria-current="step"]');
        const capture = (name: string) => capturePanelThemes(panel, 'history-' + name);
        const privacy = async () => {
          expect(await panel.evaluate((el) => el.outerHTML)).not.toContain('Private');
          const summary = await call('history.readSummary', { scopeId: await scope.inputValue() });
          expect(JSON.stringify(summary)).not.toContain('Private');
          return summary;
        };
        await entry.click();
        await expect(rows).toHaveCount(3);
        await expect(current).toBeFocused();
        expect(await current.textContent()).toContain(alias);
        await expect(current).toContainText('P003');
        await expect(current).toContainText(/项目角色|project roles/i);
        await expect(current).toContainText(/基本信息|basic information/i);
        const projectScope = await scope.inputValue();
        const original = await privacy();
        await expect.poll(async () => (await positions(panel)).panel.width).toBe(536);
        const wide = await positions(panel);
        await capture('profile');
        await current.press('Enter');
        await current.press('ArrowDown');
        await expect(rows.nth(1)).toBeFocused();
        expect(await privacy()).toEqual(original);
        await capture('focus');
        const release = await holdReadback(app);
        try {
          await page.keyboard.press('Enter');
          await expect(scope).toBeDisabled();
          await expect(panel.getByRole('button', { name: /^(Close|关闭)$/ })).toBeDisabled();
          await page.keyboard.press('Escape');
          await expect(panel).not.toContainText(alias);
          await capture('updating');
          expect(await positions(panel)).toEqual(wide);
        } finally {
          await release();
        }
        await expect(rows.nth(1)).toHaveAttribute('aria-current', 'step');
        await expect(rows.nth(0)).toContainText(/可重做|Can redo/);
        expect(await positions(panel)).toEqual(wide);
        expect((await detail(id)).data).toEqual(first.data);
        await expect(current).toContainText('P003');
        await expect(panel).not.toContainText(alias);
        expect(JSON.stringify(await privacy())).not.toContain(alias);
        await capture('profile-undo');
        await current.press('ArrowUp');
        await page.keyboard.press('Space');
        await expect(rows.nth(0)).toHaveAttribute('aria-current', 'step');
        expect((await detail(id)).data).toEqual(second.data);
        expect(await positions(panel)).toEqual(wide);
        await expect(current).toContainText(alias);
        await capture('profile-redo');
        await page.keyboard.press('Escape');
        await expect(entry).toBeFocused();

        // Reopen with no live profile. A redo must not need any private snapshot for sizing.
        await entry.click();
        await rows.last().click();
        await expect(rows.last()).toHaveAttribute('aria-current', 'step');
        await page.keyboard.press('Escape');
        await entry.click();
        await expect(rows.last()).toHaveAttribute('aria-current', 'step');
        await expect.poll(async () => (await positions(panel)).panel.width).toBe(536);
        await expect(panel).not.toContainText('P003');
        await expect(panel).not.toContainText(alias);
        const absent = await positions(panel);
        await capture('absent');
        await rows.nth(1).click();
        await expect(rows.nth(1)).toHaveAttribute('aria-current', 'step');
        await expect(current).toContainText('P003');
        await expect(panel).not.toContainText(alias);
        expect(await positions(panel)).toEqual(absent);
        await capture('restored');
        await rows.first().click();
        await expect(rows.first()).toHaveAttribute('aria-current', 'step');
        await expect(current).toContainText(alias);
        expect(await positions(panel)).toEqual(absent);
        await privacy();
        await page.keyboard.press('Escape');

        const { layerId } = await clipLayer(page, session);
        type Unit = { id: string; speakerId: string | null; startMs: number };
        const units = async () =>
          (await call<Unit[]>('units.list', { layerId })).sort((a, b) => a.startMs - b.startMs);
        const unitIds = (await units()).map((row) => row.id);
        expect(unitIds).toHaveLength(2);
        await call('speakers.assign', { unitIds, speakerId: id });
        await call('speakers.clear', { unitIds: [unitIds[0]] });
        const assigned = async () => (await units()).map((row) => row.speakerId);
        expect(await assigned()).toEqual([null, id]);
        await setFontScale(page, 140);
        await page.setViewportSize({ width: 800, height: 600 });
        await entry.click();
        await scope.selectOption({
          label: locale === 'zh-CN' ? '文稿 · Clip' : 'Manuscript · Clip',
        });
        await expect(current).toContainText(/清除说话人|Clear speaker/);
        const manuscriptScope = await scope.inputValue();
        await expect(rows.nth(1)).toContainText(/指派说话人|Assign speaker/);
        await expect(rows.nth(1)).toContainText(alias);
        await expect(rows.nth(1)).toContainText('P003');
        await expect(rows.nth(1)).toContainText(/第 1和2 段|Segments 1 and 2/);
        await privacy();
        await expect.poll(async () => (await positions(panel)).panel.width).toBe(416);
        await expect.poll(async () => (await positions(panel)).panel.width).toBe(416);
        const narrow = await positions(panel);
        expect(narrow.panel.height).toBeLessThanOrEqual(510);
        await capture('clear');
        await current.press('ArrowDown');
        await expect(rows.nth(1)).toBeFocused();
        await interruptSave(app, 'after', 'history.jump');
        await page.keyboard.press('Enter');
        const check = panel.getByRole('button', { name: /^(核实结果|Check result)$/ });
        await expect(check).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(scope).toBeDisabled();
        await expect(check).toBeInViewport();
        await expect(panel).not.toContainText(alias);
        await expect(panel).toContainText(/上次位置|Last known/);
        const committed = await privacy();
        expect(await assigned()).toEqual([id, id]);
        await capture('unknown');
        const failReadback = await holdReadback(app);
        await check.click();
        await failReadback(true);
        const reload = panel.getByRole('button', { name: /^(重新读取|Reload)$/ });
        await expect(reload).toBeFocused();
        await expect(panel).toContainText(/操作已提交|Applied, but/);
        await expect(panel).not.toContainText(alias);
        expect(await privacy()).toEqual(committed);
        await capture('reload');
        await reload.click();
        await expect(rows.nth(1)).toHaveAttribute('aria-current', 'step');
        expect(await privacy()).toEqual(committed);
        expect(await positions(panel)).toEqual(narrow);
        await capture('assigned');
        await rows.first().click();
        await expect(rows.first()).toHaveAttribute('aria-current', 'step');
        expect(await assigned()).toEqual([null, id]);
        expect(await positions(panel)).toEqual(narrow);
        await page.keyboard.press('Escape');

        for (let n = 0; n < 10; n++) {
          await call('units.setSkipProcessing', {
            unitId: unitIds[1],
            skip: n % 2 === 0,
            operationId: randomUUID(),
          });
        }
        await entry.click();
        await scope.selectOption(manuscriptScope);
        await expect(rows).toHaveCount(13);
        await expect.poll(async () => (await positions(panel)).panel.width).toBe(416);
        const tall = await positions(panel);
        expect(tall.panel.height).toBeLessThanOrEqual(510);
        await current.press('End');
        await expect(rows.last()).toBeFocused();
        await expect(rows.last()).toBeInViewport();
        await page.keyboard.press('Home');
        await expect(current).toBeInViewport();
        await capture('long');
        await current.press('ArrowDown');
        await page.keyboard.press('Enter');
        await expect(rows.nth(1)).toHaveAttribute('aria-current', 'step');
        expect(await positions(panel)).toEqual(tall);
        await rows.first().click();
        await expect(rows.first()).toHaveAttribute('aria-current', 'step');
        expect(await positions(panel)).toEqual(tall);
        await page.keyboard.press('Escape');
        await expect(entry).toBeFocused();

        await app.close();
        app = await start();
        const reopened = await app.firstWindow();
        const next = await restoreStartupSession(reopened);
        const read = <T>(method: string, args: unknown) =>
          desktopCall<T>(reopened, next, method, args);
        expect((await read<ParticipantDetail>('participants.detail', { id })).data).toEqual(
          second.data,
        );
        expect(await read('units.get', { id: unitIds[0] })).toMatchObject({ speakerId: null });
        expect(await read('units.get', { id: unitIds[1] })).toMatchObject({ speakerId: id });
        for (const scopeId of [projectScope, manuscriptScope])
          expect(await read('history.readSummary', { scopeId })).toMatchObject({
            rows: [],
            current: null,
          });
      } finally {
        await app.close().catch(() => {});
        rmSync(root, { force: true, recursive: true });
      }
    });
