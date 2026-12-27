import { afterEach, expect, it } from 'vitest';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { fixture, tempFolder } from '../src/db/desktop/historyCoverage.fixture';
import { image } from '../src/db/desktop/historyCoverage.assets';
import { assetBytesHash } from '../src/db/desktop/projectAssetFiles';
import type { AssetSnapshot } from '../src/db/desktop/projectAssets';
import { callDesktopSessionWithVerifiedFiles } from '../src/db/desktop/desktopCall';
import { closeDesktopSession } from '../src/db/desktop/projectSession';
import { setOperationSink } from '../src/db/desktop/operationTelemetry';
import { storeAttachmentFile } from '../src/db/desktop/attachments';
import { runCli } from '../src/desktop/cli/runCli';
import { startTechLog } from './techLog';

afterEach(() => setOperationSink());

it.each(['failed', 'unknown'] as const)(
  'diagnoses persisted cleanup outcomes: %s',
  async (state) => {
    const f = fixture(),
      logs = tempFolder('cleanup-logs-');
    startTechLog(logs, '1.1.0');
    const trash = async () => {
      if (state === 'failed') throw new Error('private reason');
      return 'unknown' as const;
    };
    const call = (method: string, input: unknown) =>
      callDesktopSessionWithVerifiedFiles(f.sessionId, method, input, trash);
    const assetId = await image(f);
    const request = (operationId: string) => {
      const { asset } = f.call<AssetSnapshot>('assets.get', { assetId });
      return {
        assetId,
        operationId,
        assetExpectedRevision: asset.metadata_revision,
        assetExpectedGeneration: asset.lifecycle_generation,
      };
    };
    f.call('assets.delete', request('delete'));
    expect(await call('assets.purge', request('purge'))).toMatchObject({ state });
    const bytes = Buffer.from('expired'),
      past = '2020-01-01T00:00:00.000Z';
    writeFileSync(join(f.folder, 'gone.wav'), bytes);
    f.db
      .prepare(
        "INSERT INTO media(id,relpath,sha256,filename,duration,created_at,deleted_at,retain_until,reminder_shown_at) VALUES ('gone','gone.wav',?,'gone.wav',1,?,?,?,?)",
      )
      .run(assetBytesHash(bytes), past, past, past, past);
    expect(await call('media.finishCleanup', { id: 'gone', operationId: 'cleanup' })).toMatchObject(
      { state },
    );
    const { fileId } = storeAttachmentFile(f.db, f.folder, {
      kind: 'audio',
      mimeType: 'audio/wav',
      bytes: Buffer.from('clip'),
      operationId: 'clip',
    });
    f.db.prepare("UPDATE attachment_files SET state='cleanup_pending' WHERE id=?").run(fileId);
    expect(await call('attachments.finishCleanup', { fileId })).toMatchObject({
      state: 'cleanup_unknown',
    });
    f.reopen();
    expect(f.db.prepare("SELECT state FROM media_cleanups WHERE id='cleanup'").get()).toEqual({
      state,
    });
    expect(
      f.db
        .prepare(
          "SELECT json_extract(result_json,'$.state') state FROM edit_receipts WHERE operation_id='purge'",
        )
        .get(),
    ).toEqual({ state });
    expect(f.db.prepare('SELECT state FROM attachment_files WHERE id=?').get(fileId)).toEqual({
      state: 'cleanup_unknown',
    });
    closeDesktopSession(f.sessionId);
    const report = runCli(['diagnose', f.folder, '--json'], {
      logs,
      userData: logs,
      version: '1.1.0',
      systemLocale: 'zh-CN',
    });
    expect(report.stdout).not.toContain('private reason');
    const events = JSON.parse(report.stdout).logs;
    for (const method of ['assets.purge', 'media.finishCleanup', 'attachments.finishCleanup']) {
      const outcome = method === 'attachments.finishCleanup' ? 'unknown' : state;
      expect(events.filter((e: { method: string }) => e.method === method)).toEqual([
        expect.objectContaining({
          method,
          outcome,
          ...(outcome === 'failed' ? { category: 'filesystem' } : {}),
        }),
      ]);
    }
  },
);
