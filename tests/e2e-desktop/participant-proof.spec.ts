import { createParticipantProject } from './participant-project';
import { setFontScale } from './participant-layout';
import { participantsEnabled } from './fieldwork-flags';
import type { ParticipantDetail } from '../../src/db/desktop/participantTypes';
import { capturePanelThemes } from './panel-theme-capture';
import { test, expect } from '@playwright/test';
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { writeSilenceWav } from './manual-support';
import { createHash, randomUUID } from 'node:crypto';
import {
  launch,
  stubFolderDialog,
  restoreStartupSession,
  desktopCall,
} from './project-flow.fixtures';
import { buildCreationTestApp } from './creation-test-app';
import { dashboardEnabled } from './desktop-flags';

if (dashboardEnabled && participantsEnabled) {
  for (const locale of ['zh-CN', 'en-US'] as const)
    test(`participant local proof ${locale}`, async () => {
      const zh = locale === 'zh-CN';
      const root = fs.mkdtempSync(path.join(tmpdir(), 'jieyu-info-'));
      const output = path.resolve('tmp', 'info-' + randomUUID());
      const parent = path.join(root, 'projects');
      fs.mkdirSync(parent);
      const entry = await buildCreationTestApp(output);

      let app = await launch(
        'participant-proof',
        path.join(root, 'profile'),
        undefined,
        undefined,
        locale,
        entry,
      );
      try {
        const page = await app.firstWindow();
        const win = await app.browserWindow(page);
        await win.evaluate((w) => w.setContentSize(1560, 960));
        await createParticipantProject(app, page, parent, zh);
        await setFontScale(page, 140);
        await expect(page.locator('.desktop-dashboard h1')).toHaveCSS('font-size', '28px');
        const sessionId = await restoreStartupSession(page);
        const { id: speakerId } = await desktopCall<{ id: string }>(
          page,
          sessionId,
          'speakers.create',
          {
            name: 'Nima',
            operationId: randomUUID(),
          },
        );
        const call = <T>(method: string, args: unknown) =>
          desktopCall<T>(page, sessionId, method, args);
        const folder = path.join(
          parent,
          fs.readdirSync(parent, { withFileTypes: true }).find((entry) => entry.isDirectory())!
            .name,
        );
        const wav = path.join(folder, 'consent.wav');
        writeSilenceWav(wav);
        await call('media.create', {
          relpath: 'consent.wav',
          duration: 2,
          sha256: createHash('sha256').update(fs.readFileSync(wav)).digest('hex'),
        });

        await page.getByRole('button', { name: /^(项目信息|Project details)$/ }).click();
        const navigation = page.locator(
          '.info-heading select:visible, #project-info-people-tab:visible',
        );
        if (await navigation.evaluate((el) => el.tagName === 'SELECT'))
          await navigation.selectOption('people');
        else await navigation.click();
        const content = page.locator('.participant-content');
        await content
          .locator('summary')
          .filter({ hasText: /知情同意与授权|Consent and permissions/ })
          .click();
        const alias = content.getByLabel(zh ? '化名' : 'Pseudonym', { exact: true });
        const save = content.locator('[data-form-command=submit]');
        const add = content.getByRole('button', { name: /^(关联证明|Link evidence)$/ });
        const link = page.getByRole('dialog', { name: /^(关联授权证明|Link consent evidence)$/ });
        const choose = async (file: string) => {
          await add.click();
          await link.getByRole('tab', { name: /^(从本地添加|Local file)$/ }).click();
          await stubFolderDialog(app, file);
          await link.getByRole('button', { name: /^(选择文件|Choose file)$/ }).click();
        };
        const apply = link.getByRole('button', { name: /^(应用到草稿|Apply to draft)$/ });
        async function confirm() {
          await expect(apply).toBeDisabled();
          await link.getByRole('checkbox').check();
          await apply.click();
          await expect(link).toBeHidden();
        }
        const temp = () => fs.readdirSync(path.join(folder, 'attachments/tmp')).length;
        const file = path.join(root, 'signed.png');
        const bytes = Buffer.from(
          'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aizsAAAAASUVORK5CYII=',
          'base64',
        );
        fs.writeFileSync(file, bytes);
        const name = link.getByLabel(zh ? '文件名（必填）' : 'File name (required)');
        await choose(file);
        await expect(name).toHaveValue('signed.png');
        // Choosing a file replaces the focused control. Wait for the dialog to reclaim focus.
        await expect.poll(() => link.evaluate((el) => el.contains(document.activeElement))).toBe(true);
        await page.keyboard.press('Escape');
        await expect(link).toBeHidden();
        await expect.poll(temp).toBe(0);
        await choose(file);
        await confirm();
        await content.locator('[data-form-command=cancel]').click();
        await expect.poll(temp).toBe(0);
        const detail = () => call<ParticipantDetail>('participants.detail', { id: speakerId });
        expect((await detail()).assets).toHaveLength(1);
        // The profile remounts after cancellation. Wait for the new disclosure before toggling it.
        await expect(alias).toBeEnabled();
        const consent = content
          .locator('details')
          .filter({ has: page.locator('.participant-proof-header') });
        await expect(consent).toHaveCount(1);
        if (!(await consent.evaluate((el) => (el as HTMLDetailsElement).open)))
          await consent.locator('summary').first().click();
        await expect(consent).toHaveJSProperty('open', true);
        await expect(add).toBeVisible();
        await alias.fill('Lake');
        const copy = path.join(root, 'renamed.wav');
        fs.copyFileSync(wav, copy);
        await choose(copy);
        const reuse = link.getByRole('button', { name: /^(复用已有原件|Reuse original)$/ });
        await expect(reuse).toBeVisible();
        await expect(link.getByRole('checkbox')).toHaveCount(0);
        await reuse.focus();
        await capturePanelThemes(link, 'participant-local-duplicate');
        await reuse.click();
        await link.getByLabel(zh ? '开始时间' : 'Start time').fill('00:00:00.500');
        await link.getByLabel(zh ? '结束时间' : 'End time').fill('00:00:01.250');
        await link.getByRole('checkbox').check();
        await stubFolderDialog(app, null);
        await link.getByRole('button', { name: /^(重新选择|Choose another file)$/ }).click();
        await expect(link.getByRole('checkbox')).toBeChecked();
        await expect(link.getByLabel(zh ? '开始时间' : 'Start time')).toHaveValue('00:00:00.500');
        await link.getByRole('checkbox').uncheck();
        await capturePanelThemes(link, 'participant-local-reuse');
        await confirm();
        await win.evaluate((w) => w.setContentSize(800, 640));
        // Wait for the renderer to follow the native resize before targeting the next button.
        await expect.poll(() => page.evaluate(() => window.innerWidth)).toBe(800);
        await expect(content.locator('.participant-proof-list')).toContainText(
          /复用原件|Reusing original/,
        );
        await expect(alias).toHaveValue('Lake');
        await choose(file);
        await name.fill('Statement');
        await link.getByLabel(zh ? '来源（可选）' : 'Source (optional)').fill('Fieldwork');
        await expect
          .poll(() => link.evaluate((el) => el.scrollWidth - el.clientWidth))
          .toBeLessThanOrEqual(1);
        await capturePanelThemes(link, 'participant-local-new');
        await link.getByRole('checkbox').focus();
        await expect(link.getByRole('checkbox')).toBeInViewport();
        await capturePanelThemes(link, 'participant-local-confirm');
        await confirm();
        const table = content.locator('.participant-proof-list');
        await expect(table).toContainText(/待导入|Pending import/);
        await expect(table).toContainText(/复用原件|Reusing original/);
        await win.evaluate((w) => w.setContentSize(1560, 960));
        await table.scrollIntoViewIfNeeded();
        await capturePanelThemes(content, 'participant-local-pending');
        expect((await detail()).data.evidence).toHaveLength(0);
        fs.writeFileSync(file, 'changed');
        await save.click();
        const reselect = table.getByRole('button', {
          name: /^(重新选择|Choose another file) · Statement$/,
        });
        await expect(reselect).toBeVisible();
        expect((await detail()).assets).toHaveLength(1);
        await reselect.click();
        await capturePanelThemes(link, 'participant-local-stale');
        fs.writeFileSync(file, bytes);
        await stubFolderDialog(app, file);
        await link.getByRole('button', { name: /^(重新选择|Choose another file)$/ }).click();
        await expect(name).toHaveValue('Statement');
        await expect(link.getByLabel(zh ? '来源（可选）' : 'Source (optional)')).toHaveValue(
          'Fieldwork',
        );
        await confirm();
        await save.click();
        await expect.poll(temp).toBe(0);
        await expect.poll(async () => (await detail()).data.evidence.length).toBe(2);
        const saved = await detail();
        expect(saved.assets).toHaveLength(2);
        expect(saved.data.fields.pseudonym).toBe('Lake');
        expect(saved.data.evidence).toContainEqual(
          expect.objectContaining({ startMs: 500, endMs: 1250 }),
        );
        const scopeId = 'project/' + (await call<{ id: string }>('project.get', {})).id;
        for (const direction of ['undo', 'redo'] as const) {
          const book = await call<{
            revision: number;
            undo: { frameId: string }[];
            redo: { frameId: string }[];
          }>('history.state', { scopeId });
          await call('history.' + direction, {
            scopeId,
            frameId: book[direction].at(-1)!.frameId,
            revisions: { [scopeId]: book.revision },
            operationId: randomUUID(),
          });
          const after = await detail();
          expect(after.assets).toHaveLength(direction === 'undo' ? 1 : 2);
          expect(after.data.evidence).toEqual(direction === 'undo' ? [] : saved.data.evidence);
        }
        expect(fs.readFileSync(file)).toEqual(bytes);
        await page
          .locator('.info-workspace')
          .getByRole('button', { name: /^(关闭|Close)$/, exact: true })
          .first()
          .click();
        const origin = page.getByRole('tab', { name: /^(Transcripts|转写稿)$/ });
        await expect(origin).toBeVisible();
        // A second catalog record acquired an independent interest in the original.
        const fixture = new DatabaseSync(path.join(folder, 'project.sqlite'));
        const otherId = randomUUID();
        try {
          fixture
            .prepare(
              `INSERT INTO project_assets(id,file_id,display_name,created_at,updated_at)
           SELECT ?,file_id,'Second record',created_at,updated_at FROM project_assets WHERE display_name='Statement'`,
            )
            .run(otherId);
        } finally {
          fixture.close();
        }
        await origin.focus();
        await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
        const block = page.getByRole('dialog', {
          name: /^(无法撤销此次保存|Unable to undo this save)$/,
        });
        await expect(block).toContainText(/均未改变|are unchanged/);
        const close = block.getByRole('button', { name: /^(关闭|Close)$/ });
        await expect(close).toBeFocused();
        await capturePanelThemes(block, 'participant-proof-blocked');
        await close.press('Enter');
        await expect(origin).toBeFocused();
        expect((await detail()).data).toEqual(saved.data);
        const ids = [speakerId];
        for (const role of ['speaker', 'translator', 'interviewee']) {
          const blank = await call<ParticipantDetail>('participants.detail', { id: null });
          const created = await call<{ id: string }>('participants.save', {
            id: null,
            action: 'save',
            operationId: randomUUID(),
            basis: blank.basis,
            data: {
              ...blank.data,
              projectRoles: [role],
              fields: {
                code: blank.nextCode,
                pseudonym: role,
                schoolYears: 12.5,
              },
            },
          });
          ids.push(created.id);
        }
        const snapshot = async (view: typeof page, session: string) => {
          const read = (id: string | null) =>
            desktopCall<ParticipantDetail>(view, session, 'participants.detail', { id });
          const profiles = await Promise.all(ids.map(read));
          return {
            people: profiles.map(({ id, data }) => ({ id, data })),
            nextCode: (await read(null)).nextCode,
          };
        };
        const before = await snapshot(page, sessionId);
        expect(before.nextCode).toBe('P005');
        const history = await call<{ rows: unknown[] }>('history.readSummary', { scopeId });
        expect(history.rows.length).toBeGreaterThanOrEqual(4);
        await page.context().setOffline(true);
        await expect(page.getByTestId('app-offline-status')).toBeVisible();
        await page
          .locator('.dashboard-current-project .is-current .dashboard-opened-project-menu')
          .click();
        await page.locator('.dashboard-close-menu').getByRole('menuitem').click();
        await page
          .locator('.project-close-dialog')
          .getByRole('button', { name: /^(关闭项目|Close project)$/ })
          .click();
        await expect(page.locator('.desktop-recent-projects')).toBeVisible();
        for (const p of app.windows())
          await (await app.browserWindow(p)).evaluate((w) => w.destroy());
        await app.close();
        app = await launch(
          'participant-proof-restore',
          path.join(root, 'profile'),
          undefined,
          undefined,
          locale,
          entry,
        );
        const next = await app.firstWindow();
        const restored = await restoreStartupSession(next);
        // Finish loading the local renderer and its language bundle before simulating network loss.
        await expect(next.getByRole('heading', { name: 'Fieldwork', exact: true })).toBeVisible();
        await expect(
          next.getByRole('tab', { name: zh ? '转写稿' : 'Transcripts', exact: true }),
        ).toBeVisible();
        await next.context().setOffline(true);
        await expect(next.getByTestId('app-offline-status')).toBeVisible();
        expect(await snapshot(next, restored)).toEqual(before);
        expect(restored).not.toBe(sessionId);
        expect(await desktopCall(next, restored, 'history.readSummary', { scopeId })).toMatchObject(
          {
            current: null,
            rows: [],
          },
        );
        const reopened = await desktopCall<ParticipantDetail>(
          next,
          restored,
          'participants.detail',
          { id: speakerId },
        );
        expect(reopened.data).toEqual(saved.data);
        expect(reopened.assets.filter((a) => a.id !== otherId)).toEqual(saved.assets);
      } finally {
        for (const p of app.windows())
          await (await app.browserWindow(p)).evaluate((w) => w.destroy());
        await app.close();
        fs.rmSync(root, { recursive: true, force: true });
        fs.rmSync(output, { recursive: true, force: true });
      }
    });
}
