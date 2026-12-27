import { capturePanelThemes } from './panel-theme-capture';
import { realpathSync, chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test, expect, type Page } from '@playwright/test';
import type { Manuscript } from '../../src/db/desktop/manuscripts';
import type { SourceAlignment } from '../../src/db/desktop/manuscriptSourceAlignment';
import { dashboardEnabled } from './desktop-flags';
import {
  launch,
  desktopCall,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  restoreStartupSession,
} from './project-flow.fixtures';

const labels = {
  'en-US': {
    open: /^(Open folder|Open project…)$/,
    link: 'Link new recording…',
    change: 'Change transcription media',
  },
  'zh-CN': { open: /^(打开文件夹|打开项目…)$/, link: '关联新录音…', change: '更改转写媒体' },
} as const;

// Set JIEYU_UI_SHOTS_DIR to also save screenshots for design parity review.
const shotsDir = process.env.JIEYU_UI_SHOTS_DIR;

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`source alignment UI: confirm and backup failure dialogs ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('Desktop seed required');
    const root = realpathSync(mkdtempSync(join(tmpdir(), 'jieyu-alignment-ui-')));
    const folder = join(root, 'project');
    cpSync(seed, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
    const profile = join(root, 'profile');
    const backupDir = join(
      profile,
      'backups',
      createHash('sha256').update(realpathSync(folder)).digest('hex'),
    );
    const text = labels[locale];
    const shot = async (page: Page, name: string) => {
      if (!shotsDir) return;
      mkdirSync(shotsDir, { recursive: true });
      await page.screenshot({ path: join(shotsDir, `${locale}-${name}.png`) });
    };
    let app = await launch('source-alignment-ui', profile, undefined, undefined, locale);
    try {
      let page: Page = await app.firstWindow();
      const open = async (reopening = false) => {
        let session: string;
        if (reopening && dashboardEnabled) {
          await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
          session = await restoreStartupSession(page);
        } else {
          await stubFolderDialog(app, folder);
          await rememberChosenSession(app);
          await page.locator('main').getByRole('button', { name: text.open }).click();
          session = await chosenSessionId(app);
        }
        const clip = (await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {})).find(
          (row) => row.title.und === 'Clip',
        )!;
        await page.getByRole('button', { name: 'Clip', exact: true }).click();
        await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
        await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
        await expect(page.locator('.desktop-tx-source-name')).not.toBeEmpty();
        return { session, id: clip.id };
      };
      let { session, id } = await open();
      await page.getByRole('button', { name: text.link }).click();
      const picker = page.getByRole('dialog');
      await capturePanelThemes(picker, 'source-alignment-media');
      await picker.getByRole('radio', { name: /take.wav/ }).check();
      await picker.getByRole('button', { name: text.change }).click();
      // A live toast moves into the modal ahead of its footer, changing the Tab order.
      const started = page.locator('.transcription-toast').filter({
        hasText: locale === 'zh-CN' ? '已进入待对齐。' : 'Pending alignment started.',
      });
      await expect(started).toBeVisible();
      await expect(page.getByTestId('source-alignment-bar')).toBeVisible();
      await expect(started).toHaveCount(0);
      await capturePanelThemes(page.getByTestId('source-alignment-bar'), 'source-alignment-bar');
      const cancel = page.getByTestId('source-alignment-cancel');
      // Record focus transitions without logging any project content or typed text.
      const trace = await page.evaluateHandle(() => {
        const events: string[] = [];
        const record = (event: Event) => {
          if (event instanceof KeyboardEvent && !['Tab', 'Escape'].includes(event.key)) return;
          const el = event.target;
          if (!(el instanceof HTMLElement)) return;
          const key =
            event instanceof KeyboardEvent
              ? (event.shiftKey ? 'Shift+' : '') + event.key
              : event.type;
          const dialog = el.closest('[role="dialog"]');
          const index = dialog
            ? Array.from(dialog.querySelectorAll<HTMLElement>('button')).indexOf(el)
            : -1;
          events.push(
            [
              performance.now().toFixed(1),
              key,
              el.tagName,
              dialog ? 'dialog' : 'outside',
              index,
              document.hasFocus(),
            ].join(' '),
          );
          if (events.length > 32) events.shift();
        };
        const types = ['focusin', 'focusout', 'keydown'];
        types.forEach((type) => document.addEventListener(type, record, true));
        return {
          events,
          stop: () => types.forEach((type) => document.removeEventListener(type, record, true)),
        };
      });
      try {
        await cancel.click();
        const actions = page.getByRole('dialog').getByRole('button');
        await expect(actions).toHaveCount(2);
        await expect(actions.first()).toBeFocused();
        await page.keyboard.press('Shift+Tab');
        await expect(actions.last()).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(actions.first()).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(cancel).toBeFocused();
      } catch (error) {
        console.error(
          'Alignment dialog focus trace',
          await trace.evaluate(({ events }) => events).catch(() => []),
        );
        throw error;
      } finally {
        await trace.evaluate(({ stop }) => stop()).catch(() => {});
        await trace.dispose();
      }
      const pending = await desktopCall<SourceAlignment>(
        page,
        session,
        'manuscripts.readSourceAlignment',
        {
          manuscriptId: id,
        },
      );
      // A negative shift pushes the first sentence outside the new recording and the second across its start.
      await desktopCall(page, session, 'manuscripts.saveSourceAlignment', {
        manuscriptId: id,
        alignmentId: pending.id,
        expectedRevision: pending.revision,
        offsetMs: -500,
        operationId: 'ui-save',
      });
      await app.close();
      app = await launch('source-alignment-ui-reopen', profile, undefined, undefined, locale);
      page = await app.firstWindow();
      ({ session, id } = await open(true));

      const win = await app.browserWindow(page);
      await win.evaluate((w) => w.setContentSize(960, 720));
      const setScale = (manualScale: number) =>
        page.evaluate((value) => {
          const detail = { mode: 'manual', manualScale: value };
          localStorage.setItem('jieyu:ui-font-scale', JSON.stringify(detail));
          window.dispatchEvent(new CustomEvent('jieyu:ui-font-scale-changed', { detail }));
        }, manualScale);
      await setScale(1.4);
      await expect
        .poll(() =>
          page.evaluate(() =>
            getComputedStyle(document.documentElement).getPropertyValue('--ui-font-scale').trim(),
          ),
        )
        .toBe('1.4');
      const crossing = page
        .locator('.timeline-annotation-text')
        .filter({ hasText: /^two$/ })
        .first();
      await expect(crossing).toBeVisible();
      // A card can be visible while the word itself is clipped before time zero.
      await expect
        .poll(() =>
          crossing.evaluate((text) => {
            const range = document.createRange();
            range.selectNodeContents(text);
            const word = range.getBoundingClientRect();
            const lane = text.closest('.desktop-tx-lane__body')!.getBoundingClientRect();
            const tiers = text.closest('.desktop-tx-tiers')!.getBoundingClientRect();
            const main = text.closest('.desktop-tx-workspace__main')!.getBoundingClientRect();
            return (
              word.width > 0 &&
              word.left >= lane.left &&
              word.right <= lane.right &&
              lane.top >= tiers.top &&
              lane.bottom <= Math.min(tiers.bottom, main.bottom)
            );
          }),
        )
        .toBe(true);
      await capturePanelThemes(page.getByTestId('source-alignment-bar'), 'alignment-crossing');
      await crossing.click();
      await page.keyboard.press('F2');
      const editor = page.locator('.desktop-tx-tiers .timeline-annotation-input').first();
      await expect(editor).toHaveValue('two');
      await expect
        .poll(() =>
          editor.evaluate((el) => {
            const lane = el.closest('.desktop-tx-lane__body')!.getBoundingClientRect();
            const main = el.closest('.desktop-tx-workspace__main')!.getBoundingClientRect();
            return el.getBoundingClientRect().left >= lane.left && lane.bottom <= main.bottom;
          }),
        )
        .toBe(true);
      await editor.press('Escape');
      await setScale(1);

      const complete = page.getByTestId('source-alignment-complete');
      await app.evaluate((host) => {
        (
          host as unknown as {
            BrowserWindow: { getAllWindows(): { setSize(w: number, h: number): void }[] };
          }
        ).BrowserWindow.getAllWindows()[0]?.setSize(1440, 900);
      });
      // The tick resets when the offset or timing state settles, so retry until it sticks.
      await expect(async () => {
        await page.getByTestId('source-alignment-end-check').check();
        await expect(complete).toBeEnabled({ timeout: 1000 });
      }).toPass({ timeout: 15_000 });
      await expect(page.getByTestId('source-alignment-chip-danger')).toBeVisible();
      await expect(page.getByTestId('source-alignment-chip-warn')).toBeVisible();
      await shot(page, 'pending');

      // The settings dialog exposes the backup list for the open project.
      await page.getByRole('button', { name: /^(设置|Settings)$/ }).click();
      await page.getByRole('tab', { name: /^(备份|Backups)$/ }).click();
      await expect(page.getByRole('heading', { name: /^(备份|Backups)$/ })).toBeVisible();
      await capturePanelThemes(page.getByRole('dialog'), 'settings-backups');
      const backupRestore = page
        .getByRole('button', { name: /^(Restore as a copy|恢复为副本)$/ })
        .first();
      await backupRestore.click();
      const restoreConfirm = page.getByRole('dialog', {
        name: /^(Restore this backup\?|恢复这份备份？)$/,
      });
      await expect(restoreConfirm).toBeVisible();
      await capturePanelThemes(restoreConfirm, 'daily-backup-copy-confirm');
      await restoreConfirm.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
      await expect(restoreConfirm).toHaveCount(0);
      await expect(backupRestore).toBeFocused();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Close|关闭)$/, exact: true })
        .click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await complete.click();

      const dialog = page.getByRole('dialog');
      await capturePanelThemes(dialog, 'source-alignment-confirm');
      await expect(page.getByTestId('source-alignment-confirm-dialog')).toBeVisible();
      await expect(page.getByTestId('source-alignment-delete-count')).toBeVisible();
      await shot(page, 'confirm');

      await expect(page.getByTestId('source-alignment-confirm-back')).toBeVisible();
      await expect(page.getByTestId('source-alignment-confirm-close')).toHaveCount(0);

      // Narrow window at 140% zoom and the dark theme must keep the layer readable.
      const setView = (width: number, zoom: number) =>
        app.evaluate(
          (host, view) => {
            const win = (
              host as unknown as {
                BrowserWindow: {
                  getAllWindows(): {
                    setSize(w: number, h: number): void;
                    webContents: { setZoomFactor(f: number): void };
                  }[];
                };
              }
            ).BrowserWindow.getAllWindows()[0];
            win?.setSize(view.width, 900);
            win?.webContents.setZoomFactor(view.zoom);
          },
          { width, zoom },
        );
      await setView(960, 1.4);
      await expect(page.getByTestId('source-alignment-confirm-submit')).toBeVisible();
      await shot(page, 'confirm-960-140');
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await shot(page, 'confirm-960-140-dark');
      await page.evaluate(() => document.documentElement.removeAttribute('data-theme'));
      await setView(1440, 1);

      // Esc closes the layer and returns focus to the control that opened it.
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(complete).toBeFocused();

      // Focus stays inside the layer while tabbing.
      await complete.click();
      await expect(dialog).toBeVisible();
      for (let i = 0; i < 8; i += 1) {
        await page.keyboard.press('Tab');
        expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
      }

      // An unwritable backup directory surfaces a failure layer whose safe default is going back.
      mkdirSync(backupDir, { recursive: true });
      chmodSync(backupDir, 0o500);
      await page.getByTestId('source-alignment-confirm-submit').click();
      await expect(page.getByTestId('source-alignment-backup-error')).toBeVisible();
      chmodSync(backupDir, 0o700);
      await expect(page.getByTestId('source-alignment-backup-back')).toBeFocused();
      await setView(960, 1.4);
      await shot(page, 'backup-failed-960-140');
      await setView(1440, 1);
      await shot(page, 'backup-failed');
      await capturePanelThemes(dialog, 'source-alignment-backup-failed');
      await expect(page.getByTestId('source-alignment-backup-retry')).toBeVisible();
      await expect(page.getByTestId('source-alignment-confirm-close')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(page.getByTestId('source-alignment-bar')).toBeVisible();
    } finally {
      try {
        chmodSync(backupDir, 0o700);
      } catch {
        // Directory may not exist when the test failed early.
      }
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
