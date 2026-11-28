import { app, BrowserWindow, session, shell } from 'electron';
import type { WebContents } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HELP_ORIGIN,
  HELP_SCHEME,
  allowedHelpExternal,
  helpCsp,
  resolveHelpFile,
} from '../src/desktop/helpDocument';
import { HELP_CONTENT_MISSING, HELP_TOPIC_UNKNOWN } from '../src/desktop/helpErrors';

let help: BrowserWindow | null = null;
let installed = false;
let owner: { contents: WebContents; onDestroyed: () => void } | null = null;
/** Count of owner `destroyed` handlers this module currently holds (not Electron/Playwright totals). */
let ownerDestroyedBindings = 0;

function desktopWindowsHidden(): boolean {
  return process.env.JIEYU_DESKTOP_HIDE_WINDOW === '1';
}

function helpRoot(): string {
  // electron/dist/main.js → repository root during development.
  const appRoot = app.isPackaged
    ? app.getAppPath()
    : path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
  return path.join(appRoot, 'user-guide/.vitepress/dist/desktop');
}

async function readJson<T>(file: string): Promise<T> {
  try {
    return JSON.parse(await readFile(file, 'utf8')) as T;
  } catch {
    throw new Error(HELP_CONTENT_MISSING);
  }
}

async function isFile(file: string): Promise<boolean> {
  try {
    return (await stat(file)).isFile();
  } catch {
    return false;
  }
}

function focusWindowOf(contents: WebContents | null): void {
  if (desktopWindowsHidden() || contents === null || contents.isDestroyed()) return;
  const win = BrowserWindow.fromWebContents(contents);
  if (win === null || win.isDestroyed()) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function unbindOwner(): WebContents | null {
  if (owner === null) return null;
  const { contents, onDestroyed } = owner;
  owner = null;
  if (!contents.isDestroyed()) contents.removeListener('destroyed', onDestroyed);
  ownerDestroyedBindings = Math.max(0, ownerDestroyedBindings - 1);
  return contents;
}

/** The help window belongs to the most recent requester and closes with it. */
function bindOwner(contents: WebContents): void {
  if (owner?.contents === contents) return;
  unbindOwner();
  const onDestroyed = () => {
    if (owner?.contents === contents) {
      owner = null;
      ownerDestroyedBindings = Math.max(0, ownerDestroyedBindings - 1);
    }
    if (help && !help.isDestroyed()) help.destroy();
  };
  contents.once('destroyed', onDestroyed);
  ownerDestroyedBindings += 1;
  owner = { contents, onDestroyed };
}

function installProtocol(root: string, hashes: Record<string, string[]>): void {
  const partition = session.fromPartition('jieyu-help');
  partition.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  partition.setPermissionCheckHandler(() => false);
  partition.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*'] },
    (_details, callback) => callback({ cancel: true }),
  );
  partition.protocol.handle(HELP_SCHEME, async (request) => {
    const resource = resolveHelpFile(root, request.url);
    if (!resource || !(await isFile(resource.file))) return new Response(null, { status: 404 });
    return new Response(await readFile(resource.file), {
      headers: {
        'Content-Type': resource.mime,
        'Content-Security-Policy': helpCsp(hashes[resource.route] ?? []),
        'X-Content-Type-Options': 'nosniff',
      },
    });
  });
}

export async function openHelpWindow(
  requester: WebContents,
  topic: unknown,
  theme?: unknown,
): Promise<void> {
  if (typeof topic !== 'string' || !/^[a-z][a-z0-9-]*$/.test(topic))
    throw new Error(HELP_TOPIC_UNKNOWN);
  const root = helpRoot();
  const topics = await readJson<Record<string, unknown>>(path.join(root, 'help-topics.json'));
  const destination = topics[topic];
  if (
    !Object.hasOwn(topics, topic) ||
    typeof destination !== 'string' ||
    !destination.startsWith('/') ||
    !resolveHelpFile(root, HELP_ORIGIN + destination)
  )
    throw new Error(HELP_TOPIC_UNKNOWN);
  if (!installed) {
    installProtocol(
      root,
      await readJson<Record<string, string[]>>(path.join(root, 'script-hashes.json')),
    );
    installed = true;
  }
  if (!help || help.isDestroyed()) {
    help = new BrowserWindow({
      width: 1280,
      height: 860,
      minWidth: 760,
      minHeight: 540,
      title: '解语使用说明',
      show: !desktopWindowsHidden(),
      webPreferences: {
        session: session.fromPartition('jieyu-help'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    const current = help;
    current.webContents.setWindowOpenHandler(({ url }) => {
      if (allowedHelpExternal(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    current.webContents.on('will-navigate', (event, url) => {
      if (!resolveHelpFile(root, url)) {
        event.preventDefault();
        if (allowedHelpExternal(url)) void shell.openExternal(url);
      }
    });
    current.on('closed', () => {
      if (help !== current) return;
      help = null;
      focusWindowOf(unbindOwner());
    });
  }
  bindOwner(requester);
  const hash = destination.indexOf('#');
  const route = hash < 0 ? destination : destination.slice(0, hash);
  const query = theme === 'light' || theme === 'dark' ? `?theme=${theme}` : '';
  await help.loadURL(HELP_ORIGIN + route + query + (hash < 0 ? '' : destination.slice(hash)));
  if (!desktopWindowsHidden()) help.focus();
}

if (process.env.JIEYU_DESKTOP_TEST_HOOKS === '1') {
  (
    globalThis as { __jieyuHelpOwnerDestroyedBindings?: () => number }
  ).__jieyuHelpOwnerDestroyedBindings = () => ownerDestroyedBindings;
}
