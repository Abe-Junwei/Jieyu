import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page, type Locator, type ElectronApplication } from '@playwright/test';
import {
  chosenSessionId,
  clipLayer,
  desktopCall,
  launch,
  rememberChosenSession,
  stubFolderDialog,
  waitForAudio,
} from './project-flow.fixtures';
import { interruptSave } from './fieldwork-interrupt';
import { capturePanelThemes } from './panel-theme-capture';
async function confirmComposition(view: Page, search: Locator, candidate: Locator) {
  await search.focus();
  const input = await view.context().newCDPSession(view);
  try {
    await input.send('Input.imeSetComposition', {
      text: 'Ada',
      selectionStart: 3,
      selectionEnd: 3,
    });
    await expect(search).toHaveValue('Ada');
    await expect(candidate).toBeVisible();
    await expect(candidate).toBeEnabled();
    await search.evaluate((field) => {
      field.addEventListener(
        'keydown',
        (event) => {
          field.setAttribute('data-composing-key', String((event as KeyboardEvent).isComposing));
        },
        { once: true },
      );
    });
    await search.press('Enter');
    await expect(search).toHaveAttribute('data-composing-key', 'true');
    await expect(search).toBeFocused();
    await expect(candidate).not.toBeChecked();
    await input.send('Input.insertText', { text: '阿达' });
    await expect(search).toHaveValue('阿达');
  } finally {
    await input.detach();
  }
  await search.fill('');
}

type Row = {
  id: string;
  speakerId: string | null;
  recipientIds: string[];
  audience: string | null;
  startMs: number;
};
const enabled =
  process.env.VITE_DESKTOP_INTERLOCUTORS_ENABLED === '1' &&
  process.env.VITE_DESKTOP_PARTICIPANTS_ENABLED === '1' &&
  process.env.VITE_DESKTOP_TRANSCRIPTION_BATCH_EDITING_ENABLED === '1';
if (enabled)
  for (const locale of ['zh-CN', 'en-US'] as const)
    test(`interlocutor assignment ${locale}`, async () => {
      const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
      if (!folder) throw Error('missing fixture');
      const project = mkdtempSync(join(tmpdir(), 'jieyu-interlocutors-'));
      cpSync(folder, project, { recursive: true });
      rmSync(join(project, '.jieyu.lock'), { force: true, recursive: true });
      let app: ElectronApplication | undefined;
      let page: Page;
      let sessionId: string;
      const start = async () => {
        app = await launch('interlocutor-assignment', undefined, undefined, undefined, locale);
        await stubFolderDialog(app, project);
        await rememberChosenSession(app);
        page = await app.firstWindow();
        await page.setViewportSize({ width: 1440, height: 900 });
        await page
          .locator('main')
          .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
          .click();
        sessionId = await chosenSessionId(app);
        return page;
      };
      try {
        const view = await start();
        const { layerId } = await clipLayer(view, sessionId!);
        await desktopCall(view, sessionId!, 'units.create', {
          layerId,
          startMs: 800,
          endMs: 1250,
          text: 'third',
          operationId: crypto.randomUUID(),
        });
        const read = async () =>
          (await desktopCall<Row[]>(page, sessionId, 'units.list', { layerId })).sort(
            (a, b) => a.startMs - b.startMs,
          );
        const rows = await read();
        expect(rows).toHaveLength(3);
        const person = async (name: string) =>
          (
            await desktopCall<{ id: string }>(page, sessionId, 'speakers.create', {
              name,
              operationId: crypto.randomUUID(),
            })
          ).id;
        const ada = await person('Ada');
        const lee = await person('Lee');
        await view.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
        const card = (n: number) =>
          view.locator('.timeline-annotation[data-unit-id="' + rows[n]!.id + '"]').first();
        const picker = view.locator('.interlocutor-picker');
        const entry = (id: string) => picker.locator('[data-person-id="' + id + '"]');
        const open = async (n: number, recipient: boolean) => {
          await card(n).click({ button: 'right' });
          await view.getByRole('menuitem', { name: /^(Interlocutor|会话人)$/ }).press('ArrowRight');
          await view
            .getByRole('menuitem', {
              name: recipient ? /^(Addressee|受话人)$/ : /^(Speaker|说话人)$/,
            })
            .press('ArrowRight');
          await expect(entry(ada)).toBeVisible();
        };
        const dismiss = async () => {
          if (await picker.isVisible()) await picker.locator('input').press('Escape');
          await expect(picker).toBeHidden();
        };
        const check = async (
          n: number,
          ids: string[],
          speakerId: string | null = null,
          audience: string | null = null,
        ) => {
          await expect
            .poll(async () => {
              const r = (await read())[n]!;
              return [r.speakerId, [...r.recipientIds].sort(), r.audience];
            })
            .toEqual([speakerId, [...ids].sort(), audience]);
        };
        await waitForAudio(view);
        await view.context().setOffline(true);
        await expect.poll(() => view.evaluate(() => navigator.onLine)).toBe(false);
        await open(0, true);
        const search = picker.locator('input');
        const layer = await desktopCall<{ metadata: { manuscriptId: string } }>(
          view,
          sessionId!,
          'layers.metadata.get',
          { id: layerId },
        );
        const history = async () =>
          (
            await desktopCall<{ undo: { frameId: string }[] }>(view, sessionId!, 'history.state', {
              scopeId: 'manuscript/' + layer.metadata.manuscriptId,
            })
          ).undo.map((frame) => frame.frameId);
        const initial = await history();
        await confirmComposition(view, search, entry(ada));
        await check(0, []);
        await interruptSave(app!, 'before', 'speakers.assign');
        await entry(ada).click();
        const retry = view.getByRole('button', { name: /^(重试|Retry)$/ });
        await expect(retry).toBeVisible();
        await check(0, []);
        expect(await history()).toEqual(initial);
        await retry.click();
        await check(0, [ada]);
        await expect(entry(ada)).toBeChecked();
        expect(await history()).toHaveLength(initial.length + 1);
        await interruptSave(app!, 'after', 'speakers.assign');
        await entry(lee).click();
        const inspect = view.getByRole('button', { name: /^(查询保存结果|Check save result)$/ });
        await expect(inspect).toBeVisible();
        await check(0, [ada, lee]);
        const committed = await history();
        expect(committed).toHaveLength(initial.length + 2);
        await inspect.click();
        await expect(inspect).toBeHidden();
        await expect(entry(lee)).toBeChecked();
        expect(await history()).toEqual(committed);
        await search.fill('nobody');
        await search.press('ArrowDown');
        await search.press('Enter');
        await expect(search).toBeFocused();
        await check(0, [ada, lee]);
        await search.fill('');
        await capturePanelThemes(picker, 'interlocutor-recipients');
        const everyone = picker.getByRole('menuitemcheckbox', {
          name: /全体在场人员|Everyone present/,
        });
        await everyone.click();
        await check(0, [], null, 'everyone');
        await expect(everyone).toBeChecked();
        await everyone.click();
        await check(0, []);
        await expect(everyone).not.toBeChecked();
        await entry(ada).click();
        await check(0, [ada]);
        await dismiss();
        await open(0, false);
        await capturePanelThemes(picker, 'interlocutor-speaker');
        await entry(ada).click();
        const conflict = view.locator('.interlocutor-conflict');
        const confirm = view.getByRole('button', { name: /^(确认改派|Confirm reassignment)$/ });
        await expect(confirm).toBeVisible();
        await capturePanelThemes(conflict, 'interlocutor-reassign');
        await view.keyboard.press('Escape');
        await check(0, [ada]);
        await expect(entry(ada)).toBeFocused();
        await entry(ada).click();
        await confirm.click();
        await check(0, [], ada);
        await expect(picker).toBeHidden();
        await open(0, true);
        await entry(ada).click();
        await confirm.click();
        await check(0, [ada]);
        await expect(entry(ada)).toBeChecked();
        await dismiss();
        const badge = card(0).locator('.timeline-annotation-addressee');
        await expect(badge).toBeVisible();
        await badge.click();
        await expect(entry(ada)).toBeChecked();
        await capturePanelThemes(card(0), 'interlocutor-badge');
        await dismiss();
        await card(0).click();
        const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
        await view.keyboard.press(modifier + '+z');
        await check(0, [], ada);
        await view.keyboard.press(modifier + '+Shift+z');
        await check(0, [ada]);
        await open(2, false);
        await entry(lee).click();
        await check(2, [], lee);
        await expect(picker).toBeHidden();
        await card(0).click();
        await card(2).click({ modifiers: ['Shift'] });
        await expect(view.locator('.selected-interlocutor-row')).toHaveCount(3);
        await capturePanelThemes(view.locator('.selected-interlocutors'), 'interlocutor-selected');
        await open(1, true);
        await expect(entry(ada)).toHaveAttribute('aria-checked', 'mixed');
        await capturePanelThemes(picker, 'interlocutor-mixed');
        await entry(ada).click();
        await check(1, [ada]);
        await check(2, [ada], lee);
        await expect(entry(ada)).toBeChecked();
        await entry(lee).click();
        const locate = view.getByRole('button', { name: /^(定位冲突语段|Locate conflicts)$/ });
        await expect(locate).toBeVisible();
        await check(0, [ada]);
        await check(1, [ada]);
        await check(2, [ada], lee);
        const audio = view.locator('audio');
        await audio.evaluate(async (el: HTMLAudioElement) => {
          el.currentTime = 0;
          await el.play();
        });
        const playback = () =>
          audio.evaluate((el: HTMLAudioElement) => ({ paused: el.paused, time: el.currentTime }));
        await expect.poll(async () => (await playback()).time).toBeGreaterThan(0.04);
        expect((await playback()).paused).toBe(false);
        await locate.click();
        await expect.poll(async () => (await playback()).paused).toBe(true);
        await expect
          .poll(async () => (await playback()).time)
          .toBeCloseTo(rows[2]!.startMs / 1000, 2);
        await capturePanelThemes(
          view.locator('section.interlocutor-conflict'),
          'interlocutor-locate',
        );
        await view.getByRole('button', { name: /^(单独改派|Reassign segment)$/ }).click();
        await confirm.click();
        await check(2, [ada, lee]);
        await expect(view.locator('section.interlocutor-conflict')).toContainText('1 / 1');
        await view.keyboard.press(modifier + '+z');
        await check(2, [ada], lee);
        await expect(view.locator('section.interlocutor-conflict')).toContainText('0 / 1');
        await view.getByRole('button', { name: /^(返回原选择|Return to selection)$/ }).click();
        await dismiss();
        await open(1, true);
        await picker.getByRole('menuitem', { name: /^(管理参与者|Manage participants)$/ }).click();
        const workspace = view.locator('.info-workspace');
        await expect(workspace.locator('.participant-content')).toBeVisible();
        await capturePanelThemes(workspace, 'interlocutor-directory');
        await workspace
          .locator('.participant-directory .directory-choice')
          .filter({ hasText: 'Lee' })
          .first()
          .click();
        const materials = workspace.locator('.participant-materials');
        await materials.locator('summary').click();
        const spoken = materials.getByRole('button', { name: /说话语段|spoken segments/ });
        await expect(spoken).toBeVisible();
        await spoken.scrollIntoViewIfNeeded();
        await capturePanelThemes(workspace, 'interlocutor-materials');
        await spoken.click();
        await expect(workspace).toBeHidden();
        const back = view.getByRole('button', { name: /^(返回人物档案|Back to profile)$/ });
        await expect(back).toBeVisible();
        await expect(view.locator('.desktop-tx-segment__item')).toHaveCount(1);
        await capturePanelThemes(
          view.locator('.desktop-tx-context').first(),
          'interlocutor-filter',
        );
        await view.locator('.desktop-tx-segment__funnel').click();
        const filters = view.locator('.desktop-tx-segment__menu');
        await expect(filters).toBeVisible();
        await capturePanelThemes(filters, 'interlocutor-choices');
        await view.keyboard.press('Escape');
        await back.click();
        await expect(workspace.locator('.participant-content h2')).toContainText('Lee');
        await expect(spoken).toBeInViewport();
        await workspace
          .locator('.participant-directory .directory-choice')
          .filter({ hasText: 'Ada' })
          .first()
          .click();
        await expect(workspace.locator('.participant-content h2')).toContainText('Ada');
        if (!(await materials.locator('table').isVisible()))
          await materials.locator('summary').click();
        await materials.getByRole('button', { name: /受话语段|addressed segments/ }).click();
        await expect(view.locator('.desktop-tx-segment__item')).toHaveCount(3);
        await view.locator('.desktop-tx-segment__item .desktop-tx-context__row').first().focus();
        const preview = view.locator('.desktop-tx-segment__preview');
        await expect(preview).toContainText('Ada');
        await capturePanelThemes(preview, 'interlocutor-preview');
        await view.setViewportSize({ width: 800, height: 600 });
        await back.click();
        await expect(workspace.locator('.participant-content h2')).toContainText('Ada');
        await expect(workspace.locator('.participant-content')).toBeVisible();
        await expect(materials.locator('table')).toBeVisible();
        await capturePanelThemes(workspace, 'interlocutor-return');
        await workspace.locator('.info-heading button.icon-btn').click();
        await expect(workspace).toBeHidden();
        await app!.close();
        await start();
        await check(0, [ada]);
        await check(1, [ada]);
        await check(2, [ada], lee);
      } finally {
        await app?.close();
        rmSync(project, { recursive: true, force: true });
      }
    });
