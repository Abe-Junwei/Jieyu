import { it, expect } from 'vitest';
import { rolldown } from 'rolldown';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, utimesSync } from 'node:fs';
import { PROJECT_LOCK_NAME, PROJECT_LOCK_STALE_MS } from '../skeleton/projectLock';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { openConfiguredFixture } from '../../test/desktopConfiguredFixture';
import { rememberCliLocale } from './locale';

// The test-only adapter runs the actual command code. No production switch or Electron window.
it('streams one JSON result and exits with the domain status in a separate process', async () => {
  const root = mkdtempSync(join(tmpdir(), 'cli-process-'));
  const dir = join(root, 'project');
  const bundle = await rolldown({
    input: 'src/desktop/cli/runCli.ts',
    platform: 'node',
    external: ['better-sqlite3', 'linkedom'],
  });
  try {
    const { output } = await bundle.generate({ format: 'cjs', codeSplitting: false });
    const file = join(root, 'cli.cjs');
    writeFileSync(
      file,
      output[0].code +
        `
const result=module.exports.runCli(process.argv.slice(2),{version:'1.0.0',userData:__dirname,logs:__dirname,systemLocale:'en-US'});
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exitCode=result.exitCode;
`,
    );
    const invoke = (args: string[]) =>
      spawnSync(process.execPath, [file, ...args], {
        encoding: 'utf8',
        timeout: 10000,
        env: { ...process.env, NODE_PATH: join(process.cwd(), 'node_modules') },
      });
    function check(code: number, ...args: string[]) {
      const child = invoke([...args, '--json']);
      expect(child.stderr).toBe('');
      expect(child.status).toBe(code);
      expect(JSON.parse(child.stdout)).toMatchObject({ schemaVersion: 1 });
    }
    check(2, 'write', dir);
    check(4, 'doctor', dir);
    const project = openConfiguredFixture(dir);
    try {
      check(3, 'inspect', dir);
      // A stalled writer is still alive. Age the heartbeat while spawnSync blocks its timer.
      const stale = new Date(Date.now() - PROJECT_LOCK_STALE_MS - 1000);
      utimesSync(join(dir, PROJECT_LOCK_NAME), stale, stale);
      check(3, 'inspect', dir);
      expect(project.db.prepare('UPDATE project SET id=id').run().changes).toBe(1);
    } finally {
      project.close();
    }
    const before = readFileSync(join(dir, 'project.sqlite'));
    check(0, 'inspect', dir);
    check(0, 'doctor', dir);
    rememberCliLocale(root, 'zh-CN');
    expect(invoke(['doctor', dir]).stdout).toContain('格式版本');
    expect(readFileSync(join(dir, 'project.sqlite')).equals(before)).toBe(true);
    const broken = openConfiguredFixture(join(root, 'broken'));
    broken.db.exec("PRAGMA foreign_keys=OFF; UPDATE project_languages SET project_id='missing'");
    broken.close();
    check(5, 'doctor', join(root, 'broken'));
  } finally {
    await bundle.close();
    rmSync(root, { recursive: true, force: true });
  }
}, 30000);
