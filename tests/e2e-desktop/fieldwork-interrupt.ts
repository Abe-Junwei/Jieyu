import type { ElectronApplication } from '@playwright/test';
export type IpcHost = {
  ipcMain: { _invokeHandlers: Map<string, (...args: unknown[]) => Promise<unknown>> };
};

// Fail both pre-commit attempts, or drop replies after the real SQLite commit.
export async function interruptSave(
  app: ElectronApplication,
  mode: 'before' | 'after',
  method = 'manuscripts.metadata.update',
) {
  await app.evaluate(
    (main, { mode, method }) => {
      const calls = (main as unknown as IpcHost).ipcMain._invokeHandlers;
      const original = calls.get('desktop:call')!;
      let lost = false;
      let attempts = 0;
      calls.set('desktop:call', async (...args) => {
        if (mode === 'before' && args[2] === method) {
          if (++attempts === 2) calls.set('desktop:call', original);
          throw new Error('Write unavailable');
        }
        const result = await original(...args);
        if (args[2] === method && !lost) {
          lost = true;
          throw new Error('Lost save reply');
        }
        if (lost && args[2] === 'units.inspectEdit') {
          calls.set('desktop:call', original);
          throw new Error('Lost inspection reply');
        }
        return result;
      });
    },
    { mode, method },
  );
}
