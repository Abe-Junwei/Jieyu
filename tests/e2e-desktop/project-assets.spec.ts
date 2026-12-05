import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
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
