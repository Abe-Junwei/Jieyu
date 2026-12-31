import {
  _electron as electron,
  expect,
  type ElectronApplication,
  type Page,
} from '@playwright/test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import {
  speakerAssignmentBasis,
  type AssignmentSpeaker,
  type AssignmentUnit,
} from '../../src/desktop/speakerAssignmentBasis';
import type { UnitTextBasis } from '../../src/db/desktop/unitTextIdentity';
import { assetEmbeddedImportSubmit } from './asset-flags';
import { dashboardEnabled } from './desktop-flags';
type FlowWindow = Window & { jieyuDesktop: Required<DesktopReadHost> };
const packagedApp = process.env.JIEYU_PACKAGED_APP;
// Only the product home harness exposes the history entry.
export const historyUiEnabled = dashboardEnabled;
export const userDataOf = new WeakMap<ElectronApplication, string>();
// The Windows shell can appear well before the lazy home route is interactive.
export async function waitForProjectOpenButton(page: Page, name: RegExp) {
  const button = page.locator('main').getByRole('button', { name });
  await expect(button).toBeEnabled({ timeout: 60_000 });
  return button;
}

export async function launch(
  name: string,
  keepUserData?: string,
  extraEnv?: Record<string, string>,
  chromiumArgs?: readonly string[],
  locale: 'en-US' | 'zh-CN' = 'en-US',
  entryFile?: string,
): Promise<ElectronApplication> {
  const userData = keepUserData ?? mkdtempSync(join(tmpdir(), `jieyu-m4c-${name}-`));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string') env[key] = value;
  }
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.JIEYU_SQLITE_STORAGE_PORT;
  if (env.JIEYU_DESKTOP_TEST_FFMPEG_PATH !== undefined) {
    env.JIEYU_DESKTOP_FFMPEG_PATH ??= env.JIEYU_DESKTOP_TEST_FFMPEG_PATH;
  }
  if (extraEnv !== undefined) Object.assign(env, extraEnv);
  env.JIEYU_DESKTOP_HIDE_WINDOW =
    process.env.JIEYU_DESKTOP_HIDE_WINDOW ?? (process.env.CI === 'true' ? '0' : '1');
  const packaged = packagedApp !== undefined && entryFile === undefined;
  if (packaged) delete env.JIEYU_VITE_DEV_SERVER;
  env.JIEYU_DESKTOP_USER_DATA = userData;
  const args = [...(chromiumArgs ?? [])];
  if (name === 'creation-directory' && process.platform === 'linux')
    args.push('--enable-logging=stderr');
  if (!packaged) args.push(entryFile ?? join(process.cwd(), 'electron/dist/main.js'));
  const app = await electron.launch(
    !packaged
      ? { args, env, locale, timeout: 60_000 }
      : { executablePath: packagedApp, args, env, locale, timeout: 60_000 },
  );
  if (name === 'creation-directory') {
    // Keep only Chromium crash locations, never the message or form data.
    app.process().stderr?.on('data', (chunk: Buffer) => {
      for (const match of chunk.toString().matchAll(/FATAL:([\w./-]+(?:\(\d+\)|:\d+))/g))
        console.error('directory-renderer-fatal', match[1]);
    });
    // Playwright reports only "Target crashed". Capture the process reason
    // for both directory flows without logging any project or form data.
    app.on('console', (message) => {
      if (message.text().startsWith('directory-renderer-gone ')) console.error(message.text());
    });
    await app.evaluate((electron) => {
      type Exit = { reason: string; exitCode: number };
      const { app } = electron as unknown as {
        app: {
          on(event: 'render-process-gone', fn: (e: unknown, wc: unknown, info: Exit) => void): void;
        };
      };
      app.on('render-process-gone', (_event, _contents, details) => {
        console.error('directory-renderer-gone ' + details.reason + ' ' + details.exitCode);
      });
    });
  }
  const firstWindow = await app.firstWindow();
  if (env.JIEYU_DESKTOP_HIDE_WINDOW === '1') {
    const window = await app.browserWindow(firstWindow);
    expect(
      await window.evaluate((win) => ({ visible: win.isVisible(), focused: win.isFocused() })),
    ).toEqual({ visible: false, focused: false });
  }
  userDataOf.set(app, userData);
  if (keepUserData === undefined) {
    app.process().on('exit', () => {
      rmSync(userData, { recursive: true, force: true });
    });
  }
  return app;
}

export async function restoreStartupSession(page: Page): Promise<string> {
  const restored = await page.evaluate(() =>
    (window as unknown as FlowWindow).jieyuDesktop.restoreStartupProject(),
  );
  if (!('sessionId' in restored) || !restored.sessionId) {
    throw new Error('No project restored');
  }
  return restored.sessionId;
}

export async function desktopCall<T>(
  page: Page,
  sessionId: string,
  method: string,
  args: unknown,
): Promise<T> {
  // Older fixture setup actions have no rendered selection. Capture it before dispatching them.
  if (
    ['speakers.assign', 'speakers.clear', 'speakers.createAndAssign'].includes(method) &&
    typeof args === 'object' &&
    args !== null &&
    !('assignmentBasis' in args)
  ) {
    const edit = args as { unitIds: string[]; speakerId?: string; recipientIds?: string[] };
    const call = <R>(name: string, input: unknown = {}) =>
      desktopCall<R>(page, sessionId, name, input);
    const target = await call<AssignmentUnit>('units.get', { id: edit.unitIds[0] });
    const manuscripts = await call<{ id: string }[]>('manuscripts.list');
    for (const { id: manuscriptId } of manuscripts) {
      const layers = await call<{ id: string }[]>('layers.list', { manuscriptId });
      if (!layers.some((row) => row.id === target.layerId)) continue;
      const units = await Promise.all(
        layers.map((row) => call<AssignmentUnit[]>('units.list', { layerId: row.id })),
      );
      const people = await call<AssignmentSpeaker[]>('speakers.list');
      const speaker =
        edit.recipientIds?.map((id) => {
          const selected = people.find((row) => row.id === id);
          if (!selected) throw Error('fixture recipient missing');
          return selected;
        }) ?? people.find((row) => row.id === edit.speakerId);
      args = {
        operationId: crypto.randomUUID(),
        ...edit,
        assignmentBasis: speakerAssignmentBasis(
          manuscriptId,
          edit.unitIds,
          units.flat(),
          speaker,
          people,
        ),
      };
      break;
    }
  }
  return page.evaluate(
    async (input) => {
      const host = (window as unknown as FlowWindow).jieyuDesktop;
      // Explicit fixture metadata for tests of older low-level primitives; production never supplies defaults.
      type Metadata = {
        id: string;
        title: Record<string, string>;
        revision: number;
        lifecycleGeneration: number;
        objectLanguages: { languageId: string; orthographyId: string | null }[];
        workingLanguages: { languageId: string; orthographyId: string | null }[];
      };
      let args = input.args;
      if (
        (input.method === 'units.updateText' ||
          input.method === 'units.inspectTextSave' ||
          input.method === 'units.putTextDraft') &&
        args &&
        typeof args === 'object'
      ) {
        const raw = args as Record<string, unknown>;
        const runtime = window as unknown as { fixtureSaveBases?: Map<string, unknown> };
        const bases = (runtime.fixtureSaveBases ??= new Map());
        const key =
          typeof raw.operationId === 'string' ? `${input.sessionId}:${raw.operationId}` : null;
        const basis =
          raw.draftBasis ??
          (key ? bases.get(key) : undefined) ??
          (await host.desktopCall(input.sessionId, 'units.prepareTextEdit', {
            unitId: raw.unitId,
            ...(raw.textLayerId ? { textLayerId: raw.textLayerId } : {}),
          }));
        if (key && !bases.has(key)) bases.set(key, basis);
        args =
          input.method === 'units.putTextDraft'
            ? { ...raw, ...(basis as UnitTextBasis) }
            : { ...raw, draftBasis: basis };
      }
      if (input.method === 'layers.create' && args && typeof args === 'object') {
        const layer = args as Record<string, unknown>;
        if (layer.languageId === undefined && layer.contentType !== 'point') {
          const metadata = (await host.desktopCall(input.sessionId, 'manuscripts.metadata.get', {
            id: layer.manuscriptId,
          })) as Metadata;
          const members =
            layer.contentType === 'transcription'
              ? metadata.objectLanguages
              : metadata.workingLanguages;
          if (!members[0])
            throw new Error('native layer fixture must declare manuscript languages');
          args = { ...layer, languageId: members[0].languageId, languages: members };
        }
      }
      const result = await host.desktopCall(input.sessionId, input.method, args);
      if (input.method === 'manuscripts.create' || input.method === 'manuscripts.createText') {
        const manuscript = result as { id: string };
        const project = (await host.desktopCall(input.sessionId, 'project.get', {})) as {
          id: string;
        };
        const metadata = (await host.desktopCall(input.sessionId, 'project.metadata.get', {
          id: project.id,
        })) as Metadata;
        const created = (await host.desktopCall(input.sessionId, 'manuscripts.metadata.get', {
          id: manuscript.id,
        })) as Metadata;
        if (!created.objectLanguages.length || !created.workingLanguages.length)
          await host.desktopCall(input.sessionId, 'manuscripts.metadata.update', {
            id: created.id,
            expectedRevision: created.revision,
            expectedGeneration: created.lifecycleGeneration,
            operationId: crypto.randomUUID(),
            patch: {
              title: created.title.und,
              objectLanguages: metadata.objectLanguages,
              workingLanguages: metadata.workingLanguages,
              newLanguages: [],
            },
          });
      }
      return result;
    },
    { sessionId, method, args },
  ) as Promise<T>;
}

export async function stubFolderDialog(
  app: ElectronApplication,
  projectFolder: string | null,
): Promise<void> {
  await app.evaluate((main, picked) => {
    const host = main as unknown as {
      dialog: {
        showOpenDialog: () => Promise<{ canceled: boolean; filePaths: string[] }>;
      };
    };
    host.dialog.showOpenDialog = () =>
      Promise.resolve({ canceled: picked === null, filePaths: picked === null ? [] : [picked] });
  }, projectFolder);
}

export async function rememberChosenSession(app: ElectronApplication): Promise<void> {
  await app.evaluate((main) => {
    const electron = main as unknown as {
      ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => Promise<unknown>> };
    };
    for (const channel of ['desktop:choose-folder', 'desktop:choose-existing-project']) {
      const original = electron.ipcMain._invokeHandlers.get(channel);
      if (!original) throw new Error(`${channel} handler missing`);
      electron.ipcMain._invokeHandlers.set(channel, async (...args) => {
        (globalThis as { flowSession?: unknown }).flowSession = undefined;
        const opened = await original(...args);
        (globalThis as { flowSession?: unknown }).flowSession = opened;
        return opened;
      });
    }
  });
}

export async function chosenSessionId(app: ElectronApplication): Promise<string> {
  await expect
    .poll(() =>
      app.evaluate(
        () =>
          (globalThis as { flowSession?: { sessionId?: string } }).flowSession?.sessionId ?? null,
      ),
    )
    .not.toBeNull();
  return app.evaluate(() => {
    const opened = (globalThis as { flowSession?: { sessionId?: string; cancelled?: boolean } })
      .flowSession;
    if (opened === undefined || opened.cancelled === true || typeof opened.sessionId !== 'string') {
      throw new Error('opened session missing');
    }
    return opened.sessionId;
  });
}

export async function clipLayer(page: Page, sessionId: string): Promise<{ layerId: string }> {
  const manuscripts = await desktopCall<{ id: string; title: Record<string, string> }[]>(
    page,
    sessionId,
    'manuscripts.list',
    {},
  );
  const clip = manuscripts.find((item) => item.title.und === 'Clip');
  if (clip === undefined) throw new Error('clip manuscript missing');
  const layers = await desktopCall<{ id: string }[]>(page, sessionId, 'layers.list', {
    manuscriptId: clip.id,
  });
  const layer = layers[0];
  if (layer === undefined) throw new Error('clip layer missing');
  return { layerId: layer.id };
}

// Video sync uses the same native playback clock for WAV and video sources.
export function transcriptionMedia(page: Page) {
  return page.locator('audio, video[data-testid="desktop-sync-video"]');
}

export async function waitForAudio(page: Page, audio = transcriptionMedia(page)): Promise<void> {
  const audioState = await audio.evaluate((element) => {
    const media = element as HTMLMediaElement;
    if (media.readyState >= 1) return media.error?.code ?? 0;
    return new Promise<number>((resolve) => {
      const timer = setTimeout(() => resolve(media.error?.code ?? -2), 5000);
      const finish = () => {
        clearTimeout(timer);
        resolve(media.error?.code ?? 0);
      };
      media.addEventListener('loadedmetadata', finish, { once: true });
      media.addEventListener('error', finish, { once: true });
    });
  });
  if (audioState !== 0) throw new Error(`audio state ${audioState}`);
  // The media URL can still answer with the dev-server page for a moment after metadata.
  await expect
    .poll(async () =>
      audio.evaluate(async (element) => {
        const media = element as HTMLMediaElement;
        if (!media.src) return { status: 0, body: '' };
        const response = await fetch(media.src, { headers: { Range: 'bytes=0-3' } });
        return { status: response.status, body: (await response.text()).slice(0, 4) };
      }),
    )
    .toEqual({ status: 206, body: 'RIFF' });
}

export async function documentAction(page: Page, action: RegExp): Promise<void> {
  await page.locator('.desktop-tx-bar').getByRole('button', { name: action }).click();
  if (action.test('New transcript') || action.test('新建转写稿')) await prepareManuscriptForm(page);
}

export async function openWaveformZoom(page: Page) {
  const control = page.getByTestId('desktop-wave-zoom');
  if ((await control.count()) && (await control.getAttribute('open')) === null) {
    await control.locator('summary').click();
  }
}

export async function prepareManuscriptForm(page: Page) {
  await expect(page.getByRole('dialog', { name: /^(New transcript|新建转写稿)$/ })).toBeVisible();
}

export async function expandContextPane(page: Page) {
  const toggle = page.locator('.app-left-rail-pane-toggle');
  const context = page.locator('.desktop-tx-context');
  await expect(toggle).toBeVisible();
  await expect
    .poll(async () => {
      if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
      return (
        (await toggle.getAttribute('aria-expanded')) === 'true' && (await context.isVisible())
      );
    })
    .toBe(true);
}

/** Retired read-page tools stay on the test harness after Dashboard became home. */
export async function openLegacyReadHarness(page: Page) {
  if (!dashboardEnabled) return;
  await page.evaluate(() => {
    history.pushState(null, '', '/?legacy-test-tools=1');
    dispatchEvent(new PopStateEvent('popstate'));
  });
  await expect(
    page.locator('main').getByRole('button', {
      name: /^(Open folder|打开文件夹|Open project…|打开项目…|app\.desktopRead\.openFolder)$/,
    }),
  ).toBeVisible();
}

async function expandInterlocutorMenu(page: Page, name: RegExp, depth: number) {
  const item = page.getByRole('menuitem', { name });
  await item.press('ArrowRight');
  await expect(item).toHaveAttribute('aria-expanded', 'true', { timeout: 5_000 });
  if (depth === 0) {
    await expect(page.getByRole('menuitem', { name: /^(Speaker|说话人)$/ })).toBeVisible({
      timeout: 5_000,
    });
    return;
  }
  await expect(
    page
      .getByRole('menu')
      .nth(depth + 1)
      .locator('button:not(:disabled)')
      .first(),
  ).toBeFocused({ timeout: 5_000 });
}

export async function openInterlocutorRole(page: Page, role: 'speaker' | 'addressee') {
  await expandInterlocutorMenu(page, /^(Interlocutor|会话人)$/, 0);
  const roleItem = page.getByRole('menuitem', {
    name: role === 'speaker' ? /^(Speaker|说话人)$/ : /^(Addressee|受话人)$/,
  });
  await roleItem.press('ArrowRight');
  const picker = page.locator('.interlocutor-picker').last();
  await expect(picker).toBeVisible({ timeout: 5_000 });
  await expect(picker.getByRole('searchbox')).toBeFocused({ timeout: 5_000 });
}

export async function openInterlocutorAssignment(page: Page, role: 'speaker' | 'addressee') {
  await openInterlocutorRole(page, role);
}

export function interlocutorPerson(page: Page, name: string | RegExp) {
  const label =
    typeof name === 'string'
      ? new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:\\s|$)`)
      : new RegExp(name.source.replace(/\$$/, '(?:\\s|$)'), name.flags);
  const picker = page.locator('.interlocutor-picker').last();
  return picker
    .getByRole('menuitemradio', { name: label })
    .or(picker.getByRole('menuitemcheckbox', { name: label }));
}

export function interlocutorClear(page: Page, role: 'speaker' | 'addressee') {
  return page.locator('.interlocutor-picker').last().getByRole('menuitem', {
    name: role === 'speaker' ? /^(Clear speaker|清除说话人)$/ : /^(Clear addressees|清除受话人)$/,
  });
}

export async function openLayerHeaderMenu(page: Page, name?: RegExp) {
  // Settle the shell layout before right-click; its pointerdown auto-collapse can move the target.
  const pane = page.locator('.app-left-rail-pane-toggle');
  if ((await pane.getAttribute('aria-expanded')) === 'true') await pane.click();
  await expect(pane).toHaveAttribute('aria-expanded', 'false');
  const label = page.locator('.desktop-tx-layer-name', name === undefined ? {} : { hasText: name });
  await label.first().click({ button: 'right' });
  const menu = page.getByRole('dialog', { name: /^(层样式|Layer style)$/ });
  await expect(menu).toBeVisible();
  return menu;
}

/** Drive the real shared import/form/picker flow, including its separate confirmation. */
export async function importManuscriptMedia(page: Page): Promise<void> {
  const transcript = page.getByRole('dialog', { name: /^(New transcript|新建转写稿)$/ });
  await transcript.getByRole('radio', { name: /^(Import recording|从本机导入)$/ }).check();
  await transcript.getByRole('button', { name: /^(Import asset|导入资料)$/ }).click();
  await page
    .getByRole('dialog', { name: /^(Import project asset|导入项目资料)$/ })
    .getByRole('button', { name: assetEmbeddedImportSubmit })
    .click();
  await expect(transcript.getByText(/^(Available for transcription|可用于转写)$/)).toBeVisible();
}
