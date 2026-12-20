import { expect, test } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { buildCreationTestApp } from './creation-test-app';
import { createParticipantProject } from './participant-project';
import { desktopCall, launch, restoreStartupSession } from './project-flow.fixtures';
import { setFontScale } from './participant-layout';
import { capturePanelThemes } from './panel-theme-capture';
import { projectInfoLayout } from './fieldwork-flags';
import type { IpcHost } from './fieldwork-interrupt';

if (
  process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1' &&
  projectInfoLayout &&
  process.env.VITE_DESKTOP_PARTICIPANTS_ENABLED === '1'
) {
  for (const locale of ['zh-CN', 'en-US'] as const) {
    test(`participant profiles material recovery ${locale}`, async () => {
      const zh = locale === 'zh-CN';
      const root = fs.mkdtempSync(path.join(tmpdir(), 'material-recovery-'));
      const output = path.resolve('tmp', 'recovery-' + randomUUID());
      const parent = path.join(root, 'projects');
      fs.mkdirSync(parent);
      const entry = await buildCreationTestApp(output);
      const app = await launch(
        'material-recovery',
        path.join(root, 'profile'),
        undefined,
        undefined,
        locale,
        entry,
      );
      try {
        const page = await app.firstWindow();
        const win = await app.browserWindow(page);
        await win.evaluate((w) => w.setContentSize(1440, 900));
        await createParticipantProject(app, page, parent, zh);
        await setFontScale(page, 140);
        const session = await restoreStartupSession(page);
        const create = (method: string, fields: object) =>
          desktopCall<{ id: string }>(page, session, method, {
            ...fields,
            operationId: randomUUID(),
          });
        const person = await create('speakers.create', { name: 'Nima' });
        const names = Array.from(
          { length: 6 },
          (_, i) => 'Transcription' + i + '-LongEnglishMaterialTitle'.repeat(5),
        );
        const ids = [];
        for (const name of names)
          ids.push((await create('manuscripts.createText', { title: { und: name } })).id);
        // The role editor is not exposed. Use only this disposable project's material associations.
        const folder = fs
          .readdirSync(parent, { withFileTypes: true })
          .find((item) => item.isDirectory())!;
        const fixture = new DatabaseSync(path.join(parent, folder.name, 'project.sqlite'));
        try {
          const add = fixture.prepare(
            'INSERT INTO manuscript_people(owner_id,person_id) VALUES(?,?)',
          );
          for (const id of ids) add.run(id, person.id);
        } finally {
          fixture.close();
        }
        await page
          .getByRole('button', {
            name: zh ? '编辑项目 Fieldwork' : 'Edit project Fieldwork',
            exact: true,
          })
          .click();
        const workspace = page.locator('.info-workspace');
        const navigation = workspace.locator(
          '.info-heading select:visible, #project-info-people-tab:visible',
        );
        await expect(navigation).toBeVisible();
        // Materials are part of participants.detail. Fail that read, then go back to real SQLite.
        const restore = await app.evaluateHandle((main) => {
          const handlers = (main as unknown as IpcHost).ipcMain._invokeHandlers;
          const original = handlers.get('desktop:call')!;
          handlers.set('desktop:call', async (...args) => {
            if (args[2] !== 'participants.detail') return original(...args);
            throw new Error('Detail unavailable');
          });
          return () => {
            handlers.set('desktop:call', original);
          };
        });
        if (await navigation.evaluate((el) => el.tagName === 'SELECT'))
          await navigation.selectOption('people');
        else await navigation.click();
        const content = workspace.locator('.participant-content');
        const retry = content
          .getByRole('alert')
          .getByRole('button', { name: zh ? '重试' : 'Retry' });
        await expect(retry).toHaveClass(/panel-button--subtle/);
        await expect(content.locator('.participant-materials')).toHaveCount(0);
        const initial = await retry.elementHandle();
        await retry.press('Enter');
        await initial.waitForElementState('hidden');
        await expect(retry).toBeFocused();
        await capturePanelThemes(content, 'material-error');
        await restore.evaluate((reset) => reset());
        await restore.dispose();
        await retry.press('Space');
        await expect(content.getByRole('heading', { name: 'Nima', exact: true })).toBeFocused();
        await expect(content.getByRole('alert')).toHaveCount(0);
        await win.evaluate((w) => w.setContentSize(800, 600));
        await expect.poll(() => page.evaluate(() => innerWidth)).toBe(800);
        await expect(page.locator('.app-left-rail-pane-toggle')).toHaveAttribute(
          'aria-expanded',
          'false',
        );
        const main = page.locator('.app-main');
        const inset = await main.evaluate((el) =>
          getComputedStyle(el).getPropertyValue('--side-pane-width').trim(),
        );
        await expect(main).toHaveCSS('padding-inline-start', inset);
        const choice = workspace.locator('.directory-choice').filter({ hasText: 'Nima' }).first();
        await choice.click();
        await expect(content.locator('.directory-return')).toBeFocused();
        const panel = content.locator('.participant-materials');
        const summary = panel.locator('summary');
        await summary.focus();
        await expect(summary).toBeFocused();
        await page.keyboard.press('Enter');
        await expect(panel.locator('details')).toHaveAttribute('open', '');
        const table = panel.getByRole('region');
        await table.evaluate(async (el) => {
          const disclosure = el.closest('details')!;
          await Promise.allSettled(
            disclosure.getAnimations({ subtree: true }).map((a) => a.finished),
          );
        });
        await table.focus();
        await expect(table).toBeFocused();
        // Chinese headings may fit. Where the table overflows, it must scroll independently.
        const overflow = await table.evaluate((el) => el.scrollWidth > el.clientWidth);
        if (!zh) expect(overflow).toBe(true);
        if (overflow) {
          await page.keyboard.press('ArrowRight');
          await expect.poll(() => table.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
        }
        expect(await content.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
          true,
        );
        const labels = table.locator('tbody td:first-child');
        await expect(labels).toHaveCount(5);
        const first = await labels.allTextContents();
        const next = panel.getByRole('button', { name: zh ? '下一页' : 'Next', exact: true });
        const previous = panel.getByRole('button', {
          name: zh ? '上一页' : 'Previous',
          exact: true,
        });
        await next.press('Enter');
        await expect(previous).toBeFocused();
        await expect.poll(() => table.evaluate((el) => el.scrollLeft)).toBe(0);
        await expect(labels).toHaveCount(1);
        expect([...first, ...(await labels.allTextContents())].sort()).toEqual(names.sort());
        await expect(panel.getByRole('status')).toContainText('6 – 6 / 6');
        await capturePanelThemes(panel, 'material-recovery');
        await previous.press('Space');
        await expect(next).toBeFocused();
        await expect(labels).toHaveText(first);
        await next.press('Enter');
        await expect(labels).toHaveCount(1);
        await table.getByRole('tab').first().press('ArrowRight');
        const selected = table.getByRole('tab', { selected: true });
        await expect(selected).toBeFocused();
        await expect(selected).toHaveAttribute('id', 'participant-material-manuscript-tab');
        await expect(labels).toHaveCount(5);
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
  }
}
