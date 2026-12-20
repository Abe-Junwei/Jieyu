import { randomUUID } from 'node:crypto';
import { callDesktopSessionWithVerifiedFiles } from './desktopCall';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { tempFolder } from './historyCoverage.fixture';
import { setup, webm } from './participantWebmProof.fixture';
import { describeAssetCandidate, prepareAssetCandidate } from './projectAssetCandidates';
import { assetContentFile } from './projectAssetContent';
import { desktopMediaPlayUrl } from './mediaUrl';
import {
  bindDesktopMediaSession,
  resetDesktopMediaGrants,
} from '../../desktop/skeleton/desktopMediaGrant';
import { manuscriptSource } from './manuscriptSource';
import { holdAssetFile, assetFileHeld } from './projectAssetReferences';
import { readProjectOverview } from './projectOverview';

it('undo removes only a newly registered preview clock, allowing a fresh pick and redo', async () => {
  const { f, scope, add, prepare, verify, step, interval } = setup();
  const asset = add(await prepare());
  const count = () =>
    f.db.prepare('SELECT count(*) AS n FROM media WHERE sha256=?').get(interval.sha256);
  await step('undo');
  expect(count()).toEqual({ n: 0 });
  const again = await prepare();
  expect(describeAssetCandidate(f.db, scope, again).unavailableOriginal).toBeUndefined();
  await step('redo');
  verify(asset.id);
  const alias = add(again);
  expect(alias.media_id).toBe(asset.media_id);
  await step('undo');
  expect(count()).toEqual({ n: 1 });
  verify(asset.id);
  const file = assetContentFile(f.db, asset.id).file;
  expect(assetFileHeld(f.db, file, asset.id)).toBe(true);
  const release = holdAssetFile(f.db, file);
  await expect(step('undo')).rejects.toThrow();
  release();
  await step('undo');
  expect(count()).toEqual({ n: 0 });
  await step('redo');
  verify(asset.id);
  await step('redo');
  f.reopen();
  verify(alias.id);
  verify(asset.id);
});

it.each([true, false])(
  'preserves legacy playback without granting new proof file access (managed=%s)',
  async (managed) => {
    const { f, prepare, add, step, save, interval } = setup();
    const relpath = managed ? 'media/legacy.webm' : 'legacy.webm';
    mkdirSync(join(f.folder, 'media'), { recursive: true });
    writeFileSync(join(f.folder, relpath), webm(true));
    const { id } = f.call<{ id: string }>('media.create', {
      relpath,
      sha256: interval.sha256,
      duration: 2.008,
    });
    f.db
      .prepare('UPDATE project_assets SET media_qualification_status=NULL WHERE media_id=?')
      .run(id);
    const check = () => {
      expect(f.call<{ id: string }[]>('media.list').some((m) => m.id === id)).toBe(true);
      bindDesktopMediaSession(f.sessionId);
      try {
        expect(desktopMediaPlayUrl(f.sessionId, id).url).toMatch(/^jieyu-media:/);
      } finally {
        resetDesktopMediaGrants();
      }
    };
    check();
    const alias = add(await prepare());
    expect(alias.media_id).toBe(managed ? id : null);
    if (managed) {
      await save({ ...interval, assetId: alias.id });
      await step('undo');
    } else expect(assetContentFile(f.db, alias.id).file.kind).toBe('attachment');
    expect(() => manuscriptSource(f.db, alias.id)).toThrow('unavailable');
    check();
    await step('undo');
    check();
    await step('redo');
    f.reopen();
    check();
  },
);

it('does not count a preview as a recording or grant playback through an unclassified import', async () => {
  const { f, scope, add, verify, prepare } = setup();
  const overview = () => readProjectOverview(f.db, f.folder).recordings;
  const before = overview();
  const original = add(await prepare());
  expect(overview()).toEqual(before);
  const path = join(tempFolder('misc-'), 'file.bin');
  writeFileSync(path, webm(true));
  const alias = add(await prepareAssetCandidate(scope, path, () => true));
  expect(alias.media_id).toBeNull();
  verify(original.id);
  expect(overview()).toEqual(before);
});

it.each([true, false, 'jump'] as const)(
  'restores an imported proof before its alias and later associations (linked=%s)',
  async (linked) => {
    const { f, prepare, save, read, add, verify, step, interval } = setup();
    const summary = () =>
      f.call<{ epoch: number; current: string; revisions: Record<string, number> }>(
        'history.readSummary',
        { scopeId: f.projectScope },
      );
    const jump = (frameId: string) => {
      const { epoch, revisions } = summary();
      return callDesktopSessionWithVerifiedFiles(f.sessionId, 'history.jump', {
        scopeId: f.projectScope,
        epoch,
        revisions,
        target: { kind: 'after', frameId },
        operationId: randomUUID(),
      });
    };
    const initial = summary().current;
    const candidateId = await prepare();
    const { id } = await save({
      ...interval,
      assetId: candidateId,
      local: { kind: 'new', candidateId, displayName: 'Proof', sourceText: null },
    });
    const original = read(id).data.evidence[0]!.assetId;
    const alias = add(await prepare());
    expect(alias.media_id).toBe(assetContentFile(f.db, original).file.id);
    if (linked !== false) await save({ ...interval, assetId: alias.id });
    const last = summary().current;
    if (linked === 'jump') await expect(jump(initial)).resolves.toMatchObject({ moved: 3 });
    else {
      if (linked) await step('undo');
      await step('undo');
      await step('undo');
    }
    expect(f.db.prepare('SELECT 1 FROM media WHERE sha256=?').get(interval.sha256)).toBeUndefined();
    if (linked === 'jump') await expect(jump(last)).resolves.toMatchObject({ moved: 3 });
    else {
      await step('redo');
      verify(original);
      await step('redo');
      if (linked) await step('redo');
    }
    f.reopen();
    verify(original);
    verify(alias.id);
  },
);
