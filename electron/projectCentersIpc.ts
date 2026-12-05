import { ipcMain, dialog, type IpcMainInvokeEvent } from 'electron';
import { ProjectCenterHost } from '../src/desktop/projectCenterHost';
export function registerProjectCentersIpc(
  root: string,
  trusted: (event: IpcMainInvokeEvent) => boolean,
  openCopy: (folder: string) => Promise<{ sessionId: string }>,
) {
  const host = new ProjectCenterHost(
    root,
    async () => {
      const picked = await dialog.showOpenDialog({
        properties: ['openDirectory', 'createDirectory'],
      });
      return picked.filePaths[0] ?? null;
    },
    openCopy,
  );
  ipcMain.handle('desktop:project-center', (event, input: unknown) => {
    if (!trusted(event)) throw new Error('project center sender refused');
    return host.run(event.sender.id, input);
  });
}
