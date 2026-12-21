import { randomUUID } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { tempFolder } from './historyCoverage.fixture';
import { setup, webm } from './participantWebmProof.fixture';
import { describeAssetCandidate, prepareAssetCandidate } from './projectAssetCandidates';
import { assetPreviewDuration } from '../../desktop/mediaQualification';
import { assetContentFile } from './projectAssetContent';
import { createDefinition } from './customFields';
import { manuscriptSource } from './manuscriptSource';
import {
  exportDesktopJym,
  importDesktopJym,
  exportDesktopJyt,
  importDesktopJyt,
} from './projectExchange';
import { openProject } from './openProject';
import { saveDailyProjectBackup } from './dailyBackup';
import type { AssetSnapshot } from './projectAssets';
import type { ParticipantEvidence } from './participantTypes';

it.each([true, false])(
  'imports a preview-only WebM interval with the participant, replays and reopens (video=%s)',
  async (video) => {
    const { scope, probe, prepare, read, save, step, interval, verify, f } = setup(video);
    const candidateId = await prepare();
    const candidate = describeAssetCandidate(f.db, scope, candidateId);
    expect(probe).toHaveBeenCalledWith(expect.any(String), expect.any(AbortSignal), video);
    expect(candidate.previewDurationSec).toBe(2.008);
    expect(candidate.mediaQualification).toEqual({ status: 'unsupported-or-damaged' });
    const entry: ParticipantEvidence = {
      ...interval,
      assetId: candidateId,
      local: { kind: 'new', candidateId, displayName: 'Proof', sourceText: null },
    };
    await expect(save({ ...entry, endMs: 2009 })).rejects.toThrow();
    const { id } = await save(entry);
    const assetId = read(id).data.evidence[0]!.assetId;
    const check = () => {
      verify(assetId);
      expect(read(id).data.evidence).toEqual([{ ...interval, assetId }]);
      expect(read(id).assets.find((row) => row.id === assetId)?.durationMs).toBe(2008);
    };
    check();
    await step('undo');
    expect(read().assets.some((row) => row.id === assetId)).toBe(false);
    await step('redo');
    check();
    f.reopen();
    check();
  },
);

it('retains project WebM identity and restrictions on duplicate proof reuse and restores', async () => {
  const { scope, prepare, add, save, interval, verify, f, read, step } = setup();
  const asset = add(await prepare());
  verify(asset.id);
  const duplicate = await prepare();
  expect(describeAssetCandidate(f.db, scope, duplicate).duplicates).toEqual([asset]);
  const entry: ParticipantEvidence = {
    ...interval,
    assetId: asset.id,
    local: {
      kind: 'reuse',
      candidateId: duplicate,
      assetExpectedRevision: asset.metadata_revision,
    },
  };
  const { id } = await save(entry);
  expect(
    f.db.prepare('SELECT count(*) AS n FROM media WHERE sha256=?').get(interval.sha256),
  ).toEqual({ n: 1 });
  await step('undo');
  verify(asset.id);
  await step('redo');
  verify(asset.id);
  f.reopen();
  expect(read(id).data.evidence).toEqual([{ ...interval, assetId: asset.id }]);
  const backup = saveDailyProjectBackup({
    db: f.db,
    folder: f.folder,
    backupDir: tempFolder('webm-backup-'),
    now: new Date('2026-12-22T12:00:00Z'),
  });
  for (const format of ['jyt', 'jym', 'backup']) {
    const root = tempFolder('webm-restore-');
    if (format === 'jyt') importDesktopJyt(root, exportDesktopJyt(f.db));
    else
      importDesktopJym(
        root,
        format === 'backup' ? readFileSync(backup) : exportDesktopJym(f.db, f.folder),
      );
    const opened = openProject(root);
    try {
      expect(() => manuscriptSource(opened.db, asset.id)).toThrow('unavailable');
      const media = assetContentFile(opened.db, asset.id);
      expect(media.durationSec).toBe(2.008);
      if (format !== 'jyt') expect(readFileSync(join(root, media.relpath))).toEqual(webm(true));
    } finally {
      opened.close();
    }
  }
});

it('keeps unknown or unplayable inputs untimed', async () => {
  const invalid = setup(true, Buffer.from('not webm'));
  invalid.add(await invalid.prepare());
  expect(invalid.probe).not.toHaveBeenCalled();
  const s = setup();
  for (const value of [NaN, Infinity, 0, -1]) {
    s.probe.mockResolvedValueOnce(value);
    const id = await s.prepare();
    expect(describeAssetCandidate(s.f.db, s.scope, id).previewDurationSec).toBeUndefined();
  }
});

it.each([true, false])(
  'only explicitly retries an unprotected WebM attachment (protected=%s)',
  async (protectedFile) => {
    const { f, probe, add, prepare, save, verify, step, interval } = setup();
    probe.mockResolvedValueOnce(NaN);
    const asset = add(await prepare());
    expect(asset.media_id).toBeNull();
    if (protectedFile) await save({ ...interval, assetId: asset.id, startMs: null, endMs: null });
    const candidateId = await prepare();
    const retry = () =>
      f.call<AssetSnapshot>('assets.import', {
        candidateId,
        operationId: randomUUID(),
        association: null,
        choice: {
          kind: 'reuse',
          assetId: asset.id,
          assetExpectedRevision: asset.metadata_revision,
        },
      }).asset;
    const check = () => {
      expect(assetContentFile(f.db, asset.id).file).toEqual({
        kind: 'attachment',
        id: asset.file_id,
      });
      expect(
        f.db.prepare('SELECT 1 FROM media WHERE sha256=?').get(interval.sha256),
      ).toBeUndefined();
    };
    if (protectedFile) {
      expect(retry).toThrow('evidence in use');
      check();
      return;
    }
    expect(retry().id).toBe(asset.id);
    verify(asset.id);
    await step('undo');
    check();
    await step('redo');
    f.reopen();
    verify(asset.id);
  },
);

it.each([true, false])(
  'keeps attachment-only workflows when media fields are required (proof=%s)',
  async (proof) => {
    const { f, scope, prepare, add, read, save, interval } = setup();
    const candidateId = await prepare();
    expect(describeAssetCandidate(f.db, scope, candidateId).previewDurationSec).toBe(2.008);
    createDefinition(f.db, {
      targetType: 'media',
      name: { zh: '录制人' },
      fieldType: 'text',
      required: true,
    });
    expect(describeAssetCandidate(f.db, scope, candidateId).previewDurationSec).toBeUndefined();
    let id;
    if (proof) {
      const entry: ParticipantEvidence = {
        ...interval,
        assetId: candidateId,
        local: { kind: 'new', candidateId, displayName: 'Proof', sourceText: null },
      };
      await expect(save(entry)).rejects.toThrow();
      const participant = await save({ ...entry, startMs: null, endMs: null });
      id = read(participant.id).data.evidence[0]!.assetId;
    } else id = add(candidateId).id;
    f.reopen();
    expect(assetContentFile(f.db, id)).toMatchObject({
      file: { kind: 'attachment' },
      durationSec: null,
    });
    expect(f.db.prepare('SELECT 1 FROM media WHERE sha256=?').get(interval.sha256)).toBeUndefined();
  },
);

it.each([
  ['voice.wav', 'ready'],
  ['silent.mp4', 'ready-video-only'],
] as const)(
  'saves qualified %s as whole-file evidence when media fields are required',
  async (name, status) => {
    const bytes = Buffer.from('synthetic ' + name);
    const { f, scope, save, step, read, interval } = setup(false, bytes);
    const source = join(tempFolder('qualified-proof-'), name);
    writeFileSync(source, bytes);
    const candidateId = await prepareAssetCandidate(
      scope,
      source,
      () => true,
      async () => ({ status, durationSec: 2 }),
    );
    const preview = () => describeAssetCandidate(f.db, scope, candidateId);
    expect(preview().mediaQualification).toEqual({ status, durationSec: 2 });
    createDefinition(f.db, {
      targetType: 'media',
      name: { zh: '录制人' },
      fieldType: 'text',
      required: true,
    });
    expect(assetPreviewDuration(preview())).toBeUndefined();
    const proof = { sha256: interval.sha256, startMs: null, endMs: null };
    const { id } = await save({
      ...proof,
      assetId: candidateId,
      local: { kind: 'new', candidateId, displayName: name, sourceText: null },
    });
    const assetId = read(id).data.evidence[0]!.assetId;
    await step('undo');
    expect(read().assets.some((row) => row.id === assetId)).toBe(false);
    await step('redo');
    f.reopen();
    expect(read(id).data.evidence).toEqual([{ ...proof, assetId }]);
    const content = assetContentFile(f.db, assetId);
    expect(content).toMatchObject({ file: { kind: 'attachment' }, durationSec: null });
    expect(readFileSync(join(f.folder, content.relpath))).toEqual(bytes);
    expect(f.db.prepare('SELECT 1 FROM media WHERE sha256=?').get(interval.sha256)).toBeUndefined();
    expect(
      f.db.prepare('SELECT category FROM asset_sensitivity WHERE asset_id=?').get(assetId),
    ).toEqual({ category: 'consent' });
  },
);

it.each([true, false])(
  'only downgrades a qualified asset when registration is needed (existing=%s)',
  async (existing) => {
    const { f, scope, source, add } = setup();
    const prepare = () =>
      prepareAssetCandidate(
        scope,
        source,
        () => true,
        async () => ({ status: 'ready', durationSec: 2 }),
      );
    const original = existing ? add(await prepare()) : null;
    createDefinition(f.db, {
      targetType: 'media',
      name: { zh: '录制人' },
      fieldType: 'text',
      required: true,
    });
    const { id } = add(await prepare());
    f.reopen();
    const { asset } = f.call<AssetSnapshot>('assets.get', { assetId: id });
    expect(asset.media_id).toBe(original?.media_id ?? null);
    expect(asset.media_qualification_status).toBe(existing ? 'ready' : null);
    expect(assetContentFile(f.db, id).file.kind).toBe(existing ? 'media' : 'attachment');
  },
);
