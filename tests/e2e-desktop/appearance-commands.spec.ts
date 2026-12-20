import { keys, confirmEdit } from './appearance-commands.fixtures';
import { expect, test, type Page } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launch, stubFolderDialog } from './project-flow.fixtures';

const workflows: Record<string, (page: Page, k: ReturnType<typeof keys>) => Promise<void>> = {
  split: async (page, keyboard) => {
    const { timeline, open, press, inspect, close } = keyboard;
    await timeline();
    await page
      .locator('audio')
      .first()
      .evaluate((e: HTMLAudioElement) => {
        e.muted = true;
      });
    const play = page.locator('.desktop-tx-play');
    await open(play);
    await expect
      .poll(
        () =>
          page
            .locator('audio')
            .first()
            .evaluate((el: HTMLAudioElement) => el.currentTime),
        { intervals: [25], timeout: 3000 },
      )
      .toBeGreaterThan(0.14);
    await press('Enter');
    await press('ControlOrMeta+Shift+s');
    await inspect('split');
    await close();
    await confirmEdit(page, keyboard, 'split');
  },
  edge: async (page, { timeline, open, press, shot }) => {
    await timeline();
    await press('ControlOrMeta+f');
    await open(page.locator('[data-section=segments] button').filter({ hasText: 'one' }).first());
    const start = page.getByTestId('desktop-edge-status').locator('input').first();
    await expect(start).toBeVisible();
    const before = await start.inputValue();
    await press('e');
    await press('ArrowRight');
    await expect(start).not.toHaveValue(before, { timeout: 2000 });
    const fine = await start.inputValue();
    await press('Shift+ArrowRight');
    await expect(start).not.toHaveValue(fine, { timeout: 2000 });
    await shot('edge');
    await press('Shift+ArrowLeft');
    await expect(start).toHaveValue(fine, { timeout: 2000 });
    await press('ArrowLeft');
    await expect(start).toHaveValue(before, { timeout: 2000 });
  },
  project: async (page, { open, inspect, close, clip, menu, item }) => {
    for (const [name, label] of [
      ['manuscript', '新建文稿'],
      ['project', '新建项目'],
      ['history', '操作历史'],
    ] as const) {
      await open(page.getByRole('button', { name: new RegExp('^' + label) }).first());
      await inspect(name);
      await close();
    }
    for (const [name, label] of [
      ['details', /^转写稿信息/],
      ['attachments', /^附件/],
      ['recycle', /^移入回收站/],
    ] as const) {
      await menu(clip);
      await item(label);
      await inspect(name);
      await close();
      await expect(clip).toBeVisible();
    }
  },
  timeline: async (page, { timeline, open, press, shot, go, inspect, close }) => {
    await timeline();
    await press('ControlOrMeta+f');
    const search = page.getByRole('searchbox');
    await expect(search).toBeFocused();
    for (const sel of ['layers', 'funnel']) {
      const trigger = page.locator('.desktop-tx-segment__' + sel);
      await open(trigger);
      await expect(page.locator('.desktop-tx-segment__menu')).toBeVisible();
      await shot(sel);
      await press('Escape');
      await expect(trigger).toBeFocused();
    }
    await press('ControlOrMeta+f');
    await page.keyboard.type('one');
    const result = page
      .locator('[data-section=segments] button')
      .filter({ hasText: 'one' })
      .first();
    await open(result);
    await expect(result).toHaveAttribute('aria-current', 'true');
    await shot('locate');
    await go(page.locator('.desktop-tx-layer-label').first());
    await press('Shift+F10');
    await inspect('layer');
    await close();
    await open(page.locator('.desktop-history-trigger'));
    await inspect('edit-history');
    await close();
  },
  edit: async (page, { paired, press, shot, go, inspect, close }) => {
    const cell = await paired();
    await press('F2');
    const editor = page.locator('textarea:focus');
    await expect(editor).toHaveValue('one', { timeout: 3000 });
    await press('ControlOrMeta+a');
    await page.keyboard.type('draft');
    await press('Escape');
    await expect(cell).toHaveText('one');
    await expect(cell).toBeFocused();
    await shot('cancel-edit');
    await press('Enter');
    await expect(editor).toHaveValue('one');
    await press('ControlOrMeta+a');
    await page.keyboard.type('revised');
    await shot('edit');
    await press('Enter');
    await expect(cell).toHaveText('revised');
    await expect(cell).toBeFocused();
    await shot('saved');
    await press('Shift+Tab');
    await press('Tab');
    await expect(cell).toBeFocused();
    await expect(cell).toHaveCSS('outline-style', 'solid');
    await shot('return');
    await press('ControlOrMeta+z');
    await expect(cell).toHaveText('one', { timeout: 4000 });
    await press('ControlOrMeta+Shift+z');
    await expect(cell).toHaveText('revised', { timeout: 4000 });
    await shot('redo');
    await go(cell);
    await press('Delete');
    await inspect('delete');
    await close();
    await expect(cell).toHaveText('revised');
  },
  menu: async (page, { paired, menu, shot, item, inspect, close, dialog, open, go, press }) => {
    const cell = await paired();
    await menu(cell);
    await shot('context');
    await item(/^添加备注/);
    await inspect('note');
    await go(dialog.getByRole('textbox', { name: /Content|内容/ }));
    await page.keyboard.type('keyboard note');
    await open(dialog.getByRole('button', { name: /^(Save note|保存备注)$/ }));
    await expect(dialog.getByText('keyboard note', { exact: true })).toBeVisible({ timeout: 3000 });
    await open(dialog.getByRole('button', { name: /^(Note actions|备注操作)$/ }));
    const editNote = page.getByRole('menuitem', { name: /^(Edit note|编辑备注)$/ });
    await expect(editNote).toBeFocused({ timeout: 1800 });
    await press('End');
    await expect(page.getByRole('menuitem', { name: /^(Delete|删除)$/ })).toBeFocused({
      timeout: 1800,
    });
    await press('Home');
    await expect(editNote).toBeFocused();
    await shot('note-actions');
    await press('Escape');
    await close();
  },
  merge: async (page, keyboard) => {
    const { timeline, press, inspect, close, open } = keyboard;
    await timeline();
    await press('ControlOrMeta+f');
    await open(page.locator('[data-section=segments] button').filter({ hasText: 'one' }).first());
    await press('ControlOrMeta+m');
    await inspect('merge');
    await close();
    await confirmEdit(page, keyboard, 'merge');
  },
  layer: async (page, { timeline, go, press, open, dialog, inspect, close, shot }) => {
    await timeline();
    const label = page.locator('.desktop-tx-layer-label').first();
    for (const name of ['样式', '新建层', '层']) {
      await go(label);
      await press('Shift+F10');
      const trigger = dialog.getByRole('button', { name, exact: true });
      await go(trigger, 'ArrowDown');
      await press('ArrowRight');
      await expect(trigger).toHaveAttribute('aria-expanded', 'true', { timeout: 2000 });
      await shot('layer-' + name);
      if (name === '层') {
        await open(
          page.getByRole('menuitem', { name: /^(Layer properties|层属性)$/ }),
          'ArrowDown',
        );
        await inspect('properties');
        await close();
      } else {
        await press('Escape');
        await press('Escape');
        await expect(dialog).toHaveCount(0, { timeout: 1800 });
      }
    }
  },
  center: async (page, { open, shot }) => {
    for (const label of ['备份中心', '回收站']) {
      await open(page.getByRole('button', { name: label, exact: true }));
      await expect(page.getByRole('heading', { name: label, exact: true }).first()).toBeVisible({
        timeout: 2500,
      });
      await shot(label);
      await open(page.locator('.app-left-rail-primary a').first());
      await expect(page.locator('.dashboard-item').first()).toBeVisible();
    }
  },
  cancel: async (page, { go, clip, menu, item, open, press, dialog, shot, inspect, close }) => {
    await menu(clip);
    await item(/^转写稿信息/);
    const notes = page.locator('#metadata-description');
    await go(notes);
    await page.keyboard.type('draft');
    await open(dialog.getByRole('button', { name: /^(View source material|查看来源资料)$/ }));
    await inspect('leave');
    await press('Escape');
    await expect(notes).toHaveValue('draft');
    await shot('stay');
    await go(notes);
    await press('ControlOrMeta+a');
    await press('Backspace');
    await close();
  },
  actions: async (page, { paired, press, menu, go, shot, item, inspect, close }) => {
    const cell = await paired();
    for (const name of ['合法性', '确信程度', '会话人']) {
      await menu(cell);
      await go(page.getByRole('menuitem', { name: new RegExp('^' + name) }).first(), 'ArrowDown');
      await press('ArrowRight');
      if (name === '会话人') {
        const speaker = page.getByRole('menuitem', { name: /^(Speaker|说话人)/ }).first();
        await expect(speaker).toBeFocused({ timeout: 2000 });
        await press('ArrowRight');
      } else await expect(page.getByRole('menuitemradio').first()).toBeVisible({ timeout: 1800 });
      await shot(name);
      for (let depth = 0; depth < 3 && (await page.getByRole('menuitem').count()); depth++)
        await press('Escape');
    }
    await menu(cell);
    await item(/^解除时间对齐/);
    await inspect('unalign');
    await close();
  },
  settings: async (page, { open, press, shot, inspect, close, go }) => {
    await open(page.getByRole('button', { name: /^(设置|Settings)$/ }));
    await go(page.getByRole('tab', { name: /^(外观|Appearance)$/ }));
    await press('ArrowDown');
    await press('Enter');
    await shot('shortcuts');
    await open(page.getByRole('button', { name: /修改按键|Modify shortcut/ }).first());
    await inspect('recorder');
    await press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(1, { timeout: 2000 });
    await close();
  },
};

for (const theme of ['light', 'dark'] as const)
  for (const [name, run] of Object.entries(workflows)) {
    test('keyboard commands ' + name + ' ' + theme, async () => {
      test.skip(process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED !== '1', 'Dashboard harness');
      test.setTimeout(45000);
      const folder = mkdtempSync(join(tmpdir(), 'jy-keys-'));
      const app = await launch('keys', undefined, undefined, undefined, 'zh-CN');
      try {
        cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
        rmSync(join(folder, '.jieyu.lock'), { force: true });
        await stubFolderDialog(app, folder);
        const page = await app.firstWindow();
        await page.setViewportSize({ width: 1200, height: 820 });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        const k = keys(page);
        await k.open(
          page.locator('main').getByRole('button', { name: /^(Open project…|打开项目…)$/ }),
        );
        await expect(k.clip).toBeVisible();
        await expect(page.locator('html')).toHaveAttribute('data-appearance', 'qing');
        await expect
          .poll(() => page.evaluate(() => document.documentElement.dataset.theme === 'dark'))
          .toBe(theme === 'dark');
        await run(page, k);
      } finally {
        await app.close();
        rmSync(folder, { recursive: true, force: true });
      }
    });
  }
