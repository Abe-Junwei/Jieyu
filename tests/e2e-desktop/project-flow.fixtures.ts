import {_electron as electron,expect,type ElectronApplication,type Page} from '@playwright/test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import type {DesktopReadHost} from '../../src/desktop/projectReadHost';
type FlowWindow=Window&{jieyuDesktop:Required<DesktopReadHost>};
const packagedApp=process.env.JIEYU_PACKAGED_APP;
export const userDataOf=new WeakMap<ElectronApplication,string>();
export async function launch(
  name: string,
  keepUserData?: string,
  extraEnv?: Record<string, string>,
  chromiumArgs?: readonly string[],
  locale: 'en-US' | 'zh-CN' = 'en-US',
): Promise<ElectronApplication> {
  const userData = keepUserData ?? mkdtempSync(join(tmpdir(), `jieyu-m4c-${name}-`));
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string') env[key] = value;
  }
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.JIEYU_SQLITE_STORAGE_PORT;
  if (extraEnv !== undefined) Object.assign(env, extraEnv);
  env.JIEYU_DESKTOP_HIDE_WINDOW = process.env.JIEYU_DESKTOP_HIDE_WINDOW ?? (process.env.CI === 'true' ? '0' : '1');
  if (packagedApp !== undefined) delete env.JIEYU_VITE_DEV_SERVER;
  env.JIEYU_DESKTOP_USER_DATA = userData;
  const args = [...(chromiumArgs ?? [])];
  if (packagedApp === undefined) args.push(join(process.cwd(), 'electron/dist/main.js'));
  const app = await electron.launch(
    packagedApp === undefined
      ? { args, env, locale, timeout: 60_000 }
      : { executablePath: packagedApp, args, env, locale, timeout: 60_000 },
  );
  if (env.JIEYU_DESKTOP_HIDE_WINDOW === '1') {
    const window = await app.browserWindow(await app.firstWindow());
    expect(await window.evaluate(win => ({ visible: win.isVisible(), focused: win.isFocused() })))
      .toEqual({ visible: false, focused: false });
  }
  userDataOf.set(app, userData);
  if (keepUserData === undefined) {
    app.process().on('exit', () => {
      rmSync(userData, { recursive: true, force: true });
    });
  }
  return app;
}


export function desktopCall<T>(page: Page, sessionId: string, method: string, args: unknown): Promise<T> {
  return page.evaluate(
    async (input) => {
      const host = (window as unknown as FlowWindow).jieyuDesktop;
      return host.desktopCall(input.sessionId, input.method, input.args);
    },
    { sessionId, method, args },
  ) as Promise<T>;
}


export async function stubFolderDialog(app: ElectronApplication, projectFolder: string): Promise<void> {
  await app.evaluate((main, picked) => {
    const host = main as unknown as {
      dialog: {
        showOpenDialog: () => Promise<{ canceled: boolean; filePaths: string[] }>;
      };
    };
    host.dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [picked] });
  }, projectFolder);
}


export async function rememberChosenSession(app: ElectronApplication): Promise<void> {
  await app.evaluate((main) => {
    const electron = main as unknown as {
      ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => Promise<unknown>> };
    };
    const original = electron.ipcMain._invokeHandlers.get('desktop:choose-folder');
    if (original === undefined) throw new Error('choose-folder handler missing');
    electron.ipcMain._invokeHandlers.set('desktop:choose-folder', async (...args) => {
      (globalThis as { flowSession?: unknown }).flowSession = undefined;
      const opened = await original(...args);
      (globalThis as { flowSession?: unknown }).flowSession = opened;
      return opened;
    });
  });
}


export async function chosenSessionId(app: ElectronApplication): Promise<string> {
  let sessionId = '';
  await expect.poll(async () => {
    sessionId = await app.evaluate(() =>
      (globalThis as { flowSession?: { sessionId?: string } }).flowSession?.sessionId ?? '',
    );
    return sessionId;
  }, { message: 'opened session missing' }).not.toBe('');
  return sessionId;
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


export async function waitForAudio(page: Page): Promise<void> {
  const audio = page.locator('audio');
  const audioState = await audio.evaluate((element) => {
    const media = element as HTMLAudioElement;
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
  const ranged = await audio.evaluate(async (element) => {
    const media = element as HTMLAudioElement;
    const response = await fetch(media.src, { headers: { Range: 'bytes=0-3' } });
    return { status: response.status, body: await response.text() };
  });
  expect(ranged).toEqual({ status: 206, body: 'RIFF' });
}

export async function documentAction(page:Page, action:RegExp):Promise<void> {
  await page.locator('.desktop-tx-bar').getByRole('button',{name:action}).click();
}

export async function openWaveformZoom(page: Page) {
  const control = page.getByTestId('desktop-wave-zoom');
  if (await control.count() && await control.getAttribute('open') === null) {
    await control.locator('summary').click();
  }
}

export async function openLayerHeaderMenu(page: Page, name?: RegExp) {
  // Settle the shell layout before right-click; its pointerdown auto-collapse can move the target.
  const pane = page.locator('.app-left-rail-pane-toggle');
  if (await pane.getAttribute('aria-expanded') === 'true') await pane.click();
  await expect(pane).toHaveAttribute('aria-expanded', 'false');
  const label = page.locator('.desktop-tx-layer-name', name === undefined ? {} : { hasText: name });
  await label.first().click({ button: 'right' });
  const menu = page.getByRole('dialog', { name: /^(层样式|Layer style)$/ });
  await expect(menu).toBeVisible();
  return menu;
}
