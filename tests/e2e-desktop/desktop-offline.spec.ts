import { participantsEnabled } from './fieldwork-flags';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import {
  chosenSessionId,
  clipLayer,
  desktopCall,
  launch,
  rememberChosenSession,
  stubFolderDialog,
  waitForAudio,
} from './project-flow.fixtures';

type Row = {
  id: string;
  speakerId: string | null;
  recipientIds: string[];
  audience: string | null;
  startMs: number;
  endMs: number;
  text: string;
};

async function network(page: Page, offline: boolean) {
  await page.context().setOffline(offline);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(!offline);
  await expect(page.getByTestId('app-offline-status')).toHaveCount(offline ? 1 : 0);
}

if (
  process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1' &&
  process.env.VITE_DESKTOP_INTERLOCUTORS_ENABLED === '1' &&
  participantsEnabled &&
  process.env.VITE_DESKTOP_TRANSCRIPTION_BATCH_EDITING_ENABLED === '1'
)
  for (const locale of ['en-US', 'zh-CN'] as const)
    test(`desktop offline local reads ${locale}`, async () => {
      const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
      if (!folder) throw Error('missing fixture');
      const project = mkdtempSync(join(tmpdir(), 'jieyu-offline-'));
      cpSync(folder, project, { recursive: true });
      rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
      let app: ElectronApplication | undefined;
      async function openProject() {
        app = await launch('offline', undefined, undefined, undefined, locale);
        await stubFolderDialog(app, project);
        await rememberChosenSession(app);
        const page = await app.firstWindow();
        await page.setViewportSize({ width: 1440, height: 900 });
        const open = page
          .locator('main')
          .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ });
        await expect(open).toBeVisible();
        // In development only, supply bundled scripts from Vite. No project
        // read, media request or external service can pass through this route.
        const origin = new URL(page.url());
        if (origin.hostname === '127.0.0.1') {
          await page.route(origin.origin + '/**', async (route) => {
            if (route.request().resourceType() !== 'script') return route.continue();
            await route.fulfill({ response: await route.fetch({ maxRedirects: 0 }) });
          });
        }
        await network(page, true);
        await open.click();
        const session = await chosenSessionId(app);
        await expect(page.locator('.desktop-dashboard h1')).toBeVisible();
        const { layerId } = await clipLayer(page, session);
        const read = async () =>
          (await desktopCall<Row[]>(page, session, 'units.list', { layerId })).sort(
            (a, b) => a.startMs - b.startMs,
          );
        return { page, session, read, layerId };
      }
      try {
        const { page, session, read, layerId } = await openProject();
        const { metadata } = await desktopCall<{ metadata: { manuscriptId: string } }>(
          page,
          session,
          'layers.metadata.get',
          { id: layerId },
        );
        const history = () =>
          desktopCall(page, session, 'history.state', {
            scopeId: 'manuscript/' + metadata.manuscriptId,
          });
        const original = await read();
        expect(original).toHaveLength(2);
        const create = async (name: string) =>
          (
            await desktopCall<{ id: string }>(page, session, 'speakers.create', {
              name,
              operationId: crypto.randomUUID(),
            })
          ).id;
        const a = await create('Ada'),
          b = await create('Lee'),
          c = await create('Morgan');
        await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
        await waitForAudio(page);
        const card = (n: number) =>
          page.locator('.timeline-annotation[data-unit-id="' + original[n]!.id + '"]').first();
        const picker = page.locator('.interlocutor-picker');
        const entry = (id: string) => picker.locator('[data-person-id="' + id + '"]');
        const menu = async (n: number, recipient = false) => {
          await card(n).click({ button: 'right' });
          await page.getByRole('menuitem', { name: /^(Interlocutor|会话人)$/ }).press('ArrowRight');
          await page
            .getByRole('menuitem', {
              name: recipient ? /^(Addressee|受话人)$/ : /^(Speaker|说话人)$/,
            })
            .press('ArrowRight');
          await expect(entry(a)).toBeVisible();
        };
        const speaker = async (n: number, id: string) => {
          await menu(n);
          await entry(id).click();
          await expect(picker).toBeHidden();
        };
        const states = async () => (await read()).map((row) => [row.speakerId, row.recipientIds]);
        const label = (n: number) => card(n).locator('[data-person-role="speaker"]');
        await speaker(0, a);
        await expect(label(0)).toHaveText('Ada');
        await menu(0, true);
        await entry(b).click();
        await expect(entry(b)).toBeChecked();
        await entry(c).click();
        await expect(entry(c)).toBeChecked();
        const confirm = page.getByRole('button', { name: /^(确认改派|Confirm reassignment)$/ });
        const first = async (
          speakerId: string | null,
          recipientIds: string[],
          audience: string | null = null,
        ) =>
          expect
            .poll(async () => {
              const row = (await read())[0]!;
              return [row.speakerId, [...row.recipientIds].sort(), row.audience];
            })
            .toEqual([speakerId, [...recipientIds].sort(), audience]);
        await first(a, [b, c]);
        await entry(a).click();
        await expect(confirm).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(entry(a)).toBeFocused();
        await first(a, [b, c]);
        await entry(a).click();
        await confirm.click();
        await first(null, [b, c, a]);
        await picker.locator('input').press('Escape');
        await menu(0);
        await entry(b).click();
        await confirm.click();
        await expect(label(0)).toHaveText('Lee');
        await first(b, [c, a]);
        await menu(0);
        await entry(a).click();
        await confirm.click();
        await expect(label(0)).toHaveText('Ada');
        await first(a, [c]);
        await menu(0, true);
        await picker.getByRole('menuitemradio', { name: /全体在场人员|Everyone present/ }).click();
        await first(a, [], 'everyone');
        await entry(b).click();
        await first(a, [b]);
        await picker.getByRole('menuitemradio', { name: /^(不明确|Unknown)$/ }).click();
        await first(a, [], 'unknown');
        await entry(b).click();
        await first(a, [b]);
        await entry(c).click();
        await first(a, [b, c]);
        await picker.getByRole('menuitem', { name: /清除受话人|Clear addressees/ }).click();
        await first(a, []);
        await entry(b).click();
        await expect(entry(b)).toBeChecked();
        await picker.locator('input').press('Escape');
        await expect.poll(states).toEqual([
          [a, [b]],
          [null, []],
        ]);
        await expect(card(0).locator('[data-person-role="addressee"]')).toHaveText('Lee');
        const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
        await menu(0);
        await picker
          .getByRole('menuitem', {
            name: /清除说话人|清除发话人|Clear speaker/i,
          })
          .click();
        await expect(picker).toBeHidden();
        await first(null, [b]);
        const recipient = card(0).locator('[data-person-role="addressee"]');
        await expect(recipient).toHaveText('Lee');
        await recipient.focus();
        await page.keyboard.press(mod + '+z');
        await first(a, [b]);
        await expect(label(0)).toHaveText('Ada');
        await page.keyboard.press(mod + '+Shift+z');
        await first(null, [b]);
        await expect(recipient).toHaveText('Lee');
        const selectPair = async () => {
          await card(0).click();
          await card(1).click({ modifiers: ['Shift'] });
          await expect(page.locator('.selected-interlocutor-row')).toHaveCount(2);
        };
        await selectPair();
        await speaker(1, a);
        await expect.poll(states).toEqual([
          [a, [b]],
          [a, []],
        ]);
        await expect(label(1)).toHaveText('Ada');
        await card(0).click();
        await page.keyboard.press(mod + '+z');
        await expect.poll(states).toEqual([
          [null, [b]],
          [null, []],
        ]);
        await speaker(0, a);
        await expect(label(0)).toHaveText('Ada');
        await menu(1, true);
        await entry(a).click();
        await expect(entry(a)).toBeChecked();
        await picker.locator('input').press('Escape');
        await expect(card(1).locator('[data-person-role="addressee"]')).toHaveText('Ada');
        await speaker(1, b);
        await expect(label(1)).toHaveText('Lee');
        await selectPair();
        await speaker(1, c);
        const unified = [
          [c, [b]],
          [c, [a]],
        ];
        await expect.poll(states).toEqual(unified);
        await expect(label(0)).toHaveText('Morgan');
        await card(0).click();
        await page.keyboard.press(mod + '+z');
        await expect.poll(states).toEqual([
          [a, [b]],
          [b, [a]],
        ]);
        await expect(label(0)).toHaveText('Ada');
        await page.keyboard.press(mod + '+Shift+z');
        await expect.poll(states).toEqual(unified);
        await expect(label(1)).toHaveText('Morgan');
        const saved = await read();
        const frames = await history();
        await network(page, false);
        await expect(label(0)).toHaveText('Morgan');
        await network(page, true);
        await menu(0, true);
        await expect(entry(b)).toBeChecked();
        await picker.locator('input').press('Escape');
        expect(await read()).toEqual(saved);
        expect(await history()).toEqual(frames);
        await app!.close();
        const reopened = await openProject();
        expect(await reopened.read()).toEqual(saved);
        const bodies = (rows: Row[]) =>
          rows.map(({ id, startMs, endMs, text }) => [id, startMs, endMs, text]);
        expect(bodies(saved)).toEqual(bodies(original));
      } finally {
        await app?.close();
        rmSync(project, { recursive: true, force: true });
      }
    });
