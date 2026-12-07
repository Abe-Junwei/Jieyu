import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { build } from 'vite';
import { expect, it } from 'vitest';

it.each(['true', 'false'])(
  'pins the host flag at build time (%s), without runtime env',
  async (flag) => {
    const root = mkdtempSync(join(tmpdir(), 'jieyu-alignment-build-'));
    try {
      const entry = join(root, 'guard.ts');
      writeFileSync(
        join(root, '.env.production'),
        `VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED=${flag}\n`,
      );
      writeFileSync(
        entry,
        `import { sourceAlignmentInteractionsEnabled } from ${JSON.stringify(resolve('src/db/desktop/sourceAlignmentGuard.ts'))}; console.log(sourceAlignmentInteractionsEnabled());`,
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
      expect(output.trim()).toBe(flag);
      expect(readFileSync(join(root, 'built', 'guard.js'), 'utf8')).not.toContain(
        'process.env.VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED',
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  },
  20_000,
);
