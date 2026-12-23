import { expect, test } from '@playwright/test';
import {
  mkdtempSync,
  mkdirSync,
  readdirSync,
  existsSync,
  rmSync,
  renameSync,
  rmdirSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createParticipantProject } from './participant-project';
import { setFontScale } from './participant-layout';
import { interruptSave, type IpcHost } from './fieldwork-interrupt';
import { participantsEnabled, projectInfoLayout } from './fieldwork-flags';
import { capturePanelThemes } from './panel-theme-capture';
import { launch, restoreStartupSession, desktopCall } from './project-flow.fixtures';

if (
  !/^(0|false)$/i.test(process.env.VITE_DESKTOP_PROJECT_CLOSE_ENABLED?.trim() ?? '') &&
  process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1' &&
  projectInfoLayout
)
  for (const locale of ['en-US', 'zh-CN'] as const)
    test(`project close workflow ${locale}`, async ({}, info) => {
      const zh = locale === 'zh-CN';
      const root = mkdtempSync(join(tmpdir(), 'jieyu-close-'));
      const parent = join(root, 'projects');
      mkdirSync(parent);
      const start = () =>
        launch('project-close', join(root, 'profile'), undefined, undefined, locale);
      let app = await start();
      try {
        const page = await app.firstWindow();
        const win = await app.browserWindow(page);
        await win.evaluate((w) => w.setContentSize(1440, 900));
        await createParticipantProject(app, page, parent, zh);
        const folder = join(
          parent,
          readdirSync(parent).find((f) => existsSync(join(parent, f, 'project.sqlite')))!,
        );
        const old = await restoreStartupSession(page);
        const current = page.locator('.dashboard-current-project .is-current');
        const trigger = current.locator('.dashboard-opened-project-menu');
        const recent = page.locator('.dashboard-recent-section .dashboard-project-name');
        const panel = page.locator('.project-close-dialog');
        const name = page.locator('.info-workspace #metadata-name');
        const edit = async () => {
          await page
            .getByRole('button', { name: zh ? '项目信息' : 'Project details', exact: true })
            .click();
          await expect(name).toBeVisible();
        };
        const menu = page.locator('.dashboard-close-menu');
        const close = async () => {
          await trigger.click();
          await expect(menu).toBeVisible();
          await menu.getByRole('menuitem').click();
        };
        const action = (label: string) => panel.getByRole('button', { name: label, exact: true });
        await trigger.press('Shift+F10');
        await expect(menu).toHaveCSS('width', '188px');
        await expect(menu.getByRole('menuitem')).toBeFocused();
        await expect(page.locator('[data-motion-exit]')).toHaveCount(0);
        await page.screenshot({ path: info.outputPath('opened.png'), animations: 'disabled' });
        await page.keyboard.press('Escape');
        await expect(menu).toBeHidden();
        await edit();
        await expect(name).toHaveValue('Fieldwork');
        await name.fill('');
        await page.locator('.dashboard-project-actions button').first().click();
        await page
          .getByRole('dialog')
          .getByRole('button', { name: zh ? '保存' : 'Save', exact: true })
          .click();
        await expect(name).toHaveAttribute('aria-invalid', 'true');
        await name.fill('Saved fieldwork');
        await close();
        const cancel = action(zh ? '取消' : 'Cancel');
        await expect(cancel).toBeFocused();
        await expect(panel).toHaveCSS('width', '464px');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Shift+Tab');
        await capturePanelThemes(panel, 'project-close', { target: cancel, inset: false });
        await page.keyboard.press('Escape');
        await expect(trigger).toBeFocused();
        await expect(name).toHaveValue('Saved fieldwork');
        await close();
        await interruptSave(app, zh ? 'after' : 'before', 'project.metadata.update');
        await action(zh ? '保存并关闭' : 'Save and close').click();
        const retry = action(zh ? '核实结果' : 'Retry save');
        await expect(retry).toBeVisible();
        await expect(name).toHaveValue('Saved fieldwork');
        await panel.screenshot({ path: info.outputPath('save-recovery.png') });
        await app.evaluate((main) => {
          const calls = (main as unknown as IpcHost).ipcMain._invokeHandlers;
          const key = 'desktop:close-project-session';
          const original = calls.get(key)!;
          calls.set(key, async (...args) => {
            calls.set(key, original);
            const result = (await original(...args)) as { state: string };
            if (result.state !== 'closed') return result;
            throw Error('Lost close reply');
          });
        });
        await retry.click();
        const verify = action(zh ? '核实关闭结果' : 'Check status');
        await expect(verify).toBeVisible();
        await expect(trigger).toBeVisible();
        expect(existsSync(join(folder, '.jieyu.lock'))).toBe(false);
        await verify.click();
        await expect(panel).toBeHidden();
        await expect(page.locator('.desktop-recent-projects')).toBeVisible();
        await expect(current).toHaveCount(0);
        await expect(recent).toBeFocused();
        await expect(recent).toContainText('Saved fieldwork');
        await expect(desktopCall(page, old, 'project.get', {})).rejects.toThrow();
        await page.context().setOffline(true);
        await expect(page.getByTestId('app-offline-status')).toBeVisible();
        const other = join(root, 'other');
        mkdirSync(other);
        await createParticipantProject(app, page, other, zh);
        await expect(recent).toHaveCount(2);
        await recent.filter({ hasText: 'Saved fieldwork' }).click();
        await expect(current).toContainText('Saved fieldwork');
        const next = await restoreStartupSession(page);
        expect(next).not.toBe(old);
        const project = await desktopCall<{ id: string }>(page, next, 'project.get', {});
        expect(
          await desktopCall(page, next, 'history.readSummary', {
            scopeId: 'project/' + project.id,
          }),
        ).toMatchObject({ rows: [], current: null });
        await desktopCall(page, next, 'speakers.create', {
          name: 'Example',
          operationId: crypto.randomUUID(),
        });
        await close();
        await expect(action(zh ? '关闭项目' : 'Close project')).toBeVisible();
        await capturePanelThemes(panel, 'project-close-history');
        await cancel.click();
        await expect(trigger).toBeFocused();
        // The removal form's submit button is not consent to delete during close.
        await win.evaluate((w) => w.setContentSize(1720, 960));
        await setFontScale(page, 100);
        await edit();
        const usage = page.locator('#project-info-usage-tab');
        await usage.click();
        const groups = page.locator('.directory-groups');
        const count = groups.locator('input[name=speaker_count_l1]');
        await groups.locator('#observation-population').click();
        await count.fill('200');
        await close();
        await action(zh ? '保存并关闭' : 'Save and close').click();
        await expect(page.locator('.desktop-recent-projects')).toBeVisible();
        await recent.filter({ hasText: 'Saved fieldwork' }).click();
        await edit();
        await usage.click();
        const table = groups.getByRole('table').first();
        await expect(table).toContainText('200');
        await table.locator('button[aria-haspopup=menu]').first().click();
        await page.getByRole('menuitem', { name: zh ? '移除' : 'Remove', exact: true }).click();
        await close();
        await expect(action(zh ? '返回项目' : 'Return to project')).toBeVisible();
        await expect(action(zh ? '保存并关闭' : 'Save and close')).toHaveCount(0);
        await capturePanelThemes(panel, 'project-close-pending');
        await action(zh ? '返回项目' : 'Return to project').click();
        await page.locator('.directory-content [data-form-command=cancel]').click();
        await expect(table).toContainText('200');
        await close();
        await expect(page.locator('.desktop-recent-projects')).toBeVisible();
        await recent.filter({ hasText: 'Saved fieldwork' }).click();
        await edit();
        await usage.click();
        await expect(table).toContainText('200');
        if (participantsEnabled) {
          const people = page.locator('#project-info-people-tab');
          await people.click();
          const alias = page
            .locator('.participant-content')
            .getByLabel(zh ? '化名' : 'Pseudonym', { exact: true });
          await alias.fill('River');
          await close();
          await expect(panel).toContainText(zh ? '人物档案' : 'Person profile');
          await action(zh ? '保存并关闭' : 'Save and close').click();
          await expect(page.locator('.desktop-recent-projects')).toBeVisible();
          await recent.filter({ hasText: 'Saved fieldwork' }).click();
          await edit();
          await people.click();
          await expect(alias).toHaveValue('River');
        }
        await page.context().setOffline(false);
        await expect(page.getByTestId('app-offline-status')).toBeHidden();
        await page.locator('#project-info-basic-tab').click();
        const finalSession = await restoreStartupSession(page);
        await desktopCall(page, finalSession, 'speakers.create', {
          name: 'Example 2',
          operationId: crypto.randomUUID(),
        });
        await setFontScale(page, 140);
        await expect(name).toHaveValue('Saved fieldwork');
        await name.fill('Never persisted');
        const inactive = page.locator(
          '.dashboard-current-project .dashboard-project-row:not(.is-current)',
        );
        await inactive.click({ button: 'right' });
        await menu.getByRole('menuitem').click();
        await expect(inactive).toHaveCount(0);
        await expect(recent).toHaveCount(2);
        await expect(name).toHaveValue('Never persisted');
        expect(await restoreStartupSession(page)).toBe(finalSession);
        expect(
          await desktopCall(page, finalSession, 'history.readSummary', {
            scopeId: 'project/' + project.id,
          }),
        ).not.toMatchObject({ rows: [] });
        await close();
        await expect(cancel).toBeFocused();
        await win.evaluate((w) => w.setContentSize(800, 600));
        await expect(panel).toHaveCSS('width', '416px');
        await expect
          .poll(() =>
            panel.evaluate(
              (el) =>
                el.scrollWidth <= el.clientWidth &&
                el.getBoundingClientRect().height <= innerHeight * 0.85 + 1,
            ),
          )
          .toBe(true);
        await page.keyboard.press('Tab');
        await page.keyboard.press('Shift+Tab');
        await capturePanelThemes(panel, 'project-close-narrow');
        // Stress only text layout. Restore the synthetic label before continuing the real flow.
        const overflow = await panel.evaluate((el) => {
          const body = el.querySelector<HTMLElement>('.project-close-body')!;
          const title = body.querySelector('strong')!;
          const footer = el.querySelector<HTMLElement>('.project-close-footer')!;
          const original = title.textContent;
          try {
            title.textContent = '田野资料 Fieldwork '.repeat(70);
            body.scrollTop = body.scrollHeight;
            return (
              body.scrollTop > 0 &&
              body.scrollWidth <= body.clientWidth &&
              footer.getBoundingClientRect().bottom <= innerHeight &&
              el.getBoundingClientRect().height <= innerHeight * 0.85 + 1
            );
          } finally {
            title.textContent = original;
            body.scrollTop = 0;
          }
        });
        expect(overflow).toBe(true);
        await action(zh ? '放弃并关闭' : 'Discard and close').click();
        await expect(panel).toBeHidden();
        await expect(page.locator('.desktop-recent-projects')).toBeVisible();
        await expect(page.locator('.desktop-recent-projects [data-open-project]')).toBeFocused();
        await win.evaluate((w) => w.setContentSize(1440, 900));
        await app.close();
        app = await start();
        const restarted = await app.firstWindow();
        await expect(restarted.locator('.desktop-dashboard h1')).toHaveText('Saved fieldwork');
        if (await restarted.locator('.app-side-pane-collapsed').count())
          await restarted.locator('.app-left-rail-pane-toggle').click();
        await restarted
          .locator('.dashboard-current-project .dashboard-opened-project-menu')
          .click();
        await restarted.locator('.dashboard-close-menu').getByRole('menuitem').click();
        await expect(restarted.locator('.desktop-recent-projects')).toBeVisible();
        await expect(
          restarted.locator('.dashboard-recent-section .dashboard-project-name'),
        ).toHaveCount(2);
      } finally {
        for (const window of app.windows()) {
          await (await app.browserWindow(window)).evaluate((w) => w.destroy()).catch(() => {});
        }
        await app.close().catch(() => {});
        rmSync(root, { recursive: true, force: true });
      }
    });

if (
  !/^(0|false)$/i.test(process.env.VITE_DESKTOP_PROJECT_CLOSE_ENABLED?.trim() ?? '') &&
  process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1' &&
  projectInfoLayout
)
  test('project close workflow retries after window recreation', async () => {
    const root = mkdtempSync(join(tmpdir(), 'jieyu-release-'));
    const parent = join(root, 'projects');
    mkdirSync(parent);
    const app = await launch('project-release', join(root, 'profile'));
    try {
      let page = await app.firstWindow();
      await createParticipantProject(app, page, parent, false);
      const folder = join(
        parent,
        readdirSync(parent).find((f) => existsSync(join(parent, f, 'project.sqlite')))!,
      );
      const id = await restoreStartupSession(page);
      const lock = join(folder, '.jieyu.lock');
      const owner = join(lock, 'owner');
      // Make the token unreadable during release, then restore the exact same token.
      renameSync(owner, owner + '.saved');
      mkdirSync(owner);
      try {
        const receipt = await page.evaluate((sessionId) => {
          const host = (
            window as unknown as {
              jieyuDesktop: {
                closeProjectSession(id: string, allowHistory: boolean): Promise<unknown>;
              };
            }
          ).jieyuDesktop;
          return host.closeProjectSession(sessionId, true);
        }, id);
        expect(receipt).toEqual({ state: 'partial' });
      } finally {
        rmdirSync(owner);
        renameSync(owner + '.saved', owner);
      }
      if (process.platform === 'darwin') {
        const closed = page.waitForEvent('close');
        await (await app.browserWindow(page)).evaluate((win) => win.close());
        await closed;
        const opened = app.waitForEvent('window');
        await app.evaluate((electron) =>
          (electron as { app: NodeJS.EventEmitter }).app.emit('activate'),
        );
        page = await opened;
      } else {
        await page.reload();
      }
      const retry = page.getByRole('button', { name: 'Retry release' });
      await expect(retry).toBeFocused();
      await page.keyboard.press('Shift');
      await capturePanelThemes(page.getByRole('dialog'), 'project-release-retry', {
        target: retry,
        inset: false,
      });
      expect(existsSync(lock)).toBe(true);
      await retry.click();
      await expect(retry).toBeHidden();
      await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1440, 900));
      await expect.poll(() => page.evaluate(() => innerWidth)).toBe(1440);
      const pane = page.locator('.app-side-pane');
      await expect(pane).toHaveCount(1);
      await expect(pane).not.toHaveAttribute('tabindex', '-1');
      const toggle = page.locator('.app-left-rail-pane-toggle');
      if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
      await expect(pane).toHaveAttribute('aria-hidden', 'false');
      const recent = page.locator('.dashboard-recent-section .dashboard-project-name');
      await expect(recent).toContainText('Fieldwork');
      expect(existsSync(lock)).toBe(false);
      await recent.click();
      await expect(page.getByRole('heading', { name: 'Fieldwork', exact: true })).toBeVisible();
      expect(await restoreStartupSession(page)).not.toBe(id);
    } finally {
      await app.close().catch(() => {});
      rmSync(root, { recursive: true, force: true });
    }
  });
