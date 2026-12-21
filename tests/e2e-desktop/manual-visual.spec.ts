import { _electron as electron, expect, test, type Page } from '@playwright/test';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openManualWorkspace } from './manual-support';
import { desktopCall } from './project-flow.fixtures';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';

test('manual: visual transcription tutorial captures real menu split merge and reopen at 2x', async ({}, info) => {
  const source = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
  if (!source) throw new Error('Synthetic desktop fixture missing');
  const scratch = mkdtempSync(join(tmpdir(), 'jieyu-visual-guide-'));
  const project = join(scratch, 'project');
  cpSync(source, project, { recursive: true });
  rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
  const userData = join(scratch, 'profile');
  const env: Record<string, string> = { ...Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string')), JIEYU_DESKTOP_USER_DATA: userData, JIEYU_DESKTOP_TEST_HOOKS: '1' };
  delete env.ELECTRON_RUN_AS_NODE;
  mkdirSync(userData, { recursive: true });
  let app = await electron.launch({ args: [join(process.cwd(), 'electron/dist/main.js'), '--force-device-scale-factor=2'], env, locale: 'zh-CN' });
  const shots: object[] = [];
  try {
    await app.firstWindow();
    await app.evaluate(main => {
      const handlers = (main as unknown as { ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => Promise<unknown>> } }).ipcMain._invokeHandlers;
      const original = handlers.get('desktop:choose-folder')!;
      handlers.set('desktop:choose-folder', async (...args) => {
        const result = await original(...args);
        (globalThis as { visualSession?: { sessionId: string } }).visualSession = result as { sessionId: string };
        return result;
      });
    });
    let page = await openManualWorkspace(app, project);
    await (await app.browserWindow(page)).evaluate(win => win.setContentSize(1280, 900));
    expect(await page.evaluate(() => devicePixelRatio)).toBe(2);
    const session = await app.evaluate(() => (globalThis as { visualSession?: { sessionId: string } }).visualSession!.sessionId);
    async function call<T>(method: string, args: unknown = {}) {
      return page.evaluate(({ session, method, args }) =>
        (window as unknown as { jieyuDesktop: Required<DesktopReadHost> }).jieyuDesktop.desktopCall(session, method, args),
      { session, method, args }) as Promise<T>;
    }
    const manuscripts = await call<{ id: string; title: Record<string, string> }[]>('manuscripts.list');
    const manuscriptId = manuscripts.find(row => Object.values(row.title).includes('Clip'))!.id;
    const layers = await call<{ id: string; contentType: string; tierType: string }[]>('layers.list', { manuscriptId });
    const layerId = layers.find(row => row.contentType === 'transcription' && row.tierType === 'time-aligned')!.id;
    await call('layers.rename', { id: layerId, name: { zh: '练习转写' } });
    const units = await call<{ id: string; startMs: number }[]>('units.list', { layerId });
    units.sort((a, b) => a.startMs - b.startMs);
    const ids = units.slice(0, 2).map(row => row.id);
    for (const [index, id] of ids.entries()) {
      await desktopCall(page, session, 'units.updateText', {
        unitId: id,
        textLayerId: layerId,
        text: ['今天', '天气很好。'][index],
      });
    }
    ids.push((await call<{ id: string }>('units.create', { layerId, startMs: 1000, endMs: 1500, text: '一起散步。' })).id);
    await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    const card = (id: string) => page.locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${id}"]`).first();
    await expect(card(ids[0]!)).toContainText('今天');
    await page.evaluate(() => document.fonts.ready);
    async function capture(name: string, locator?: ReturnType<Page['locator']>, region?: { x: number; y: number; width: number; height: number }) {
      const bounds = region ?? (locator ? await locator.boundingBox() : await page.locator('main.app-main').boundingBox());
      if (!bounds) throw new Error(`Capture bounds missing: ${name}`);
      const clip = { x: Math.max(0, Math.floor(bounds.x)), y: Math.max(0, Math.floor(bounds.y)), width: Math.ceil(bounds.width), height: Math.ceil(bounds.height) };
      const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
      clip.width = Math.min(clip.width, viewport.width - clip.x);
      clip.height = Math.min(clip.height, viewport.height - clip.y);
      if (!locator && !region) {
        const row = await card(ids[0]!).boundingBox();
        clip.height = Math.min(clip.height, (row?.y ?? 320) + (row?.height ?? 50) - clip.y + 24);
      }
      await page.mouse.move(viewport.width - 4, viewport.height - 4);
      await expect(page.locator('.jieyu-icon-tip:visible')).toHaveCount(0);
      const image = info.outputPath(`${name}.png`);
      let roundedCorners = false;
      if (locator) {
        const radius = await locator.evaluate(node => getComputedStyle(node).borderRadius);
        roundedCorners = parseFloat(radius) > 0;
        await locator.evaluate(node => node.setAttribute('data-guide-capture', ''));
        try {
          await locator.screenshot({
            path: image, scale: 'device', animations: 'disabled', omitBackground: true,
            style: `html, body { background: transparent !important; } body * { visibility: hidden !important; } [data-guide-capture], [data-guide-capture] * { visibility: visible !important; } [data-guide-capture] { clip-path: inset(0 round ${radius}) !important; }`,
          });
        } finally {
          await locator.evaluate(node => node.removeAttribute('data-guide-capture'));
        }
      } else await page.screenshot({ path: image, clip, scale: 'device', animations: 'disabled' });
      const bytes = readFileSync(image);
      const pixels = { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
      expect(pixels.width).toBeGreaterThanOrEqual(clip.width * 2 - 1);
      if (roundedCorners) {
        const alpha = await app.evaluate((main, { encoded, width, height }) => {
          const host = main as unknown as { nativeImage: { createFromBuffer(bytes: Buffer): { toBitmap(): Buffer } } };
          const bitmap = host.nativeImage.createFromBuffer(Buffer.from(encoded, 'base64')).toBitmap();
          const corners = [3, (width - 1) * 4 + 3, (height - 1) * width * 4 + 3, bitmap.length - 1];
          return { corners: corners.map(index => bitmap[index]), hasContent: bitmap.some((value, index) => index % 4 === 3 && value > 0) };
        }, { encoded: bytes.toString('base64'), ...pixels });
        // Retain the browser's near-transparent antialiasing of the real border.
        for (const corner of alpha.corners) expect(corner).toBeLessThanOrEqual(1);
        expect(alpha.hasContent).toBe(true);
      }
      shots.push({ name, clip, viewport, pixels, roundedCorners, isolatedComponent: locator !== undefined, deviceScaleFactor: 2, sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length });
    }
    await card(ids[0]!).click();
    await card(ids[0]!).focus();
    await capture('transcription-workspace');
    await capture('transcription-split-before', card(ids[0]!));
    await card(ids[0]!).click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: /^(确信程度|Certainty)$/ })).toBeVisible();
    await capture('transcription-text-menu', page.locator('.context-menu').first());
    await page.keyboard.press('Escape');
    const wave = page.locator(`[data-wave-unit="${ids[0]}"]`).first();
    const box = await wave.boundingBox();
    if (!box) throw new Error('Wave segment missing');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
    await expect(page.getByTestId('desktop-wave-menu')).toBeVisible();
    await capture('transcription-wave-menu', page.getByTestId('desktop-wave-menu'));
    await page.getByRole('menuitem', { name: /^(Split segment|拆分句段)$/ }).click();
    const split = page.getByRole('dialog');
    await expect(split).toBeVisible();
    await split.getByRole('spinbutton').fill('1');
    await capture('transcription-split-preview', split);
    await split.getByRole('button', { name: /^(Split shared segment|拆分共享句段)$/ }).click();
    await expect(card(ids[0]!)).toHaveCount(0);
    await expect.poll(async () => (await call<unknown[]>('units.list', { layerId })).length).toBe(units.length + 2);
    const halves = (await call<{ id: string; startMs: number }[]>('units.list', { layerId })).filter(row => row.startMs < 400);
    const boxes = await Promise.all(halves.map(row => card(row.id).boundingBox()));
    if (boxes.some(box => box === null)) throw new Error('Split result cards missing');
    const left = Math.min(...boxes.map(box => box!.x));
    const right = Math.max(...boxes.map(box => box!.x + box!.width));
    await capture('transcription-split-result', undefined, { x: left, y: boxes[0]!.y, width: right - left, height: boxes[0]!.height });
    await page.keyboard.press('ControlOrMeta+z');
    await expect(card(ids[0]!)).toContainText('今天');
    await card(ids[0]!).click();
    await card(ids[2]!).click({ modifiers: ['Shift'] });
    for (const id of ids) await expect(card(id)).toHaveClass(/timeline-annotation-selected/);
    await card(ids[1]!).click({ button: 'right' });
    const merge = page.getByRole('menuitem', { name: /合并 3 个句段|Merge 3 segments/ });
    await expect(merge).toBeEnabled();
    await capture('transcription-selection-menu', page.locator('.context-menu').first());
    await merge.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText(/合并所选 3|Merge 3 selected/);
    await capture('transcription-merge-preview', dialog);
    await dialog.locator('button.panel-button--primary').click();
    await expect(dialog).toHaveCount(0);
    // desktop-selector-data: synthetic Chinese practice text, not an interface label.
    const merged = page.locator(`[data-layer-id="${layerId}"] .timeline-annotation`).filter({ hasText: '今天 天气很好。 一起散步。' }).first();
    await expect(merged).toBeVisible();
    await capture('transcription-merge-result', merged);
    const saved = await call('units.list', { layerId });
    await app.close();
    app = await electron.launch({ args: [join(process.cwd(), 'electron/dist/main.js'), '--force-device-scale-factor=2'], env, locale: 'zh-CN' });
    page = await openManualWorkspace(app, project);
    // desktop-selector-data: read back the same synthetic Chinese practice text.
    await expect(page.locator('.timeline-annotation').filter({ hasText: '今天 天气很好。 一起散步。' }).first()).toBeVisible();
    const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' }).trim() !== '';
    writeFileSync(info.outputPath('visual-candidates.json'), JSON.stringify({ sourceRevision, dirty, locale: 'zh-CN', theme: 'light', fixture: 'synthetic-desktop-flow', batchEditingEnabled: true, readback: saved, shots }, null, 2) + '\n');
  } finally {
    await app.close();
    rmSync(scratch, { recursive: true, force: true });
  }
});
