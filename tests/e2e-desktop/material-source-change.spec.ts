import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import { capturePanelThemes } from './panel-theme-capture';
import type { AssetSnapshot, ProjectAssetRow } from '../../src/db/desktop/projectAssets';
import type { Manuscript } from '../../src/db/desktop/manuscripts';
import type { Unit } from '../../src/db/desktop/units';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import { dashboardEnabled } from './desktop-flags';
import {
  launch,
  historyUiEnabled,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  desktopCall,
  transcriptionMedia,
} from './project-flow.fixtures';

function wav(seconds: number) {
  const count = Math.round(seconds * 16000),
    b = Buffer.alloc(44 + count * 2);
  b.write('RIFF');
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(16000, 24);
  b.writeUInt32LE(32000, 28);
  b.writeUInt16LE(2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(count * 2, 40);
  return b;
}
for (const locale of ['en-US', 'zh-CN'] as const) {
  for (const readback of ['replace', 'undo', 'redo'] as const) {
    test(`material source change: unified alignment undo redo and process readback ${locale} ${readback}`, async ({}, info) => {
      test.skip(!dashboardEnabled, 'Dashboard defaults off');
      const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
      if (!seed) throw new Error('Desktop project seed required');
      const root = mkdtempSync(join(tmpdir(), 'jieyu-source-change-')),
        folder = join(root, 'project'),
        profile = join(root, 'profile');
      cpSync(seed, folder, { recursive: true });
      rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
      writeFileSync(join(root, 'version.wav'), wav(8));
      writeFileSync(join(root, 'outside.wav'), wav(0.1));
      let app = await launch('source-change', profile, undefined, undefined, locale);
      let page = await app.firstWindow();
      const zh = locale === 'zh-CN';
      let session = '';
      const open = async () => {
        await stubFolderDialog(app, folder);
        await rememberChosenSession(app);
        await page
          .locator('main')
          .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
          .click();
        session = await chosenSessionId(app);
      };
      const reopen = async () => {
        await app.close();
        app = await launch('source-change-reopen', profile, undefined, undefined, locale);
        page = await app.firstWindow();
        const restored = await page.evaluate(async () =>
          (
            window as unknown as { jieyuDesktop: Required<DesktopReadHost> }
          ).jieyuDesktop.restoreStartupProject(),
        );
        if (!('sessionId' in restored) || !restored.sessionId)
          throw new Error('Project did not restore');
        session = restored.sessionId;
      };
      const sourceAction = () =>
        page
          .getByRole('button', { name: zh ? '关联新录音…' : 'Link new recording…', exact: true })
          .click();
      const attach = (dialog: ReturnType<typeof page.getByRole>) =>
        dialog
          .getByRole('button', {
            name: zh ? '更改转写媒体' : 'Change transcription media',
            exact: true,
          })
          .click();
      try {
        await page.setViewportSize({ width: 1440, height: 900 });
        await open();
        const assets = await desktopCall<ProjectAssetRow[]>(page, session, 'assets.list', {});
        const original = assets.find((a) => a.display_name === 'clip.wav')!;
        const importAsset = async (file: string, name: string) => {
          await stubFolderDialog(app, file);
          return page.evaluate(
            async ({ session, name }) => {
              const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
                .jieyuDesktop;
              const c = await host.chooseProjectAsset(session);
              if ('cancelled' in c) throw new Error('Cancelled');
              return host.desktopCall(session, 'assets.import', {
                operationId: crypto.randomUUID(),
                candidateId: c.candidateId,
                choice: { kind: 'new', information: { displayName: name } },
                association: null,
              }) as Promise<AssetSnapshot>;
            },
            { session, name },
          );
        };
        const same = await importAsset(join(folder, 'clip.wav'), 'Same-byte source');
        const version = await importAsset(join(root, 'version.wav'), 'Noise-reduced version');
        const outside = await importAsset(join(root, 'outside.wav'), 'Outside annotation bounds');
        const manuscript = (
          await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {})
        ).find((m) => m.title.und === 'Clip')!;
        const other = await desktopCall<Manuscript>(page, session, 'manuscripts.create', {
          title: { und: 'Other source consumer' },
          assetId: original.id,
        });
        const independent = await desktopCall<Manuscript>(page, session, 'manuscripts.create', {
          title: { und: 'Independent same-byte record' },
          assetId: same.asset.id,
        });
        const linked = await desktopCall<AssetSnapshot>(page, session, 'assets.link', {
          assetId: original.id,
          assetExpectedRevision: original.metadata_revision,
          operationId: 'shared-source-attachment',
          target: { kind: 'manuscript', id: manuscript.id },
          information: {},
        });
        const layers = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
          manuscriptId: manuscript.id,
        });
        const layer = layers[0]!;
        const before = await desktopCall<Unit[]>(page, session, 'units.list', {
          layerId: layer.id,
        });
        const source = async () =>
          (await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {})).find(
            (m) => m.id === manuscript.id,
          )!.assetId;
        // Reconnect the actual timed source through its production UI before changing its identity.
        const media = (
          await desktopCall<{ id: string; relpath: string }[]>(page, session, 'media.list', {})
        ).find((m) => m.id === original.media_id)!;
        const managed = join(folder, media.relpath),
          bytes = readFileSync(managed);
        const backup = join(root, 'original-backup.wav');
        writeFileSync(backup, bytes);
        const damaged = readback === 'replace' ? 'missing' : 'corrupt';
        if (damaged === 'missing') rmSync(managed);
        else writeFileSync(managed, 'damaged source bytes');
        expect(
          await desktopCall(page, session, 'assets.inspect', { assetId: original.id }),
        ).toMatchObject({ status: damaged });
        const usesBefore = await desktopCall<{ entries: unknown[]; snapshot: unknown }>(
          page,
          session,
          'assets.uses',
          {
            assetId: original.id,
          },
        );
        await page.getByRole('tab', { name: /^(Project materials|项目资料)$/ }).click();
        const reconnectName = /^(Reconnect original file|重连原内容文件)$/;
        const beginReconnect = async (file: string | null) => {
          await page.locator('.transcription-toast-close').evaluateAll((buttons) => {
            for (const button of buttons) (button as HTMLButtonElement).click();
          });
          await page.getByRole('button', { name: original.display_name, exact: true }).click();
          const preview = page.getByRole('dialog', { name: /^(Preview asset|预览资料)$/ });
          await expect(preview.getByRole('alert')).toBeVisible();
          await expect(preview.locator('audio')).toHaveCount(0);
          await stubFolderDialog(app, file);
          await preview.getByRole('button', { name: reconnectName }).click();
          return page.getByRole('dialog', { name: reconnectName });
        };
        // Native chooser cancellation cannot restore bytes or create a new source record.
        await beginReconnect(null);
        await expect(page.getByRole('dialog')).toHaveCount(0);
        expect(
          await desktopCall(page, session, 'assets.inspect', { assetId: original.id }),
        ).toMatchObject({ status: damaged });
        const wrong = await beginReconnect(join(root, 'version.wav'));
        await wrong.getByRole('button', { name: reconnectName }).click();
        await expect(wrong.getByRole('alert')).toBeVisible();
        expect(await source()).toBe(original.id);
        expect(
          await desktopCall(page, session, 'assets.inspect', { assetId: original.id }),
        ).toMatchObject({ status: damaged });
        await wrong.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
        await expect(wrong).toHaveCount(0);
        const reconnect = await beginReconnect(backup);
        await reconnect.getByRole('button', { name: reconnectName }).click();
        await expect(reconnect).toHaveCount(0);
        expect(readFileSync(managed)).toEqual(bytes);
        expect(await desktopCall(page, session, 'assets.get', { assetId: original.id })).toEqual(
          linked,
        );
        expect(await desktopCall(page, session, 'assets.uses', { assetId: original.id })).toEqual(
          usesBefore,
        );
        expect(await desktopCall(page, session, 'units.list', { layerId: layer.id })).toEqual(
          before,
        );
        await page.getByRole('button', { name: original.display_name, exact: true }).click();
        const recovered = page.getByRole('dialog', { name: /^(Audio preview|录音预览)$/ });
        await expect
          .poll(() =>
            recovered
              .locator('audio')
              .evaluate((el: HTMLAudioElement) => el.readyState >= 1 && el.duration > 0),
          )
          .toBe(true);
        await page.screenshot({ path: info.outputPath(`reconnected-${damaged}.png`) });
        await recovered
          .getByRole('button', { name: /^(Close|关闭)$/ })
          .last()
          .click();
        await reopen();
        expect(await source()).toBe(original.id);
        expect(readFileSync(managed)).toEqual(bytes);
        expect(
          await desktopCall(page, session, 'assets.uses', { assetId: original.id }),
        ).toMatchObject({ entries: usesBefore.entries, snapshot: usesBefore.snapshot });
        expect(await desktopCall(page, session, 'units.list', { layerId: layer.id })).toEqual(
          before,
        );
        await page.getByRole('button', { name: 'Clip', exact: true }).click();
        await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
        await expect(page.locator('.desktop-tx-source-name')).toHaveText('clip.wav');
        const trigger = page.getByRole('button', {
          name: zh ? '关联新录音…' : 'Link new recording…',
          exact: true,
        });
        await trigger.focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('dialog')).toBeVisible();
        await expect(page.getByRole('menu')).toHaveCount(0);
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(trigger).toBeFocused();
        const placement = await page.locator('.desktop-tx-source').evaluate((el) => ({
          x: el.getBoundingClientRect().left,
          clockRight: el.previousElementSibling!.getBoundingClientRect().right,
        }));
        expect(placement.x).toBeGreaterThanOrEqual(placement.clockRight);
        await sourceAction();
        let dialog = page.getByRole('dialog');
        await expect(dialog.getByRole('radio', { name: /Noise-reduced/ })).toHaveCount(1);
        await capturePanelThemes(dialog, 'material-source-change');
        await dialog.getByRole('radio', { name: /Same-byte source/ }).check();
        await dialog.getByRole('button', { name: zh ? '取消' : 'Cancel', exact: true }).click();
        expect(await source()).toBe(original.id);
        await sourceAction();
        dialog = page.getByRole('dialog');
        await dialog.getByRole('radio', { name: /Same-byte source/ }).check();
        await dialog
          .getByRole('button', {
            name: zh ? '更改转写媒体' : 'Change transcription media',
            exact: true,
          })
          .click();
        await expect(dialog).toHaveCount(0);
        expect(await source()).toBe(same.asset.id);
        await expect(page.locator('.desktop-tx-source-name')).toHaveText(same.asset.display_name);
        await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+z`);
        await expect.poll(source).toBe(original.id);
        await expect(page.locator('.desktop-tx-source-name')).toHaveText(original.display_name);
        await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+Shift+z`);
        await expect.poll(source).toBe(same.asset.id);
        await expect(page.locator('.desktop-tx-source-name')).toHaveText(same.asset.display_name);
        await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+z`);
        await expect.poll(source).toBe(original.id);
        expect(await desktopCall(page, session, 'units.list', { layerId: layer.id })).toEqual(
          before,
        );
        await sourceAction();
        dialog = page.getByRole('dialog');
        await dialog.getByRole('radio', { name: /Outside annotation bounds/ }).check();
        await attach(dialog);
        const alignment = page.getByTestId('source-alignment-bar');
        await expect(alignment).toBeVisible();
        await expect(alignment.getByTestId('source-alignment-chip-danger')).toBeVisible();
        await alignment.getByRole('button', { name: /^(Cancel alignment|取消对齐)$/ }).click();
        await page.getByRole('button', { name: /^(Confirm cancel|确认取消对齐)$/ }).click();
        await expect(alignment).toHaveCount(0);
        expect(await source()).toBe(original.id);

        // Missing old bytes must not block alignment against a verified replacement.
        if (damaged === 'missing') rmSync(managed);
        else writeFileSync(managed, 'damaged again before alignment');
        await expect(
          page.getByRole('button', {
            name: zh ? '关联新录音…' : 'Link new recording…',
            exact: true,
          }),
        ).toBeVisible();
        await sourceAction();
        dialog = page.getByRole('dialog');
        await dialog.getByRole('radio', { name: /Noise-reduced version/ }).check();
        await attach(dialog);
        await expect(alignment.getByTestId('source-alignment-chip-ok')).toBeVisible();
        await alignment.getByTestId('source-alignment-end-check').check();
        await page.getByTestId('source-alignment-complete').click();
        const confirmation = page.getByTestId('source-alignment-confirm-dialog');
        await expect(confirmation).toBeVisible();
        await page.setViewportSize({ width: 960, height: 900 });
        await page.evaluate(() => {
          document.documentElement.dataset.theme = 'dark';
          document.documentElement.style.setProperty('--ui-font-scale', '1.4');
        });
        await page.screenshot({ path: info.outputPath('alignment-960-dark-140.png') });
        expect(await confirmation.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        await page.getByTestId('source-alignment-confirm-submit').click();
        await expect(alignment).toHaveCount(0);
        await expect.poll(source).toBe(version.asset.id);
        await expect(page.locator('.desktop-tx-source-name')).toHaveText('Noise-reduced version');
        await page.evaluate(() => {
          document.documentElement.dataset.theme = 'light';
          document.documentElement.style.setProperty('--ui-font-scale', '1');
        });
        await page.setViewportSize({ width: 1440, height: 900 });
        // Applying or replaying alignment updates row timestamps even at zero offset.
        const comparable = (units: Unit[]) => units.map((unit) => ({ ...unit, updatedAt: null }));
        const viaHistory = readback === 'redo' && historyUiEnabled;
        const panel = () => page.getByRole('dialog', { name: /^(Operation history|操作历史)$/ });
        const jumpAlignment = async (action: string) => {
          await page
            .getByRole('button', { name: /^(Operation history|操作历史)/ })
            .click({ timeout: 5000 });
          const row = panel().locator('[aria-current="step"]');
          if (action === 'undo')
            await expect(row).toContainText(/Complete source alignment|完成来源对齐/, {
              timeout: 5000,
            });
          await row.press(action === 'undo' ? 'ArrowDown' : 'ArrowUp');
          await page.keyboard.press('Enter');
        };
        if (viaHistory) {
          await jumpAlignment('undo');
          await expect(panel().getByRole('button', { name: /^(Reload|重新读取)$/ })).toBeVisible({
            timeout: 5000,
          });
          expect(await source()).toBe(version.asset.id);
          await page.keyboard.press('Escape');
        }
        // Repair the historical target before asking undo to make it playable again.
        await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
        await page.getByRole('tab', { name: /^(Project materials|项目资料)$/ }).click();
        const waveformErrors: string[] = [];
        if (viaHistory)
          page.on('console', (message) => {
            if (message.text().includes('WaveSurfer load rejected'))
              waveformErrors.push(message.text());
          });
        const historical = await beginReconnect(backup);
        await historical.getByRole('button', { name: reconnectName }).click();
        await expect(historical).toHaveCount(0);
        expect(readFileSync(managed)).toEqual(bytes);
        await page.getByRole('tab', { name: /^(Transcripts|转写稿)$/ }).click();
        await page.getByRole('button', { name: 'Clip', exact: true }).click();
        await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
        for (const action of readback === 'replace'
          ? []
          : readback === 'undo'
            ? ['undo']
            : ['undo', 'redo']) {
          if (viaHistory) {
            await jumpAlignment(action);
            await expect(page.locator('.desktop-tx-source-name')).toHaveText(
              action === 'undo' ? 'clip.wav' : 'Noise-reduced version',
              { timeout: 6000 },
            );
            await expect(panel().getByRole('combobox')).toBeEnabled({ timeout: 6000 });
            await page.keyboard.press('Escape');
            const media = transcriptionMedia(page);
            const position = () => media.evaluate((el) => (el as HTMLMediaElement).currentTime);
            await expect(page.locator('.desktop-tx-play')).toBeEnabled({ timeout: 6000 });
            const start = await position();
            await page.locator('.desktop-tx-play').click();
            await expect.poll(position).toBeGreaterThan(start);
            await page.getByRole('button', { name: /^(Operation history|操作历史)/ }).click();
            await expect(panel()).toBeVisible();
            await expect
              .poll(() => media.evaluate((el) => (el as HTMLMediaElement).paused))
              .toBe(true);
            await page.keyboard.press('Escape');
            expect(waveformErrors).toEqual([]);
          } else
            await page.keyboard.press(
              `${process.platform === 'darwin' ? 'Meta' : 'Control'}+${action === 'redo' ? 'Shift+' : ''}z`,
            );
          const expected = action === 'undo' ? original.id : version.asset.id;
          await expect.poll(source).toBe(expected);
          expect(
            comparable(
              await desktopCall<Unit[]>(page, session, 'units.list', {
                layerId: layer.id,
              }),
            ),
          ).toEqual(comparable(before));
          await page.screenshot({ path: info.outputPath(`source-${action}.png`) });
        }
        await reopen();
        const finalAssetId = readback === 'undo' ? original.id : version.asset.id;
        expect(await source()).toBe(finalAssetId);
        expect(readFileSync(managed)).toEqual(bytes);
        expect(
          comparable(
            await desktopCall<Unit[]>(page, session, 'units.list', {
              layerId: layer.id,
            }),
          ),
        ).toEqual(comparable(before));
        const uses = await desktopCall<{ entries: { origin: string; id: string }[] }>(
          page,
          session,
          'assets.uses',
          { assetId: finalAssetId },
        );
        expect(uses.entries.some((e) => e.origin === 'recording' && e.id === manuscript.id)).toBe(
          true,
        );
        const all = await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {});
        expect(all.find((m) => m.id === other.id)?.assetId).toBe(original.id);
        expect(all.find((m) => m.id === independent.id)?.assetId).toBe(same.asset.id);
        const originalUses = await desktopCall<{
          entries: {
            origin: string;
            id: string;
            link: { id: string; manuscript_id: string } | null;
          }[];
        }>(page, session, 'assets.uses', { assetId: original.id });
        expect(
          originalUses.entries
            .filter((e) => e.origin === 'recording')
            .map((e) => e.id)
            .sort(),
        ).toEqual((readback === 'undo' ? [manuscript.id, other.id] : [other.id]).sort());
        expect(
          originalUses.entries.filter((e) => e.origin === 'link').map((e) => e.link?.id),
        ).toEqual(linked.links.map((link) => link.id));
        for (const assetId of [original.id, same.asset.id]) {
          expect(
            await desktopCall(page, session, 'assets.previewDelete', { assetId }),
          ).toMatchObject({ canDelete: false });
          expect(await desktopCall(page, session, 'assets.inspect', { assetId })).toMatchObject({
            status: 'ready',
          });
        }
        expect(outside.asset.id).not.toBe(version.asset.id);
      } finally {
        await app.close();
        rmSync(root, { recursive: true, force: true });
      }
    });
  }
}
