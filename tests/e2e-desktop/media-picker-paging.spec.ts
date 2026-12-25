import { capturePanelThemes } from './panel-theme-capture';
import { cpSync, mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, expect } from '@playwright/test';
import type { AssetCatalogItem } from '../../src/db/desktop/projectAssetContent';
import { dashboardEnabled } from './desktop-flags';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  desktopCall,
  expandContextPane,
} from './project-flow.fixtures';

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`media picker paging: 101 real assets in creation and source change ${locale}`, async ({}, info) => {
    test.skip(!dashboardEnabled, 'Dashboard defaults off');
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('Desktop seed required');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-picker-paging-')),
      folder = join(root, 'project');
    cpSync(seed, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { force: true, recursive: true });
    const app = await launch('picker-paging', undefined, undefined, undefined, locale);
    const page = await app.firstWindow();
    try {
      await page.setViewportSize({ width: 1440, height: 900 });
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
        .click();
      const session = await chosenSessionId(app);
      const catalog = () => desktopCall<AssetCatalogItem[]>(page, session, 'assets.catalog', {});
      const eligible = (items: AssetCatalogItem[]) =>
        items.filter(
          (i) => i.asset.media_qualification_status === 'ready' && i.content.status === 'present',
        );
      const initial = eligible(await catalog()).length;
      const bytes = readFileSync(join(folder, 'clip.wav')),
        sha256 = createHash('sha256').update(bytes).digest('hex');
      for (let i = initial; i < 101; i++) {
        const relpath = `paging-${i}.wav`;
        cpSync(join(folder, 'clip.wav'), join(folder, relpath));
        await desktopCall(page, session, 'media.create', {
          relpath,
          filename: `Paging ${String(i).padStart(3, '0')}`,
          sha256,
          duration: bytes.readUInt32LE(40) / bytes.readUInt32LE(28),
        });
      }
      const available = eligible(await catalog());
      expect(available).toHaveLength(101);
      const target = available.at(-1)!;
      const checkPicker = async (confirm: RegExp) => {
        const picker = page.getByRole('dialog', {
          name: /^(Choose transcription media|选择转写媒体|Link new recording…|关联新录音…)$/,
        });
        await capturePanelThemes(picker, 'media-picker');
        await expect(picker.getByRole('radio')).toHaveCount(100);
        const stage = confirm.test('Use selected media') ? 'creation' : 'change';
        await page.screenshot({ path: info.outputPath(`picker-100-${stage}.png`) });
        const targetRadio = picker.locator(`input[type=radio][value="${target.asset.id}"]`);
        await expect(targetRadio).toHaveCount(0);
        await picker.getByRole('button', { name: /^(Show more|显示更多)$/ }).click();
        await expect(picker.getByRole('radio')).toHaveCount(101);
        await targetRadio.check();
        await expect(targetRadio).toBeChecked();
        await picker.getByRole('searchbox').fill(target.asset.display_name);
        await expect(picker.getByRole('radio')).toHaveCount(1);
        await expect(targetRadio).toBeChecked();
        await page.screenshot({ path: info.outputPath('picker-101-search.png') });
        await picker.getByRole('searchbox').fill('');
        await expect(picker.getByRole('radio')).toHaveCount(100);
        await picker.getByRole('button', { name: /^(Show more|显示更多)$/ }).click();
        await expect(targetRadio).toBeChecked();
        await picker.getByRole('button', { name: confirm }).click();
        await expect(picker).toHaveCount(0);
      };
      await page.getByRole('button', { name: /^(New transcript|新建文稿)$/ }).click();
      const form = page.getByRole('dialog', { name: /^(New transcript|新建转写稿)$/ });
      await form.getByRole('radio', { name: /^(Project assets|项目资料)$/ }).check();
      await form
        .getByRole('button', { name: /^(Choose transcription media|选择转写媒体)$/ })
        .click();
      await checkPicker(/^(Use selected media|使用所选媒体)$/);
      await expect(
        form.getByRole('button', { name: target.asset.display_name, exact: true }),
      ).toBeVisible();
      await form.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
      cpSync(join(folder, 'clip.wav'), join(folder, 'paging-extra.wav'));
      await desktopCall(page, session, 'media.create', {
        relpath: 'paging-extra.wav',
        filename: 'Paging extra',
        sha256,
        duration: bytes.readUInt32LE(40) / bytes.readUInt32LE(28),
      });
      const draft = await desktopCall<{ id: string }>(page, session, 'manuscripts.create', {
        title: { und: 'Paging source draft' },
        assetId: available[0]!.asset.id,
      });
      await desktopCall(page, session, 'layers.create', {
        manuscriptId: draft.id,
        key: 'paging',
        name: { und: 'Paging transcript' },
        tierType: 'time-aligned',
        contentType: 'transcription',
      });
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await expandContextPane(page);
      const manuscripts = page.getByRole('button', { name: /^(Transcripts|转写稿)$/ });
      if ((await manuscripts.getAttribute('aria-expanded')) === 'false') await manuscripts.click();
      await page.getByRole('button', { name: /^Paging source draft/ }).click();
      await page
        .getByRole('button', { name: /^(Link new recording…|关联新录音…)$/ })
        .click();
      await checkPicker(/^(Change transcription media|更改转写媒体)$/);
      expect(
        (
          await desktopCall<{ id: string; assetId: string }[]>(
            page,
            session,
            'manuscripts.list',
            {},
          )
        ).find((m) => m.id === draft.id)?.assetId,
      ).toBe(target.asset.id);
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
