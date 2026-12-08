import { test, expect } from '@playwright/test';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { launch, desktopCall, stubFolderDialog } from './project-flow.fixtures';
import type { DesktopReadHost } from '../../src/desktop/projectReadHost';
import type { ProjectOverview } from '../../src/db/desktop/projectOverview';
import type { Unit } from '../../src/db/desktop/units';
import type { Manuscript } from '../../src/db/desktop/manuscripts';
import type { Layer } from '../../src/db/desktop/layers';
import type { Media } from '../../src/db/desktop/media';

type HostWindow = Window & { jieyuDesktop: Required<DesktopReadHost> };
for (const locale of ['en-US', 'zh-CN'] as const) {
  test(`1d-1 project overview snapshot ${locale}`, async () => {
    test.setTimeout(120_000);
    const seed = process.env.JIEYU_DESKTOP_FLOW_FOLDER;
    if (!seed) throw new Error('desktop-flow seed missing');
    const root = mkdtempSync(join(tmpdir(), 'jieyu-overview-flow-'));
    const project = join(root, 'project');
    const profile = join(root, 'profile');
    cpSync(seed, project, { recursive: true });
    let app = await launch('overview', profile, undefined, undefined, locale);
    try {
      let page = await app.firstWindow();
      await stubFolderDialog(app, project);
      const choose = () =>
        page.evaluate(() => (window as unknown as HostWindow).jieyuDesktop.chooseDesktopFolder());
      const picked = await choose();
      if (!('sessionId' in picked)) throw new Error('project not opened');
      const sessionId = picked.sessionId;
      const read = () => desktopCall<ProjectOverview>(page, sessionId, 'project.overview', {});
      const name = locale === 'zh-CN' ? '合成统计文稿' : 'Synthetic overview manuscript';
      const manuscript = await desktopCall<Manuscript>(page, sessionId, 'manuscripts.createText', {
        title: { und: name },
        operationId: randomUUID(),
      });
      const layer = await desktopCall<Layer>(page, sessionId, 'layers.create', {
        manuscriptId: manuscript.id,
        key: 'tx',
        name: { und: 'Synthetic transcription' },
        tierType: 'time-aligned',
        contentType: 'transcription',
      });
      const unit = await desktopCall<Unit>(page, sessionId, 'units.create', {
        layerId: layer.id,
        startMs: null,
        endMs: null,
        text: 'saved',
        operationId: randomUUID(),
      });
      const summary = (result: ProjectOverview) =>
        result.manuscripts.find((item) => item.id === manuscript.id)!;
      const original = await read();
      expect(summary(original)).toMatchObject({
        kind: 'text',
        progress: { filled: 1, total: 1, percent: 100 },
      });
      await desktopCall(page, sessionId, 'units.updateText', {
        unitId: unit.id,
        text: '',
        operationId: randomUUID(),
      });
      expect(summary(await read()).progress).toMatchObject({ filled: 0, total: 1, percent: 0 });
      await desktopCall(page, sessionId, 'units.undo', {
        manuscriptId: manuscript.id,
        operationId: randomUUID(),
      });
      expect(summary(await read()).progress).toMatchObject({ filled: 1, total: 1 });
      writeFileSync(join(project, 'synthetic-overview.wav'), '');
      const media = await desktopCall<Media>(page, sessionId, 'media.create', {
        relpath: 'synthetic-overview.wav',
        sha256: createHash('sha256').update('').digest('hex'),
        duration: 12,
      });
      for (const title of ['A', 'B'])
        await desktopCall(page, sessionId, 'manuscripts.create', {
          title: { und: title },
          mediaId: media.id,
        });
      const beforeMissing = await read();
      rmSync(join(project, 'synthetic-overview.wav'));
      const missing = await read();
      expect(missing.recordings.count).toBe(beforeMissing.recordings.count);
      expect(missing.recordings.missing).toBe(beforeMissing.recordings.missing + 1);
      expect(missing.recordings.durationSeconds).toBe(beforeMissing.recordings.durationSeconds);
      expect(
        missing.manuscripts
          .filter((item) => item.recording?.id === media.id)
          .map((item) => item.kind),
      ).toEqual(['recording-transcription', 'recording-transcription']);
      await expect(
        desktopCall(page, sessionId, 'project.overview', { extra: true }),
      ).rejects.toThrow();
      await app.close();
      app = await launch('overview-reopen', profile, undefined, undefined, locale);
      page = await app.firstWindow();
      await stubFolderDialog(app, project);
      const reopened = await choose();
      if (!('sessionId' in reopened)) throw new Error('project not reopened');
      expect(
        await desktopCall<ProjectOverview>(page, reopened.sessionId, 'project.overview', {}),
      ).toEqual(missing);
      await expect(desktopCall(page, sessionId, 'project.overview', {})).rejects.toThrow();
    } finally {
      await app.close();
      rmSync(root, { recursive: true, force: true });
    }
  });
}
