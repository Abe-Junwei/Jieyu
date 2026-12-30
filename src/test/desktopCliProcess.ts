import { rolldown } from 'rolldown';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
// The test-only adapter runs the actual command code. No production switch or Electron window.
type Invoke = (args: string[]) => { status: number | null; stdout: string; stderr: string };
export async function withCli(assertions: (root: string, invoke: Invoke) => void | Promise<void>) {
  const root = mkdtempSync(join(tmpdir(), 'cli-process-'));
  const bundle = await rolldown({
    input: 'src/desktop/cli/runCli.ts',
    platform: 'node',
    transform: { define: { 'import.meta.env.DEV': 'false' } },
    external: ['better-sqlite3', 'linkedom'],
  });
  try {
    const { output } = await bundle.generate({ format: 'cjs', codeSplitting: false });
    const file = join(root, 'cli.cjs');
    writeFileSync(
      file,
      output[0].code +
        `
const result=module.exports.runCli(process.argv.slice(process.argv[2]==='test-crash'?3:2),{version:'1.0.0',userData:__dirname,logs:__dirname,systemLocale:'en-US'});
if(process.argv[2]==='test-crash')process.kill(process.pid,'SIGKILL');
process.stdout.write(result.stdout);
process.stderr.write(result.stderr);
process.exitCode=result.exitCode;
`,
    );
    const invoke = (args: string[]) =>
      spawnSync(process.execPath, [file, ...args], {
        encoding: 'utf8',
        cwd: root,
        timeout: 10000,
        env: { ...process.env, NODE_PATH: join(process.cwd(), 'node_modules') },
      });
    await assertions(root, invoke);
  } finally {
    await bundle.close();
    rmSync(root, { recursive: true, force: true });
  }
}
