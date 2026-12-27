// Run from the checkout on macOS or Windows. Never patch the installed Electron.
import { strict as assert } from 'node:assert';
import { cpSync, renameSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, basename } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import electron from 'electron';
import fuses from '@electron/fuses';

const mac = process.platform === 'darwin';
assert(mac || process.platform === 'win32');
const root = mkdtempSync(join(tmpdir(), 'jieyu-cli-'));
console.log({ root });
const bundle = mac ? join(root, 'Electron.app') : join(root, 'dist');
cpSync(mac ? join(dirname(electron), '../..') : dirname(electron), bundle, {
  recursive: true,
  verbatimSymlinks: true,
  filter: (file) => basename(file) !== 'default_app.asar',
});
const exe = mac ? join(bundle, 'Contents/MacOS/Electron') : join(bundle, 'electron.exe');
const renamed = join(dirname(exe), mac ? 'JieyuProbe' : 'JieyuProbe.exe');
renameSync(exe, renamed);
if (mac)
  execFileSync('plutil', [
    '-replace',
    'CFBundleExecutable',
    '-string',
    'JieyuProbe',
    join(bundle, 'Contents/Info.plist'),
  ]);
const appDir = join(bundle, mac ? 'Contents/Resources' : 'resources', 'app');
mkdirSync(appDir);
writeFileSync(
  join(appDir, 'package.json'),
  JSON.stringify({ name: 'jieyu-cli-probe', version: '1.0.0', main: 'index.js' }),
);
writeFileSync(
  join(appDir, 'index.js'),
  `
const { app, BrowserWindow } = require('electron');
const { writeSync } = require('node:fs');
if (app.dock) app.dock.hide();
app.whenReady().then(() => {
  const code = Number(process.argv.at(-1));
  writeSync(1, JSON.stringify({ packaged: app.isPackaged, windows: BrowserWindow.getAllWindows().length,
    dock: app.dock?.isVisible() ?? null, version: process.versions.electron, code }) + '\\n');
  writeSync(2, 'probe-stderr\\n');
  app.exit(code);
});
`,
);
const target = mac ? bundle : renamed;
const key = fuses.FuseV1Options.RunAsNode;
const installed = mac ? join(dirname(electron), '../..') : electron;
const original = (await fuses.getCurrentFuseWire(installed))[key];
await fuses.flipFuses(target, { version: fuses.FuseVersion.V1, [key]: false });
assert.equal((await fuses.getCurrentFuseWire(target))[key], '0'.charCodeAt(0));
assert.equal((await fuses.getCurrentFuseWire(installed))[key], original);
if (mac) execFileSync('codesign', ['--force', '--deep', '--sign', '-', bundle]);
for (const code of [0, 3, 4, 0, 0]) {
  const start = performance.now();
  const result = spawnSync(
    renamed,
    ['--user-data-dir=' + join(root, 'profile'), 'inspect', String(code)],
    {
      encoding: 'utf8',
      timeout: 15000,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    },
  );
  console.log({
    ms: Math.round(performance.now() - start),
    status: result.status,
    stdout: result.stdout,
    stderr: result.stderr,
  });
  if (result.error) throw result.error;
  assert.equal(result.status, code);
  assert(result.stderr.includes('probe-stderr'));
  const report = JSON.parse(result.stdout);
  assert.equal(report.code, code);
  assert.equal(report.packaged, true);
  assert.equal(report.windows, 0);
  assert.equal(report.dock, mac ? false : null);
}
