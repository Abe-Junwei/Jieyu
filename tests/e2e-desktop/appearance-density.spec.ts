import { capturePanelThemes } from './panel-theme-capture';
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import Database from 'better-sqlite3';
import {
  launch,
  rememberChosenSession,
  chosenSessionId,
  stubFolderDialog,
  desktopCall,
} from './project-flow.fixtures';

// Synthetic records by default. A local audit can supply a long WAV copy and a larger list.
const count = process.env.JIEYU_DENSITY_AUDIT === '1' ? 2000 : 100;
const key = (i: number) => 'entry-' + String(i).padStart(4, '0');
function prepare(folder: string, recording?: string) {
  const db = new Database(join(folder, 'project.sqlite'));
  try {
    const insert = db.prepare(
      "INSERT INTO lexemes(id,kind,entry_json,created_at,updated_at) VALUES (?,'entry',?,datetime('now'),datetime('now'))",
    );
    db.transaction(() => {
      for (let i = 0; i < count; i++) {
        const id = key(i);
        const word = ['ŋa˧', 'ɕiɑu˥', 'kʰaː', '水源', 'nə́', '田野笔记', 'ʼāŋ', 'pɔ˥˩'][i % 8];
        insert.run(id, JSON.stringify({ headword: word + ' · ' + id, senses: [] }));
      }
    })();
    const { id } = db.prepare("SELECT unit_id AS id FROM unit_texts WHERE body='one'").get() as {
      id: string;
    };
    db.prepare('UPDATE unit_texts SET body=? WHERE unit_id=?').run('kala-ma nari tila-na moku', id);
    if (recording) {
      const path = join(folder, 'clip.wav');
      copyFileSync(recording, path);
      const ffmpeg = process.env.JIEYU_DESKTOP_TEST_FFMPEG_PATH;
      const probe = process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
      const sibling = ffmpeg && join(dirname(ffmpeg), probe);
      const duration = Number(
        execFileSync(
          sibling && existsSync(sibling) ? sibling : probe,
          ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
          { encoding: 'utf8' },
        ),
      );
      expect(duration).toBeGreaterThan(120);
      db.prepare("UPDATE media SET duration=?,sha256=? WHERE relpath='clip.wav'").run(
        duration,
        createHash('sha256').update(readFileSync(path)).digest('hex'),
      );
    }
    return id;
  } finally {
    db.close();
  }
}
async function capture(page: Page, name: string) {
  await page.mouse.move(0, 0);
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.theme === 'dark'))
      .toBe(colorScheme === 'dark');
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(requestAnimationFrame);
    });
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect.soft(overflow, name).toBeLessThanOrEqual(0);
    if (
      process.env.JIEYU_QA_RECORDING &&
      (await page.locator('html[data-appearance="qing"] .desktop-tx-ruler').count())
    ) {
      const labels = page.locator('.desktop-tx-ruler .time-ruler-label-text:visible');
      const boxes = await labels.evaluateAll((els) =>
        els.map((el) => {
          const { left, right } = el.getBoundingClientRect();
          return { left, right };
        }),
      );
      expect(boxes.length).toBeGreaterThan(1);
      if (
        await page
          .locator('audio')
          .first()
          .evaluate((el: HTMLAudioElement) => el.duration >= 3600)
      ) {
        const ruler = (await page.locator('.desktop-tx-ruler .time-ruler-overlay').boundingBox())!;
        expect.soft(boxes[0]!.left, name).toBeGreaterThanOrEqual(ruler.x);
        expect
          .soft(boxes[boxes.length - 1]!.right, name)
          .toBeLessThanOrEqual(ruler.x + ruler.width);
      }
      for (let i = 1; i < boxes.length; i++)
        expect.soft(boxes[i]!.left - boxes[i - 1]!.right, name).toBeGreaterThan(4);
    }
    await page.screenshot({
      path: test.info().outputPath(name + '-' + colorScheme + '.png'),
      scale: 'css',
    });
  }
}
for (const palette of ['qing', 'ink']) {
  test('palette density ' + palette, async () => {
    test.setTimeout(count === 2000 || process.env.JIEYU_QA_RECORDING ? 420_000 : 120_000);
    test.skip(process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED !== '1', 'Dashboard harness');
    const root = mkdtempSync(join(tmpdir(), 'jy-density-'));
    const folder = join(root, 'project');
    const profile = join(root, 'profile');
    let app: Awaited<ReturnType<typeof launch>> | undefined;
    try {
      cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
      rmSync(join(folder, '.jieyu.lock'), { force: true });
      const recording = process.env.JIEYU_QA_RECORDING;
      const unitId = prepare(folder, recording);
      app = await launch('density', profile, undefined, undefined, 'zh-CN');
      const page = await app.firstWindow();
      await page.setViewportSize({ width: 1466, height: 888 });
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…)$/ })
        .click();
      await expect(page.locator('.dashboard-item').first()).toBeVisible();
      const session = await chosenSessionId(app);
      const words = await desktopCall<unknown[]>(page, session, 'analysis.segmentWords', {
        unitId,
      });
      expect(words).toHaveLength(4);
      const state = await desktopCall<{ graph: { nodes: unknown[] } }>(
        page,
        session,
        'analysis.readState',
        { unitId },
      );
      expect(state.graph.nodes.length).toBeGreaterThan(1);
      const link = (s: string) => page.locator('.app-left-rail-primary a[href*="' + s + '"]');
      const home = page.locator('.app-left-rail-primary a').first();
      for (const scale of [100, 140]) {
        const shot = (name: string) => capture(page, scale + '-' + name);
        await page.getByRole('button', { name: /^(设置|Settings)$/, exact: true }).click();
        await page.locator('.desktop-palette input[value="' + palette + '"]').check();
        if (scale === 100) {
          await page.getByRole('button', { name: /^(手动|Manual)$/ }).click();
          const slider = page.locator('.settings-font-scale-slider');
          await slider.press('Home');
          for (let i = 0; i < 3; i++) await slider.press('ArrowRight');
        }
        if (scale === 140) {
          await page.getByRole('button', { name: /^(手动|Manual)$/, exact: true }).click();
          await page.locator('.settings-font-scale-slider').press('End');
          await expect(page.locator('.settings-font-scale-value')).toHaveText('140%');
        }
        const enlarged = scale === 140;
        expect(
          await page.evaluate(() =>
            document.documentElement.style.getPropertyValue('--ui-font-scale'),
          ),
        ).toBe(enlarged ? '1.4' : '1');
        await expect(page.locator('.settings-modal-title')).toHaveCSS(
          'font-size',
          enlarged ? '22.4px' : '16px',
        );
        await shot('settings');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await shot('home');
        await link('lexicon').click();
        const items = page.locator('.desktop-project-read-entries button');
        await expect(items).toHaveCount(count);
        await expect(items.first()).toHaveCSS('font-size', enlarged ? '18.2px' : '13px');
        await shot('lexicon');
        await items.nth(count / 2 - 1).scrollIntoViewIfNeeded();
        await items.nth(count / 2 - 1).click();
        await expect(items.nth(count / 2 - 1)).toHaveAttribute('aria-pressed', 'true');
        await shot('middle');
        await items.last().scrollIntoViewIfNeeded();
        await shot('last');
        await page
          .locator('.desktop-project-read input')
          .first()
          .fill(key(count - 1));
        await expect(items).toHaveCount(1);
        await items.first().click();
        await expect(items.first()).toHaveAttribute('aria-pressed', 'true');
        await shot('filter');
        for (const route of ['analysis', 'annotation']) {
          await link(route).click();
          await page
            .locator('.desktop-project-read-manuscripts button')
            .filter({ hasText: 'Clip' })
            .first()
            .click();
          await page.locator('.desktop-project-read-units button').first().click();
          const details = page.locator('.desktop-project-read-details');
          await expect(details).toBeVisible();
          if (route === 'analysis')
            await expect(details.locator('input')).toHaveCount(state.graph.nodes.length);
          if (palette === 'qing') {
            const field = details.locator('.desktop-node-note input').first();
            await expect(field).toBeVisible();
            await page.keyboard.press('Tab');
            await field.focus();
            await expect(field).toHaveCSS('outline-style', 'solid');
            await expect(field).toHaveCSS('background-color', 'rgb(32, 35, 33)');
            if (enlarged && route === 'analysis')
              await capturePanelThemes(details, 'density-analysis');
            if (enlarged && route === 'annotation')
              await capturePanelThemes(
                details.locator('.desktop-node-note').first(),
                'density-annotation',
              );
          }
          await shot(route);
        }
        await link('corpus').click();
        await expect(page.locator('.desktop-project-read-query')).toBeVisible();
        await shot('corpus');
        await home.click();
        await page.getByRole('button', { name: 'Clip', exact: true }).click();
        await expect(page.locator('.timeline-annotation').first()).toBeVisible();
        // Audio metadata can precede decoded waveform readiness by several seconds.
        await expect(page.locator('.desktop-tx-play')).toBeEnabled({
          timeout: recording ? 90000 : 10000,
        });
        if (enlarged) {
          await page.keyboard.press('Tab');
          const history = page.locator('.desktop-tx-workspace .desktop-history-trigger');
          await history.focus();
          await expect(history).toHaveCSS('outline-offset', '2px');
          await capturePanelThemes(history, 'density-history', { target: history, inset: false });
          const fold = page.locator('.desktop-tx-header-fold');
          await fold.focus();
          await capturePanelThemes(page.locator('.desktop-tx-ruler'), 'hour-ruler', {
            target: fold,
            inset: false,
          });
          const snap = page.locator('.desktop-tx-wave-snap');
          await snap.focus();
          await capturePanelThemes(page.locator('.desktop-tx-waveband'), 'density-wave', {
            target: snap,
            inset: false,
          });
        }
        if (enlarged) {
          await page.setViewportSize({ width: 800, height: 600 });
          await expect(page.locator('.desktop-tx-waveband')).toHaveCSS('height', '265px');
          await expect
            .poll(() =>
              page.evaluate(() => {
                const x = (sel: string) =>
                  document.querySelector(sel)!.getBoundingClientRect().left;
                return Math.abs(
                  x('.desktop-tx-wave-stage') - x('.desktop-tx-ruler .time-ruler-overlay'),
                );
              }),
            )
            .toBeLessThanOrEqual(1);
          await shot('wave-small');
          await page.setViewportSize({ width: 1466, height: 888 });
        }
        const media = page.locator('audio').first();
        if (recording) {
          await expect
            .poll(() => media.evaluate((e: HTMLAudioElement) => e.duration))
            .toBeGreaterThan(120);
          for (const [name, fraction] of [
            ['start', 0.03],
            ['mid', 0.5],
            ['end', 0.97],
          ] as const) {
            await media.evaluate(async (e: HTMLAudioElement, f) => {
              e.muted = true;
              e.currentTime = e.duration * f;
              await e.play();
            }, fraction);
            await expect
              .poll(() =>
                media.evaluate(
                  (e: HTMLAudioElement, f) => e.currentTime - e.duration * f,
                  fraction,
                ),
              )
              .toBeGreaterThan(0.5);
            await media.evaluate((e: HTMLAudioElement) => e.pause());
            await shot(name);
          }
        } else await shot('timeline');
        await page.locator('.desktop-rail-subnav__item').last().click();
        await expect(page.locator('.desktop-rail-subnav__item').last()).toHaveAttribute(
          'aria-current',
          'page',
        );
        await shot('parallel');
        if (scale === 140) {
          await page.setViewportSize({ width: 960, height: 800 });
          await shot('narrow');
          await page.setViewportSize({ width: 1466, height: 888 });
        }
        await home.click();
        await expect(page.locator('.dashboard-item').first()).toBeVisible();
        if (enlarged) {
          await page.getByRole('button', { name: /^(设置|Settings)$/, exact: true }).click();
          for (const next of [palette === 'qing' ? 'ink' : 'qing', palette]) {
            await page.locator('.desktop-palette input[value="' + next + '"]').check();
            await expect(page.locator('html')).toHaveCSS('--ui-font-scale', '1.4');
            await expect(page.locator('.settings-modal-title')).toHaveCSS('font-size', '22.4px');
          }
          await page.locator('.settings-locale select').selectOption('en-US');
          await expect(page.locator('.settings-modal-title')).toHaveText('Settings');
          await expect(page.locator('.settings-modal-title')).toHaveCSS('font-size', '22.4px');
          await page.keyboard.press('Escape');
          await app.close();
          app = await launch('density-reopen', profile, undefined, undefined, 'zh-CN');
          const reopened = await app.firstWindow();
          await reopened.getByRole('button', { name: /^(设置|Settings)$/ }).click();
          await expect(
            reopened.locator('.desktop-palette input[value="' + palette + '"]'),
          ).toBeChecked();
          await expect(reopened.locator('.settings-modal-title')).toHaveText('Settings');
          await expect(reopened.locator('.settings-modal-title')).toHaveCSS('font-size', '22.4px');
          await expect(reopened.locator('.settings-font-scale-value')).toHaveText('140%');
        }
      }
    } finally {
      try {
        await app?.close();
      } finally {
        rmSync(root, { recursive: true, force: true });
      }
    }
  });
}
