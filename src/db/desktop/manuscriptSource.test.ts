import { saveDailyProjectBackup, restoreDailyBackup } from './dailyBackup';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { callDesktopFixture as call } from '../../test/desktopLayerFixture';
import { declareFixtureRoles } from '../../test/desktopConfiguredFixture';
import { openDesktopSession, requireDesktopSession, resetDesktopSessions } from './projectSession';
import { getManuscript, type Manuscript } from './manuscripts';
import { registerProjectAsset } from './projectAssets';
import { readAssetUses } from './projectAssetAssociations';
import { createConfiguredManuscript } from './projectCreation';
import {
  exportDesktopJym,
  exportDesktopManuscriptJyt,
  importDesktopJym,
  importDesktopJyt,
} from './projectExchange';
import { openProject } from './openProject';
const roots: string[] = [];
afterEach(() => {
  resetDesktopSessions();
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});
const directory = () => {
  const dir = mkdtempSync(join(tmpdir(), 'jieyu-source-'));
  roots.push(dir);
  return dir;
};
function fixture() {
  const folder = directory();
  const { sessionId } = openDesktopSession(folder, [folder]);
  const db = requireDesktopSession(sessionId).db;
  const source = (name: string, bytes: string) => {
    writeFileSync(join(folder, name), bytes);
    const media = call(sessionId, 'media.create', {
      relpath: name,
      filename: name,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      duration: 5,
    }) as { id: string };
    const asset = (
      db.prepare('SELECT id FROM project_assets WHERE media_id=?').get(media.id) as { id: string }
    ).id;
    return { mediaId: media.id, assetId: asset };
  };
  const a = source('first.wav', 'first');
  const second = registerProjectAsset(
    db,
    { kind: 'media', id: a.mediaId },
    'Same bytes, independent record',
  );
  db.prepare("UPDATE project_assets SET media_qualification_status='ready' WHERE id=?").run(second);
  const b = source('different.wav', 'different');
  const make = (assetId: string | null) =>
    call(sessionId, 'manuscripts.create', {
      title: { und: 'Synthetic source' },
      assetId,
    }) as Manuscript;
  const attach = (id: string, assetId: string) => {
    const preview = call(sessionId, 'manuscripts.attachMediaPreview', { id, assetId }) as {
      baseline: string;
    };
    return call(sessionId, 'manuscripts.attachMedia', {
      id,
      assetId,
      baseline: preview.baseline,
    }) as Manuscript;
  };
  return { folder, db, sessionId, a, b, second, make, attach };
}
it('keeps two selected asset identities through creation receipts, process-equivalent reopen, selected and full packages', () => {
  const f = fixture();
  const first = f.make(f.a.assetId),
    second = f.make(f.second);
  declareFixtureRoles(f.db);
  const metadata = call(f.sessionId, 'manuscripts.metadata.get', { id: first.id }) as {
    objectLanguages: { languageId: string }[];
    workingLanguages: { languageId: string }[];
  };
  // Only the actual configured fields cross the operation contract.
  const { objectLanguages, workingLanguages } = metadata;
  const input = {
    encodingVersion: 1,
    operationId: 'source-create',
    title: { und: 'Configured source' },
    mode: 'recording',
    assetId: f.second,
    layerName: { und: 'Original' },
    defaultLanguageId: objectLanguages[0]!.languageId,
    objectLanguages,
    workingLanguages,
    fieldValues: {},
    layerFieldValues: {},
  };
  const configured = createConfiguredManuscript(f.db, input, undefined, f.folder);
  expect(createConfiguredManuscript(f.db, input, undefined, f.folder)).toEqual(configured);
  expect(f.db.prepare('SELECT count(*) AS n FROM model_runs').get()).toEqual({ n: 0 });
  expect(
    readAssetUses(f.db, f.a.assetId)
      .entries.filter((x) => x.origin === 'recording')
      .map((x) => x.id),
  ).toEqual([first.id]);
  expect(
    readAssetUses(f.db, f.second)
      .entries.filter((x) => x.origin === 'recording')
      .map((x) => x.id)
      .sort(),
  ).toEqual([second.id, configured.manuscript.id].sort());
  for (const [bytes, restore] of [
    [exportDesktopJym(f.db, f.folder), importDesktopJym],
    [exportDesktopManuscriptJyt(f.db, [second.id]), importDesktopJyt],
  ] as const) {
    const folder = directory();
    restore(folder, bytes);
    const opened = openProject(folder);
    expect(getManuscript(opened.db, second.id)).toMatchObject({
      assetId: f.second,
      mediaId: f.a.mediaId,
    });
    opened.close();
  }
  const backupDir = directory();
  saveDailyProjectBackup({
    db: f.db,
    folder: f.folder,
    backupDir,
    now: new Date('2026-12-06T12:00:00'),
  });
  const backupDestination = directory();
  restoreDailyBackup({ backupDir, day: '2026-12-06', destination: backupDestination });
  const restored = openProject(backupDestination);
  expect(getManuscript(restored.db, second.id)).toMatchObject({
    assetId: f.second,
    mediaId: f.a.mediaId,
  });
  restored.close();
  const folder = f.folder;
  resetDesktopSessions();
  const reopened = openDesktopSession(folder, [folder]);
  const db = requireDesktopSession(reopened.sessionId).db;
  expect(getManuscript(db, first.id)).toMatchObject({ assetId: f.a.assetId, mediaId: f.a.mediaId });
  expect(getManuscript(db, second.id)).toMatchObject({ assetId: f.second, mediaId: f.a.mediaId });
  expect(
    db
      .prepare('PRAGMA table_info(manuscripts)')
      .all()
      .map((x) => (x as { name: string }).name),
  ).toContain('asset_id');
  expect(
    db
      .prepare('PRAGMA table_info(manuscripts)')
      .all()
      .map((x) => (x as { name: string }).name),
  ).not.toContain('media_id');
});
it('rechecks source qualification, lifecycle and actual bytes on submit; ambiguous media cannot select a record', () => {
  const f = fixture();
  expect(() =>
    call(f.sessionId, 'manuscripts.create', { title: { und: 'Ambiguous' }, mediaId: f.a.mediaId }),
  ).toThrow('ambiguous');
  expect(() => f.make('missing')).toThrow('unavailable');
  f.db
    .prepare("UPDATE project_assets SET media_qualification_status='unavailable' WHERE id=?")
    .run(f.b.assetId);
  expect(() => f.make(f.b.assetId)).toThrow('unavailable');
  f.db
    .prepare(
      "UPDATE project_assets SET media_qualification_status='ready',deleted_at=?,retain_until=? WHERE id=?",
    )
    .run('2026-12-01T00:00:00.000Z', '2026-12-31T00:00:00.000Z', f.b.assetId);
  expect(() => f.make(f.b.assetId)).toThrow('unavailable');
  const draft = f.make(null);
  const layer = call(f.sessionId, 'layers.create', {
    manuscriptId: draft.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const paragraph = call(f.sessionId, 'units.create', {
    layerId: layer.id,
    startMs: null,
    endMs: null,
    text: 'preserved body',
  }) as { id: string };
  const before = call(f.sessionId, 'units.get', { id: paragraph.id });
  const preview = call(f.sessionId, 'manuscripts.attachMediaPreview', {
    id: draft.id,
    assetId: f.a.assetId,
  }) as { baseline: string };
  expect(call(f.sessionId, 'units.get', { id: paragraph.id })).toEqual(before);
  // A preview (or cancellation) never writes a source.
  expect(getManuscript(f.db, draft.id)?.assetId).toBeNull();
  writeFileSync(join(f.folder, 'first.wav'), 'changed');
  expect(() =>
    call(f.sessionId, 'manuscripts.attachMedia', {
      id: draft.id,
      assetId: f.a.assetId,
      baseline: preview.baseline,
    }),
  ).toThrow('corrupt');
  expect(getManuscript(f.db, draft.id)?.assetId).toBeNull();
  expect(call(f.sessionId, 'units.get', { id: paragraph.id })).toEqual(before);
});
it('locks recoverable times but allows untimed text and byte-identical record switches, with identity undo/redo', () => {
  const f = fixture();
  const manuscript = f.make(f.a.assetId);
  const layer = call(f.sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  const unit = call(f.sessionId, 'units.create', {
    layerId: layer.id,
    startMs: null,
    endMs: null,
    text: 'untimed',
  }) as { id: string };
  f.attach(manuscript.id, f.b.assetId);
  f.attach(manuscript.id, f.a.assetId);
  call(f.sessionId, 'units.assignTime', { unitId: unit.id, startMs: 100, endMs: 200 });
  const preview = call(f.sessionId, 'units.clearAlignmentPreview', { unitId: unit.id }) as {
    baseline: string;
  };
  call(f.sessionId, 'units.clearAlignment', { unitId: unit.id, baseline: preview.baseline });
  expect(() => f.attach(manuscript.id, f.b.assetId)).toThrow('locked');
  f.attach(manuscript.id, f.second);
  expect(getManuscript(f.db, manuscript.id)?.assetId).toBe(f.second);
  call(f.sessionId, 'units.undo', { manuscriptId: manuscript.id });
  expect(getManuscript(f.db, manuscript.id)?.assetId).toBe(f.a.assetId);
  call(f.sessionId, 'units.redo', { manuscriptId: manuscript.id });
  expect(getManuscript(f.db, manuscript.id)?.assetId).toBe(f.second);
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  // Memory-only time restoration has gone; persisted unit still has null times.
  const result = call(reopened.sessionId, 'manuscripts.attachMediaPreview', {
    id: manuscript.id,
    assetId: f.b.assetId,
  });
  expect(result).toMatchObject({ assetId: f.b.assetId });
});

it('keeps the source lock for recoverable soft-deleted layers after reopening', () => {
  const f = fixture();
  const manuscript = f.make(f.a.assetId);
  const layer = call(f.sessionId, 'layers.create', {
    manuscriptId: manuscript.id,
    key: 'tx',
    name: { und: 'Text' },
    tierType: 'time-aligned',
    contentType: 'transcription',
  }) as { id: string };
  call(f.sessionId, 'units.create', {
    layerId: layer.id,
    startMs: 100,
    endMs: 200,
    text: 'recoverable',
  });
  f.db
    .prepare(
      "UPDATE layers SET deleted_at='2026-12-06T00:00:00.000Z',retain_until='2027-03-06T00:00:00.000Z' WHERE id=?",
    )
    .run(layer.id);
  expect(() => f.attach(manuscript.id, f.b.assetId)).toThrow('locked');
  resetDesktopSessions();
  const reopened = openDesktopSession(f.folder, [f.folder]);
  expect(() =>
    call(reopened.sessionId, 'manuscripts.attachMediaPreview', {
      id: manuscript.id,
      assetId: f.b.assetId,
    }),
  ).toThrow('locked');
});
