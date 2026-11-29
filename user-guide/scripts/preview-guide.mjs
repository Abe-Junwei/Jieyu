import { existsSync } from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const guideRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(guideRoot, '.vitepress/dist/web');
if (!existsSync(path.join(outDir, '404.html'))) {
  console.error('Missing web build at .vitepress/dist/web/. Run: npm run docs:build');
  process.exit(1);
}
process.env.JIEYU_GUIDE_TARGET = 'web';
const result = spawnSync(
  process.execPath,
  [path.join(guideRoot, 'node_modules/vitepress/bin/vitepress.js'), 'preview', guideRoot],
  { cwd: guideRoot, stdio: 'inherit', env: process.env },
);
process.exit(result.status ?? 1);
