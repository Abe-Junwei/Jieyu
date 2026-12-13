import { capturePanelThemes } from './panel-theme-capture';
import { test, expect, type ElectronApplication } from '@playwright/test';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchManualApp } from './manual-support';
import type { HelpUpdateSnapshot } from '../../src/desktop/helpUpdateState';

async function state(app: ElectronApplication): Promise<HelpUpdateSnapshot> {
  return (await app.firstWindow()).evaluate(() =>
    (globalThis as unknown as { jieyuDesktop: { getHelpUpdates(): Promise<HelpUpdateSnapshot> } }).jieyuDesktop.getHelpUpdates());
}
async function helpPage(app: ElectronApplication) {
  await expect.poll(() => app.context().pages().some((p) => p.url().startsWith('jieyu-help:'))).toBe(true);
  return app.context().pages().find((p) => p.url().startsWith('jieyu-help:'))!;
}
async function closeHelp(app: ElectronApplication) {
  const page = await app.firstWindow();
  await page.evaluate(() => (globalThis as unknown as { jieyuDesktop: { closeHelp(): void } }).jieyuDesktop.closeHelp());
  await expect.poll(() => app.context().pages().some((p) => p.url().startsWith('jieyu-help:'))).toBe(false);
}
function existingUser(folder: string) {
  writeFileSync(join(folder, 'help-updates.json'), JSON.stringify({ schema: 1, baselineIds: [], viewedIds: [], openedFeatureIds: [] }));
}

// Keep the first-batch discovery contract independent from later catalog additions.
// The fixture changes only the generated host catalog and restores it after the group.
const builtCatalogPath = join(process.cwd(), 'user-guide/.vitepress/dist/desktop/updates.json');
let currentCatalogText: string;
let historyCount = 0;
test.describe('first-batch discovery regression', () => {
  test.beforeAll(() => {
    currentCatalogText = readFileSync(builtCatalogPath, 'utf8');
    const catalog = JSON.parse(currentCatalogText);
    historyCount = catalog.batches.flatMap((b: { changes: unknown[] }) => b.changes).length;
    writeFileSync(builtCatalogPath, JSON.stringify({ ...catalog, batches: catalog.batches.filter((b: { sequence: number }) => b.sequence === 1) }));
  });
  test.afterAll(() => { if (currentCatalogText) writeFileSync(builtCatalogPath, currentCatalogText); });

test('manual: updates first launch establishes a quiet baseline and history stays available', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-updates-first-'));
  const app = await launchManualApp('en-US', folder);
  try {
    const page = await app.firstWindow();
    expect(await state(app)).toMatchObject({ unreadIds: [], newFeatureIds: [] });
    await expect(page.locator('.desktop-help-update-dot')).toHaveCount(0);
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await page.getByRole('button', { name: 'Dark', exact: true }).click();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.getByRole('button', { name: 'User guide (Chinese)', exact: true }).click();
    const help = await helpPage(app);
    await expect(help.locator('h1')).toBeVisible();
    expect(new URL(help.url()).pathname).toBe('/');
    await expect(help.locator('html')).toHaveClass(/dark/);
    // desktop-selector-locale: user guide history is intentionally Chinese under the English shell.
    await help.getByRole('link', { name: '更新历史', exact: true }).click();
    await expect(help.locator('html')).toHaveClass(/dark/);
    await expect(help.locator('[data-update-id]')).toHaveCount(historyCount);
    await help.screenshot({ path: test.info().outputPath('updates-history-dark.png'), animations: 'disabled', scale: 'css' });
    expect((await state(app)).unreadIds).toEqual([]);
    expect(JSON.parse(readFileSync(join(folder, 'help-updates.json'), 'utf8')).baselineIds).toHaveLength(3);
    await closeHelp(app);
  } finally { await app.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('manual: updates acknowledge the summary, keep feature cues separate and survive restart', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-updates-existing-'));
  existingUser(folder);
  let app = await launchManualApp('en-US', folder);
  try {
    let page = await app.firstWindow();
    await app.evaluate((electron) => {
      (electron as unknown as { BrowserWindow: { getAllWindows(): { setContentSize(w: number, h: number): void }[] } }).BrowserWindow.getAllWindows()[0]!.setContentSize(1440, 860);
    });
    await expect.poll(async () => (await state(app)).unreadIds.length).toBe(3);
    await expect(page.locator('.desktop-help-update-dot')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('updates-entry.png'), animations: 'disabled', scale: 'css' });
    await page.getByRole('button', { name: 'User guide (Chinese) · Updates available', exact: true }).click();
    const summary = await helpPage(app);
    await expect(summary.locator('[data-update-id]')).toHaveCount(3);
    await expect.poll(async () => (await state(app)).unreadIds.length).toBe(0);
    expect((await state(app)).newFeatureIds).toEqual(['quick-start-guide']);
    await expect(page.locator('.desktop-help-update-dot')).toHaveCount(0);
    const links = summary.locator('.guide-update-links a');
    await links.first().focus();
    await expect(links.first()).toBeFocused();
    await summary.keyboard.press('Tab');
    await expect(links.nth(1)).toBeFocused();
    await summary.screenshot({ path: test.info().outputPath('updates-summary.png'), animations: 'disabled', scale: 'css' });
    await closeHelp(app);
    await page.getByRole('link', { name: 'Transcription', exact: true }).click();
    await expect(page.locator('.desktop-help-new-label')).toHaveText('New');
    await page.screenshot({ path: test.info().outputPath('updates-feature.png'), animations: 'disabled', scale: 'css' });
    await page.getByRole('button', { name: /^View quick start/ }).click();
    const guide = await helpPage(app);
    await expect(guide).toHaveURL(/getting-started\.html\?.*#import$/);
    await expect(guide.locator('#import')).toBeVisible();
    await expect.poll(async () => (await state(app)).newFeatureIds.length).toBe(0);
    await closeHelp(app);
    await expect(page.locator('.desktop-help-new-label')).toHaveCount(0);
    await app.close();
    app = await launchManualApp('en-US', folder);
    page = await app.firstWindow();
    expect(await state(app)).toMatchObject({ unreadIds: [], newFeatureIds: [] });
    await page.getByRole('button', { name: 'User guide (Chinese)', exact: true }).click();
    const home = await helpPage(app);
    await expect(home.locator('h1')).toBeVisible();
    expect(new URL(home.url()).pathname).toBe('/');
    await closeHelp(app);
  } finally { await app.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('manual: updates failed summary load does not clear unread state or feature cues', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-updates-failure-'));
  existingUser(folder);
  const app = await launchManualApp('en-US', folder);
  const html = join(process.cwd(), 'user-guide/.vitepress/dist/desktop/updates.html');
  const moved = html + '.fault';
  let removed = false;
  try {
    const page = await app.firstWindow();
    expect((await state(app)).unreadIds).toHaveLength(3);
    renameSync(html, moved); removed = true;
    await page.getByRole('button', { name: 'User guide (Chinese) · Updates available', exact: true }).click();
    await expect(page.getByRole('alert')).toContainText('missing the user guide');
    // A missing built page must fail explicitly before it can acknowledge anything.
    await expect.poll(async () => (await state(app)).unreadIds.length).toBe(3);
    const persisted = JSON.parse(readFileSync(join(folder, 'help-updates.json'), 'utf8'));
    expect(persisted.viewedIds).toEqual([]);
    expect((await state(app)).newFeatureIds).toEqual(['quick-start-guide']);
    await expect(page.locator('.desktop-help-update-dot')).toHaveCount(1);
    await page.evaluate(() => (globalThis as unknown as { jieyuDesktop: { closeHelp(): void } }).jieyuDesktop.closeHelp());
  } finally {
    if (removed) renameSync(moved, html);
    await app.close(); rmSync(folder, { recursive: true, force: true });
  }
});


test('manual: updates contextual quick start clears its feature cue without consuming the summary', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-updates-context-'));
  existingUser(folder);
  const app = await launchManualApp('en-US', folder);
  try {
    const page = await app.firstWindow();
    await expect.poll(async () => (await state(app)).unreadIds.length).toBe(3);
    await page.getByRole('link', { name: 'Transcription', exact: true }).click();
    await expect(page.locator('.desktop-help-new-label')).toHaveText('New');
    await page.getByRole('button', { name: /^View quick start/ }).click();
    const guide = await helpPage(app);
    await expect(guide.locator('#import')).toBeVisible();
    await expect.poll(async () => (await state(app)).newFeatureIds.length).toBe(0);
    expect((await state(app)).unreadIds).toHaveLength(3);
    const rejected = await guide.evaluate(async () => {
      const receipt = new URLSearchParams(location.search).get('receipt');
      return (await fetch('/__updates_viewed__?receipt=' + receipt + '&ids=practice-project-guide', { method: 'POST' })).status;
    });
    expect(rejected).toBe(403);
    expect((await state(app)).unreadIds).toHaveLength(3);
    await closeHelp(app);
    await expect(page.locator('.desktop-help-update-dot')).toBeVisible();
  } finally { await app.close(); rmSync(folder, { recursive: true, force: true }); }
});

test('manual: updates failed feature load preserves the new label and pending summary', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-updates-feature-failure-'));
  existingUser(folder);
  const app = await launchManualApp('en-US', folder);
  const html = join(process.cwd(), 'user-guide/.vitepress/dist/desktop/getting-started.html');
  let removed = false;
  try {
    const page = await app.firstWindow();
    await page.getByRole('link', { name: 'Transcription', exact: true }).click();
    await expect(page.locator('.desktop-help-new-label')).toBeVisible();
    renameSync(html, html + '.fault'); removed = true;
    await page.getByRole('button', { name: /^View quick start/ }).click();
    await expect(page.locator('.desktop-tx-no-audio [role="alert"]')).toContainText('missing the user guide');
    await expect(page.locator('.transcription-toast.toast-error')).toHaveCount(0);
    await capturePanelThemes(page.getByTestId('desktop-no-audio'), 'quick-start-failure');
    await expect(page.locator('.desktop-help-new-label')).toBeVisible();
    expect(await state(app)).toMatchObject({ newFeatureIds: ['quick-start-guide'] });
    expect((await state(app)).unreadIds).toHaveLength(3);
    expect(JSON.parse(readFileSync(join(folder, 'help-updates.json'), 'utf8')).openedFeatureIds).toEqual([]);
  } finally {
    if (removed) renameSync(html + '.fault', html);
    await app.close(); rmSync(folder, { recursive: true, force: true });
  }
});

test('manual: updates zh-CN labels and acknowledgements follow the same lifecycle', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'jieyu-updates-zh-'));
  existingUser(folder);
  const app = await launchManualApp('zh-CN', folder);
  try {
    const page = await app.firstWindow();
    // desktop-selector-locale: explicitly exercise the zh-CN labels introduced by update cues.
    await expect(page.getByRole('button', { name: '使用说明 · 有更新', exact: true })).toBeVisible();
    // desktop-selector-locale: real Chinese workspace navigation.
    await page.getByRole('link', { name: '转写', exact: true }).click();
    await expect(page.locator('.desktop-help-new-label')).toHaveText('新');
    // desktop-selector-locale: the New label is part of the real Chinese button name.
    await page.getByRole('button', { name: /^查看快速开始/ }).click();
    const guide = await helpPage(app);
    await expect(guide.locator('#import')).toBeVisible();
    await expect.poll(async () => (await state(app)).newFeatureIds.length).toBe(0);
    expect((await state(app)).unreadIds).toHaveLength(3);
    await closeHelp(app);
    // desktop-selector-locale: viewing a contextual article must leave the Chinese update cue intact.
    await page.getByRole('button', { name: '使用说明 · 有更新', exact: true }).click();
    const summary = await helpPage(app);
    await expect(summary.locator('[data-update-id]')).toHaveCount(3);
    await expect.poll(async () => (await state(app)).unreadIds.length).toBe(0);
    await expect(page.locator('.desktop-help-update-dot')).toHaveCount(0);
    await closeHelp(app);
  } finally { await app.close(); rmSync(folder, { recursive: true, force: true }); }
});

});

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`manual: updates VAD batch opens its tutorial and survives restart ${locale}`, async () => {
    const folder = mkdtempSync(join(tmpdir(), 'jieyu-updates-vad-'));
    const catalog = JSON.parse(readFileSync(builtCatalogPath, 'utf8'));
    const baselineIds = catalog.batches.filter((b: { sequence: number }) => b.sequence < 2)
      .flatMap((b: { changes: { id: string }[] }) => b.changes.map((c) => c.id));
    const unreadIds = catalog.batches.filter((b: { sequence: number }) => b.sequence >= 2)
      .flatMap((b: { changes: { id: string }[] }) => b.changes.map((c) => c.id));
    writeFileSync(join(folder, 'help-updates.json'), JSON.stringify({ schema: 1, baselineIds, viewedIds: [], openedFeatureIds: [] }));
    let app = await launchManualApp(locale, folder);
    try {
      const page = await app.firstWindow();
      await expect.poll(async () => (await state(app)).unreadIds).toEqual(unreadIds);
      expect((await state(app)).newFeatureIds).toEqual([]);
      // desktop-selector-locale: exercise both real shell labels while the article stays Chinese.
      await page.getByRole('button', { name: locale === 'zh-CN' ? '使用说明 · 有更新' : 'User guide (Chinese) · Updates available', exact: true }).click();
      const summary = await helpPage(app);
      await expect(summary.locator('[data-update-id]')).toHaveCount(unreadIds.length);
      const update = summary.locator('[data-update-id="desktop-vad-guide"]');
      await expect(update).toBeVisible();
      await expect.poll(async () => (await state(app)).unreadIds).toEqual([]);
      await update.locator('a').click();
      await expect(summary).toHaveURL(/vad\.html(?:\?.*)?#run$/);
      await expect(summary.locator('#run')).toBeVisible();
      await expect(summary.locator('h1')).toContainText('VAD');
      await closeHelp(app);
      await app.close();
      app = await launchManualApp(locale, folder);
      expect(await state(app)).toMatchObject({ unreadIds: [], newFeatureIds: [] });
      await expect((await app.firstWindow()).locator('.desktop-help-update-dot')).toHaveCount(0);
    } finally { await app.close(); rmSync(folder, { recursive: true, force: true }); }
  });
}
