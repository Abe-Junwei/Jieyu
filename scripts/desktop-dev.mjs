import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { stripVTControlCharacters } from 'node:util';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { npmLaunch } from './electron-builder-before-pack.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function reportDefaultBuild() {
  const sha = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
  const dirty = spawnSync('git', ['status', '--porcelain'], {
    cwd: root,
    encoding: 'utf8',
  }).stdout.trim();
  const overrides = Object.keys(process.env)
    .filter((key) => key.startsWith('VITE_'))
    .sort();
  console.log(`[desktop:dev] commit ${sha || '(unknown)'}`);
  console.log(`[desktop:dev] git status ${dirty ? 'dirty' : 'clean'}`);
  console.log(`[desktop:dev] VITE_ overrides ${overrides.length > 0 ? overrides.join(', ') : '(none)'}`);
}
const node = process.execPath;
let vite;
let electron;
let port = 0;
let devServer = '';
let stopping = false;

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

async function chosenPort() {
  if (process.env.JIEYU_DESKTOP_DEV_PORT) {
    const requested = Number(process.env.JIEYU_DESKTOP_DEV_PORT);
    if (!Number.isInteger(requested) || requested <= 0) {
      throw new Error('JIEYU_DESKTOP_DEV_PORT must be a positive integer');
    }
    return requested;
  }
  const preferred = 5173;
  if (await portFree(preferred)) return preferred;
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

async function portFree(candidate) {
  const server = createServer();
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(candidate, '127.0.0.1', resolve);
    });
    return true;
  } catch {
    return false;
  } finally {
    await new Promise((resolve) => server.close(() => resolve()));
  }
}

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

function stop(code = 0) {
  if (stopping) return;
  stopping = true;
  if (electron && electron.exitCode === null) electron.kill();
  if (vite && vite.exitCode === null) vite.kill();
  rebuildNodeSqlite();
  process.exitCode = code;
}

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

reportDefaultBuild();

let status = 0;
try {
  port = await chosenPort();
  devServer = `http://127.0.0.1:${port}/`;
  status = run(node, [
    path.join(root, 'node_modules/vite/bin/vite.js'),
    'build',
    '--config',
    'electron/vite.config.ts',
  ]);
  if (status === 0) {
    status = run(node, [
      path.join(root, 'node_modules/vite/bin/vite.js'),
      'build',
      '--config',
      'electron/vite.preload.config.ts',
    ]);
  }
  if (status === 0) {
    status = run(node, [
      path.join(root, 'node_modules/@electron/rebuild/lib/cli.js'),
      '-f',
      '-w',
      'better-sqlite3',
    ]);
  }
  if (status === 0) {
    let sawListen = false;
    let viteOutput = '';
    vite = spawn(
      node,
      [
        path.join(root, 'node_modules/vite/bin/vite.js'),
        '--host',
        '127.0.0.1',
        '--port',
        String(port),
        '--strictPort',
      ],
      { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], env: process.env },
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
  }
  if (status === 0) {
    const electronArgs = [path.join(root, 'node_modules/electron/cli.js')];
    if (process.platform === 'linux') {
      electronArgs.push('--password-store=basic', '--no-sandbox');
    }
    electronArgs.push('electron/dist/main.js');
    const electronEnv = { ...process.env, JIEYU_VITE_DEV_SERVER: devServer };
    delete electronEnv.JIEYU_DESKTOP_HIDE_WINDOW;
    const needsXvfb = process.platform === 'linux' && !process.env.DISPLAY;
    electron = needsXvfb
      ? spawn('xvfb-run', ['-a', node, ...electronArgs], {
          cwd: root,
          stdio: 'inherit',
          env: electronEnv,
        })
      : spawn(node, electronArgs, { cwd: root, stdio: 'inherit', env: electronEnv });
    status = await new Promise((resolve) => {
      electron.on('exit', (code) => resolve(code ?? 1));
    });
  }
} catch (error) {
  console.error(error);
  if (status === 0) status = 1;
} finally {
  stop(status);
}
