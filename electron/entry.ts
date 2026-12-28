import { join } from 'node:path';
import { app } from 'electron';
import { writeSync } from 'node:fs';

// Keep the GUI's protocols, IPC, logging and profile initialization out of CLI invocations.
const args = process.argv.slice(app.isPackaged ? 1 : 2);
if (args[0] === '--jieyu-cli') {
  if (process.platform === 'darwin') app.setActivationPolicy('prohibited');
  const profile = process.env.JIEYU_DESKTOP_USER_DATA;
  if (profile) app.setPath('userData', profile);
  // Electron emits ready after the ESM entry finishes evaluating.
  void app
    .whenReady()
    .then(async () => {
      const { runDesktopCli } = await import('../src/desktop/cli/runCli');
      const result = await runDesktopCli(args.slice(args[1] === '--' ? 2 : 1), {
        version: app.getVersion(),
        readMap: async (command) => {
          const { basemapPreferences, placeSearchPreferences } =
            await import('./distributionPreferences');
          const root = app.getPath('userData');
          return command === 'map.basemapSummary'
            ? basemapPreferences(root, true).summary()
            : placeSearchPreferences(root).summary();
        },
        catalogRoot: app.isPackaged
          ? join(app.getAppPath(), 'dist/data/language-support')
          : join(process.cwd(), 'public/data/language-support'),
        logs: app.getPath('logs'),
        userData: app.getPath('userData'),
        systemLocale: app.getLocale(),
      });
      for (const [fd, text] of [
        [1, result.stdout],
        [2, result.stderr],
      ] as const) {
        const bytes = Buffer.from(text);
        for (let offset = 0; offset < bytes.length;)
          offset += writeSync(fd, bytes, offset, bytes.length - offset);
      }
      app.exit(result.exitCode);
    })
    .catch(() => app.exit(1));
} else {
  await import('./main');
}
