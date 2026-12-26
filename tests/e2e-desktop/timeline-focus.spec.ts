import { test, expect as baseExpect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capturePanelThemes } from './panel-theme-capture';
import { keys, chooseAppearance } from './appearance-commands.fixtures';
import { dashboardEnabled } from './desktop-flags';
import {
  chosenSessionId,
  clipLayer,
  desktopCall,
  launch,
  rememberChosenSession,
  stubFolderDialog,
  transcriptionMedia,
} from './project-flow.fixtures';

const expect = baseExpect.configure({ timeout: 3500 });
for (const theme of ['light', 'dark'] as const)
  for (const appearance of ['qing', 'ink'] as const) {
    for (const speaker of [false, true])
      test('timeline focus ' + appearance + ' ' + theme + (speaker ? ' speaker' : ''), async () => {
        test.skip(!dashboardEnabled, 'Dashboard harness');
        test.setTimeout(60000);
        const folder = mkdtempSync(join(tmpdir(), 'jy-nav-focus-'));
        const app = await launch('nav-focus', undefined, undefined, undefined, 'zh-CN');
        try {
          cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
          rmSync(join(folder, '.jieyu.lock'), { force: true });
          await stubFolderDialog(app, folder);
          await rememberChosenSession(app);
          const page = await app.firstWindow();
          await page.setViewportSize({ width: 1120, height: 820 });
          await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
          const { press, go, open, timeline, dialog, clip, shot } = keys(page);
          await open(
            page.locator('main').getByRole('button', { name: /^(Open project…|打开项目…)$/ }),
          );
          await expect(clip).toBeVisible();
          await chooseAppearance(page, appearance);
          if (speaker) {
            const session = await chosenSessionId(app);
            const { layerId } = await clipLayer(page, session);
            const units = await desktopCall<{ id: string; text: string }[]>(
              page,
              session,
              'units.list',
              { layerId },
            );
            const ada = await desktopCall<{ id: string }>(page, session, 'speakers.create', {
              operationId: globalThis.crypto.randomUUID(),
              name: 'Ada',
            });
            await desktopCall(page, session, 'speakers.assign', {
              speakerId: ada.id,
              unitIds: [units.find((u) => u.text === 'two')!.id],
            });
          }
          const errors: string[] = [];
          page.on('pageerror', (e) => {
            errors.push(e.message);
          });
          await timeline();
          const cards = page.locator('.desktop-tx-lane .timeline-annotation[data-unit-id]');
          await expect(cards).toHaveCount(2);
          const first = cards.first();
          // Delay only the first passive draft read until its segment has been deleted.
          if (!speaker)
            await app.evaluate((main) => {
              type Handler = (...args: unknown[]) => Promise<unknown>;
              const handlers = (
                main as unknown as { ipcMain: { _invokeHandlers: Map<string, Handler> } }
              ).ipcMain._invokeHandlers;
              const original = handlers.get('desktop:call')!;
              handlers.set('desktop:call', async (...args) => {
                if (!args.includes('units.readTextDraft')) return original(...args);
                handlers.set('desktop:call', original);
                await new Promise<void>((resolve) => {
                  (globalThis as { releasePreview?: () => void }).releasePreview = resolve;
                });
                return original(...args);
              });
            });
          await go(first);
          if (speaker) {
            await press('ControlOrMeta+f');
            await open(page.locator('.desktop-tx-segment__funnel'));
            // Ada speaks one segment and receives none.
            const ada = page.getByRole('checkbox', { name: /^Ada\s+1$/ });
            await go(ada);
            await press('Space');
            await expect(cards).toHaveCount(1);
            await expect(first).toContainText('two');
            await expect(first).toHaveClass(/timeline-annotation-selected/);
            await expect(ada).toBeFocused();
            await shot('speaker');
            expect(errors).toEqual([]);
            return;
          }
          await press('Shift+F10');
          await expect(page.getByRole('menu')).toBeVisible();
          await press('Escape');
          await expect(first).toBeFocused();
          await press('Delete');
          await expect(dialog.locator('button:focus')).toBeVisible();
          await press('Escape');
          await expect(first).toBeFocused();
          await press('Delete');
          await open(dialog.getByRole('button', { name: /删除|Delete/ }));
          await expect(cards).toHaveCount(1);
          await expect(first).toContainText('two');
          await expect(first).toBeFocused();
          await app.evaluate(() =>
            (globalThis as unknown as { releasePreview: () => void }).releasePreview(),
          );
          await shot('delete');
          await press('ControlOrMeta+z');
          await expect(cards).toHaveCount(2);
          await expect(first).toBeFocused();
          await press('ControlOrMeta+Shift+z');
          await expect(cards).toHaveCount(1);
          await expect(first).toBeFocused();
          await press('ControlOrMeta+z');
          await expect(cards).toHaveCount(2);
          await expect(first).toBeFocused();
          await shot('undo');
          await capturePanelThemes(page.locator('.desktop-tx-workspace'), 'timeline-recovery', {
            target: first,
            inset: false,
          });
          await press('ControlOrMeta+m');
          await open(dialog.getByRole('button', { name: /^(Merge|合并)$/ }));
          await expect(cards).toHaveCount(1);
          await expect(first).toBeFocused();
          await press('ControlOrMeta+z');
          await expect(cards).toHaveCount(2);
          await expect(first).toBeFocused();
          await press('End');
          const label = page.locator('.desktop-tx-lane .desktop-tx-layer-label').first();
          await go(label, 'Shift+Tab');
          await press('Shift+F10');
          await open(page.getByRole('menuitem', { name: /^(Collapse this layer|收起该层)$/ }));
          await expect(page.locator('.desktop-tx-layer-strip__body')).toBeFocused();
          await shot('fold');
          await press('Enter');
          await expect(cards.last()).toBeFocused();
          const views = page.locator('.desktop-rail-subnav__item');
          await open(views.last());
          await expect(
            page
              .locator('[data-paired-unit][data-selected=true] button.desktop-paired-reading__cell')
              .first(),
          ).toBeFocused();
          await shot('paired');
          await open(views.first());
          await expect(cards.last()).toBeFocused();
          await press('Home');
          const audio = transcriptionMedia(page);
          await audio.evaluate((el: HTMLMediaElement) => {
            el.muted = true;
          });
          await open(page.locator('.desktop-tx-play'));
          await expect
            .poll(() => audio.evaluate((el: HTMLMediaElement) => el.currentTime), {
              intervals: [25],
            })
            .toBeGreaterThan(0.14);
          await press('Enter');
          // Seed clips are 0–400 ms then 400–800 ms. A slow poll can pause inside "two".
          await audio.evaluate((el: HTMLMediaElement) => {
            el.currentTime = 0.2;
          });
          await expect(page.getByText('00:00:00.200', { exact: true }).first()).toBeVisible();
          await go(first);
          await press('ControlOrMeta+Shift+s');
          await expect(cards).toHaveCount(3);
          await expect(dialog).toHaveCount(0);
          await expect(first).toContainText('one');
          await expect(cards.nth(1)).not.toContainText('one');
          await expect(cards.nth(1)).toBeFocused();
          await shot('split');
          await press('ControlOrMeta+z');
          await expect(cards).toHaveCount(2);
          await expect(first).toBeFocused();
          await press('ControlOrMeta+Shift+z');
          await expect(cards).toHaveCount(3);
          await expect(cards.nth(1)).toBeFocused();
          await press('ControlOrMeta+f');
          const query = page.locator('.desktop-tx-segment__query input');
          await expect(query).toBeFocused();
          await page.keyboard.type('two');
          await expect(cards).toHaveCount(1);
          await expect(query).toBeFocused();
          await expect(first).toHaveClass(/timeline-annotation-selected/);
          await expect(
            page.getByText(/Could not open this text for editing|无法打开正文编辑/),
          ).toHaveCount(0);
          expect(errors).toEqual([]);
        } finally {
          await app.close();
          rmSync(folder, { recursive: true, force: true });
        }
      });
  }
