import { sourceAlignmentFlagEnabled } from '../../src/desktop/sourceAlignmentFlag';
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';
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
} from './project-flow.fixtures';

interface Preview {
  previewDigest: string;
  plan: { deleteUnitIds: string[] };
}

for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`source alignment P3: backup complete undo restore ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('Desktop seed required');
    if (!sourceAlignmentFlagEnabled(process.env.VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED)) {
      return;
    }
    const root = mkdtempSync(join(tmpdir(), 'jieyu-alignment-p3-'));
    const folder = join(root, 'project');
    cpSync(seed, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
    const profile = join(root, 'profile');
    let app = await launch('source-alignment-p3', profile, undefined, undefined, locale);
    try {
      let page: Page = await app.firstWindow();
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      await page
        .getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…)$/ })
        .click();
      const session = await chosenSessionId(app);
      const assets = await desktopCall<ProjectAssetRow[]>(page, session, 'assets.list', {});
      const original = assets.find((row) => row.display_name === 'clip.wav')!;
      const target = assets.find((row) => row.display_name === 'take.wav')!;
      const manuscript = await desktopCall<Manuscript>(page, session, 'manuscripts.create', {
        title: { und: 'P3 fixture' },
        assetId: original.id,
      });
      const layer = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId: manuscript.id,
        key: 'tx',
        name: { und: 'P3 text' },
        tierType: 'time-aligned',
        contentType: 'transcription',
      });
      const kept = await desktopCall<Unit>(page, session, 'units.create', {
        layerId: layer.id,
        startMs: 100,
        endMs: 200,
        text: 'kept',
      });
      const doomed = await desktopCall<Unit>(page, session, 'units.create', {
        layerId: layer.id,
        startMs: 0,
        endMs: 50,
        text: 'doomed',
      });
      const current = (await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {})).find(
        (row) => row.id === manuscript.id,
      )!;
      const pending = await desktopCall<SourceAlignment>(
        page,
        session,
        'manuscripts.beginSourceAlignment',
        {
          manuscriptId: manuscript.id,
          assetId: target.id,
          expectedLifecycle: current.lifecycleGeneration,
          operationId: 'p3-begin',
        },
      );
      // A negative offset pushes the first unit before the new audio start.
      await desktopCall(page, session, 'manuscripts.saveSourceAlignment', {
        manuscriptId: manuscript.id,
        alignmentId: pending.id,
        expectedRevision: 0,
        offsetMs: -100,
        operationId: 'p3-save',
      });
      const preview = await desktopCall<Preview>(
        page,
        session,
        'manuscripts.previewSourceAlignmentCompletion',
        { manuscriptId: manuscript.id, alignmentId: pending.id, expectedRevision: 1 },
      );
      expect(preview.plan.deleteUnitIds).toContain(doomed.id);

      const outcome = await page.evaluate(
        async (input) => {
          const h = (window as unknown as { jieyuDesktop: DesktopReadHost }).jieyuDesktop;
          return h.completeSourceAlignmentWithBackup!(input.session, input.body);
        },
        {
          session,
          body: {
            operationId: 'p3-complete',
            manuscriptId: manuscript.id,
            alignmentId: pending.id,
            expectedRevision: 1,
            confirmedDigest: preview.previewDigest,
          },
        },
      );
      expect(outcome.status).toBe('completed');
      const backups = await page.evaluate(
        (s) =>
          (window as unknown as { jieyuDesktop: DesktopReadHost }).jieyuDesktop
            .listSourceAlignmentBackups!(s),
        session,
      );
      expect(backups.backups.map((b) => b.operationId)).toEqual(['p3-complete']);
      expect(await desktopCall(page, session, 'units.get', { id: doomed.id })).toBeNull();

      await desktopCall(page, session, 'units.undo', { manuscriptId: manuscript.id });
      expect(await desktopCall<Unit>(page, session, 'units.get', { id: doomed.id })).toMatchObject({
        text: 'doomed',
      });
      await desktopCall(page, session, 'units.redo', { manuscriptId: manuscript.id });
      expect(await desktopCall(page, session, 'units.get', { id: doomed.id })).toBeNull();
      expect(await desktopCall<Unit>(page, session, 'units.get', { id: kept.id })).toMatchObject({
        text: 'kept',
      });

      // Restore the pre-operation backup into an empty directory, still pending.
      const destination = join(root, 'restored');
      mkdirSync(destination);
      await stubFolderDialog(app, destination);
      await page.getByRole('button', { name: /^(Settings|设置)$/ }).click();
      await page.getByRole('tab', { name: /^(Backups|备份)$/ }).click();
      await page
        .getByRole('combobox', { name: /^(Filter backup types|筛选备份类型)$/ })
        .selectOption('source-alignment');
      await page.getByRole('button', { name: /^(Restore as a copy|恢复为副本)$/ }).click();
      const confirm = page.getByRole('dialog', {
        name: /^(Restore this backup\?|恢复这份备份？)$/,
      });
      await expect(confirm).toContainText('p3-complete');
      await confirm.getByRole('button', { name: /^(Choose empty folder…|选择空文件夹…)$/ }).click();
      await expect(page.locator('.project-center-copy')).toContainText('restored');
      expect(await desktopCall(page, session, 'units.get', { id: doomed.id })).toBeNull();
      await page.getByRole('button', { name: /^(Open restored copy|打开恢复的副本)$/ }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page.locator('.dashboard-current-project')).toContainText('restored');
      await app.close();
      app = await launch('source-alignment-p3-reopened', profile, undefined, undefined, locale);
      page = await app.firstWindow();
      await expect(page.locator('.dashboard-current-project')).toBeVisible();
      const reopened = await page.evaluate(() =>
        (
          window as unknown as {
            jieyuDesktop: { restoreStartupProject(): Promise<{ sessionId: string }> };
          }
        ).jieyuDesktop.restoreStartupProject(),
      );
      const restoredAlignment = await desktopCall<SourceAlignment | null>(
        page,
        reopened.sessionId,
        'manuscripts.readSourceAlignment',
        { manuscriptId: manuscript.id },
      );
      expect(restoredAlignment).toMatchObject({ id: pending.id, offsetMs: -100 });
      expect(
        await desktopCall<Unit>(page, reopened.sessionId, 'units.get', { id: doomed.id }),
      ).toMatchObject({ text: 'doomed' });
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });

  test(`source alignment P3: backup failure waiver and range review ${locale}`, async () => {
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('Desktop seed required');
    if (!sourceAlignmentFlagEnabled(process.env.VITE_DESKTOP_SOURCE_ALIGNMENT_V1_ENABLED)) {
      return;
    }
    const root = mkdtempSync(join(tmpdir(), 'jieyu-alignment-p3-fail-'));
    const folder = join(root, 'project');
    cpSync(seed, folder, { recursive: true });
    rmSync(join(folder, '.jieyu.lock'), { recursive: true, force: true });
    const profile = join(root, 'profile');
    const app = await launch('source-alignment-p3-fail', profile, undefined, undefined, locale);
    const backupDir = join(
      profile,
      'backups',
      createHash('sha256').update(resolve(folder)).digest('hex'),
    );
    try {
      const page: Page = await app.firstWindow();
      await stubFolderDialog(app, folder);
      await rememberChosenSession(app);
      await page
        .getByRole('button', { name: /^(Open folder|打开文件夹|Open project…|打开项目…)$/ })
        .click();
      const session = await chosenSessionId(app);
      const assets = await desktopCall<ProjectAssetRow[]>(page, session, 'assets.list', {});
      const original = assets.find((row) => row.display_name === 'clip.wav')!;
      const target = assets.find((row) => row.display_name === 'take.wav')!;
      const manuscript = await desktopCall<Manuscript>(page, session, 'manuscripts.create', {
        title: { und: 'P3 failure fixture' },
        assetId: original.id,
      });
      const layer = await desktopCall<{ id: string }>(page, session, 'layers.create', {
        manuscriptId: manuscript.id,
        key: 'tx',
        name: { und: 'P3 text' },
        tierType: 'time-aligned',
        contentType: 'transcription',
      });
      const doomed = await desktopCall<Unit>(page, session, 'units.create', {
        layerId: layer.id,
        startMs: 0,
        endMs: 50,
        text: 'doomed',
      });
      const crossing = await desktopCall<Unit>(page, session, 'units.create', {
        layerId: layer.id,
        startMs: 60,
        endMs: 200,
        text: 'crossing',
      });
      const current = (await desktopCall<Manuscript[]>(page, session, 'manuscripts.list', {})).find(
        (row) => row.id === manuscript.id,
      )!;
      const pending = await desktopCall<SourceAlignment>(
        page,
        session,
        'manuscripts.beginSourceAlignment',
        {
          manuscriptId: manuscript.id,
          assetId: target.id,
          expectedLifecycle: current.lifecycleGeneration,
          operationId: 'p3f-begin',
        },
      );
      await desktopCall(page, session, 'manuscripts.saveSourceAlignment', {
        manuscriptId: manuscript.id,
        alignmentId: pending.id,
        expectedRevision: 0,
        offsetMs: -100,
        operationId: 'p3f-save',
      });
      const preview = await desktopCall<Preview>(
        page,
        session,
        'manuscripts.previewSourceAlignmentCompletion',
        { manuscriptId: manuscript.id, alignmentId: pending.id, expectedRevision: 1 },
      );
      expect(preview.plan.deleteUnitIds).toContain(doomed.id);
      const complete = (waiver?: { attemptId: string; failureDigest: string }) =>
        page.evaluate(
          (input) =>
            (window as unknown as { jieyuDesktop: DesktopReadHost }).jieyuDesktop
              .completeSourceAlignmentWithBackup!(input.session, input.body),
          {
            session,
            body: {
              operationId: 'p3f-complete',
              manuscriptId: manuscript.id,
              alignmentId: pending.id,
              expectedRevision: 1,
              confirmedDigest: preview.previewDigest,
              ...(waiver ? { waiver } : {}),
            },
          },
        );

      // An unwritable backup directory makes the pre-deletion backup fail without touching the project.
      chmodSync(backupDir, 0o500);
      const failed = await complete();
      chmodSync(backupDir, 0o700);
      if (failed.status !== 'backup-failed') throw new Error('backup should fail');
      expect(await desktopCall<Unit>(page, session, 'units.get', { id: doomed.id })).toMatchObject({
        text: 'doomed',
      });

      const done = await complete({
        attemptId: failed.attemptId,
        failureDigest: failed.failureDigest,
      });
      expect(done.status).toBe('completed');
      expect((done as { result: { backup: { state: string } } }).result.backup.state).toBe(
        'waived',
      );
      expect(await desktopCall(page, session, 'units.get', { id: doomed.id })).toBeNull();
      const flagged = await desktopCall<Unit>(page, session, 'units.get', { id: crossing.id });
      expect(flagged.sourceRangeReviewRequired).toBe(true);

      const cleared = await desktopCall<{ cleared: boolean }>(
        page,
        session,
        'units.clearSourceRangeReview',
        { unitId: crossing.id, operationId: 'p3f-clear' },
      );
      expect(cleared.cleared).toBe(true);
      expect(
        (await desktopCall<Unit>(page, session, 'units.get', { id: crossing.id }))
          .sourceRangeReviewRequired,
      ).toBe(false);
      await desktopCall(page, session, 'units.undo', { manuscriptId: manuscript.id });
      expect(
        (await desktopCall<Unit>(page, session, 'units.get', { id: crossing.id }))
          .sourceRangeReviewRequired,
      ).toBe(true);
    } finally {
      try {
        chmodSync(backupDir, 0o700);
      } catch {
        // directory may not exist if setup failed early
      }
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
