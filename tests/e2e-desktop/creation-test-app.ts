import { build } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
/** Isolated output directory using the production schema and worker; no DDL overrides. */
export async function buildCreationTestApp(output: string): Promise<string> {
  await build({
    configFile: 'electron/vite.config.ts',
    logLevel: 'silent',
    build: { outDir: output },
  });
  fs.copyFileSync(path.resolve('electron/dist/preload.cjs'), path.join(output, 'preload.cjs'));
  return path.join(output, 'main.js');
}
