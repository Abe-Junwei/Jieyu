import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';

function run(args) {
  const result = spawnSync(npm, args, { cwd: root, stdio: 'inherit' });
  if ((result.status ?? 1) !== 0) {
    throw new Error(`beforePack step failed: npm ${args.join(' ')} (exit ${result.status ?? 1})`);
  }
}

/** electron-builder loads this module and calls the named/default export. */
export async function beforePack(_context) {
  // Packaged apps must ship a freshly built, checked desktop help tree — never a stale folder.
  run(['--prefix', 'user-guide', 'run', 'docs:build:desktop']);
  run(['--prefix', 'user-guide', 'run', 'guide:check', '--', 'desktop']);
}

export default beforePack;
