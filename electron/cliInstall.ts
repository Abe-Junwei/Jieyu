import { lstatSync, mkdirSync, readlinkSync, symlinkSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { desktopCliEn, desktopCliZh } from '../src/i18n/dictionaries/desktopCli';
import { cliLocale } from '../src/desktop/cli/locale';

export function commandLink(home: string, resources: string) {
  const file = join(home, '.local', 'bin', 'jieyu');
  const target = join(resources, 'jieyu');
  function owned() {
    return (
      lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink() === true &&
      readlinkSync(file) === target
    );
  }
  return {
    file,
    owned,
    install() {
      mkdirSync(dirname(file), { recursive: true });
      if (!owned()) symlinkSync(target, file);
    },
    uninstall() {
      if (!owned()) throw new Error('not owned');
      unlinkSync(file);
    },
  };
}

export function insertCliMenu(
  { app, MenuItem, dialog }: typeof import('electron'),
  menu: Electron.Menu,
) {
  if (process.platform !== 'darwin' || !app.isPackaged) return;
  const link = commandLink(app.getPath('home'), process.resourcesPath);
  const messages = () =>
    cliLocale(app.getPath('userData'), app.getLocale()) === 'zh-CN' ? desktopCliZh : desktopCliEn;
  let installed = false;
  const item = new MenuItem({
    id: 'jieyu-cli',
    label: messages()['cli.install'],
    click: () => {
      const dict = messages();
      try {
        if (installed) {
          link.uninstall();
          void dialog.showMessageBox({ message: dict['cli.removed'] });
        } else {
          link.install();
          void dialog.showMessageBox({ message: dict['cli.installed'], detail: link.file });
        }
      } catch {
        void dialog.showMessageBox({
          type: 'error',
          message: dict['cli.installFailed'],
          detail: link.file,
        });
      } finally {
        refresh();
      }
    },
  });
  menu.insert(1, item);
  const refresh = () => {
    installed = false;
    try {
      installed = link.owned();
    } catch {
      /* Report permission errors on click. */
    }
    item.label = messages()[installed ? 'cli.uninstall' : 'cli.install'];
  };
  refresh();
  menu.on('menu-will-show', refresh);
}
