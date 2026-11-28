import { app, BrowserWindow, session, shell } from 'electron';
import type { WebContents } from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { HELP_ORIGIN, HELP_SCHEME, allowedHelpExternal, helpCsp, resolveHelpFile } from '../src/desktop/helpDocument';

let help: BrowserWindow | null = null;
let installed = false;
let ownerContents: WebContents | null = null;
/** Count of owner `destroyed` handlers this module currently holds (not Electron/Playwright totals). */
let ownerDestroyedBindings = 0;

function desktopWindowsHidden(): boolean {
  return process.env.JIEYU_DESKTOP_HIDE_WINDOW === '1';
}

function focusOwnerWindow(): void {
  if (desktopWindowsHidden()) return;
  const owner = ownerContents ? BrowserWindow.fromWebContents(ownerContents) : null;
  if (owner === null || owner.isDestroyed()) return;
  if (owner.isMinimized()) owner.restore();
  owner.show();
  owner.focus();
}

export async function openHelpWindow(owner: WebContents, topic: unknown): Promise<void> {
  if (typeof topic !== 'string' || !/^[a-z][a-z0-9-]*$/.test(topic)) throw new Error('Unknown help topic');
  ownerContents = owner;
  const root = path.join(app.isPackaged ? app.getAppPath() : process.cwd(), 'user-guide/.vitepress/dist/desktop');
  const topics = JSON.parse(fs.readFileSync(path.join(root, 'help-topics.json'), 'utf8')) as Record<string, unknown>;
  const destination = topics[topic];
  if (!Object.hasOwn(topics, topic) || typeof destination !== 'string' || !destination.startsWith('/') || !resolveHelpFile(root, HELP_ORIGIN + destination)) throw new Error('Unknown help topic');
  const partition = session.fromPartition('jieyu-help');
  if (!installed) {
    const hashes = JSON.parse(fs.readFileSync(path.join(root, 'script-hashes.json'), 'utf8')) as Record<string, string[]>;
    partition.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
    partition.setPermissionCheckHandler(() => false);
    partition.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*'] }, (_details, callback) => callback({ cancel: true }));
    partition.protocol.handle(HELP_SCHEME, (request) => {
      const resource = resolveHelpFile(root, request.url);
      if (!resource || !fs.existsSync(resource.file) || !fs.statSync(resource.file).isFile()) return new Response(null, { status: 404 });
      return new Response(fs.readFileSync(resource.file), { headers: {
        'Content-Type': resource.mime, 'Content-Security-Policy': helpCsp(hashes[resource.route] ?? []),
        'X-Content-Type-Options': 'nosniff',
      } });
    });
    installed = true;
  }
  if (!help || help.isDestroyed()) {
    help = new BrowserWindow({
      width: 1280, height: 860, minWidth: 760, minHeight: 540, title: '解语使用说明',
      show: !desktopWindowsHidden(),
      webPreferences: { session: partition, contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    const current = help;
    const onOwnerDestroyed = () => {
      ownerDestroyedBindings = Math.max(0, ownerDestroyedBindings - 1);
      if (!current.isDestroyed()) current.destroy();
    };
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
      if (owner.listeners('destroyed').includes(onOwnerDestroyed)) {
        owner.removeListener('destroyed', onOwnerDestroyed);
        ownerDestroyedBindings = Math.max(0, ownerDestroyedBindings - 1);
      }
      if (help === current) help = null;
      focusOwnerWindow();
    });
    owner.once('destroyed', onOwnerDestroyed);
    ownerDestroyedBindings += 1;
  }
  await help.loadURL(HELP_ORIGIN + destination);
  if (!desktopWindowsHidden()) help.focus();
}

/** Test helper: bindings this module added for owner `destroyed`, not total Electron listeners. */
export function helpOwnerDestroyedBindingCountForTests(): number {
  return ownerDestroyedBindings;
}

(globalThis as { __jieyuHelpOwnerDestroyedBindings?: () => number }).__jieyuHelpOwnerDestroyedBindings =
  helpOwnerDestroyedBindingCountForTests;
