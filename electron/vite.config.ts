import { execFileSync } from 'node:child_process';
import { existsSync, rmSync } from 'node:fs';
import { builtinModules } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const external = [
  'electron',
  'better-sqlite3',
  'linkedom',
  ...builtinModules,
  ...builtinModules.map((name) => `node:${name}`),
];

export default defineConfig({
  plugins: [
    {
      name: 'development-prores-raw-helper',
      closeBundle() {
        if (process.platform === 'darwin') {
          execFileSync(
            '/usr/bin/xcrun',
            [
              'swiftc',
              '-parse-as-library',
              '-O',
              path.join(root, 'electron/native/proresRaw.swift'),
              '-o',
              path.join(root, 'electron/dist/proresRawHelper'),
            ],
            { stdio: 'inherit' },
          );
          const headers = path.join(root, '.tmp/raw-vendor-integration');
          const sdk = path.join(headers, 'R3DSDK');
          const output = path.join(root, 'electron/dist/vendorRawHelper');
          rmSync(output, { force: true });
          if (
            existsSync(path.join(headers, 'BlackmagicRawAPI.h')) &&
            existsSync(path.join(sdk, 'Include/R3DSDK.h'))
          )
            execFileSync(
              '/usr/bin/xcrun',
              [
                'clang++',
                '-std=c++17',
                '-fobjc-arc',
                '-O2',
                '-I',
                headers,
                '-I',
                path.join(sdk, 'Include'),
                path.join(root, 'electron/native/vendorRaw.mm'),
                path.join(sdk, 'Lib/mac64/libR3DSDK-libcpp.a'),
                '-framework',
                'AVFoundation',
                '-framework',
                'CoreVideo',
                '-framework',
                'CoreMedia',
                '-framework',
                'Foundation',
                '-o',
                output,
              ],
              { stdio: 'inherit' },
            );
        }
      },
    },
  ],
  resolve: {
    alias: {
      '@sqlite-host': path.join(root, 'src/desktop/skeleton/sqliteStorageHost.ts'),
    },
  },
  build: {
    ssr: true,
    outDir: 'electron/dist',
    // preload.cjs is built by vite.preload.config.ts into this same folder.
    emptyOutDir: false,
    rollupOptions: {
      input: {
        main: 'electron/entry.ts',
        projectCreationWorker: 'electron/projectCreationWorker.ts',
        projectCreationProcess: 'electron/projectCreationProcess.ts',
      },
      external,
      output: { entryFileNames: '[name].js', chunkFileNames: '[name]-[hash].js', format: 'es' },
    },
  },
});
