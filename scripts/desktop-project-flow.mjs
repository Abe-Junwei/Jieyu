import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { stripVTControlCharacters } from 'node:util';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { npmLaunch } from './electron-builder-before-pack.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const node = process.execPath;
const scratch = mkdtempSync(path.join(tmpdir(), 'jieyu-m4c-run-'));
const outFile = path.join(scratch, 'folder.txt');
let vite;
let folder = '';
let port = 0;
let devServer = '';

function run(command, args, env = process.env) {
  const result = spawnSync(command, args, { cwd: root, stdio: 'inherit', env });
  if (result.error) console.error(result.error.message);
  return result.status ?? 1;
}

function runNpm(args) {
  const launch = npmLaunch(args);
  return run(launch.command, launch.args);
}

function rebuildNodeSqlite() {
  return runNpm(['rebuild', 'better-sqlite3']);
}

async function freePort() {
  if (process.env.JIEYU_DESKTOP_FLOW_PORT) {
    const requested = Number(process.env.JIEYU_DESKTOP_FLOW_PORT);
    if (!Number.isInteger(requested) || requested <= 0) throw new Error('JIEYU_DESKTOP_FLOW_PORT must be a positive integer');
    return requested;
  }
  const server = createServer();
  const chosen = await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (address === null || typeof address === 'string') reject(new Error('failed to reserve a TCP port'));
      else resolve(address.port);
    });
  });
  await new Promise((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())));
  return chosen;
}

let status = 0;
try {
  port = await freePort();
  devServer = `http://127.0.0.1:${port}/desktop-project`;
  status = rebuildNodeSqlite();
  if (status === 0) {
    status = run(
      node,
      [
        path.join(root, 'node_modules/vitest/vitest.mjs'),
        'run',
        'src/db/desktop/projectFlowSeed.test.ts',
        '--maxWorkers=1',
      ],
      { ...process.env, JIEYU_DESKTOP_FLOW_OUT: outFile },
    );
  }
  if (status === 0) folder = readFileSync(outFile, 'utf8').trim();
  if (status === 0) {
    status = run(node, [
      path.join(root, 'node_modules/vite/bin/vite.js'),
      'build',
      '--config',
      'electron/vite.config.ts',
    ]);
  }
  if (status === 0) {
    status = run(node, [
      path.join(root, 'node_modules/vite/bin/vite.js'),
      'build',
      '--config',
      'electron/vite.preload.config.ts',
    ]);
  }
  if (status === 0) {
    let sawListen = false;
    let viteOutput = '';
    vite = spawn(
      node,
      [
        path.join(root, 'node_modules/vite/bin/vite.js'),
        ...(process.env.VITE_DESKTOP_DASHBOARD_V1_ENABLED === '1' ? [] : ['--config', 'tests/e2e-desktop/vite.legacy.config.ts']),
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--strictPort',
      ],
      {
        cwd: root,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          VITE_DESKTOP_MODEL_CANDIDATES_ENABLED: 'true',
          VITE_DESKTOP_TRANSCRIPTION_WORKSPACE_ENABLED: 'true',
          VITE_DESKTOP_TRANSCRIPTION_BATCH_EDITING_ENABLED: process.env.VITE_DESKTOP_TRANSCRIPTION_BATCH_EDITING_ENABLED ?? 'true',
          VITE_DESKTOP_TRANSCRIPTION_AUTO_SEGMENT_ENABLED: 'true',
          VITE_DESKTOP_TRANSCRIPTION_UNTIMED_ENABLED: process.env.VITE_DESKTOP_TRANSCRIPTION_UNTIMED_ENABLED ?? 'true',
          VITE_DESKTOP_HELP_ENABLED: 'true',
        },
      },
    );
    const onChunk = (chunk) => {
      const text = String(chunk);
      viteOutput += text;
      process.stdout.write(text);
      if (stripVTControlCharacters(viteOutput).includes(`http://127.0.0.1:${port}/`)) sawListen = true;
    };
    vite.stdout.on('data', onChunk);
    vite.stderr.on('data', onChunk);
    await waitForDevServer(() => sawListen, () => viteOutput);
    status = run(node, [
      path.join(root, 'node_modules/@electron/rebuild/lib/cli.js'),
      '-f',
      '-w',
      'better-sqlite3',
    ]);
  }
  if (status === 0) {
    status = runNpm(['--prefix', 'user-guide', 'run', 'docs:build:desktop']);
  }
  if (status === 0) {
    status = runNpm(['--prefix', 'user-guide', 'run', 'guide:check', '--', 'desktop']);
  }
  if (status === 0) {
    const playwright = [
      path.join(root, 'node_modules/playwright/cli.js'),
      'test',
      '--config',
      'playwright.desktop-project.config.ts',
      ...process.argv.slice(2),
    ];
    const needsXvfb = process.platform === 'linux' && !process.env.DISPLAY;
    const flowEnv = {
      ...process.env,
      VITE_DESKTOP_MODEL_CANDIDATES_ENABLED: 'true',
      VITE_DESKTOP_HELP_ENABLED: 'true',
      JIEYU_DESKTOP_FLOW_FOLDER: folder,
      JIEYU_VITE_DEV_SERVER: devServer,
      JIEYU_DESKTOP_FLOW_PORT: String(port),
      JIEYU_DESKTOP_HIDE_WINDOW:
        process.env.JIEYU_DESKTOP_HIDE_WINDOW ?? (process.env.CI === 'true' ? '0' : '1'),
    };
    delete flowEnv.JIEYU_SQLITE_STORAGE_PORT;
    status = needsXvfb
      ? run('xvfb-run', ['-a', node, ...playwright], flowEnv)
      : run(node, playwright, flowEnv);
  }
} catch (error) {
  console.error(error);
  if (status === 0) status = 1;
} finally {
  if (vite && !vite.killed) vite.kill();
  rebuildNodeSqlite();
  if (folder.length > 0) rmSync(folder, { recursive: true, force: true });
  rmSync(scratch, { recursive: true, force: true });
}
process.exitCode = status;

async function waitForDevServer(sawListen, outputOf) {
  const deadline = Date.now() + 90_000;
  let last = 'not started';
  while (Date.now() < deadline) {
    if (vite.exitCode !== null) {
      throw new Error(`vite exited ${vite.exitCode} before serving ${devServer}\n${outputOf()}`);
    }
    if (sawListen()) {
      try {
        const response = await fetch(devServer);
        if (response.ok) return;
        last = String(response.status);
      } catch (error) {
        last = error instanceof Error ? error.message : String(error);
      }
    } else {
      last = 'waiting for this vite listen banner';
    }
    await delay(250);
  }
  throw new Error(`dev server did not answer on ${devServer}: ${last}\n${outputOf()}`);
}
