
import { useDesignScale, openRailRoute } from './desktop-layout';
import { preferenceWindow } from './wave-scale-window';
import { expectThemeColor } from './appearance-color';
import { capturePanelThemes } from './panel-theme-capture';
import { importManuscriptMedia } from './project-flow.fixtures';
import { restoreStartupSession,expandContextPane,openLayerHeaderMenu,openLegacyReadHarness,openWaveformZoom,launch,desktopCall,stubFolderDialog,rememberChosenSession,chosenSessionId,clipLayer,waitForAudio,userDataOf,documentAction,transcriptionMedia} from './project-flow.fixtures';
import type { Unit } from '../../src/db/desktop/units';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import type { MetadataSnapshot } from '../../src/db/desktop/metadataSnapshot';
import { createHash, randomUUID } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import Database from 'better-sqlite3';
import { DESKTOP_PROJECT_USER_VERSION } from '../../src/db/desktop/schema';
import { completeProjectCreation } from './configured-creation.fixtures';
import { openInterlocutorAssignment, prepareManuscriptForm } from './project-flow.fixtures';
import {
  expect,
  test,
  type ElectronApplication,
  type Page, type Locator,
} from '@playwright/test';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { dashboardEnabled, openProjectButton } from './desktop-flags';

type FlowWindow = Window & { jieyuDesktop: Required<DesktopReadHost> };

const folder = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
const devServer = process.env.JIEYU_VITE_DEV_SERVER;
const packagedApp = process.env.JIEYU_PACKAGED_APP;
const openFolder = openProjectButton;
const textLabel = /^(Text|正文|app\.desktopRead\.text)$/;
const saveText = /^(Save text|保存正文|app\.desktopRead\.saveText)$/;
const boundaryLabel = /^(Literature boundary|文献边界|app\.desktopRead\.boundary)$/;
const moveBoundary = /^(Move boundary|移动边界|app\.desktopRead\.moveBoundary)$/;
const edited = '0.0–0.2 edited';
const restoreAction = /^(Restore as a copy|恢复为副本)$/;
const confirmRestore = /^(Choose empty folder…|选择空文件夹…)$/;
const cancelRestore = /^(Cancel|取消)$/;
const openCopy = /^(Open restored copy|打开恢复的副本)$/;
const unreadableFolder = dashboardEnabled
  ? /^(Could not confirm the result\. Reload the list before trying again\.|未能确认操作结果，请重读列表后再试。)$/
  : /^(Could not read this folder|没能读出这个文件夹)$/;
const reminderOpen = /^(Deletion reminders|删除提醒)$/;
const purgeManuscript = /^(Purge transcript|清除转写稿)$/;
const purgeConfirmTitle = /^(Purge this transcript|清除这篇转写稿)$/;
const purgeConfirm = /^(Confirm purge|确认清除)$/;
const deletedClip = /Transcript Clip|转写稿 Clip/;

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`desktop locale smoke: ${locale}`, async () => {
    const app = await launch(`locale-${locale}`, undefined, undefined, undefined, locale);
    try {
      const page = await app.firstWindow();
      expect(await page.evaluate(() => navigator.language)).toBe(locale);
      // desktop-selector-locale: Dashboard and legacy home use locale-specific open labels.
      const label = dashboardEnabled
        ? locale === 'en-US'
          ? 'Open project…'
          : '打开项目…'
        : locale === 'en-US'
          ? 'Open folder'
          : '打开文件夹';
      await expect(page.locator('main').getByRole('button', { name: label, exact: true })).toBeVisible();
    } finally {
      await app.close();
    }
  });
}

test('renderer has no IndexedDB databases and stays on the desktop surface', async () => {
  const app = await launch('surface');
  try {
    const page = await app.firstWindow();
    await expect(page.locator('main').getByRole('button', { name: openFolder })).toBeVisible();
    await expect(page.getByTestId('desktop-unavailable')).toHaveCount(0);
    const names = await page.evaluate(async () => {
      const listed = await indexedDB.databases();
      return listed.map((item) => item.name ?? '').filter((name) => name !== '');
    });
    expect(names).toEqual([]);
  } finally {
    await app.close();
  }
});

test('transcription workspace seeks a segment and space starts playback', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const app = await launch('tx-readonly');
  try {
    await stubFolderDialog(app, folder);
    const page = await app.firstWindow();
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
    // 转写壳样式随桌面入口加载：主区铺满、侧栏顶对齐。
    const shell = await page.evaluate(() => ({
      main: getComputedStyle(document.querySelector('.app-main-transcription') as Element)
        .paddingTop,
      side: getComputedStyle(document.querySelector('.app-side-pane') as Element).top,
    }));
    expect(shell).toEqual({ main: '0px', side: '0px' });
    await waitForAudio(page);
    const segment = page.locator('.timeline-annotation', { hasText: 'two' });
    await segment.click();
    await expect(segment).toHaveClass(/timeline-annotation-selected/);
    const audio = transcriptionMedia(page);
    await expect
      .poll(() => audio.evaluate((element) => (element as HTMLAudioElement).currentTime))
      .toBeGreaterThan(0.3);
    await expect
      .poll(() => audio.evaluate((element) => (element as HTMLAudioElement).paused))
      .toBe(true);
    await page.keyboard.press('Space');
    await expect
      .poll(() => audio.evaluate((element) => (element as HTMLAudioElement).paused))
      .toBe(false);
  } finally {
    await app.close();
  }
});

test('speaker lanes split an overlap and keep the lock after reopen', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-speaker-lanes-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  let app: ElectronApplication | undefined = await launch('speaker-lanes');
  let again: ElectronApplication | undefined;
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const { layerId } = await clipLayer(page, sessionId);
    const units = await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId });
    const target = units.find((unit) => unit.text === 'two') ?? units[0];
    if (target?.startMs == null || target.endMs == null) throw new Error('clip unit missing');
    const ada = await desktopCall<{ id: string }>(page, sessionId, 'speakers.create', {
      operationId: globalThis.crypto.randomUUID(),
      name: 'Ada',
    });
    const bai = await desktopCall<{ id: string }>(page, sessionId, 'speakers.create', {
      operationId: globalThis.crypto.randomUUID(),
      name: 'Bai',
    });
    await desktopCall(page, sessionId, 'speakers.assign', {
      speakerId: ada.id,
      unitIds: [target.id],
    });
    const other = await desktopCall<{ id: string }>(page, sessionId, 'units.create', {
      layerId,
      startMs: target.startMs,
      endMs: target.endMs,
      text: 'overlap',
    });
    await desktopCall(page, sessionId, 'speakers.assign', {
      speakerId: bai.id,
      unitIds: [other.id],
    });
    await desktopCall(page, sessionId, 'layers.replaceLaneLocks', {
      layerId,
      locks: [{ speakerId: bai.id, laneIndex: 1 }],
    });
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    await expect(page.locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${other.id}"]`).first()).toHaveAttribute('aria-label', /Bai/);
    await openLayerHeaderMenu(page);
    await page.getByRole('button', { name: /说话人轨道|Speaker tracks/ }).click();
    await page.getByRole('menuitemradio', { name: /^(自动分轨|Split overlaps)$/ }).click();
    await expect(page.getByTestId('speaker-name').filter({ hasText: 'Ada' })).toBeVisible();
    await expect(page.getByTestId('speaker-name').filter({ hasText: 'Bai' })).toBeVisible();
    const tops = await page
      .getByTestId('speaker-name')
      .evaluateAll((nodes) => nodes.map((node) => Math.round(node.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBeGreaterThan(1);
    await app.close();
    app = undefined;
    again = await launch('speaker-lanes-again');
    await stubFolderDialog(again, copy);
    const reopened = await again.firstWindow();
    await rememberChosenSession(again);
    await reopened.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(reopened.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const nextSession = await chosenSessionId(again);
    const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
      reopened,
      nextSession,
      'manuscripts.list',
      {},
    );
    const clip = manuscripts.find((item) => item.title.und === 'Clip');
    if (clip === undefined) throw new Error('clip manuscript missing');
    const locks = await desktopCall<{ speakerId: string; laneIndex: number }[]>(
      reopened,
      nextSession,
      'layers.listLaneLocks',
      { manuscriptId: clip.id },
    );
    expect(locks).toEqual([{ layerId, speakerId: bai.id, laneIndex: 1 }]);
  } finally {
    await app?.close();
    await again?.close();
  }
});

test('layer structure creates a translation layer and reads it back', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-layer-structure-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  let app: ElectronApplication | undefined = await launch('layer-structure');
  let again: ElectronApplication | undefined;
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    const layers = page.getByRole('button', { name: /^(层|Layers)\s*\d*$/ });
    const expand = page.getByRole('button', { name: /^(展开功能面板|Expand feature panel)$/ });
    await expect(async () => {
      if (await layers.isVisible()) return;
      await expand.first().click();
      await expect(layers).toBeVisible();
    }).toPass();
    await layers.click();
    await openLayerHeaderMenu(page);
    await page.getByRole('button', { name: /^(新建层|New layer)$/ }).click();
    await page.getByRole('menuitem', { name: /^(新建翻译层|New translation layer)(?:$| · )/ }).click();
    const created = page.locator('.desktop-tx-layer-name', {
      hasText: /^(译文|Translation)$/,
    });
    await expect(created).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const listed = await desktopCall<{ key: string; contentType: string }[]>(
      page,
      sessionId,
      'layers.list',
      {
        manuscriptId: (
          await desktopCall<{ id: string; title: Record<string, string> }[]>(
            page,
            sessionId,
            'manuscripts.list',
            {},
          )
        ).find((item) => item.title.und === 'Clip')?.id,
      },
    );
    expect(listed.some((item) => item.contentType === 'translation')).toBe(true);
    await app.close();
    app = undefined;
    again = await launch('layer-structure-again');
    await stubFolderDialog(again, copy);
    const reopened = await again.firstWindow();
    await reopened.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(reopened.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await reopened.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(
      reopened.locator('.desktop-tx-layer-name', {
        hasText: /^(译文|Translation)$/,
      }),
    ).toBeVisible();
  } finally {
    await app?.close();
    await again?.close();
  }
});

test('oral clip records, plays, transcribes, reopens, then delete drops the file', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-oral-clip-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const model = await startOralModel();
  const mic = ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'];
  let app: ElectronApplication | undefined = await launch('oral-clip', undefined, undefined, mic);
  let again: ElectronApplication | undefined;
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    await openLayers(page);
    await openLayerHeaderMenu(page);
    await page.getByRole('button', { name: /^(新建层|New layer)$/ }).click();
    await page.getByRole('menuitem', { name: /^(新建口头翻译|New oral translation)(?:$| · )/ }).click();
    await expect(
      page.locator('.desktop-tx-layer-name', { hasText: /^(口头翻译|Oral translation)$/ }),
    ).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const record = page
      .getByRole('button', { name: /^(开始录音翻译|Start recording translation)$/ })
      .first();
    await record.scrollIntoViewIfNeeded();
    await page.evaluate(() => {
      const devices = navigator.mediaDevices;
      const original = devices.getUserMedia;
      devices.getUserMedia = () => {
        devices.getUserMedia = original;
        return Promise.reject(new DOMException('No microphone', 'NotFoundError'));
      };
    });
    await record.click();
    const missingMic = page.locator('.transcription-toast.toast-error');
    await expect(missingMic).toHaveCount(1);
    await expect(missingMic).toContainText(/No microphone|麦克风/);
    await expect(record).toBeEnabled();
    await missingMic.hover();
    await capturePanelThemes(missingMic, 'microphone-unavailable');
    await page.mouse.move(0, 0);
    await expect(missingMic).toHaveCount(0, { timeout: 8000 });
    await record.click();
    const stop = page.locator('.timeline-translation-audio-btn-recording');
    await expect(stop).toBeVisible();
    await expect(stop).toHaveCSS('width', '24px');
    const recordingStatus = page.locator('.timeline-translation-audio-controls-recording .timeline-translation-audio-status').first();
    const visibleStatus = await recordingStatus.boundingBox();
    const recordingCard = await recordingStatus.locator('xpath=ancestor::*[contains(concat(" ",normalize-space(@class)," ")," timeline-annotation ")]').boundingBox();
    expect(visibleStatus?.x).toBeGreaterThanOrEqual(recordingCard?.x ?? Infinity);
    await page.screenshot({ path: test.info().outputPath('oral-recording-controls.png') });
    if (process.env.JIEYU_PANEL_THEME_AUDIT === '1') {
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      const leave = page.getByRole('dialog', { name: /^(This recording is still open|这段录音还没结束)$/ });
      await capturePanelThemes(leave, 'oral-leave');
      await leave.getByRole('button', { name: /^(Stay here|留在这里)$/ }).click();
      await expect(stop).toBeVisible();
    }
    await page.waitForTimeout(1200);
    // The stop glyph sits on the layer chevron. A locator box waits out the
    // recording clock, and a click there folds the group instead of ending the take.
    const stopAt = await page.evaluate(() => {
      const status = document.querySelector(
        '.timeline-translation-audio-controls-recording .timeline-translation-audio-status',
      );
      if (!(status instanceof HTMLElement)) return null;
      const rect = status.getBoundingClientRect();
      const x = rect.left + rect.width / 2;
      const y = rect.top + rect.height / 2;
      const top = document.elementFromPoint(x, y);
      const onControl =
        top instanceof Element &&
        top.closest('.timeline-translation-audio-controls-recording') !== null &&
        top.closest('.desktop-tx-layer-chevron') === null;
      return onControl ? { x, y } : null;
    });
    if (stopAt === null) throw new Error('recording status is not clickable');
    await page.mouse.click(stopAt.x, stopAt.y);
    const play = page
      .getByRole('button', { name: /^(播放录音翻译|Play recorded translation)$/ })
      .first();
    await page.locator('.timeline-annotation').filter({ has: page.locator('.timeline-translation-audio-controls') }).first().focus();
    await expect(play).toBeVisible();
    const clipAudio = page.locator('.timeline-translation-audio-controls audio').first();
    await play.click({ timeout: 15_000 });
    await expect
      .poll(() => clipAudio.evaluate((element) => (element as HTMLAudioElement).paused))
      .toBe(false);
    await stubFolderDialog(app, model.file);
    await grantOralModel(page, sessionId);
    const manuscripts = await desktopCall<{ id: string }[]>(page, sessionId, 'manuscripts.list', {});
    const metadata = await desktopCall<MetadataSnapshot>(page, sessionId, 'manuscripts.metadata.get', { id: manuscripts[0]!.id });
    await desktopCall(page, sessionId, 'catalog.ensureProjectDefinition', {
      id: 'oral-language',
      name: { und: 'Oral language' },
      sourceType: 'user-custom',
    });
    const project = await desktopCall<{ id: string }>(page, sessionId, 'project.get', {});
    const projectMeta = await desktopCall<MetadataSnapshot>(page, sessionId, 'project.metadata.get', {
      id: project.id,
    });
    await desktopCall(page, sessionId, 'project.metadata.update', {
      id: project.id,
      operationId: randomUUID(),
      expectedRevision: projectMeta.revision,
      patch: {
        objectLanguages: projectMeta.objectLanguages,
        workingLanguages: [
          ...projectMeta.workingLanguages,
          { languageId: 'oral-language', orthographyId: null },
        ],
      },
    });
    const multilingual = await desktopCall<MetadataSnapshot>(page, sessionId, 'manuscripts.metadata.update', {
      id: metadata.id, expectedGeneration: metadata.lifecycleGeneration, expectedRevision: metadata.revision, operationId: randomUUID(),
      patch: { title: metadata.title.und, objectLanguages: metadata.objectLanguages,
        workingLanguages: [...metadata.workingLanguages, { languageId: 'oral-language' }],
      },
    });
    const required = await desktopCall<{id: string}>(page, sessionId, 'customFields.createDefinition', {
      targetType: 'layer', fieldType: 'number', name: { und: 'Oral rank' }, required: true,
    });
    const audioLayer = (await desktopCall<{id: string; modality: string; contentType: string}[]>(page, sessionId, 'layers.list', {manuscriptId: metadata.id})).find(row => row.modality === 'audio' && row.contentType === 'translation');
    if (!audioLayer) throw new Error('oral layer missing');
    await oralCardAction(page, page.locator('.timeline-annotation').filter({has: page.locator('.timeline-translation-audio-controls')}).first(), /^(语音转文字（STT）|Transcribe recording \(STT\))$/);
    await chooseOralTarget(page, sessionId);
    const layerForm = page.getByRole('dialog', { name: /^(New text layer|新建文本层)$/ });
    await expect(layerForm).toBeVisible();
    await layerForm.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
    const targetForm = page.getByRole('dialog', { name: /文字写到哪一层|Where should the text go/ });
    await expect(targetForm.getByRole('textbox')).toHaveValue('Oral target');
    await expect(targetForm.getByRole('button', { name: /^(Write|写入)$/ })).toBeFocused({ timeout: 2_000 });
    await capturePanelThemes(targetForm, 'transcription-target');
    expect((await desktopCall<{targets: unknown[]}>(page, sessionId, 'recordings.listTargets', {layerId: audioLayer.id})).targets).toEqual([]);
    await targetForm.getByRole('button', { name: /^(Write|写入)$/ }).click();
    await layerForm.getByLabel(/^(Default language \(choose one\)|默认语言（必选一种）)$/).selectOption(multilingual.workingLanguages[1]!.languageId);
    await layerForm.getByLabel('Oral rank (required)').fill('0');
    await page.screenshot({ path: test.info().outputPath('oral-target-language-required-fields.png') });
    await layerForm.getByRole('button', { name: /^(Create|创建)$/ }).click();
    await expect(page.getByText(/转写已放进文字层|transcript is in the text layer/)).toBeVisible();
    const pair = await findOralPair(page, sessionId);
    const targetLayer = (await desktopCall<{id: string; languageId: string}[]>(page, sessionId, 'layers.list', {manuscriptId: metadata.id})).find(row => row.id === pair.textLayerId);
    expect(targetLayer?.languageId).toBe(multilingual.workingLanguages[1]!.languageId);
    expect(await desktopCall(page, sessionId, 'customFields.locateValues', {definitionId: required.id})).toMatchObject([{targetId: pair.textLayerId}]);
    const savedFields = new Database(join(copy, 'project.sqlite'), { readonly: true });
    try {
      expect(savedFields.prepare('SELECT value_json FROM custom_field_values WHERE definition_id=? AND target_id=?').get(required.id, pair.textLayerId)).toEqual({ value_json: '0' });
    } finally { savedFields.close(); }
    const clips = await desktopCall<{ unitId: string }[]>(page, sessionId, 'recordings.list', {
      layerId: pair.audioLayerId,
    });
    expect(clips).toHaveLength(1);
    const read = await desktopCall<{ mimeType: string; bytes: Uint8Array }>(
      page,
      sessionId,
      'recordings.read',
      { unitId: clips[0]?.unitId, layerId: pair.audioLayerId },
    );
    expect(read.mimeType).toBe('audio/wav');
    expect(read.bytes.byteLength).toBeGreaterThan(44);
    const draft = await desktopCall<{ rawInput: string; provenanceJson: string | null } | null>(
      page,
      sessionId,
      'units.readTextDraft',
      { unitId: clips[0]?.unitId, textLayerId: pair.textLayerId },
    );
    expect(draft?.rawInput).toBe('口译一句');
    expect(JSON.parse(draft?.provenanceJson ?? '')).toMatchObject({
      method: 'auto-transcription',
      model: 'app.jieyu.oral-mock',
    });
    await app.close();
    app = undefined;
    again = await launch('oral-clip-again', undefined, undefined);
    await stubFolderDialog(again, copy);
    const reopened = await again.firstWindow();
    await rememberChosenSession(again);
    await reopened.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(reopened.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await reopened.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await reopened.setViewportSize({width: 800, height: 600});
    const replay = reopened
      .getByRole('button', { name: /^(播放录音翻译|Play recorded translation)$/ })
      .first();
    await reopened.locator('.timeline-annotation').filter({ has: reopened.locator('.timeline-translation-audio-controls') }).first().focus();
    await expect(replay).toBeVisible();
    const reopenedSession = await chosenSessionId(again);
    const kept = await desktopCall<{ rawInput: string } | null>(
      reopened,
      reopenedSession,
      'units.readTextDraft',
      { unitId: clips[0]?.unitId, textLayerId: pair.textLayerId },
    );
    expect(kept?.rawInput).toBe('口译一句');
    await oralCardAction(reopened, reopened.locator('.timeline-annotation').filter({has: reopened.locator('.timeline-translation-audio-controls')}).first(), /^(删除录音翻译|Delete recorded translation)$/);
    await expect(
      reopened.getByRole('button', { name: /^(播放录音翻译|Play recorded translation)$/ }),
    ).toHaveCount(0);
    expect(oralAttachmentCounts(copy)).toEqual({ clips: 0, files: 1 });
    await again.close();
    again = undefined;
    expect(oralAttachmentCounts(copy)).toEqual({ clips: 0, files: 0 });
    expect(
      existsSync(join(copy, 'attachments', 'objects'))
        ? readdirSync(join(copy, 'attachments', 'objects'))
        : [],
    ).toEqual([]);
  } finally {
    await model.close();
    await app?.close();
    await again?.close();
  }
});

test('layer hosts moves a translation layer to another host', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-layer-hosts-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  let app: ElectronApplication | undefined = await launch('layer-hosts');
  let again: ElectronApplication | undefined;
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const manuscriptId = (
      await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        sessionId,
        'manuscripts.list',
        {},
      )
    ).find((item) => item.title.und === 'Clip')?.id;
    const listed = await desktopCall<{ id: string; contentType: string }[]>(
      page,
      sessionId,
      'layers.list',
      { manuscriptId },
    );
    const host = listed.find((item) => item.contentType === 'transcription');
    if (manuscriptId === undefined || host === undefined) throw new Error('clip layer missing');
    const second = await desktopCall<{ id: string }>(page, sessionId, 'layers.create', {
      manuscriptId,
      key: 'tx-hanzi',
      name: { zh: '汉字转写', en: 'Hanzi', und: 'Hanzi' },
      tierType: 'time-aligned',
      contentType: 'transcription',
      sortOrder: 1,
    });
    const translation = await desktopCall<{ id: string }>(page, sessionId, 'layers.create', {
      manuscriptId,
      key: 'tl-en',
      name: { zh: '英语', en: 'English', und: 'English' },
      tierType: 'symbolic-association',
      contentType: 'translation',
      hosts: [{ hostLayerId: host.id, preferred: true }],
    });
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    const layers = page.getByRole('button', { name: /^(层|Layers)\s*\d*$/ });
    const expand = page.getByRole('button', { name: /^(展开功能面板|Expand feature panel)$/ });
    await expect(async () => {
      if (await layers.isVisible()) return;
      await expand.first().click();
      await expect(layers).toBeVisible();
    }).toPass();
    await layers.click();
    const hostsMenu = await openLayerHeaderMenu(page, /英语|English/);
    await hostsMenu.getByRole('button', { name: /^(层|Layer)$/ }).click();
    await page.getByRole('menuitem', { name: /^(依附关系…|Layer relationships…)$/ }).click();
    const relationshipType = page.locator('.desktop-tx-hosts__type');
    const width = await relationshipType.evaluate((field) => ({
      field: field.getBoundingClientRect().width,
      select: field.querySelector('select')!.getBoundingClientRect().width,
    }));
    expect(width.select).toBeCloseTo(width.field);
    await capturePanelThemes(page.getByRole('dialog').filter({ has: page.locator('.desktop-tx-hosts') }), 'layer-relationships');
    await page.getByRole('checkbox', { name: /^(汉字转写|Hanzi)$/ }).click();
    await page.getByRole('radio', { name: /^(汉字转写 显示在此层下|Hanzi Display under)$/ }).click();
    await page.getByRole('button', { name: /^(保存|Save)$/ }).click();
    const names = page.locator('.desktop-tx-layer-list__line .desktop-tx-context__name');
    await expect(names.nth(2)).toHaveText(/^(英语|English)$/);
    const saved = await desktopCall<{ hostLayerId: string; isPreferred: boolean }[]>(
      page,
      sessionId,
      'layers.listLinks',
      { manuscriptId },
    );
    expect(saved).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ hostLayerId: second.id, isPreferred: true }),
      ]),
    );
    await app.close();
    app = undefined;
    again = await launch('layer-hosts-again');
    await stubFolderDialog(again, copy);
    const reopened = await again.firstWindow();
    await reopened.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(reopened.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await reopened.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(reopened.getByTestId('desktop-transcription-workspace')).toBeVisible();
    const againLayers = reopened.getByRole('button', { name: /^(层|Layers)\s*\d*$/ });
    const againExpand = reopened.getByRole('button', {
      name: /^(展开功能面板|Expand feature panel)$/,
    });
    await expect(async () => {
      if (await againLayers.isVisible()) return;
      await againExpand.first().click();
      await expect(againLayers).toBeVisible();
    }).toPass();
    await againLayers.click();
    await expect(
      reopened.locator('.desktop-tx-layer-list__line .desktop-tx-context__name').nth(2),
    ).toHaveText(/^(英语|English)$/);
    expect(translation.id).not.toBe(second.id);
    if (process.env.JIEYU_PANEL_THEME_AUDIT === '1') {
      const renameMenu = await openLayerHeaderMenu(reopened, /Transcription|转写/);
      await renameMenu.getByRole('button', { name: /^(层|Layer)$/ }).click();
      await reopened.getByRole('menuitem', { name: /^(Rename|改名)$/ }).click();
      if (await againExpand.isVisible()) await againExpand.click();
      const rename = reopened.getByRole('textbox', { name: /^(Rename|改名)$/ });
      await expect(rename).toBeVisible({ timeout: 3000 });
      await expect(rename).toBeFocused();
      await expect(rename).toHaveCSS('box-shadow', /0px 0px 0px 3px$/);
      await capturePanelThemes(reopened.locator('.desktop-tx-layer-list__rename'), 'layer-inline-rename');
      await rename.press('Escape');
      await expect(rename).toHaveCount(0);
      const layerMenu = await openLayerHeaderMenu(reopened, /Transcription|转写/);
      await layerMenu.getByRole('button', { name: /^(层|Layer)$/ }).click();
      await reopened.getByRole('menuitem', { name: /^(Delete|删除)$/ }).click();
      const removal = reopened.getByRole('dialog', { name: /^(Delete “|删除「)/ });
      await capturePanelThemes(removal, 'layer-delete-confirm');
      await removal.getByRole('button', { name: /^(Close|关闭)$/ }).click();
      const moveMenu = await openLayerHeaderMenu(reopened, /Transcription|转写/);
      await moveMenu.getByRole('button', { name: /^(层|Layer)$/ }).click();
      const move = /^(Move onto a compatible layer|迁到兼容层)$/;
      await reopened.getByRole('menuitem', { name: move }).click();
      const migration = reopened.getByRole('dialog', { name: move });
      await migration.getByRole('button', { name: /^(Choose a target layer|选择目标层)$/ }).click();
      await expect(migration.getByRole('option', { name: /^(Hanzi|汉字转写)$/ })).toBeVisible();
      await capturePanelThemes(migration, 'layer-migrate-target');
    }
  } finally {
    await app?.close();
    await again?.close();
  }
});

test('layer drag reparents a transcription layer only on release', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-layer-drag-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  let app: ElectronApplication | undefined = await launch('layer-drag');
  let again: ElectronApplication | undefined;
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const manuscriptId = (
      await desktopCall<{ id: string; title: Record<string, string> }[]>(
        page,
        sessionId,
        'manuscripts.list',
        {},
      )
    ).find((item) => item.title.und === 'Clip')?.id;
    const listed = await desktopCall<{ id: string; contentType: string }[]>(
      page,
      sessionId,
      'layers.list',
      { manuscriptId },
    );
    const host = listed.find((item) => item.contentType === 'transcription');
    if (manuscriptId === undefined || host === undefined) throw new Error('clip layer missing');
    const second = await desktopCall<{ id: string }>(page, sessionId, 'layers.create', {
      manuscriptId,
      key: 'tx-hanzi',
      name: { zh: '汉字转写', en: 'Hanzi', und: 'Hanzi' },
      tierType: 'time-aligned',
      contentType: 'transcription',
      sortOrder: 1,
    });
    const translation = await desktopCall<{ id: string }>(page, sessionId, 'layers.create', {
      manuscriptId,
      key: 'tl-en',
      name: { zh: '英语', en: 'English', und: 'English' },
      tierType: 'symbolic-association',
      contentType: 'translation',
      hosts: [{ hostLayerId: host.id, preferred: true }],
    });
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    await openLayers(page);
    const line = (owner: Page, id: string) =>
      owner.locator(`.desktop-tx-layer-list__line[data-layer-id="${id}"]`);
    await assertLayerDragAppearance(page, host.id, second.id);
    const layerMenu = await openLayerHeaderMenu(page, /英语|English/);
    await layerMenu.getByRole('button', { name: /^(层|Layer)$/ }).click();
    await expect(
      page.getByRole('menuitem', { name: /^(回到顶层|Return to the top level)$/ }),
    ).toHaveCount(0);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: /^(层样式|Layer style)$/ })).toHaveCount(0);
    const linksOf = (owner: Page, id: string) =>
      desktopCall<{ layerId: string; hostLayerId: string; isPreferred: boolean }[]>(
        owner,
        sessionId,
        'layers.listLinks',
        { manuscriptId },
      ).then((links) => links.filter((link) => link.layerId === id));
    // An independent root can move above the first root without acquiring a host.
    const rootName = page.locator(
      `[data-layer-id="${second.id}"][data-drag-surface="timeline"] .desktop-tx-layer-name`,
    );
    await rootName.scrollIntoViewIfNeeded();
    const rootBox = await rootName.boundingBox();
    if (rootBox === null) throw new Error('root layer name missing');
    await page.mouse.move(rootBox.x + rootBox.width / 2, rootBox.y + rootBox.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(550);
    const topZone = page.locator('.desktop-tx-drop-root[data-drag-surface="timeline"]');
    await expect(topZone).toBeVisible();
    const topBox = await topZone.boundingBox();
    if (topBox === null) throw new Error('top drop zone missing');
    await page.mouse.move(topBox.x + 30, topBox.y + topBox.height / 2, { steps: 8 });
    await expect(topZone).toHaveClass(/is-active/);
    await page.mouse.up();
    await expect
      .poll(async () => {
        const rows = await desktopCall<{ id: string; sortOrder: number }[]>(
          page,
          sessionId,
          'layers.list',
          { manuscriptId },
        );
        return (
          rows.find((row) => row.id === second.id)!.sortOrder <
          rows.find((row) => row.id === host.id)!.sortOrder
        );
      })
      .toBe(true);
    expect(await linksOf(page, second.id)).toEqual([]);
    expect(await linksOf(page, translation.id)).toEqual([
      expect.objectContaining({ hostLayerId: host.id, isPreferred: true }),
    ]);
    const expandPanel = page.getByRole('button', { name: /^(展开功能面板|Expand feature panel)$/ });
    if (await expandPanel.isVisible()) await expandPanel.click();
    await expect(line(page, second.id)).toBeVisible();
    await dragLayer(page, second.id, host.id, true);
    expect(await linksOf(page, second.id)).toEqual([]);
    await dragLayer(page, second.id, host.id, 'blur');
    expect(await linksOf(page, second.id)).toEqual([]);
    await dragLayer(page, second.id, host.id, false, async () => {
      expect(await linksOf(page, second.id)).toEqual([]);
      await expect(line(page, second.id)).toHaveCSS('z-index', '2');
      await page.screenshot({ path: test.info().outputPath('layer-host-preview.png') });
    });
    await expect.poll(() => linksOf(page, second.id)).toEqual([]);
    await app.close();
    app = undefined;
    const legacy = new Database(join(copy, 'project.sqlite'));
    legacy
      .prepare(
        `INSERT INTO layer_links (
           id, manuscript_id, layer_id, host_layer_id, link_type, is_preferred, sort_order, created_at
         ) VALUES (?, ?, ?, ?, 'direct', 1, 0, ?)`,
      )
      .run(randomUUID(), manuscriptId, second.id, host.id, new Date().toISOString());
    legacy.close();
    again = await launch('layer-drag-again');
    await stubFolderDialog(again, copy);
    const reopened = await again.firstWindow();
    await rememberChosenSession(again);
    await reopened.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(reopened.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await reopened.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(reopened.getByTestId('desktop-transcription-workspace')).toBeVisible();
    const againSession = await chosenSessionId(again);
    expect(await linksOfSession(reopened, againSession, manuscriptId, second.id)).toEqual([
      expect.objectContaining({ hostLayerId: host.id, isPreferred: true }),
    ]);
    await openLayers(reopened);
    const returnMenu = await openLayerHeaderMenu(reopened, /汉字转写|Hanzi/);
    await returnMenu.getByRole('button', { name: /^(层|Layer)$/ }).click();
    await reopened.getByRole('menuitem', { name: /^(回到顶层|Return to the top level)$/ }).click();
    await expect
      .poll(() => linksOfSession(reopened, againSession, manuscriptId, second.id))
      .toEqual([]);
    expect(await linksOfSession(reopened, againSession, manuscriptId, translation.id)).toEqual([
      expect.objectContaining({ hostLayerId: host.id, isPreferred: true }),
    ]);
  } finally {
    await app?.close();
    await again?.close();
  }
});

test('drags create on the waveform and on a linked layer row, and texts stay per layer', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-create-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('tx-create');
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const clip = await clipLayer(page, sessionId);
    const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
      page,
      sessionId,
      'manuscripts.list',
      {},
    );
    const manuscriptId = manuscripts.find((item) => item.title.und === 'Clip')?.id;
    const tl = await desktopCall<{ id: string }>(page, sessionId, 'layers.create', {
      manuscriptId,
      key: 'tl',
      name: { und: 'Gloss' },
      tierType: 'symbolic-association',
      contentType: 'translation',
      sortOrder: 1,
      hosts: [{ hostLayerId: clip.layerId }],
    });
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    await waitForAudio(page);
    const wave = page.getByTestId('desktop-waveform');
    await expect.poll(async () => (await wave.boundingBox())?.width ?? 0).toBeGreaterThan(100);
    const listed = () =>
      desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId: clip.layerId });
    const drag = async (box: { x: number; y: number; width: number }, from: number, to: number) => {
      const y = box.y + 10;
      await page.mouse.move(box.x + (box.width * from) / 2, y);
      await page.mouse.down();
      await page.mouse.move(box.x + (box.width * (from + to)) / 4, y, { steps: 4 });
      await page.mouse.move(box.x + (box.width * to) / 2, y, { steps: 4 });
      await page.mouse.up();
    };
    const waveBox = await wave.boundingBox();
    if (waveBox === null) throw new Error('waveform missing');
    await drag(waveBox, 1.0, 1.3);
    await expect.poll(async () => (await listed()).length).toBe(3);

    const row = page.locator(`[data-layer-id="${tl.id}"]`);
    await expect(row).toBeVisible();
    await expect(row.locator('.timeline-annotation')).toHaveCount(3);
    const track = row.locator('.desktop-tx-lane__track');
    await track.evaluate(
      (element, span: { duration: number; start: number; end: number }) => {
        const rect = element.getBoundingClientRect();
        const y = rect.top + 4;
        const at = (second: number) => rect.left + (rect.width * second) / span.duration;
        const emit = (type: string, x: number, target: EventTarget) => {
          target.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              cancelable: true,
              composed: true,
              clientX: x,
              clientY: y,
              button: 0,
              buttons: type === 'pointerup' ? 0 : 1,
              pointerId: 1,
              pointerType: 'mouse',
              view: window,
            }),
          );
        };
        const start = at(span.start);
        const end = at(span.end);
        emit('pointerdown', start, element);
        emit('pointermove', (start + end) / 2, window);
        emit('pointermove', end, window);
        emit('pointerup', end, window);
      },
      { duration: 2, start: 1.5, end: 1.8 },
    );
    await expect.poll(async () => (await listed()).length).toBe(4);
    const spans = (await listed())
      .map((unit) => [unit.startMs ?? 0, unit.endMs ?? 0] as const)
      .sort((a, b) => a[0] - b[0]);
    expect(spans[2]?.[0]).toBeGreaterThanOrEqual(950);
    expect(spans[2]?.[1]).toBeLessThanOrEqual(1350);
    expect(spans[3]?.[0]).toBeGreaterThanOrEqual(1450);

    const first = row.locator('.timeline-annotation').first();
    await first.click();
    await expect(first).toHaveClass(/timeline-annotation-selected/);
    await first.click();
    const input = row.locator('.timeline-annotation-input');
    await input.fill('gloss one');
    await input.evaluate((element) => (element as HTMLInputElement).blur());
    await expect
      .poll(async () =>
        (await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId: tl.id })).map(
          (unit) => unit.text,
        ),
      )
      .toContain('gloss one');
    expect((await listed()).map((unit) => unit.text)).toContain('one');
    expect((await listed()).map((unit) => unit.text)).not.toContain('gloss one');

    await input.press('Escape');
    await expect(input).toHaveCount(0);
    await first.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^(清空「|Clear “)/ }).click();
    await page
      .getByRole('dialog', { name: /^(清空当前写法？|Clear this writing\?)$/ })
      .getByRole('button', { name: /^(清空本层正文与草稿|Clear this layer’s text and drafts)$/ })
      .click();
    await expect
      .poll(async () =>
        (await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId: tl.id })).map(
          (unit) => unit.text,
        ),
      )
      .not.toContain('gloss one');
    expect((await listed()).map((unit) => unit.text)).toContain('one');

    const before = (await listed()).find((unit) => unit.text === 'one');
    await first.click();
    const handle = row.locator('.timeline-annotation-resize-handle-end').first();
    const at = await handle.boundingBox();
    if (at === null || before?.endMs == null) throw new Error('row handle missing');
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.mouse.move(at.x - 12, at.y + at.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect
      .poll(async () => (await listed()).find((unit) => unit.id === before.id)?.endMs ?? 0)
      .toBeLessThan(before.endMs);
  } finally {
    await app.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

test('waveform create writes to the selected transcription after a linked card had focus', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-wave-layer-target-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('wave-layer-target');
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const clip = await clipLayer(page, sessionId);
    const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
      page, sessionId, 'manuscripts.list', {},
    );
    const manuscriptId = manuscripts.find((item) => item.title.und === 'Clip')?.id;
    const linked = await desktopCall<{ id: string }>(page, sessionId, 'layers.create', {
      manuscriptId, key: 'wave-linked', name: { und: 'Linked text' },
      tierType: 'symbolic-association', contentType: 'translation',
      hosts: [{ hostLayerId: clip.layerId }],
    });
    const selected = await desktopCall<{ id: string }>(page, sessionId, 'layers.create', {
      manuscriptId, key: 'wave-selected', name: { und: 'Selected transcription' },
      tierType: 'time-aligned', contentType: 'transcription',
    });
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await waitForAudio(page);
    await page.locator(`[data-layer-id="${linked.id}"] .timeline-annotation`).first().click();
    await page.locator(`[data-layer-id="${selected.id}"] .desktop-tx-layer-name`).click();
    await expect(page.locator(`[data-layer-id="${selected.id}"] .desktop-tx-layer-label`))
      .toHaveClass(/is-focused/);
    const oldCount = (await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', {
      layerId: clip.layerId,
    })).length;
    const wave = page.getByTestId('desktop-waveform');
    const box = await wave.boundingBox();
    if (box === null) throw new Error('waveform missing');
    const y = box.y + 10;
    await page.mouse.move(box.x + box.width * 0.75, y);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.9, y, { steps: 8 });
    await page.mouse.up();
    await expect.poll(async () => ({
      selected: (await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', {
        layerId: selected.id,
      })).length,
      old: (await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', {
        layerId: clip.layerId,
      })).length,
    }), { timeout: 5000 }).toEqual({ selected: 1, old: oldCount });
    const [created] = await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId: selected.id });
    if (!created) throw new Error('created unit missing');
    await expect(wave.locator(`[part~="region"][part~="${created.id}"]`)).toBeVisible();
    const nativeBox = await wave.locator(`[part~="region"][part~="${created.id}"]`).boundingBox();
    const cardBox = await page.locator(`[data-layer-id="${selected.id}"] .timeline-annotation[data-unit-id="${created.id}"]`).boundingBox();
    expect(nativeBox).not.toBeNull();
    expect(cardBox).not.toBeNull();
    expect(Math.abs(nativeBox!.x - cardBox!.x)).toBeLessThan(3);
    expect(Math.abs(nativeBox!.width - cardBox!.width)).toBeLessThan(3);
  } finally {
    await app.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

test('a subdivision card becomes the edge target and its menu deletes only that child', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-subdiv-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('tx-subdiv');
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const { clip, words, parent, left } = await seedWords(page, sessionId);
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    const row = page.locator(`[data-layer-id="${words.id}"]`);
    await expect(row.locator('.timeline-annotation')).toHaveCount(2);
    const card = row.locator('.timeline-annotation').first();
    const other = row.locator('.timeline-annotation').nth(1);
    await other.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /标记为跳过处理|Mark to skip processing/ }).click();
    await expect(other).toHaveClass(/timeline-annotation-skipped/);
    await page.keyboard.press('Meta+z');
    await expect(other).not.toHaveClass(/timeline-annotation-skipped/);
    await expect(row.locator('.timeline-annotation')).toHaveCount(2);
    await page.keyboard.press('Meta+Shift+z');
    await expect(other).toHaveClass(/timeline-annotation-skipped/);
    await expect(row.locator('.timeline-annotation')).toHaveCount(2);

    expect(
      (
        await desktopCall<(ListedUnit & { skipProcessing?: boolean })[]>(
          page,
          sessionId,
          'units.list',
          {
            layerId: words.id,
          },
        )
      ).filter((unit) => unit.skipProcessing === true),
    ).toHaveLength(1);
    // The card itself shows the state; a toast here would cover cards and swallow the next click.
    await page.waitForTimeout(500);
    expect(await page.locator('.transcription-toast-container').count()).toBe(0);
    await other.click({ button: 'right', timeout: 3000 });
    await page.getByRole('menuitem', { name: /取消跳过处理|Resume processing/ }).click();
    await expect(other).not.toHaveClass(/timeline-annotation-skipped/);
    await card.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /联动共用边界|Link the shared boundary/ }).waitFor();
    await page.getByRole('menuitem', { name: /删除本子段|Delete this sub-segment/ }).click();
    await expect(page.getByRole('dialog')).toContainText(
      /将删除这一段，撤销后仍用原来的身份|This deletes the segment\. Undo keeps the same identity/,
    );
    await page.getByRole('button', { name: /^(Delete segment|删除句段)$/ }).click();
    await expect
      .poll(async () =>
        (await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId: words.id })).map(
          (unit) => unit.id,
        ),
      )
      .not.toContain(left.id);
    const after = await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', {
      layerId: clip.layerId,
    });
    expect(after.find((unit) => unit.id === parent.id)).toMatchObject({
      startMs: parent.startMs,
      endMs: parent.endMs,
    });
  } finally {
    await app.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

test('a linked layer sits under its host with a tree line and folds away, an unlinked one stays a root', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-layer-tree-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('tx-layer-tree');
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const { words } = await seedWords(page, sessionId);
    const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
      page,
      sessionId,
      'manuscripts.list',
      {},
    );
    const loose = await desktopCall<{ id: string }>(page, sessionId, 'layers.create', {
      manuscriptId: manuscripts.find((item) => item.title.und === 'Clip')?.id,
      key: 'loose',
      name: { und: 'Loose' },
      tierType: 'symbolic-association',
      contentType: 'translation',
      sortOrder: 2,
    });
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    const row = (id: string) => page.locator(`.desktop-tx-lane[data-layer-id="${id}"]`);
    await expect(row(words.id).locator('.timeline-annotation')).toHaveCount(2);
    await expect(row(words.id).locator('.tree-elbow')).toHaveCount(1);
    await expect(row(loose.id)).toBeVisible();
    await expect(row(loose.id).locator('.tree-elbow')).toHaveCount(0);
    const host = page.getByTestId('desktop-readonly-timeline');
    await expect(host.locator('.tree-elbow')).toHaveCount(0);

    await host
      .getByRole('button', { name: /^(收起 .+ 的从属层|Collapse layers under .+)$/ })
      .click();
    await expect(row(words.id)).toHaveCount(0);
    await expect(host.getByText(/^(\+1 层|\+1 layers)$/)).toBeVisible();
    await expect(row(loose.id)).toBeVisible();

    await host.getByRole('button', { name: /^(展开 .+ 的从属层|Expand layers under .+)$/ }).click();
    await expect(row(words.id).locator('.timeline-annotation')).toHaveCount(2);
    await expect(row(words.id).locator('.tree-elbow')).toHaveCount(1);
  } finally {
    await app.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

test('a subdivision card takes arrow keys and the time box, and a parent drag shows the follow tip', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-subdiv-edge-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('tx-subdiv-edge');
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const { clip, words, parent, left, right, mid } = await seedWords(page, sessionId);
    const read = async (layerId: string, id: string) =>
      (await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId })).find(
        (unit) => unit.id === id,
      );
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    const row = page.locator(`[data-layer-id="${words.id}"]`);
    await expect(row.locator('.timeline-annotation')).toHaveCount(2);

    await row.locator('.timeline-annotation').first().click();
    await page.keyboard.press('e');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('desktop-edge-focus')).toContainText(/start|起点/i);
    await expect
      .poll(async () => (await read(words.id, left.id))?.startMs)
      .toBe(parent.startMs + 10);
    expect((await read(words.id, left.id))?.endMs).toBe(mid);
    expect((await read(clip.layerId, parent.id))?.startMs).toBe(parent.startMs);

    const stamp = (ms: number) => `00:00:00.${String(ms).padStart(3, '0')}`;
    const end = page.getByRole('textbox', { name: /^(End time|结束时间)$/ });
    await end.fill(stamp(mid - 50));
    await end.blur();
    await expect.poll(async () => (await read(words.id, left.id))?.endMs).toBe(mid - 50);
    await end.fill('00:00:09.000');
    await end.blur();
    await page.waitForTimeout(300);
    expect((await read(words.id, left.id))?.endMs).toBe(mid - 50);

    await end.fill(stamp(mid - 50));
    await end.blur();
    const main = page.locator('.desktop-tx-lane__track').first();
    await main.locator('.timeline-annotation').first().click();
    const handle = main.locator('.timeline-annotation-resize-handle-end').first();
    const at = await handle.boundingBox();
    if (at === null) throw new Error('parent handle missing');
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    const parentBox = await main.locator('.timeline-annotation').first().boundingBox();
    if (!parentBox) throw new Error('parent card missing');
    await page.mouse.move(at.x - Math.max(6, parentBox.width * 0.1), at.y + at.height / 2, { steps: 8 });
    await expect(page.locator('.desktop-tx-snap')).toContainText(/Children follow|子段跟随/);
    await page.mouse.up();
    await expect
      .poll(async () => (await read(words.id, right.id))?.endMs ?? Infinity)
      .toBeLessThan(parent.endMs);
    expect((await read(clip.layerId, parent.id))?.endMs).toBeLessThan(parent.endMs);
  } finally {
    await app.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

test('waveform handles resize a segment edge and the grip moves it with its children, then undo', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-wave-edge-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('tx-wave-edge');
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const { clip, words, parent, left } = await seedWords(page, sessionId);
    const read = async (layerId: string, id: string) =>
      (await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId })).find(
        (unit) => unit.id === id,
      );
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    await waitForAudio(page);
    const seg = page.locator(`[data-wave-unit="${parent.id}"]`);
    await expect(seg).toBeVisible();

    const end = seg.getByTestId('desktop-wave-handle-end');
    const at = await end.boundingBox();
    const span = await seg.boundingBox();
    if (at === null || span === null) throw new Error('wave end handle missing');
    // 按段宽换算拉回 100 毫秒；固定像素在窄波形下会把右子段压到 10 毫秒以下而被拒。
    const pullBack = Math.round((100 * span.width) / (parent.endMs - parent.startMs));
    const remote = await preferenceWindow(app, page);
    const ghost = page.locator('.desktop-tx-wave-ghost').first();
    const x = Math.round(at.x + at.width / 2);
    const y = Math.round(at.y + at.height / 2);
    const dragEnd = async () => {
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x - pullBack, y, { steps: 6 });
      await expect(ghost).toBeVisible();
      await remote.scale(1.4);
      // The same pointer displacement must retain its time even when fit-all reflows.
      await page.mouse.move(x - pullBack - 1, y);
      await page.mouse.move(x - pullBack, y);
      const pxPerMs = span.width / (parent.endMs - parent.startMs);
      const endMs = parent.endMs - Math.round(pullBack / pxPerMs);
      await expect.poll(async () => {
        const width = (await seg.boundingBox())!.width;
        const expected = width * (endMs - parent.startMs) / (parent.endMs - parent.startMs);
        return Math.abs((await ghost.boundingBox())!.width - expected);
      }).toBeLessThanOrEqual(1);
      return endMs;
    };
    await dragEnd();
    await page.keyboard.press('Escape');
    await expect(ghost).toHaveCount(0);
    await page.mouse.up();
    await remote.scale(null);
    await expect.poll(async () => (await seg.boundingBox())!.width).toBeCloseTo(span.width, 0);
    expect((await read(clip.layerId, parent.id))?.endMs).toBe(parent.endMs);
    const expectedEnd = await dragEnd();
    await page.mouse.up();
    await expect.poll(async () => (await read(clip.layerId, parent.id))?.endMs).toBe(expectedEnd);
    expect((await read(clip.layerId, parent.id))?.startMs).toBe(parent.startMs);
    await remote.scale(null);
    await remote.close();

    const now = await read(clip.layerId, parent.id);
    const grip = seg.getByTestId('desktop-wave-grip');
    const gb = await grip.boundingBox();
    if (gb === null || now?.endMs == null) throw new Error('wave grip missing');
    await page.mouse.move(gb.x + gb.width / 2, gb.y + gb.height / 2);
    await page.mouse.down();
    await page.mouse.move(gb.x + gb.width / 2 + 15, gb.y + gb.height / 2, { steps: 8 });
    await page.mouse.up();
    await expect
      .poll(async () => (await read(clip.layerId, parent.id))?.startMs ?? 0)
      .not.toBe(parent.startMs);
    const moved = await read(clip.layerId, parent.id);
    const child = await read(words.id, left.id);
    expect((child?.startMs ?? 0) - parent.startMs).toBe((moved?.startMs ?? 0) - parent.startMs);

    const body = seg.getByTestId('desktop-wave-body');
    await expect(body).toBeVisible();
    const bb = await body.boundingBox();
    if (bb === null) throw new Error('wave body missing');
    await page.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2);
    await page.mouse.down();
    await page.mouse.move(bb.x + bb.width / 2 - 10, bb.y + bb.height / 2, { steps: 6 });
    await page.mouse.up();
    await expect
      .poll(async () => (await read(clip.layerId, parent.id))?.startMs ?? Infinity)
      .toBeLessThan(moved?.startMs ?? 0);
  } finally {
    await app.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

test('importing the first recording requires project and manuscript configuration', async () => {
  const stamp = `jieyu-e2e-empty-${Date.now()}`;
  const wavPath = join(tmpdir(), `${stamp}.wav`);
  const parent = mkdtempSync(join(tmpdir(), 'jieyu-recording-project-'));
  writeFileSync(wavPath, wavSilence(1));
  const app = await launch('empty-import');
  try {
    await stubFolderDialog(app, wavPath);
    const page = await app.firstWindow();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await page.getByRole('button', { name: /^(Import recording…|导入录音…)$/ }).click();
    await expect(page.getByRole('dialog', { name: /^(New project|新建项目)$/ })).toBeVisible();
    await capturePanelThemes(page.getByRole('dialog', { name: /^(New project|新建项目)$/ }), 'workspace-recording-project-create');
    expect(readdirSync(parent)).toEqual([]);
    if (process.env.JIEYU_PANEL_THEME_AUDIT === '1') {
      await app.evaluate((main) => {
        const ipc = (main as unknown as {
          ipcMain: {
            _invokeHandlers: Map<string, (...args: unknown[]) => unknown>;
            removeHandler: (channel: string) => void;
            handle: (channel: string, listener: (...args: unknown[]) => unknown) => void;
          };
        }).ipcMain;
        const channel = 'desktop:call';
        const previous = ipc._invokeHandlers.get(channel)!;
        let release: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        (globalThis as { releaseWorkspaceOverview?: () => void }).releaseWorkspaceOverview = () => {
          ipc.removeHandler(channel);
          ipc.handle(channel, previous);
          release();
        };
        ipc.removeHandler(channel);
        ipc.handle(channel, async (...args) => {
          if (args[2] === 'project.overview') await gate;
          return previous(...args);
        });
      });
    }
    const session = await completeProjectCreation(page, app, parent, stamp);
    if (process.env.JIEYU_PANEL_THEME_AUDIT === '1') {
      const waiting = page.getByRole('dialog', { name: /^(New transcript|新建转写稿)$/ });
      try {
        await expect(waiting.getByRole('status')).toHaveText(/^(Loading project…|正在读取项目…)$/);
        await expect(waiting.locator('[data-dialog-close]')).toHaveCount(0);
        await capturePanelThemes(waiting, 'workspace-project-loading');
      } finally {
        await app.evaluate(() => (globalThis as { releaseWorkspaceOverview?: () => void }).releaseWorkspaceOverview?.());
      }
    }
    await prepareManuscriptForm(page);
    const form = page.getByRole('dialog', { name: /^(New transcript|新建转写稿)$/ });
    await capturePanelThemes(form, 'workspace-recording-manuscript-create');
    await form.getByLabel(/^(Transcript name \(required\)|转写稿名称（必填）)$/).fill('Imported recording');
    await stubFolderDialog(app, wavPath);
    await importManuscriptMedia(page);
    await expect(form.getByText(`${stamp}.wav`, { exact: true })).toBeVisible();
    await form.getByRole('button', { name: /^(Create transcript|创建转写稿)$/ }).click();
    await expect(page.locator('.desktop-tx-lane')).toBeVisible();
    const rows = await desktopCall<{id: string; mediaId: string | null}[]>(page, session, 'manuscripts.list', {});
    expect(rows).toHaveLength(1);
    expect(rows[0]!.mediaId).not.toBeNull();
    expect(await desktopCall(page, session, 'layers.list', { manuscriptId: rows[0]!.id })).toHaveLength(1);
  } finally {
    await app.close();
    rmSync(wavPath, { force: true });
    rmSync(parent, { recursive: true, force: true });
  }
});

test('does not create a sample project on startup', async () => {
  const app = await launch('no-sample');
  try {
    await app.firstWindow();
    const userData = userDataOf.get(app);
    if (userData === undefined) throw new Error('user data folder missing');
    expect(existsSync(join(userData, 'sample-project'))).toBe(false);
  } finally {
    await app.close();
  }
});

test('transcription edge writes survive close and reopen', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-m4c-edges-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  let app: ElectronApplication | undefined = await launch('edges');
  let again: ElectronApplication | undefined;
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const clip = await clipLayer(page, sessionId);
    const units = await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', {
      layerId: clip.layerId,
    });
    const one = units.find((unit) => unit.text === 'one');
    const two = units.find((unit) => unit.text === 'two');
    if (one === undefined || two === undefined) throw new Error('clip units missing');
    await desktopCall(page, sessionId, 'units.moveSharedBoundary', {
      leftId: one.id,
      rightId: two.id,
      time: 500,
      operationId: 'e2e-shared',
    });
    await desktopCall(page, sessionId, 'units.moveEdge', {
      unitId: two.id,
      edge: 'end',
      time: 900,
      operationId: 'e2e-edge',
    });
    const made = await desktopCall<{ id: string }>(page, sessionId, 'units.create', {
      layerId: clip.layerId,
      startMs: 1000,
      endMs: 1400,
      text: 'made',
      operationId: 'e2e-create',
    });
    await desktopCall(page, sessionId, 'units.putTimeDraft', {
      unitId: made.id,
      edge: 'end',
      rawInput: '00:00:01.',
      baseMs: 1400,
      issue: null,
    });
    await desktopCall(page, sessionId, 'units.delete', {
      unitId: one.id,
      operationId: 'e2e-delete',
    });
    const receipt = await desktopCall<{ status: string }>(page, sessionId, 'units.inspectEdit', {
      operationId: 'e2e-create',
      kind: 'create',
      payload: { layerId: clip.layerId, startMs: 1000, endMs: 1400, text: 'made' },
    });
    expect(receipt.status).toBe('committed');

    await app.close();
    app = undefined;
    again = await launch('edges-again');
    await stubFolderDialog(again, copy);
    const reopened = await again.firstWindow();
    await rememberChosenSession(again);
    await reopened.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(reopened.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const nextSession = await chosenSessionId(again);
    const nextClip = await clipLayer(reopened, nextSession);
    const readBack = await desktopCall<ListedUnit[]>(reopened, nextSession, 'units.list', {
      layerId: nextClip.layerId,
    });
    expect(readBack.map((unit) => unit.text).sort()).toEqual(['made', 'two']);
    expect(readBack.find((unit) => unit.text === 'two')).toMatchObject({
      startMs: 500,
      endMs: 900,
    });
    const kept = readBack.find((unit) => unit.text === 'made');
    if (kept === undefined) throw new Error('created unit missing');
    const drafts = await desktopCall<TimeDraftRow[]>(reopened, nextSession, 'units.readTimeDraft', {
      unitId: kept.id,
    });
    expect(drafts).toEqual([
      expect.objectContaining({
        edge: 'end',
        rawInput: '00:00:01.',
        baseMs: 1400,
        conflict: false,
      }),
    ]);
    const replay = await desktopCall<{ status: string }>(
      reopened,
      nextSession,
      'units.inspectEdit',
      {
        operationId: 'e2e-create',
        kind: 'create',
        payload: { layerId: nextClip.layerId, startMs: 1000, endMs: 1400, text: 'made' },
      },
    );
    expect(replay.status).toBe('committed');
    const deleted = await desktopCall<{ status: string }>(
      reopened,
      nextSession,
      'units.inspectEdit',
      { operationId: 'e2e-delete', kind: 'delete', payload: { unitId: one.id } },
    );
    expect(deleted.status).toBe('committed');
  } finally {
    await again?.close();
    await app?.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

test('the read page does not call the old storage port', () => {
  const sources = [
    'src/pages/DesktopHomePage.tsx',
    'src/pages/DesktopProjectReadView.tsx',
    'src/db/desktop/client.ts',
    'src/db/desktop/projectRead.ts',
  ]
    .map((file) => readFileSync(file, 'utf8'))
    .join('\n');
  expect(sources).not.toMatch(/storageCall|storage:call|getDb\(/);
});

test('restores a backup into an empty folder, then plays and edits that copy', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const app = await launch('restore');
  let reopened: ElectronApplication | undefined;
  const occupied = mkdtempSync(join(tmpdir(), 'jieyu-m4c-occupied-'));
  const broken = mkdtempSync(join(tmpdir(), 'jieyu-m4c-broken-'));
  const destination = mkdtempSync(join(tmpdir(), 'jieyu-m4c-restored-'));
  writeFileSync(join(occupied, 'keep.txt'), 'keep');
  let backupFile = '';
  let backupBytes: Buffer | undefined;
  try {
    await stubFolderDialog(app, folder);
    const page = await app.firstWindow();
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Take', exact: true })).toBeVisible();
    const originalSession = await restoreStartupSession(page);
    const sourceHashes = {
      sqlite: fileHash(join(folder, 'project.sqlite')),
      clip: fileHash(join(folder, 'clip.wav')),
      take: fileHash(join(folder, 'take.wav')),
    };
    backupFile = soleBackup(userDataOf.get(app) ?? '', folder);
    const backupHash = fileHash(backupFile);
    backupBytes = readFileSync(backupFile);

    await page.getByRole('button', { name: /^(Settings|设置)$/ }).click();
    await page.getByRole('tab', { name: /^(Backups|备份)$/ }).click();
    const confirm = page.locator('.project-center-confirm-dialog');
    await page.getByRole('button', { name: restoreAction }).click();
    await confirm.getByRole('button', { name: cancelRestore }).click();
    await expect(confirm).toHaveCount(0);
    await expect(page.locator('.project-center-copy')).toHaveCount(0);

    await restoreInto(page, app, null);
    await confirm.getByRole('button', { name: cancelRestore }).click();
    await expect(page.locator('.project-center-copy')).toHaveCount(0);

    await restoreInto(page, app, occupied);
    await expect(confirm.getByRole('alert')).toContainText(/Restoration has not started|恢复尚未开始/);
    await confirm.getByRole('button', { name: cancelRestore }).click();

    writeFileSync(backupFile, Buffer.from('not-a-jym'));
    await restoreInto(page, app, broken);
    await expect(confirm).toHaveCount(0);
    await expect(page.locator('.settings-backups').getByRole('alert').first()).toBeVisible();
    writeFileSync(backupFile, backupBytes);
    await page.locator('.settings-backups').getByRole('button', { name: /^(Retry|重试)$/ }).click();

    await restoreInto(page, app, destination);
    await expect(page.locator('.project-center-copy')).toContainText(destination);
    expect(existsSync(join(destination, 'clip.wav'))).toBe(true);
    expect(existsSync(join(destination, 'take.wav'))).toBe(true);
    const restoredSqlite = readFileSync(join(destination, 'project.sqlite'));
    writeFileSync(join(destination, 'project.sqlite'), Buffer.from('not a library'));
    await page.getByRole('button', { name: openCopy }).click();
    await expect(page.locator('.project-center-copy').getByRole('alert')).toContainText(/The restored copy did not open|没有打开恢复副本/);
    writeFileSync(join(destination, 'project.sqlite'), restoredSqlite);

    await page.getByRole('button', { name: openCopy }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await restoreStartupSession(page)).not.toBe(originalSession);
    const recent = join(userDataOf.get(app)!, 'preferences', 'recent-projects.json');
    expect(JSON.parse(readFileSync(recent, 'utf8')).entries[0].absolutePath).toBe(realpathSync(destination));
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expandContextPane(page);
    await page.getByRole('button', { name: /^(Transcripts|转写稿)$/ }).click();
    await page.getByRole('button', { name: /^Take\b/ }).click();
    const lane = page.locator('.desktop-tx-lane .timeline-annotation');
    await expect(lane.filter({ hasText: 'three' }).first()).toBeVisible();
    await waitForAudio(page);
    await lane.filter({ hasText: 'three' }).first().click();
    await expect
      .poll(() =>
        transcriptionMedia(page).evaluate((element) => (element as HTMLMediaElement).currentTime),
      )
      .toBeGreaterThan(0.2);
    await page.getByRole('button', { name: /^Clip\b/ }).click();
    await expect(lane.filter({ hasText: 'one' }).first()).toBeVisible();
    await waitForAudio(page);
    await lane.filter({ hasText: 'two' }).first().click();
    await expect
      .poll(() =>
        transcriptionMedia(page).evaluate((element) => (element as HTMLMediaElement).currentTime),
      )
      .toBeGreaterThan(0.3);
    await lane.filter({ hasText: 'one' }).first().click();
    const selected = page.locator('.desktop-tx-lane .timeline-annotation-selected').first();
    const editor = selected.locator('input');
    if (!(await editor.isVisible())) await selected.click();
    await editor.fill('copy-edit');
    await editor.press('Enter');
    await expect(lane.filter({ hasText: 'copy-edit' }).first()).toBeVisible();

    expect(fileHash(join(folder, 'project.sqlite'))).toBe(sourceHashes.sqlite);
    expect(fileHash(join(folder, 'clip.wav'))).toBe(sourceHashes.clip);
    expect(fileHash(join(folder, 'take.wav'))).toBe(sourceHashes.take);
    expect(fileHash(backupFile)).toBe(backupHash);
    await app.close();
    reopened = await launch('restore-again');
    await stubFolderDialog(reopened, destination);
    const again = await reopened.firstWindow();
    await again.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(again.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await expect(again.getByRole('button', { name: 'Take', exact: true })).toBeVisible();
    await again.getByRole('button', { name: 'Clip', exact: true }).click();
    await again.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(again.locator('.desktop-tx-lane .timeline-annotation').filter({ hasText: 'copy-edit' }).first()).toBeVisible();
  } finally {
    if (backupBytes !== undefined && backupFile.length > 0 && existsSync(backupFile)) {
      writeFileSync(backupFile, backupBytes);
    }
    await reopened?.close();
    await app.close();
    rmSync(occupied, { recursive: true, force: true });
    rmSync(broken, { recursive: true, force: true });
    rmSync(destination, { recursive: true, force: true });
  }
});

test('rejects an old restore grant after switching projects', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const root = mkdtempSync(join(tmpdir(), 'jieyu-grant-flow-'));
  const firstFolder = join(root, 'first');
  const nextFolder = join(root, 'next');
  const copy = join(root, 'copy');
  for (const dir of [firstFolder, nextFolder, copy]) mkdirSync(dir);
  for (const target of [firstFolder, nextFolder]) {
    cpSync(folder, target, { recursive: true });
    rmSync(join(target, '.jieyu.lock'), { recursive: true, force: true });
  }
  const app = await launch('restore-grant');
  try {
    const page = await app.firstWindow();
    await stubFolderDialog(app, firstFolder);
    const first = await page.evaluate(() =>
      (window as unknown as FlowWindow).jieyuDesktop.chooseDesktopFolder(),
    );
    if (!('sessionId' in first)) throw new Error('missing first session');
    await stubFolderDialog(app, copy);
    const token = await page.evaluate(async () => {
      const host = (window as unknown as FlowWindow).jieyuDesktop;
      const list = await host.projectCenter({ action: 'list', scope: 'backups' });
      if (list.status !== 'listed') throw new Error('missing backup list');
      const project = list.snapshot.projects[0];
      const backup = project?.backups.find(item => item.backupType === 'daily');
      if (!project || !backup) throw new Error('daily backup missing');
      const restored = await host.projectCenter({
        action: 'restore-backup', projectKey: project.key, backupId: backup.id,
      });
      if (restored.status !== 'restored') throw new Error('missing restore token');
      return restored.token;
    });
    await stubFolderDialog(app, nextFolder);
    const next = await page.evaluate(() =>
      (window as unknown as FlowWindow).jieyuDesktop.chooseDesktopFolder(),
    );
    if (!('sessionId' in next)) throw new Error('missing next session');
    const refused = await page.evaluate(async ({token, expectedSessionId}) => {
      try {
        await (window as unknown as FlowWindow).jieyuDesktop.projectCenter({ action: 'open-restored', token, expectedSessionId });
        return false;
      } catch {
        return true;
      }
    }, { token, expectedSessionId: first.sessionId });
    expect(refused).toBe(true);
    expect(
      await page.evaluate(
        (id) => (window as unknown as FlowWindow).jieyuDesktop.desktopCall(id, 'project.get', {}),
        next.sessionId,
      ),
    ).toBeTruthy();
  } finally {
    await app.close();
    rmSync(root, { recursive: true, force: true });
  }
});

test('opens the actual attachment image from the desktop lexicon', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-attachment-flow-'));
  cpSync(folder, dir, { recursive: true });
  rmSync(join(dir, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('attachment-image');
  try {
    await stubFolderDialog(app, dir);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const session = await chosenSessionId(app);
    await page.evaluate(async (sessionId) => {
      const host = (window as unknown as FlowWindow).jieyuDesktop;
      await host.desktopCall(sessionId, 'lexicon.saveEntry', {
        id: 'image-entry',
        entry: { headword: 'image-entry', senses: [] },
      });
      const png = atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aizsAAAAASUVORK5CYII=',
      );
      await host.desktopCall(sessionId, 'attachments.publish', {
        lexemeId: 'image-entry',
        displayName: 'pixel.png',
        kind: 'image',
        mimeType: 'image/png',
        bytes: Uint8Array.from(png, (char) => char.charCodeAt(0)),
        operationId: 'flow-image',
      });
    }, session);
    await openRailRoute(page, 'lexicon');
    await page.getByRole('button', { name: 'image-entry', exact: true }).click();
    await page.getByRole('button', { name: /^(Open attachment|打开附件)$/ }).click();
    const image = page.getByRole('img', { name: 'pixel.png' });
    await expect(image).toBeVisible();
    await expect
      .poll(() => image.evaluate((element) => (element as HTMLImageElement).naturalWidth))
      .toBe(1);
    await expect(page.getByRole('link', { name: 'pixel.png' })).toHaveAttribute(
      'download',
      'pixel.png',
    );
    await page.getByRole('button', {name:/^(Remove attachment|移除附件)$/}).click();
    await page.getByRole('button', {name:/^(Confirm removal|确认解除)$/}).click();
    await expect(page.getByText(/^(The link was removed\. The asset remains in the project library\.|已解除关联，资料仍保留在项目资料库。)$/)).toBeVisible();
    await expect(page.getByRole('button', {name:/^(Open attachment|打开附件)$/})).toHaveCount(0);
    const check=new Database(join(dir,'project.sqlite'),{readonly:true});
    try {
      const asset=check.prepare("SELECT a.id,f.relpath FROM project_assets a JOIN attachment_files f ON f.id=a.file_id WHERE a.display_name='pixel.png'").get() as {id:string;relpath:string};
      expect(asset.id).toBeTruthy();
      expect(existsSync(join(dir,asset.relpath))).toBe(true);
      expect(check.prepare('SELECT COUNT(*) AS n FROM project_asset_links WHERE asset_id=?').get(asset.id)).toEqual({n:0});
    } finally {check.close();}
    await page.evaluate(async(sessionId)=>{
      const host=(window as unknown as FlowWindow).jieyuDesktop;
      await host.desktopCall(sessionId,'reopen',{});
      const links=await host.desktopCall(sessionId,'attachments.list',{lexemeId:'image-entry'});
      if (!Array.isArray(links) || links.length!==0) throw new Error('Unlinked asset regained its lexeme link');
    },session);
  } finally {
    await app.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('opens, plays, edits, refuses a second process, and reads the edit back', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-edit-project-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const first = await launch('first');
  let second: ElectronApplication | undefined;
  let third: ElectronApplication | undefined;
  try {
    const page = await editProject(first, copy);
    second = await launch('second');
    const refused = await second.firstWindow();
    await stubFolderDialog(second, copy);
    await refused.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(refused.getByRole('alert')).toBeVisible();
    await expect(refused.getByRole('button', { name: edited })).toHaveCount(0);
    await second.close();
    second = undefined;
    await expect(page.getByRole('button', { name: edited })).toBeVisible();
    await first.close();
    third = await launch('third');
    const again = await third.firstWindow();
    await stubFolderDialog(third, copy);
    await openLegacyReadHarness(again);
    await again.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(again.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await expect(again.getByRole('button', { name: edited })).toBeVisible();
  } finally {
    await second?.close();
    await third?.close();
    await first.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

test('discard and close after takeover leaves the new owner and draft untouched', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-draft-takeover-'));
  cpSync(folder, copy, { recursive: true });
  const lock = join(copy, '.jieyu.lock');
  rmSync(lock, { recursive: true, force: true });
  const app = await launch('draft-takeover');
  const token = randomUUID();
  const owner = join(lock, 'owner-' + token);
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await openFirstUnit(page);
    await injectTextFault(app, 'before', 0);
    await app.evaluate((main) => {
      (main as unknown as { dialog: { showMessageBox: () => Promise<unknown> } }).dialog.showMessageBox =
        async () => ({ response: 0 });
    });
    const before = unitTexts(copy);
    await page.getByRole('textbox', { name: textLabel }).fill('old window edit');
    const pending = new Database(join(copy, 'project.sqlite'), { readonly: true });
    try {
      const staged = pending.prepare("SELECT 1 FROM unit_text_drafts WHERE raw_input='old window edit'");
      await expect.poll(() => staged.get()).toBeDefined();
    } finally {
      pending.close();
    }
    renameSync(lock, lock + '.old');
    mkdirSync(lock);
    writeFileSync(owner, token);
    const db = new Database(join(copy, 'project.sqlite'));
    try {
      expect(db.prepare("UPDATE unit_text_drafts SET raw_input='successor draft' WHERE raw_input='old window edit'").run().changes).toBe(1);
    } finally {
      db.close();
    }
    await injectTextFault(app, 'none', 0);
    await closeFirstWindow(app);
    await expect.poll(() => faultState(app)).toMatchObject({ asks: 1 });
    await expect(page.getByRole('textbox', { name: textLabel })).toHaveValue('old window edit');
    await injectTextFault(app, 'none', 2);
    await closeFirstWindow(app);
    await expect.poll(() => app.windows().length, { timeout: 6000 }).toBe(0);
    await app.close().catch(() => {});
    expect(readFileSync(owner, 'utf8')).toBe(token);
    expect(unitTexts(copy)).toEqual(before);
    const reopened = new Database(join(copy, 'project.sqlite'), { readonly: true });
    try {
      expect(reopened.prepare("SELECT raw_input FROM unit_text_drafts WHERE raw_input='successor draft'").get()).toBeDefined();
    } finally {
      reopened.close();
    }
  } finally {
    if (app.windows().length) {
      await app.evaluate((main) => {
        (main as unknown as { app: { exit(): void } }).app.exit();
      }).catch(() => {});
    }
    await app.close().catch(() => {});
  }
});

test('quits the application after saving a pending text draft', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-draft-quit-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('draft-app-quit');
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await openFirstUnit(page);
    await page.getByRole('textbox', { name: textLabel }).fill('saved on quit');
    const closed = app.waitForEvent('close', { timeout: 10000 });
    await app.evaluate((main) => (main as unknown as { app: { quit(): void } }).app.quit());
    await closed;
    expect(existsSync(join(copy, '.jieyu.lock'))).toBe(false);
    expect(unitTexts(copy)).toContain('saved on quit');
  } finally {
    await app.close().catch(() => {});
  }
});

test('saves a text draft when the window closes', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-m4c-draft-save-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('draft-close-save');
  let closed = false;
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await openFirstUnit(page);
    await page.getByRole('textbox', { name: textLabel }).fill('saved on close');
    const gone = page.waitForEvent('close');
    await closeFirstWindow(app);
    await gone;
    closed = true;
  } finally {
    if (!closed) await app.close();
    else await app.close().catch(() => {});
  }
  expect(unitTexts(copy)).toContain('saved on close');
  const again = await launch('draft-close-save-reopen');
  try {
    await stubFolderDialog(again, copy);
    const page = await again.firstWindow();
    await openFirstUnit(page);
    await expect(page.getByRole('textbox', { name: textLabel })).toHaveValue('saved on close');
  } finally {
    await again.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

for (const choice of [0, 1, 2]) {
  test(`text close failure: ${['stay', 'retry', 'discard'][choice]}`, async () => {
    if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-close-fault-'));
    cpSync(folder, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
    const app = await launch('close-fault');
    try {
      await stubFolderDialog(app, copy);
      const page = await app.firstWindow();
      await openFirstUnit(page);
      const original = await page.getByRole('textbox', { name: textLabel }).inputValue();
      await injectTextFault(app, 'before', choice);
      await page.getByRole('textbox', { name: textLabel }).fill('close failure draft');
      await closeFirstWindow(app);
      if (choice === 0) {
        await expect.poll(() => faultState(app)).toMatchObject({ asks: 1 });
        await expect(page.getByRole('textbox', { name: textLabel })).toHaveValue(
          'close failure draft',
        );
        expect(unitTexts(copy)).toContain(original);
        expect(unitTexts(copy)).not.toContain('close failure draft');
        await injectTextFault(app, 'none', 1);
        await closeFirstWindow(app);
      }
      await expect.poll(() => app.windows().length).toBe(0);
      await app.close().catch(() => {});
      const again = await launch('close-fault-reopen');
      try {
        await stubFolderDialog(again, copy);
        const reopened = await again.firstWindow();
        await openFirstUnit(reopened);
        await expect(reopened.getByRole('textbox', { name: textLabel })).toHaveValue(
          choice === 2 ? original : 'close failure draft',
        );
        expect(unitTexts(copy)).toContain(choice === 2 ? original : 'close failure draft');
      } finally {
        await again.close();
      }
    } finally {
      await app.close().catch(() => {});
      rmSync(copy, { recursive: true, force: true });
    }
  });
}

test('lost text receipt is inspected without writing twice and survives reopen', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-lost-receipt-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('lost-receipt');
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await openFirstUnit(page);
    const before = manuscriptGeneration(copy);
    await injectTextFault(app, 'after', 0);
    await page.getByRole('textbox', { name: textLabel }).fill('receipt lost but committed');
    await page.getByRole('button', { name: saveText }).click();
    await expect.poll(() => faultState(app)).toMatchObject({ writes: 1, inspections: 1 });
    await closeFirstWindow(app);
    await expect.poll(() => app.windows().length).toBe(0);
    expect(manuscriptGeneration(copy)).toBe(before + 1);
    await app.close().catch(() => {});
    const again = await launch('lost-receipt-reopen');
    try {
      await stubFolderDialog(again, copy);
      const reopened = await again.firstWindow();
      await openFirstUnit(reopened);
      await expect(reopened.getByRole('textbox', { name: textLabel })).toHaveValue(
        'receipt lost but committed',
      );
    } finally {
      await again.close();
    }
  } finally {
    await app.close().catch(() => {});
    rmSync(copy, { recursive: true, force: true });
  }
});

test('unknown text result blocks close and newer writes until inspection recovers', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-unknown-receipt-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('unknown-receipt');
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await openFirstUnit(page);
    const before = manuscriptGeneration(copy);
    await injectTextFault(app, 'unknown', 0);
    await page.getByRole('textbox', { name: textLabel }).fill('unknown A');
    await page.getByRole('button', { name: saveText }).click();
    await expect.poll(() => faultState(app)).toMatchObject({ writes: 1, inspections: 1 });
    await page.getByRole('textbox', { name: textLabel }).fill('latest B');
    await closeFirstWindow(app);
    await expect.poll(() => faultState(app)).toMatchObject({ writes: 1, asks: 1 });
    await expect(page.getByRole('textbox', { name: textLabel })).toHaveValue('latest B');
    expect(unitTexts(copy)).toContain('unknown A');
    await injectTextFault(app, 'none', 1);
    await closeFirstWindow(app);
    await expect.poll(() => app.windows().length).toBe(0);
    expect(manuscriptGeneration(copy)).toBe(before + 2);
    await app.close().catch(() => {});
    const again = await launch('unknown-receipt-reopen');
    try {
      await stubFolderDialog(again, copy);
      const reopened = await again.firstWindow();
      await openFirstUnit(reopened);
      await expect(reopened.getByRole('textbox', { name: textLabel })).toHaveValue('latest B');
    } finally {
      await again.close();
    }
  } finally {
    // A failed close assertion must not leave this isolated unknown-result window alive.
    await app.evaluate((main) => {
      const host = main as unknown as { BrowserWindow: { getAllWindows(): { destroy(): void }[] } };
      for (const window of host.BrowserWindow.getAllWindows()) window.destroy();
    }).catch(() => {});
    await app.close().catch(() => {});
    rmSync(copy, { recursive: true, force: true });
  }
});

test('an unreadable folder stays closed', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const blocked = mkdtempSync(join(tmpdir(), 'jieyu-unreadable-'));
  chmodSync(blocked, 0);
  const app = await launch('unreadable');
  try {
    await stubFolderDialog(app, blocked);
    const page = await app.firstWindow();
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('alert')).toHaveText(unreadableFolder);
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toHaveCount(0);
  } finally {
    await app.close();
    chmodSync(blocked, 0o700);
    rmSync(blocked, { recursive: true, force: true });
  }
});

test('replacing the installed app keeps the project and user data', async () => {
  test.skip(packagedApp === undefined, 'installed app only');
  if (!flowReady(folder) || packagedApp === undefined) return;
  const userData = mkdtempSync(join(tmpdir(), 'jieyu-reinstall-data-'));
  const bundle = resolve(packagedApp, '../../..');
  const spare = mkdtempSync(join(tmpdir(), 'jieyu-reinstall-app-'));
  cpSync(bundle, join(spare, 'app'), { recursive: true });
  let first: ElectronApplication | undefined;
  let second: ElectronApplication | undefined;
  try {
    first = await launch('reinstall-before', userData);
    await stubFolderDialog(first, folder);
    const page = await first.firstWindow();
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await first.close();
    first = undefined;
    const marker = join(userData, 'preferences', 'keep.txt');
    writeFileSync(marker, 'keep');
    const backups = join(userData, 'backups');
    const before = readFileSync(marker);
    const backupBefore = readdirSync(backups, { recursive: true }).map(String).sort();
    rmSync(bundle, { recursive: true, force: true });
    expect(existsSync(packagedApp)).toBe(false);
    cpSync(join(spare, 'app'), bundle, { recursive: true });
    expect(readFileSync(marker).equals(before)).toBe(true);
    expect(readdirSync(backups, { recursive: true }).map(String).sort()).toEqual(backupBefore);
    second = await launch('reinstall-after', userData);
    await stubFolderDialog(second, folder);
    const again = await second.firstWindow();
    await again.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(again.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    expect(readFileSync(marker, 'utf8')).toBe('keep');
  } finally {
    await first?.close();
    await second?.close();
    if (!existsSync(packagedApp)) cpSync(join(spare, 'app'), bundle, { recursive: true });
    rmSync(userData, { recursive: true, force: true });
    rmSync(spare, { recursive: true, force: true });
  }
});

test('purges a due manuscript from the installed app and reads it back as gone', async () => {
  test.skip(packagedApp === undefined, 'installed app only');
  if (!flowReady(folder) || packagedApp === undefined) return;
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-purge-'));
  rmSync(copy, { recursive: true, force: true });
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  markClipDeleted(copy);
  let app: ElectronApplication | undefined = await launch('purge');
  let reopened: ElectronApplication | undefined;
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Take', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toHaveCount(0);
    await expect(page.getByText(deletedClip)).toBeVisible();
    await page.getByRole('button', { name: reminderOpen }).click();
    await page.getByRole('button', { name: purgeManuscript }).click();
    await page
      .getByRole('dialog', { name: purgeConfirmTitle })
      .getByRole('button', { name: purgeConfirm })
      .click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(page.getByText(deletedClip)).toHaveCount(0);
    await expect(page.getByText(/The purge did not finish|没有清除/)).toHaveCount(0);
    await app.close();
    app = undefined;
    expect(manuscriptTitles(copy)).not.toContain('Clip');
    reopened = await launch('purge-again');
    await stubFolderDialog(reopened, copy);
    const again = await reopened.firstWindow();
    await again.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(again.getByRole('button', { name: 'Take', exact: true })).toBeVisible();
    await expect(again.getByRole('button', { name: 'Clip', exact: true })).toHaveCount(0);
    await expect(again.getByText(deletedClip)).toHaveCount(0);
  } finally {
    await app?.close();
    await reopened?.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

async function editProject(app: ElectronApplication, projectFolder: string): Promise<Page> {
  await stubFolderDialog(app, projectFolder);
  const page = await app.firstWindow();
  await openLegacyReadHarness(page);
  await page.locator('main').getByRole('button', { name: openFolder }).click();
  await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Clip', exact: true }).click();
  const audio = transcriptionMedia(page);
  await waitForAudio(page);
  await page.getByRole('button', { name: '0.4–0.8 two' }).click();
  await expect
    .poll(() => audio.evaluate((element) => (element as HTMLAudioElement).currentTime))
    .toBeGreaterThan(0.3);
  await page.getByRole('button', { name: '0.0–0.4 one' }).click();
  await page.getByRole('textbox', { name: textLabel }).fill('edited');
  await page.getByRole('button', { name: saveText }).click();
  await expect(page.getByRole('button', { name: '0.0–0.4 edited' })).toBeVisible();
  await page.getByRole('textbox', { name: boundaryLabel }).fill('0.2');
  await page.getByRole('button', { name: moveBoundary }).click();
  await expect(page.getByRole('button', { name: edited })).toBeVisible();
  await page.getByRole('button', { name: edited }).click();
  await expect
    .poll(() => audio.evaluate((element) => (element as HTMLAudioElement).currentTime))
    .toBeLessThan(0.05);
  await page.getByRole('button', { name: '0.2–0.8 two' }).click();
  await expect
    .poll(() => audio.evaluate((element) => (element as HTMLAudioElement).currentTime))
    .toBeGreaterThan(0.1);
  return page;
}

function flowReady(value: string | undefined): value is string {
  return (
    value !== undefined &&
    value.length > 0 &&
    (devServer !== undefined || packagedApp !== undefined)
  );
}

type ListedUnit = { id: string; text: string; startMs: number | null; endMs: number | null };
type TimeDraftRow = { edge: string; rawInput: string; baseMs: number; conflict: boolean };

async function openLayers(page: Page): Promise<void> {
  const layers = page.getByRole('button', { name: /^(层|Layers)\s*\d*$/ });
  const expand = page.getByRole('button', { name: /^(展开功能面板|Expand feature panel)$/ });
  await expect(async () => {
    if (await layers.isVisible()) return;
    await expand.first().click();
    await expect(layers).toBeVisible();
  }).toPass();
  await layers.click();
}

async function assertLayerDragAppearance(page: Page, layerId: string, otherId: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const sidebar = page.locator(
    `.desktop-tx-layer-list__line[data-layer-id="${layerId}"] .desktop-tx-context__row`,
  );
  const otherKind = page.locator(
    `.desktop-tx-layer-list__line[data-layer-id="${otherId}"] .desktop-tx-context__kind`,
  );
  const lane = page.locator(`.desktop-tx-lane[data-layer-id="${layerId}"]`);
  const card = lane.locator('.timeline-annotation').first();
  for (const theme of ['light', 'dark'] as const) {
    await page.evaluate((mode) => { document.documentElement.dataset.theme = mode; }, theme);
    await expect(sidebar.locator('.desktop-tx-context__kind')).toBeVisible();
    await expect.poll(() => card.evaluate((el) =>
      el.getAnimations().some((animation) => animation.pending || animation.playState === 'running'),
    )).toBe(false);
    const restingStyle = await card.evaluate((el) => {
      const css = getComputedStyle(el);
      return { background: css.backgroundColor, border: css.border, shadow: css.boxShadow };
    });
    for (const surface of ['sidebar', 'timeline'] as const) {
      const handle = surface === 'sidebar' ? sidebar : lane.locator('.desktop-tx-layer-name');
      await handle.scrollIntoViewIfNeeded();
      const box = await handle.boundingBox();
      if (box === null) throw new Error('drag handle missing');
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await expect(surface === 'sidebar' ? sidebar : lane).toHaveClass(/is-drag-(only|top)/);
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 18, { steps: 6 });
      const movingRow = surface === 'sidebar'
        ? page.locator(`.desktop-tx-layer-list__line[data-layer-id="${layerId}"]`)
        : lane;
      await expect.poll(() => movingRow.evaluate((el) =>
        new DOMMatrixReadOnly(getComputedStyle(el).transform).m42,
      )).toBe(18);
      if (surface === 'sidebar') {
        const label = sidebar.locator('.desktop-tx-context__kind');
        const actual = await label.evaluate((el) => ({
          display: getComputedStyle(el).display, width: el.getBoundingClientRect().width,
        }));
        expect.soft(actual, `${theme}: moving type label must not occupy space`).toEqual({
          display: 'none', width: 0,
        });
        await expect(otherKind).toBeVisible();
      } else {
        const actual = await card.evaluate((el) => {
          const expected = document.createElement('span');
          expected.style.cssText = 'background:var(--surface-panel);border:1px solid var(--desktop-tx-card-edge);box-shadow:var(--desktop-tx-card-lift)';
          el.parentElement!.append(expected);
          const read = (node: Element) => {
            const css = getComputedStyle(node);
            return { background: css.backgroundColor, border: css.border, shadow: css.boxShadow };
          };
          const result = { expected: read(expected) };
          expected.remove();
          return result;
        });
        await expect(card, `${theme}: dragged card background`).toHaveCSS('background-color', actual.expected.background);
        await expect(card, `${theme}: dragged card border`).toHaveCSS('border', actual.expected.border);
        await expect(card, `${theme}: dragged card shadow`).toHaveCSS('box-shadow', actual.expected.shadow);
      }
      await page.screenshot({ path: test.info().outputPath(`layer-drag-${surface}-${theme}.png`) });
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await expect(sidebar).not.toHaveClass(/is-drag-(only|top|mid|bottom)/);
      await expect(lane).not.toHaveClass(/is-drag-(only|top|mid|bottom)/);
      const expand = page.getByRole('button', { name: /^(展开功能面板|Expand feature panel)$/ });
      if (await expand.isVisible()) await expand.click();
      await expect(sidebar.locator('.desktop-tx-context__kind')).toBeVisible();
      await expect.poll(() => card.evaluate((el) => {
        const css = getComputedStyle(el);
        return { background: css.backgroundColor, border: css.border, shadow: css.boxShadow };
      })).toEqual(restingStyle);
    }
  }
  await page.evaluate(() => { document.documentElement.dataset.theme = 'light'; });
}

async function dragLayer(
  page: Page,
  fromId: string,
  toId: string,
  cancel: boolean | 'blur',
  beforeUp?: () => Promise<void>,
): Promise<void> {
  const from = page.locator(
    `.desktop-tx-layer-list__line[data-layer-id="${fromId}"] .desktop-tx-context__row`,
  );
  const to = page.locator(
    `.desktop-tx-layer-list__line[data-layer-id="${toId}"] .desktop-tx-context__row`,
  );
  await from.scrollIntoViewIfNeeded();
  await to.scrollIntoViewIfNeeded();
  const fromBox = await from.boundingBox();
  if (fromBox === null) throw new Error('layer row is not visible');
  await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(300);
  if (cancel) {
    if (cancel === 'blur') await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    else await page.keyboard.press('Escape');
    await expect(page.locator('.desktop-tx-context__row.is-drag-only')).toHaveCount(0);
    await page.mouse.up();
    return;
  }
  const toBox = await to.boundingBox();
  if (toBox === null) throw new Error('drop target is not visible');
  await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 8 });
  if (beforeUp) await beforeUp();
  await page.mouse.up();
}

function linksOfSession(page: Page, sessionId: string, manuscriptId: string, layerId: string) {
  return desktopCall<{ layerId: string; hostLayerId: string; isPreferred: boolean }[]>(
    page,
    sessionId,
    'layers.listLinks',
    { manuscriptId },
  ).then((links) => links.filter((link) => link.layerId === layerId));
}

async function seedWords(page: Page, sessionId: string) {
  const clip = await clipLayer(page, sessionId);
  const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
    page,
    sessionId,
    'manuscripts.list',
    {},
  );
  const manuscriptId = manuscripts.find((item) => item.title.und === 'Clip')?.id;
  const words = await desktopCall<{ id: string }>(page, sessionId, 'layers.create', {
    manuscriptId,
    key: 'words',
    name: { und: 'Words' },
    tierType: 'time-subdivision',
    contentType: 'transcription',
    sortOrder: 1,
    hosts: [{ hostLayerId: clip.layerId }],
  });
  const hostUnits = await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', {
    layerId: clip.layerId,
  });
  const parent = hostUnits.find((unit) => unit.startMs !== null && unit.endMs !== null);
  if (parent?.startMs == null || parent.endMs == null) throw new Error('host unit missing');
  const mid = Math.round((parent.startMs + parent.endMs) / 2);
  const make = (startMs: number, endMs: number) =>
    desktopCall<{ id: string }>(page, sessionId, 'units.create', {
      layerId: words.id,
      parentUnitId: parent.id,
      startMs,
      endMs,
      text: '',
    });
  const left = await make(parent.startMs, mid);
  const right = await make(mid, parent.endMs);
  return {
    clip,
    words,
    parent: { ...parent, startMs: parent.startMs, endMs: parent.endMs },
    left,
    right,
    mid,
  };
}

async function grantOralModel(page: Page, sessionId: string): Promise<void> {
  await page.evaluate(async (id) => {
    const host = (window as unknown as FlowWindow).jieyuDesktop;
    if (host.chooseTranscriptionModel === undefined) throw new Error('model chooser missing');
    const granted = await host.chooseTranscriptionModel(id);
    if (!granted || !('modelId' in granted)) throw new Error('model not granted');
  }, sessionId);
}

async function findOralPair(
  page: Page,
  sessionId: string,
): Promise<{ audioLayerId: string; textLayerId: string }> {
  const manuscripts = await desktopCall<{ id: string }[]>(page, sessionId, 'manuscripts.list', {});
  for (const manuscript of manuscripts) {
    const layers = await desktopCall<
      { id: string; modality: string; contentType: string; parentId: string | null }[]
    >(page, sessionId, 'layers.list', { manuscriptId: manuscript.id });
    const audio = layers.find(
      (layer) => layer.modality === 'audio' && layer.contentType === 'translation',
    );
    if (audio !== undefined) {
      const list = await desktopCall<{targets: {id: string}[]}>(page, sessionId,
        'recordings.listTargets', {layerId: audio.id});
      const text = list.targets[0];
      if (text !== undefined) return {audioLayerId: audio.id, textLayerId: text.id};
    }
  }
  throw new Error('oral pair missing');
}

async function oralCardAction(page: Page, card: Locator, label: RegExp): Promise<void> {
  await card.focus();
  const direct = card.getByRole('button', {name: label});
  if (await direct.isVisible()) await direct.click();
  else {
    await card.getByRole('button', {name: /^(更多|More)$/}).click();
    const item = page.getByRole('menuitem', {name: label});
    await expect(item).toBeInViewport();
    await page.screenshot({path: test.info().outputPath('oral-more-menu-viewport.png')});
    await item.click();
  }
}

async function chooseOralTarget(page: Page, sessionId: string): Promise<void> {
  const dialog = page.getByRole('dialog', {name: /文字写到哪一层|Where should the text go/});
  await expect(dialog).toBeVisible();
  const manuscripts = await desktopCall<{id: string}[]>(page, sessionId, 'manuscripts.list', {});
  const layers = await desktopCall<{id: string; modality: string; contentType: string}[]>(page,
    sessionId, 'layers.list', {manuscriptId: manuscripts[0]!.id});
  const audio = layers.find(layer => layer.modality === 'audio' && layer.contentType === 'translation');
  if (!audio) throw new Error('oral audio missing');
  const list = await desktopCall<{targets: {id: string; name: Record<string,string>}[]}>(page,
    sessionId, 'recordings.listTargets', {layerId: audio.id});
  if (list.targets.length === 0) {
    await dialog.getByRole('textbox').fill('Oral target');
    await dialog.getByRole('button', {name: /^(写入|Write)$/}).click();
  } else {
    const name = list.targets[0]!.name;
    await dialog.getByRole('button', {name: name.zh ?? name.en ?? Object.values(name)[0] ?? '', exact: true}).click();
  }
}

function oralAttachmentCounts(projectFolder: string): { clips: number; files: number } {
  const db = new Database(join(projectFolder, 'project.sqlite'), { readonly: true });
  try {
    const clips = db
      .prepare('SELECT COUNT(*) AS n FROM unit_text_audios')
      .get() as { n: number };
    const files = db.prepare('SELECT COUNT(*) AS n FROM attachment_files').get() as { n: number };
    return { clips: clips.n, files: files.n };
  } finally {
    db.close();
  }
}

async function startOralModel(onTranscribe?: () => Promise<void>): Promise<{ file: string; close: () => Promise<void> }> {
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-oral-model-'));
  const server = createServer(async (req, res) => {
    if (req.url === '/health') {
      res.end(
        JSON.stringify({
          jieyu: '1',
          status: 'ok',
          model: { id: 'app.jieyu.oral-mock', version: '1' },
        }),
      );
      return;
    }
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(Buffer.from(chunk));
    const form = await new Response(Buffer.concat(chunks), {
      headers: { 'content-type': req.headers['content-type'] ?? '' },
    }).formData();
    const request = JSON.parse(String(form.get('request'))) as {
      requestId: string;
      range: { end: number };
    };
    await onTranscribe?.();
    res.end(
      JSON.stringify({
        jieyu: '1',
        requestId: request.requestId,
        status: 'ok',
        model: { id: 'app.jieyu.oral-mock', version: '1' },
        result: { segments: [{ start: 0, end: request.range.end, text: '口译一句' }] },
      }),
    );
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string') throw new Error('oral model port');
  const file = join(dir, 'jieyu-model.json');
  writeFileSync(
    file,
    JSON.stringify({
      id: 'app.jieyu.oral-mock',
      name: 'Oral mock',
      version: '1',
      minJieyuProtocol: '1',
      license: 'MIT',
      capabilities: { transcribe: { wordTimestamps: false, maxAudioSec: 30 } },
      audio: { accept: [{ format: 'wav-pcm16', sampleRate: 16000, channels: 1 }] },
      transport: {
        kind: 'http',
        baseUrl: `http://127.0.0.1:${address.port}`,
        timeoutSecPerChunk: 30,
      },
    }),
  );
  return {
    file,
    close: () =>
      new Promise((resolve) => {
        server.close(() => {
          rmSync(dir, { recursive: true, force: true });
          resolve();
        });
      }),
  };
}

async function restoreInto(
  page: Page,
  app: ElectronApplication,
  picked: string | null,
): Promise<void> {
  await stubDialogQueue(app, [picked]);
  await page.getByRole('button', { name: restoreAction }).click();
  await page.locator('.project-center-confirm-dialog').getByRole('button', { name: confirmRestore }).click();
}

async function stubDialogQueue(
  app: ElectronApplication,
  picks: Array<string | null>,
): Promise<void> {
  await app.evaluate((main, queue) => {
    const host = main as unknown as {
      dialog: { showOpenDialog: () => Promise<{ filePaths: string[] }> };
    };
    const remaining = [...queue];
    host.dialog.showOpenDialog = () => {
      const next = remaining.shift();
      return Promise.resolve({ filePaths: typeof next === 'string' ? [next] : [] });
    };
  }, picks);
}

function soleBackup(userData: string, projectFolder: string): string {
  const dir = join(userData, 'backups', projectBackupKey(projectFolder), `format-${DESKTOP_PROJECT_USER_VERSION}`);
  const names = readdirSync(dir).filter((name) => /^\d{4}-\d{2}-\d{2}\.jym$/.test(name));
  if (names.length !== 1 || names[0] === undefined) {
    throw new Error(`expected one backup, saw ${names.join(',')}`);
  }
  return join(dir, names[0]);
}

function projectBackupKey(projectFolder: string): string {
  return createHash('sha256').update(realpathSync(projectFolder)).digest('hex');
}

function markClipDeleted(projectFolder: string): void {
  const db = new Database(join(projectFolder, 'project.sqlite'));
  try {
    const rows = db.prepare('SELECT id, title_json FROM manuscripts').all() as {
      id: string;
      title_json: string;
    }[];
    const clip = rows.find((row) => row.title_json.includes('"Clip"'));
    if (clip === undefined) throw new Error('clip manuscript is missing');
    const past = '2020-01-01T00:00:00.000Z';
    db.prepare(
      `UPDATE manuscripts
       SET deleted_at = ?, retain_until = ?, reminder_shown_at = ?, updated_at = ?
       WHERE id = ?`,
    ).run(past, past, past, past, clip.id);
  } finally {
    db.close();
  }
}

function manuscriptTitles(projectFolder: string): string[] {
  const db = new Database(join(projectFolder, 'project.sqlite'), { readonly: true });
  try {
    const rows = db.prepare('SELECT title_json FROM manuscripts').all() as { title_json: string }[];
    return rows.flatMap((row) => {
      const title = JSON.parse(row.title_json) as Record<string, string>;
      return Object.values(title);
    });
  } finally {
    db.close();
  }
}

function wavSilence(seconds: number, sampleRate = 8000): Buffer {
  const dataSize = seconds * sampleRate * 2;
  const wav = Buffer.alloc(44 + dataSize);
  wav.write('RIFF', 0);
  wav.writeUInt32LE(36 + dataSize, 4);
  wav.write('WAVE', 8);
  wav.write('fmt ', 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write('data', 36);
  wav.writeUInt32LE(dataSize, 40);
  return wav;
}

function fileHash(file: string): string {
  return createHash('sha256').update(readFileSync(file)).digest('hex');
}

async function openFirstUnit(page: Page): Promise<void> {
  await openLegacyReadHarness(page);
  await page.locator('main').getByRole('button', { name: openFolder }).click();
  await page.getByRole('button', { name: 'Clip', exact: true }).click();
  await page
    .getByRole('button', { name: /^0\.0–/ })
    .first()
    .click();
  await expect(page.getByRole('textbox', { name: textLabel })).not.toHaveValue('');
}

async function closeFirstWindow(app: ElectronApplication): Promise<void> {
  await app.evaluate((main) => {
    const host = main as unknown as {
      BrowserWindow: { getAllWindows: () => { close: () => void }[] };
    };
    setTimeout(() => host.BrowserWindow.getAllWindows()[0]?.close(), 0);
  });
}

function unitTexts(projectFolder: string): string[] {
  const db = new Database(join(projectFolder, 'project.sqlite'), { readonly: true });
  try {
    const rows = db.prepare('SELECT body FROM unit_texts').all() as { body: string }[];
    return rows.map((row) => row.body);
  } finally {
    db.close();
  }
}

async function injectTextFault(
  app: ElectronApplication,
  mode: 'before' | 'after' | 'unknown' | 'none',
  choice: number,
) {
  await app.evaluate(
    (main, input) => {
      const electron = main as unknown as {
        ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> };
        dialog: { showMessageBoxSync: () => number };
      };
      const state = globalThis as unknown as {
        textFault?: {
          original: (...args: unknown[]) => unknown;
          writes: number;
          inspections: number;
          asks: number;
        };
      };
      const original =
        state.textFault?.original ?? electron.ipcMain._invokeHandlers.get('desktop:call');
      if (!original) throw new Error('desktop handler missing');
      const fault = { original, writes: 0, inspections: 0, asks: 0 };
      state.textFault = fault;
      electron.ipcMain._invokeHandlers.set('desktop:call', async (...args) => {
        if (args[2] === 'units.inspectTextSave') {
          fault.inspections += 1;
          if (input.mode === 'unknown') throw new Error('injected inspection failure');
        }
        if (args[2] !== 'units.updateText') return original(...args);
        fault.writes += 1;
        if (input.mode === 'before' && (input.choice !== 1 || fault.writes === 1))
          throw new Error('injected precommit failure');
        const result = await original(...args);
        if (input.mode === 'after' || input.mode === 'unknown')
          throw new Error('injected lost receipt');
        return result;
      });
      electron.dialog.showMessageBoxSync = () => {
        fault.asks += 1;
        return input.choice;
      };
    },
    { mode, choice },
  );
}

test('split unit survives close and reopen', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-split-unit-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  let app: ElectronApplication | undefined = await launch('split-unit');
  let again: ElectronApplication | undefined;
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const clip = await clipLayer(page, sessionId);
    const units = await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', {
      layerId: clip.layerId,
    });
    const ordered = [...units].sort(
      (left, right) =>
        (left.startMs ?? 0) - (right.startMs ?? 0) || left.id.localeCompare(right.id),
    );
    const one = ordered[0];
    const two = ordered[1];
    if (one === undefined || two === undefined) throw new Error('clip units missing');
    await desktopCall(page, sessionId, 'units.moveSharedBoundary', {
      leftId: one.id,
      rightId: two.id,
      time: 500,
      operationId: 'e2e-split-boundary',
    });
    await desktopCall(page, sessionId, 'units.moveEdge', {
      unitId: two.id,
      edge: 'end',
      time: 900,
      operationId: 'e2e-split-edge',
    });
    const made = await desktopCall<{ id: string }>(page, sessionId, 'units.create', {
      layerId: clip.layerId,
      startMs: 1000,
      endMs: 1400,
      text: 'split-me',
      operationId: 'e2e-split-create',
    });
    const split = await desktopCall<{ left: { id: string }; right: { id: string } }>(
      page,
      sessionId,
      'units.split',
      {
        unitId: made.id,
        time: 1200,
        operationId: 'e2e-split',
      },
    );
    expect(await desktopCall(page, sessionId, 'units.get', { id: made.id })).toBeNull();

    await app.close();
    app = undefined;
    again = await launch('split-unit-again');
    await stubFolderDialog(again, copy);
    const reopened = await again.firstWindow();
    await rememberChosenSession(again);
    await reopened.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(reopened.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const nextSession = await chosenSessionId(again);
    const left = await desktopCall<{ text: string; startMs: number; endMs: number }>(
      reopened,
      nextSession,
      'units.get',
      { id: split.left.id },
    );
    const right = await desktopCall<{ text: string; startMs: number; endMs: number }>(
      reopened,
      nextSession,
      'units.get',
      { id: split.right.id },
    );
    expect(left).toMatchObject({ text: 'split-me', startMs: 1000, endMs: 1200 });
    expect(right).toMatchObject({ text: '', startMs: 1200, endMs: 1400 });
    expect(await desktopCall(reopened, nextSession, 'units.get', { id: made.id })).toBeNull();
  } finally {
    await app?.close();
    await again?.close();
  }
});

function faultState(app: ElectronApplication) {
  return app.evaluate(() => {
    const fault = (
      globalThis as unknown as { textFault?: { writes: number; inspections: number; asks: number } }
    ).textFault;
    return { writes: fault?.writes, inspections: fault?.inspections, asks: fault?.asks };
  });
}

function manuscriptGeneration(folder: string): number {
  const db = new Database(join(folder, 'project.sqlite'), { readonly: true });
  try {
    return (
      db.prepare('SELECT SUM(generation) AS value FROM manuscripts').get() as { value: number }
    ).value;
  } finally {
    db.close();
  }
}

for (const entry of ['wave', 'text', 'wave-empty', 'text-empty', 'text-caret'] as const) {
  test(`split UI ${entry} uses the clicked interior time`, async () => {
    if (!flowReady(folder)) throw new Error('desktop flow folder missing');
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-split-ui-'));
    cpSync(folder, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
    const app = await launch(`split-ui-${entry}`, undefined, undefined);
    try {
      await stubFolderDialog(app, copy);
      const page = await app.firstWindow();
      await rememberChosenSession(app);
      await page.locator('main').getByRole('button', { name: openFolder }).click();
      await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
      const session = await chosenSessionId(app);
      const clip = await clipLayer(page, session);
      const before = await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId: clip.layerId });
      const target = before.find((unit) => unit.text === 'two');
      if (!target) throw new Error('two missing');
      if (entry.endsWith('empty')) await desktopCall(page, session, 'units.updateText', { unitId: target.id, text: '' });
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await waitForAudio(page);
      const wave = page.locator(`[data-wave-unit="${target.id}"]`).first();
      await expect(wave).toBeVisible();
      const box = await wave.boundingBox();
      if (!box) throw new Error('wave box missing');
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect.poll(() => transcriptionMedia(page).evaluate(el => (el as HTMLMediaElement).currentTime)).toBeCloseTo(0.4, 2);
      // Seeking to the start can precede React mounting the selected-region body.
      const selectedBody = wave.getByTestId('desktop-wave-body');
      await expect(selectedBody).toBeVisible();
      await selectedBody.click();
      await expect.poll(() => transcriptionMedia(page).evaluate(el => (el as HTMLMediaElement).currentTime)).toBeGreaterThan(0.5);
      if (entry.startsWith('wave')) {
        const nextBox = await wave.boundingBox();
        if (!nextBox) throw new Error('selected wave box missing');
        await page.mouse.click(nextBox.x + nextBox.width / 2, nextBox.y + nextBox.height / 2, { button: 'right' });
      } else {
        const card = page.locator(`.timeline-annotation[data-unit-id="${target.id}"]`).first();
        if (entry === 'text-caret') {
          await card.click();
          const editor = card.locator('.timeline-annotation-input');
          await editor.press('Home');
          await editor.press('ArrowRight');
          await expect.poll(() => editor.evaluate(el => (el as HTMLInputElement).selectionStart)).toBe(1);
        }
        await card.click({ button: 'right', position: { x: 5, y: 5 } });
      }
      await page.getByRole('menuitem', { name: /^(Split segment|拆分句段)$/ }).click();
      await expect.poll(() => desktopCall(page, session, 'units.get', { id: target.id })).toBeNull();
      const after = await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId: clip.layerId });
      const halves = after.filter(unit => unit.startMs !== null && unit.endMs !== null && unit.startMs >= 400 && unit.endMs <= 800)
        .sort((a, b) => (a.startMs ?? 0) - (b.startMs ?? 0));
      expect(halves).toHaveLength(2);
      const [left, right] = halves;
      if (!left || !right) throw new Error('split halves missing');
      expect(left.startMs).toBe(400);
      expect(left.endMs).toBe(right.startMs);
      expect(right.endMs).toBe(800);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(halves.map(unit => unit.text)).toEqual(entry.endsWith('empty') ? ['', ''] : ['two', '']);
    } finally { await app.close(); }
  });
}

test('drag create keeps native waveform regions aligned with text cards', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-create-align-'));
  cpSync(process.env.JIEYU_CREATE_ALIGN_SOURCE ?? folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('create-align', undefined, undefined);
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1600, height: 1000 });
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('link', { name: /^(Transcription|转写)$/ })).toBeVisible();
    const session = await chosenSessionId(app);
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await waitForAudio(page);
    await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
    const layerId = await page.locator('.desktop-tx-lane__track[data-layer-id]').first().getAttribute('data-layer-id');
    const duration = await transcriptionMedia(page).evaluate(el => (el as HTMLMediaElement).duration);
    const wave = page.getByTestId('desktop-waveform');
    const initialBox = await wave.boundingBox();
    if (!initialBox) throw new Error('wave missing before focus');
    await page.mouse.click(initialBox.x + initialBox.width * 0.45, initialBox.y + initialBox.height / 2);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const largestGap = (units: ListedUnit[], lower: number, upper: number) => {
      let cursor = lower;
      const gaps: Array<readonly [number, number]> = [];
      for (const unit of units.filter(u => u.startMs !== null && u.endMs !== null).sort((a,b) => a.startMs! - b.startMs!)) {
        const left = unit.startMs! / 1000, right = unit.endMs! / 1000;
        if (right <= cursor || left >= upper) continue;
        if (left > cursor) gaps.push([cursor, left]);
        cursor = Math.max(cursor, right);
      }
      if (cursor < upper) gaps.push([cursor, upper]);
      const gap = gaps.sort((a,b) => (b[1]-b[0]) - (a[1]-a[0]))[0];
      if (!gap) throw new Error('no visible gap');
      return gap;
    };
    for (const [from, to] of [[0.5, 0.65], [0.75, 0.9], [0.3, 0.4], [0.2, 0.25]] as const) {
      if (from === 0.3) {
        await openWaveformZoom(page);
        const slider = page.locator('.desktop-tx-zoom-slider');
        const sliderBox = await slider.boundingBox();
        if (!sliderBox) throw new Error('slider missing');
        await slider.click({ position: { x: sliderBox.width * 0.6, y: sliderBox.height / 2 } });
        const host = await wave.boundingBox();
        if (!host) throw new Error('wave missing before scroll');
        await page.mouse.move(host.x + host.width / 2, host.y + host.height / 2);
        await page.mouse.wheel(-2000, 0);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      }
      let start = duration * from, end = duration * to;
      const box = await wave.boundingBox();
      if (!box) throw new Error('wave missing');
      const trackBox = await page.locator('.desktop-tx-lane__track[data-layer-id]').first().boundingBox();
      if (!trackBox) throw new Error('track missing');
      const listed = () => desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId });
      const before = await listed();
      const priorIds = new Set(before.map(u => u.id));
      if (from === 0.3) {
        const ratio = trackBox.width / duration;
        const visibleStart = Math.max(0, (box.x - trackBox.x) / ratio);
        const visibleEnd = Math.min(duration, (box.x + box.width - trackBox.x) / ratio);
        const gap = largestGap(before, visibleStart, visibleEnd);
        start = gap[0] + (gap[1]-gap[0]) * 0.2;
        end = gap[0] + (gap[1]-gap[0]) * 0.8;
      }
      if (from === 0.2) {
        // Reproduce a native scroll before React receives its next animation-frame snapshot.
        const gap = largestGap(before, 0, duration);
        const expected = await wave.locator('[part="scroll"]').evaluate((scroll, { duration, gap }) => {
          const wrapper = scroll.querySelector('[part="wrapper"]') as HTMLElement;
          const host = scroll.getRootNode() as ShadowRoot;
          const target = host.host as HTMLElement;
          const rect = target.getBoundingClientRect();
          const scale = wrapper.scrollWidth / duration;
          scroll.scrollLeft = ((gap[0] + gap[1]) / 2) * scale - rect.width / 2;
          scroll.dispatchEvent(new Event('scroll'));
          const lower = Math.max(gap[0], (scroll.scrollLeft + rect.width * 0.1) / scale);
          const upper = Math.min(gap[1], (scroll.scrollLeft + rect.width * 0.9) / scale);
          const x1 = rect.left + (lower + (upper - lower) * 0.2) * scale - scroll.scrollLeft;
          const x2 = rect.left + (lower + (upper - lower) * 0.8) * scale - scroll.scrollLeft;
          const emit = (type: string, x: number, element: EventTarget) => element.dispatchEvent(new PointerEvent(type, {
            bubbles: true, composed: true, cancelable: true, button: 0, buttons: type === 'pointerup' ? 0 : 1,
            pointerId: 1, pointerType: 'mouse', clientX: x, clientY: rect.top + rect.height / 2, altKey: true,
          }));
          const expected = { start: (scroll.scrollLeft + x1 - rect.left) / scale, end: (scroll.scrollLeft + x2 - rect.left) / scale };
          emit('pointerdown', x1, target);
          emit('pointermove', x2, window);
          emit('pointerup', x2, window);
          return expected;
        }, { duration, gap });
        start = expected.start;
        end = expected.end;
      } else {
        await page.mouse.move(trackBox.x + trackBox.width * start / duration, box.y + box.height / 2);
        await page.keyboard.down('Alt');
        await page.mouse.down();
        await page.mouse.move(trackBox.x + trackBox.width * end / duration, box.y + box.height / 2, { steps: 10 });
        await page.mouse.up();
        await page.keyboard.up('Alt');
      }
      await expect.poll(async () => (await listed()).filter(u => !priorIds.has(u.id)).length).toBe(1);
      const made = (await listed()).find(u => !priorIds.has(u.id))!;
      // Electron 44.11.5 on Linux CI recorded this drag's start 49ms and 66ms off.
      const toleranceMs = Math.max(100, 2000 * duration / trackBox.width);
      expect(Math.abs((made.startMs ?? 0) - start * 1000)).toBeLessThan(toleranceMs);
      expect(Math.abs((made.endMs ?? 0) - end * 1000)).toBeLessThan(toleranceMs);
      const native = wave.locator(`[part~="region"][part~="${made.id}"]`);
      await expect(native).toBeVisible();
      const card = page.locator(`.timeline-annotation[data-unit-id="${made.id}"]`).first();
      await expect(card).toBeVisible();
      await expect.poll(async () => {
        const a = await native.boundingBox();
        const b = await card.boundingBox();
        return a && b ? Math.max(Math.abs(a.x - b.x), Math.abs(a.width - b.width)) : 999;
      }).toBeLessThan(3);
    }
  } finally {
    await app.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

test('switching to spectrogram or split keeps zoom and wheel scrolling', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder missing');
  const app = await launch('mode-scroll', undefined, undefined);
  try {
    await stubFolderDialog(app, folder);
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1600, height: 1000 });
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await waitForAudio(page);
    await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
    const wave = page.getByTestId('desktop-waveform');
    await openWaveformZoom(page);
    const slider = page.locator('.desktop-tx-zoom-slider');
    const sliderBox = await slider.boundingBox();
    if (!sliderBox) throw new Error('slider missing');
    await slider.click({ position: { x: sliderBox.width * 0.95, y: sliderBox.height / 2 } });
    const width = () => wave.locator('[part="wrapper"]').evaluate(el => el.scrollWidth);
    await expect.poll(width).toBeGreaterThan(2000);
    const zoomedWidth = await width();
    for (const mode of [/^(语谱|Spectrogram)$/, /^(分屏|Split view)$/]) {
      await page.getByTestId('desktop-view').locator('summary').click();
      await page.getByRole('menuitemradio', { name: mode }).click();
      await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
      await expect.poll(width).toBeGreaterThan(zoomedWidth - 10);
      const scroll = wave.locator('[part="scroll"]');
      const before = await scroll.evaluate(el => el.scrollLeft);
      const spec = page.locator('.desktop-tx-spectrogram');
      const box = await spec.boundingBox();
      if (!box) throw new Error('spectrogram missing');
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(before > 50 ? -200 : 200, 0);
      await expect.poll(() => scroll.evaluate(el => el.scrollLeft)).not.toBe(before);
      await page.getByTestId('desktop-view').locator('summary').click();
      await page.getByRole('menuitemradio', { name: /^(波形|Waveform)$/ }).click();
      await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
    }
  } finally { await app.close(); }
});

test('left zoom controls preserve waveform clicks and fit all', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder missing');
  const app = await launch('zoom-hit-area', undefined, undefined);
  try {
    await stubFolderDialog(app, folder);
    const page = await app.firstWindow();
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await waitForAudio(page);
    await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
    const wave = page.getByTestId('desktop-waveform');
    const box = await wave.boundingBox();
    if (!box) throw new Error('wave missing');
    const x = box.x + box.width * 0.35, y = box.y + box.height - 60;
    await page.mouse.move(x, y);
    await expect(page.getByTestId('desktop-wave-zoom')).not.toHaveAttribute('open', '');
    await page.mouse.click(x, y);
    const card = page.locator('.timeline-annotation', { hasText: 'two' });
    await expect(card).toHaveClass(/timeline-annotation-selected/, { timeout: 3000 });
    await expect.poll(() => transcriptionMedia(page).evaluate(el => (el as HTMLMediaElement).currentTime)).toBeCloseTo(0.4, 2);
    await openWaveformZoom(page);
    const slider = page.locator('.desktop-tx-zoom-slider');
    const sliderBox = await slider.boundingBox();
    if (!sliderBox) throw new Error('zoom slider missing');
    await page.mouse.move(sliderBox.x + sliderBox.width * 0.6, sliderBox.y + sliderBox.height / 2);
    await slider.click({ position: { x: sliderBox.width * 0.6, y: sliderBox.height / 2 } });
    await expect(page.locator('.desktop-tx-zoom-pct')).not.toHaveText('100%');
    await openWaveformZoom(page);
    await page.getByRole('button', { name: /^(适应全部|Fit all)$/ }).click();
    await expect(page.locator('.desktop-tx-zoom-pct')).toHaveText('100%');
    await page.getByRole('button', { name: /^(Fit selection|适应选区)$/ }).click();
    await expect(page.locator('.desktop-tx-zoom-pct')).not.toHaveText('100%');
    await slider.press('Escape');
    await expect(page.getByTestId('desktop-wave-zoom')).not.toHaveAttribute('open', '');
    await expect(page.getByTestId('desktop-wave-zoom').locator('summary')).toBeFocused();
    await page.getByTestId('desktop-wave-zoom').locator('summary').click();
    await capturePanelThemes(page.locator('.desktop-tx-wave-zoom-options'), 'wave-zoom-popover');
    await page.screenshot({ path: test.info().outputPath('left-zoom-expanded.png') });
    await page.getByTestId('desktop-wave-zoom').locator('summary').click();
    const gain = page.getByTestId('desktop-wave-gain');
    await gain.locator('summary').click();
    await capturePanelThemes(gain.locator('.desktop-tx-wave-gain'), 'wave-gain-popover');
    await gain.getByRole('slider').press('Escape');
    await expect(gain.locator('summary')).toBeFocused();
    await page.locator('.desktop-tx-header-fold').click();
    await page.getByTestId('desktop-wave-zoom').locator('summary').click();
    await expect(slider).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('left-zoom-folded.png') });
    await page.setViewportSize({ width: 1000, height: 760 });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await expect(slider).toBeVisible();
    const zoomBox = await page.locator('.desktop-tx-wave-zoom-options').boundingBox();
    expect(zoomBox).not.toBeNull();
    expect(zoomBox!.x).toBeGreaterThanOrEqual(0);
    expect(zoomBox!.x + zoomBox!.width).toBeLessThanOrEqual(1000);
    await page.screenshot({ path: test.info().outputPath('left-zoom-narrow-dark.png') });
  } finally { await app.close(); }
});

test('panel audit opens text draft leave and conflict in the transcription workspace', async () => {
  test.skip(process.env.JIEYU_PANEL_THEME_AUDIT !== '1', 'Visual audit only');
  await run1b4Window('draft-panel-audit', async ({ app, page, session, layerId }) => {
    const unit = await desktopCall<{ id: string }>(page, session, 'units.create', {
      layerId, startMs: 1000, endMs: 1200, text: 'Audit original',
    });
    await open1b4(page);
    const card = page.locator(`.timeline-annotation[data-unit-id="${unit.id}"]`).first();
    await card.click();
    await card.click();
    await injectTextFault(app, 'before', 0);
    await card.locator('.timeline-annotation-input').fill('Draft audit text');
    await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
    const leave = page.getByRole('dialog', { name: /^(This text is not saved yet|正文还没保存)$/ });
    await capturePanelThemes(leave, 'text-draft-leave');
    await leave.getByRole('button', { name: /^(Discard this edit|放弃这段修改)$/ }).click();
    await expect(leave).toHaveCount(0);

    await injectTextFault(app, 'none', 0);
    await app.evaluate((main, unitId) => {
      const electron = main as unknown as {
        ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> };
      };
      const handlers = electron.ipcMain._invokeHandlers;
      const original = handlers.get('desktop:call');
      if (!original) throw new Error('desktop handler missing');
      handlers.set('desktop:call', (...args) => {
        if (args[2] === 'units.readTextDraft' && (args[3] as { unitId?: string })?.unitId === unitId) {
          return { unitId, rawInput: 'Draft audit text', baseBody: 'Earlier saved text', matchesCurrent: false };
        }
        return original(...args);
      });
    }, unit.id);
    await open1b4(page);
    const conflict = page.getByRole('dialog', { name: /^(Unsaved draft|未保存草稿)$/ });
    await card.click();
    await expect(conflict).toBeVisible();
    await capturePanelThemes(conflict, 'text-draft-conflict');
    await conflict.getByRole('button', { name: /^(Discard draft|舍弃草稿)$/ }).click();
    await expect(conflict).toHaveCount(0);
    await page.getByRole('link', { name: /^(Corpus|语料库)$/ }).click();
    const query = page.locator('.desktop-project-read-query');
    const text = query.getByRole('textbox', { name: 'Query text' });
    await text.fill('Audit original');
    await query.getByRole('button', { name: 'Search corpus' }).click();
    await expect(query.getByRole('button', { name: /Audit original/ })).toBeVisible();
    await capturePanelThemes(query, 'corpus-query');
  });
});

test('clearing inline text saves an empty body without blocking a segment change', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-clear-text-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  let app: ElectronApplication | undefined = await launch('clear-text', undefined, undefined);
  try {
    await stubFolderDialog(app, copy);
    let page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const session = await chosenSessionId(app);
    const clip = await clipLayer(page, session);
    const units = await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId: clip.layerId });
    const target = units.find(u => u.text === 'two');
    if (!target) throw new Error('target missing');
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    const card = page.locator(`.timeline-annotation[data-unit-id="${target.id}"]`).first();
    await card.click();
    await card.click();
    const editor = card.locator('.timeline-annotation-input');
    await editor.fill('new content');
    await editor.fill('');
    await page.locator('.timeline-annotation', { hasText: 'one' }).first().click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect.poll(async () => (await desktopCall<ListedUnit>(page, session, 'units.get', { id: target.id })).text).toBe('');
    await app.close();
    app = await launch('clear-text-reopen', undefined, undefined);
    await stubFolderDialog(app, copy);
    page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const nextSession = await chosenSessionId(app);
    expect((await desktopCall<ListedUnit>(page, nextSession, 'units.get', { id: target.id })).text).toBe('');
  } finally {
    await app?.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

test('merge unit keeps both texts and command m does not minimize', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-merge-unit-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('merge-unit');
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const clip = await clipLayer(page, sessionId);
    const left = await desktopCall<{ id: string }>(page, sessionId, 'units.create', {
      layerId: clip.layerId,
      startMs: 1000,
      endMs: 1200,
      text: '甲',
      operationId: 'e2e-merge-left',
    });
    const right = await desktopCall<{ id: string }>(page, sessionId, 'units.create', {
      layerId: clip.layerId,
      startMs: 1400,
      endMs: 1800,
      text: '乙',
      operationId: 'e2e-merge-right',
    });
    const merged = await desktopCall<{ id: string; text: string }>(page, sessionId, 'units.merge', {
      keepId: left.id,
      removeId: right.id,
      separator: ' ',
      operationId: 'e2e-merge',
    });
    expect(merged.text).toBe('甲 乙');
    await page.keyboard.press('Meta+m');
    const win = await app.browserWindow(page);
    expect(await win.evaluate((browserWindow) => browserWindow.isMinimized())).toBe(false);
  } finally {
    await app.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

async function run1b4Window(name: string, run: (ctx: { app: ElectronApplication; page: Page; session: string; layerId: string }) => Promise<void>, extraArgs: string[] = [], locale: 'en-US' | 'zh-CN' = 'en-US') {
  if (!flowReady(folder)) throw new Error('desktop flow fixture missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-1b4-runtime-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  let app = await launch(name, undefined, undefined, extraArgs, locale);
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1600, height: 1000 });
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const session = await chosenSessionId(app);
    const { layerId } = await clipLayer(page, session);
    await run({ app, page, session, layerId });
    const before = await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId });
    const manuscripts = await desktopCall<{ id: string }[]>(page, session, 'manuscripts.list', {});
    if (!manuscripts[0]) throw new Error('manuscript missing');
    const layers = await desktopCall<{ id: string; modality: string }[]>(page, session, 'layers.list', { manuscriptId: manuscripts[0].id });
    const notes = await desktopCall(page, session, 'notes.list', { manuscriptId: manuscripts[0].id });
    const allTextLayers = await Promise.all(layers.map(layer => desktopCall(page, session, 'units.list', { layerId: layer.id })));
    const audioLayers = layers.filter(layer => layer.modality === 'audio');
    const recordings = await Promise.all(audioLayers.map(layer => desktopCall(page, session, 'recordings.list', { layerId: layer.id })));
    await app.close();
    app = await launch(`${name}-reopen`, undefined, undefined, [], locale);
    await stubFolderDialog(app, copy);
    const reopened = await app.firstWindow();
    await rememberChosenSession(app);
    await reopened.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(reopened.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const nextSession = await chosenSessionId(app);
    expect(await desktopCall(reopened, nextSession, 'units.list', { layerId })).toEqual(before);
    expect(await desktopCall(reopened, nextSession, 'notes.list', { manuscriptId: manuscripts[0].id })).toEqual(notes);
    expect(await Promise.all(layers.map(layer => desktopCall(reopened, nextSession, 'units.list', { layerId: layer.id })))).toEqual(allTextLayers);
    expect(await Promise.all(audioLayers.map(layer => desktopCall(reopened, nextSession, 'recordings.list', { layerId: layer.id })))).toEqual(recordings);
  } finally {
    // A failed assertion can leave a live recording; discard only this isolated test window.
    await app.evaluate((main) => {
      const host = main as unknown as {BrowserWindow: {getAllWindows: () => {destroy: () => void}[]}};
      for (const window of host.BrowserWindow.getAllWindows()) window.destroy();
    }).catch(() => {});
    await app.close();
    rmSync(copy, { recursive: true, force: true });
  }
}

async function open1b4(page: Page) {
  await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
  await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
  await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
}

async function offer1b4(page: Page, layerId: string, unitId: string) {
  const card = page.locator(`.desktop-tx-lane__track[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${unitId}"]`);
  await card.click();
  await card.click({ button: 'right' });
  await page.getByRole('menuitem', { name: /向后合并|Merge with the next/ }).click();
  const dialog = page.getByRole('dialog', { name: /合并下一段|Merge with the next segment/ });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function finish1b4(page: Page, session: string, layerId: string) {
  const prior = new Set((await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId })).map(u => u.id));
  await page.getByRole('dialog').locator('button.panel-button--primary').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  let made: ListedUnit | undefined;
  await expect.poll(async () => {
    made = (await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId })).find(u => !prior.has(u.id));
    return made?.id;
  }).toBeTruthy();
  if (!made) throw new Error('merged unit missing');
  return made;
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`transcription complete batch flow: merge certainty notes undo redo reopen ${locale}`, async () => {
    await run1b4Window('batch-metadata', async ({ app, page, session, layerId }) => {
      // The accepted compact-card rules hide notes below 160px; keep this badge interaction wide.
      await page.setViewportSize({ width: 2240, height: 1000 });
      const ids: string[] = [];
      for (let index = 0; index < 3; index++) ids.push((await desktopCall<{ id: string }>(page, session, 'units.create', { layerId, startMs: 1000 + index * 300, endMs: 1200 + index * 300, text: ['ka', 'la', 'ma'][index] })).id);
      const tail = await desktopCall<{ id: string }>(page, session, 'units.create', { layerId, startMs: 1900, endMs: 1950, text: 'unselected tail' });
      const manuscript = (await desktopCall<{ id: string; title: Record<string, string> }[]>(page, session, 'manuscripts.list', {})).find(row => row.title.und === 'Clip')!;
      const translation = await desktopCall<{ id: string }>(page, session, 'layers.create', { manuscriptId: manuscript.id, key: 'metadata-translation', name: { und: 'Translation' }, tierType: 'symbolic-association', contentType: 'translation', hosts: [{ hostLayerId: layerId }] });
      await open1b4(page);
      await useDesignScale(page);
      await waitForAudio(page);
      const card = (id: string, layer = layerId) => page.locator(`[data-layer-id="${layer}"] .timeline-annotation[data-unit-id="${id}"]`).first();
      const selected = ids.map(id => card(id));
      await selected[0]!.click();
      await selected[2]!.click({ modifiers: ['Shift'] });
      for (const row of selected) await expect(row).toHaveClass(/timeline-annotation-selected/);
      await selected[1]!.click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Certainty|确信程度)$/ }).hover();
      await page.screenshot({ path: test.info().outputPath('certainty-submenu.png') });
      await page.getByRole('menuitemradio', { name: /^Certain|^确定/ }).click();
      await page.screenshot({ path: test.info().outputPath('certainty-after-click.png') });
      for (const row of selected) await expect(row.locator('.timeline-annotation-self-certainty--certain')).toHaveCount(1);
      await expect(card(ids[0]!, translation.id).locator('.timeline-annotation-self-certainty')).toHaveCount(0);
      await page.keyboard.press('Meta+z');
      for (const row of selected) await expect(row.locator('.timeline-annotation-self-certainty')).toHaveCount(0);
      await page.keyboard.press('Meta+Shift+z');
      for (const row of selected) await expect(row.locator('.timeline-annotation-self-certainty--certain')).toHaveCount(1);
      await selected[0]!.click();
      await selected[0]!.click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Certainty|确信程度)$/ }).hover();
      await page.getByRole('menuitemradio', { name: /^Uncertain|^不确定/ }).click();
      await selected[2]!.click({ modifiers: ['Shift'] });
      await selected[1]!.click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Certainty|确信程度)$/ }).hover();
      await expect(page.getByRole('menuitem', { name: /^(Mixed values|值不一致)$/ })).toBeDisabled();
      await page.keyboard.press('Escape');
      await page.keyboard.press('Meta+z');
      for (const row of selected) await expect(row.locator('.timeline-annotation-self-certainty--certain')).toHaveCount(1);
      await selected[1]!.click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Add note|添加备注)$/ }).click();
      let dialog = page.getByRole('dialog');
      await capturePanelThemes(dialog, 'batch-note-edit');
      await dialog.getByRole('textbox', { name: /Content|内容/ }).fill('cancelled note');
      await dialog.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
      expect(await desktopCall(page, session, 'notes.list', { manuscriptId: manuscript.id })).toEqual([]);
      await selected[1]!.click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Add note|添加备注)$/ }).click();
      dialog = page.getByRole('dialog');
      await expect(dialog).toHaveCSS('scale', 'none');
      expect(await dialog.evaluate(node => ({ width: node.getBoundingClientRect().width, radius: getComputedStyle(node).borderRadius, header: getComputedStyle(node.querySelector('.desktop-tx-notes__header')!).padding, body: getComputedStyle(node.querySelector('.desktop-tx-notes__body')!).padding }))).toEqual({ width: 480, radius: '8px', header: '16px 16px 0px', body: '16px 16px 12px' });
      await app.evaluate(main => {
        const host = main as unknown as { ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> } };
        const original = host.ipcMain._invokeHandlers.get('desktop:call');
        if (!original) throw new Error('desktop handler missing');
        (globalThis as unknown as { restoreNoteWrites: () => void }).restoreNoteWrites = () => host.ipcMain._invokeHandlers.set('desktop:call', original);
        host.ipcMain._invokeHandlers.set('desktop:call', async (...args) => {
          if (args[2] === 'notes.editUnits') throw new Error('injected note write failure');
          return original(...args);
        });
      });
      await dialog.getByRole('textbox', { name: /Content|内容/ }).fill('check ending');
      await dialog.getByRole('button', { name: /^(Add notes|确认添加)$/ }).click();
      await expect(dialog.getByRole('alert')).toContainText(/Save failed|保存失败/);
      await expect(dialog.getByRole('textbox', { name: /Content|内容/ })).toHaveValue('check ending');
      expect(await desktopCall(page, session, 'notes.list', { manuscriptId: manuscript.id })).toEqual([]);
      await page.screenshot({ path: test.info().outputPath('notes-failed-input-retained.png') });
      await app.evaluate(() => (globalThis as unknown as { restoreNoteWrites: () => void }).restoreNoteWrites());
      await dialog.getByRole('button', { name: /^(Add notes|确认添加)$/ }).click();
      await expect.poll(async () => (await desktopCall<unknown[]>(page, session, 'notes.list', { manuscriptId: manuscript.id })).length).toBe(3);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      for (const row of selected) await expect(row.locator('.timeline-annotation-note-icon')).toHaveCount(1);
      const originalNotes = await desktopCall<{ id: string; unitTextId: string }[]>(page, session, 'notes.list', { manuscriptId: manuscript.id });
      expect(new Set(originalNotes.map(note => note.id)).size).toBe(3);
      const readNotes = () => desktopCall(page, session, 'notes.list', { manuscriptId: manuscript.id });
      await page.keyboard.press('Meta+z');
      await expect.poll(readNotes).toEqual([]);
      for (const row of selected) await expect(row.locator('.timeline-annotation-note-icon')).toHaveCount(0);
      await page.keyboard.press('Meta+Shift+z');
      await expect.poll(readNotes).toEqual(originalNotes);
      for (const row of selected) await expect(row.locator('.timeline-annotation-note-icon')).toHaveCount(1);
      const firstBox = await selected[0]!.boundingBox();
      const waveBox = await page.getByTestId('desktop-waveform').boundingBox();
      if (!firstBox || !waveBox) throw new Error('wave geometry missing');
      await page.mouse.click(firstBox.x + firstBox.width / 2, waveBox.y + waveBox.height / 2);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await card(ids[0]!, translation.id).click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Certainty|确信程度)$/ }).hover();
      await page.getByRole('menuitemradio', { name: /^Uncertain|^不确定/ }).click();
      await expect(card(ids[0]!, translation.id).locator('.timeline-annotation-self-certainty--uncertain')).toHaveCount(1);
      await expect(selected[0]!.locator('.timeline-annotation-self-certainty--certain')).toHaveCount(1);
      await card(ids[0]!, translation.id).click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Certainty|确信程度)$/ }).hover();
      await page.getByRole('menuitem', { name: /^(Clear certainty|清除确信)$/ }).click();
      await expect(card(ids[0]!, translation.id).locator('.timeline-annotation-self-certainty')).toHaveCount(0);
      await page.keyboard.press('Meta+z');
      await expect(card(ids[0]!, translation.id).locator('.timeline-annotation-self-certainty--uncertain')).toHaveCount(1);
      await card(ids[0]!, translation.id).click();
      await card(ids[0]!, translation.id).click();
      await card(ids[0]!, translation.id).locator('.timeline-annotation-input').fill('meaning');
      await page.mouse.click(firstBox.x + firstBox.width / 2, waveBox.y + waveBox.height / 2);
      await expect.poll(async () => (await desktopCall<{ id: string; text: string; selfCertainty: string | null }[]>(page, session, 'units.list', { layerId: translation.id })).find(unit => unit.id === ids[0])).toMatchObject({ text: 'meaning', selfCertainty: 'uncertain' });
      await page.keyboard.press('Escape');
      await expect(card(ids[0]!, translation.id).locator('.timeline-annotation-input')).toHaveCount(0);
      await expect(card(ids[0]!, translation.id).locator('.timeline-annotation-self-certainty--uncertain')).toHaveCount(1);
      await page.keyboard.press('Meta+z');
      await expect(card(ids[0]!, translation.id).locator('.timeline-annotation-self-certainty--uncertain')).toHaveCount(1);
      await card(ids[0]!, translation.id).click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Add note|添加备注)$/ }).click();
      await page.getByRole('dialog').getByRole('textbox', { name: /Content|内容/ }).fill('translation note');
      await page.getByRole('dialog').getByRole('button', { name: /^(Save note|保存备注)$/ }).click();
      await expect(page.getByRole('dialog').getByText('translation note', { exact: true })).toBeVisible();
      await expect(page.getByRole('dialog').locator('.desktop-tx-notes__footer')).toHaveCount(0);
      await expect(page.getByRole('dialog').locator('time')).toContainText(/Created|创建于/);
      await page.getByRole('dialog').getByRole('button', { name: /^(Note actions|备注操作)$/ }).focus();
      await page.keyboard.press('ArrowDown');
      await expect(page.getByRole('menuitem', { name: /^(Edit note|编辑备注)$/ })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
      await expect(page.getByRole('dialog')).toBeVisible();
      await expect(page.getByRole('dialog').getByRole('button', { name: /^(Note actions|备注操作)$/ })).toBeFocused();

      await page.getByRole('dialog').getByRole('button', { name: /^(Note actions|备注操作)$/ }).click();
      expect(await page.getByRole('menu').evaluate(node => ({ width: node.getBoundingClientRect().width, padding: getComputedStyle(node).padding, radius: getComputedStyle(node).borderRadius })))
        .toEqual({ width: 184, padding: '4px', radius: '8px' });
      await page.screenshot({ path: test.info().outputPath('notes-actions-menu.png') });
      await page.getByRole('menuitem', { name: /^(Edit note|编辑备注)$/ }).click();
      await page.getByRole('dialog').getByRole('textbox', { name: /Content|内容/ }).fill('edited translation note');
      await page.getByRole('dialog').getByRole('button', { name: /^(Close|关闭)$/ }).click();
      await expect(page.getByRole('dialog').getByRole('alert')).toContainText(/unsaved|尚未保存/);
      await expect(page.getByRole('dialog').getByRole('textbox')).toHaveValue('edited translation note');
      await page.getByRole('dialog').getByRole('button', { name: /^(Save note|保存备注)$/ }).click();
      await expect(page.getByRole('dialog').getByText('edited translation note', { exact: true })).toBeVisible();
      await expect(page.getByRole('dialog').locator('time')).toContainText(/Updated|更新于/);
      await page.getByRole('dialog').getByRole('button', { name: /^(Note actions|备注操作)$/ }).click();
      await page.getByRole('menuitem', { name: /^(Delete|删除)$/ }).click();
      await expect(page.getByRole('dialog').getByText('edited translation note', { exact: true })).toHaveCount(0);
      await expect(page.getByRole('dialog').getByRole('button', { name: /^(Add note|添加备注)$/ })).toBeFocused();
      await page.getByRole('dialog').getByRole('button', { name: /^(Close|关闭)$/ }).click();
      await page.keyboard.press('Meta+z');
      await expect.poll(async () => (await desktopCall<{ content: Record<string, string> }[]>(page, session, 'notes.list', { unitId: ids[0] })).some(note => Object.values(note.content).includes('edited translation note'))).toBe(true);
      await expect(card(ids[0]!, translation.id).locator('.timeline-annotation-note-icon')).toHaveCount(1);
      const noteBadge = card(ids[0]!, translation.id).locator('.timeline-annotation-note-icon');
      expect(await noteBadge.evaluate(node => ({ width: node.getBoundingClientRect().width, height: node.getBoundingClientRect().height }))).toEqual({ width: 24, height: 24 });
      expect(await noteBadge.evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
      await noteBadge.hover();
      expect(await noteBadge.evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
      await noteBadge.click();
      await expect(page.getByRole('dialog').getByText('edited translation note', { exact: true })).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCSS('scale', 'none');
      expect(await page.getByRole('dialog').evaluate(node => ({ width: node.getBoundingClientRect().width, radius: getComputedStyle(node).borderRadius }))).toEqual({ width: 480, radius: '8px' });
      const noteTime = page.getByRole('dialog').locator('time');
      await noteTime.focus();
      await expect(page.locator('.desktop-tx-notes-time-tip')).toContainText(/Created|创建于/);
      await expect(page.locator('.desktop-tx-notes-time-tip')).toContainText(/Updated|更新于/);
      await page.getByRole('dialog').getByRole('button', { name: /^(Note actions|备注操作)$/ }).focus();
      await expect(page.locator('.desktop-tx-notes-time-tip')).toHaveCount(0);
      await page.screenshot({ path: test.info().outputPath('notes-list.png') });
      await page.getByRole('dialog').getByRole('button', { name: /^(Close|关闭)$/ }).click();
      await page.screenshot({ path: test.info().outputPath('certainty-notes-layers.png') });
      await page.mouse.click(firstBox.x + firstBox.width / 2, waveBox.y + waveBox.height / 2, { button: 'right' });
      await page.getByTestId('desktop-wave-menu').getByRole('menuitem', { name: /^(Add note|添加备注)$/ }).click();
      await page.getByRole('dialog').getByRole('textbox', { name: /Content|内容/ }).fill('whole segment note');
      await page.getByRole('dialog').getByRole('button', { name: /^(Save note|保存备注)$/ }).click();
      await expect(page.getByRole('dialog').getByText('whole segment note', { exact: true })).toBeVisible();
      expect((await desktopCall<{ anchorKind: string; view: string; content: Record<string, string> }[]>(page, session, 'notes.list', { unitId: ids[0] })).find(note => Object.values(note.content).includes('whole segment note'))).toMatchObject({ anchorKind: 'unit', view: 'waveform' });
      await page.getByRole('dialog').getByRole('button', { name: /^(Close|关闭)$/ }).click();
      const waveNote = page.locator(`[data-wave-unit="${ids[0]}"] .desktop-tx-wave-note`);
      await expect(waveNote).toBeVisible();
      expect(await waveNote.getAttribute('title')).toMatch(/1/);
      await page.mouse.move(2, 2);
      const restingColor = await waveNote.locator('svg').evaluate(node => getComputedStyle(node).color);
      await waveNote.hover();
      await expect.poll(() => waveNote.locator('svg').evaluate(node => getComputedStyle(node).color)).not.toBe(restingColor);
      expect(await waveNote.evaluate(node => getComputedStyle(node).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
      await page.screenshot({ path: test.info().outputPath('waveform-note-hover.png') });
      await waveNote.click();
      await expect(page.getByRole('dialog').getByText('whole segment note', { exact: true })).toBeVisible();
      await expect(page.getByRole('dialog').getByText('edited translation note', { exact: true })).toHaveCount(0);
      await page.getByRole('dialog').getByRole('button', { name: /^(Close|关闭)$/ }).click();
      await waveNote.focus();
      await page.keyboard.press('Enter');
      await expect(page.getByRole('dialog').getByText('whole segment note', { exact: true })).toBeVisible();
      await page.getByRole('dialog').getByRole('button', { name: /^(Close|关闭)$/ }).click();
      await page.keyboard.press('Meta+z');
      await expect(waveNote).toHaveCount(0);
      await page.keyboard.press('Meta+Shift+z');
      await expect(waveNote).toBeVisible();
      await selected[2]!.click();
      await selected[0]!.click({ modifiers: ['Shift'] });
      await selected[1]!.click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Merge 3 segments|合并 3 个句段)/ }).click();
      await expect(page.getByRole('dialog')).toContainText(/Merge 3 selected|合并所选 3/);
      await page.getByRole('dialog').getByRole('button', { name: /^(Cancel|取消)$/ }).click();
      expect((await desktopCall<{ id: string }[]>(page, session, 'units.list', { layerId })).filter(unit => ids.includes(unit.id))).toHaveLength(3);
      await page.keyboard.press('Meta+m');
      await expect(page.getByRole('dialog')).toHaveCSS('scale', 'none');
      expect(await page.getByRole('dialog').evaluate(node => ({ width: node.getBoundingClientRect().width, radius: getComputedStyle(node).borderRadius, header: getComputedStyle(node.querySelector('.desktop-tx-merge__header')!).padding, body: getComputedStyle(node.querySelector('.desktop-tx-merge__body')!).padding }))).toEqual({ width: 560, radius: '0px', header: '24px 24px 0px', body: '16px 24px 24px' });
      const mergeDialog = page.getByRole('dialog');
      await expect(mergeDialog.getByRole('button', { name: /^(Cancel|取消)$/ })).toBeFocused();
      await capturePanelThemes(mergeDialog, 'merge-multiple');
      await page.screenshot({ path: test.info().outputPath('merge-three-confirm.png') });
      const merged = await finish1b4(page, session, layerId);
      await expect(card(merged.id)).toContainText('ka la ma');
      await expect(card(tail.id)).toContainText('unselected tail');
      await expect(card(merged.id).locator('.timeline-annotation-self-certainty--certain')).toHaveCount(1);
      await expect(card(merged.id, translation.id).locator('.timeline-annotation-self-certainty')).toHaveCount(0);
      const mergedNotes = await desktopCall<{ id: string }[]>(page, session, 'notes.list', { manuscriptId: manuscript.id });
      expect(mergedNotes).toHaveLength(5);
      await page.keyboard.press('Meta+z');
      for (const id of ids) await expect(card(id)).toBeVisible();
      await page.keyboard.press('Meta+Shift+z');
      await expect(card(merged.id)).toContainText('ka la ma');
      expect(await desktopCall(page, session, 'notes.list', { manuscriptId: manuscript.id })).toEqual(mergedNotes);
    }, [], locale);
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`transcription batch merge draft preview cancel confirm undo redo reopen ${locale}`, async () => {
    await run1b4Window('batch-draft', async ({ page, session, layerId }) => {
      const ids: string[] = [];
      for (let index = 0; index < 3; index++) ids.push((await desktopCall<{ id: string }>(page, session, 'units.create', { layerId, startMs: 1000 + index * 300, endMs: 1200 + index * 300, text: ['ka', 'la', 'ma'][index] })).id);
      await desktopCall(page, session, 'units.putTextDraft', { unitId: ids[1], rawInput: 'la-draft' });
      const original = await desktopCall<Record<string, unknown>>(page, session, 'units.readTextDraft', { unitId: ids[1] });
      await open1b4(page);
      const cards = ids.map(id => page.locator(`.timeline-annotation[data-unit-id="${id}"]`).first());
      await cards[0]!.click();
      await cards[2]!.click({ modifiers: ['Shift'] });
      await cards[1]!.click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Merge 3 segments|合并 3 个句段)/ }).click();
      const dialog = page.getByRole('dialog');
      await expect(dialog.getByRole('textbox', { name: / · (Saved text|正式正文)$/ })).toHaveValue('ka la ma');
      await expect(dialog.getByRole('textbox', { name: /Unsaved draft|未保存草稿/ })).toHaveValue('ka la-draft ma');
      await expect(dialog.getByRole('textbox', { name: /Saved text after merge|合并后正式正文/ })).toHaveValue('ka la-draft ma');
      await page.screenshot({ path: test.info().outputPath('merge-draft-preview.png') });
      await dialog.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
      expect((await desktopCall<{ text: string }>(page, session, 'units.get', { id: ids[1] })).text).toBe('la');
      expect(await desktopCall(page, session, 'units.readTextDraft', { unitId: ids[1] })).toEqual(original);
      await page.keyboard.press('Meta+m');
      const merged = await finish1b4(page, session, layerId);
      expect(merged.text).toBe('ka la-draft ma');
      await page.keyboard.press('Meta+z');
      await expect(cards[1]!).toBeVisible();
      expect((await desktopCall<{ text: string }>(page, session, 'units.get', { id: ids[1] })).text).toBe('la');
      expect(await desktopCall(page, session, 'units.readTextDraft', { unitId: ids[1] })).toEqual({
        ...original, matchesCurrent: false,
      });
      await page.keyboard.press('Meta+Shift+z');
      await expect(page.locator(`.timeline-annotation[data-unit-id="${merged.id}"]`).first()).toContainText('ka la-draft ma');
    }, [], locale);
  });
}

test('transcription editor merge cancel preserves a live draft instead of saving on dialog blur', async () => {
  await run1b4Window('merge-live-draft', async ({ page, session, layerId }) => {
    const source = (await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId }))[0]!;
    await open1b4(page);
    const card = page.locator(`.timeline-annotation[data-unit-id="${source.id}"]`).first();
    await card.click(); await card.click();
    await card.locator('.timeline-annotation-input').fill('live-draft');
    await page.keyboard.press('Meta+m');
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('textbox', { name: /Unsaved draft|未保存草稿/ })).toHaveValue('live-draft two');
    await dialog.locator('.desktop-tx-merge__footer').getByRole('button', { name: /^(Cancel|取消)$/ }).click();
    expect((await desktopCall<ListedUnit>(page, session, 'units.get', { id: source.id })).text).toBe(source.text);
    expect(await desktopCall(page, session, 'units.readTextDraft', { unitId: source.id })).toMatchObject({ rawInput: 'live-draft', baseBody: source.text });
    await expect(card.locator('.timeline-annotation-input')).toHaveValue('live-draft');
    await page.keyboard.press('Meta+m');
    const merged = await finish1b4(page, session, layerId);
    expect(merged.text).toBe('live-draft two');
  });
});

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`transcription batch editing: three mixed skip states and new speaker undo redo reopen ${locale}`, async () => {
    await run1b4Window('batch-skip', async ({ page, session, layerId }) => {
      const ids: string[] = [];
      for (let index = 0; index < 3; index++) {
        const unit = await desktopCall<{ id: string }>(page, session, 'units.create', {
          layerId, startMs: 1000 + index * 300, endMs: 1200 + index * 300, text: `batch-${index}`,
        });
        ids.push(unit.id);
      }
      await desktopCall(page, session, 'units.setSkipProcessing', { unitId: ids[1], skip: true });
      const manuscript = (await desktopCall<{ id: string; title: Record<string, string> }[]>(page, session, 'manuscripts.list', {})).find(item => item.title.und === 'Clip');
      if (!manuscript) throw new Error('Clip manuscript missing');
      const translation = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId: manuscript.id, key: 'batch-translation', name: { und: 'Batch translation' }, tierType: 'symbolic-association', contentType: 'translation', hosts: [{ hostLayerId: layerId }],
      });

      const person = await desktopCall<{ id: string }>(page, session, 'speakers.create', {
            name: 'Batch speaker', operationId: randomUUID(),
          });
      await open1b4(page);
      await useDesignScale(page);
      await waitForAudio(page);
      const cards = ids.map(id => page.locator(`.timeline-annotation[data-unit-id="${id}"]`).first());
      // Settle auto-collapse before deriving waveform coordinates from card positions.
      const pane = page.locator('.app-left-rail-pane-toggle');
      if ((await pane.getAttribute('aria-expanded')) === 'true') await pane.click();
      await expect(pane).toHaveAttribute('aria-expanded', 'false');
      await expect(cards[0]!).toBeVisible();
      // The pane's aria state changes before the card and waveform finish moving.
      let previousBox: { x: number; width: number } | null = null;
      await expect.poll(async () => {
        const currentBox = await cards[0]!.boundingBox();
        const stable = currentBox && currentBox.x === previousBox?.x && currentBox.width === previousBox.width;
        previousBox = currentBox;
        return stable;
      }, { intervals: [100, 150] }).toBe(true);
      const waveClick = async (index: number, modifier?: 'Meta' | 'Shift') => {
        const box = await cards[index]!.boundingBox();
        const wave = await page.getByTestId('desktop-waveform').boundingBox();
        if (!box || !wave) throw new Error('wave selection geometry missing');
        if (modifier) await page.keyboard.down(modifier);
        await page.mouse.click(box.x + box.width / 2, wave.y + wave.height / 2);
        if (modifier) await page.keyboard.up(modifier);
      };
      await waveClick(0);
      await expect(cards[0]!).toHaveClass(/timeline-annotation-selected/);
      await waveClick(2, 'Meta');
      await expect(cards[0]!).toHaveClass(/timeline-annotation-selected/);
      await expect(cards[1]!).not.toHaveClass(/timeline-annotation-selected/);
      await expect(cards[2]!).toHaveClass(/timeline-annotation-selected/);
      await waveClick(2, 'Meta');
      await expect(cards[2]!).not.toHaveClass(/timeline-annotation-selected/);
      await waveClick(0, 'Shift');
      for (const card of cards) await expect(card).toHaveClass(/timeline-annotation-selected/);
      await waveClick(0);
      await expect(cards[0]!).toHaveClass(/timeline-annotation-selected/);
      await expect(cards[1]!).not.toHaveClass(/timeline-annotation-selected/);
      await expect(cards[2]!).not.toHaveClass(/timeline-annotation-selected/);
      await waveClick(1);
      await expect(cards[0]!).not.toHaveClass(/timeline-annotation-selected/);
      await expect(cards[2]!).not.toHaveClass(/timeline-annotation-selected/);
      await cards[0]!.click();
      await cards[2]!.click({ modifiers: ['Meta'] });
      await expect(cards[0]!).toHaveClass(/timeline-annotation-selected/);
      await expect(cards[1]!).not.toHaveClass(/timeline-annotation-selected/);
      await expect(cards[2]!).toHaveClass(/timeline-annotation-selected/);
      await cards[2]!.click({ modifiers: ['Meta'] });
      await expect(cards[2]!).not.toHaveClass(/timeline-annotation-selected/);
      await cards[0]!.click({ modifiers: ['Shift'] });
      for (const card of cards) await expect(card).toHaveClass(/timeline-annotation-selected/);
      await cards[0]!.click();
      await expect(cards[1]!).not.toHaveClass(/timeline-annotation-selected/);
      await expect(cards[2]!).not.toHaveClass(/timeline-annotation-selected/);
      const first = await cards[0]!.boundingBox();
      const last = await cards[2]!.boundingBox();
      const wave = await page.getByTestId('desktop-waveform').boundingBox();
      if (!first || !last || !wave) throw new Error('batch selection geometry missing');
      await page.mouse.click(first.x - 30, wave.y + 10);
      for (const card of cards) await expect(card).not.toHaveClass(/timeline-annotation-selected/);
      await page.mouse.move(first.x - 3, wave.y + 10);
      await page.mouse.down();
      await page.mouse.move(last.x + last.width + 3, wave.y + 10, { steps: 12 });
      await page.mouse.up();
      for (const card of cards) await expect(card).toHaveClass(/timeline-annotation-selected/);
      await cards[1]!.click({ button: 'right' });
      await expect(page.getByRole('menu').getByText(/^(3 segments selected|已选(?:择)? 3 段)$/)).toHaveCount(0);
      await expect(page.getByTestId('desktop-transcription-status')).toContainText(
        /3 segments selected|已选择 3 段/,
      );
      await expect(page.getByRole('menuitem', { name: /Resume processing for 3 segments|取消所选 3 段的跳过处理/ })).toHaveCount(0);
      const menuStyle = await page.getByRole('menu').first().evaluate((menu) => {
        const shell = getComputedStyle(menu);
        const row = getComputedStyle(menu.querySelector('[role="menuitem"]')!);
        return { width: shell.width, renderedWidth: menu.getBoundingClientRect().width, padding: shell.padding, radius: shell.borderRadius, shadow: shell.boxShadow,
          fontSize: row.fontSize, lineHeight: row.lineHeight, fontWeight: row.fontWeight, rowHeight: row.height };
      });
      // Fractional placement can yield a 264.000061px DOMRect on Chromium.
      expect(menuStyle.renderedWidth).toBeCloseTo(264, 3);
      expect(menuStyle).toMatchObject({ width: '264px', padding: '4px', radius: '8px', fontSize: '14px', lineHeight: '22px', fontWeight: '400', rowHeight: '32px' });
      expect(menuStyle.shadow).toContain('0px 2px 8px 0px');
      await page.screenshot({ path: test.info().outputPath('batch-menu-compact.png') });
      await page.getByRole('menuitem', { name: /Skip processing for 3 segments|跳过所选 3 段的处理/ }).click();
      for (const card of cards) await expect(card).toHaveClass(/timeline-annotation-skipped/);
      await page.keyboard.press('Meta+z');
      await expect(cards[0]!).not.toHaveClass(/timeline-annotation-skipped/);
      await expect(cards[1]!).toHaveClass(/timeline-annotation-skipped/);
      await expect(cards[2]!).not.toHaveClass(/timeline-annotation-skipped/);
      await page.keyboard.press('Meta+Shift+z');
      for (const card of cards) await expect(card).toHaveClass(/timeline-annotation-skipped/);
      const overlay = page.locator(`[data-wave-unit="${ids[1]}"]`).first();
      const overlayBox = await overlay.boundingBox();
      if (!overlayBox) throw new Error('selected waveform geometry missing');
      await page.mouse.click(overlayBox.x + overlayBox.width / 2, overlayBox.y + overlayBox.height / 2, { button: 'right' });
      await page.getByTestId('desktop-wave-menu').getByRole('menuitem', {
        name: /Resume processing for 3 segments|取消所选 3 段的跳过处理/,
      }).click();
      for (const card of cards) await expect(card).not.toHaveClass(/timeline-annotation-skipped/);
      await page.keyboard.press('Meta+z');
      for (const card of cards) await expect(card).toHaveClass(/timeline-annotation-skipped/);
      await page.screenshot({ path: test.info().outputPath('batch-skip-three.png') });
      expect(await desktopCall(page, session, 'speakers.list', {})).toHaveLength(person ? 1 : 0);
      await cards[1]!.click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Interlocutor|会话人)$/ }).hover();
      const submenus = page.getByRole('menu');
      await expect(submenus).toHaveCount(2);
      await expect(submenus.nth(1)).toHaveCSS('width', '264px');
      await expect(submenus.nth(1).getByRole('menuitem').first()).toHaveCSS('font-size', '14px');
      const parentBox = await submenus.nth(0).boundingBox();
      const childBox = await submenus.nth(1).boundingBox();
      if (!parentBox || !childBox) throw new Error('menu geometry missing');
      expect(childBox.width).toBeCloseTo(264, 3);
      expect(childBox.x + childBox.width <= parentBox.x || childBox.x >= parentBox.x + parentBox.width).toBe(true);
      await page.screenshot({ path: test.info().outputPath('batch-menu-speaker-submenu.png') });
      // Leaving both panels must dismiss the hover submenu without closing the root.
      await page.mouse.move(2, 2);
      await expect(submenus).toHaveCount(1);
      if (person) {
        await page.getByRole('menuitem', { name: /^(Interlocutor|会话人)$/ }).press('ArrowRight');
        await page.getByRole('menuitem', { name: /^(Speaker|说话人)$/ }).press('ArrowRight');
        const picker = page.locator('.interlocutor-picker');
        await expect(picker.getByRole('searchbox')).toBeFocused();
        await picker.locator(`[data-person-id="${person.id}"]`).click();
        await expect(picker).toBeHidden();
      } else {
        await expect(page.locator('.interlocutor-picker')).toHaveCount(0);
        await openInterlocutorAssignment(page, 'speaker');
        await expect(page.locator('.interlocutor-picker')).toHaveCount(0);
        await page.getByRole('menuitem', { name: /Create and assign|新建并指派/ }).click();
        const dialog = page.getByRole('dialog');
        await capturePanelThemes(dialog, 'create-and-assign-speaker');
        await expect(dialog).toContainText(/3/);
        await dialog.getByRole('textbox', { name: /Name|姓名/ }).fill('Batch speaker');
        await dialog.getByRole('button', { name: /Create and assign|新建并指派/ }).click();
        await expect(dialog).toHaveCount(0);
      }
      for (const card of cards) await expect(card).toContainText('Batch speaker');
      await expect(page.locator(`[data-layer-id="${translation.id}"] [data-testid="speaker-name"]`)).toHaveCount(0);
      const listedSpeakers = await desktopCall<{ id: string }[]>(page, session, 'speakers.list', {});
      expect(listedSpeakers).toHaveLength(1);
      await page.keyboard.press('Meta+z');
      for (const card of cards) await expect(card).not.toContainText('Batch speaker');
      expect(await desktopCall(page, session, 'speakers.list', {})).toHaveLength(1);
      await page.keyboard.press('Meta+Shift+z');
      for (const card of cards) await expect(card).toContainText('Batch speaker');
      expect(await desktopCall(page, session, 'speakers.list', {})).toHaveLength(1);
      for (const card of cards) {
        const speakerBox = await card.getByTestId('speaker-name').boundingBox();
        const skipBox = await card.locator('.timeline-annotation-skipped-label').boundingBox();
        if (!speakerBox || !skipBox) throw new Error('speaker and skip labels missing');
        expect(speakerBox.x + speakerBox.width).toBeLessThanOrEqual(skipBox.x);
      }
      await page.screenshot({ path: test.info().outputPath('batch-speaker-three.png') });

    }, [], locale);
  });
}

test('1b4 runtime menu cancel shortcut merge undo redo and no next', async () => {
  await run1b4Window('1b4-basic', async ({ app, page, session, layerId }) => {
    const left = await desktopCall<{ id: string }>(page, session, 'units.create', { layerId, startMs: 1000, endMs: 1200, text: '甲' });
    const right = await desktopCall<{ id: string }>(page, session, 'units.create', { layerId, startMs: 1400, endMs: 1800, text: '乙' });
    await open1b4(page);
    await page.locator(`.timeline-annotation[data-unit-id="${right.id}"]`).first().click();
    await waitForAudio(page);
    const wave = page.locator(`[data-wave-unit="${left.id}"]`).first();
    const box = await wave.boundingBox();
    if (!box) throw new Error('wave merge target missing');
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
    await page.getByTestId('desktop-wave-menu').getByRole('menuitem', { name: /向后合并|Merge with/ }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText('0.200');
    await expect(dialog.locator('[data-dialog-close]')).toHaveCount(0);
    await capturePanelThemes(dialog, 'merge-single');
    await expect(dialog).not.toContainText('备注');
    await expect(dialog.getByRole('textbox', { name: /^(Saved text|正式正文)$/ })).not.toBeEditable();
    await expect(dialog.getByRole('textbox', { name: /Saved text after merge|合并后正式正文/ })).toHaveValue('甲 乙');
    await dialog.getByRole('button', { name: /^(取消|Cancel)$/ }).click();
    expect((await desktopCall<ListedUnit>(page, session, 'units.get', { id: left.id })).text).toBe('甲');
    expect((await desktopCall<ListedUnit>(page, session, 'units.get', { id: right.id })).text).toBe('乙');
    await page.locator(`.timeline-annotation[data-unit-id="${left.id}"]`).first().click();
    await page.keyboard.press('Meta+m');
    await expect(page.getByRole('dialog')).toBeVisible();
    const merged = await finish1b4(page, session, layerId);
    expect(merged).toMatchObject({ text: '甲 乙', startMs: 1000, endMs: 1800 });
    expect(await desktopCall(page, session, 'units.get', { id: left.id })).toBeNull();
    expect(await desktopCall(page, session, 'units.get', { id: right.id })).toBeNull();
    await page.keyboard.press('Meta+z');
    await expect.poll(() => desktopCall(page, session, 'units.get', { id: left.id })).not.toBeNull();
    expect((await desktopCall<ListedUnit>(page, session, 'units.get', { id: right.id })).text).toBe('乙');
    await page.keyboard.press('Meta+Shift+z');
    await expect.poll(async () => (await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId })).some(u => u.text === '甲 乙')).toBe(true);
    const last = (await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId })).find(u => u.text === '甲 乙');
    if (!last) throw new Error('redo result missing');
    const card = page.locator(`.timeline-annotation[data-unit-id="${last.id}"]`).first();
    await card.click();
    await page.keyboard.press('Meta+m');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const win = await app.browserWindow(page);
    expect(await win.evaluate(w => w.isMinimized())).toBe(false);
    await card.click({ button: 'right' });
    await expect(page.getByRole('menuitem', { name: /向后合并|Merge with the next/ })).toBeDisabled();
    await page.keyboard.press('Escape');
    await page.screenshot({ path: test.info().outputPath('1b4-basic.png') });
  });
});

for (const dropBeforeCommit of [false, true]) {
  test(`1b4 runtime recovers a lost ${dropBeforeCommit ? 'request' : 'committed reply'} exactly once`, async () => {
    await run1b4Window('1b4-receipt', async ({ app, page, session, layerId }) => {
      const before = await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId });
      const left = before[0];
      if (!left) throw new Error('merge source missing');
      await open1b4(page);
      await offer1b4(page, layerId, left.id);
      await app.evaluate((main, dropBefore) => {
        const host = main as unknown as { ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => unknown> } };
        const original = host.ipcMain._invokeHandlers.get('desktop:call');
        if (!original) throw new Error('desktop handler missing');
        const fault = { writes: [] as string[], inspections: 0, dropped: false };
        (globalThis as unknown as { mergeFault: typeof fault }).mergeFault = fault;
        host.ipcMain._invokeHandlers.set('desktop:call', async (...args) => {
          if (args[2] === 'units.inspectEdit') fault.inspections += 1;
          if (args[2] !== 'units.merge') return original(...args);
          fault.writes.push((args[3] as { operationId: string }).operationId);
          if (dropBefore && !fault.dropped) {
            fault.dropped = true;
            throw new Error('injected lost merge request');
          }
          const result = await original(...args);
          if (!fault.dropped) {
            fault.dropped = true;
            throw new Error('injected lost merge reply');
          }
          return result;
        });
      }, dropBeforeCommit);
      const joined = await finish1b4(page, session, layerId);
      expect(joined.text).toBe('one two');
      const fault = await app.evaluate(() => (globalThis as unknown as { mergeFault: { writes: string[]; inspections: number } }).mergeFault);
      expect(fault.inspections).toBe(1);
      expect(fault.writes).toHaveLength(dropBeforeCommit ? 2 : 1);
      expect(new Set(fault.writes).size).toBe(1);
      await desktopCall(page, session, 'units.undo', {});
      expect(await desktopCall(page, session, 'units.list', { layerId })).toEqual(before);
      await desktopCall(page, session, 'units.redo', {});
      expect((await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId }))[0]?.id).toBe(joined.id);
    });
  });
}

test('1b4 runtime merges current editor text exactly once', async () => {
  await run1b4Window('1b4-editor', async ({ page, session, layerId }) => {
    const units = await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId });
    const left = units.find(u => u.text === 'one');
    if (!left) throw new Error('left missing');
    await open1b4(page);
    const card = page.locator(`.timeline-annotation[data-unit-id="${left.id}"]`).first();
    await card.click();
    await card.click();
    const input = card.locator('.timeline-annotation-input');
    await input.fill('新输入');
    await input.evaluate((element) => (element as HTMLInputElement).blur());
    await expect.poll(async () => (await desktopCall<ListedUnit>(page, session, 'units.get', { id: left.id })).text).toBe('新输入');
    await card.click();
    await page.keyboard.press('Meta+m');
    await expect(page.getByRole('dialog')).toBeVisible();
    const oldIds = new Set((await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId })).map(u => u.id));
    await expect(page.getByRole('dialog').locator('button.panel-button--primary')).toBeEnabled();
    await page.getByRole('dialog').locator('button.panel-button--primary').click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const merged = (await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId })).find(u => !oldIds.has(u.id));
    if (!merged) throw new Error('editor merge result missing');
    expect(merged.text).toBe('新输入 two');
    await page.screenshot({ path: test.info().outputPath('1b4-editor.png') });
  });
});

for (const batch of [false, true]) {
  test(`1b4 runtime ${batch ? 'three selected ' : ''}six recordings discard preview playlist play and delete`, async () => {
    await run1b4Window('1b4-recordings', async ({ app, page, session, layerId }) => {
      const pair = await desktopCall<{ audioLayerId: string }>(page, session, 'recordings.createPair', { hostLayerId: layerId, kind: 'oral', audioName: { und: 'Runtime oral' }, textName: { und: 'Runtime translation' } });
      const ids: string[] = [];
      for (let i = 0; i < 6; i++) {
        const unit = await desktopCall<{ id: string }>(page, session, 'units.create', { layerId, startMs: 900 + i * 130, endMs: 1000 + i * 130, text: String.fromCharCode(65 + i) });
        ids.push(unit.id);
        await page.evaluate(async ({ session, unitId, audioLayerId, index }) => {
          const bytes = new Uint8Array(32044), v = new DataView(bytes.buffer);
          const word = (at: number, s: string) => [...s].forEach((c, j) => v.setUint8(at + j, c.charCodeAt(0)));
          word(0, 'RIFF'); v.setUint32(4, 32036, true); word(8, 'WAVE'); word(12, 'fmt '); v.setUint32(16, 16, true);
          v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); word(36, 'data'); v.setUint32(40, 32000, true);
          for (let n = 0; n < 16000; n++) v.setInt16(44 + n * 2, Math.round(Math.sin(n * 2 * Math.PI * (220 + index * 40) / 16000) * 6000), true);
          await (window as unknown as FlowWindow).jieyuDesktop.desktopCall(session, 'recordings.attach', { unitId, layerId: audioLayerId, mimeType: 'audio/wav', bytes, operationId: `runtime-audio-${index}` });
        }, { session, unitId: unit.id, audioLayerId: pair.audioLayerId, index: i });
      }
      await open1b4(page);
      const merge = async (id: string) => { await offer1b4(page, layerId, id); return finish1b4(page, session, layerId); };
      let dialog: Locator;
      if (batch) {
        const joined = [await merge(ids[0]!), await merge(ids[2]!), await merge(ids[4]!)];
        const cards = joined.map(unit => page.locator(`.timeline-annotation[data-unit-id="${unit.id}"]`).first());
        await cards[0]!.click(); await cards[2]!.click({ modifiers: ['Shift'] });
        await cards[1]!.click({ button: 'right' });
        await page.getByRole('menuitem', { name: /^(Merge 3 segments|合并 3 个句段)/ }).click();
        dialog = page.getByRole('dialog');
      } else {
        const ab = await merge(ids[0]!);
        const abc = await merge(ab.id);
        const de = await merge(ids[3]!);
        await merge(de.id);
        dialog = await offer1b4(page, layerId, abc.id);
      }
      await expect(dialog.locator('.desktop-tx-merge__row')).toHaveCount(6);
      await expect(dialog.locator('button.panel-button--primary')).toBeDisabled();
      await expect(dialog.locator('.desktop-tx-merge__time')).toHaveCount(6);
      const rows = dialog.locator('.desktop-tx-merge__row');
      const aligned = await rows.evaluateAll((items) => items.every((row) => {
        const boxes = Array.from(row.children, (child) => child.getBoundingClientRect());
        const centers = boxes.map((box) => box.y + box.height / 2);
        return Math.max(...centers) - Math.min(...centers) <= 1 &&
          boxes.every((box, i) => !i || box.left >= boxes[i - 1]!.right);
      }));
      expect(aligned, 'each recording fits one row without overlap').toBe(true);
      await expect(dialog.locator('.desktop-tx-merge__region').first()).toHaveCSS('border-radius', '4px');
      await expect(dialog.locator('.desktop-tx-merge__time').first()).toHaveCSS('font-family', /Noto Sans Mono/);
      await capturePanelThemes(dialog, 'merge-recordings');
      await expect(dialog.locator('.desktop-tx-merge__time').first()).toHaveText(/1\s*(秒|s)/);
      await dialog.getByRole('button', { name: /^(试听|Play)$/ }).first().click();
      const audibleWindow = await app.browserWindow(page);
      await expect.poll(() => audibleWindow.evaluate(w => (w as unknown as { webContents: { isCurrentlyAudible(): boolean } }).webContents.isCurrentlyAudible()), { timeout: 3000, intervals: [50] }).toBe(true);
      await dialog.getByRole('checkbox').last().check();
      await expect(dialog.locator('button.panel-button--primary')).toBeEnabled();
      await capturePanelThemes(dialog, 'merge-recordings-ready');
      const joined = await finish1b4(page, session, layerId);
      const beforeSplit = await desktopCall<{id: string; unitId: string; fileId: string}[]>(page, session, 'recordings.list', {layerId: pair.audioLayerId});
      expect(beforeSplit).toHaveLength(5);
      const wave = page.locator(`[data-wave-unit="${joined.id}"]`).first();
      const waveBox = await wave.boundingBox();
      if (!waveBox) throw new Error('recorded split target missing');
      await page.mouse.click(waveBox.x + waveBox.width / 2, waveBox.y + waveBox.height / 2, {button: 'right'});
      await page.getByTestId('desktop-wave-menu').getByRole('menuitem', {name: /^(拆分句段|Split segment)$/}).click();
      await expect(page.getByText(/5 条录音已完整保留在左段|5 recordings were kept intact in the left segment/)).toBeVisible();
      const splitClips = await desktopCall<{id: string; unitId: string; fileId: string}[]>(page, session, 'recordings.list', {layerId: pair.audioLayerId});
      expect(splitClips.map(clip => [clip.id, clip.fileId])).toEqual(beforeSplit.map(clip => [clip.id, clip.fileId]));
      const halves = (await desktopCall<ListedUnit[]>(page, session, 'units.list', {layerId})).filter(u => u.startMs !== null && u.endMs !== null && u.startMs >= joined.startMs! && u.endMs <= joined.endMs!);
      expect(halves).toHaveLength(2);
      const leftHalf = halves.sort((a,b) => a.startMs! - b.startMs!)[0]!;
      expect(splitClips.every(clip => clip.unitId === leftHalf.id)).toBe(true);
      expect(halves.map(unit => unit.text)).toEqual([joined.text, '']);
      await page.keyboard.press('Meta+z');
      await expect.poll(() => desktopCall(page, session, 'units.get', {id: joined.id})).not.toBeNull();
      expect(await desktopCall(page, session, 'recordings.list', {layerId: pair.audioLayerId})).toEqual(beforeSplit);

      const audioCard = page.locator(`[data-layer-id="${pair.audioLayerId}"] .timeline-annotation[data-unit-id="${joined.id}"]`);
      const listButton = audioCard.getByRole('button', { name: /^(播放清单|Playlist)$/ });
      await expect(listButton).toBeVisible();
      const audio = audioCard.locator('audio');
      await listButton.click();
      const menu = page.getByRole('menu').filter({
        has: page.getByText(/^(第 1 条，还剩 4 条|Clip 1, 4 left)$/),
      });
      await expect(menu).toBeVisible();
      await capturePanelThemes(menu, 'recording-playlist');
      const buttonBox = await listButton.boundingBox(), menuBox = await menu.boundingBox();
      if (!buttonBox || !menuBox) throw new Error('playlist geometry missing');
      expect(menuBox.x).toBeGreaterThanOrEqual(buttonBox.x + buttonBox.width);
      await menu.getByRole('menuitem', { name: /^(第 3 条|Clip 3)$/ }).click();
      await expect.poll(() => audio.evaluate(el => (el as HTMLAudioElement).paused)).toBe(true);
      await audioCard.getByRole('button', { name: /^(播放录音翻译|Play recorded translation)$/ }).click();
      await expect.poll(() => audio.evaluate(el => (el as HTMLAudioElement).paused)).toBe(false);
      await audioCard.getByRole('button', { name: /^(删除录音翻译|Delete recorded translation)$/ }).click();
      await listButton.click();
      await expect(page.getByText(/^(第 3 条，还剩 1 条|Clip 3, 1 left)$/)).toBeVisible();
      await expect(page.getByRole('menuitem', { name: /^(第 \d 条|Clip \d)$/ })).toHaveCount(4);
      await page.getByRole('menuitem', { name: /^(第 4 条|Clip 4)$/ }).click();
      await audioCard.getByRole('button', { name: /^(删除录音翻译|Delete recorded translation)$/ }).click();
      await listButton.click();
      await expect(page.getByText(/^(第 3 条，还剩 0 条|Clip 3, 0 left)$/)).toBeVisible();
      await expect(page.getByRole('menuitem', { name: /^(第 \d 条|Clip \d)$/ })).toHaveCount(3);
      await page.screenshot({ path: test.info().outputPath('1b4-playlist.png') });
    });
  });

}

test('oral recording safety pauses resumes retries lost receipts and protects concurrent text', async () => {
  let requests = 0;
  let release = () => {};
  let pending = Promise.resolve();
  const holdModel = () => { pending = new Promise<void>(resolve => {release = resolve;}); };
  const model = await startOralModel(async () => { requests++; await pending; });
  try {
    await run1b4Window('oral-safety', async ({app, page, session, layerId}) => {
      const unit = (await desktopCall<ListedUnit[]>(page,session,'units.list',{layerId})).find(u => u.text === 'one');
      if (!unit) throw new Error('oral safety unit missing');
      const pair = await desktopCall<{audioLayerId:string}>(page,session,'recordings.createPair',{hostLayerId:layerId,kind:'oral',audioName:{und:'Safety audio'},textName:{und:'Safety text'}});
      const manuscript = await desktopCall<{id:string}[]>(page,session,'manuscripts.list',{});
      const target = await desktopCall<{id:string}>(page,session,'layers.create',{
        manuscriptId:manuscript[0]!.id,key:'oral-safety-target',name:{en:'Safety text',zh:'Safety text'},
        tierType:'symbolic-association',contentType:'translation',
        hosts:[{hostLayerId:layerId,preferred:true}],
      });
      await open1b4(page);
      await page.evaluate(() => {
        const state = window as unknown as {oralRecorders: MediaRecorder[]};
        state.oralRecorders = [];
        const start = MediaRecorder.prototype.start;
        MediaRecorder.prototype.start = function (...args) { state.oralRecorders.push(this); return start.apply(this,args); };
        const stop = Object.getOwnPropertyDescriptor(MediaRecorder.prototype, 'onstop');
        if (!stop?.set || !stop.get) throw new Error('native stop descriptor missing');
        Object.defineProperty(MediaRecorder.prototype,'onstop',{
          configurable:true,
          get:stop.get,
          set(handler: ((event: Event) => void) | null) {
            stop.set!.call(this, handler === null ? null : (event: Event) => setTimeout(() => handler.call(this,event), 250));
          },
        });
      });
      await app.evaluate(main => {
        const host = main as unknown as {ipcMain:{_invokeHandlers:Map<string,(...args:unknown[]) => unknown>}};
        const original = host.ipcMain._invokeHandlers.get('desktop:call');
        if (!original) throw new Error('desktop handler missing');
        const fault = {writes: [] as string[], failed:false};
        (globalThis as unknown as {oralFault:typeof fault}).oralFault = fault;
        host.ipcMain._invokeHandlers.set('desktop:call',async (...args) => {
          if (args[2] !== 'recordings.attach') return original(...args);
          fault.writes.push((args[3] as {operationId:string}).operationId);
          const result = await original(...args);
          if (!fault.failed) {fault.failed=true; throw new Error('injected lost attachment response');}
          return result;
        });
      });
      const card = page.locator(`[data-layer-id="${pair.audioLayerId}"] .timeline-annotation[data-unit-id="${unit.id}"]`);
      await card.getByRole('button',{name:/^(开始录音翻译|Start recording translation)$/}).click();
      await expect(card.getByRole('button',{name:/^(暂停录音|Pause recording)$/})).toBeVisible();
      await page.waitForTimeout(1100);
      await card.getByRole('button',{name:/^(暂停录音|Pause recording)$/}).click();
      const status = card.locator('.oral-clip-time');
      const pausedAt = await status.textContent();
      await page.waitForTimeout(1100);
      await expect(status).toHaveText(pausedAt ?? '');
      expect(await page.evaluate(() => (window as unknown as {oralRecorders:MediaRecorder[]}).oralRecorders[0]?.state)).toBe('paused');
      await card.getByRole('button',{name:/^(继续录音|Resume recording)$/}).click();
      expect(await page.evaluate(() => (window as unknown as {oralRecorders:MediaRecorder[]}).oralRecorders.length)).toBe(1);
      await page.waitForTimeout(400);
      const stopAt = await card.getByRole('button',{name:/^(停止录音翻译|Stop recording translation)$/}).boundingBox();
      if (!stopAt) throw new Error('stop button missing');
      await page.mouse.click(stopAt.x+stopAt.width/2,stopAt.y+stopAt.height/2);
      await page.mouse.click(stopAt.x+stopAt.width/2,stopAt.y+stopAt.height/2);
      await expect(card.getByRole('button',{name:/^(重试保存|Retry save)$/})).toBeVisible();
      const clips = () => desktopCall<{id:string;unitId:string;fileId:string}[]>(page,session,'recordings.list',{layerId:pair.audioLayerId});
      expect(await clips()).toHaveLength(1);
      await card.getByRole('button',{name:/^(重试保存|Retry save)$/}).click();
      await expect(card.getByRole('button',{name:/^(播放录音翻译|Play recorded translation)$/})).toBeVisible();
      expect(await clips()).toHaveLength(1);
      const retryIds = await app.evaluate(() => (globalThis as unknown as {oralFault:{writes:string[]}}).oralFault.writes);
      expect(retryIds).toHaveLength(2);
      expect(retryIds[0]).toBe(retryIds[1]);
      await oralCardAction(page,card,/^(再录一条|Record another)$/);
      await expect(card.getByRole('button',{name:/^(暂停录音|Pause recording)$/})).toBeVisible();
      await page.waitForTimeout(450);
      await card.getByRole('button',{name:/^(停止录音翻译|Stop recording translation)$/}).click();
      await expect.poll(async () => (await clips()).length).toBe(2);
      await expect(card.getByRole('button',{name:/^(播放清单|Playlist)$/})).toBeVisible();
      const second = (await clips())[1]!;
      await card.getByRole('button',{name:/^(播放录音翻译|Play recorded translation)$/}).click();
      await expect.poll(() => card.locator('audio').evaluate(audio => (audio as HTMLAudioElement).paused)).toBe(false);
      await stubFolderDialog(app,model.file);
      await grantOralModel(page,session);
      const transcribe = () => oralCardAction(page,card,/^(语音转文字（STT）|Transcribe recording \(STT\))$/);
      const readDraft = () => desktopCall<{rawInput:string;provenanceJson:string|null}|null>(page,session,'units.readTextDraft',{unitId:unit.id,textLayerId:target.id});
      holdModel();
      await transcribe();
      await chooseOralTarget(page,session);
      await expect.poll(() => requests).toBe(1);
      await desktopCall(page,session,'units.putTextDraft',{unitId:unit.id,textLayerId:target.id,rawInput:'manual draft'});
      release();
      await expect(page.getByText(/这段已有未保存的文字|This line already has unsaved text/)).toBeVisible();
      expect(await readDraft()).toMatchObject({rawInput:'manual draft',provenanceJson:null});
      await desktopCall(page,session,'units.discardTextDraft',{unitId:unit.id,textLayerId:target.id});
      holdModel();
      await transcribe();
      await chooseOralTarget(page,session);
      await expect.poll(() => requests).toBe(2);
      await desktopCall(page,session,'units.updateText',{unitId:unit.id,textLayerId:target.id,text:'manual body'});
      release();
      await expect(page.getByText(/文字已变化，未写入转写结果|The text changed; the transcript was not written/)).toBeVisible();
      expect(await readDraft()).toBeNull();
      pending=Promise.resolve();
      await transcribe();
      await chooseOralTarget(page,session);
      await expect.poll(async () => (await readDraft())?.rawInput).toBe('口译一句');
      const draft = await readDraft();
      expect(JSON.parse(draft?.provenanceJson ?? '')).toMatchObject({model:'app.jieyu.oral-mock',params:{audioFileId:second.fileId,audioId:second.id,audioLayerId:pair.audioLayerId}});
      await page.screenshot({path:test.info().outputPath('oral-safety.png')});
    }, ['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']);
  } finally {
    release();
    await model.close();
  }
});

test('wave segment controls receive pointer actions above drag handles', async () => {
  await run1b4Window('wave-controls', async ({ page, session, layerId }) => {
    await open1b4(page);
    await waitForAudio(page);
    const units = await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId });
    const unit = units.find((row) => row.text === 'one');
    if (unit?.endMs == null) throw new Error('timed audition fixture segment missing');
    await page.locator('.timeline-annotation', { hasText: 'one' }).first().click();
    const host = page.locator('.desktop-tx-wave-host-waveform');
    await host.hover({ position: { x: 30, y: 30 } });
    const controls = host.locator('.desktop-tx-range-controls');
    await expect(controls).toHaveCSS('opacity', '1');
    await page.evaluate(async () => {
      await document.fonts.ready;
      // Drag handles can mount after the selected segment controls.
      const handles = document.querySelector('.desktop-tx-wave-edges');
      if (!handles?.parentElement) throw new Error('drag layer missing');
      handles.parentElement.appendChild(handles);
    });
    const loop = controls.getByRole('button', { name: /^(Loop selection|循环选区)$/ });
    const stopLoop = controls.getByRole('button', { name: /^(Stop looping selection|关闭选区循环)$/ });
    const audio = transcriptionMedia(page);
    await loop.click();
    await expect(stopLoop).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => audio.evaluate((el) => (el as HTMLAudioElement).paused)).toBe(false);
    await stopLoop.click();
    await expect(loop).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => audio.evaluate((el) => (el as HTMLAudioElement).paused)).toBe(true);
    await controls.getByRole('button', { name: /^(Play selection|试听选区)/ }).click();
    await expect.poll(() => audio.evaluate((el) => (el as HTMLAudioElement).currentTime))
      .toBeCloseTo(unit.endMs / 1000, 2);
    await expect.poll(() => audio.evaluate((el) => (el as HTMLAudioElement).paused)).toBe(true);
    await page.screenshot({ path: test.info().outputPath('wave-controls.png') });
  });
});

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`正字法转写：添加、合并取消和按层清空保留宿主 (${locale})`, () => orthographyFlow(locale));
}

async function orthographyFlow(locale: 'en-US' | 'zh-CN') {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-orthography-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('orthography', undefined, undefined, undefined, locale);
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await useDesignScale(page);
    const sessionId = await chosenSessionId(app);
    const { layerId } = await clipLayer(page, sessionId);
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    const hostLabel = page.locator(`.desktop-tx-lane[data-layer-id="${layerId}"] .desktop-tx-layer-label`);
    await hostLabel.press('Shift+F10');
    const layerMenu = page.getByRole('dialog', { name: /^(层样式|Layer style)$/ });
    await capturePanelThemes(layerMenu, 'layer-style');
    await layerMenu.getByRole('button', { name: /^(新建层|New layer)$/ }).click();
    await page.getByRole('menuitem', { name: /^(添加正字法转写|Add orthographic transcription)(?:$| · )/ }).click();
    const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(page, sessionId, 'manuscripts.list', {});
    const manuscriptId = manuscripts.find(row => Object.values(row.title).includes('Clip'))?.id;
    if (!manuscriptId) throw new Error('Clip manuscript missing');
    const listLayers = () => desktopCall<{ id: string; tierType: string; contentType: string; modality: string }[]>(page, sessionId, 'layers.list', { manuscriptId });
    await expect.poll(async () => (await listLayers()).filter(row => row.tierType === 'symbolic-association' && row.contentType === 'transcription' && row.modality === 'text').length).toBe(1);
    const spelling = (await listLayers()).find(row => row.tierType === 'symbolic-association' && row.contentType === 'transcription' && row.modality === 'text')!;
    const originals = await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId });
    const first = originals[0];
    if (!first) throw new Error('fixture segment missing');
    await desktopCall(page, sessionId, 'units.updateText', { unitId: first.id, textLayerId: layerId, text: '' });
    await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    const emptyOwner = page.locator(`.desktop-tx-lane[data-layer-id="${layerId}"] .timeline-annotation`).first();
    await expect(emptyOwner).toBeVisible();
    const label = page.locator(`.desktop-tx-lane[data-layer-id="${layerId}"] .desktop-tx-layer-label`).first();
    const timing = label.locator('.desktop-tx-layer-timing');
    await expect(timing).toHaveCSS('font-size', '12px');
    await expect(timing).toHaveCSS('line-height', '16px');
    await capturePanelThemes(label, 'layer-caption');
    await expect(emptyOwner).toHaveClass(/timeline-annotation-empty/);
    expect(await emptyOwner.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
    await waitForAudio(page);
    // A drag on the empty track auto-collapses the pane. Finish that layout
    // change first so the gesture stays inside the same gap for both surfaces.
    const pane = page.locator('.app-left-rail-pane-toggle');
    if ((await pane.getAttribute('aria-expanded')) === 'true') await pane.click();
    await expect(pane).toHaveAttribute('aria-expanded', 'false');
    for (const surface of ['spelling', 'waveform']) {
      await expect(page.getByRole('button', { name: /^(Play|播放)$/ })).toBeEnabled();
      await page.locator(`.desktop-tx-lane[data-layer-id="${spelling.id}"] .desktop-tx-layer-name`).click();
      const target = surface === 'spelling'
        ? page.locator(`.desktop-tx-lane[data-layer-id="${spelling.id}"] .desktop-tx-lane__track`)
        : page.getByTestId('desktop-waveform');
      await target.waitFor({ state: 'visible' });
      await target.scrollIntoViewIfNeeded();
      const box = await target.boundingBox();
      if (!box) throw new Error(`${surface} missing`);
      // Center Y + Alt: zh-CN lane chrome can make y+10 miss the track; Alt disables snap.
      const y = box.y + box.height / 2;
      await page.mouse.move(box.x + box.width * 0.55, y);
      await page.keyboard.down('Alt');
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.7, y, { steps: 8 });
      await page.mouse.up();
      await page.keyboard.up('Alt');
      const listed = () => desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId });
      await expect.poll(async () => (await listed()).length).toBe(originals.length + 1);
      const added = (await listed()).find(unit => !originals.some(original => original.id === unit.id));
      if (!added) throw new Error('shared segment missing');
      for (const id of [layerId, spelling.id]) {
        const card = page.locator(`.desktop-tx-lane[data-layer-id="${id}"] [data-unit-id="${added.id}"]`);
        await expect(card).toBeVisible();
        expect(await card.evaluate(el => getComputedStyle(el).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
      }
      await page.screenshot({ path: test.info().outputPath(`orthography-${surface}-create.png`) });
      await desktopCall(page, sessionId, 'units.undo', { manuscriptId });
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await waitForAudio(page);
    }
    const connection = await page.evaluate(({ owner, spelling }) => {
      const guide = document.querySelector(`.desktop-tx-lane[data-layer-id="${owner}"] .tree-guide.is-own`)?.getBoundingClientRect();
      const elbow = document.querySelector(`.desktop-tx-lane[data-layer-id="${spelling}"] .tree-elbow`)?.getBoundingClientRect();
      return guide && elbow ? { dx: elbow.x - guide.x, gap: elbow.y - guide.bottom } : null;
    }, { owner: layerId, spelling: spelling.id });
    expect(connection?.dx).toBe(0);
    expect(connection?.gap).toBeCloseTo(0, 0);
    await desktopCall(page, sessionId, 'units.updateText', { unitId: first.id, textLayerId: layerId, text: first.text });
    await desktopCall(page, sessionId, 'units.updateText', { unitId: first.id, textLayerId: spelling.id, text: 'ka' });
    await desktopCall(page, sessionId, 'units.putTextDraft', { unitId: first.id, textLayerId: spelling.id, rawInput: 'kaa' });
    await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    const rootCard = page.locator(`.desktop-tx-lane[data-layer-id="${layerId}"] .timeline-annotation`).first();
    await rootCard.click();
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+m' : 'Control+m');
    const merge = page.getByRole('dialog', { name: /^(合并下一段|Merge with the next segment)$/ });
    await expect(merge).toBeVisible();
    await expect(merge.locator('input').filter({ visible: true }).first()).toBeVisible();
    await expect(merge.locator('label').filter({ hasText: /未保存草稿|Unsaved draft/ }).locator('input[value="kaa"]')).toBeVisible();
    await page.screenshot({ path: test.info().outputPath('orthography-merge.png') });
    await merge.locator('.desktop-tx-merge__footer').getByRole('button', { name: /^(取消|Cancel)$/ }).click();
    expect((await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId })).length).toBe(originals.length);
    const row = page.locator(`.desktop-tx-lane[data-layer-id="${spelling.id}"]`);
    await row.locator('.timeline-annotation').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^(清空「|Clear “)/ }).click();
    const clear = page.getByRole('dialog', { name: /^(清空当前写法？|Clear this writing\?)$/ });
    await clear.getByRole('button', { name: /^(清空本层正文与草稿|Clear this layer’s text and drafts)$/ }).click();
    await expect.poll(async () => (await desktopCall<{ text: string; draftText: string | null }[]>(page, sessionId, 'units.list', { layerId: spelling.id }))[0]).toMatchObject({ text: '', draftText: null });
    expect((await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId }))[0]?.text).toBe(first.text);
    // Prepare the structural fixture off the editor: it must not race its autosave or cached rows.
    await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
    await desktopCall(page, sessionId, 'units.undo', { manuscriptId });
    const draftTarget = { unitId: first.id, textLayerId: spelling.id };
    const restored = await desktopCall<{ rawInput: string; matchesCurrent: boolean }>(page, sessionId, 'units.readTextDraft', draftTarget);
    expect(restored).toMatchObject({ rawInput: 'kaa', matchesCurrent: false });
    await desktopCall(page, sessionId, 'units.discardTextDraft', draftTarget);
    await desktopCall(page, sessionId, 'units.putTextDraft', { ...draftTarget, rawInput: restored.rawInput });
    const splitPreview = await desktopCall<{ baseline: string }>(page, sessionId, 'units.splitPreview', { unitId: first.id, time: 200 });
    await desktopCall(page, sessionId, 'units.split', {
      unitId: first.id, time: 200, textLayerId: layerId, baseline: splitPreview.baseline,
    });
    const splitRows = await desktopCall<{ id: string; text: string; draftText: string | null }[]>(page, sessionId, 'units.list', { layerId: spelling.id });
    expect(splitRows[0]).toMatchObject({ text: 'ka', draftText: 'kaa' });
    expect(splitRows[1]).toMatchObject({ text: '', draftText: null });
    const roots = await desktopCall<ListedUnit[]>(page, sessionId, 'units.list', { layerId });
    expect(roots.slice(0, 2).map(unit => unit.text)).toEqual([first.text, '']);
    expect(roots.slice(0, 2).map(unit => unit.id)).toEqual(splitRows.slice(0, 2).map(unit => unit.id));
    // Clearing and undoing the spelling changes its draft basis. A direct split alone keeps it valid.
    const leftDraft = { unitId: splitRows[0]!.id, textLayerId: spelling.id };
    await expect(desktopCall(page, sessionId, 'units.readTextDraft', leftDraft)).resolves.toMatchObject({ rawInput: 'kaa', matchesCurrent: true });
    const { fingerprint } = await desktopCall<{ fingerprint: string }>(page, sessionId, 'units.deletePreview', leftDraft);
    await desktopCall(page, sessionId, 'units.delete', { ...leftDraft, fingerprint });
    await desktopCall(page, sessionId, 'units.undo', { manuscriptId });
    await expect(desktopCall(page, sessionId, 'units.readTextDraft', leftDraft)).resolves.toMatchObject({ rawInput: 'kaa', matchesCurrent: false });
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    const leftCard = page.locator(`.desktop-tx-lane[data-layer-id="${spelling.id}"] .timeline-annotation[data-unit-id="${splitRows[0]!.id}"]`);
    await expect(leftCard).toBeVisible();
    const conflict = page.getByRole('dialog', { name: /^(未保存草稿|Unsaved draft)$/ });
    // The editor can still be rehydrating after navigation; retry the click pair until the draft conflict opens.
    await expect
      .poll(async () => {
        if (await conflict.isVisible()) return true;
        await leftCard.click();
        await leftCard.click();
        return conflict.isVisible();
      }, { timeout: 30_000 })
      .toBe(true);
    await expect(conflict.getByRole('button', { name: /^(保留草稿|Keep draft)$/ }).last()).toBeFocused();
    await page.screenshot({ path: test.info().outputPath('orthography-conflict.png') });
    await conflict.getByRole('button', { name: /^(用草稿覆盖左段|Overwrite left segment with draft)$/ }).click();
    await expect(conflict).toHaveCount(0);
    await expect.poll(async () => (await desktopCall<{ text: string; draftText: string | null }[]>(page, sessionId, 'units.list', { layerId: spelling.id }))[0]).toMatchObject({ text: 'kaa', draftText: null });
    expect((await desktopCall<{ text: string }[]>(page, sessionId, 'units.list', { layerId: spelling.id }))[1]?.text).toBe('');
    await page.locator(`.desktop-tx-lane[data-layer-id="${layerId}"] .desktop-tx-layer-label`).click({ button: 'right' });
    await page.getByRole('button', { name: /^(新建层|New layer)$/ }).click();
    await page.getByRole('menuitem', { name: /^(新建翻译层|New translation layer)(?:$| · )/ }).click();
    await expect.poll(async () => (await listLayers()).filter(layer => layer.contentType === 'translation').length).toBe(1);
    const translation = (await listLayers()).find(layer => layer.contentType === 'translation')!;
    await expect(page.locator(`.desktop-tx-lane[data-layer-id="${translation.id}"] .desktop-tx-layer-name`)).toBeVisible();
    const offsets = await page.evaluate(({ owner, translation, spelling }) => {
      const x = (id: string) => document.querySelector(`.desktop-tx-lane[data-layer-id="${id}"] .tree-elbow, .desktop-tx-lane[data-layer-id="${id}"] .tree-guide.is-own`)!.getBoundingClientRect().x;
      return { translation: x(translation) - x(owner), spelling: x(spelling) - x(owner) };
    }, { owner: layerId, translation: translation.id, spelling: spelling.id });
    expect(offsets.translation).toBeGreaterThan(0);
    expect(offsets.spelling).toBe(0);
    await page.screenshot({ path: test.info().outputPath('orthography-translation-indent.png') });
    const voiceOption = async () => {
      await page.locator(`.desktop-tx-lane[data-layer-id="${layerId}"] .desktop-tx-layer-label`).click({ button: 'right' });
      await page.getByRole('button', { name: /^(新建层|New layer)$/ }).click();
      return page.getByRole('menuitem', { name: /^(新建语音转写|New careful speech)(?:$| · )/ });
    };
    await (await voiceOption()).click();
    await expect.poll(async () => (await listLayers()).filter(layer => layer.modality === 'audio' && layer.contentType === 'transcription').length).toBe(1);
    const duplicateVoice = await voiceOption();
    await expect(duplicateVoice).toBeDisabled();
    await expect(duplicateVoice).not.toHaveAttribute('title');
    await expect(duplicateVoice).toHaveAttribute('aria-description', /此句段来源层已有对应的语音转写或口头翻译层|This segment source layer already has the corresponding voice transcription or oral translation layer/);
    await duplicateVoice.hover();
    await expect(page.locator('.jieyu-icon-tip')).toHaveText(/此句段来源层已有对应的语音转写或口头翻译层|This segment source layer already has the corresponding voice transcription or oral translation layer/);
    expect((await listLayers()).filter(layer => layer.modality === 'audio' && layer.contentType === 'transcription')).toHaveLength(1);
  } finally {
    await app.close();
    rmSync(copy, { recursive: true, force: true });
  }
}

test('point layer create edit move delete undo redo and reopen', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-point-flow-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  let app: ElectronApplication | undefined = await launch('point-flow');
  let again: ElectronApplication | undefined;
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await page.setViewportSize({ width: 1600, height: 1000 });
    await rememberChosenSession(app);
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    await openLayerHeaderMenu(page);
    await page.getByRole('button', { name: /^(新建层|New layer)$/ }).click();
    await page.getByRole('menuitem', { name: /^(新建点层|New point layer)$/ }).click();
    const pointLane = page.locator('.desktop-tx-lane.is-point');
    await expect(pointLane).toBeVisible();
    const sessionId = await chosenSessionId(app);
    const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
      page,
      sessionId,
      'manuscripts.list',
      {},
    );
    const manuscriptId = manuscripts.find((item) => item.title.und === 'Clip')?.id;
    if (!manuscriptId) throw new Error('clip manuscript missing');
    const layers = await desktopCall<{ id: string; contentType: string }[]>(page, sessionId, 'layers.list', {
      manuscriptId,
    });
    const pointLayer = layers.find((item) => item.contentType === 'point');
    if (!pointLayer) throw new Error('point layer missing');
    const textLayer = layers.find((item) => item.contentType === 'transcription');
    if (!textLayer) throw new Error('transcription layer missing');
    const beforeUnits = await desktopCall<
      { id: string; text: string; startMs: number; endMs: number }[]
    >(page, sessionId, 'units.list', { layerId: textLayer.id });
    const listPoints = () =>
      desktopCall<{ id: string; timeMs: number; label: string }[]>(page, sessionId, 'points.list', {
        layerId: pointLayer.id,
      });

    const track = pointLane.locator('.desktop-tx-point-track');
    const trackBox = await track.boundingBox();
    if (!trackBox) throw new Error('point track missing');
    await page.mouse.click(trackBox.x + 40, trackBox.y + trackBox.height / 2);
    await expect.poll(async () => (await listPoints()).length).toBe(1);
    const first = (await listPoints())[0];
    if (!first) throw new Error('created point missing');
    const labelInput = pointLane.locator('.desktop-tx-pin__input');
    await expect(labelInput).toBeVisible();
    await labelInput.fill('拍手');
    await labelInput.press('Enter');
    await expect.poll(async () => (await listPoints())[0]?.label).toBe('拍手');
    await expect(pointLane.locator(`.desktop-tx-pin[data-point-id="${first.id}"] .desktop-tx-pin__label`)).toHaveText(
      '拍手',
    );

    const pin = pointLane.locator(`.desktop-tx-pin[data-point-id="${first.id}"]`);
    const mark = pin.locator('.desktop-tx-pin__mark');
    await mark.click();
    expect((await listPoints())[0]?.timeMs).toBe(first.timeMs);
    await expect(labelInput).toHaveCount(0);
    await pin.locator('.desktop-tx-pin__label').click();
    await expect(labelInput).toBeVisible();
    await labelInput.press('Escape');
    await expect(labelInput).toHaveCount(0);
    await expect(pin).toHaveClass(/is-selected/);
    await page.keyboard.press('Escape');
    await expect(pin).not.toHaveClass(/is-selected/);
    await mark.click();
    const anchor = await page.evaluate(() => {
      const marker = document.querySelector('.desktop-tx-pin__mark')!.getBoundingClientRect();
      const guide = document.querySelector('.desktop-tx-point-guide')!.getBoundingClientRect();
      return Math.abs(marker.left + marker.width / 2 - guide.left);
    });
    expect(anchor).toBeLessThan(1);
    const guideReach = async () => {
      const reach = await page.evaluate((layerId) => {
        const guide = document.querySelector('.desktop-tx-point-guide')?.getBoundingClientRect();
        const lane = document.querySelector('.desktop-tx-lane.is-point')?.getBoundingClientRect();
        const wave = document.querySelector('.desktop-tx-wave')?.getBoundingClientRect();
        const above = document
          .querySelector(
            `.desktop-tx-lane[data-layer-id="${CSS.escape(layerId)}"], .desktop-tx-layer-strip[data-layer-id="${CSS.escape(layerId)}"]`,
          )
          ?.getBoundingClientRect();
        if (guide === undefined || lane === undefined || wave === undefined) return null;
        return {
          gap: Math.abs(guide.bottom - lane.top),
          topGap: Math.abs(guide.top - wave.top),
          height: guide.height,
          laneTop: lane.top,
          aboveBottom: above?.bottom ?? null,
        };
      }, textLayer.id);
      if (reach === null) throw new Error('point guide missing');
      return reach;
    };
    const beforeFold = await guideReach();
    expect(beforeFold.gap).toBeLessThan(1);
    expect(beforeFold.topGap).toBeLessThan(1);
    if (beforeFold.aboveBottom === null) throw new Error('layer above the point lane missing');
    expect(Math.abs(beforeFold.aboveBottom - beforeFold.laneTop)).toBeLessThan(2);
    await page
      .locator(`.desktop-tx-lane[data-layer-id="${textLayer.id}"] .desktop-tx-layer-name`)
      .click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^(收起该层|Collapse this layer)$/ }).click();
    await expect(page.locator(`.desktop-tx-layer-strip[data-layer-id="${textLayer.id}"]`)).toBeVisible();
    await expect.poll(async () => (await guideReach()).laneTop).toBeLessThan(beforeFold.laneTop - 16);
    const folded = await guideReach();
    expect(folded.gap).toBeLessThan(1);
    expect(folded.topGap).toBeLessThan(1);
    expect(folded.height).toBeLessThan(beforeFold.height - 16);
    await page
      .locator(`.desktop-tx-layer-strip[data-layer-id="${textLayer.id}"] .desktop-tx-layer-strip__body`)
      .click();
    await expect(page.locator(`.desktop-tx-lane[data-layer-id="${textLayer.id}"]`)).toBeVisible();
    await expect.poll(async () => (await guideReach()).gap).toBeLessThan(1);
    const restored = await guideReach();
    expect(Math.abs(restored.height - beforeFold.height)).toBeLessThan(1);
    expect(restored.topGap).toBeLessThan(1);
    const styleMenu = await openLayerHeaderMenu(page);
    await styleMenu.getByRole('button', { name: /^(样式|Style)$/ }).click();
    const fontSize = styleMenu.getByRole('spinbutton');
    await expect(pin).toHaveClass(/is-selected/);
    await fontSize.focus();
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Delete');
    expect((await listPoints()).map((point) => point.id)).toEqual([first.id]);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await mark.click();
    const markBox = await mark.boundingBox();
    if (!markBox) throw new Error('point marker missing');
    const startX = markBox.x + markBox.width / 2;
    const pointerY = markBox.y + markBox.height / 2;
    await page.mouse.move(startX, pointerY);
    await page.mouse.down();
    await page.mouse.move(startX + 30, pointerY, { steps: 3 });
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(pointLane.locator('.desktop-tx-pin.is-dragging')).toHaveCount(0);
    await expect(page.locator('.desktop-tx-pin__readout')).toHaveCount(0);
    expect((await listPoints())[0]?.timeMs).toBe(first.timeMs);

    await page.mouse.move(startX, pointerY);
    await page.mouse.down();
    await page.mouse.move(startX + 60, pointerY, { steps: 5 });
    await expect(page.locator('.desktop-tx-pin__readout')).toBeVisible();
    const readoutPlacement = await page.locator('.desktop-tx-pin__readout').evaluate((node) => {
      const rect = node.getBoundingClientRect();
      const lane = document.querySelector('.desktop-tx-lane.is-point')!.getBoundingClientRect();
      return {
        clippedByLane: node.closest('.desktop-tx-lane__body') !== null,
        bottom: rect.bottom,
        laneTop: lane.top,
      };
    });
    expect(readoutPlacement.clippedByLane).toBe(false);
    expect(readoutPlacement.bottom).toBeLessThanOrEqual(readoutPlacement.laneTop);
    await page.screenshot({ path: test.info().outputPath('point-drag.png') });
    await page.mouse.up();
    await expect(page.locator('.desktop-tx-pin__readout')).toHaveCount(0);
    await expect.poll(async () => (await listPoints())[0]?.timeMs).not.toBe(first.timeMs);
    const movedMs = (await listPoints())[0]?.timeMs;
    if (movedMs === undefined) throw new Error('moved point missing');

    await page.mouse.click(trackBox.x + 160, trackBox.y + trackBox.height / 2);
    await expect.poll(async () => (await listPoints()).length).toBe(2);
    const second = (await listPoints()).find((point) => point.id !== first.id);
    if (!second) throw new Error('second point missing');
    const secondInput = pointLane.locator(`.desktop-tx-pin[data-point-id="${second.id}"] .desktop-tx-pin__input`);
    await expect(secondInput).toBeVisible();
    await secondInput.fill('other');
    await secondInput.press('Enter');
    await expect.poll(async () => (await listPoints()).find((point) => point.id === second.id)?.label).toBe(
      'other',
    );

    const secondPin = pointLane.locator(`.desktop-tx-pin[data-point-id="${second.id}"]`);
    await secondPin.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^(删除点|Delete point)$/ }).click();
    await expect.poll(async () => (await listPoints()).map((point) => point.id)).toEqual([first.id]);

    await page.keyboard.press('Meta+z');
    await expect.poll(async () => (await listPoints()).length).toBe(2);
    await page.keyboard.press('Meta+Shift+z');
    await expect.poll(async () => (await listPoints()).map((point) => point.id)).toEqual([first.id]);

    expect(
      await desktopCall(page, sessionId, 'units.list', { layerId: textLayer.id }),
    ).toEqual(beforeUnits);
    expect((await listPoints())[0]).toMatchObject({ id: first.id, timeMs: movedMs, label: '拍手' });

    await app.close();
    app = undefined;
    again = await launch('point-flow-reopen');
    await stubFolderDialog(again, copy);
    const reopened = await again.firstWindow();
    await rememberChosenSession(again);
    await reopened.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(reopened.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    const nextSession = await chosenSessionId(again);
    expect(
      await desktopCall(reopened, nextSession, 'points.list', { layerId: pointLayer.id }),
    ).toEqual([
      expect.objectContaining({ id: first.id, timeMs: movedMs, label: '拍手' }),
    ]);
    await reopened.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(reopened.locator('.desktop-tx-lane.is-point')).toBeVisible();
    await expect(
      reopened.locator(`.desktop-tx-pin[data-point-id="${first.id}"] .desktop-tx-pin__label`),
    ).toHaveText('拍手');
  } finally {
    await app?.close();
    await again?.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

test('segment content cues preserve readable text and distinguish narrow, tiny and empty cards', async () => {
  if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
  const copy = mkdtempSync(join(tmpdir(), 'jieyu-text-cues-'));
  cpSync(folder, copy, { recursive: true });
  rmSync(join(copy, '.jieyu.lock'), { recursive: true, force: true });
  const app = await launch('text-cues');
  try {
    await stubFolderDialog(app, copy);
    const page = await app.firstWindow();
    await page.locator('main').getByRole('button', { name: openFolder }).click();
    await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
    await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
    await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
    const unitId = await page.locator('.desktop-tx-lane .timeline-annotation').filter({ hasText: 'two' }).first().getAttribute('data-unit-id');
    const card = page.locator(`.desktop-tx-lane .timeline-annotation[data-unit-id="${unitId}"]`).first();
    const mark = card.locator('.timeline-annotation-content-mark');
    const label = card.locator('.timeline-annotation-text');
    // Exact geometry isolates the label rules from the seed recording's duration.
    const width = async (px: number) => {
      await card.evaluate((node, value) => { (node as HTMLElement).style.width = `${value}px`; }, px);
    };
    await width(72);
    await expect(label).toHaveText('two');
    await expect(label).toHaveCSS('opacity', '1');
    await expect(mark).toBeHidden();
    await expect(label).toHaveCSS('--tx-text-fade', '0');
    await card.evaluate((node) => { (node as HTMLElement).style.fontSize = '64px'; });
    await expect(mark).toBeVisible();
    await card.evaluate((node) => { (node as HTMLElement).style.removeProperty('font-size'); });
    await expect(mark).toBeHidden();
    await width(16);
    await expect(mark).toBeVisible();
    await expect(mark.locator('i')).toHaveCount(3);
    await expect(label).toHaveCSS('opacity', '0');
    await expect(mark).toHaveCSS('width', '14px');
    await width(6);
    await expect(mark).toHaveCSS('width', '3px');
    await expect(mark).toHaveCSS('height', '12px');
    await expect(mark.locator('i').first()).toBeHidden();
    await card.focus();
    const tip = page.locator('.desktop-tx-text-tip');
    await expect(tip).toHaveText('two');
    await page.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);
    await expect(card).toBeFocused();
    // Editing always exposes the actual draft and never the decorative cue.
    await width(180);
    const input = card.locator('input');
    // The first click selects the segment. Wait for that state before opening the editor.
    await card.click();
    await expect(card).toHaveClass(/timeline-annotation-selected/);
    if (!(await input.isVisible())) await card.click();
    await expect(input).toBeVisible();
    await expect(mark).toHaveCount(0);
    await input.fill('A longer line of field notes that overflows the available space');
    await input.press('Escape');
    await expect(card.locator('input')).toHaveCount(0);
    // Escape restores the stored body; a real zoom must also remeasure the label.
    await expect(label).toHaveText('two');
    await openWaveformZoom(page);
    const slider = page.locator('.desktop-tx-zoom-slider');
    await card.evaluate((node) => { (node as HTMLElement).style.width = '100%'; });
    await slider.focus();
    await slider.press('Home');
    const before = await card.evaluate((node) => node.getBoundingClientRect().width);
    await slider.press('End');
    await expect.poll(() => card.evaluate((node) => node.getBoundingClientRect().width)).toBeGreaterThan(before);
    await expect(mark).toBeHidden();
    await slider.press('Home');
    await width(24);
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await expect(mark).toBeVisible();
    await page.screenshot({ path: '/tmp/jieyu-segment-content-cues-dark.png', animations: 'disabled' });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    await page.screenshot({ path: '/tmp/jieyu-segment-content-cues-light.png', animations: 'disabled' });
  } finally {
    await app.close();
    rmSync(copy, { recursive: true, force: true });
  }
});

test('transcription notes compact panel keeps overflow actions reachable in a long list', async () => {
  await run1b4Window('notes-long-list', async ({ page, session, layerId }) => {
    const unit = (await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId }))[0]!;
    for (let index = 0; index < 12; index++) await desktopCall(page, session, 'notes.editUnits', {
      unitIds: [unit.id], textLayerId: layerId, action: 'add', content: { en: `Note ${index}: ${'A long fieldwork note with wrapping text. '.repeat(5)}` },
    });
    const before = await desktopCall(page, session, 'notes.list', { unitId: unit.id });
    await open1b4(page);
    await page.locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${unit.id}"] .timeline-annotation-note-icon`).first().click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('button', { name: /^(Note actions|备注操作) · \d+$/ })).toHaveCount(12);
    await capturePanelThemes(dialog, 'long-notes');
    const prose = dialog.locator('.desktop-tx-notes__copy p').first();
    await expect(prose).toHaveCSS('font-size', '14px');
    await expect(prose).toHaveCSS('line-height', '24px');
    await expectThemeColor(prose, 'color', '--text-reading');
    await page.evaluate(() => document.documentElement.style.setProperty('--ui-font-scale', '1.25'));
    await expect(prose).toHaveCSS('font-size', '17.5px');
    await expect(prose).toHaveCSS('line-height', '30px');
    await page.evaluate(() => {
      document.documentElement.style.removeProperty('--ui-font-scale');
      document.documentElement.setAttribute('data-theme', 'dark');
    });
    await expectThemeColor(prose, 'color', '--text-reading');
    await page.screenshot({ path: test.info().outputPath('notes-reading-dark.png') });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    await dialog.getByRole('button', { name: /^(Note actions|备注操作) · 12$/ }).click();
    const menu = page.getByRole('menu');
    await expect(menu).toBeVisible();
    const box = await menu.boundingBox();
    if (!box) throw new Error('note menu geometry missing');
    expect(box.y).toBeGreaterThanOrEqual(8);
    expect(box.y + box.height).toBeLessThanOrEqual(992);
    const lastBody = await dialog.locator('.desktop-tx-notes__copy p').last().textContent();
    await page.screenshot({ path: test.info().outputPath('notes-long-list-menu.png') });
    await menu.getByRole('menuitem', { name: /^(Edit note|编辑备注)$/ }).click();
    await expect(dialog.getByRole('textbox')).toHaveValue(lastBody ?? '');
    const textarea = dialog.getByRole('textbox');
    await textarea.focus();
    await expect(textarea).toBeFocused();
    await expect(textarea).toHaveCSS('outline-style', 'none');
    await expect(textarea).toHaveCSS('border-width', '1px');
    await expectThemeColor(textarea, 'border-color', '--text-secondary');
    await page.screenshot({ path: '/tmp/jieyu-notes-input-focus.png' });
    await expect(textarea).toHaveCSS('box-shadow', /0px 0px 0px 3px$/);
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await expect(textarea).toHaveCSS('outline-style', 'none');
    await expectThemeColor(textarea, 'border-color', '--text-secondary');
    await page.screenshot({ path: '/tmp/jieyu-notes-input-focus-dark.png' });
    await dialog.getByRole('button', { name: /^(Cancel|取消)$/ }).click();
    await expect(dialog).toHaveCount(0);
    expect(await desktopCall(page, session, 'notes.list', { unitId: unit.id })).toEqual(before);
  });
});

test('speaker identity chip keeps names separate and yields to narrow segment text', async () => {
  await run1b4Window('speaker-identity-strip', async ({ page, session, layerId }) => {
    const unit = (await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId })).find(u => u.text === 'two')!;
    const speakerName = 'Alexandra Richardson';
    const speaker = await desktopCall<{ id: string }>(page, session, 'speakers.create', { operationId: globalThis.crypto.randomUUID(), name: speakerName });
    await desktopCall(page, session, 'speakers.assign', { unitIds: [unit.id], speakerId: speaker.id });
    await desktopCall(page, session, 'notes.editUnits', { unitIds: [unit.id], textLayerId: layerId, action: 'add', content: { en: 'Identity strip note' } });
    await open1b4(page);
    const card = page.locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${unit.id}"]`).first();
    const speakerLabel = card.getByTestId('speaker-name');
    const text = card.locator('.timeline-annotation-text');
    const setWidth = async (width: number) => { await card.evaluate((node, value) => { (node as HTMLElement).style.width = `${value}px`; (node as HTMLElement).style.minWidth = `${value}px`; (node as HTMLElement).style.maxWidth = `${value}px`; }, width); };
    await setWidth(260);
    await card.evaluate(n => { (n as HTMLElement).style.fontSize = '13px'; });
    await expect(speakerLabel).toHaveText(speakerName);
    await expect(speakerLabel).toHaveCSS('text-overflow', 'clip');
    const nameText = speakerLabel.locator('.timeline-annotation-speaker-name-text');
    await expect(nameText).toHaveCSS('--tx-text-fade', '0');
    await expect(nameText).toHaveCSS('text-overflow', 'clip');
    await expect(text).toHaveCSS('text-overflow', 'clip');
    await expect(speakerLabel).toHaveCSS('font-weight', '500');
    await expectThemeColor(nameText, 'background-color', '--desktop-tx-speaker-bg');
    const strip = await speakerLabel.boundingBox();
    const body = await text.boundingBox();
    const box = await card.boundingBox();
    if (!strip || !body || !box) throw new Error('identity strip geometry missing');
    expect(strip.width).toBeGreaterThan(96);
    expect(strip.height).toBeGreaterThan(0);
    expect(strip.height).toBeLessThan(box.height);
    expect(strip.x + strip.width).toBeLessThanOrEqual(body.x);
    await expect(card.locator('.timeline-annotation-note-icon')).toBeVisible();
    await page.screenshot({ path: '/tmp/jieyu-speaker-strip-light.png' });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await expectThemeColor(nameText, 'background-color', '--desktop-tx-speaker-bg');
    await page.screenshot({ path: '/tmp/jieyu-speaker-strip-dark.png' });
    await setWidth(95);
    await expect(speakerLabel).toBeHidden();
    await expect(card).toHaveAccessibleName(/Alexandra Richardson[\s\S]*two/);
    await card.focus();
    await expect(page.locator('.desktop-tx-text-tip')).toContainText(speakerName);
    await page.keyboard.press('Escape');
    await setWidth(96);
    await expect(speakerLabel).toBeHidden();
    await setWidth(260);
    const input = card.locator('.timeline-annotation-input');
    // The first click selects the segment. Wait for that state before opening the editor.
    await page.mouse.move(2, 2);
    await text.click();
    await expect(card).toHaveClass(/timeline-annotation-selected/);
    if (!(await input.isVisible())) await text.click();
    await expect(input).toBeVisible();
    await input.fill('this is a long overflowing segment that must fade while editing');
    await input.press('Home');
    await expect(input).not.toHaveCSS('mask-image', 'none');
    await expect(input).toHaveCSS('mask-origin', 'content-box');
    await expect(input).toHaveCSS('--tx-text-fade', '1');
    await page.screenshot({ path: '/tmp/jieyu-speaker-edit-fade.png' });
    await input.press('End');
    await expect(input).toHaveCSS('--tx-text-fade', '0');
    await input.fill('fit');
    await setWidth(600);
    await expect.poll(() => card.evaluate(node => {
      const strip = node.querySelector('.timeline-annotation-speaker-name')!.getBoundingClientRect();
      const editor = node.querySelector('.timeline-annotation-input')!.getBoundingClientRect();
      const box = node.getBoundingClientRect();
      return Math.max(Math.abs(strip.left - box.left - 5), Math.abs(editor.left - strip.right));
    }), { timeout: 5000 }).toBeLessThanOrEqual(2);
    await expect(input).toHaveCSS('--tx-text-fade', '0');
    await expect.poll(() => card.evaluate(node => {
      const strip = node.querySelector('.timeline-annotation-speaker-name')!.getBoundingClientRect();
      const editor = node.querySelector('.timeline-annotation-input')!.getBoundingClientRect();
      return editor.left - strip.right;
    })).toBeGreaterThanOrEqual(0);
    await page.keyboard.press('Escape');
  });
});

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`context menu scopes selection text editing and layer certainty ${locale}`, async () => {
    await run1b4Window(`context-menu-${locale}`, async ({ app, page, session, layerId }) => {
      const ids: string[] = [];
      for (let index = 0; index < 3; index++) ids.push((await desktopCall<{ id: string }>(page, session, 'units.create', {
        layerId, startMs: 1000 + index * 300, endMs: 1200 + index * 300, text: `context ${index}`,
      })).id);
      const manuscript = (await desktopCall<{ id: string; title: Record<string, string> }[]>(page, session, 'manuscripts.list', {})).find(row => row.title.und === 'Clip')!;
      const translation = await desktopCall<{ id: string }>(page, session, 'layers.create', { manuscriptId: manuscript.id, key: 'context-translation', name: { und: 'Context translation' }, tierType: 'symbolic-association', contentType: 'translation', hosts: [{ hostLayerId: layerId, preferred: true }] });
      await open1b4(page); await waitForAudio(page);
      const card = (id: string, layer = layerId) => page.locator(`[data-layer-id="${layer}"] .timeline-annotation[data-unit-id="${id}"]`).first();
      await card(ids[0]!).click(); await card(ids[1]!).click({ modifiers: ['Shift'] });
      await expect(card(ids[1]!)).toHaveAttribute('data-selection-member', 'true');
      await expectThemeColor(card(ids[1]!), 'background-color', '--tx-selection-member-bg');
      await expect(card(ids[0]!)).not.toHaveAttribute('data-selection-member', 'true');
      await page.screenshot({ path: test.info().outputPath(`row-multi-${locale}.png`) });
      await card(ids[2]!).click({ button: 'right' });
      await expect(card(ids[2]!)).toHaveClass(/timeline-annotation-selected/);
      await expect(card(ids[0]!)).not.toHaveClass(/timeline-annotation-selected/);
      await expect(card(ids[1]!)).not.toHaveClass(/timeline-annotation-selected/);
      await page.keyboard.press('Escape');
      await card(ids[0]!).click(); await card(ids[1]!).click({ modifiers: ['Shift'] });
      await card(ids[0]!).click({ button: 'right' });
      const split = page.getByRole('menuitem', { name: /^(Split segment|拆分句段)$/ });
      await expect(split).toHaveCount(0);
      await expect(page.locator('.context-menu').first()).toHaveCSS('width', '264px');
      await page.screenshot({ path: `/tmp/jieyu-context-disabled-${locale}.png` });
      await page.keyboard.press('Escape');
      await card(ids[0]!).click();
      await card(ids[0]!).focus(); await page.keyboard.press('Shift+F10');
      await expect(page.locator('.context-menu').first()).toBeVisible();
      await page.keyboard.press('Escape'); await expect(card(ids[0]!)).toBeFocused();
      const waveHandle = page.locator(`[data-wave-unit="${ids[0]}"]`).first();
      await waveHandle.click({ button: 'right' });
      await expect(page.getByTestId('desktop-wave-menu')).toBeVisible();
      await expect(page.getByRole('menuitem', { name: /^(Certainty|确信程度)$/ })).toHaveCount(0);
      await page.keyboard.press('Escape');
      await card(ids[0]!, translation.id).click({ button: 'right' });
      await expect(page.getByRole('menuitem', { name: /^(Interlocutor|会话人)$/ })).toBeVisible();
      await expect(page.getByRole('menuitem', { name: /^(Delete segment|删除句段)$/ })).toHaveCount(0);
      await page.getByRole('menuitem', { name: /^(Certainty|确信程度)$/ }).hover();
      await page.screenshot({ path: `/tmp/jieyu-context-certainty-${locale}.png` });
      await page.getByRole('menuitemradio', { name: /^(Certain|确定)$/ }).click();
      await expect.poll(async () => (await desktopCall<Unit[]>(page, session, 'units.list', { layerId: translation.id })).find(row => row.id === ids[0])?.selfCertainty).toBe('certain');
      expect((await desktopCall<Unit[]>(page, session, 'units.list', { layerId })).find(row => row.id === ids[0])?.selfCertainty).toBeNull();
      await card(ids[0]!).click(); await card(ids[0]!).click();
      const field = card(ids[0]!).locator('.timeline-annotation-input');
      await expect(field).toBeVisible();
      await app.evaluate(main => {
        const menu = main as unknown as { Menu: { prototype: { popup: (...args: unknown[]) => void } } };
        menu.Menu.prototype.popup = function (this: { items: { role?: string }[] }) {
          (globalThis as { contextEditRoles?: (string | undefined)[] }).contextEditRoles = this.items.map(item => item.role);
        };
      });
      await field.click({ button: 'right' });
      await expect(page.locator('.context-menu')).toHaveCount(0);
      await expect.poll(() => app.evaluate(() => (globalThis as { contextEditRoles?: string[] }).contextEditRoles ?? [])).toContain('paste');
      await page.keyboard.press('Escape');
      await page.setViewportSize({ width: 900, height: 650 });
      await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
      await card(ids[0]!).click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Certainty|确信程度)$/ }).hover();
      const panels = await page.locator('.context-menu').evaluateAll(nodes => nodes.map(node => {
        const box = node.getBoundingClientRect(); return { left: box.left, top: box.top, right: box.right, bottom: box.bottom };
      }));
      expect(panels).toHaveLength(2);
      for (const panel of panels) { expect(panel.left).toBeGreaterThanOrEqual(0); expect(panel.top).toBeGreaterThanOrEqual(0); expect(panel.right).toBeLessThanOrEqual(900); expect(panel.bottom).toBeLessThanOrEqual(650); }
      await page.screenshot({ path: `/tmp/jieyu-context-small-dark-${locale}.png` });
      await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
    }, [], locale);
  });
}

test('context menu host creation uses the clicked layer preferred host', async () => {
  await run1b4Window('context-host', async ({ page, session, layerId }) => {
    const manuscript = (await desktopCall<{ id: string; title: Record<string, string> }[]>(page, session, 'manuscripts.list', {})).find(row => row.title.und === 'Clip')!;
    const other = await desktopCall<{ id: string }>(page, session, 'layers.create', { manuscriptId: manuscript.id, key: 'context-host-b', name: { und: 'Context host B' }, tierType: 'time-aligned', contentType: 'transcription' });
    const translation = await desktopCall<{ id: string }>(page, session, 'layers.create', { manuscriptId: manuscript.id, key: 'context-host-tr', name: { und: 'Context multi host' }, tierType: 'symbolic-association', contentType: 'translation', hosts: [{ hostLayerId: layerId, preferred: false }, { hostLayerId: other.id, preferred: true }] });
    await open1b4(page);
    const header = page.locator(`[data-layer-id="${translation.id}"] .desktop-tx-layer-label`).first();
    await header.click({ button: 'right' });
    await page.getByRole('button', { name: 'New layer', exact: true }).click();
    const create = page.getByRole('menuitem', { name: /New translation layer.*Context host B/ });
    await expect(create).toBeVisible(); await create.click();
    await expect.poll(async () => (await desktopCall<{ id: string; key: string }[]>(page, session, 'layers.list', { manuscriptId: manuscript.id })).filter(row => row.id !== translation.id && row.key.startsWith('tl-')).length).toBe(1);
    const created = (await desktopCall<{ id: string; key: string }[]>(page, session, 'layers.list', { manuscriptId: manuscript.id })).find(row => row.id !== translation.id && row.key.startsWith('tl-'))!;
    const links = await desktopCall<{ layerId: string; hostLayerId: string; isPreferred: boolean }[]>(page, session, 'layers.listLinks', { manuscriptId: manuscript.id });
    expect(links.filter(link => link.layerId === created.id)).toEqual([expect.objectContaining({ hostLayerId: other.id, isPreferred: true })]);
    await header.click({ button: 'right' });
    await page.getByRole('button', { name: 'New layer', exact: true }).click();
    await page.getByRole('menuitem', { name: /New careful speech.*Context host B/ }).click();
    await expect.poll(async () => (await desktopCall<{ id: string; modality: string }[]>(page, session, 'layers.list', { manuscriptId: manuscript.id })).filter(layer => layer.modality === 'audio').length).toBe(1);
    const audio = (await desktopCall<{ id: string; modality: string }[]>(page, session, 'layers.list', { manuscriptId: manuscript.id })).find(layer => layer.modality === 'audio')!;
    expect((await desktopCall<{ layerId: string; hostLayerId: string; isPreferred: boolean }[]>(page, session, 'layers.listLinks', { manuscriptId: manuscript.id })).filter(link => link.layerId === audio.id)).toEqual([expect.objectContaining({ hostLayerId: other.id, isPreferred: true })]);
    await header.click({ button: 'right' });
    await page.getByRole('button', { name: 'New layer', exact: true }).click();
    const unavailable = page.getByRole('menuitem', { name: /New careful speech.*Context host B/ });
    await expect(unavailable).toBeDisabled();
    await expect(unavailable).not.toHaveAttribute('title');
    const reason = await unavailable.getAttribute('aria-description');
    expect(reason).toBeTruthy();
    expect(await unavailable.textContent()).not.toContain(reason);
    await expect(unavailable.locator('small')).toHaveCount(0);
    await unavailable.hover();
    const tip = page.locator('.jieyu-icon-tip');
    await expect(tip).toBeVisible();
    await expect(tip).toHaveText(reason!);
    await expect(tip).toHaveCSS('font-size', '12px');
    await expect(tip).toHaveCSS('border-radius', '8px');
    const tipBox = await tip.boundingBox();
    if (!tipBox) throw new Error('tooltip geometry missing');
    await page.mouse.move(tipBox.x + tipBox.width / 2, tipBox.y + tipBox.height / 2);
    await expect(tip).toBeVisible();
    expect(await tip.evaluate(node => {
      const box = node.getBoundingClientRect();
      return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) !== node;
    })).toBe(true);
    await page.screenshot({ path: '/tmp/jieyu-designed-menu-reason.png' });
    await page.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);
    await expect(unavailable).toBeVisible();
    await unavailable.focus();
    await expect(tip).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(tip).toHaveCount(0);
    await expect(unavailable).toBeFocused();
    await page.keyboard.press('Escape');
  });
});

test('mixed timeline selection clears only the two visible translation cells', async () => {
  await run1b4Window('mixed-translation', async ({ page, session, layerId }) => {
    const read = (id: string) =>
      desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId: id });
    const manuscript = (await desktopCall<{ id: string; title: { und: string } }[]>(
      page, session, 'manuscripts.list', {},
    )).find(item => item.title.und === 'Clip')!;
    await desktopCall(page, session, 'units.createUntimed', {
      layerId, afterIds: [(await read(layerId))[0]!.id], texts: ['pending'],
    });
    const translation = await desktopCall<{ id: string }>(page, session, 'layers.create', {
      manuscriptId: manuscript.id, key: 'mixed-translation', name: { und: 'Translation' },
      tierType: 'symbolic-association', contentType: 'translation', hosts: [{ hostLayerId: layerId }],
    });
    for (const unit of await read(layerId))
      await desktopCall(page, session, 'units.updateText', {
        unitId: unit.id, textLayerId: translation.id, text: 'translated ' + unit.text,
      });
    const original = await read(layerId);
    const pending = (await read(translation.id))[1]!;
    await open1b4(page);
    const row = page.locator(`[data-layer-id="${translation.id}"] .timeline-annotation[data-unit-id]`);
    await expect(row).toHaveCount(2);
    await row.first().click();
    await row.last().click({ modifiers: ['Shift'] });
    await expect(page.getByTestId('desktop-transcription-status')).toContainText('2 segments selected');
    await row.first().click();
    await row.first().press('Shift+ArrowRight');
    await expect(row.last()).toBeFocused();
    await expect(row.last()).toHaveAccessibleDescription(/Selected: 2 segment/);
    await capturePanelThemes(page.locator('.desktop-tx-workspace'), 'mixed-translation-selection', {
      target: row.last(),
      inset: false,
    });
    await row.last().click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^Clear “/ }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Clear this layer’s text and drafts' }).click();
    await expect.poll(async () => (await read(translation.id)).map(unit => unit.text))
      .toEqual(['', 'translated pending', '']);
    expect((await read(translation.id))[1]).toEqual(pending);
    expect(await read(layerId)).toEqual(original);
  });
});

test('mixed timeline playback keys on pending and point buttons never activate the button', async () => {
  await run1b4Window('mixed-playback', async ({ page, session, layerId }) => {
    const manuscript = (await desktopCall<{ id: string; title: { und: string } }[]>(
      page, session, 'manuscripts.list', {},
    )).find(item => item.title.und === 'Clip')!;
    const units = await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId });
    await desktopCall(page, session, 'units.createUntimed', {
      layerId, afterIds: [units[0]!.id], texts: ['pending'],
    });
    const events = await desktopCall<{ id: string }>(page, session, 'layers.create', {
      manuscriptId: manuscript.id, key: 'mixed-point', name: { und: 'Events' },
      tierType: 'time-aligned', contentType: 'point',
    });
    await desktopCall(page, session, 'points.create', { layerId: events.id, timeMs: 180, label: 'Event' });
    await open1b4(page);
    const audio = transcriptionMedia(page);
    await audio.evaluate((el: HTMLMediaElement) => { el.muted = true; });
    const paused = () => audio.evaluate((el: HTMLMediaElement) => el.paused);
    for (const selector of ['.desktop-tx-alignment-content', '.desktop-tx-pin__mark']) {
      const card = page.locator(selector);
      await page.keyboard.press('Tab');
      await card.focus();
      await expect(card).toHaveAttribute('aria-pressed', 'true');
      await page.keyboard.press('Shift+Space');
      await expect(card).toBeFocused();
      expect(await paused()).toBe(true);
      await page.keyboard.press('Space');
      await expect.poll(paused, { timeout: 3000 }).toBe(false);
      await page.keyboard.press('Space');
      await expect.poll(paused).toBe(true);
      await expect(card).toBeFocused();
      await expect(page.locator('.desktop-tx-alignment-editor,.desktop-tx-pin__input')).toHaveCount(0);
    }
  });
});

test('context menu waveform delete remains a unit delete on an active translation layer', async () => {
  await run1b4Window('context-delete', async ({ page, session, layerId }) => {
    const manuscript = (await desktopCall<{ id: string; title: Record<string, string> }[]>(page, session, 'manuscripts.list', {})).find(row => row.title.und === 'Clip')!;
    const tr = await desktopCall<{ id: string }>(page, session, 'layers.create', { manuscriptId: manuscript.id, key: 'context-delete-tr', name: { und: 'Deletion scope translation' }, tierType: 'symbolic-association', contentType: 'translation', hosts: [{ hostLayerId: layerId, preferred: true }] });
    const unit = await desktopCall<{ id: string }>(page, session, 'units.create', { layerId, startMs: 1700, endMs: 1900, text: 'scope original' });
    await desktopCall(page, session, 'units.updateText', { unitId: unit.id, textLayerId: tr.id, text: 'scope translation' });
    await open1b4(page); await waitForAudio(page);
    await page.locator(`[data-layer-id="${tr.id}"] .desktop-tx-layer-name`).first().click();
    const card = page.locator(`[data-layer-id="${tr.id}"] .timeline-annotation[data-unit-id="${unit.id}"]`).first();
    await card.click();
    await page.locator(`[data-wave-unit="${unit.id}"]`).first().click({ button: 'right' });
    await page.getByTestId('desktop-wave-menu').getByRole('menuitem', { name: 'Delete segment', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await capturePanelThemes(dialog, 'edge-delete-segment');
    await dialog.getByRole('button', { name: 'Delete segment', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(async () => (await desktopCall<Unit[]>(page, session, 'units.list', { layerId })).some(row => row.id === unit.id)).toBe(false);
    expect((await desktopCall<Unit[]>(page, session, 'units.list', { layerId: tr.id })).some(row => row.id === unit.id)).toBe(false);
    await page.keyboard.press('Meta+z');
    await expect.poll(async () => (await desktopCall<Unit[]>(page, session, 'units.list', { layerId })).find(row => row.id === unit.id)?.text).toBe('scope original');
    expect((await desktopCall<Unit[]>(page, session, 'units.list', { layerId: tr.id })).find(row => row.id === unit.id)?.text).toBe('scope translation');
  });
});

test('context menu empty merge submits without preview', async () => {
  await run1b4Window('context-empty-merge', async ({ page, session, layerId }) => {
    const first = await desktopCall<{ id: string }>(page, session, 'units.create', { layerId, startMs: 1000, endMs: 1200, text: '' });
    const second = await desktopCall<{ id: string }>(page, session, 'units.create', { layerId, startMs: 1200, endMs: 1400, text: '' });
    await open1b4(page); await waitForAudio(page);
    const card = page.locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${first.id}"]`).first();
    await card.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^(Merge with the next|向后合并)$/ }).click();
    await expect.poll(() => desktopCall(page, session, 'units.get', { id: second.id })).toBeNull();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    const merged = (await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId })).filter(unit => unit.startMs === 1000 && unit.endMs === 1400);
    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({ text: '' });
  });
});

test('context menu unassigned merge stops at an assigned segment', async () => {
  await run1b4Window('context-unassigned-stop', async ({ page, session, layerId }) => {
    const ids: string[] = [];
    for (let index = 0; index < 3; index++) ids.push((await desktopCall<{ id: string }>(page, session, 'units.create', { layerId, startMs: 1000 + index * 200, endMs: 1200 + index * 200, text: '' })).id);
    const speaker = await desktopCall<{ id: string }>(page, session, 'speakers.create', { operationId: globalThis.crypto.randomUUID(), name: 'Middle speaker' });
    await desktopCall(page, session, 'speakers.assign', { speakerId: speaker.id, unitIds: [ids[1]] });
    const before = await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId });
    await open1b4(page); await waitForAudio(page);
    await page.locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${ids[0]}"]`).first().click({ button: 'right' });
    const merge = page.getByRole('menuitem', { name: /^(Merge with the next|向后合并)$/ });
    await expect(merge).toBeDisabled();
    await merge.click({ force: true });
    await expect(page.getByRole('dialog')).toHaveCount(0);
    expect(await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId })).toEqual(before);
  });
});

test('recording controls reserve the speaker identity strip', async () => {
  await run1b4Window('recording-speaker-strip', async ({ page, session, layerId }) => {
    const unit = (await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId })).find(row => row.text === 'two')!;
    const speaker = await desktopCall<{ id: string }>(page, session, 'speakers.create', { operationId: globalThis.crypto.randomUUID(), name: 'Aikhenvald 11' });
    await desktopCall(page, session, 'speakers.assign', { speakerId: speaker.id, unitIds: [unit.id] });
    const pair = await desktopCall<{ audioLayerId: string }>(page, session, 'recordings.createPair', { hostLayerId: layerId, kind: 'voice', audioName: { und: 'Recording' }, textName: { und: 'Interpretation' } });
    await open1b4(page);
    const card = page.locator(`[data-layer-id="${pair.audioLayerId}"] .timeline-annotation[data-unit-id="${unit.id}"]`).first();
    for (const width of [100, 160, 260]) {
      await card.evaluate((node, value) => { (node as HTMLElement).style.width = `${value}px`; }, width);
      await expect(card.getByTestId('speaker-name')).toBeVisible();
      await expect.poll(() => card.evaluate(node => {
        const label = node.querySelector('.timeline-annotation-speaker-name')!.getBoundingClientRect();
        const controls = node.querySelector('.timeline-translation-audio-controls')!.getBoundingClientRect();
        return controls.left - label.right;
      })).toBeGreaterThanOrEqual(-1);
    }
    await page.screenshot({ path: '/tmp/jieyu-recording-speaker-strip.png' });
  });
});

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`certainty C badges and note keyboard focus match hover ${locale}`, async () => {
    await run1b4Window('certainty-c', async ({ page, session, layerId }) => {
      const unit = (await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId })).find(u => u.text === 'two')!;
      await desktopCall(page, session, 'units.setCertainty', { unitIds: [unit.id], textLayerId: layerId, value: 'certain' });
      await desktopCall(page, session, 'notes.editUnits', { unitIds: [unit.id], textLayerId: layerId, action: 'add', content: { und: 'Keyboard note' } });
      await open1b4(page);
      const card = page.locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${unit.id}"]`).first();
      const note = card.locator('.timeline-annotation-note-icon');
      const color = (token: string) => note.evaluate((n, token) => {
        const probe = document.createElement('span');
        probe.style.color = `var(${token})`;
        n.parentElement!.append(probe);
        const value = getComputedStyle(probe).color;
        probe.remove();
        return value;
      }, token);
      for (const theme of ['light', 'dark']) {
        await page.evaluate(theme => document.documentElement.dataset.theme = theme, theme);
        await page.mouse.move(0, 0);
        const idle = await color('--border-control'), emphasized = await color('--secondary');
        await expect(note).toHaveCSS('color', idle);
        await note.hover();
        await page.mouse.down();
        await page.screenshot({ path: test.info().outputPath(`note-pointer-${locale}-${theme}.png`) });
        await expect(note).toHaveCSS('outline-style', 'none');
        await page.mouse.up();
        await expect(page.getByRole('dialog')).toContainText('Keyboard note');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await note.focus();
        await page.keyboard.press('Shift+Tab');
        await page.keyboard.press('Tab');
        await expect(note).toBeFocused();
        await expect(note).toHaveCSS('color', emphasized);
        await expect(note).toHaveCSS('outline-style', 'solid');
        await expect(note).toHaveCSS('outline-color', await color('--focus-color'));
        // CSS declares 1.5px; Linux Electron may report the used outline-width as 1px.
        const expectedOutlineWidth = await page.evaluate(() => {
          const probe = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
          probe.setAttribute('viewBox', '0 0 16 16');
          probe.style.outline = '1.5px solid';
          document.body.append(probe);
          const width = getComputedStyle(probe).outlineWidth;
          probe.remove();
          return width;
        });
        await expect(note).toHaveCSS('outline-width', expectedOutlineWidth);
        await note.press('Enter');
        await expect(page.getByRole('dialog')).toContainText('Keyboard note');
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await page.getByRole('link', { name: /^(Project|项目)$/ }).focus();
        await note.hover();
        await expect(note).toHaveCSS('color', emphasized);
        await card.click({ button: 'right' });
        await page.getByRole('menuitem', { name: /^(Certainty|确信程度)$/ }).hover();
        const certain = page.getByRole('menuitemradio', { name: /^Certain|^确定/ });
        await expect(certain).toHaveAttribute('aria-checked', 'true');
        await expect(certain.locator('svg.lucide-check')).toHaveCSS('width', '12px');
        await expect(certain.locator('svg.lucide-check')).toHaveCSS('stroke-width', '2.4px');
        await expect(certain.locator('.self-certainty-badge')).toHaveCSS('color', idle);
        await expect(certain.locator('circle')).toHaveCount(0);
        await page.screenshot({ path: test.info().outputPath(`certainty-c-${locale}-${theme}.png`) });
        await page.keyboard.press('Escape');
        await page.keyboard.press('Escape');
      }
    }, [], locale);
  });
}

test('segment widgets scale with typography and preserve text and drag cancellation', async () => {
  await run1b4Window('segment-widgets', async ({ page, session, layerId }) => {
    const unit = (await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId })).find(u => u.text === 'two')!;
    await desktopCall(page, session, 'layers.setStyle', { id: layerId, orthographyId: null, displayFont: null, displayFontSize: 13, displayBold: false, displayItalic: false });
    await desktopCall(page, session, 'notes.editUnits', { unitIds: [unit.id], textLayerId: layerId, action: 'add', content: { en: 'Widget note' } });
    await open1b4(page);
    const card = page.locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${unit.id}"]`).first();
    await card.click({ button: 'right' });
    await page.getByRole('menuitem', { name: /^(Certainty|确信程度)$/ }).hover();
    await page.getByRole('menuitemradio', { name: /^Certain|^确定/ }).click();
    const certainty = card.locator('.timeline-annotation-self-certainty');
    const note = card.locator('.timeline-annotation-note-icon');
    await card.evaluate(n => { (n as HTMLElement).style.width = '400px'; });
    await card.dblclick();
    const editor = card.locator('.timeline-annotation-input');
    await expect(certainty).toBeHidden();
    await expect(note).toBeHidden();
    await editor.fill('This test is a trial test and the note must never cover these words');
    await editor.press('Tab');
    await expect.poll(async () => (await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId })).find(u => u.id === unit.id)?.text).toContain('trial test');
    await editor.press('Escape');
    await expect(card.locator('.timeline-annotation-text')).toBeVisible();
    await expect(certainty).toBeVisible();
    await expect(note).toBeVisible();
    const geometry = async (font: number, width = 400, height = 100) => {
      await card.evaluate((n, values) => Object.assign((n as HTMLElement).style, { fontSize: `${values.font}px`, width: `${values.width}px`, height: `${values.height}px`, bottom: 'auto' }), { font, width, height });
    };
    for (const [font, icon, hit] of [[6.5, 10.5, 24], [13, 12, 24], [26, 15, 30], [52, 18, 36]]) {
      await geometry(font!);
      await expect(certainty).toHaveCSS('width', `${icon}px`);
      await expect(note).toHaveCSS('width', `${hit}px`);
      const noteBox = await note.boundingBox();
      expect(noteBox!.height).toBeGreaterThanOrEqual(24);
      const certaintyBox = await certainty.boundingBox();
      expect(Math.abs(certaintyBox!.x + certaintyBox!.width / 2 - noteBox!.x - noteBox!.width / 2)).toBeLessThan(1);
      await expect(card.locator('.timeline-annotation-text')).toHaveCSS('mask-clip', /^content-box(?:, content-box)*$/);
      expect(await note.evaluate(n => parseFloat(getComputedStyle(n).width) - 2 * parseFloat(getComputedStyle(n).paddingLeft))).toBe(icon);
    }

    for (const [font, height, stacked] of [[13, 48, false], [13, 54, true], [26, 60, false], [26, 66, true], [52, 70, false], [52, 80, true]] as const) {
      await geometry(font, 400, height);
      const a = (await certainty.boundingBox())!, b = (await note.boundingBox())!;
      if (stacked) {
        expect(Math.abs(a.x + a.width / 2 - b.x - b.width / 2)).toBeLessThan(1);
        expect(a.y + a.height + 3).toBeLessThanOrEqual(b.y);
      } else {
        expect(a.x + a.width).toBeLessThanOrEqual(b.x);
      }
      expect(b.height).toBeGreaterThanOrEqual(24);
    }
    await geometry(52);

    const edgeBoxes = await card.evaluate(n => {
      const note = n.querySelector('.timeline-annotation-note-icon')!.getBoundingClientRect();
      const edge = n.querySelector('.timeline-annotation-resize-handle-end')!.getBoundingClientRect();
      return { noteEnd: note.right, edgeStart: edge.left, edgeWidth: edge.width };
    });
    expect(edgeBoxes.edgeWidth).toBe(6);
    expect(edgeBoxes.noteEnd).toBeLessThanOrEqual(edgeBoxes.edgeStart);
    await geometry(13, 220, 38);
    await expect(certainty).toHaveCSS('width', '12px');
    await expect(note).toBeVisible();
    const status = await card.evaluate(n => {
      const a = n.querySelector('.timeline-annotation-self-certainty')!.getBoundingClientRect();
      const b = n.querySelector('.timeline-annotation-note-icon')!.getBoundingClientRect();
      return { certaintyEnd: a.right, noteStart: b.left };
    });
    expect(status.certaintyEnd).toBeLessThanOrEqual(status.noteStart);
    await geometry(13, 128, 38);
    await expect(note).toBeHidden();
    await expect(certainty).toBeVisible();
    await geometry(13, 80, 38);
    await expect(certainty).toBeHidden();
    await expect(card.locator('.timeline-annotation-text')).toHaveCSS('padding-inline-end', '8px');
    await geometry(26, 400, 38);
    await expect(certainty).toHaveCSS('width', '15px');
    await expect(note).toHaveCSS('width', '30px');
    const bodyBox = await card.locator('.timeline-annotation-text').boundingBox();
    const cardBox = await card.boundingBox();
    expect(bodyBox!.y).toBeGreaterThanOrEqual(cardBox!.y);
    expect(bodyBox!.y + bodyBox!.height).toBeLessThanOrEqual(cardBox!.y + cardBox!.height);
    await page.screenshot({ path: '/tmp/jieyu-segment-widgets-light.png' });
    await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
    await page.screenshot({ path: '/tmp/jieyu-segment-widgets-dark.png' });
    await card.evaluate(n => { for (const key of ['width', 'height', 'bottom']) (n as HTMLElement).style.removeProperty(key); (n as HTMLElement).style.fontSize = '13px'; });
    const lane = card.locator('xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " desktop-tx-lane ")][1]');
    const handle = lane.locator('.desktop-tx-lane-resize');
    const original = await lane.boundingBox();
    const grip = await handle.boundingBox();
    if (!original || !grip) throw new Error('lane resize geometry missing');
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2 + 54, { steps: 4 });
    await expect(certainty).toHaveCSS('width', '15px');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(certainty).toHaveCSS('width', '12px');
    expect((await lane.boundingBox())!.height).toBe(original.height);
    const nextGrip = await handle.boundingBox();
    await page.mouse.move(nextGrip!.x + nextGrip!.width / 2, nextGrip!.y + nextGrip!.height / 2);
    await page.mouse.down();
    await page.mouse.move(nextGrip!.x + nextGrip!.width / 2, nextGrip!.y + nextGrip!.height / 2 + 54, { steps: 4 });
    await page.mouse.up();
    await expect(card).toHaveCSS('font-size', '26px');
    await card.evaluate(n => { (n as HTMLElement).style.width = '400px'; });
    await expect(note).toBeVisible();
    await expect(note).toHaveCSS('width', '30px');
    expect(await note.evaluate(n => {
      const r = n.getBoundingClientRect();
      return [[1, 1], [r.width - 1, 1], [1, r.height - 1], [r.width - 1, r.height - 1]].map(([x, y]) => {
        const top = document.elementFromPoint(r.x + x!, r.y + y!);
        return top === n || n.contains(top) ? true : { target: top?.outerHTML.slice(0, 250), rect: [r.x,r.y,r.width,r.height] };
      });
    })).toEqual([true, true, true, true]);
    await expect(certainty).toHaveCSS('width', '15px');
    const manuscripts = await desktopCall<{ id: string }[]>(page, session, 'manuscripts.list', {});
    const stored = await desktopCall<{ id: string; laneHeight: number; displayFontSize: number }[]>(page, session, 'layers.list', { manuscriptId: manuscripts[0]!.id });
    expect(stored.find(l => l.id === layerId)).toMatchObject({ laneHeight: 108, displayFontSize: 26 });
  });
});

test('segment widgets keep narrow overlap cycling above lane clipping', async () => {
  await run1b4Window('widget-cycle', async ({ page, session, layerId }) => {
    const unit = (await desktopCall<ListedUnit[]>(page, session, 'units.list', { layerId })).find(u => u.text === 'two')!;
    const a = await desktopCall<{ id: string }>(page, session, 'speakers.create', { operationId: globalThis.crypto.randomUUID(), name: 'Ada' });
    const b = await desktopCall<{ id: string }>(page, session, 'speakers.create', { operationId: globalThis.crypto.randomUUID(), name: 'Bai' });
    await desktopCall(page, session, 'speakers.assign', { unitIds: [unit.id], speakerId: a.id });
    const overlap = await desktopCall<{ id: string }>(page, session, 'units.create', { layerId, startMs: unit.startMs, endMs: unit.endMs, text: 'overlap' });
    await desktopCall(page, session, 'speakers.assign', { unitIds: [overlap.id], speakerId: b.id });
    await desktopCall(page, session, 'notes.editUnits', { unitIds: [unit.id, overlap.id], textLayerId: layerId, action: 'add', content: { en: 'Overlap widget note' } });
    await open1b4(page);
    const track = page.locator(`.desktop-tx-lane__track[data-layer-id="${layerId}"]`);
    // Speaker-lane chrome hosts cycle + expand as TimelineOverlapControls (not the legacy badge).
    const controls = track.locator('.timeline-annotation-overlap-controls:visible').first();
    const cycle = controls.locator('.timeline-overlap-cycle');
    await expect(cycle).toBeVisible();
    const card = controls.locator('xpath=..');
    // Open the segment menu without hit-testing the overlap buttons inside the narrow card.
    await card.press('Shift+F10');
    await page.getByRole('menuitem', { name: /^(Certainty|确信程度)$/ }).hover();
    await page.getByRole('menuitemradio', { name: /^Certain|^确定/ }).click();
    await card.evaluate(n => Object.assign((n as HTMLElement).style, { width: '400px', height: '38px', bottom: 'auto' }));
    const statusBoxes = await card.evaluate(n => {
      const boxes = ['.timeline-annotation-overlap-controls', '.timeline-annotation-self-certainty', '.timeline-annotation-note-icon'].map(s => n.querySelector(s)!.getBoundingClientRect()).sort((a,b) => a.left - b.left);
      const text = n.querySelector('.timeline-annotation-text')!;
      return { controlStart: boxes[0]!.left, textEnd: text.getBoundingClientRect().right - parseFloat(getComputedStyle(text).paddingInlineEnd), separate: boxes.every((box, i) => i === 0 || boxes[i-1]!.right <= box.left) };
    });
    expect(statusBoxes.separate).toBe(true);
    expect(statusBoxes.textEnd).toBeLessThanOrEqual(statusBoxes.controlStart);

    await card.evaluate(n => Object.assign((n as HTMLElement).style, { width: '48px', height: '20px', bottom: 'auto' }));
    await card.focus();
    await expect.poll(() => controls.evaluate(n => n.matches(':popover-open'))).toBe(true);
    await card.evaluate(n => {
      const parent = n.parentElement!.getBoundingClientRect();
      (n as HTMLElement).style.left = `${window.innerWidth - parent.left - 48}px`;
    });
    await expect.poll(() => controls.evaluate(n => n.getBoundingClientRect().left)).toBeGreaterThan(1440);
    expect(await controls.evaluate(n => n.getBoundingClientRect().right)).toBeLessThanOrEqual(1592);
    await page.screenshot({ path: '/tmp/jieyu-segment-widget-edge.png' });
    await page.keyboard.down('Alt');
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect(track.locator('.timeline-annotation-overlap-controls[popover]')).toHaveCount(0);
    await page.keyboard.up('Alt');
    await expect.poll(() => controls.evaluate(n => n.matches(':popover-open'))).toBe(true);
    const front = () => track.locator('.timeline-annotation').evaluateAll(nodes => nodes.filter(n => (n as HTMLElement).style.zIndex === '3').map(n => n.getAttribute('data-unit-id')));
    const before = await front();
    const box = await cycle.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(24);
    expect(box!.height).toBeGreaterThanOrEqual(24);
    expect(await cycle.evaluate(n => { const r = n.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return top === n || n.contains(top); })).toBe(true);
    await cycle.click();
    await expect.poll(front).not.toEqual(before);
    await expect(track.locator('.timeline-annotation-overlap-controls:visible')).toHaveCount(1);
    await page.screenshot({ path: '/tmp/jieyu-segment-widget-cycle.png' });
  });
});

test('segment widgets keep a tiny recording stop reachable in an external action bar', async () => {
  await run1b4Window('widget-recording', async ({ page, session, layerId }) => {
    const pair = await desktopCall<{ audioLayerId: string }>(page, session, 'recordings.createPair', { hostLayerId: layerId, kind: 'oral', audioName: { und: 'Widget audio' }, textName: { und: 'Widget text' } });
    await open1b4(page);
    const row = page.locator(`.desktop-tx-lane[data-layer-id="${pair.audioLayerId}"]`);
    const record = row.getByRole('button', { name: /^(Start recording translation|开始录音翻译)$/ }).first();
    await record.click();
    const stop = row.locator('.timeline-translation-audio-btn-recording').first();
    await expect(stop).toBeVisible();
    const card = stop.locator('xpath=ancestor::div[contains(concat(" ", normalize-space(@class), " "), " timeline-annotation ")][1]');

    await card.evaluate(n => Object.assign((n as HTMLElement).style, { fontSize: '26px', width: '400px', height: '100px', bottom: 'auto' }));
    await expect(stop).toHaveCSS('height', '30px');
    await expect(card.locator('.timeline-translation-audio-btn .jieyu-icon').first()).toHaveCSS('width', '20px');
    await card.evaluate(n => Object.assign((n as HTMLElement).style, { width: '32px', height: '20px', bottom: 'auto' }));
    const bar = card.locator('.oral-clip-bar');
    await expect.poll(() => bar.evaluate(n => n.matches(':popover-open'))).toBe(true);
    const box = await stop.boundingBox();
    expect(box!.width).toBeGreaterThanOrEqual(24);
    expect(box!.height).toBeGreaterThanOrEqual(24);
    expect(await stop.evaluate(n => { const r = n.getBoundingClientRect(); const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return top === n || n.contains(top); })).toBe(true);
    await page.screenshot({ path: '/tmp/jieyu-segment-widget-stop.png' });
    await expect(card.locator('.oral-clip-time')).not.toHaveText(/^(0:00|00:00)$/);
    await stop.click();
    await expect(row.locator('.timeline-translation-audio-controls-recording')).toHaveCount(0);
    await expect.poll(async () => (await desktopCall<unknown[]>(page, session, 'recordings.list', { layerId: pair.audioLayerId })).length).toBeGreaterThan(0);
  }, ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream']);
});

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`certainty Lucide badges match the adopted design ${locale}`, async () => {
    await run1b4Window(`certainty-lucide-${locale}`, async ({ page, session, layerId }) => {
      const values = ['certain', 'uncertain', 'not_understood'];
      const ids: string[] = [];
      for (let index = 0; index < values.length; index++) {
        const unit = await desktopCall<{ id: string }>(page, session, 'units.create', { layerId, startMs: 1000 + index * 250, endMs: 1200 + index * 250, text: `Certainty ${index}` });
        ids.push(unit.id);
        await desktopCall(page, session, 'units.setCertainty', { unitIds: [unit.id], textLayerId: layerId, value: values[index] });
      }
      await desktopCall(page, session, 'layers.setStyle', { id: layerId, orthographyId: null, displayFont: null, displayFontSize: 13, displayBold: false, displayItalic: false });
      await open1b4(page);
      const card = (index: number) => page.locator(`[data-layer-id="${layerId}"] .timeline-annotation[data-unit-id="${ids[index]}"]`).first();
      await openWaveformZoom(page);
      await page.getByTestId('desktop-zoom').getByRole('slider').fill('500');
      await expect.poll(async () => (await card(0).boundingBox())!.width).toBeGreaterThan(200);
      for (const theme of ['light', 'dark']) {
        await page.evaluate(value => document.documentElement.setAttribute('data-theme', value), theme);
        const colors = ['--border-control', '--state-warning-solid', '--state-danger-text'] as const;
        for (let index = 0; index < values.length; index++) {
          const badge = card(index).locator('.self-certainty-badge');
          await expect(badge).toHaveCSS('width', '12px');
          await expect(badge).toHaveCSS('height', '12px');
          await expect(badge).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
          await expectThemeColor(badge, 'color', colors[index]!);
          await expect(badge.locator('svg')).toHaveCSS('stroke-width', index === 0 ? '2.4px' : '1.9px');
          await expect.poll(async () => (await badge.locator('svg').boundingBox())?.width).toBe(index === 0 ? 9 : 12);
        }
        await expect(card(1).locator('.self-certainty-badge')).toHaveCSS('outline-style', 'none');
        await expect(card(1).locator('svg.lucide-circle-dashed-check path')).toHaveCount(9);
        await card(0).click({ button: 'right' });
        await page.getByRole('menuitem', { name: /^(Certainty|确信程度)$/ }).hover();
        const icons = page.locator('.desktop-tx-context-menu .self-certainty-badge');
        await expect(icons).toHaveCount(3);
        for (const icon of await icons.all()) {
          const slot = icon.locator('..');
          await expect(slot).toHaveCSS('border-width', '0px');
          await expect(slot).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
          await expect(slot).toHaveCSS('padding', '0px');
          await expect(slot).toHaveCSS('box-shadow', 'none');
          await expect(slot).toHaveCSS('width', '16px');
        }
        const uncertain = page.locator('.desktop-tx-context-menu .self-certainty-badge.timeline-annotation-self-certainty--uncertain');
        await expect(uncertain).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expectThemeColor(uncertain, 'color', colors[1]);
        await expect(uncertain).toHaveCSS('outline-style', 'none');
        await page.screenshot({ path: `/tmp/jieyu-certainty-lucide-${locale}-${theme}.png` });
        await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
      }
    }, [], locale);
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1b7 compatibility menus assignment merge text zoom and linked rows ${locale}`, async () => {
    await run1b4Window('untimed-1b7', async ({ page, session, layerId }) => {
      const manuscriptId = (await desktopCall<{ id: string; title: Record<string,string> }[]>(page, session, 'manuscripts.list', {})).find(row => row.title.und === 'Clip')!.id;
      const untimed = await desktopCall<Unit>(page, session, 'units.create', {
        layerId, startMs: null, endMs: null, text: '𠀀甲',
      });
      const translation = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId, key: 'untimed-translation', name: { und: 'Translation' },
        tierType: 'symbolic-association', contentType: 'translation', hosts: [{ hostLayerId: layerId }],
      });
      for (const unit of await desktopCall<Unit[]>(page, session, 'units.list', { layerId })) {
        await desktopCall(page, session, 'units.updateText', {
          unitId: unit.id, textLayerId: translation.id, text: `Translation for ${unit.text}`,
        });
      }
      const pointLayer = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId, key: 'untimed-points', name: { und: 'Events' }, tierType: 'time-aligned', contentType: 'point',
      });
      const point = await desktopCall<{ id: string }>(page, session, 'points.create', {
        layerId: pointLayer.id, timeMs: 1000, label: 'kept event',
      });
      await open1b4(page);
      await waitForAudio(page);
      const card = (id: string, layer = layerId) => page.locator(`[data-layer-id="${layer}"] .timeline-annotation[data-unit-id="${id}"], .desktop-tx-alignment-list[data-layer-id="${layer}"] li[data-unit-id="${id}"]`).first();
      await expect(card(untimed.id)).toBeVisible();
      await card(untimed.id).getByRole('button', { name: untimed.text, exact: true }).click();
      await expect(card(untimed.id).locator(`[data-related-layer="${translation.id}"]`)).toBeVisible();
      await card(untimed.id).click({ button: 'right' });
      await page.getByRole('menuitem', { name: /^(Assign time|补时间)$/ }).click();
      const dialog = page.getByRole('region', {name:/^(Assign time|补时间)$/});
      await dialog.getByLabel(/^(Start|开始)$/).fill('1');
      await dialog.getByLabel(/^(End|结束)$/).fill('9');
      await dialog.getByRole('button', { name: /^(Save time|保存时间)$/ }).click();
      await expect(dialog.getByRole('alert')).toHaveText(/\S/);
      await expect(page.locator('.transcription-toast')).toHaveCount(0);
      await expect(dialog).toBeVisible();
      expect((await desktopCall<Unit>(page, session, 'units.get', { id: untimed.id })).startMs).toBeNull();
      await dialog.getByLabel(/^(End|结束)$/).fill('1.2');
      await dialog.getByRole('button', { name: /^(Save time|保存时间)$/ }).click();
      await expect(dialog).toHaveCount(0);
      expect(await desktopCall<Unit>(page, session, 'units.get', { id: untimed.id })).toMatchObject({startMs:1000,endMs:1200});
      await desktopCall(page, session, 'units.undo', { manuscriptId });
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      await open1b4(page);
      const before = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
      const timed = before.find(unit => unit.text === 'two')!;
      await card(timed.id).click({button:'right'});
      await page.getByRole('menuitem', { name: /^(Merge with the next|向后合并)$/ }).click();
      await expect(page.getByRole('dialog')).toContainText(locale === 'en-US' ? /time|interval/i : /时间/);
      await page.getByRole('dialog').getByRole('button', {name:/^(Merge|合并)$/}).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      const merged = (await desktopCall<Unit[]>(page, session, 'units.list', {layerId})).find(unit => unit.text.includes('𠀀甲'))!;
      expect(merged).toMatchObject({startMs:null,endMs:null});
      await desktopCall(page, session, 'units.undo', {manuscriptId});
      await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
      await open1b4(page);
      expect(await desktopCall(page, session, 'units.list', {layerId})).toEqual(before);
      await documentAction(page, /^(Unlink recording|解除录音关联)$/);
      await expect(page.getByRole('dialog')).toContainText(locale === 'en-US' ? /will be kept/ : /都会保留/);
      await page.getByRole('dialog').getByRole('button', {name:/^(Confirm unlink|确认解除)$/}).click();
      await expect(page.locator('.desktop-tx-workspace')).toHaveClass(/is-no-audio/);
      await openWaveformZoom(page);
      const slider = page.locator('.desktop-tx-zoom-slider');
      await slider.focus();
      await slider.press('Home');
      await expect(slider).toHaveValue('0');
      const width = (id: string, layer = layerId) => card(id, layer).evaluate(el => el.getBoundingClientRect().width);
      await expect.poll(() => width(untimed.id)).toBeGreaterThan(0);
      expect(await width(untimed.id, translation.id)).toBeCloseTo(await width(untimed.id), 0);
      const initialWidth = await width(timed.id);
      await slider.press('End');
      await expect.poll(() => width(timed.id)).toBeGreaterThan(initialWidth);
      expect(await width(untimed.id, translation.id)).toBeCloseTo(await width(untimed.id), 0);
      await openWaveformZoom(page);
      await page.getByRole('button', {name:/^(Fit all|适应全部)$/}).click();
      expect(await desktopCall(page, session, 'units.list', {layerId})).toEqual(before);
      expect(await desktopCall(page, session, 'points.get', {id:point.id})).toMatchObject({timeMs:1000});
      await page.screenshot({path:test.info().outputPath(`1b7-text-${locale}.png`)});
      const editor = card(untimed.id).locator('textarea, input.timeline-annotation-input').first();
      const body = card(untimed.id).getByText(untimed.text, { exact: true });
      await body.click();
      if (!(await editor.isVisible())) await body.click();
      await expect(editor).toBeVisible();
      await editor.press('Home');
      await editor.press('ArrowRight');
      expect(await editor.evaluate(el => (el as HTMLInputElement).selectionStart)).toBe(2);
      await editor.press(process.platform === 'darwin' ? 'Meta+Shift+s' : 'Control+Shift+s');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect.poll(async () => (await desktopCall<Unit[]>(page, session, 'units.list', {layerId})).length).toBe(before.length+1);
      const split = await desktopCall<Unit[]>(page, session, 'units.list', {layerId});
      expect(split.slice(-2).map(unit => ({text:unit.text,startMs:unit.startMs,endMs:unit.endMs}))).toEqual([
        {text:untimed.text,startMs:null,endMs:null}, {text:'',startMs:null,endMs:null},
      ]);
      await desktopCall(page, session, 'units.undo', {manuscriptId});
      expect(await desktopCall(page, session, 'units.list', {layerId})).toEqual(before);
      await desktopCall(page, session, 'units.undo', {manuscriptId});
      expect((await desktopCall<{id:string;mediaId:string|null}[]>(page, session, 'manuscripts.list', {})).find(row=>row.id===manuscriptId)?.mediaId).not.toBeNull();
    }, [], locale);
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`VAD auto segment desktop write undo redo and reopen ${locale}`, async () => {
    if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-vad-flow-'));
    cpSync(folder, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { force: true });
    // eSpeak NG generated speech, with 1.4 seconds of leading silence. No recorded speaker.
    const short = join(copy, 'auto-segment.flac');
    cpSync(join(process.cwd(), 'tests/e2e-desktop/fixtures/auto-segment.flac'), short);
    const long = join(copy, 'take.wav');
    writeFileSync(long, wavSilence(121));
    const db = new Database(join(copy, 'project.sqlite'));
    try {
      db.prepare(
        "UPDATE media SET relpath = 'auto-segment.flac', filename = 'auto-segment.flac', duration = ?, sha256 = ? WHERE relpath = 'clip.wav'",
      ).run(6.499375, fileHash(short));
      // Suppress peak overview so this short fixture exercises the 120-second fallback limit.
      db.prepare("UPDATE media SET duration = 3601, sha256 = ? WHERE relpath = 'take.wav'").run(
        fileHash(long),
      );
    } finally {
      db.close();
    }
    const action = /^(Auto-segment with VAD|一键 VAD 自动分段)$/;
    let app: ElectronApplication | undefined;
    let again: ElectronApplication | undefined;
    try {
      app = await launch('vad-flow', undefined, undefined, undefined, locale);
      await stubFolderDialog(app, copy);
      await rememberChosenSession(app);
      await app.evaluate((main) => {
        const { ipcMain } = main as unknown as {
          ipcMain: {
            _invokeHandlers: Map<string, (...args: unknown[]) => Promise<unknown>>;
          };
        };
        const original = ipcMain._invokeHandlers.get('desktop:call');
        if (!original) throw new Error('desktop IPC missing');
        ipcMain._invokeHandlers.set('desktop:call', async (...args) => {
          const result = await original(...args);
          if (args[2] === 'units.autoSegment') {
            const state = globalThis as { vadEngines?: string[] };
            state.vadEngines ??= [];
            state.vadEngines.push((args[3] as { engine: string }).engine);
            if (state.vadEngines.length === 1) throw new Error('injected lost VAD reply');
          }
          return result;
        });
      });
      const page = await app.firstWindow();
      await app
        .context()
        .route(/^https?:\/\//, (route) =>
          route.request().url().startsWith(new URL(page.url()).origin)
            ? route.continue()
            : route.abort(),
        );
      await page.locator('main').getByRole('button', { name: openFolder }).click();
      const session = await chosenSessionId(app);
      await page.getByRole('button', { name: 'Clip', exact: true }).click();
      await page.getByRole('link', { name: /^(Transcription|转写)$/ }).click();
      await expect(page.getByTestId('desktop-transcription-workspace')).toBeVisible();
      await expandContextPane(page);
      await page.getByRole('button', { name: /^(Transcripts|转写稿)$/ }).click();
      await page.getByRole('button', { name: /^Take\b/ }).click();
      await expect(page.getByTestId('desktop-playback-readout')).toContainText('00:02:01.000');
      await page.getByRole('button', { name: action }).click();
      await expect(
        page.getByText(/supports up to 120 seconds|目前支持不超过 120 秒/),
      ).toBeVisible();

      await page.getByRole('button', { name: /^Clip\b/ }).click();
      await expect(page.getByTestId('desktop-playback-readout')).toContainText('00:00:06.');
      const manuscripts = await desktopCall<{ id: string; title: { und: string } }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscripts.find((item) => item.title.und === 'Clip')!.id;
      const [layer] = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId,
      });
      const list = () => desktopCall<Unit[]>(page, session, 'units.list', { layerId: layer!.id });
      const before = await list();
      await page.getByRole('button', { name: action }).click();
      await expect(page.getByText(/VAD complete, created|VAD 完成，新建/)).toBeVisible({
        timeout: 20000,
      });
      const saved = await list();
      expect(saved.length).toBeGreaterThan(before.length);
      expect(saved.slice(0, before.length)).toEqual(before);
      expect(
        saved.slice(before.length).every((unit) => unit.text === '' && unit.startMs! >= 800),
      ).toBe(true);
      expect(
        await app.evaluate(() => (globalThis as { vadEngines?: string[] }).vadEngines),
      ).toEqual(['silero']);
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
      await expect.poll(list).toEqual(before);
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+Shift+z');
      await expect.poll(list).toEqual(saved);

      await app.close();
      app = undefined;
      again = await launch('vad-flow-reopen', undefined, undefined, undefined, locale);
      await stubFolderDialog(again, copy);
      await rememberChosenSession(again);
      const reopened = await again.firstWindow();
      await reopened.locator('main').getByRole('button', { name: openFolder }).click();
      expect(
        await desktopCall<Unit[]>(reopened, await chosenSessionId(again), 'units.list', {
          layerId: layer!.id,
        }),
      ).toEqual(saved);
    } finally {
      await app?.close();
      await again?.close();
      rmSync(copy, { recursive: true, force: true });
    }
  });
}

if (process.env.JIEYU_TEST_BUNDLED_FFMPEG === '1') {
  test('installed FFmpeg runs one-hour Silero without decoder environment', async () => {
    test.setTimeout(240_000);
    if (!flowReady(folder)) throw new Error('desktop flow folder and app are missing');
    if (!packagedApp) throw new Error('Set JIEYU_PACKAGED_APP to the installed app executable');
    const copy = mkdtempSync(join(tmpdir(), 'jieyu-vad-hour-'));
    cpSync(folder, copy, { recursive: true });
    rmSync(join(copy, '.jieyu.lock'), { force: true });
    const fixture = process.env.JIEYU_VAD_HOUR_FIXTURE;
    const name = `一小时录音 test${fixture ? extname(fixture) : '.wav'}`;
    const recording = join(copy, name);
    if (fixture) {
      cpSync(fixture, recording);
    } else {
      const installedFfmpeg =
        process.platform === 'win32'
          ? join(dirname(packagedApp), 'resources', 'ffmpeg', 'ffmpeg.exe')
          : join(dirname(packagedApp), '..', 'Helpers', 'ffmpeg');
      const sampleRate = 16_000;
      const chunk = execFileSync(installedFfmpeg, [
        '-v',
        'error',
        '-i',
        join(process.cwd(), 'tests/e2e-desktop/fixtures/auto-segment.flac'),
        '-ac',
        '1',
        '-ar',
        String(sampleRate),
        '-f',
        's16le',
        'pipe:1',
      ]);
      expect(chunk.length).toBeGreaterThan(0);
      const wav = wavSilence(3600, sampleRate);
      for (let offset = 44; offset < wav.length; offset += chunk.length) chunk.copy(wav, offset);
      writeFileSync(recording, wav);
    }
    const dbPath = join(copy, 'project.sqlite');
    const db = new Database(dbPath);
    db.prepare(
      "UPDATE media SET duration=3600, filename=?, relpath=?, sha256=? WHERE relpath='clip.wav'",
    ).run(name, name, fileHash(recording));
    db.close();
    const receipts = () => {
      const check = new Database(dbPath, { readonly: true });
      try {
        return check
          .prepare(
            "SELECT kind, result_json AS result FROM edit_receipts WHERE kind IN ('autoSegment','undo') ORDER BY rowid",
          )
          .all() as { kind: string; result: string }[];
      } finally {
        check.close();
      }
    };
    const start = { name: 'Auto-segment with VAD', exact: true };
    const cancel = { name: 'Cancel automatic segmentation', exact: true };
    let app: ElectronApplication | undefined;
    let reopened: ElectronApplication | undefined;
    try {
      app = await launch('vad-hour', undefined, undefined, undefined, 'en-US');
      await stubFolderDialog(app, copy);
      await rememberChosenSession(app);
      await app.context().route(/^https?:\/\//, (route) => route.abort());
      expect(await app.evaluate(() => process.env.JIEYU_DESKTOP_FFMPEG_PATH)).toBeUndefined();
      const page = await app.firstWindow();
      await page.evaluate(() => {
        const scope = globalThis as typeof globalThis & {
          vadChunks?: number;
          fullDecodes?: number;
        };
        scope.vadChunks = 0;
        scope.fullDecodes = 0;
        const post = Worker.prototype.postMessage;
        Worker.prototype.postMessage = function (message, transfer) {
          if (message?.type === 'detect-stream-start') {
            const count = (event: MessageEvent) => {
              if (event.data?.id === message.id && event.data?.type === 'chunk-consumed') {
                scope.vadChunks = (scope.vadChunks ?? 0) + 1;
              }
            };
            this.addEventListener('message', count);
          }
          return post.call(this, message, Array.isArray(transfer) ? { transfer } : transfer);
        };
        const decode = AudioContext.prototype.decodeAudioData;
        AudioContext.prototype.decodeAudioData = function (data, success, failure) {
          scope.fullDecodes = (scope.fullDecodes ?? 0) + 1;
          return decode.call(this, data, success, failure);
        };
      });
      await page.locator('main').getByRole('button', { name: /^(Open folder|Open project…)$/ }).click();
      const session = await chosenSessionId(app);
      const manuscripts = await desktopCall<{ id: string; title: { und: string } }[]>(
        page,
        session,
        'manuscripts.list',
        {},
      );
      const manuscriptId = manuscripts.find((row) => row.title.und === 'Clip')!.id;
      const [layer] = await desktopCall<{ id: string }[]>(page, session, 'layers.list', {
        manuscriptId,
      });
      const list = () => desktopCall<Unit[]>(page, session, 'units.list', { layerId: layer!.id });
      const before = await list();
      expect(before.length).toBeGreaterThan(0);
      const previousReceipts = receipts();
      if (dashboardEnabled) {
        await page.getByRole('button', { name: 'Clip', exact: true }).click();
      } else {
        await page.getByRole('link', { name: 'Transcription', exact: true }).click();
      }
      await expect(page.getByTestId('desktop-playback-readout')).toContainText('01:00:00.000');

      await page.getByRole('button', start).click();
      const chunks = () => page.evaluate(() => (globalThis as { vadChunks?: number }).vadChunks);
      await expect.poll(chunks, { timeout: 20_000 }).toBeGreaterThan(0);
      const cancelledAt = await chunks();
      await page.getByRole('button', cancel).click();
      await expect(
        page.getByText('Automatic segmentation cancelled.', { exact: true }),
      ).toBeVisible();
      await expect(page.getByRole('button', start)).toBeEnabled();
      expect(await list()).toEqual(before);
      expect(receipts()).toEqual(previousReceipts);

      const mat = performance.now();
      await page.getByRole('button', start).click();
      await expect.poll(chunks, { timeout: 20_000 }).toBeGreaterThan((cancelledAt ?? 0) + 20);
      expect(await list()).toEqual(before);
      expect(receipts()).toEqual(previousReceipts);
      await expect(page.getByText(/VAD complete, created/)).toBeVisible({ timeout: 200_000 });
      const saved = await list();
      const added = saved.filter((unit) => !before.some((row) => row.id === unit.id));
      expect(added.length).toBeGreaterThan(512);
      expect(added.at(-1)?.endMs).toBeGreaterThan(3_590_000);
      expect(saved.filter((unit) => before.some((row) => row.id === unit.id))).toEqual(before);
      for (const [i, unit] of added.entries()) {
        expect(unit.text).toBe('');
        expect(before.some((row) => row.startMs! < unit.endMs! && row.endMs! > unit.startMs!)).toBe(
          false,
        );
        if (i > 0) expect(added[i - 1]!.endMs!).toBeLessThanOrEqual(unit.startMs!);
      }
      const stored = receipts().slice(previousReceipts.length);
      expect(stored.map((row) => row.kind)).toEqual(['autoSegment']);
      expect(JSON.parse(stored[0]!.result)).toHaveLength(added.length);
      expect(await page.evaluate(() => (globalThis as { fullDecodes?: number }).fullDecodes)).toBe(
        0,
      );
      const savedMs = Math.round(performance.now() - mat);

      const undoAt = performance.now();
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+z' : 'Control+z');
      await expect.poll(list).toEqual(before);
      expect(
        receipts()
          .slice(previousReceipts.length)
          .map((row) => row.kind),
      ).toEqual(['autoSegment', 'undo']);
      console.log(
        'VAD_HOUR_ACCEPTANCE',
        JSON.stringify({
          cancelledAfterAcknowledgements: cancelledAt,
          totalAcknowledgements: await chunks(),
          before: before.length,
          afterSave: saved.length,
          added: added.length,
          afterUndo: (await list()).length,
          savedMs,
          undoMs: Math.round(performance.now() - undoAt),
        }),
      );
      await app.close();
      app = undefined;
      reopened = await launch('vad-hour-reopen', undefined, undefined, undefined, 'en-US');
      await stubFolderDialog(reopened, copy);
      await rememberChosenSession(reopened);
      const secondPage = await reopened.firstWindow();
      await secondPage.locator('main').getByRole('button', { name: /^(Open folder|Open project…)$/ }).click();
      expect(
        await desktopCall<Unit[]>(secondPage, await chosenSessionId(reopened), 'units.list', {
          layerId: layer!.id,
        }),
      ).toEqual(before);
    } finally {
      await app?.close();
      await reopened?.close();
      rmSync(copy, { recursive: true, force: true });
    }
  });
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`segment sidebar design and centered navigation ${locale}`, async () => {
    await run1b4Window(
      `segment-sidebar-${locale}`,
      async ({ page, session, layerId }) => {
        const original = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
        const manuscript = (
          await desktopCall<{ id: string; title: Record<string, string> }[]>(
            page,
            session,
            'manuscripts.list',
            {},
          )
        ).find((row) => row.title.und === 'Clip')!;
        const translation = await desktopCall<{ id: string }>(page, session, 'layers.create', {
          manuscriptId: manuscript.id,
          key: 'sidebar-preview-translation',
          name: { und: 'Translation preview' },
          tierType: 'symbolic-association',
          contentType: 'translation',
          hosts: [{ hostLayerId: layerId, preferred: true }],
        });
        const previewTarget = original[Math.floor(original.length / 2)]!;
        await desktopCall(page, session, 'units.updateText', {
          unitId: previewTarget.id,
          textLayerId: translation.id,
          text: 'Translated second segment',
        });
        await desktopCall(page, session, 'notes.create', {
          anchor: { kind: 'unit', unitId: previewTarget.id },
          content: { und: 'Preview note' },
        });
        const originalText = (
          await desktopCall<Unit[]>(page, session, 'units.list', { layerId })
        ).find((row) => row.id === previewTarget.id)!;
        const translatedText = (
          await desktopCall<Unit[]>(page, session, 'units.list', { layerId: translation.id })
        ).find((row) => row.id === previewTarget.id)!;
        await desktopCall(page, session, 'notes.create', {
          anchor: { kind: 'unit_text', unitTextId: originalText.textId },
          content: { und: 'Transcription text note' },
        });
        await desktopCall(page, session, 'notes.create', {
          anchor: { kind: 'unit_text', unitTextId: translatedText.textId },
          content: { und: 'Translation text note' },
        });
        await open1b4(page);
        await useDesignScale(page);
        await page.keyboard.press('ControlOrMeta+f');
        const context = page.locator('.desktop-tx-context');
        const section = context.locator('[data-section="segments"]');
        const rows = section.locator('.desktop-tx-segment__list');
        const row = section.locator('.desktop-tx-context__row').first();
        await expect(row).toBeVisible();
        expect.soft(await row.locator('.desktop-tx-context__time').innerText()).not.toContain('–');
        await expect(section.locator('.motion-fold[data-moving]')).toHaveCount(0);
        const contextBox = (await page.locator('.app-side-pane-body').boundingBox())!;
        const listBox = (await rows.boundingBox())!;
        expect
          .soft(Math.abs(listBox.y + listBox.height - contextBox.y - contextBox.height))
          .toBeLessThan(12);
        const filter = section.getByRole('button', { name: /^(Filter|筛选)$/ });
        await expect(filter).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        const grayHover = await page.evaluate(() => {
          const probe = document.createElement('span');
          probe.style.backgroundColor = 'var(--gray-4)';
          document.body.append(probe);
          const color = getComputedStyle(probe).backgroundColor;
          probe.remove();
          return color;
        });
        await filter.hover();
        await expect(filter).toHaveCSS('background-color', grayHover);
        await filter.click();
        const menu = section.getByRole('group', { name: /^(Filter|筛选)$/ });
        await expect(menu).toBeVisible();
        expect.soft(await menu.evaluate((el) => getComputedStyle(el).position)).toBe('fixed');
        expect.soft((await menu.boundingBox())!.width).toBeCloseTo(264, 0);
        await expect(
          menu.getByRole('searchbox', { name: /^(Search speakers|搜索说话人)$/ }),
        ).toHaveCSS('height', '28px');
        await menu.getByRole('checkbox').first().check();
        await page.locator('.desktop-tx-waveband').hover();
        await expect(filter).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await expect(section.locator('.desktop-tx-segment__chips .lucide-x')).toHaveCount(1);
        await expect(
          section
            .locator('.desktop-tx-context__head')
            .getByRole('button', { name: /^(Clear filters|清除条件)$/ }),
        ).toBeVisible();
        await menu.getByRole('button', { name: /^(Clear filters|清除条件)$/ }).click();
        await page.screenshot({ path: `/tmp/jieyu-segment-sidebar-${locale}.png` });
        await filter.click();
        await expect(menu).toHaveCount(0);
        await page.evaluate(() => document.documentElement.setAttribute('data-theme', 'dark'));
        await filter.click();
        await expect(menu).toBeVisible();
        await page.locator('.desktop-tx-waveband').hover();
        await expect(filter).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
        await page.screenshot({ path: `/tmp/jieyu-segment-sidebar-dark-${locale}.png` });
        await page.keyboard.press('Escape');
        await expect(filter).toBeFocused();
        await expect(menu).toHaveCount(0);
        await openWaveformZoom(page);
        await page.getByTestId('desktop-zoom').getByRole('slider').fill('500');
        const units = await desktopCall<Unit[]>(page, session, 'units.list', { layerId });
        const target = units[Math.floor(units.length / 2)]!;
        const targetRow = section
          .locator('.desktop-tx-context__row')
          .filter({ hasText: target.text })
          .first();
        await targetRow.click();
        const card = page.locator(`.desktop-tx-lane [data-unit-id="${target.id}"]`).first();
        const wave = page.getByTestId('desktop-wave-body');
        await wave.hover();
        await page.mouse.wheel(900, 0);
        await targetRow.click();
        await expect
          .poll(async () => {
            const box = (await card.boundingBox())!;
            const viewport = (await wave.boundingBox())!;
            return Math.abs(box.x + box.width / 2 - viewport.x - viewport.width / 2);
          })
          .toBeLessThan(4);
        await targetRow.focus();
        const preview = page.getByRole('tooltip');
        await expect(preview).toBeVisible();
        await expect(preview).toHaveCSS('position', 'fixed');
        await expect(preview).toHaveCSS('width', '280px');
        await expect(preview.getByText(/^(Speaker|说话人)$/)).toBeVisible();
        await expect(preview.getByText(/^(Certainty|确信程度)$/)).toHaveCount(2);
        await expect(preview.getByText(/^(Not assessed|未评定)$/)).toHaveCount(2);
        // desktop-selector-data: synthetic translation and note content seeded through the desktop API.
        await expect(preview.getByText('Translation preview', { exact: true })).toBeVisible();
        // desktop-selector-data: synthetic translation body.
        await expect(preview.getByText('Translated second segment', { exact: true })).toBeVisible();
        // desktop-selector-data: synthetic note body.
        await expect(preview.getByText('Preview note', { exact: true })).toBeVisible();
        // desktop-selector-data: notes attached to real stored transcription and translation texts.
        await expect(preview.getByText('Transcription text note', { exact: true })).toBeVisible();
        // desktop-selector-data: note attached to the translation text.
        await expect(preview.getByText('Translation text note', { exact: true })).toBeVisible();
        await expect(targetRow.locator('.lucide-user-round')).toHaveCount(0);
        await expect(targetRow.locator('.desktop-tx-segment__note')).toHaveAttribute(
          'viewBox',
          '0 0 16 16',
        );
        await page.keyboard.press('Escape');
        const translationCard = page
          .locator(
            `.desktop-tx-lane[data-layer-id="${translation.id}"] [data-unit-id="${target.id}"]`,
          )
          .first();
        await translationCard.click({ button: 'right' });
        await page.getByRole('menuitem', { name: /^(Add note|添加备注)$/ }).click();
        const noteDialog = page.getByRole('dialog');
        await noteDialog.getByRole('button', { name: /Add note|添加备注/ }).click();
        await noteDialog
          .getByRole('textbox', { name: /Content|内容/ })
          .fill('Translation note added live');
        await noteDialog.getByRole('button', { name: /^(Save note|保存备注)$/ }).click();
        // desktop-selector-data: new translation note saved through the actual workspace UI.
        await expect(
          noteDialog.getByText('Translation note added live', { exact: true }),
        ).toBeVisible();
        await noteDialog.getByRole('button', { name: /^(Close|关闭)$/ }).click();
        await targetRow.focus();
        // desktop-selector-data: original transcription note must remain alongside the newly saved translation note.
        await expect(preview.getByText('Transcription text note', { exact: true })).toBeVisible();
        // desktop-selector-data: new translation note must appear without reopening the project.
        await expect(
          preview.getByText('Translation note added live', { exact: true }),
        ).toBeVisible();
        await page.screenshot({ path: `/tmp/jieyu-segment-preview-${locale}.png` });
      },
      [],
      locale,
    );
  });
}
