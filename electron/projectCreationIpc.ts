import { BrowserWindow, dialog, ipcMain } from 'electron';
import type { IpcMainInvokeEvent } from 'electron';
import { CreationCatalog } from '../src/desktop/creationCatalog';
import { ProjectCreationHost } from '../src/desktop/projectCreationHost';
import { runProjectCreation } from './projectCreationProcess';

export function registerProjectCreationIpc(
  root: string,
  assetsRoot: string,
  trusted: (event: IpcMainInvokeEvent) => boolean,
  onOpened: (sessionId: string) => void,
  rememberOpened: (opened: {
    sessionId: string;
  }) => Promise<{ sessionId: string; recentProjectsUnavailable?: true }>,
): void {
  const host = new ProjectCreationHost(
    root,
    async (owner) => {
      const window = BrowserWindow.getAllWindows().find((win) => win.webContents.id === owner);
      if (!window || window.isDestroyed()) return null;
      const picked = await dialog.showOpenDialog(window, { properties: ['openDirectory'] });
      return picked.canceled ? null : (picked.filePaths[0] ?? null);
    },
    (action, input, authority) => runProjectCreation(root, action, input, authority),
    onOpened,
    rememberOpened,
  );
  const owners = new Set<number>();
  const register = (name: string, run: (owner: number, ...args: unknown[]) => unknown) => {
    ipcMain.handle(`desktop:${name}`, (event: IpcMainInvokeEvent, ...args: unknown[]) => {
      if (!trusted(event)) throw new Error('creation sender refused');
      const owner = event.sender.id;
      if (!owners.has(owner)) {
        owners.add(owner);
        event.sender.on('did-start-navigation', (details) => {
          if (details.isMainFrame && !details.isSameDocument) host.revokeOwner(owner);
        });
        event.sender.once('destroyed', () => {
          owners.delete(owner);
          host.revokeOwner(owner);
        });
      }
      return run(owner, ...args);
    });
  };
  const catalog = new CreationCatalog(assetsRoot);
  register('creation-catalog', async (_owner, input) => {
    try {
      return await catalog.search(input);
    } catch {
      throw new Error('creation catalog unavailable');
    }
  });
  register('choose-creation-parent', (owner, sessionId) => host.choose(owner, sessionId));
  register('create-configured-project', (owner, grant, fields) =>
    host.submit(owner, grant, fields),
  );
  register('project-creation-command', (owner, grant, action) =>
    host.command(owner, grant, action),
  );
  register('open-created-project', (owner, grant) => host.open(owner, grant));
}
