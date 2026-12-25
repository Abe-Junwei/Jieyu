import { sourceAlignmentFlagEnabled } from '../../src/desktop/sourceAlignmentFlag';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { test, expect, type Page } from '@playwright/test';
import type { Manuscript } from '../../src/db/desktop/manuscripts';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import type { Unit } from '../../src/db/desktop/units';
import type { ProjectAssetRow } from '../../src/db/desktop/projectAssets';
import type { SourceAlignment } from '../../src/db/desktop/manuscriptSourceAlignment';
import {
  launch,
  desktopCall,
  stubFolderDialog,
  rememberChosenSession,
  chosenSessionId,
  restoreStartupSession,
} from './project-flow.fixtures';
import { dashboardEnabled } from './desktop-flags';

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`source alignment P1: receipts cancel complete and process reopen ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('Desktop seed required');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-alignment-flow-'));
    const folder = join(root, 'project');
    cpSync(seed, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
    const profile = join(root, 'profile');
    let app = await launch('source-alignment', profile, undefined, undefined, locale);
    const open = async (restarting = false): Promise<{ page: Page; session: string }> => {
      const page = await app.firstWindow();
      if (dashboardEnabled && restarting) {
        return { page, session: await restoreStartupSession(page) };
      }
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      await page
        .locator('main').getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…)$/ })
        .click();
      return { page, session: await chosenSessionId(app) };
    };
    try {
      let { page, session } = await open();
      const assets = await desktopCall<ProjectAssetRow[]>(page, session, 'assets.list', {});
      const original = assets.find((row) => row.display_name === 'clip.wav')!;
      const target = assets.find((row) => row.display_name === 'take.wav')!;
      const manuscript = await desktopCall<Manuscript>(page, session, 'manuscripts.create', {
        title: { und: 'Alignment fixture' },
        assetId: original.id,
      });
      const scopedUrl = await page.evaluate(
        async (input) => {
          const host = (window as unknown as { jieyuDesktop: DesktopReadHost }).jieyuDesktop;
          return host.desktopMediaUrl(input.session, input.mediaId, input.manuscriptId);
        },
        { session, mediaId: original.media_id!, manuscriptId: manuscript.id },
      );
      expect(scopedUrl.url).toMatch(/^jieyu-media:/);
      const layer = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId: manuscript.id,
        key: 'tx',
        name: { und: 'Alignment text' },
        tierType: 'time-aligned',
        contentType: 'transcription',
      });
      const unit = await desktopCall<Unit>(page, session, 'units.create', {
        layerId: layer.id,
        startMs: 100,
        endMs: 200,
        text: 'before',
      });
      const begin = async (operationId: string) => {
        const current = (
          await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {})
        ).find((row) => row.id === manuscript.id)!;
        return desktopCall<SourceAlignment>(page, session, 'manuscripts.beginSourceAlignment', {
          manuscriptId: manuscript.id,
          assetId: target.id,
          expectedLifecycle: current.lifecycleGeneration,
          operationId,
        });
      };
      if (!sourceAlignmentFlagEnabled(process.env.VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED)) {
        await expect(begin('disabled')).rejects.toThrow('source alignment is disabled');
        return;
      }
      const pending = await begin('first-begin');
      const save = {
        manuscriptId: manuscript.id,
        alignmentId: pending.id,
        offsetMs: 100,
        expectedRevision: 0,
        operationId: 'first-save',
      };
      const saved = await desktopCall<SourceAlignment>(
        page,
        session,
        'manuscripts.saveSourceAlignment',
        save,
      );
      expect(await desktopCall(page, session, 'manuscripts.saveSourceAlignment', save)).toEqual(
        saved,
      );
      await desktopCall(page, session, 'units.updateText', {
        unitId: unit.id,
        text: 'pending work',
      });
      const added = await desktopCall<Unit>(page, session, 'units.create', {
        layerId: layer.id,
        startMs: null,
        endMs: null,
        text: 'untimed work',
      });
      await app.close();
      app = await launch('source-alignment-reopen', profile, undefined, undefined, locale);
      ({ page, session } = await open(true));
      const cancelled = await desktopCall<Manuscript>(
        page,
        session,
        'manuscripts.cancelSourceAlignment',
        {
          manuscriptId: manuscript.id,
          alignmentId: pending.id,
          expectedRevision: 1,
          operationId: 'first-cancel',
        },
      );
      expect(cancelled.assetId).toBe(original.id);
      expect(await desktopCall<Unit>(page, session, 'units.get', { id: unit.id })).toMatchObject({
        startMs: 100,
        endMs: 200,
        text: 'pending work',
      });
      expect(await desktopCall<Unit>(page, session, 'units.get', { id: added.id })).toMatchObject({
        startMs: null,
        text: 'untimed work',
      });
      const second = await begin('second-begin');
      await desktopCall(page, session, 'manuscripts.saveSourceAlignment', {
        manuscriptId: manuscript.id,
        alignmentId: second.id,
        expectedRevision: 0,
        offsetMs: 100,
        operationId: 'second-save',
      });
      await desktopCall(page, session, 'manuscripts.completeSourceAlignment', {
        manuscriptId: manuscript.id,
        alignmentId: second.id,
        expectedRevision: 1,
        operationId: 'second-complete',
      });
      for (let cycle = 0; cycle < 3; cycle += 1) {
        await desktopCall(page, session, 'units.undo', { manuscriptId: manuscript.id });
        expect(await desktopCall<Unit>(page, session, 'units.get', { id: unit.id })).toMatchObject({
          startMs: 100,
          endMs: 200,
          text: 'pending work',
        });
        await desktopCall(page, session, 'units.redo', { manuscriptId: manuscript.id });
      }
      await app.close();
      app = await launch(
        'source-alignment-completed-reopen',
        profile,
        undefined,
        undefined,
        locale,
      );
      ({ page, session } = await open(true));
      expect(
        (await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {})).find(
          (row) => row.id === manuscript.id,
        )?.assetId,
      ).toBe(target.id);
      expect(await desktopCall<Unit>(page, session, 'units.get', { id: unit.id })).toMatchObject({
        startMs: 200,
        endMs: 300,
        text: 'pending work',
      });
      expect(await desktopCall<Unit>(page, session, 'units.get', { id: added.id })).toMatchObject({
        startMs: null,
        text: 'untimed work',
      });
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
