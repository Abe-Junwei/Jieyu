import { participantsEnabled } from './fieldwork-flags';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page, type Locator, type ElectronApplication } from '@playwright/test';
import {
  expandContextPane,
  openWaveformZoom,
  chosenSessionId,
  clipLayer,
  desktopCall,
  launch,
  rememberChosenSession,
  stubFolderDialog,
  transcriptionMedia,
  waitForAudio,
} from './project-flow.fixtures';
import { setFontScale } from './participant-layout';
import { interruptSave, type IpcHost } from './fieldwork-interrupt';
import { capturePanelThemes } from './panel-theme-capture';
async function confirmComposition(view: Page, search: Locator, candidate: Locator) {
  await search.focus();
  await expect.poll(() => search.evaluate((el) => {
    const probe = document.createElement('span');
    probe.style.cssText = 'color: var(--text-secondary); box-shadow: 0 0 0 3px var(--focus-ring-soft)';
    el.after(probe);
    const actual = getComputedStyle(el);
    const expected = getComputedStyle(probe);
    const matches = actual.borderLeftColor === expected.color && actual.boxShadow === expected.boxShadow;
    probe.remove();
    return matches;
  })).toBe(true);
  const input = await view.context().newCDPSession(view);
  try {
    await input.send('Input.imeSetComposition', {
      text: '阿达',
      selectionStart: 2,
      selectionEnd: 2,
    });
    await expect(search).toHaveValue('阿达');
    await expect(search).toHaveRole('searchbox');
    await expect(search).toHaveAccessibleName(/^(搜索姓名、化名或编号|Name, alias or code)$/);
    await expect(candidate).toHaveRole('menuitemcheckbox');
    await expect(candidate).toHaveAccessibleName(/阿达/);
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
    // Inspect Chromium's accessibility tree as well as the DOM. This checks
    // what is exposed to assistive software, not the system reader's speech.
    const focusedNode = async () => {
      const { nodes } = await input.send('Accessibility.getFullAXTree');
      const node = nodes.find(
        (n) =>
          !n.ignored &&
          n.role?.value !== 'RootWebArea' &&
          n.properties?.some((p) => p.name === 'focused' && p.value.value === true),
      );
      return { role: node?.role?.value, name: node?.name?.value };
    };
    await expect.poll(focusedNode).toEqual({
      role: 'searchbox',
      name: expect.stringMatching(/^(搜索姓名、化名或编号|Name, alias or code)$/),
    });
    await search.press('ArrowDown');
    await expect(candidate).toBeFocused();
    await expect(candidate).not.toBeChecked();
    await expect
      .poll(focusedNode)
      .toEqual({ role: 'menuitemcheckbox', name: expect.stringContaining('阿达') });
    await candidate.press('ArrowLeft');
    await expect(search).toBeFocused();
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
  participantsEnabled &&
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
        const {
          metadata: { manuscriptId },
        } = await desktopCall<{ metadata: { manuscriptId: string } }>(
          view,
          sessionId!,
          'layers.metadata.get',
          { id: layerId },
        );
        const childLayer = await desktopCall<{ id: string }>(view, sessionId!, 'layers.create', {
          manuscriptId,
          key: 'inheritance-child',
          name: { und: 'Tree child' },
          tierType: 'time-subdivision',
          contentType: 'transcription',
          hosts: [{ hostLayerId: layerId }],
          operationId: crypto.randomUUID(),
        });
        const child = await desktopCall<Row>(view, sessionId!, 'units.create', {
          layerId: childLayer.id,
          parentUnitId: rows[2]!.id,
          startMs: 810,
          endMs: 1210,
          text: 'tree child',
          operationId: crypto.randomUUID(),
        });
        const inherited = () => desktopCall<Row>(page, sessionId, 'units.get', { id: child.id });
        const ada = await person('Ada');
        const lee = await person('Lee');
        const chinese = await person('阿达');
        await app!.evaluate((main) => {
          const handlers = (main as unknown as IpcHost).ipcMain._invokeHandlers;
          const call = handlers.get('desktop:call')!;
          (globalThis as { restoreList?: () => void }).restoreList = () => handlers.set('desktop:call', call);
          handlers.set('desktop:call', async (...args) => {
            if (args[2] === 'speakers.list') throw new Error('Temporary roster failure');
            return call(...args);
          });
        });
        await view.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
        const card = (n: number) =>
          view.locator('.timeline-annotation[data-unit-id="' + rows[n]!.id + '"]').first();
        const picker = view.locator('.interlocutor-picker');
        const entry = (id: string) => picker.locator('[data-person-id="' + id + '"]');
        let recoverRoster = true;
        const open = async (n: number, recipient: boolean) => {
          await card(n).click({ button: 'right' });
          await view.getByRole('menuitem', { name: /^(Interlocutor|会话人)$/ }).press('ArrowRight');
          await view
            .getByRole('menuitem', {
              name: recipient ? /^(Addressee|受话人)$/ : /^(Speaker|说话人)$/,
            })
            .press('ArrowRight');
          if (recoverRoster) {
            const retry = picker.getByRole('button', { name: /^(重试|Retry)$/ });
            await expect(retry).toBeVisible();
            await expect(entry(ada)).toHaveCount(0);
            await app!.evaluate(() => {
              const host = globalThis as { restoreList?: () => void };
              host.restoreList?.();
              delete host.restoreList;
            });
            await picker.locator('input').press('ArrowDown');
            await expect(retry).toBeFocused();
            await capturePanelThemes(picker, 'interlocutor-retry');
            await retry.press('Enter');
            await expect(picker.locator('input')).toBeFocused();
            recoverRoster = false;
          }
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
        await confirmComposition(view, search, entry(chinese));
        expect(await history()).toEqual(initial);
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
        await expect(
          picker.getByRole('status').filter({ hasText: /没有匹配的会话人|No matching people/ }),
        ).toBeVisible();
        await search.press('ArrowDown');
        await search.press('Enter');
        await expect(search).toBeFocused();
        await check(0, [ada, lee]);
        await search.fill('');
        await capturePanelThemes(picker, 'interlocutor-recipients');
        await dismiss();
        const recipients = card(0).locator('[data-person-role="addressee"]');
        await expect(recipients).toHaveText(/^(Ada|Lee) \+1$/);
        await recipients.hover();
        const tip = view.locator('.desktop-tx-person-tip');
        await expect(tip).toContainText('Ada');
        await expect(tip).toContainText('Lee');
        await expect(tip.locator('.desktop-tx-person-row > span')).toHaveCount(2);
        await view.screenshot({
          path: test.info().outputPath('roles-hover.png'),
          animations: 'disabled',
        });
        await recipients.press('Space');
        await expect(entry(lee)).toBeChecked();
        await expect(tip).toBeHidden();
        const everyone = picker.getByRole('menuitemradio', {
          name: /全体在场人员|Everyone present/,
        });
        await everyone.click();
        await check(0, [], null, 'everyone');
        await expect(everyone).toBeChecked();
        const rangeHistory = await history();
        await everyone.click();
        await expect(everyone).toBeChecked();
        await check(0, [], null, 'everyone');
        expect(await history()).toEqual(rangeHistory);
        await picker.getByRole('menuitem', { name: /清除受话人|Clear addressees/ }).click();
        await check(0, []);
        await expect(everyone).not.toBeChecked();
        await entry(ada).click();
        await check(0, [ada]);
        await dismiss();
        await open(0, false);
        await capturePanelThemes(picker, 'interlocutor-speaker');
        await entry(ada).click();
        const conflict = view.locator('.interlocutor-conflict-dialog');
        const confirm = view.getByRole('button', { name: /^(确认改派|Confirm reassignment)$/ });
        await expect(confirm).toBeVisible();
        await capturePanelThemes(conflict, 'interlocutor-reassign');
        // The portal can paint before the focus trap starts handling Escape.
        await expect(conflict.getByRole('button', { name: /^(取消|Cancel)$/ })).toBeFocused();
        await view.keyboard.press('Escape');
        await expect(conflict).toBeHidden();
        await check(0, [ada]);
        await expect(entry(ada)).toBeFocused();
        await entry(ada).click();
        await confirm.click();
        await check(0, [], ada);
        await expect(picker).toBeHidden();
        const speaker = card(0).locator('[data-person-role="speaker"]');
        await speaker.focus();
        await expect(tip).toContainText('Ada');
        await speaker.press('Enter');
        await expect(entry(ada)).toHaveAttribute('role', 'menuitemradio');
        await expect(entry(ada)).toBeChecked();
        await dismiss();
        await expect(speaker).toBeFocused();
        await speaker.click();
        await expect(entry(ada)).toBeChecked();
        await dismiss();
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
        // A second card click can enter text editing and consume the native undo.
        await badge.focus();
        await expect(badge).toBeFocused();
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
        await setFontScale(view, 140);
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
        const audio = transcriptionMedia(view);
        await audio.evaluate(async (el: HTMLMediaElement) => {
          el.currentTime = 0;
          await el.play();
        });
        const playback = () =>
          audio.evaluate((el: HTMLMediaElement) => ({ paused: el.paused, time: el.currentTime }));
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
        await expect
          .poll(async () => (await inherited()).recipientIds.sort())
          .toEqual([ada, lee].sort());
        await expect(view.locator('section.interlocutor-conflict')).toContainText('1 / 1');
        await view.keyboard.press(modifier + '+z');
        await check(2, [ada], lee);
        await expect(view.locator('section.interlocutor-conflict')).toContainText('0 / 1');
        await view.getByRole('button', { name: /^(返回原选择|Return to selection)$/ }).click();
        await dismiss();
        await expect(view.locator('.selected-interlocutor-row')).toHaveCount(3);
        for (const index of [0, 1, 2])
          await expect(card(index)).toHaveClass(/timeline-annotation-selected/);
        const pair = card(2);
        const top = pair.locator('[data-person-role="speaker"]');
        const bottom = pair.locator('[data-person-role="addressee"]');
        await expect(top).toBeVisible();
        await expect(bottom).toBeVisible();
        const a = (await top.boundingBox())!;
        const b = (await bottom.boundingBox())!;
        expect(a.height).toBeGreaterThanOrEqual(24);
        expect(b.y - a.y - a.height).toBeCloseTo(2, 0);
        expect(a.x).toBeCloseTo(b.x, 0);
        expect(a.width).toBeCloseTo(b.width, 0);
        await capturePanelThemes(pair, 'interlocutor-roles');
        await view.mouse.move(2, 2);
        await view.screenshot({
          path: test.info().outputPath('roles-full.png'),
          animations: 'disabled',
        });
        await expect.poll(inherited).toMatchObject({ speakerId: lee, recipientIds: [ada] });
        const sub = view.locator('.timeline-annotation[data-unit-id="' + child.id + '"]').first();
        await sub.locator('[data-person-role="addressee"]').click();
        await expect(entry(ada)).toHaveAttribute('aria-disabled', 'true');
        await expect(entry(ada)).toBeChecked();
        await dismiss();
        // The injected roster failure leaves a persistent alert over the narrow preview.
        const alert = view.locator('.transcription-toast.toast-error');
        if (await alert.isVisible()) {
          await expect(alert).toContainText(/层操作没有完成|The layer change did not finish/i);
          await alert.locator('.transcription-toast-close').click();
          await expect(alert).toBeHidden();
        }
        await inspectTimeline(view, card(0), pair);
        await open(1, true);
        await picker.getByRole('menuitem', { name: /^(管理参与者|Manage participants)$/ }).click();
        const workspace = view.locator('.info-workspace');
        await expect(workspace.locator('.participant-content')).toBeVisible();
        await expect(view.locator('.desktop-tx-text-tip')).toHaveCount(0);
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
        await expect(view.locator('.desktop-tx-segment__item')).toHaveCount(2);
        await expect(
          view.locator('.desktop-tx-segment__item').filter({ hasText: 'tree child' }),
        ).toHaveCount(1);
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
        await expect(view.locator('.desktop-tx-segment__item')).toHaveCount(4);
        await expect(
          view.locator('.desktop-tx-segment__item').filter({ hasText: 'tree child' }),
        ).toHaveCount(1);
        await view.locator('.desktop-tx-segment__item .desktop-tx-context__row').first().focus();
        const preview = view.locator('.desktop-tx-segment__preview');
        await expect(preview).toContainText('Ada');
        await capturePanelThemes(preview, 'interlocutor-preview');
        await view.setViewportSize({ width: 800, height: 600 });
        await expandContextPane(view);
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
        expect(await inherited()).toMatchObject({ speakerId: lee, recipientIds: [ada] });
      } finally {
        await app?.close();
        rmSync(project, { recursive: true, force: true });
      }
    });

const timelineExpect = expect.configure({ timeout: 4500 });
async function inspectTimeline(page: Page, first: Locator, pair: Locator) {
  const expect = timelineExpect;
  const ruler = page.locator('.desktop-tx-ruler');
  const band = page.locator('.desktop-tx-waveband');
  const inner = ruler.locator('.time-ruler-inner');
  const zoom = page.locator('.desktop-tx-zoom-pct');
  const slider = page.locator('.desktop-tx-zoom-slider');
  const check = async (height: number) => {
    await expect(ruler.locator('.time-ruler')).toHaveCSS('height', height + 'px');
    await expect(ruler.locator('.time-ruler-overview')).toHaveCSS('height', '4px');
    await expect
      .poll(() =>
        inner.evaluate((el) => {
          const area = el.getBoundingClientRect();
          const wave = document
            .querySelector('[data-testid="desktop-waveform"]')!
            .getBoundingClientRect();
          const head = document
            .querySelector('.desktop-tx-wave-playhead line')!
            .getBoundingClientRect();
          const labels = [...el.querySelectorAll('.time-ruler-label-text')].map((label) =>
            label.getBoundingClientRect(),
          );
          return (
            labels.length > 0 &&
            Math.abs(wave.left - area.left) < 1 &&
            Math.abs(head.bottom - wave.bottom) < 1 &&
            labels.every(
              (box, i) =>
                box.top >= area.top &&
                box.bottom <= area.bottom - 4 &&
                box.left >= area.left &&
                box.right <= area.right + 0.5 &&
                (!i || box.left >= labels[i - 1]!.right),
            )
          );
        }),
      )
      .toBe(true);
    const title = (await inner.boundingBox())!;
    expect((await first.boundingBox())!.y - title.y - title.height).toBeGreaterThanOrEqual(5.5);
  };
  await setFontScale(page, 100);
  await check(30);
  await capturePanelThemes(band, 'timeline-wave');
  await capturePanelThemes(ruler, 'timeline-ruler');
  await page.setViewportSize({ width: 800, height: 600 });
  await setFontScale(page, 140);
  // Restore the layer header to exercise the compact person preview at this width.
  const header = ruler.locator('.desktop-tx-header-fold');
  if ((await header.getAttribute('aria-expanded')) === 'false') await header.click();
  await expect(header).toHaveAttribute('aria-expanded', 'true');
  await check(38);
  await page.screenshot({ path: test.info().outputPath('timeline-narrow.png') });
  await expect(pair.locator('[data-person-role="speaker"]')).toBeHidden();
  await pair.focus();
  const preview = page.locator('.desktop-tx-people-preview');
  await expect(preview).toContainText(/Lee.*Ada.*third/s);
  await page.screenshot({
    path: test.info().outputPath('timeline-preview.png'),
    animations: 'disabled',
  });
  const who = preview.locator('[data-person-role="speaker"]');
  const to = preview.locator('[data-person-role="addressee"]');
  await page.keyboard.press('Tab');
  await expect(who).toBeFocused();
  await who.press('Enter');
  const menu = page.locator('.context-menu:not([inert]) .interlocutor-picker');
  await expect(menu).toBeVisible();
  await menu.locator('input').press('Escape');
  await expect(who).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(to).toBeFocused();
  await to.press('Space');
  await expect(menu).toBeVisible();
  await menu.locator('input').press('Escape');
  await expect(to).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(preview).toBeHidden();
  await expect(pair).toBeFocused();
  await pair.hover();
  await to.hover();
  await to.click();
  await expect(menu).toBeVisible();
  await menu.locator('input').press('Escape');
  await page.keyboard.press('Escape');
  await expect(preview).toBeHidden();
  await first.locator('.timeline-annotation-text').click();
  await expect(page.locator('.selected-interlocutors')).toBeHidden();
  await ruler.locator('.desktop-tx-header-fold').click();
  await check(38);
  await openWaveformZoom(page);
  for (const target of [200, 400]) {
    await slider.press('End');
    await expect(zoom).not.toHaveText('100%');
    const maximum = parseInt(await zoom.innerText(), 10);
    const position = Math.round((1000 * Math.log(target / 100)) / Math.log(maximum / 100));
    await slider.fill(String(position));
    await expect
      .poll(async () => Math.abs(parseInt(await zoom.innerText(), 10) - target))
      .toBeLessThanOrEqual(1);
    await slider.press('Escape');
    await check(38);
    const scroll = page.getByTestId('desktop-waveform').locator('[part="scroll"]');
    await scroll.evaluate((el) => {
      el.scrollLeft = 0;
    });
    await expect
      .poll(async () => Math.abs((await first.boundingBox())!.x - (await inner.boundingBox())!.x))
      .toBeLessThan(2);
    const box = (await first.boundingBox())!;
    await inner.click({ position: { x: box.width / 2, y: 12 } });
    await expect
      .poll(() => transcriptionMedia(page).evaluate((el: HTMLMediaElement) => el.currentTime))
      .toBeCloseTo(0.2, 2);
    await expect(ruler.locator('.time-ruler-label-text').filter({ hasText: '0:00.2' })).toBeVisible(
      { timeout: 2500 },
    );
    await page.mouse.move(2, 2);
    await expect(page.locator('.desktop-tx-text-tip')).toHaveCount(0);
    await page.screenshot({
      path: test.info().outputPath('timeline-' + target + '.png'),
      animations: 'disabled',
    });
    await openWaveformZoom(page);
  }
  await page.getByRole('button', { name: /^(Fit all|适应全部)$/ }).click();
  await slider.press('Escape');
  await ruler.locator('.desktop-tx-header-fold').click();
  await page.setViewportSize({ width: 1440, height: 900 });
  await setFontScale(page, 100);
}
