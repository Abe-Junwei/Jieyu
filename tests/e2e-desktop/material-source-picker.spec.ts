import { capturePanelThemes } from './panel-theme-capture';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test, expect } from '@playwright/test';
import type { AssetSnapshot, ProjectAssetRow } from '../../src/db/desktop/projectAssets';
import type { Manuscript } from '../../src/db/desktop/manuscripts';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import { dashboardEnabled } from './desktop-flags';
import { assetNamingEnabled } from './asset-flags';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  desktopCall,
  documentAction,
} from './project-flow.fixtures';

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`material source picker: asset identity create cancel and process reopen ${locale}`, async ({}, info) => {
    test.skip(!dashboardEnabled, 'Dashboard defaults off');
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    const decoder = process.env.JIEYU_DESKTOP_TEST_FFMPEG_PATH;
    if (!seed || !decoder) throw new Error('Desktop seed and bundled FFmpeg required');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-source-ui-'));
    const folder = join(root, 'project');
    cpSync(seed, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
    const profile = join(root, 'profile');
    const env = { JIEYU_DESKTOP_FFMPEG_PATH: decoder };
    let app = await launch('source-picker', profile, env, undefined, locale);
    const zh = locale === 'zh-CN';
    try {
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      let page = await app.firstWindow();
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…)$/ })
        .click();
      let sessionId = await chosenSessionId(app);
      const original = (
        await desktopCall<ProjectAssetRow[]>(page, sessionId, 'assets.list', {})
      ).find((row) => row.display_name === 'clip.wav')!;
      expect(original.media_qualification_status).toBe('ready');
      await stubFolderDialog(app, join(folder, 'clip.wav'));
      const duplicate = await page.evaluate(async (sessionId) => {
        const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
          .jieyuDesktop;
        const candidate = await host.chooseProjectAsset(sessionId);
        if ('cancelled' in candidate) throw new Error('Cancelled');
        return host.desktopCall(sessionId, 'assets.import', {
          operationId: crypto.randomUUID(),
          candidateId: candidate.candidateId,
          choice: { kind: 'new', information: { displayName: 'Independent source' } },
          association: null,
        }) as Promise<AssetSnapshot>;
      }, sessionId);
      expect(duplicate.asset.media_id).toBe(original.media_id);
      await page
        .getByRole('tab', { name: zh ? '项目资料' : 'Project materials', exact: true })
        .click();
      const beforeCancel = (
        await desktopCall<ProjectAssetRow[]>(page, sessionId, 'assets.list', {})
      ).length;
      await app.evaluate(
        (main, file) => {
          const state = globalThis as unknown as {
            assetChoiceEntered: boolean;
            releaseAssetChoice: () => void;
          };
          state.assetChoiceEntered = false;
          (
            main as unknown as {
              dialog: { showOpenDialog: () => Promise<{ canceled: boolean; filePaths: string[] }> };
            }
          ).dialog.showOpenDialog = () =>
            new Promise((resolve) => {
              state.assetChoiceEntered = true;
              state.releaseAssetChoice = () => resolve({ canceled: false, filePaths: [file] });
            });
        },
        join(folder, 'clip.wav'),
      );
      await page
        .getByRole('button', { name: zh ? '导入资料' : 'Import asset', exact: true })
        .click();
      await expect
        .poll(() =>
          app.evaluate(
            () => (globalThis as unknown as { assetChoiceEntered: boolean }).assetChoiceEntered,
          ),
        )
        .toBe(true);
      await page
        .getByRole('dialog', { name: zh ? '导入项目资料' : 'Import project asset', exact: true })
        .getByRole('button', { name: zh ? '取消检查' : 'Cancel check', exact: true })
        .click();
      await app.evaluate(() =>
        (globalThis as unknown as { releaseAssetChoice: () => void }).releaseAssetChoice(),
      );
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(
        (await desktopCall<ProjectAssetRow[]>(page, sessionId, 'assets.list', {})).length,
      ).toBe(beforeCancel);
      const openAsset = async (id: string) => {
        await page
          .getByRole('tab', { name: zh ? '项目资料' : 'Project materials', exact: true })
          .click();
        const row = page.locator(`[data-asset-id="${id}"]`);
        await expect(
          row.getByText(zh ? '可用于转写' : 'Available for transcription', { exact: true }),
        ).toBeVisible();
        await row
          .getByRole('button', {
            name: zh
              ? `资料操作：${id === original.id ? original.display_name : 'Independent source'}`
              : `Asset actions: ${id === original.id ? original.display_name : 'Independent source'}`,
            exact: true,
          })
          .click();
        await page
          .getByRole('menuitem', {
            name: zh ? '用此资料新建转写稿…' : 'Create manuscript from this asset…',
            exact: true,
          })
          .click();
        return page.getByRole('dialog', {
          name: zh ? '新建转写稿' : 'New transcript',
          exact: true,
        });
      };
      let form = await openAsset(original.id);
      await expect(
        form.getByLabel(zh ? '转写稿名称（必填）' : 'Transcript name (required)'),
      ).toHaveValue(assetNamingEnabled ? 'clip-01' : 'clip');
      await form.getByRole('button', { name: original.display_name, exact: true }).click();
      let picker = page.getByRole('dialog', {
        name: zh ? '选择转写媒体' : 'Choose transcription media',
        exact: true,
      });
      await capturePanelThemes(picker, 'material-source-picker');
      await picker.getByRole('radio', { name: /Independent source/ }).check();
      await page.setViewportSize({ width: 960, height: 900 });
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'dark';
        document.documentElement.style.setProperty('--ui-font-scale', '1.4');
      });
      await page.screenshot({ path: info.outputPath('source-picker-960-dark-140.png') });
      expect(await picker.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
      await picker.getByRole('button', { name: zh ? '取消' : 'Cancel', exact: true }).click();
      await page.evaluate(() => {
        document.documentElement.dataset.theme = 'light';
        document.documentElement.style.setProperty('--ui-font-scale', '1');
      });
      await page.setViewportSize({ width: 1440, height: 1000 });
      form = page.getByRole('dialog', { name: zh ? '新建转写稿' : 'New transcript', exact: true });
      await expect(
        form.getByRole('button', { name: original.display_name, exact: true }),
      ).toBeVisible();
      await form
        .getByLabel(zh ? '转写稿名称（必填）' : 'Transcript name (required)')
        .fill('Selected original');
      await page.screenshot({ path: info.outputPath('source-create-prefilled.png') });
      await form
        .getByRole('button', { name: zh ? '创建转写稿' : 'Create transcript', exact: true })
        .click();
      await expect(form).toHaveCount(0);
      let manuscripts = await desktopCall<Manuscript[]>(page, sessionId, 'manuscripts.list', {});
      const first = manuscripts.find((row) => row.title.und === 'Selected original')!;
      expect(first).toMatchObject({ assetId: original.id, mediaId: original.media_id });
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      form = await openAsset(duplicate.asset.id);
      await form.getByRole('button', { name: 'Independent source', exact: true }).click();
      picker = page.getByRole('dialog', {
        name: zh ? '选择转写媒体' : 'Choose transcription media',
        exact: true,
      });
      await picker.getByRole('radio', { name: /clip.wav/ }).check();
      await picker
        .getByRole('button', { name: zh ? '使用所选媒体' : 'Use selected media', exact: true })
        .click();
      await expect(form.getByRole('button', { name: 'clip.wav', exact: true })).toBeVisible();
      await form.getByRole('button', { name: zh ? '取消' : 'Cancel', exact: true }).click();
      expect(
        (await desktopCall<Manuscript[]>(page, sessionId, 'manuscripts.list', {})).length,
      ).toBe(manuscripts.length);
      form = await openAsset(duplicate.asset.id);
      await form
        .getByLabel(zh ? '转写稿名称（必填）' : 'Transcript name (required)')
        .fill('Selected independent');
      await form
        .getByRole('button', { name: zh ? '创建转写稿' : 'Create transcript', exact: true })
        .click();
      await expect(form).toHaveCount(0);
      await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
      manuscripts = await desktopCall<Manuscript[]>(page, sessionId, 'manuscripts.list', {});
      const second = manuscripts.find((row) => row.title.und === 'Selected independent')!;
      expect(second).toMatchObject({ assetId: duplicate.asset.id, mediaId: original.media_id });
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      await expect(page.getByTestId('desktop-transcription-workspace')).toHaveCount(0);
      const create = page.getByRole('button', { name: zh ? '新建文稿' : 'New transcript', exact: true });
      await expect(create).toBeEnabled();
      await create.press('Enter');
      form = page.getByRole('dialog', { name: zh ? '新建转写稿' : 'New transcript', exact: true });
      await expect(form).toBeVisible();
      await form
        .getByLabel(zh ? '转写稿名称（必填）' : 'Transcript name (required)')
        .fill('Empty then selected');
      await form
        .getByRole('button', { name: zh ? '创建转写稿' : 'Create transcript', exact: true })
        .click();
      await expect(form).toHaveCount(0);
      const empty = (await desktopCall<Manuscript[]>(page, sessionId, 'manuscripts.list', {})).find(
        (row) => row.title.und === 'Empty then selected',
      )!;
      expect(empty.assetId).toBeNull();
      await documentAction(page, /^(Attach recording|关联录音)$/);
      picker = page.getByRole('dialog', {
        name: zh ? '选择转写媒体' : 'Choose transcription media',
        exact: true,
      });
      await picker.getByRole('radio', { name: /clip.wav/ }).check();
      await picker.getByRole('button', { name: zh ? '取消' : 'Cancel', exact: true }).click();
      expect(
        (await desktopCall<Manuscript[]>(page, sessionId, 'manuscripts.list', {})).find(
          (row) => row.id === empty.id,
        )?.assetId,
      ).toBeNull();
      await documentAction(page, /^(Attach recording|关联录音)$/);
      picker = page.getByRole('dialog', {
        name: zh ? '选择转写媒体' : 'Choose transcription media',
        exact: true,
      });
      await picker.getByRole('radio', { name: /Independent source/ }).check();
      await picker
        .getByRole('button', { name: zh ? '使用所选媒体' : 'Use selected media', exact: true })
        .click();
      await expect(picker).toHaveCount(0);
      expect(
        (await desktopCall<Manuscript[]>(page, sessionId, 'manuscripts.list', {})).find(
          (row) => row.id === empty.id,
        ),
      ).toMatchObject({ assetId: duplicate.asset.id, mediaId: original.media_id });
      await app.close();
      app = await launch('source-picker-reopen', profile, env, undefined, locale);
      page = await app.firstWindow();
      const restored = await page.evaluate(async () => {
        const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
          .jieyuDesktop;
        return host.restoreStartupProject();
      });
      if (!('sessionId' in restored) || !restored.sessionId)
        throw new Error('Project did not restore');
      sessionId = restored.sessionId;
      const reopened = await desktopCall<Manuscript[]>(page, sessionId, 'manuscripts.list', {});
      expect(reopened.find((row) => row.id === first.id)).toMatchObject({
        assetId: original.id,
        mediaId: original.media_id,
      });
      expect(reopened.find((row) => row.id === second.id)).toMatchObject({
        assetId: duplicate.asset.id,
        mediaId: original.media_id,
      });
      const uses = await desktopCall<{ entries: { id: string; origin: string }[] }>(
        page,
        sessionId,
        'assets.uses',
        { assetId: duplicate.asset.id },
      );
      expect(
        uses.entries
          .filter((row) => row.origin === 'recording')
          .map((row) => row.id)
          .sort(),
      ).toEqual([second.id, empty.id].sort());
      expect(reopened.find((row) => row.id === empty.id)).toMatchObject({
        assetId: duplicate.asset.id,
        mediaId: original.media_id,
      });
      // Creation does not launch an automatic transcription task.
      expect(
        await page.evaluate(
          async ({ sessionId, ids }) => {
            const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
              .jieyuDesktop;
            return Promise.all(
              ids.map((manuscriptId) =>
                host.desktopCall(sessionId, 'modelRuns.listAcceptable', { manuscriptId }),
              ),
            );
          },
          { sessionId, ids: [first.id, second.id] },
        ),
      ).toEqual([[], []]);
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
