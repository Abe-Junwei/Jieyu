import { test, expect } from '@playwright/test';
import { build } from 'vite';
import type { EventEmitter } from 'node:events';
import { builtinModules } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { randomUUID } from 'node:crypto';
import { launch, stubFolderDialog } from './project-flow.fixtures';
import { dashboardEnabled } from './desktop-flags';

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

// Build the isolated fault harness against the same production DDL and storage driver.
test('1d-1 native creation process publishes and recovers after SIGKILL', async () => {
  // Windows CI can spend over two minutes starting isolated workers for the 12 crash points.
  test.setTimeout(process.platform === 'win32' ? 240_000 : 150_000);
  const root = fs.realpathSync.native(
    fs.mkdtempSync(path.join(tmpdir(), 'jieyu-native-creation-')),
  );
  const output = path.resolve('electron/dist', `.creation-test-${randomUUID()}`);
  await build({
    configFile: false,
    logLevel: 'silent',
    build: {
      ssr: true,
      outDir: output,
      emptyOutDir: true,
      rollupOptions: {
        input: {
          harness: path.resolve('tests/fixtures/project-creation-worker.ts'),
          worker: path.resolve('electron/projectCreationWorker.ts'),
        },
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
  let app = await launch('creation-process');
  try {
    // Check the same renderer state that the worker checkpoints read, after navigation.
    const initial = await app.firstWindow();
    await initial.waitForFunction(
      () => document.readyState === 'complete' && document.querySelector('main') !== null,
      undefined,
      { timeout: 60_000 },
    );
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
      const worker = path.join(output, 'worker.js');
      const prepared = await run(profile, { action: 'prepare-history' }, worker);
      expect(prepared.state).toBe('history-ready');
      const authority = {
        parent,
        identity: `${stat.dev}:${stat.ino}`,
        generation: prepared.generation,
      };
      const input = {
        operationId: randomUUID(),
        projectId: randomUUID(),
        authorizedTarget: path.join(parent, 'project'),
        title: { und: step === 'linked' ? 'Recoverable fieldwork' : 'Fieldwork'.repeat(4000) },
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
      if (['linked', 'unlinked', 'host-recorded'].includes(step)) {
        expect(await run(profile, { action: 'abandon', input, authority }, worker)).toMatchObject({
          state: 'committed',
          needsCleanup: true,
        });
        const listed = await run(
          profile,
          { action: 'list-history', input: { generation: authority.generation } },
          worker,
        );
        expect(
          await run(
            profile,
            {
              action: 'abandon-history',
              input: {
                ...(listed.snapshot as object),
                operationId: input.operationId,
              },
            },
            worker,
          ),
        ).toMatchObject({ state: 'unknown' });
        expect(await run(profile, { action: 'inspect', input, authority }, worker)).toMatchObject({
          state: 'committed',
          needsCleanup: true,
        });
      }
      if (step === 'linked' && dashboardEnabled) {
        await app.close();
        app = await launch('creation-cleanup-ui', profile);
        const page = await app.firstWindow();
        await (await app.browserWindow(page)).evaluate((win) => win.setContentSize(1280, 900));
        if (
          await page
            .locator('.app-side-pane')
            .evaluate((pane) => pane.classList.contains('app-side-pane-collapsed'))
        )
          await page.locator('.app-left-rail-pane-toggle').click();
        // The retired records UI no longer navigates here; exercise the retained recovery host.
        await stubFolderDialog(app, parent);
        const recovery = await page.evaluate(async () => {
          const host = (
            globalThis as unknown as {
              jieyuDesktop: import('../../src/desktop/projectReadHost').DesktopReadHost;
            }
          ).jieyuDesktop;
          const review = await host.listProjectCreations!();
          if (review.status !== 'ready') throw new Error(review.status);
          const record = review.view.entries.find((item) => item.state === 'unresolved');
          if (!record) throw new Error('missing recoverable record');
          const grant = await host.recoverProjectCreation!(review.view.reviewId, record.key);
          if (grant.status !== 'granted') throw new Error(grant.status);
          const result = await host.projectCreationCommand!(grant.grantId, 'resume');
          return { result, opened: await host.openCreatedProject!(grant.grantId) };
        });
        expect(recovery.result).toMatchObject({ state: 'committed', needsCleanup: false });
        expect(recovery.opened.status).toBe('opened');
        expect(fs.existsSync(path.join(input.authorizedTarget, '.jieyu-creation.json'))).toBe(
          false,
        );
        expect(fs.statSync(path.join(input.authorizedTarget, 'project.sqlite')).nlink).toBe(1);
      } else if (state !== 'unknown') {
        expect(await run(profile, { action: 'create', input, authority })).toMatchObject({
          state: 'committed',
          needsCleanup: false,
        });
        expect(fs.statSync(path.join(input.authorizedTarget, 'project.sqlite')).nlink).toBe(1);
        expect(fs.existsSync(path.join(input.authorizedTarget, '.jieyu-creation.json'))).toBe(
          false,
        );
      }
      if (step === 'publishing') {
        const intent = path.join(
          profile,
          'preferences',
          'project-creations',
          `${input.operationId}.json`,
        );
        fs.writeFileSync(intent, '{broken');
        const listed = await run(
          profile,
          { action: 'list-history', input: { generation: authority.generation } },
          worker,
        );
        expect(
          await run(
            profile,
            {
              action: 'abandon-history',
              input: { ...(listed.snapshot as object), operationId: input.operationId },
            },
            worker,
          ),
        ).toEqual({ state: 'history-updated' });
        expect(await run(profile, { action: 'inspect', input, authority }, worker)).toEqual({
          state: 'abandoned',
        });
        expect(fs.readFileSync(intent, 'utf8')).toBe('{broken');
        expect(fs.readFileSync(stage)).toEqual(original);
      }
      if (step === 'marker-removed') {
        const intent = path.join(
          profile,
          'preferences',
          'project-creations',
          `${input.operationId}.json`,
        );
        const record = JSON.parse(fs.readFileSync(intent, 'utf8'));
        record.terminalAt -= 90 * 24 * 60 * 60 * 1000 + 1000;
        fs.writeFileSync(intent, JSON.stringify(record));
        const before = fs.readFileSync(path.join(input.authorizedTarget, 'project.sqlite'));
        expect(
          await run(profile, { action: 'compact-history', authority, stopAt: 'history-tombstone' }),
        ).toMatchObject({ checkpoint: 'history-tombstone', responsive: 'complete' });
        expect(fs.existsSync(intent)).toBe(true);
        expect(
          await run(
            profile,
            { action: 'compact-history', input: { generation: authority.generation } },
            worker,
          ),
        ).toEqual({ state: 'history-compacted', count: 1 });
        expect(await run(profile, { action: 'inspect', input, authority }, worker)).toEqual({
          state: 'closed-committed',
        });
        const listed = await run(
          profile,
          { action: 'list-history', input: { generation: authority.generation } },
          worker,
        );
        expect(JSON.stringify(listed)).not.toContain(parent);
        expect(
          await run(profile, {
            action: 'clear-history',
            authority,
            review: listed.snapshot,
            stopAt: 'history-generation-rotated',
          }),
        ).toMatchObject({ checkpoint: 'history-generation-rotated', responsive: 'complete' });
        const moved = path.join(parent, 'moved');
        fs.renameSync(input.authorizedTarget, moved);
        expect(await run(profile, { action: 'create', input, authority }, worker)).toEqual({
          state: 'expired',
        });
        expect(fs.existsSync(input.authorizedTarget)).toBe(false);
        const next = await run(profile, { action: 'prepare-history' }, worker);
        expect(next.generation).not.toBe(authority.generation);
        const nextAuthority = { ...authority, generation: next.generation };
        const fresh = { ...input, operationId: randomUUID(), projectId: randomUUID() };
        expect(
          await run(profile, { action: 'create', input: fresh, authority: nextAuthority }, worker),
        ).toMatchObject({ state: 'committed', needsCleanup: false });
        expect(fs.readFileSync(path.join(moved, 'project.sqlite'))).toEqual(before);
        const newList = await run(
          profile,
          { action: 'list-history', input: { generation: next.generation } },
          worker,
        );
        expect(
          await run(profile, {
            action: 'clear-history',
            authority: nextAuthority,
            review: newList.snapshot,
            stopAt: 'history-entry-removed',
          }),
        ).toMatchObject({ checkpoint: 'history-entry-removed', responsive: 'complete' });
        expect(
          await run(profile, { action: 'inspect', input: fresh, authority: nextAuthority }, worker),
        ).toEqual({ state: 'expired' });
        const last = await run(profile, { action: 'prepare-history' }, worker);
        const empty = await run(
          profile,
          { action: 'list-history', input: { generation: last.generation } },
          worker,
        );
        expect(empty.snapshot).toMatchObject({ entries: [] });
      }
      // Readback remains responsive after recovery as well.
      expect(await (await app.firstWindow()).evaluate(() => document.readyState)).toBe('complete');
    }
  } finally {
    await app.close();
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(output, { recursive: true, force: true });
  }
});
