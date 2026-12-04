import { build } from 'vite';
import fs from 'node:fs';
import path from 'node:path';
import { loadDesktop1d1FormatProposal } from '../../scripts/lib/desktop-1d1-format-proposal.mjs';
/** Isolated candidate build only. Never changes the production schema or frozen record. */
export async function buildCreationCandidateApp(output: string): Promise<string> {
  const sql = loadDesktop1d1FormatProposal().sql;
  await build({
    configFile: 'electron/vite.config.ts',
    logLevel: 'silent',
    plugins: [
      {
        name: 'candidate-37-only',
        load(id) {
          if (id.endsWith('/src/db/desktop/schema.ts'))
            return `export const DESKTOP_PROJECT_APPLICATION_ID=0x4a59504a; export const DESKTOP_PROJECT_USER_VERSION=37; export const DESKTOP_PROJECT_SCHEMA_SQL=${JSON.stringify(sql)};`;
          return undefined;
        },
      },
    ],
    build: { outDir: output },
  });
  fs.copyFileSync(path.resolve('electron/dist/preload.cjs'), path.join(output, 'preload.cjs'));
  return path.join(output, 'main.js');
}
