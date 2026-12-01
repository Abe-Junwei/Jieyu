import { randomUUID } from 'node:crypto';
import { acknowledgeHelpUpdates, helpUpdateReceiptData } from './helpUpdates';
import {
  makeHelpUpdateReceipt,
  parseHelpUpdateAction,
  type HelpUpdateReceipt,
} from '../src/desktop/helpUpdateReceipt';
import { app, BrowserWindow, WebContentsView, session, shell } from 'electron';
import type { WebContents } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  HELP_ORIGIN,
  HELP_RETURN_URL,
  HELP_SCHEME,
  allowedHelpExternal,
  helpCsp,
  resolveHelpFile,
} from '../src/desktop/helpDocument';
import { HELP_CONTENT_MISSING, HELP_TOPIC_UNKNOWN } from '../src/desktop/helpErrors';

let view: WebContentsView | null = null;
let host: BrowserWindow | null = null;
let requesterContents: WebContents | null = null;
let installed = false;
let updateReceipt: HelpUpdateReceipt | null = null;
let hostClosedListener: (() => void) | null = null;

export const HELP_CLOSED_CHANNEL = 'desktop:help-closed';

export function helpRoot(): string {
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

function installProtocol(root: string, hashes: Record<string, string[]>): void {
  const partition = session.fromPartition('jieyu-help');
  partition.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  partition.setPermissionCheckHandler(() => false);
  partition.webRequest.onBeforeRequest(
    { urls: ['http://*/*', 'https://*/*'] },
    (_details, callback) => callback({ cancel: true }),
  );
  partition.protocol.handle(HELP_SCHEME, async (request) => {
    if (request.method === 'POST') {
      const action =
        view && !view.webContents.isDestroyed()
          ? parseHelpUpdateAction(request.url, view.webContents.getURL(), updateReceipt)
          : null;
      if (!action) return new Response(null, { status: 403 });
      await acknowledgeHelpUpdates(root, action.seen, action.features);
      return new Response(null, { status: 204 });
    }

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

export type HelpBounds = { x: number; y: number; width: number; height: number };

/** `zoom` converts the renderer's CSS pixels into the window's DIP space. */
export function parseHelpBounds(value: unknown, zoom = 1): HelpBounds {
  const bounds = value as Partial<HelpBounds> | null;
  const ok = (n: unknown): n is number =>
    typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 20000;
  if (!bounds || !ok(bounds.x) || !ok(bounds.y) || !ok(bounds.width) || !ok(bounds.height))
    throw new Error('Help bounds refused');
  const factor = Number.isFinite(zoom) && zoom > 0 ? zoom : 1;
  return {
    x: Math.round(bounds.x * factor),
    y: Math.round(bounds.y * factor),
    width: Math.round(bounds.width * factor),
    height: Math.round(bounds.height * factor),
  };
}

function desktopWindowsHidden(): boolean {
  return process.env.JIEYU_DESKTOP_HIDE_WINDOW === '1';
}

function teardown(): WebContents | null {
  const contents = requesterContents;
  const current = view;
  const window = host;
  if (window && hostClosedListener) window.removeListener('closed', hostClosedListener);
  hostClosedListener = null;
  updateReceipt = null;
  view = null;
  host = null;
  requesterContents = null;
  if (current) {
    if (window && !window.isDestroyed()) window.contentView.removeChildView(current);
    // 窗口已销毁时子视图的 webContents 可能已是 undefined
    const viewContents = current.webContents as WebContents | undefined;
    if (viewContents && !viewContents.isDestroyed()) viewContents.close();
  }
  return contents;
}

/** Closes the embedded guide; the application renderer underneath was never unmounted. */
export function closeHelpView(): void {
  const contents = teardown();
  if (!contents || contents.isDestroyed()) return;
  contents.send(HELP_CLOSED_CHANNEL);
  if (!desktopWindowsHidden()) contents.focus();
}

export function setHelpBounds(requester: WebContents, bounds: unknown): void {
  if (!view || requesterContents !== requester) return;
  view.setBounds(parseHelpBounds(bounds, requester.getZoomFactor()));
}

export async function openHelpView(
  requester: WebContents,
  topic: unknown,
  theme: unknown,
  rawBounds: unknown,
): Promise<void> {
  if (typeof topic !== 'string' || !/^[a-z][a-z0-9-]*$/.test(topic))
    throw new Error(HELP_TOPIC_UNKNOWN);
  const bounds = parseHelpBounds(rawBounds, requester.getZoomFactor());
  const window = BrowserWindow.fromWebContents(requester);
  if (!window || window.isDestroyed()) throw new Error('Help host window missing');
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
  const document = resolveHelpFile(root, HELP_ORIGIN + destination);
  if (!document || !(await isFile(document.file))) throw new Error(HELP_CONTENT_MISSING);
  if (!installed) {
    installProtocol(
      root,
      await readJson<Record<string, string[]>>(path.join(root, 'script-hashes.json')),
    );
    installed = true;
  }
  if (!view || !view.webContents || view.webContents.isDestroyed() || host !== window) {
    teardown();
    const created = new WebContentsView({
      webPreferences: {
        session: session.fromPartition('jieyu-help'),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
    created.webContents.setWindowOpenHandler(({ url }) => {
      if (allowedHelpExternal(url)) void shell.openExternal(url);
      return { action: 'deny' };
    });
    created.webContents.on('will-navigate', (event, url) => {
      event.preventDefault();
      if (url === HELP_RETURN_URL) {
        if (view === created) closeHelpView();
        return;
      }
      if (resolveHelpFile(root, url)) void created.webContents.loadURL(url);
      else if (allowedHelpExternal(url)) void shell.openExternal(url);
    });
    window.contentView.addChildView(created);
    hostClosedListener = () => {
      if (host === window) teardown();
    };
    window.once('closed', hostClosedListener);
    view = created;
    host = window;
    requesterContents = requester;
  }
  view.setBounds(bounds);
  const updateData = await helpUpdateReceiptData(root);
  updateReceipt = makeHelpUpdateReceipt(randomUUID(), updateData.catalog, updateData.state);
  const hash = destination.indexOf('#');
  const route = hash < 0 ? destination : destination.slice(0, hash);
  const params = new URLSearchParams();
  if (theme === 'light' || theme === 'dark') params.set('theme', theme);
  params.set('receipt', updateReceipt.token);
  params.set('unread', updateReceipt.ids.join(','));
  params.set('features', updateReceipt.features.join(','));
  const query = '?' + params.toString();
  await view.webContents.loadURL(
    HELP_ORIGIN + route + query + (hash < 0 ? '' : destination.slice(hash)),
  );
  if (!desktopWindowsHidden() && view) view.webContents.focus();
}
