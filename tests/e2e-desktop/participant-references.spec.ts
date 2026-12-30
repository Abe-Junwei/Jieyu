import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { launch, restoreStartupSession, desktopCall } from './project-flow.fixtures';
import { buildCreationTestApp } from './creation-test-app';
import { createParticipantProject } from './participant-project';
import { setFontScale } from './participant-layout';
import { capturePanelThemes } from './panel-theme-capture';
import type { IpcHost } from './fieldwork-interrupt';
import { dashboardEnabled } from './desktop-flags';

type PagingHost = IpcHost & { releaseReferencePage?: () => void };

async function holdNextPage(app: import('@playwright/test').ElectronApplication) {
  await app.evaluate((main) => {
    const host = main as unknown as PagingHost;
    const handlers = host.ipcMain._invokeHandlers;
    const original = handlers.get('desktop:call')!;
    const held = new Promise<void>((resolve) => {
      host.releaseReferencePage = resolve;
    });
    handlers.set('desktop:call', async (...args) => {
      if (args[2] !== 'customFields.searchReferences') return original(...args);
      handlers.set('desktop:call', original);
      await held;
      return original(...args);
    });
  });
  return () =>
    app.evaluate((main) => {
      const host = main as unknown as PagingHost;
      host.releaseReferencePage!();
      delete host.releaseReferencePage;
    });
}

if (dashboardEnabled)
  for (const locale of ['zh-CN', 'en-US'] as const)
    test(`participant reference paging ${locale}`, async () => {
      const root = fs.mkdtempSync(path.join(tmpdir(), 'jieyu-references-'));
      const output = path.resolve('tmp', 'references-' + randomUUID());
      const parent = path.join(root, 'projects');
      fs.mkdirSync(parent);
      const zh = locale === 'zh-CN';
      const app = await launch(
        'reference-paging',
        path.join(root, 'profile'),
        undefined,
        undefined,
        locale,
        await buildCreationTestApp(output),
      );
      try {
        const win = await app.browserWindow(await app.firstWindow());
        const page = await app.firstWindow();
        await win.evaluate((w) => w.setContentSize(1440, 900));
        await createParticipantProject(app, page, parent, zh);
        await setFontScale(page, 140);
        const session = await restoreStartupSession(page);
        for (let i = 0; i < 53; i++)
          await desktopCall(page, session, 'speakers.create', {
            name: 'Ref' + String(i).padStart(2, '0') + '-' + 'LongUnbrokenLabel'.repeat(4),
            operationId: randomUUID(),
          });
        await desktopCall(page, session, 'customFields.createDefinition', {
          name: { und: 'Related person' },
          targetType: 'speaker',
          fieldType: 'ref',
          cardinality: 'many',
          targetTypes: ['speaker'],
        });
        await page
          .getByRole('button', {
            name: zh ? '项目信息' : 'Project details',
            exact: true,
          })
          .click();
        const workspace = page.locator('.info-workspace');
        const nav = workspace.locator(
          '.info-heading select:visible, #project-info-people-tab:visible',
        );
        await expect(nav).toBeVisible();
        if (await nav.evaluate((el) => el.tagName === 'SELECT')) await nav.selectOption('people');
        else await nav.click();
        await win.evaluate((w) => w.setContentSize(800, 600));
        await expect(page.locator('.app-left-rail-pane-toggle')).toHaveAttribute(
          'aria-expanded',
          'false',
        );
        await workspace.locator('.directory-choice:visible').first().click();
        const content = workspace.locator('.participant-content');
        await expect(content.locator('.directory-return')).toBeVisible();
        await content
          .locator('summary')
          .filter({ hasText: /自定义字段|Custom fields/ })
          .click();
        const opener = content.getByLabel(/^Related person/);
        await opener.click();
        const dialog = page.getByRole('dialog', {
          name: /^(Choose related objects|选择关联对象)$/,
        });
        const choices = dialog.getByRole('checkbox');
        const action = (name: RegExp) => dialog.getByRole('button', { name });
        const next = action(/^(Next|下一页)$/),
          prev = action(/^(Previous|上一页)$/),
          clear = action(/^(Clear selection|清除选择)$/);
        const apply = action(/^(Apply|应用)$/);
        const search = dialog.locator('#custom-reference-search');
        const checkBounds = async () => {
          await expect(dialog).toBeInViewport({ ratio: 1 });
          await expect
            .poll(() =>
              dialog.evaluate((el) =>
                [
                  el,
                  ...el.querySelectorAll(
                    '.creation-dialog-body, .creation-reference-list, .creation-history-actions, .creation-dialog-footer',
                  ),
                ].every((x) => x.scrollWidth <= x.clientWidth + 1),
              ),
            )
            .toBe(true);
        };
        await expect(choices).toHaveCount(50);
        await expect(search).toBeFocused();
        await checkBounds();
        await expect(prev).toBeDisabled();
        const first = choices.first();
        const key = await first.getAttribute('data-reference-key');
        await first.check();
        await expect(first).toBeFocused();
        await expect(next).toBeEnabled();
        // Fail only the next page, retaining the first choice in the draft.
        await app.evaluate((main) => {
          const handlers = (main as unknown as IpcHost).ipcMain._invokeHandlers;
          const original = handlers.get('desktop:call')!;
          handlers.set('desktop:call', async (...args) => {
            if (args[2] !== 'customFields.searchReferences') return original(...args);
            handlers.set('desktop:call', original);
            throw Error('Reference page unavailable');
          });
        });
        await next.press('Enter');
        const retry = action(/^(Retry|重试)$/);
        await expect(retry).toBeVisible();
        await expect(apply).toBeDisabled();
        await expect(retry).toBeFocused();
        await expect(choices).toHaveCount(0);
        await expect(retry).toHaveClass(/panel-button--subtle/);
        await checkBounds();
        await capturePanelThemes(dialog, 'reference-page-error');
        const releaseRetry = await holdNextPage(app);
        await retry.press('Enter');
        await expect(retry).toBeHidden();
        await expect(dialog).toBeFocused();
        await releaseRetry();
        await expect(choices).toHaveCount(4);
        await expect(first).toHaveAttribute('data-reference-key', key!);
        await expect(first).toBeChecked();
        await expect(next).toBeDisabled();
        await expect(choices.nth(1)).toBeFocused();
        await choices.nth(1).press('Space');
        await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(2);
        await expect(prev).toBeEnabled();
        await prev.press('Enter');
        await expect(choices).toHaveCount(51);
        await expect(choices.nth(2)).toBeFocused();
        await expect(dialog.getByRole('checkbox', { checked: true })).toHaveCount(2);
        await checkBounds();
        await capturePanelThemes(dialog, 'reference-long-list');
        // Removing a pinned choice from the other page must not drop focus to the document.
        await choices.nth(1).press('Space');
        await expect(choices).toHaveCount(50);
        await expect(search).toBeFocused();
        await expect(next).toBeEnabled();
        // Clearing changes the query key. The previous 50 rows remain visible
        // while paging is disabled, so their count cannot signal readiness.
        const releaseClear = await holdNextPage(app);
        await clear.press('Enter');
        await expect(clear).toBeDisabled();
        await expect(search).toBeFocused();
        await expect(choices).toHaveCount(50);
        await expect(next).toBeDisabled();
        await releaseClear();
        await expect(next).toBeEnabled();
        await next.press('Enter');
        await expect(choices).toHaveCount(3);
        await expect(choices.first()).toBeFocused();
        const releasePrevious = await holdNextPage(app);
        await prev.press('Enter');
        await expect(dialog).toBeFocused();
        await search.focus();
        await releasePrevious();
        await expect(choices).toHaveCount(50);
        await expect(search).toBeFocused();
        await expect(next).toBeEnabled();
        await next.press('Enter');
        await expect(choices).toHaveCount(3);
        await search.fill('Ref12');
        await expect(choices).toHaveCount(1);
        await expect(prev).toBeDisabled();
        await expect(search).toBeFocused();
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
        await expect(opener).toBeFocused();
      } catch (error) {
        await (await app.firstWindow()).screenshot({ path: test.info().outputPath('failure.png') });
        throw error;
      } finally {
        for (const p of app.windows())
          await (await app.browserWindow(p)).evaluate((w) => w.destroy());
        await app.close();
        fs.rmSync(root, { recursive: true, force: true });
        fs.rmSync(output, { recursive: true, force: true });
      }
    });
