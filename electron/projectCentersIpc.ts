import { runProjectTask } from './projectClose';
import { ipcMain, dialog, type IpcMainInvokeEvent } from 'electron';
import { ProjectCenterHost } from '../src/desktop/projectCenterHost';
import { trashFile } from './trashFile';
export function registerProjectCentersIpc(
  root: string,
  trusted: (event: IpcMainInvokeEvent) => boolean,
  openCopy: (folder: string, expectedProjectId: string) => Promise<{ sessionId: string }>,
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
    trashFile,
  );
  ipcMain.handle('desktop:project-center', (event, input: unknown) => {
    if (!trusted(event)) throw new Error('project center sender refused');
    return runProjectTask(() => host.run(event.sender.id, input));
  });
}
