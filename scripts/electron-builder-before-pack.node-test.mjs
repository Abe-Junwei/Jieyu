import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { beforePack, npmLaunch } from './electron-builder-before-pack.mjs';

const root = path.resolve(import.meta.dirname, '..');
const nodeExe = 'C:\\Program Files\\nodejs\\node.exe';
const npmCli = 'C:\\Program Files\\nodejs\\node_modules\\npm\\bin\\npm-cli.js';

function recordSpawn() {
  const calls = [];
  return {
    calls,
    spawnSync(command, args, options) {
      calls.push({ command, args, options });
      return { status: 0 };
    },
  };
}

test('electron-builder beforePack module exports a callable hook', async () => {
  const file = path.resolve('scripts/electron-builder-before-pack.mjs');
  const loaded = await import(pathToFileURL(file).href);
  // Matches app-builder-lib resolveFunction(name='beforePack'): named export, else default, else module.
  const named = loaded.beforePack;
  const resolved = named == null ? loaded.default || loaded : named;
  assert.equal(typeof resolved, 'function', 'beforePack must resolve to a function for electron-builder');
  assert.equal(typeof loaded.default, 'function');
  assert.equal(loaded.default, loaded.beforePack);
});

test('windows beforePack runs npm-cli.js with node and does not spawn npm.cmd', async () => {
  const { calls, spawnSync: record } = recordSpawn();
  await beforePack(undefined, {
    spawnSync: record,
    platform: 'win32',
    env: { npm_execpath: 'D:\\tools\\npm\\bin\\npm-cli.js' },
    execPath: 'D:\\tools\\node.exe',
  });

  assert.equal(calls.length, 2);
  assert.deepEqual(calls.map((call) => call.command), ['D:\\tools\\node.exe', 'D:\\tools\\node.exe']);
  assert.deepEqual(calls[0].args, [
    'D:\\tools\\npm\\bin\\npm-cli.js',
    '--prefix',
    'user-guide',
    'run',
    'docs:build:desktop',
  ]);
  assert.deepEqual(calls[1].args, [
    'D:\\tools\\npm\\bin\\npm-cli.js',
    '--prefix',
    'user-guide',
    'run',
    'guide:check',
    '--',
    'desktop',
  ]);
  for (const call of calls) {
    assert.equal(call.command.includes('npm.cmd'), false);
    assert.equal(call.args.some((arg) => String(arg).endsWith('npm.cmd')), false);
    assert.equal(Object.hasOwn(call.options, 'shell'), false);
    assert.equal(call.options.stdio, 'inherit');
    assert.equal(call.options.cwd, root);
  }
});

test('windows beforePack falls back to the npm CLI beside node.exe', async () => {
  const { calls, spawnSync: record } = recordSpawn();
  await beforePack(undefined, {
    spawnSync: record,
    platform: 'win32',
    env: {},
    execPath: nodeExe,
  });

  assert.equal(calls.length, 2);
  assert.equal(calls[0].command, nodeExe);
  assert.equal(calls[0].args[0], npmCli);
  assert.equal(Object.hasOwn(calls[0].options, 'shell'), false);
});

test('non-windows beforePack still spawns npm without a shell', async () => {
  const { calls, spawnSync: record } = recordSpawn();
  await beforePack(undefined, {
    spawnSync: record,
    platform: 'linux',
    env: { npm_execpath: '/ignored/npm-cli.js' },
    execPath: '/ignored/node',
  });

  assert.deepEqual(calls[0], {
    command: 'npm',
    args: ['--prefix', 'user-guide', 'run', 'docs:build:desktop'],
    options: { cwd: root, stdio: 'inherit' },
  });
  assert.deepEqual(calls[1].args, ['--prefix', 'user-guide', 'run', 'guide:check', '--', 'desktop']);
});

test('a failed windows launch aborts before the second guide step', async () => {
  const calls = [];
  await assert.rejects(
    () => beforePack(undefined, {
      spawnSync(command, args, options) {
        calls.push({ command, args, options });
        return { status: null, error: Object.assign(new Error('spawn EINVAL'), { code: 'EINVAL' }) };
      },
      platform: 'win32',
      env: {},
      execPath: nodeExe,
    }),
    /beforePack step failed: npm --prefix user-guide run docs:build:desktop \(exit 1 EINVAL\)/,
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].command, nodeExe);
  assert.equal(calls[0].args[0], npmCli);
});

test('linux npm launch can start npm', () => {
  const spec = npmLaunch(['--version'], { platform: 'linux', env: {}, execPath: process.execPath });
  assert.equal(spec.command, 'npm');
  assert.deepEqual(spec.args, ['--version']);
  assert.equal(Object.hasOwn(spec.options, 'shell'), false);
  const result = spawnSync(spec.command, spec.args, {
    cwd: spec.options.cwd,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /\d+\.\d+\.\d+/);
});
