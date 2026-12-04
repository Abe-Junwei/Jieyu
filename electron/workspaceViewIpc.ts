import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import { WorkspaceViewStore } from '../src/desktop/workspaceView';

export function registerWorkspaceViewIpc(
  root: string,
  trusted: (event: IpcMainInvokeEvent) => boolean,
): void {
  const store = new WorkspaceViewStore(root);
  ipcMain.handle('desktop:workspace-view-read', (event) => {
    if (!trusted(event)) throw new Error('untrusted window');
    return store.read();
  });
  ipcMain.handle('desktop:workspace-view-write', (event, view: unknown) => {
    if (!trusted(event)) throw new Error('untrusted window');
    return store.write(view);
  });
}
