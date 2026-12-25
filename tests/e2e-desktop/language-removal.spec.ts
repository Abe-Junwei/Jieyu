import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MetadataSnapshot } from '../../src/db/desktop/metadataSnapshot';
import type { LayerMetadataView } from '../../src/db/desktop/layerMetadata';
import { fieldwork } from './fieldwork-flags';
import { capturePanelThemes } from './panel-theme-capture';
import { dashboardEnabled } from './desktop-flags';
import {
  chosenSessionId,
  desktopCall,
  launch,
  rememberChosenSession,
  stubFolderDialog,
} from './project-flow.fixtures';

async function multilingualFixture(page: Page, session: string) {
  const call = <T>(method: string, args: unknown) => desktopCall<T>(page, session, method, args);
  const { id } = await call<{ id: string }>('project.get', {});
  const read = () => call<MetadataSnapshot>('project.metadata.get', { id });
  let parentId = (await read()).objectLanguages[0]!.languageId;
  for (const [varietyKind, name] of [
    ['dialect', 'West'],
    ['vernacular', 'Valley'],
  ] as const) {
    const current = await read();
    const draftId = randomUUID();
    const saved = await call<MetadataSnapshot>('project.metadata.update', {
      id,
      operationId: randomUUID(),
      expectedRevision: current.revision,
      patch: {
        objectLanguages: [...current.objectLanguages, { languageId: draftId, orthographyId: null }],
        workingLanguages: [
          ...current.workingLanguages,
          { languageId: draftId, orthographyId: null },
        ],
        newLanguages: [
          {
            draftId,
            parentId,
            varietyKind,
            definition: { name: { und: name }, sourceType: 'user-custom' },
          },
        ],
      },
    });
    parentId = saved.objectLanguages.at(-1)!.languageId;
  }
  // Roles sit on the most specific node, so bindings need a second language to survive deletion.
  const current = await read();
  const draftId = randomUUID();
  await call('project.metadata.update', {
    id,
    operationId: randomUUID(),
    expectedRevision: current.revision,
    patch: {
      objectLanguages: [...current.objectLanguages, { languageId: draftId, orthographyId: null }],
      workingLanguages: [...current.workingLanguages, { languageId: draftId, orthographyId: null }],
      newLanguages: [
        { draftId, definition: { name: { und: 'Neighbor' }, sourceType: 'user-custom' } },
      ],
    },
  });
  const { id: manuscriptId } = await call<{ id: string }>('manuscripts.createText', {
    title: { und: 'Valley sample' },
    operationId: randomUUID(),
  });
  const { id: layerId } = await call<{ id: string }>('layers.create', {
    manuscriptId,
    key: 'example',
    name: { und: 'Speech layer' },
    tierType: 'time-aligned',
    contentType: 'transcription',
    operationId: randomUUID(),
  });
  const bound = async () => {
    const manuscript = await call<MetadataSnapshot>('manuscripts.metadata.get', {
      id: manuscriptId,
    });
    const layer = await call<LayerMetadataView>('layers.metadata.get', { id: layerId });
    return [(await read()).objectLanguages, manuscript.objectLanguages, layer.members].map(
      (members) => members.some((row) => row.languageId === parentId),
    );
  };
  expect(await bound()).toEqual([true, true, true]);
  return bound;
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1d-6 fieldwork language removal and undo ${locale}`, async () => {
    test.skip(
      !fieldwork || !dashboardEnabled,
      'Requires the dashboard and fieldwork panels',
    );
    const zh = locale === 'zh-CN';
    const root = mkdtempSync(join(tmpdir(), 'jieyu-language-removal-'));
    const folder = join(root, 'project');
    cpSync(process.env.JIEYU_DESKTOP_FLOW_FOLDER!, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { force: true, recursive: true });
    const app = await launch(
      'language-removal',
      join(root, 'profile'),
      undefined,
      undefined,
      locale,
    );
    try {
      const page = await app.firstWindow();
      await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1600, 960));
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…)$/ })
        .click();
      const session = await chosenSessionId(app);
      await expect(
        page.getByRole('heading', { name: 'Synthetic flow project', exact: true }),
      ).toBeVisible();
      const bound = await multilingualFixture(page, session);
      const openEditor = async () => {
        if (await page.locator('.app-side-pane-collapsed').count())
          await page.locator('.app-left-rail-pane-toggle').click();
        await page
          .getByRole('button', {
            name: zh ? '项目信息' : 'Project details',
          })
          .click();
      };
      await openEditor();
      const editor = page.getByRole('region', { name: zh ? '项目信息' : 'Project details' });
      await editor.getByRole('tab', { name: zh ? '项目语言' : 'Project languages' }).click();
      // The directory opens on the most specific role holder; Valley is deleted from its parent.
      await editor.getByRole('button', { name: 'West', exact: true }).click();
      await editor
        .getByRole('button', { name: zh ? '删除「Valley」' : 'Delete Valley', exact: true })
        .press('Enter');
      const transcript = editor.getByRole('button', {
        name: zh ? /^查看 Valley sample \/ 对象语言/ : /^View Valley sample \/ Object languages/,
      });
      const layer = editor.getByRole('button', {
        name: /^(View|查看) Valley sample \/ Speech layer/,
      });
      await expect(transcript).toBeVisible();
      await expect(layer).toBeVisible();
      await transcript.evaluate((button) => button.scrollIntoView({ block: 'center' }));
      await expect(layer).toBeInViewport();
      await capturePanelThemes(editor, 'language-removal');
      await transcript.click();
      const info = page.getByRole('dialog', { name: zh ? '转写稿信息' : 'Transcript details' });
      await expect(info.locator('#metadata-name')).toHaveValue('Valley sample');
      await capturePanelThemes(info, 'language-transcript');
      await info.getByRole('button', { name: zh ? '取消' : 'Cancel', exact: true }).click();
      await expect(transcript).toBeFocused();
      await layer.click();
      const properties = page.getByRole('dialog', { name: zh ? '层属性' : 'Layer properties' });
      await expect(properties).toContainText('Speech layer');
      await expect(properties).toContainText('Valley');
      await capturePanelThemes(properties, 'language-layer');
      await properties.getByRole('button', { name: zh ? '取消' : 'Cancel', exact: true }).click();
      await expect(layer).toBeFocused();
      const save = editor.getByRole('button', { name: zh ? '保存语言' : 'Save language' });
      await save.click();
      const action = zh ? '解除配置并删除' : 'Remove bindings and delete';
      const confirm = page.getByRole('dialog', { name: action });
      await expect(confirm).toContainText('Speech layer');
      await capturePanelThemes(confirm, 'language-confirmation');
      expect(await bound()).toEqual([true, true, true]);
      await confirm.getByRole('button', { name: zh ? '取消' : 'Cancel', exact: true }).click();
      await expect(confirm).toBeHidden();
      await expect(layer).toBeVisible();
      expect(await bound()).toEqual([true, true, true]);
      await save.click();
      await expect(confirm).toContainText('Speech layer');
      await confirm.getByRole('button', { name: action }).click();
      await expect(confirm).toBeHidden();
      await expect.poll(bound).toEqual([false, false, false]);
      await editor.getByRole('button', { name: zh ? '关闭' : 'Close', exact: true }).click();
      await page.locator('.desktop-dashboard h1').click();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
      await expect.poll(bound).toEqual([true, true, true]);

      await openEditor();
      await editor.getByRole('tab', { name: zh ? '项目语言' : 'Project languages' }).click();
      await expect(editor.getByRole('heading', { name: 'Valley', exact: true })).toBeVisible();
      const roles = editor
        .locator('.directory-language-profile .form-disclosure > summary')
        .filter({ hasText: zh ? '项目语言角色' : 'Project language roles' });
      if (!(await editor.locator('.language-role-checks input').first().isVisible()))
        await roles.click();
      const bindings = editor.locator('.language-bindings');
      const role = bindings.locator('input[name=object]');
      await role.uncheck();
      const notice = bindings.getByRole('status');
      await expect(notice).toContainText(
        zh
          ? /已有 .*份转写稿使用「.+ › West › Valley」/
          : /Transcripts using .+ › West › Valley under Object languages/,
      );
      await capturePanelThemes(bindings, 'directory-role-removal');
      await role.check();
      await expect(notice).toHaveCount(0);
      await role.uncheck();
      await save.click();
      await expect.poll(bound).toEqual([false, true, true]);
      await editor.getByRole('button', { name: zh ? '关闭' : 'Close', exact: true }).click();
      await page.locator('.desktop-dashboard h1').click();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
      await expect.poll(bound).toEqual([true, true, true]);
    } finally {
      for (const page of app.windows())
        await (await app.browserWindow(page)).evaluate((win) => win.destroy());
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
