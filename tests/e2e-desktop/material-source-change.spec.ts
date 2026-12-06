import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import type { AssetSnapshot, ProjectAssetRow } from '../../src/db/desktop/projectAssets';
import type { Manuscript } from '../../src/db/desktop/manuscripts';
import type { Unit } from '../../src/db/desktop/units';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  desktopCall,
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
    test(`material source change: ordinary version undo redo and process readback ${locale} ${readback}`, async ({}, info) => {
      const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
      if (!seed) throw new Error('Desktop project seed required');
      const root = mkdtempSync(join(tmpdir(), 'jieyu-source-change-')),
        folder = join(root, 'project'),
        profile = join(root, 'profile');
      cpSync(seed, folder, { recursive: true });
      rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
      writeFileSync(join(root, 'version.wav'), wav(2.5));
      writeFileSync(join(root, 'outside.wav'), wav(2.501));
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
      const sourceAction = async (version: boolean) => {
        await page
          .getByRole('button', {
            name: zh ? '更改转写媒体' : 'Change transcription media',
            exact: true,
          })
          .click();
        await page.screenshot({ path: info.outputPath('source-menu.png') });
        await page
          .getByRole('menuitem', {
            name: version
              ? zh
                ? '替换为同一录音的其他版本…'
                : 'Replace recording version…'
              : zh
                ? '更换转写媒体…'
                : 'Change transcription media…',
            exact: true,
          })
          .click();
      };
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
        const outside = await importAsset(join(root, 'outside.wav'), 'Outside tolerance');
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
        await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
        await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
        await expect(page.locator('.desktop-tx-source-name')).toHaveText('clip.wav');
        const trigger = page.getByRole('button', {
          name: zh ? '更改转写媒体' : 'Change transcription media',
          exact: true,
        });
        await trigger.focus();
        await page.keyboard.press('Enter');
        await expect(page.getByRole('menu')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('menu')).toHaveCount(0);
        await expect(trigger).toBeFocused();
        const placement = await page.locator('.desktop-tx-source').evaluate((el) => ({
          x: el.getBoundingClientRect().left,
          clockRight: el.previousElementSibling!.getBoundingClientRect().right,
        }));
        expect(placement.x).toBeGreaterThanOrEqual(placement.clockRight);
        await sourceAction(false);
        let dialog = page.getByRole('dialog');
        await expect(dialog.getByRole('radio', { name: /Noise-reduced/ })).toHaveCount(0);
        await dialog.getByRole('radio', { name: /Same-byte source/ }).check();
        await dialog.getByRole('button', { name: zh ? '取消' : 'Cancel', exact: true }).click();
        expect(await source()).toBe(original.id);
        await sourceAction(false);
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
        await page.keyboard.press(`${process.platform === 'darwin' ? 'Meta' : 'Control'}+z`);
        await expect.poll(source).toBe(original.id);
        await sourceAction(true);
        dialog = page.getByRole('dialog');
        await dialog.getByRole('radio', { name: /Outside tolerance/ }).check();
        await dialog.getByRole('button', { name: zh ? '继续' : 'Continue', exact: true }).click();
        await expect(
          dialog.getByRole('button', { name: zh ? '替换版本' : 'Replace version', exact: true }),
        ).toBeDisabled();
        await expect(dialog.getByText(/0.501/)).toBeVisible();
        await dialog.getByRole('button', { name: zh ? '取消' : 'Cancel', exact: true }).click();
        expect(await source()).toBe(original.id);
        await sourceAction(true);
        dialog = page.getByRole('dialog');
        await dialog.getByRole('radio', { name: /Noise-reduced version/ }).check();
        await dialog.getByRole('button', { name: zh ? '继续' : 'Continue', exact: true }).click();
        const replace = dialog.getByRole('button', {
          name: zh ? '替换版本' : 'Replace version',
          exact: true,
        });
        await expect(replace).toBeDisabled();
        await dialog.getByRole('checkbox').check();
        await page.setViewportSize({ width: 960, height: 900 });
        await page.evaluate(() => {
          document.documentElement.dataset.theme = 'dark';
          document.documentElement.style.setProperty('--ui-font-scale', '1.4');
        });
        await page.screenshot({ path: info.outputPath('version-960-dark-140.png') });
        expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
        await replace.click();
        await expect(dialog).toHaveCount(0);
        await expect.poll(source).toBe(version.asset.id);
        await expect(page.locator('.desktop-tx-source-name')).toHaveText('Noise-reduced version');
        await expect(
          page
            .locator('.transcription-toast')
            .filter({ hasText: zh ? '已替换版本' : 'Version replaced' }),
        ).toBeVisible();
        const toastPosition = await page
          .locator('.transcription-toast-container')
          .evaluate((el) => {
            const r = el.getBoundingClientRect();
            return {
              center: r.left + r.width / 2,
              expectedCenter: innerWidth / 2,
              bottom: innerHeight - r.bottom,
            };
          });
        expect(toastPosition.center).toBeCloseTo(toastPosition.expectedCenter, 0);
        expect(toastPosition.bottom).toBeCloseTo(64, 0);
        await page.evaluate(() => {
          document.documentElement.dataset.theme = 'light';
          document.documentElement.style.setProperty('--ui-font-scale', '1');
        });
        await page.setViewportSize({ width: 1440, height: 900 });
        for (const action of readback === 'replace'
          ? []
          : readback === 'undo'
            ? ['undo']
            : ['undo', 'redo']) {
          await page.keyboard.press(
            `${process.platform === 'darwin' ? 'Meta' : 'Control'}+${action === 'redo' ? 'Shift+' : ''}z`,
          );
          const expected = action === 'undo' ? original.id : version.asset.id;
          await expect.poll(source).toBe(expected);
          expect(
            await desktopCall<Unit[]>(page, session, 'units.list', { layerId: layer.id }),
          ).toEqual(before);
          await page.screenshot({ path: info.outputPath(`source-${action}.png`) });
        }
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
        const finalAssetId = readback === 'undo' ? original.id : version.asset.id;
        expect(await source()).toBe(finalAssetId);
        expect(
          await desktopCall<Unit[]>(page, session, 'units.list', { layerId: layer.id }),
        ).toEqual(before);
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
