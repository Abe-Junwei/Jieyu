import { test, expect } from '@playwright/test';
import { build } from 'vite';
import type { EventEmitter } from 'node:events';
import { builtinModules } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { loadDesktop1d1FormatProposal } from '../../scripts/lib/desktop-1d1-format-proposal.mjs';
import { launch } from './project-flow.fixtures';

type NativeHost = {
  utilityProcess: {
    fork: (
      script: string,
      args: string[],
      options: { stdio: 'ignore' },
    ) => EventEmitter & { pid?: number; postMessage: (data: unknown) => void; kill: () => boolean };
  };
  BrowserWindow: {
    getAllWindows: () => {
      webContents: { executeJavaScript: (script: string) => Promise<unknown> };
    }[];
  };
};

// Build only the isolated fault harness with candidate DDL; production still uses its frozen schema.
test('1d-1 native creation process publishes and recovers after SIGKILL', async () => {
  test.setTimeout(150_000);
  const root = fs.realpathSync(fs.mkdtempSync(path.join(tmpdir(), 'jieyu-native-creation-')));
  const output = path.resolve('electron/dist', `.creation-test-${randomUUID()}`);
  const sql = loadDesktop1d1FormatProposal().sql;
  await build({
    configFile: false,
    logLevel: 'silent',
    plugins: [
      {
        name: 'candidate-37-only',
        load(id) {
          if (id.endsWith('/src/db/desktop/schema.ts'))
            return `
      export const DESKTOP_PROJECT_APPLICATION_ID=0x4a59504a;
      export const DESKTOP_PROJECT_USER_VERSION=37;
      export const DESKTOP_PROJECT_SCHEMA_SQL=${JSON.stringify(sql)};`;
          return undefined;
        },
      },
    ],
    build: {
      ssr: true,
      outDir: output,
      emptyOutDir: true,
      rollupOptions: {
        input: { harness: path.resolve('tests/fixtures/project-creation-worker.ts') },
        external: [
          'better-sqlite3',
          'electron',
          ...builtinModules,
          ...builtinModules.map((n) => `node:${n}`),
        ],
        output: { entryFileNames: '[name].js', format: 'es' },
      },
    },
  });
  const app = await launch('creation-process');
  try {
    await (await app.firstWindow()).waitForLoadState('load');
    const worker = path.join(output, 'harness.js');
    const run = (profile: string, data: Record<string, unknown>, selectedWorker = worker) =>
      app.evaluate(
        async (main, args) => {
          const { utilityProcess, BrowserWindow } = main as unknown as NativeHost;
          return new Promise<Record<string, unknown>>((resolve, reject) => {
            const child = utilityProcess.fork(args.worker, [args.profile], { stdio: 'ignore' });
            let reply: Record<string, unknown> | undefined;
            child.once('spawn', () => child.postMessage(args.data));
            child.once('message', async (message: Record<string, unknown>) => {
              reply = message;
              if (message.checkpoint) {
                try {
                  reply.responsive =
                    await BrowserWindow.getAllWindows()[0]!.webContents.executeJavaScript(
                      'document.readyState',
                    );
                } catch {
                  reply.responsive = 'failed';
                }
                process.kill(child.pid!, 'SIGKILL');
              } else child.kill();
            });
            child.once('exit', () =>
              reply ? resolve(reply) : reject(new Error('creation child exited without reply')),
            );
          });
        },
        { worker: selectedWorker, profile, data },
      );
    for (const [step, state] of [
      ['intent', 'not-submitted'],
      ['mkdir', 'unknown'],
      ['marker', 'unknown'],
      ['owner', 'incomplete'],
      ['schema', 'incomplete'],
      ['transaction', 'incomplete'],
      ['committed', 'staged'],
      ['publishing', 'unknown'],
      ['linked', 'committed'],
      ['unlinked', 'committed'],
      ['host-recorded', 'committed'],
      ['marker-removed', 'committed'],
    ] as const) {
      const profile = path.join(root, `${step}-profile`);
      fs.mkdirSync(profile);
      const parent = path.join(root, step);
      fs.mkdirSync(parent);
      const stat = fs.lstatSync(parent, { bigint: true });
      const authority = { parent, identity: `${stat.dev}:${stat.ino}` };
      const input = {
        operationId: randomUUID(),
        projectId: randomUUID(),
        authorizedTarget: path.join(parent, 'project'),
        title: { und: 'Fieldwork'.repeat(4000) },
        objectLanguages: [{ languageId: 'karang' }],
        workingLanguages: [{ languageId: 'karang' }],
        newLanguages: [
          { draftId: 'karang', definition: { name: { und: 'Karang' }, sourceType: 'user-custom' } },
        ],
      };
      expect(await run(profile, { action: 'create', input, authority, stopAt: step })).toEqual({
        checkpoint: step,
        responsive: 'complete',
      });
      const stage = path.join(input.authorizedTarget, `.${input.operationId}.project.sqlite.tmp`);
      const original = fs.existsSync(stage) ? fs.readFileSync(stage) : null;
      const journal = fs.existsSync(`${stage}-journal`)
        ? fs.readFileSync(`${stage}-journal`)
        : null;
      if (step === 'transaction') {
        const dirty = await run(profile, {
          action: 'raw-probe',
          source: stage,
          copy: path.join(root, 'logless.sqlite'),
        });
        if (dirty.error) expect(dirty.error).toMatch(/malformed|corrupt/i);
        else {
          expect(dirty.rows).toEqual({ n: 1 });
          expect(dirty.check).not.toEqual([{ quick_check: 'ok' }]);
        }
      }
      expect(await run(profile, { action: 'inspect', input, authority })).toMatchObject({ state });
      if (original) expect(fs.readFileSync(stage)).toEqual(original);
      if (journal) expect(fs.readFileSync(`${stage}-journal`)).toEqual(journal);
      if (state !== 'unknown') {
        expect(await run(profile, { action: 'create', input, authority })).toMatchObject({
          state: 'committed',
          needsCleanup: false,
        });
        expect(fs.statSync(path.join(input.authorizedTarget, 'project.sqlite')).nlink).toBe(1);
        expect(fs.existsSync(path.join(input.authorizedTarget, '.jieyu-creation.json'))).toBe(
          false,
        );
      }
      // Readback remains responsive after recovery as well.
      expect(await (await app.firstWindow()).evaluate(() => document.readyState)).toBe('complete');
    }
    const rejected = await run(
      root,
      { action: 'create', input: {}, authority: { parent: root, identity: '' } },
      path.resolve('electron/dist/projectCreationWorker.js'),
    );
    expect(rejected).toEqual({ state: 'rejected', code: 'unsupported-format' });
    expect(fs.existsSync(path.join(root, 'preferences'))).toBe(false);
  } finally {
    await app.close();
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(output, { recursive: true, force: true });
  }
});
