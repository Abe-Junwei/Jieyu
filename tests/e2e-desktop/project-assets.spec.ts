import type { AssetCandidateView } from '../../src/db/desktop/projectAssetCandidates';
import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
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
      await page.getByRole('button', { name: /^(Open folder|打开文件夹)$/ }).click();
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
        const ownProject = await call<{ id: string }>('project.get');
        const manuscripts = await call<{ id: string }[]>('manuscripts.list');
        const layers = await call<{ id: string; contentType: string }[]>('layers.list', {
          manuscriptId: manuscripts[0]!.id,
        });
        const layer = layers.find((row) => row.contentType === 'transcription')!;
        const units = await call<{ id: string }[]>('units.list', { layerId: layer.id });
        const base = () => ({
          assetId: current.asset.id,
          assetExpectedRevision: current.asset.metadata_revision,
          operationId: crypto.randomUUID(),
        });
        const targets: AssetTarget[] = [
          { kind: 'project', id: ownProject.id },
          { kind: 'manuscript', id: manuscripts[0]!.id },
          { kind: 'unit', id: units[0]!.id },
          { kind: 'lexeme', id: 'linked-entry' },
        ];
        for (const target of targets)
          current = await call<AssetSnapshot>('assets.link', { ...base(), target });
        const targetCount = current.links.length;
        current = await call<AssetSnapshot>('assets.patch', {
          ...base(),
          patch: {
            displayName: 'Field note / 合成',
            sourceText: 'Synthetic field visit',
            licenseText: 'Ask before sharing',
            accessText: 'Project only',
          },
        });
        const link = current.links.find((row) => row.unit_id === units[0]!.id)!;
        current = await call<AssetSnapshot>('assets.linkPatch', {
          ...base(),
          linkId: link.id,
          linkExpectedRevision: link.revision,
          patch: { purposeNote: 'Segment context', additionalRestriction: 'Anonymize' },
        });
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
        return { targetCount, noteAfterUndo, asset: current.asset, links: current.links };
      }, session);
      expect(result.targetCount).toBe(5);
      expect(result.noteAfterUndo).toBe(null);
      expect(result.asset).toMatchObject({
        display_name: 'Field note / 合成',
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
      await page.getByRole('button', { name: /^(Open folder|打开文件夹)$/ }).click();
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
        const ownProject = await call<{ id: string }>('project.get');
        const input = {
          candidateId: firstCandidate.candidateId,
          operationId: crypto.randomUUID(),
          choice: { kind: 'new', information },
          association: {
            target: { kind: 'project', id: ownProject.id },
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
