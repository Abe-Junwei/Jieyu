import { test, expect as baseExpect, type Page } from '@playwright/test';
import { hourClip, hourNavigation, expectFocusedNode } from './timeline-navigation.fixtures';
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

async function seed(page: Page, session: string) {
  const { layerId } = await clipLayer(page, session);
  const manuscriptId = (
    await desktopCall<{ id: string; title: { und: string } }[]>(
      page,
      session,
      'manuscripts.list',
      {},
    )
  ).find((m) => m.title.und === 'Clip')!.id;
  const units = await desktopCall<{ id: string; text: string }[]>(page, session, 'units.list', {
    layerId,
  });
  await desktopCall(page, session, 'units.createUntimed', {
    layerId,
    afterIds: [units[0]!.id],
    texts: ['Pending A', 'Pending B'],
  });
  const point = await desktopCall<{ id: string }>(page, session, 'layers.create', {
    manuscriptId,
    key: 'nav-point',
    name: { und: 'Events' },
    tierType: 'time-aligned',
    contentType: 'point',
  });
  for (const ms of [180, 680])
    await desktopCall(page, session, 'points.create', {
      layerId: point.id,
      timeMs: ms,
      label: 'Event ' + ms,
    });
  const doc = await desktopCall<{ id: string }>(page, session, 'manuscripts.createText', {
    title: { und: 'Notebook' },
  });
  const layer = await desktopCall<{ id: string }>(page, session, 'layers.create', {
    manuscriptId: doc.id,
    key: 'nav-text',
    name: { und: 'Notes' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  });
  await desktopCall(page, session, 'units.createUntimed', {
    layerId: layer.id,
    texts: Array.from({ length: 55 }, (_, i) => 'Paragraph ' + (i + 1)),
  });
  return layerId;
}

async function checkMixed(page: Page) {
  const { go, press, shot } = keys(page);
  const cards = page.locator('.desktop-tx-lane .timeline-annotation[data-unit-id]');
  const one = cards.first(),
    two = cards.last();
  const pending = page.locator('.desktop-tx-alignment-row .desktop-tx-alignment-content');
  const pins = page.locator('.desktop-tx-pin__mark');
  const time = () =>
    transcriptionMedia(page).evaluate((el: HTMLMediaElement) => el.currentTime);
  const before = await time();
  await go(one);
  await expect(one).toHaveAccessibleDescription(/第 1 段.*00:00:00/);
  await press('PageDown');
  await expect(two).toBeFocused();
  await press('PageUp');
  await expect(one).toBeFocused();
  await press('Shift+ArrowRight');
  await expect(pending.first()).toBeFocused();
  await expect(pending.first()).toHaveAccessibleDescription(/未赋时.*2 个句段/);
  await press('Shift+ArrowRight');
  await expect(pending.last()).toBeFocused();
  await expect(pending.last()).toHaveAccessibleDescription(/3 个句段/);
  await expect(one).toHaveClass(/timeline-annotation-selected/);
  await expectFocusedNode(page, 'Pending B', /未赋时.*3 个句段/);
  await shot('range');
  // A range must not arm an edge on its primary unit behind the focused endpoint.
  await press('e');
  await press('Shift+ArrowLeft');
  await expect(pending.first()).toBeFocused();
  await expect(pending.last()).toHaveAttribute('aria-pressed', 'false');
  await press('Escape');
  await expect(one).not.toHaveClass(/timeline-annotation-selected/);
  await expect(pending.first()).toHaveAccessibleDescription(/1 个句段/);
  await capturePanelThemes(page.locator('.desktop-tx-workspace'), 'timeline-pending-keys', {
    target: pending.first(),
    inset: false,
  });
  await shot('pending');
  await press('Shift+End');
  await expect(two).toBeFocused();
  await expect(two).toHaveAccessibleDescription(/3 个句段/);
  await shot('to-end');
  await press('Shift+Home');
  await expect(one).toBeFocused();
  await expect(one).toHaveAccessibleDescription(/2 个句段/);
  await expect(two).not.toHaveClass(/timeline-annotation-selected/);
  await press('Escape');
  await press('ArrowRight');
  await press('PageDown');
  await expect(pending.last()).toBeFocused();
  await press('PageUp');
  await expect(pending.first()).toBeFocused();
  await press('F2');
  const editor = page.locator('.desktop-tx-alignment-editor');
  await expect(editor).toBeFocused();
  await press('Shift+Home');
  await press('PageDown');
  await expect(editor).toBeFocused();
  await press('Escape');
  await expect(pending.first()).toBeFocused();
  await press('End');
  await expect(two).toBeFocused();
  // Imported layers may appear above or below the transcription.
  const above = (await pins.first().boundingBox())!.y < (await two.boundingBox())!.y;
  await press(above ? 'ArrowUp' : 'ArrowDown');
  await expect(pins.last()).toBeFocused();
  await expect(pins.last()).toHaveAttribute('aria-pressed', 'true');
  await expect(pins.last()).toHaveAccessibleDescription(/Events.*00:00:00.680/);
  await expectFocusedNode(page, 'Event 680', /Events.*00:00:00.680/);
  await shot('point');
  await press('PageUp');
  await expect(pins.first()).toBeFocused();
  await press('PageDown');
  await expect(pins.last()).toBeFocused();
  await capturePanelThemes(page.locator('.desktop-tx-workspace'), 'timeline-point-keys', {
    target: pins.last(),
    inset: false,
  });
  await press('Tab');
  await expect(pins.last()).not.toBeFocused();
  await press('Home');
  await expect(pins.last()).toHaveAttribute('aria-pressed', 'true');
  await press('Shift+Tab');
  await expect(pins.last()).toBeFocused();
  await press('Shift+ArrowLeft');
  await expect(pins.first()).toBeFocused();
  await press('Enter');
  await expect(page.locator('.desktop-tx-pin__input')).toBeFocused();
  await press('Escape');
  await expect(pins.first()).toBeFocused();
  await press(above ? 'ArrowDown' : 'ArrowUp');
  await expect(one).toBeFocused();
  expect(await time()).toBe(before);
  await press('End');
  await press('Shift+ArrowLeft');
  await expect(pending.last()).toBeFocused();
  await expect(pending.last()).toHaveAccessibleDescription(/2 个句段/);
  await press('Shift+ArrowRight');
  await expect(two).toBeFocused();
  await expect(two).toHaveAccessibleDescription(/1 个句段/);
}

for (const theme of ['light', 'dark'] as const)
  for (const appearance of ['qing', 'ink'] as const) {
    test('extended timeline keys ' + appearance + ' ' + theme, async () => {
      test.skip(!dashboardEnabled, 'Dashboard harness');
      const hour = process.env.JIEYU_NAV_HOUR === '1';
      const recording = hour ? process.env.JIEYU_QA_RECORDING : undefined;
      test.setTimeout(recording ? 180000 : 60000);
      const folder = mkdtempSync(join(tmpdir(), 'jy-nav-ext-'));
      const app = await launch('nav-extended', undefined, undefined, undefined, 'zh-CN');
      try {
        cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
        rmSync(join(folder, '.jieyu.lock'), { force: true });
        const duration = hour ? hourClip(folder, recording) : 0;
        await stubFolderDialog(app, folder);
        await rememberChosenSession(app);
        const page = await app.firstWindow();
        await page.setViewportSize({ width: 1120, height: 820 });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        const { press, go, open, timeline, shot, clip } = keys(page);
        await open(
          page.locator('main').getByRole('button', { name: /^(Open project…|打开项目…)$/ }),
        );
        await expect(clip).toBeVisible();
        await chooseAppearance(page, appearance);
        const session = await chosenSessionId(app);
        if (hour) {
          await hourNavigation(page, session, duration);
          return;
        }
        const layerId = await seed(page, session);
        await timeline();
        await expect(page.locator('.desktop-tx-pin__mark')).toHaveCount(2, { timeout: 4000 });
        const cards = page.locator('.desktop-tx-lane .timeline-annotation[data-unit-id]');
        const original = await desktopCall(page, session, 'units.list', { layerId });
        await checkMixed(page);
        const units = await desktopCall<{ text: string; startMs: number | null }[]>(
          page,
          session,
          'units.list',
          { layerId },
        );
        expect(units.map((u) => u.text)).toEqual(['one', 'Pending A', 'Pending B', 'two']);
        expect(units).toEqual(original);
        await page.getByRole('link', { name: /^(项目|Project)$/ }).click();
        await page.getByRole('button', { name: 'Notebook', exact: true }).click();
        await expect(cards.first()).toBeVisible({ timeout: 5000 });
        await go(cards.first());
        await press('PageDown');
        const focused = page.locator('.timeline-annotation:focus');
        await expect(focused).toBeInViewport();
        await expect(focused).toHaveAccessibleName(/^Paragraph ([3-9]|1[0-9])$/);
        await shot('page');
        await press('PageUp');
        await expect(cards.first()).toBeFocused();
        await press('Shift+End');
        await expectFocusedNode(page, 'Paragraph 55', /55 个句段/);
        await expect(focused).toBeInViewport();
        await shot('all');
        await press('Escape');
        await press('Shift+Home');
        await expectFocusedNode(page, 'Paragraph 1', /55 个句段/);
        await expect(focused).toBeInViewport();
        await press('Escape');
        await press('End');
        const last = cards.filter({ hasText: /Paragraph 55/ });
        await expect(last).toBeFocused();
        await expect(last).toBeInViewport();
        await expect(last).toHaveAccessibleDescription(/第 55 段.*未赋时/);
        await expectFocusedNode(page, 'Paragraph 55', /第 55 段.*未赋时/);
        await shot('text');
        await press('Shift+ArrowLeft');
        await expect(cards.filter({ hasText: /Paragraph 54/ })).toBeFocused();
        await press('Escape');
        await press('Home');
        await expect(cards.first()).toBeFocused();
        await expect(cards.first()).toBeInViewport();
      } finally {
        await app.close();
        rmSync(folder, { recursive: true, force: true });
      }
    });
  }
