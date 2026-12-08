import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, test } from '@playwright/test';
import { launch, stubFolderDialog } from './project-flow.fixtures';

const takeLayers = `
  SELECT layers.id FROM layers
  JOIN manuscripts ON manuscripts.id = layers.manuscript_id
  JOIN project_assets ON project_assets.id = manuscripts.asset_id
  JOIN media ON media.id = project_assets.media_id
  WHERE media.relpath = 'take.wav'
`;

const cases = [
  {
    name: 'no-segments',
    sql: 'DELETE FROM unit_texts; DELETE FROM units',
    progress: [/^No segments yet$/, /^尚未建段$/],
    duration: [/Known duration under 1\smin/, /已知时长不足 1\s分钟/],
  },
  {
    name: 'existing-segments',
    sql: `DELETE FROM unit_texts WHERE layer_id IN (${takeLayers}); DELETE FROM units WHERE layer_id IN (${takeLayers})`,
    progress: [/^2\/2 existing segments have text · 100%$/, /^已有语段 2\/2 有正文 · 100%$/],
    duration: [/Known duration under 1\smin/, /已知时长不足 1\s分钟/],
  },
  {
    name: 'partial-progress',
    sql: `UPDATE layers SET deleted_at = '2026-01-01', retain_until = '2026-04-01' WHERE id IN (${takeLayers}); UPDATE project_assets SET media_qualification_status='unknown-duration' WHERE media_id IN (SELECT id FROM media WHERE relpath='take.wav'); UPDATE media SET duration = -1 WHERE relpath = 'take.wav'`,
    progress: [
      /^1\/2 transcripts measurable · 2\/2 existing segments have text$/,
      /^1\/2 份转写稿可统计 · 已有语段 2\/2 有正文$/,
    ],
    duration: [
      /Known duration under 1\smin · Some durations are unconfirmed/,
      /已知时长不足 1\s分钟 · 部分时长待确认/,
    ],
  },
  {
    name: 'unknown-duration',
    sql: "UPDATE project_assets SET media_qualification_status='unknown-duration' WHERE media_id IS NOT NULL; UPDATE media SET duration = -1",
    progress: [/^3\/3 existing segments have text · 100%$/, /^已有语段 3\/3 有正文 · 100%$/],
    duration: [/Recording duration unconfirmed/, /录音时长待确认/],
  },
];

for (const [index, locale] of (['en-US', 'zh-CN'] as const).entries()) {
  for (const fixture of cases) {
    test(`1d-1 Dashboard header ${locale} ${fixture.name}`, async ({}, testInfo) => {
      test.skip(process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED !== '1', 'Dashboard defaults off');
      test.setTimeout(60_000);
      const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
      if (!seed) throw new Error('project fixture missing');
      const folder = mkdtempSync(join(tmpdir(), 'jieyu-dashboard-header-'));
      try {
        cpSync(seed, folder, { recursive: true });
        const db = new DatabaseSync(join(folder, 'project.sqlite'));
        try {
          db.exec(fixture.sql);
          if (fixture.name === 'partial-progress') {
            db.prepare('UPDATE languages SET name_json = ?').run(
              JSON.stringify({
                'en-US': 'Synthetic language of the upper river and the surrounding foothills',
                'zh-CN': '上游河谷与山麓地区长期田野调查使用的合成语言名称',
              }),
            );
          }
        } finally {
          db.close();
        }
        const app = await launch('dashboard-header', undefined, undefined, undefined, locale);
        try {
          const page = await app.firstWindow();
          const window = await app.browserWindow(page);
          await stubFolderDialog(app, folder);
          await page
            .locator('main')
            .getByRole('button', { name: /^(Open project…|打开项目…)$/ })
            .click();
          const header = page.locator('.dashboard-header');
          const progress = header.locator('.dashboard-summary-progress');
          const stats = header.locator('.dashboard-summary > p').first();
          await expect(progress).toHaveText(fixture.progress[index]!);
          await expect(stats).toHaveText(fixture.duration[index]!);
          await expect(stats).not.toContainText(/(?:known duration: 0|已知时长 0)/i);
          if (fixture.name === 'existing-segments') {
            const take = page.locator('.dashboard-item').filter({ hasText: 'Take' });
            await expect(take).toContainText(/尚未建段|No segments yet/);
          }

          for (const width of [1440, 960]) {
            await window.evaluate((win, value) => win.setContentSize(value, 900), width);
            await expect.poll(() => page.evaluate(() => innerWidth)).toBe(width);
            for (const scale of [1, 1.4]) {
              await page.evaluate(async (value) => {
                document.documentElement.style.setProperty('--ui-font-scale', String(value));
                await document.fonts.ready;
              }, scale);
              await expect(header.getByRole('heading')).toHaveCSS('font-size', `${20 * scale}px`);
              await expect(header).toHaveCSS('padding-bottom', '12px');
              const bounds = await header.evaluate((element) => {
                const edge = element.getBoundingClientRect().right;
                return {
                  allFit: Array.from(
                    element.querySelectorAll('h1, dd, .dashboard-summary p'),
                  ).every(
                    (node) =>
                      node.getBoundingClientRect().right <= edge + 1 &&
                      node.scrollWidth <= node.clientWidth + 1,
                  ),
                  viewportFits: document.documentElement.scrollWidth <= innerWidth,
                };
              });
              expect(bounds).toEqual({ allFit: true, viewportFits: true });
              if (fixture.name === 'partial-progress' && locale === 'en-US') {
                const sameLine = await progress.evaluate(
                  (node) =>
                    node.getBoundingClientRect().top ===
                    node.previousElementSibling?.getBoundingClientRect().top,
                );
                if (width === 1440 && scale === 1) expect(sameLine).toBe(true);
                if (width === 960 && scale === 1.4) expect(sameLine).toBe(false);
              }
              await page.screenshot({
                path: testInfo.outputPath(`${fixture.name}-${locale}-${width}-${scale * 100}.png`),
                animations: 'disabled',
                scale: 'css',
              });
            }
          }

          const search = page.locator('.dashboard-search input');
          await search.fill('unmatched fixture');
          await expect(page.locator('.dashboard-item')).toHaveCount(0);
          await expect(progress).toHaveText(fixture.progress[index]!);
          const materials = page.getByRole('tab', { name: /^(Project materials|项目资料)$/ });
          if (process.env.VITE_DESKTOP_PROJECT_ASSETS_V1_ENABLED === '1') {
            await materials.click();
            await expect(materials).toHaveAttribute('aria-selected', 'true');
            await expect(progress).toHaveText(fixture.progress[index]!);
            await expect(stats).toHaveText(fixture.duration[index]!);
            if (fixture.name === 'partial-progress') {
              await page.screenshot({
                path: testInfo.outputPath(`materials-${locale}-960-140.png`),
                animations: 'disabled',
                scale: 'css',
              });
            }
          }
        } finally {
          await app.close();
        }
      } finally {
        rmSync(folder, { recursive: true, force: true });
      }
    });
  }
}
