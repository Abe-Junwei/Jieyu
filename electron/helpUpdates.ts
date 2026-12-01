import { app, BrowserWindow } from 'electron';
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import path from 'node:path';
import {
  confirmHelpUpdates,
  helpUpdateSnapshot,
  initialHelpUpdatePreferences,
  parseHelpUpdatePreferences,
  type HelpUpdateCatalog,
  type HelpUpdatePreferences,
} from '../src/desktop/helpUpdateState';

let preferences: HelpUpdatePreferences | null = null;
let persistenceFailed = false;
let pending: Promise<unknown> = Promise.resolve();

/** Serialized app UI preferences; never accesses a user project or help-session storage. */
function transact(root: string, seen: readonly string[] = [], features: readonly string[] = []) {
  const run = pending.then(async () => {
    const catalog = JSON.parse(
      await readFile(path.join(root, 'updates.json'), 'utf8'),
    ) as HelpUpdateCatalog;
    if (catalog.schema !== 1 || !Array.isArray(catalog.batches))
      throw new Error('Invalid help updates');
    const file = path.join(app.getPath('userData'), 'help-updates.json');
    let save = persistenceFailed || seen.length > 0 || features.length > 0;
    if (preferences === null) {
      try {
        preferences = parseHelpUpdatePreferences(JSON.parse(await readFile(file, 'utf8')));
      } catch {
        preferences = null;
      }
      if (preferences === null) {
        preferences = initialHelpUpdatePreferences(catalog);
        save = true;
      }
    }
    preferences = confirmHelpUpdates(catalog, preferences, seen, features);
    if (save) {
      const temporary = file + '.tmp';
      try {
        await mkdir(path.dirname(file), { recursive: true });
        await writeFile(temporary, JSON.stringify(preferences) + '\n', 'utf8');
        await rename(temporary, file);
        persistenceFailed = false;
      } catch (cause) {
        persistenceFailed = true;
        console.warn('Help update preferences kept for this session only', cause);
      }
    }
    return { catalog, state: helpUpdateSnapshot(catalog, preferences, persistenceFailed) };
  });
  pending = run.catch(() => {});
  return run;
}
export async function getHelpUpdates(root: string) {
  return (await transact(root)).state;
}
export async function helpUpdateReceiptData(root: string) {
  return transact(root);
}
export async function acknowledgeHelpUpdates(
  root: string,
  seen: readonly string[],
  features: readonly string[],
) {
  const { state } = await transact(root, seen, features);
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('desktop:help-updates-changed', state);
  }
}
