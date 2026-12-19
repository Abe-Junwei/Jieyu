import { capturePanelThemes } from './panel-theme-capture';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Locator, type Page } from '@playwright/test';
import type { UnitRecord } from '../../src/db/desktop/unitRecords';
import {
  chosenSessionId,
  clipLayer,
  desktopCall,
  documentAction,
  launch,
  openInterlocutorAssignment,
  openInterlocutorRole,
  rememberChosenSession,
  stubFolderDialog,
} from './project-flow.fixtures';

const formName = /^(Form comparison|形式对照)$/;
const noteText = 'Same manuscript note';

function menuItem(page: Page, name: RegExp) {
  return page.getByRole('menuitem', { name });
}

async function expectPeopleIcons(segment: Locator) {
  const people = segment.getByTestId('speaker-name');
  const speaker = people.locator('[data-person-role="speaker"]');
  const addressee = people.locator('[data-person-role="addressee"]');
  await expect(speaker).toHaveText('Long speaker name');
  await expect(addressee).toHaveText('Ada');
  await expect(speaker.locator('.lucide-speech')).toBeVisible();
  await expect(addressee.locator('.lucide-user-round')).toBeVisible();
  expect((await speaker.boundingBox())!.y).toBeLessThan((await addressee.boundingBox())!.y);
}

async function openSegmentMenu(anchor: Locator, name: RegExp) {
  await anchor.press('Shift+F10');
  const item = menuItem(anchor.page(), name);
  await expect(item).toBeVisible({ timeout: 5_000 });
  return item;
}

async function openForm(anchor: Locator, counterpart: string) {
  const page = anchor.page();
  const item = await openSegmentMenu(anchor, formName);
  const entries = await page.getByRole('menu').getByRole('menuitem').count();
  await page.keyboard.press('Home');
  for (let index = 1; index < entries; index++) {
    if (await item.evaluate((node) => node === document.activeElement)) break;
    await page.keyboard.press('ArrowDown');
  }
  await expect(item).toBeFocused({ timeout: 4_000 });
  await page.keyboard.press('ArrowRight');
  const entry = menuItem(page, new RegExp(`^ta.*${counterpart}$`));
  await expect(entry).toBeFocused({ timeout: 4_000 });
  await page.keyboard.press('Enter');
  const dialog = page.getByRole('dialog', { name: formName });
  const input = dialog.getByLabel(/^(Actual form|实际形式)$/);
  await expect(input).toHaveValue(counterpart);
  await expect(input).toBeFocused({ timeout: 4_000 });
  return { dialog, input };
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`shared segment badges across views ${locale}`, async () => {
    test.skip(
      ['false', '0'].includes(
        (process.env.VITE_DESKTOP_LAYER_RECORDS_ENABLED ?? '').trim().toLowerCase(),
      ) || process.env.VITE_DESKTOP_PAIRED_READING_V1_ENABLED === 'false',
      'requires layer records and paired reading',
    );
    const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!folder) throw new Error('desktop flow fixture is missing');
    const project = mkdtempSync(join(tmpdir(), 'jieyu-segment-badges-'));
    let app: ElectronApplication | undefined;
    try {
      cpSync(folder, project, { recursive: true });
      rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
      app = await launch('segment-badges-parity', undefined, undefined, undefined, locale);
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 950, height: 680 });
      await page.getByRole('button', { name: /^(Open folder|打开文件夹)$/ }).click();
      const session = await chosenSessionId(app);
      const { layerId } = await clipLayer(page, session);
      const body = 'ta naka';
      const { id } = await desktopCall<{ id: string }>(page, session, 'units.create', {
        layerId,
        startMs: 900,
        endMs: 980,
        text: body,
      });
      const target = { unitId: id, textLayerId: layerId };
      const read = () =>
        desktopCall<UnitRecord>(page, session, 'units.record.get', {
          ...target,
          includeForms: true,
        });
      const speaker = await desktopCall<{ id: string }>(page, session, 'speakers.create', {
        operationId: globalThis.crypto.randomUUID(),
        name: 'Long speaker name',
      });
      await desktopCall(page, session, 'speakers.assign', { unitIds: [id], speakerId: speaker.id });
      await desktopCall(page, session, 'notes.editUnits', {
        unitIds: [id],
        textLayerId: layerId,
        action: 'add',
        content: { und: noteText },
        category: 'comment',
      });
      await desktopCall(page, session, 'units.setCertainty', {
        unitIds: [id],
        textLayerId: layerId,
        value: 'certain',
      });
      const listener = await desktopCall<{ id: string }>(page, session, 'speakers.create', {
        name: 'Ada',
        operationId: crypto.randomUUID(),
      });
      await desktopCall(page, session, 'speakers.assign', {
        unitIds: [id],
        recipientIds: [listener.id],
        audience: null,
      });
      const identities = () => desktopCall(page, session, 'units.get', { id });
      const baseline = await read();
      if (!baseline.forms?.textId) throw new Error('transcription form carrier is missing');
      await desktopCall(page, session, 'units.record.update', {
        ...target,
        baseline,
        operationId: crypto.randomUUID(),
        patch: { ungrammatical: 'suspect' },
        formEdit: {
          type: 'save',
          id: crypto.randomUUID(),
          textId: baseline.forms.textId,
          revision: baseline.forms.revision,
          start: 0,
          end: 2,
          side: 'target',
          counterpart: 'te',
        },
      });

      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      const card = page.locator(`.timeline-annotation[data-unit-id="${id}"]`);
      const note = card.locator('.timeline-annotation-note-icon');
      const certainty = card.locator('.timeline-annotation-self-certainty');
      await expect(card).toBeVisible();
      expect((await card.boundingBox())!.width).toBeLessThan(96);
      await expect(note).toBeAttached();
      await expect(note).toBeHidden();
      await expect(certainty).toBeAttached();
      await expect(certainty).toBeHidden();

      await (await openSegmentMenu(card, /^(Add note|添加备注)$/)).press('Enter');
      const notes = page.getByRole('dialog');
      for (const meta of ['small', 'time']) {
        const line = notes.locator('.desktop-tx-notes__copy ' + meta).first();
        await expect(line).toHaveCSS('font-size', '12px');
        await expect(line).toHaveCSS('line-height', '18px');
      }
      await expect(notes.locator('.desktop-tx-notes__copy p').first()).toHaveCSS(
        'line-height',
        '24px',
      );
      await capturePanelThemes(notes, 'segment-notes');
      const noteActions = notes.locator('.desktop-tx-notes__more').first();
      await noteActions.click();
      const noteMenu = notes.getByRole('menu');
      const lastAction = noteMenu.getByRole('menuitem').last();
      await lastAction.hover();
      await expect(lastAction).toHaveCSS('outline-style', 'none');
      await page.keyboard.press('End');
      await expect(lastAction).toBeFocused();
      // Chromium snaps both dimensions to device pixels at the current display scale.
      const ring = await lastAction.evaluate((item) => {
        const probe = document.createElement('span');
        probe.style.outline = '1.5px solid var(--text-secondary)';
        probe.style.outlineOffset = '-1.5px';
        item.parentElement!.append(probe);
        const { outline, outlineOffset } = getComputedStyle(probe);
        probe.remove();
        return { outline, outlineOffset };
      });
      await expect(lastAction).toHaveCSS('outline', ring.outline);
      await expect(lastAction).toHaveCSS('outline-offset', ring.outlineOffset);
      await capturePanelThemes(noteMenu, 'note-actions');
      await page.keyboard.press('Escape');
      await expect(noteActions).toBeFocused();
      await expect(notes.getByText(noteText, { exact: true })).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(notes).toBeHidden();

      await (await openSegmentMenu(card, /^(Certainty|确信程度)$/)).press('ArrowRight');
      await expect(page.getByRole('menuitemradio', { name: /^(Certain|确定)$/ })).toBeChecked();
      await page.getByRole('menuitemradio', { name: /^(Uncertain|不确定)$/ }).click();
      await expect(card.locator('.timeline-annotation-self-certainty--uncertain')).toBeAttached({
        timeout: 5_000,
      });
      await (await openSegmentMenu(card, /^(Certainty|确信程度)$/)).press('ArrowRight');
      await expect(page.getByRole('menuitemradio', { name: /^(Uncertain|不确定)$/ })).toBeChecked();
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');

      await page.mouse.move(2, 2);
      await card.press('Shift+F10');
      await openInterlocutorAssignment(page, 'speaker');
      await expect(menuItem(page, /^Long speaker name\s+(current|当前)$/)).toBeVisible();
      for (let depth = 0; depth < 4; depth++) await page.keyboard.press('Escape');

      const listedSpeaker = async () => {
        const units = await desktopCall<{ id: string; speakerId: string | null }[]>(
          page,
          session,
          'units.list',
          { layerId },
        );
        return units.find((unit) => unit.id === id)?.speakerId;
      };
      await card.press('Shift+F10');
      await openInterlocutorRole(page, 'speaker');
      await menuItem(page, /^(Clear|清除)$/).press('Enter');
      await expect.poll(listedSpeaker).toBeNull();
      await expect(card.locator('[data-person-role="speaker"]')).toHaveCount(0);
      await card.press('Shift+F10');
      await openInterlocutorAssignment(page, 'speaker');
      await menuItem(page, /^Long speaker name$/).press('Enter');
      await expect.poll(listedSpeaker).toBe(speaker.id);
      await expect(card.locator('[data-person-role="speaker"]')).toHaveText('Long speaker name');

      await card.press('Shift+F10');
      await openInterlocutorAssignment(page, 'addressee');
      await expect(page.getByRole('menuitemcheckbox', { name: 'Ada', exact: true })).toBeChecked();
      await page
        .getByRole('menuitemcheckbox', { name: 'Long speaker name', exact: true })
        .press('Enter');
      const conflict = page.getByRole('dialog', { name: /^(Interlocutor|会话人)$/ });
      await expect(conflict).toBeVisible();
      expect(await identities()).toMatchObject({
        speakerId: speaker.id,
        recipientIds: [listener.id],
      });
      await conflict.getByRole('button', { name: /^(Reassign|改派)$/ }).click();
      // Park the pointer outside the next keyboard menu after dismissing the dialog.
      await page.mouse.move(2, 2);
      const both = [speaker.id, listener.id].sort();
      await expect.poll(identities).toMatchObject({ speakerId: null, recipientIds: both });
      await expect(card.locator('.timeline-annotation-addressee')).toHaveText(
        both.map((person) => (person === speaker.id ? 'Long speaker name' : 'Ada')).join(', '),
      );
      await card.press('Shift+F10');
      await openInterlocutorRole(page, 'addressee');
      await menuItem(page, /^(Clear|清除)$/).press('Enter');
      await expect.poll(identities).toMatchObject({ speakerId: null, recipientIds: [] });
      await expect(card.locator('.timeline-annotation-addressee')).toHaveCount(0);
      await card.press('Shift+F10');
      await openInterlocutorRole(page, 'addressee');
      await expect(menuItem(page, /^(Clear|清除)$/)).toBeDisabled();
      for (let depth = 0; depth < 3; depth++) await page.keyboard.press('Escape');

      const undo = process.platform === 'darwin' ? 'Meta+z' : 'Control+z';
      await page.keyboard.press(undo);
      await expect.poll(identities).toMatchObject({ speakerId: null, recipientIds: both });
      await expect(card.locator('.timeline-annotation-addressee')).toHaveText(
        both.map((person) => (person === speaker.id ? 'Long speaker name' : 'Ada')).join(', '),
      );
      await page.keyboard.press(undo);
      await expect
        .poll(identities)
        .toMatchObject({ speakerId: speaker.id, recipientIds: [listener.id] });
      await expect(card.locator('[data-person-role="speaker"]')).toHaveText('Long speaker name');
      await expect(card.locator('.timeline-annotation-addressee')).toHaveText('Ada');

      await (await openSegmentMenu(card, /^(Acceptability|合法性)$/)).press('ArrowRight');
      await expect(
        page.getByRole('menuitemradio', { name: /^(Questionable|可疑)$/ }),
      ).toBeChecked();
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');

      await card.press('Shift+F10');
      await openInterlocutorAssignment(page, 'addressee');
      await expect(menuItem(page, /^(Enter text…|自由输入…)$/)).toHaveCount(0);
      const selected = page.getByRole('menuitemcheckbox', { name: 'Ada', exact: true });
      await expect(selected).toBeChecked();
      await selected.focus();
      await expect(selected).toBeFocused();
      for (let depth = 0; depth < 4; depth++) await page.keyboard.press('Escape');
      await expect(selected).toBeHidden();
      await openForm(card, 'te');
      await page.keyboard.press('Escape');
      await expect(card).toBeFocused({ timeout: 4_000 });

      await page.getByRole('button', { name: /^(Parallel view|对读视图)$/ }).click();
      const paired = page.locator(`[data-paired-unit="${id}"]`);
      await expectPeopleIcons(paired);
      await expect(paired.locator('.timeline-annotation-grammar-mark')).toHaveAttribute(
        'data-mark',
        '?',
      );
      await expect(paired.locator('.desktop-paired-reading__note-mark')).toBeVisible();
      await expect(paired.locator('.timeline-annotation-self-certainty--uncertain')).toBeVisible();
      const pairedBody = paired.locator('button[data-form-body]');
      await expect(pairedBody).toHaveText(body);
      await expect(pairedBody.locator('.timeline-segment-form-mark')).toHaveCSS(
        'border-bottom-width',
        '0px',
      );
      const { dialog, input } = await openForm(pairedBody, 'te');
      await input.fill('tek');
      for (let index = 0; index < 3; index++) await page.keyboard.press('Tab');
      await expect(dialog.getByRole('button', { name: /^(Save|保存)$/ })).toBeFocused({
        timeout: 4_000,
      });
      await page.keyboard.press('Enter');
      await expect(dialog).toBeHidden();
      await expect(pairedBody).toBeFocused({ timeout: 4_000 });
      await expect.poll(read).toMatchObject({
        forms: { body, ranges: [{ selected: 'ta', counterpart: 'tek' }] },
      });

      await page.getByRole('button', { name: /^(Timeline view|时间轴视图)$/ }).click();
      await documentAction(page, /^(Unlink recording|解除录音关联)$/);
      await page
        .getByRole('dialog')
        .getByRole('button', { name: /^(Confirm unlink|确认解除)$/ })
        .click();
      await expect(card).toHaveAttribute('data-text-flow', 'wrap');
      await expectPeopleIcons(card);
      await expect(card.locator('.timeline-annotation-grammar-mark')).toHaveAttribute(
        'data-mark',
        '?',
      );
      await expect(note).toBeVisible({ timeout: 5_000 });
      await expect(card.locator('.timeline-annotation-self-certainty--uncertain')).toBeVisible();
      await expect(card.locator('.timeline-annotation-text')).toHaveText(body);
      await openForm(card, 'tek');
      await page.keyboard.press('Escape');
      await expect(card).toBeFocused({ timeout: 4_000 });
    } finally {
      await app?.close();
      rmSync(project, { recursive: true, force: true });
    }
  });
}
