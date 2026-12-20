import { test, expect as baseExpect, type Page } from '@playwright/test';
import { createHash } from 'node:crypto';
import Database from 'better-sqlite3';
import { readFileSync, writeFileSync, cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { capturePanelThemes } from './panel-theme-capture';
import { keys } from './appearance-commands.fixtures';
import {
  chosenSessionId,
  clipLayer,
  desktopCall,
  launch,
  rememberChosenSession,
  stubFolderDialog,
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
    page
      .locator('audio')
      .first()
      .evaluate((el: HTMLAudioElement) => el.currentTime);
  const before = await time();
  await go(one);
  await expect(one).toHaveAccessibleDescription(/第 1 段.*00:00:00/);
  await press('Shift+ArrowRight');
  await expect(pending.first()).toBeFocused();
  await expect(pending.first()).toHaveAccessibleDescription(/未赋时.*2 个句段/);
  await press('Shift+ArrowRight');
  await expect(pending.last()).toBeFocused();
  await expect(pending.last()).toHaveAccessibleDescription(/3 个句段/);
  await expect(one).toHaveClass(/timeline-annotation-selected/);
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
  await press('F2');
  const editor = page.locator('.desktop-tx-alignment-editor');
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
  await shot('point');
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

// Optional long-media audit uses silence in an isolated project, never research audio.
function hourClip(folder: string) {
  const path = join(folder, 'clip.wav');
  const wav = Buffer.alloc(44 + 16000 * 3660);
  readFileSync(path).copy(wav, 0, 0, 44);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.writeUInt32LE(wav.length - 44, 40);
  writeFileSync(path, wav);
  const db = new Database(join(folder, 'project.sqlite'));
  try {
    db.prepare("UPDATE media SET duration=?,sha256=? WHERE relpath='clip.wav'").run(
      3660,
      createHash('sha256').update(wav).digest('hex'),
    );
  } finally {
    db.close();
  }
}
async function hourNavigation(page: Page, session: string) {
  const { layerId } = await clipLayer(page, session);
  for (let i = 0; i < 30; i++) {
    const startMs = 3590000 + i * 2000;
    await desktopCall(page, session, 'units.create', {
      layerId,
      startMs,
      endMs: startMs + 1500,
      text: 'Hour ' + i,
    });
  }
  const { timeline, go, press, shot } = keys(page);
  await timeline();
  const cards = page.locator('.desktop-tx-lane .timeline-annotation[data-unit-id]');
  const audio = page.locator('audio').first();
  await expect
    .poll(() => audio.evaluate((a: HTMLAudioElement) => a.duration), { timeout: 15000 })
    .toBeGreaterThan(3600);
  await keys(page).open(page.getByTestId('desktop-wave-zoom').locator('summary'));
  await go(page.locator('.desktop-tx-zoom-slider'));
  await press('End');
  await press('Escape');
  await go(cards.first());
  await press('ArrowRight');
  for (let i = 0; i < 30; i++) await page.keyboard.press('ArrowRight');
  await expect(cards.last()).toBeFocused();
  await expect(cards.last()).toBeInViewport();
  await expect(cards.last()).toHaveAccessibleDescription(/01:00:48/);
  await shot('hour');
  await press('Home');
  await expect(cards.first()).toBeFocused();
  await expect(cards.first()).toBeInViewport();
  expect(await audio.evaluate((a: HTMLAudioElement) => a.currentTime)).toBe(0);
}
for (const theme of ['light', 'dark'] as const)
  for (const appearance of ['qing', 'ink']) {
    test('extended timeline keys ' + appearance + ' ' + theme, async () => {
      test.skip(process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED !== '1', 'Dashboard harness');
      test.setTimeout(60000);
      const folder = mkdtempSync(join(tmpdir(), 'jy-nav-ext-'));
      const app = await launch('nav-extended', undefined, undefined, undefined, 'zh-CN');
      try {
        cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
        rmSync(join(folder, '.jieyu.lock'), { force: true });
        const hour = appearance === 'qing' && process.env.JIEYU_NAV_HOUR === '1';
        if (hour) hourClip(folder);
        await stubFolderDialog(app, folder);
        await rememberChosenSession(app);
        const page = await app.firstWindow();
        await page.setViewportSize({ width: 1120, height: 820 });
        await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
        const { press, go, open, close, timeline, shot, clip } = keys(page);
        await open(
          page.locator('main').getByRole('button', { name: /^(Open project…|打开项目…)$/ }),
        );
        await expect(clip).toBeVisible();
        const session = await chosenSessionId(app);
        if (hour) {
          await hourNavigation(page, session);
          return;
        }
        const layerId = await seed(page, session);
        if (appearance === 'ink') {
          await open(page.getByRole('button', { name: /^(设置|Settings)$/ }));
          await go(page.locator('.desktop-palette input[value="qing"]'));
          await press('ArrowLeft');
          await expect(page.locator('.desktop-palette input[value="ink"]')).toBeChecked();
          await close();
        }
        await timeline();
        await expect(page.locator('.desktop-tx-pin__mark')).toHaveCount(2, { timeout: 4000 });
        const cards = page.locator('.desktop-tx-lane .timeline-annotation[data-unit-id]');
        if (appearance === 'ink') {
          await expect(cards.first()).toHaveAttribute('tabindex', '-1');
          await expect(page.locator('.desktop-tx-pin__mark').first()).not.toHaveAttribute(
            'tabindex',
            '-1',
          );
          await expect(page.locator('.desktop-tx-alignment-content').first()).not.toHaveAttribute(
            'tabindex',
            '-1',
          );
        } else {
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
        }
        await page.getByRole('link', { name: /^(首页|Home)$/ }).click();
        await page.getByRole('button', { name: 'Notebook', exact: true }).click();
        await expect(cards.first()).toBeVisible({ timeout: 5000 });
        if (appearance === 'ink') {
          await expect(cards.first()).toHaveAttribute('tabindex', '-1');
          return;
        }
        await go(cards.first());
        await press('End');
        const last = cards.filter({ hasText: /Paragraph 55/ });
        await expect(last).toBeFocused();
        await expect(last).toBeInViewport();
        await expect(last).toHaveAccessibleDescription(/第 55 段.*未赋时/);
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
