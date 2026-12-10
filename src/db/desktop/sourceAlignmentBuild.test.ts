import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { expect, it, vi } from 'vitest';

it.each([
  [undefined, 'true'],
  ['', 'true'],
  ['true', 'true'],
  ['false', 'false'],
  ['1', 'true'],
  ['0', 'false'],
] as const)(
  'pins the renderer and host flag at build time (%s), without runtime env',
  async (flag, expected) => {
    const root = mkdtempSync(join(tmpdir(), 'jieyu-alignment-build-'));
    vi.stubEnv('VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED', undefined);
    try {
      const entry = join(root, 'guard.ts');
      writeFileSync(
        join(root, '.env.production'),
        flag === undefined ? '' : `VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED=${flag}\n`,
      );
      writeFileSync(
        entry,
        `import { sourceAlignmentInteractionsEnabled } from ${JSON.stringify(resolve('src/db/desktop/sourceAlignmentGuard.ts'))}; import { featureFlags } from ${JSON.stringify(resolve('src/ai/config/featureFlags.ts'))}; console.log(JSON.stringify([sourceAlignmentInteractionsEnabled(), featureFlags.desktopSourceAlignmentV1Enabled]));`,
      );
      await build({
        configFile: resolve('electron/vite.config.ts'),
        envDir: root,
        mode: 'production',
        logLevel: 'silent',
        build: { outDir: join(root, 'built'), rollupOptions: { input: entry } },
      });
      const env = { ...process.env };
      delete env.VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED;
      const output = execFileSync(process.execPath, [join(root, 'built', 'guard.js')], {
        env,
        encoding: 'utf8',
      });
      expect(JSON.parse(output)).toEqual([expected === 'true', expected === 'true']);
      expect(readFileSync(join(root, 'built', 'guard.js'), 'utf8')).not.toContain(
        'process.env.VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED',
      );
    } finally {
      vi.unstubAllEnvs();
      rmSync(root, { recursive: true, force: true });
    }
  },
  20_000,
);
