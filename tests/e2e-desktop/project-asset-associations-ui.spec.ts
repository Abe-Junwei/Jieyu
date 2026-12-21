import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import type { Manuscript } from '../../src/db/desktop/manuscripts';
import type { Unit } from '../../src/db/desktop/units';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  desktopCall,
} from './project-flow.fixtures';

type Clip = { id: string; unitId: string; fileId: string };
for (const locale of ['en-US', 'zh-CN'] as const) {
  for (const readback of ['merged', 'split', 'original'] as const) {
    test(`asset relation retirement: real recordings split merge undo redo and reopen ${locale} ${readback}`, async ({}, info) => {
      const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
      if (!seed) throw new Error('Desktop flow seed required');
      const root = mkdtempSync(join(tmpdir(), 'jieyu-asset-retirement-'));
      const folder = join(root, 'project'),
        profile = join(root, 'profile');
      cpSync(seed, folder, { recursive: true });
      rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
      let app = await launch('asset-retirement', profile, undefined, undefined, locale);
      let page = await app.firstWindow(),
        session = '';
      try {
        await page.setViewportSize({ width: 1440, height: 900 });
        await stubFolderDialog(app, folder);
        await rememberChosenSession(app);
        await page
          .locator('main')
          .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
          .click();
        session = await chosenSessionId(app);
        const manuscript = (
          await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {})
        ).find((m) => m.title.und === 'Clip')!;
        const layers = await desktopCall<{ id: string; contentType: string }[]>(
          page,
          session,
          'layers.list',
          { manuscriptId: manuscript.id },
        );
        const layerId = layers.find((l) => l.contentType === 'transcription')!.id;
        const units = () => desktopCall<Unit[]>(page, session, 'units.list', { layerId });
        const original = await units();
        const target = original.find((u) => u.text === 'two')!;
        const pair = await desktopCall<{ audioLayerId: string }>(
          page,
          session,
          'recordings.createPair',
          {
            hostLayerId: layerId,
            kind: 'oral',
            audioName: { und: 'Actual oral recordings' },
            textName: { und: 'Oral text' },
          },
        );
        await page.evaluate(
          async ({ session, unitId, layerId }) => {
            const bytes = new Uint8Array(1644),
              view = new DataView(bytes.buffer);
            const word = (at: number, text: string) =>
              [...text].forEach((c, i) => view.setUint8(at + i, c.charCodeAt(0)));
            word(0, 'RIFF');
            view.setUint32(4, 1636, true);
            word(8, 'WAVEfmt ');
            view.setUint32(16, 16, true);
            view.setUint16(20, 1, true);
            view.setUint16(22, 1, true);
            view.setUint32(24, 8000, true);
            view.setUint32(28, 16000, true);
            view.setUint16(32, 2, true);
            view.setUint16(34, 16, true);
            word(36, 'data');
            view.setUint32(40, 1600, true);
            await (
              window as unknown as { jieyuDesktop: Required<DesktopReadHost> }
            ).jieyuDesktop.desktopCall(session, 'recordings.attach', {
              unitId,
              layerId,
              mimeType: 'audio/wav',
              bytes,
              operationId: crypto.randomUUID(),
            });
          },
          { session, unitId: target.id, layerId: pair.audioLayerId },
        );
        const clips = () =>
          desktopCall<Clip[]>(page, session, 'recordings.list', { layerId: pair.audioLayerId });
        const before = await clips();
        expect(before).toHaveLength(1);
        await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
        await expect(
          page.getByRole('button', { name: /^(Select existing asset|选择已有资料)$/ }),
        ).toHaveCount(0);
        await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
        await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
        await expect(
          page.getByRole('link', { name: /^(Select existing asset|选择已有资料)$/ }),
        ).toHaveCount(0);
        const wave = page.locator(`[data-wave-unit="${target.id}"]`).first();
        const bounds = await wave.boundingBox();
        if (!bounds) throw new Error('Wave segment missing');
        await page.mouse.click(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
        await wave.getByTestId('desktop-wave-body').click();
        await page
          .locator(`.timeline-annotation[data-unit-id="${target.id}"]`)
          .first()
          .click({ button: 'right', position: { x: 5, y: 5 } });
        await page.getByRole('menuitem', { name: /^(Split segment|拆分句段)$/ }).click();
        const splitDialog = page.getByRole('dialog', {
          name: /^(Split shared segment|拆分共享句段)$/,
        });
        await expect(splitDialog).toBeVisible();
        await expect(splitDialog.locator('.desktop-asset-allocation')).toHaveCount(0);
        await expect(
          splitDialog.getByRole('textbox', { name: /^(Additional restriction|追加限制)/ }),
        ).toHaveCount(0);
        await page.screenshot({ path: info.outputPath('split-without-allocation.png') });
        await splitDialog.locator('button.panel-button--primary').click();
        await expect(splitDialog).toHaveCount(0);
        await expect.poll(async () => (await units()).length).toBe(3);
        const parts = (await units())
          .filter((u) => !original.some((old) => old.id === u.id))
          .sort((a, b) => a.startMs! - b.startMs!);
        expect(parts).toHaveLength(2);
        expect((await clips())[0]).toMatchObject({
          id: before[0]!.id,
          fileId: before[0]!.fileId,
          unitId: parts[0]!.id,
        });
        const history = async (redo: boolean, count: number) => {
          await page.keyboard.press(
            `${process.platform === 'darwin' ? 'Meta' : 'Control'}+${redo ? 'Shift+' : ''}z`,
          );
          await expect.poll(async () => (await units()).length).toBe(count);
        };
        await history(false, 2);
        expect(await clips()).toEqual(before);
        await history(true, 3);
        await page
          .locator(`.timeline-annotation[data-unit-id="${parts[0]!.id}"]`)
          .first()
          .click({ button: 'right' });
        await page.getByRole('menuitem', { name: /^(Merge with the next|向后合并)$/ }).click();
        const mergeDialog = page.getByRole('dialog', {
          name: /^(Merge with the next segment|合并下一段)$/,
        });
        await expect(mergeDialog).toBeVisible();
        await expect(mergeDialog.locator('.desktop-asset-allocation')).toHaveCount(0);
        await page.screenshot({ path: info.outputPath('merge-real-recordings.png') });
        await mergeDialog.locator('button.panel-button--primary').click();
        await expect(mergeDialog).toHaveCount(0);
        await expect.poll(async () => (await units()).length).toBe(2);
        const merged = (await units()).find((u) => !original.some((old) => old.id === u.id))!;
        expect((await clips())[0]).toMatchObject({
          id: before[0]!.id,
          fileId: before[0]!.fileId,
          unitId: merged.id,
        });
        await history(false, 3);
        await history(true, 2);
        if (readback !== 'merged') await history(false, 3);
        if (readback === 'original') await history(false, 2);
        const savedUnits = await units(),
          savedClips = await clips();
        await app.close();
        app = await launch('asset-retirement-reopen', profile, undefined, undefined, locale);
        page = await app.firstWindow();
        const restored = await page.evaluate(async () =>
          (
            window as unknown as { jieyuDesktop: Required<DesktopReadHost> }
          ).jieyuDesktop.restoreStartupProject(),
        );
        if (!('sessionId' in restored) || !restored.sessionId)
          throw new Error('Project did not restore');
        session = restored.sessionId;
        expect(await units()).toEqual(savedUnits);
        expect(await clips()).toEqual(savedClips);
        const recording = await desktopCall<{ mimeType: string; bytes: Uint8Array }>(
          page,
          session,
          'recordings.read',
          { unitId: savedClips[0]!.unitId, layerId: pair.audioLayerId, audioId: before[0]!.id },
        );
        expect(recording.bytes.length).toBe(1644);
        expect(recording.mimeType).toBe('audio/wav');
      } finally {
        await app.close();
        rmSync(root, { recursive: true, force: true });
      }
    });
  }
}
