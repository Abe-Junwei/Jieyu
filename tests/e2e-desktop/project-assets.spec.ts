import Database from 'better-sqlite3';
import { createHash } from 'node:crypto';
import type { AssetCatalogItem } from '../../src/db/desktop/projectAssetContent';
import type { AssetCandidateView } from '../../src/db/desktop/projectAssetCandidates';
import { test, expect } from '@playwright/test';
import {
  cpSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readdirSync,
  readFileSync,
  mkdirSync,
  existsSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  launch,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
} from './project-flow.fixtures';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import type { AssetSnapshot, AssetTarget } from '../../src/db/desktop/projectAssets';
import type { historyState } from '../../src/db/desktop/sessionHistory';
import { dashboardEnabled } from './desktop-flags';

for (const locale of ['en-US', 'zh-CN'] as const)
  test(`1d2 asset information and association contract ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('desktop flow seed missing');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-assets-flow-')),
      project = join(root, 'project');
    cpSync(seed, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
    const app = await launch('assets', join(root, 'profile'), undefined, undefined, locale);
    try {
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      const page = await app.firstWindow();
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
        .click();
      const session = await chosenSessionId(app);
      const result = await page.evaluate(async (sessionId) => {
        const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
          .jieyuDesktop;
        const call = <T = unknown>(method: string, input: Record<string, unknown> = {}) =>
          host.desktopCall(sessionId, method, input) as Promise<T>;
        for (const id of ['asset-entry', 'linked-entry'])
          await call('lexicon.saveEntry', { id, entry: { headword: id, senses: [] } });
        await call('attachments.publish', {
          lexemeId: 'asset-entry',
          displayName: 'Asset B',
          kind: 'document',
          mimeType: 'text/plain',
          bytes: new TextEncoder().encode('synthetic asset'),
          operationId: 'asset-import',
        });
        const assets = await call<AssetSnapshot['asset'][]>('assets.list', { query: 'Asset B' });
        let current = await call<AssetSnapshot>('assets.get', { assetId: assets[0]!.id });
        await call('lexicon.saveEntry', {
          id: 'retention-target',
          entry: { headword: 'Retention fixture', senses: [] },
        });
        const manuscripts = await call<{ id: string }[]>('manuscripts.list');
        const layers = await call<{ id: string; contentType: string }[]>('layers.list', {
          manuscriptId: manuscripts[0]!.id,
        });
        const layer = layers.find((row) => row.contentType === 'transcription')!;
        await call<{ id: string }[]>('units.list', { layerId: layer.id });
        const base = () => ({
          assetId: current.asset.id,
          assetExpectedRevision: current.asset.metadata_revision,
          operationId: crypto.randomUUID(),
        });
        const targets: AssetTarget[] = [
          { kind: 'manuscript', id: manuscripts[0]!.id },
          { kind: 'lexeme', id: 'linked-entry' },
        ];
        for (const target of targets)
          current = await call<AssetSnapshot>('assets.link', { ...base(), target });
        const targetCount = current.links.length;
        current = await call<AssetSnapshot>('assets.patch', {
          ...base(),
          assetExpectedGeneration: current.asset.lifecycle_generation,
          patch: {
            displayName: 'Field note 合成',
            sourceText: 'Synthetic field visit',
            licenseText: 'Ask before sharing',
            accessText: 'Project only',
          },
        });
        const link = current.links.find((row) => row.lexeme_id === 'linked-entry')!;
        current = await call<AssetSnapshot>('assets.linkPatch', {
          ...base(),
          linkId: link.id,
          linkExpectedRevision: link.revision,
          patch: { purposeNote: 'Segment context', additionalRestriction: 'Anonymize' },
        });
        const ownProject = await call<{ id: string }>('project.get');
        const scopeId = `project/${ownProject.id}`;
        const book = await call<ReturnType<typeof historyState>>('history.state', { scopeId }),
          frame = book.undo.at(-1)!;
        const revisions: Record<string, number> = {};
        for (const scope of frame.scopeIds)
          revisions[scope] = (
            await call<ReturnType<typeof historyState>>('history.state', { scopeId: scope })
          ).revision;
        await call('history.undo', {
          scopeId,
          frameId: frame.frameId,
          revisions,
          operationId: crypto.randomUUID(),
        });
        current = await call<AssetSnapshot>('assets.get', { assetId: current.asset.id });
        const noteAfterUndo = current.links.find((row) => row.id === link.id)!.purpose_note;
        for (const row of [...current.links])
          current = await call<AssetSnapshot>('assets.unlink', {
            ...base(),
            linkId: row.id,
            linkExpectedRevision: current.links.find((item) => item.id === row.id)!.revision,
          });
        await call('reopen');
        current = await call<AssetSnapshot>('assets.get', { assetId: current.asset.id });
        const catalog = await call<AssetCatalogItem[]>('assets.catalog', { query: 'Field note' });
        if (
          catalog.length !== 1 ||
          catalog[0]?.asset.id !== current.asset.id ||
          catalog[0]?.content.status !== 'present' ||
          catalog[0]?.content.byteSize !== 15 ||
          JSON.stringify(catalog).includes('relpath') ||
          JSON.stringify(catalog).includes('sha256')
        )
          throw new Error('asset catalog did not read back safe file metadata after reopen');
        return { targetCount, noteAfterUndo, asset: current.asset, links: current.links };
      }, session);
      expect(result.targetCount).toBe(3);
      expect(result.noteAfterUndo).toBe(null);
      expect(result.asset).toMatchObject({
        display_name: 'Field note 合成',
        source_text: 'Synthetic field visit',
        license_text: 'Ask before sharing',
        access_text: 'Project only',
      });
      expect(result.links).toEqual([]);
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

for (const locale of ['en-US', 'zh-CN'] as const)
  test(`1d2 native asset candidate confirmation reuse new and cancellation ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('desktop flow seed missing');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-asset-import-flow-')),
      project = join(root, 'project'),
      source = join(root, 'field-note.txt');
    cpSync(seed, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
    writeFileSync(source, 'Synthetic candidate content');
    const app = await launch(
      'asset-confirmation',
      join(root, 'profile'),
      undefined,
      undefined,
      locale,
    );
    try {
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      const page = await app.firstWindow();
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
        .click();
      const sessionId = await chosenSessionId(app);
      await stubFolderDialog(app, source);
      const result = await page.evaluate(async (sessionId) => {
        const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
          .jieyuDesktop;
        const call = <T = unknown>(method: string, input: Record<string, unknown> = {}) =>
          host.desktopCall(sessionId, method, input) as Promise<T>;
        const choose = async () => {
          const picked = await host.chooseProjectAsset(sessionId);
          if ('cancelled' in picked) throw new Error('candidate cancelled unexpectedly');
          return picked;
        };
        const information = {
          displayName: 'Independent field note',
          sourceText: 'Synthetic source',
          licenseText: 'Ask before sharing',
        };
        const firstCandidate = await choose();
        const countBefore = (await call<AssetSnapshot['asset'][]>('assets.list')).length;
        await call('lexicon.saveEntry', {
          id: 'retention-target',
          entry: { headword: 'Retention fixture', senses: [] },
        });
        const input = {
          candidateId: firstCandidate.candidateId,
          operationId: crypto.randomUUID(),
          choice: { kind: 'new', information },
          association: {
            target: { kind: 'lexeme', id: 'retention-target' },
            information: { purposeNote: 'Context' },
          },
        };
        const first = await call<AssetSnapshot>('assets.import', input);
        const repeated = await call<AssetSnapshot>('assets.import', input);
        const duplicate = await choose();
        const second = await call<AssetSnapshot>('assets.import', {
          candidateId: duplicate.candidateId,
          operationId: crypto.randomUUID(),
          choice: {
            kind: 'new',
            information: { displayName: 'Separate provenance', sourceText: 'Second context' },
          },
          association: null,
        });
        const reuseCandidate = await choose();
        const reused = await call<AssetSnapshot>('assets.import', {
          candidateId: reuseCandidate.candidateId,
          operationId: crypto.randomUUID(),
          choice: {
            kind: 'reuse',
            assetId: first.asset.id,
            assetExpectedRevision: first.asset.metadata_revision,
          },
          association: null,
        });
        const cancelled = await choose();
        await call('assets.cancelImport', { candidateId: cancelled.candidateId });
        let rejected = false;
        try {
          await call('assets.import', {
            ...input,
            operationId: crypto.randomUUID(),
            candidateId: cancelled.candidateId,
          });
        } catch {
          rejected = true;
        }
        const countAfter = (await call<AssetSnapshot['asset'][]>('assets.list')).length;
        await call('reopen');
        const readback = await call<AssetSnapshot>('assets.get', { assetId: first.asset.id });
        const receiptAfterReopen = await call<AssetSnapshot>('assets.import', input);
        return {
          countBefore,
          countAfter,
          first,
          second,
          reused,
          repeated,
          readback,
          receiptAfterReopen,
          rejected,
          duplicate,
          firstCandidate,
        };
      }, sessionId);
      expect(result.countAfter - result.countBefore).toBe(2);
      expect(result.second.asset.file_id).toBe(result.first.asset.file_id);
      expect(result.second.asset.id).not.toBe(result.first.asset.id);
      expect(result.second.asset.source_text).toBe('Second context');
      expect(result.reused).toEqual(result.first);
      expect(result.repeated).toEqual(result.first);
      expect(result.readback).toEqual(result.first);
      expect(result.receiptAfterReopen).toEqual(result.first);
      expect(result.rejected).toBe(true);
      expect(result.duplicate.duplicates.some((row) => row.id === result.first.asset.id)).toBe(
        true,
      );
      expect(JSON.stringify(result.firstCandidate)).not.toContain(root);
      // A real second window gets its own candidate; destruction revokes and discards it.
      const expired = await app.evaluate(async (main, sessionId) => {
        const electron = main as unknown as {
          BrowserWindow: new (options: { show: boolean }) => {
            webContents: unknown;
            destroy(): void;
          };
          ipcMain: {
            _invokeHandlers: Map<string, (...args: unknown[]) => Promise<AssetCandidateView>>;
          };
        };
        const secondary = new electron.BrowserWindow({ show: false });
        const handler = electron.ipcMain._invokeHandlers.get('desktop:choose-project-asset');
        if (!handler) throw new Error('asset chooser handler missing');
        const value = await handler({ sender: secondary.webContents }, sessionId);
        secondary.destroy();
        return value.candidateId;
      }, sessionId);
      const rejected = await page.evaluate(
        async ({ sessionId, candidateId }) => {
          const host = (window as unknown as { jieyuDesktop: DesktopReadHost }).jieyuDesktop;
          try {
            await host.desktopCall(sessionId, 'assets.candidate', { candidateId });
            return false;
          } catch {
            return true;
          }
        },
        { sessionId, candidateId: expired },
      );
      expect(rejected).toBe(true);
      expect(readdirSync(join(project, 'attachments/tmp'))).toEqual([]);
      expect(readFileSync(source, 'utf8')).toBe('Synthetic candidate content');
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

for (const locale of ['en-US', 'zh-CN'] as const)
  test(`1d2 managed image audio preview diagnosis and identical reconnect ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('desktop flow seed missing');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-asset-preview-flow-')),
      project = join(root, 'project'),
      source = join(root, 'photo.png');
    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aizsAAAAASUVORK5CYII=',
      'base64',
    );
    cpSync(seed, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
    writeFileSync(source, png);
    const app = await launch('asset-preview', join(root, 'profile'), undefined, undefined, locale);
    try {
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      const page = await app.firstWindow();
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
        .click();
      const sessionId = await chosenSessionId(app);
      await stubFolderDialog(app, source);
      const image = await page.evaluate(async (sessionId) => {
        const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
          .jieyuDesktop;
        const candidate = await host.chooseProjectAsset(sessionId);
        if ('cancelled' in candidate) throw new Error('cancelled');
        const asset = (await host.desktopCall(sessionId, 'assets.import', {
          candidateId: candidate.candidateId,
          operationId: crypto.randomUUID(),
          choice: {
            kind: 'new',
            information: { displayName: 'Preview original', sourceText: 'Synthetic source' },
          },
        })) as AssetSnapshot;
        const view = (await host.desktopCall(sessionId, 'assets.preview', {
          assetId: asset.asset.id,
        })) as { url: string; previewId: string; status: string; previewKind: string };
        const img = new Image();
        img.src = view.url;
        await img.decode();
        const width = img.naturalWidth;
        const size = (await (await fetch(view.url)).arrayBuffer()).byteLength;
        await host.desktopCall(sessionId, 'assets.releasePreview', { previewId: view.previewId });
        const releasedStatus = (await fetch(view.url)).status;
        return {
          asset,
          digest: candidate.sha256,
          width,
          size,
          releasedStatus,
          previewKind: view.previewKind,
        };
      }, sessionId);
      expect(image.width).toBe(1);
      expect(image.size).toBe(png.length);
      expect(image.previewKind).toBe('image');
      expect(image.releasedStatus).toBe(404);
      const target = join(project, 'attachments/objects', image.digest);
      rmSync(target);
      const missing = await page.evaluate(
        async ({ sessionId, assetId }) => {
          const host = (window as unknown as { jieyuDesktop: DesktopReadHost }).jieyuDesktop;
          return host.desktopCall(sessionId, 'assets.inspect', { assetId }) as Promise<{
            status: string;
          }>;
        },
        { sessionId, assetId: image.asset.asset.id },
      );
      expect(missing.status).toBe('missing');
      const repair = async () =>
        page.evaluate(
          async ({ sessionId, assetId, revision }) => {
            const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
              .jieyuDesktop;
            const candidate = await host.chooseProjectAsset(sessionId);
            if ('cancelled' in candidate) throw new Error('cancelled');
            return host.desktopCall(sessionId, 'assets.reconnect', {
              assetId,
              assetExpectedRevision: revision,
              candidateId: candidate.candidateId,
              operationId: crypto.randomUUID(),
            });
          },
          {
            sessionId,
            assetId: image.asset.asset.id,
            revision: image.asset.asset.metadata_revision,
          },
        );
      await repair();
      expect(readFileSync(target)).toEqual(png);
      writeFileSync(target, 'damaged original');
      await repair();
      expect(readFileSync(target)).toEqual(png);
      const preserved = readdirSync(join(project, 'attachments/objects')).find((name) =>
        name.startsWith(image.digest + '.corrupt-'),
      )!;
      expect(readFileSync(join(project, 'attachments/objects', preserved), 'utf8')).toBe(
        'damaged original',
      );
      const readback = await page.evaluate(
        async ({ sessionId, assetId }) => {
          const host = (window as unknown as { jieyuDesktop: DesktopReadHost }).jieyuDesktop;
          const view = (await host.desktopCall(sessionId, 'assets.preview', { assetId })) as {
            url: string;
          };
          await host.desktopCall(sessionId, 'reopen', {});
          const oldStatus = (await fetch(view.url)).status;
          const asset = await host.desktopCall(sessionId, 'assets.get', { assetId });
          return { asset, oldStatus };
        },
        { sessionId, assetId: image.asset.asset.id },
      );
      expect(readback.asset).toEqual(image.asset);
      expect(readback.oldStatus).toBe(404);
      const closedPreview = await app.evaluate(
        async (main, input) => {
          const electron = main as unknown as {
            BrowserWindow: new (options: { show: boolean }) => {
              webContents: unknown;
              destroy(): void;
            };
            ipcMain: {
              _invokeHandlers: Map<string, (...args: unknown[]) => Promise<{ url: string }>>;
            };
          };
          const secondary = new electron.BrowserWindow({ show: false });
          const handler = electron.ipcMain._invokeHandlers.get('desktop:call');
          if (!handler) throw new Error('desktop handler missing');
          const preview = await handler(
            { sender: secondary.webContents },
            input.sessionId,
            'assets.preview',
            { assetId: input.assetId },
          );
          secondary.destroy();
          return preview.url;
        },
        { sessionId, assetId: image.asset.asset.id },
      );
      expect(await page.evaluate(async (url) => (await fetch(url)).status, closedPreview)).toBe(
        404,
      );
      // Repair succeeds only if destroying that window also released its file hold.
      await repair();
      const audioSource = join(root, 'clip.wav'),
        wav = Buffer.alloc(1644);
      wav.write('RIFF');
      wav.writeUInt32LE(wav.length - 8, 4);
      wav.write('WAVEfmt ', 8);
      wav.writeUInt32LE(16, 16);
      wav.writeUInt16LE(1, 20);
      wav.writeUInt16LE(1, 22);
      wav.writeUInt32LE(8000, 24);
      wav.writeUInt32LE(16000, 28);
      wav.writeUInt16LE(2, 32);
      wav.writeUInt16LE(16, 34);
      wav.write('data', 36);
      wav.writeUInt32LE(1600, 40);
      writeFileSync(audioSource, wav);
      await stubFolderDialog(app, audioSource);
      const audio = await page.evaluate(async (sessionId) => {
        const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
          .jieyuDesktop;
        const candidate = await host.chooseProjectAsset(sessionId);
        if ('cancelled' in candidate) throw new Error('cancelled');
        const asset = (await host.desktopCall(sessionId, 'assets.import', {
          candidateId: candidate.candidateId,
          operationId: crypto.randomUUID(),
          choice: { kind: 'new', information: { displayName: 'Audio sample' } },
        })) as AssetSnapshot;
        const view = (await host.desktopCall(sessionId, 'assets.preview', {
          assetId: asset.asset.id,
        })) as { url: string; previewId: string; previewKind: string; durationSec: number | null };
        const audio = document.createElement('audio');
        const loaded = new Promise<void>((resolve, reject) => {
          audio.onloadedmetadata = () => resolve();
          audio.onerror = () => reject(new Error('audio decode failed'));
        });
        audio.src = view.url;
        audio.load();
        await loaded;
        const duration = audio.duration;
        audio.removeAttribute('src');
        audio.load();
        await host.desktopCall(sessionId, 'assets.releasePreview', { previewId: view.previewId });
        return { duration, previewKind: view.previewKind, storedDuration: view.durationSec };
      }, sessionId);
      expect(audio.previewKind).toBe('audio');
      expect(audio.duration).toBeCloseTo(0.1);
      if (process.env.JIEYU_DESKTOP_TEST_FFMPEG_PATH) expect(audio.storedDuration).toBeCloseTo(0.1);
      else expect(audio.storedDuration).toBeNull();
      expect(readdirSync(join(project, 'attachments/tmp'))).toEqual([]);
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

for (const locale of ['en-US', 'zh-CN'] as const)
  test(`1d2 asset lifecycle reference guard retention undo and reopen ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('desktop flow seed missing');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-asset-retention-flow-')),
      project = join(root, 'project'),
      source = join(root, 'retained.txt');
    cpSync(seed, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
    writeFileSync(source, 'Synthetic retained original');
    const app = await launch(
      'asset-retention',
      join(root, 'profile'),
      undefined,
      undefined,
      locale,
    );
    try {
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      const page = await app.firstWindow();
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
        .click();
      const sessionId = await chosenSessionId(app);
      await stubFolderDialog(app, source);
      const result = await page.evaluate(async (sessionId) => {
        const host = (window as unknown as { jieyuDesktop: Required<DesktopReadHost> })
          .jieyuDesktop;
        const call = <T = unknown>(method: string, input: Record<string, unknown> = {}) =>
          host.desktopCall(sessionId, method, input) as Promise<T>;
        const candidate = await host.chooseProjectAsset(sessionId);
        if ('cancelled' in candidate) throw new Error('cancelled');
        let asset = await call<AssetSnapshot>('assets.import', {
          candidateId: candidate.candidateId,
          operationId: crypto.randomUUID(),
          choice: {
            kind: 'new',
            information: {
              displayName: 'Retained original',
              sourceText: 'Origin',
              licenseText: 'Ask before sharing',
            },
          },
        });
        const original = asset;
        await call('lexicon.saveEntry', {
          id: 'retention-target',
          entry: { headword: 'Retention fixture', senses: [] },
        });
        const input = () => ({
          assetId: asset.asset.id,
          assetExpectedRevision: asset.asset.metadata_revision,
          assetExpectedGeneration: asset.asset.lifecycle_generation,
          operationId: crypto.randomUUID(),
        });
        asset = await call<AssetSnapshot>('assets.link', {
          assetId: asset.asset.id,
          assetExpectedRevision: asset.asset.metadata_revision,
          operationId: crypto.randomUUID(),
          target: { kind: 'lexeme', id: 'retention-target' },
        });
        const preview = await call<{ canDelete: boolean; usage: { links: unknown[] } }>(
          'assets.previewDelete',
          { assetId: asset.asset.id },
        );
        let blocked = false;
        try {
          await call('assets.delete', input());
        } catch {
          blocked = true;
        }
        const link = asset.links[0]!;
        asset = await call<AssetSnapshot>('assets.unlink', {
          assetId: asset.asset.id,
          assetExpectedRevision: asset.asset.metadata_revision,
          operationId: crypto.randomUUID(),
          linkId: link.id,
          linkExpectedRevision: link.revision,
        });
        const deletionInput = input();
        asset = await call<AssetSnapshot>('assets.delete', deletionInput);
        const deleted = asset;
        const active = await call<AssetSnapshot['asset'][]>('assets.list'),
          retained = await call<AssetSnapshot['asset'][]>('assets.list', { deleted: true });
        let editBlocked = false;
        try {
          await call('assets.patch', {
            assetId: asset.asset.id,
            assetExpectedRevision: asset.asset.metadata_revision,
            assetExpectedGeneration: asset.asset.lifecycle_generation,
            operationId: crypto.randomUUID(),
            patch: { displayName: 'Invalid' },
          });
        } catch {
          editBlocked = true;
        }
        const ownProject = await call<{ id: string }>('project.get');
        const scopeId = `project/${ownProject.id}`;
        const replay = async (direction: 'undo' | 'redo') => {
          const book = await call<ReturnType<typeof historyState>>('history.state', { scopeId }),
            frame = book[direction].at(-1)!;
          await call(`history.${direction}`, {
            scopeId,
            frameId: frame.frameId,
            revisions: { [scopeId]: book.revision },
            operationId: crypto.randomUUID(),
          });
          asset = await call<AssetSnapshot>('assets.get', { assetId: asset.asset.id });
        };
        await replay('undo');
        const undone = asset;
        await replay('redo');
        const redone = asset;
        await call('reopen');
        asset = await call<AssetSnapshot>('assets.get', { assetId: asset.asset.id });
        const reopened = asset;
        const reminders = await call<AssetSnapshot['asset'][]>('assets.reminders');
        asset = await call<AssetSnapshot>('assets.restore', input());
        const restored = asset;
        const oldReceipt = await call('assets.delete', deletionInput);
        const final = await call<AssetSnapshot>('assets.get', { assetId: asset.asset.id });
        return {
          digest: candidate.sha256,
          original,
          preview,
          blocked,
          deleted,
          active,
          retained,
          editBlocked,
          undone,
          redone,
          reopened,
          reminders,
          restored,
          oldReceipt,
          final,
        };
      }, sessionId);
      expect(result.blocked).toBe(true);
      expect(result.preview.canDelete).toBe(false);
      expect(result.preview.usage.links).toHaveLength(1);
      expect(result.editBlocked).toBe(true);
      expect(result.active.some((row) => row.id === result.deleted.asset.id)).toBe(false);
      expect(result.retained.some((row) => row.id === result.deleted.asset.id)).toBe(true);
      expect(
        Date.parse(result.deleted.asset.retain_until!) -
          Date.parse(result.deleted.asset.deleted_at!),
      ).toBe(30 * 86400000);
      expect(result.deleted.asset.updated_at).toBe(result.original.asset.updated_at);
      expect(result.undone.asset.deleted_at).toBeNull();
      expect(result.redone.asset.lifecycle_generation).toBeGreaterThan(
        result.undone.asset.lifecycle_generation,
      );
      expect(result.reopened).toEqual(result.redone);
      expect(result.reminders.some((row) => row.id === result.deleted.asset.id)).toBe(false);
      expect(result.restored.asset).toMatchObject({
        deleted_at: null,
        retain_until: null,
        reminder_shown_at: null,
        source_text: 'Origin',
        license_text: 'Ask before sharing',
      });
      expect(result.oldReceipt).toEqual(result.deleted);
      expect(result.final).toEqual(result.restored);
      expect(readFileSync(join(project, 'attachments/objects', result.digest), 'utf8')).toBe(
        'Synthetic retained original',
      );
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

for (const locale of ['en-US', 'zh-CN'] as const)
  test(`1d2 native permanent purge confirms trash and preserves failed unknown outcomes ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('desktop flow seed missing');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-asset-purge-flow-')),
      project = join(root, 'project');
    cpSync(seed, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
    mkdirSync(join(project, 'attachments/objects'), { recursive: true });
    const deletedAt = new Date(Date.now() - 2 * 86400000).toISOString();
    const db = new Database(join(project, 'project.sqlite'));
    const records = ['success', 'failed', 'unknown', 'expired'].map((kind) => {
      const deletion =
        kind === 'expired' ? new Date(Date.now() - 31 * 86400000).toISOString() : deletedAt;
      const deadline = new Date(Date.parse(deletion) + 30 * 86400000).toISOString();
      const bytes = Buffer.from(`Synthetic purge ${kind}`),
        digest = createHash('sha256').update(bytes).digest('hex'),
        id = `purge-${kind}`,
        fileId = `file-${kind}`;
      writeFileSync(join(project, 'attachments/objects', digest), bytes);
      db.prepare(
        "INSERT INTO attachment_files(id,sha256,relpath,byte_size,kind,mime_type,state,created_at) VALUES (?,?,?,?,'document','text/plain','ready',?)",
      ).run(fileId, digest, `attachments/objects/${digest}`, bytes.length, deletedAt);
      db.prepare(
        'INSERT INTO project_assets(id,file_id,display_name,metadata_revision,lifecycle_generation,created_at,updated_at,deleted_at,retain_until,reminder_shown_at) VALUES (?,?,?,2,1,?,?,?,?,?)',
      ).run(
        id,
        fileId,
        `Synthetic ${kind}`,
        deletedAt,
        deletedAt,
        deletion,
        deadline,
        kind === 'expired' ? new Date(Date.now() - 8 * 86400000).toISOString() : null,
      );
      return { id, digest };
    });
    db.close();
    let app = await launch('asset-purge', join(root, 'profile'), undefined, undefined, locale);
    try {
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      let page = await app.firstWindow();
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
        .click();
      let sessionId = await chosenSessionId(app);
      expect(existsSync(join(project, 'attachments/objects', records[3]!.digest))).toBe(false);
      const request = (assetId: string) => ({
        assetId,
        assetExpectedRevision: 2,
        assetExpectedGeneration: 1,
        operationId: `operation-${assetId}`,
      });
      const success = await page.evaluate(
        async ({ sessionId, input }) => {
          const host = (window as unknown as { jieyuDesktop: DesktopReadHost }).jieyuDesktop;
          const before = await host.desktopCall(sessionId, 'assets.previewPurge', {
            assetId: input.assetId,
          });
          const result = await host.desktopCall(sessionId, 'assets.purge', input);
          return { before, result };
        },
        { sessionId, input: request(records[0]!.id) },
      );
      expect(success.before).toMatchObject({ canPurge: true, removesFile: true });
      expect(success.result).toMatchObject({ state: 'purged', fileRemoved: true });
      expect(existsSync(join(project, 'attachments/objects', records[0]!.digest))).toBe(false);
      await app.evaluate((main) => {
        const electron = main as unknown as {
          shell: { trashItem: (file: string) => Promise<void> };
        };
        (globalThis as { assetFlowTrash?: typeof electron.shell.trashItem }).assetFlowTrash =
          electron.shell.trashItem;
        electron.shell.trashItem = async () => {
          throw new Error('synthetic trash failure');
        };
      });
      const failed = await page.evaluate(
        async ({ sessionId, input }) =>
          (window as unknown as { jieyuDesktop: DesktopReadHost }).jieyuDesktop.desktopCall(
            sessionId,
            'assets.purge',
            input,
          ),
        { sessionId, input: request(records[1]!.id) },
      );
      expect(failed).toMatchObject({ state: 'failed', fileRemoved: false });
      expect(existsSync(join(project, 'attachments/objects', records[1]!.digest))).toBe(true);
      await app.evaluate((main) => {
        (
          main as unknown as { shell: { trashItem: (file: string) => Promise<void> } }
        ).shell.trashItem = async () => {};
      });
      const unknown = await page.evaluate(
        async ({ sessionId, input }) =>
          (window as unknown as { jieyuDesktop: DesktopReadHost }).jieyuDesktop.desktopCall(
            sessionId,
            'assets.purge',
            input,
          ),
        { sessionId, input: request(records[2]!.id) },
      );
      expect(unknown).toMatchObject({ state: 'unknown', fileRemoved: false });
      await app.evaluate((main) => {
        const original = (globalThis as { assetFlowTrash?: (file: string) => Promise<void> })
          .assetFlowTrash;
        if (original)
          (main as unknown as { shell: { trashItem: typeof original } }).shell.trashItem = original;
      });
      await app.close();
      app = await launch(
        'asset-purge-reopen',
        join(root, 'reopened-profile'),
        undefined,
        undefined,
        locale,
      );
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      page = await app.firstWindow();
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
        .click();
      sessionId = await chosenSessionId(app);
      const reopened = await page.evaluate(
        async ({ sessionId, input, expiredId }) => {
          const host = (window as unknown as { jieyuDesktop: DesktopReadHost }).jieyuDesktop;
          const trash = (await host.desktopCall(sessionId, 'assets.list', {
            deleted: true,
          })) as AssetSnapshot['asset'][];
          const view = await host.desktopCall(sessionId, 'assets.previewPurge', {
            assetId: input.assetId,
          });
          const original = await host.desktopCall(sessionId, 'assets.purge', input);
          let blocked = false;
          try {
            await host.desktopCall(sessionId, 'assets.restore', {
              ...input,
              operationId: 'restore-unknown',
            });
          } catch {
            blocked = true;
          }
          return {
            view,
            original,
            blocked,
            expiredPresent: trash.some(({ id }) => id === expiredId),
          };
        },
        { sessionId, input: request(records[2]!.id), expiredId: records[3]!.id },
      );
      expect(reopened.view).toMatchObject({ canPurge: false, blocker: 'unresolved' });
      expect(reopened.original).toEqual(unknown);
      expect(reopened.blocked).toBe(true);
      expect(reopened.expiredPresent).toBe(false);
      expect(readFileSync(join(project, 'attachments/objects', records[2]!.digest), 'utf8')).toBe(
        'Synthetic purge unknown',
      );
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

for (const locale of ['en-US', 'zh-CN'] as const)
  test(`recycle bin unresolved asset lock ${locale}`, async () => {
    test.skip(!dashboardEnabled, 'Requires Dashboard');
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('desktop flow seed missing');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-asset-purge-flow-')),
      project = join(root, 'project');
    cpSync(seed, project, { recursive: true });
    rmSync(join(project, '.jieyu.lock'), { recursive: true, force: true });
    mkdirSync(join(project, 'attachments/objects'), { recursive: true });
    const deletedAt = new Date(Date.now() - 2 * 86400000).toISOString();
    const db = new Database(join(project, 'project.sqlite'));
    {
      const kind = 'unknown';
      const deletion = deletedAt;
      const deadline = new Date(Date.parse(deletion) + 30 * 86400000).toISOString();
      const bytes = Buffer.from(`Synthetic purge ${kind}`),
        digest = createHash('sha256').update(bytes).digest('hex'),
        id = `purge-${kind}`,
        fileId = `file-${kind}`;
      writeFileSync(join(project, 'attachments/objects', digest), bytes);
      db.prepare(
        "INSERT INTO attachment_files(id,sha256,relpath,byte_size,kind,mime_type,state,created_at) VALUES (?,?,?,?,'document','text/plain','ready',?)",
      ).run(fileId, digest, `attachments/objects/${digest}`, bytes.length, deletedAt);
      db.prepare(
        'INSERT INTO project_assets(id,file_id,display_name,metadata_revision,lifecycle_generation,created_at,updated_at,deleted_at,retain_until,reminder_shown_at) VALUES (?,?,?,2,1,?,?,?,?,?)',
      ).run(id, fileId, `Synthetic ${kind}`, deletedAt, deletedAt, deletion, deadline, null);
    }
    db.close();
    let app = await launch('asset-purge', join(root, 'profile'), undefined, undefined, locale);
    try {
      await stubFolderDialog(app, project);
      await rememberChosenSession(app);
      let page = await app.firstWindow();
      await page
        .locator('main')
        .getByRole('button', { name: /^(Open project…|打开项目…|Open folder|打开文件夹)$/ })
        .click();
      await chosenSessionId(app);

      await app.evaluate((main) => {
        (
          main as unknown as { shell: { trashItem: (file: string) => Promise<void> } }
        ).shell.trashItem = async () => {};
      });
      const enter = async () => {
        await page.locator('.app-left-rail-pane-toggle').waitFor();
        if (await page.getByRole('link', { name: /^(Project|项目)$/ }).count())
          await page.getByRole('link', { name: /^(Project|项目)$/ }).click();
        // The shell appears before startup project restoration has populated its side pane.
        await expect(page.getByRole('button', { name: 'Clip', exact: true })).toBeVisible();
        const pane = page.locator('.app-left-rail-pane-toggle');
        await expect(pane).toBeEnabled();
        if ((await pane.getAttribute('aria-expanded')) === 'false') await pane.click();
        await page.getByRole('button', { name: /^(Recycle bin|回收站)$/ }).click();
      };
      await enter();
      const row = page.locator('.project-center-item').filter({ hasText: 'Synthetic unknown' });
      await row.hover();
      const purge = /^(永久清除|Permanently purge)$/;
      await row.getByRole('button', { name: purge }).click();
      await page.getByRole('dialog').getByRole('button', { name: purge }).click();
      const notice = page
        .getByRole('alert')
        .filter({ hasText: /清除结果尚未确认|Cleanup is unresolved/ });
      await expect(notice).toBeVisible();
      const check = async () => {
        await row.hover();
        await expect(row.getByRole('button', { name: purge })).toBeDisabled();
        await expect(row.getByRole('button', { name: /恢复|Restore/ })).toBeDisabled();
      };
      await check();
      await page.screenshot({ path: test.info().outputPath('cleanup-alert.png'), scale: 'css' });
      await notice.getByRole('button').click();
      await expect(notice).toHaveCount(0);
      await check();
      await page.getByRole('button', { name: /^(List|列表)$/ }).click();
      await check();
      await app.close();
      app = await launch('cleanup-reopen', join(root, 'profile'), undefined, undefined, locale);
      page = await app.firstWindow();
      await enter();
      await expect(
        page.getByRole('alert').filter({ hasText: /清除结果尚未确认|Cleanup is unresolved/ }),
      ).toBeVisible();
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
