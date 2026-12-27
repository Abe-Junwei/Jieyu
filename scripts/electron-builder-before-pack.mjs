import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const GUIDE_STEPS = [
  ['--prefix', 'user-guide', 'run', 'docs:build:desktop'],
  ['--prefix', 'user-guide', 'run', 'guide:check', '--', 'desktop'],
];

/**
 * Windows cannot CreateProcess npm.cmd. Node >= 22.15 (DEP0190) also deprecates
 * passing an args array with shell:true. Run npm's JavaScript CLI with this
 * Node binary instead — npm sets npm_execpath when the pack was started via npm;
 * otherwise use the CLI installed beside node.exe.
 *
 * `hooks` is only for tests. electron-builder calls beforePack(context).
 */
export function npmLaunch(npmArgs, hooks = {}) {
  const platform = hooks.platform ?? process.platform;
  const env = hooks.env ?? process.env;
  const execPath = hooks.execPath ?? process.execPath;
  const options = { cwd: root, stdio: 'inherit' };
  if (platform === 'win32') {
    const cli = env.npm_execpath
      || path.win32.join(path.win32.dirname(execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js');
    return { command: execPath, args: [cli, ...npmArgs], options };
  }
  return { command: 'npm', args: [...npmArgs], options };
}

function runGuideSteps(hooks) {
  const spawn = hooks?.spawnSync ?? spawnSync;
  for (const npmArgs of GUIDE_STEPS) {
    const { command, args, options } = npmLaunch(npmArgs, hooks);
    const result = spawn(command, args, options);
    if ((result?.status ?? 1) !== 0) {
      const code = result?.error?.code ? ` ${result.error.code}` : '';
      throw new Error(`beforePack step failed: npm ${npmArgs.join(' ')} (exit ${result?.status ?? 1}${code})`);
    }
  }
}

/** electron-builder loads this module and calls the named/default export. */
export async function beforePack(_context, hooks) {
  runGuideSteps(hooks);
  if (_context?.electronPlatformName === 'win32') {
    const dir = path.join(root, '.tmp', 'cli-windows');
    mkdirSync(dir, { recursive: true });
    const compiler = path.join(process.env.SystemRoot, 'Microsoft.NET', 'Framework64', 'v4.0.30319', 'csc.exe');
    for (const [source, target] of [['Console','jieyu'], ['UserPath','UserPath']]) {
      const args = ['/nologo','/target:exe','/optimize+', '/out:' + path.join(dir,target+'.exe'), path.join(root,'build','cli',source+'.cs')];
      const build = spawnSync(compiler,args,{stdio:'inherit'});
      if (build.status !== 0) throw build.error ?? new Error('Windows CLI build failed: ' + source);
    }
  }
}

export default beforePack;
