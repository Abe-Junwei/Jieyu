import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { fixture, tempFolder } from './historyCoverage.fixture';
import { callDesktopSessionWithVerifiedFiles } from './desktopCall';
import { desktopSessionEpoch } from './projectSession';
import {
  prepareAssetCandidate,
  cancelAssetCandidate,
  describeAssetCandidate,
} from './projectAssetCandidates';
import { markProofCopy } from './participantProofJournal';
import { publishCopy } from './participantProofFiles';
import { assetBytesHash } from './projectAssetFiles';
import { assetContentFile } from './projectAssetContent';
import type { ParticipantDetail, ParticipantEvidence } from './participantTypes';
import type { readHistorySummary } from './historyJump';

function setup() {
  const f = fixture();
  const scope = {
    sessionId: f.sessionId,
    epoch: desktopSessionEpoch(),
    ownerId: 0,
    folder: f.folder,
  };
  const original = tempFolder('jieyu-proof-original-');
  const detail = (id: string | null = null) =>
    f.call<ParticipantDetail>('participants.detail', { id });
  const files = (sub: string) => readdirSync(join(f.folder, 'attachments', sub));
  const select = async (filename = 'proof.txt', bytes = 'sample', owner = 0) => {
    const path = join(original, filename);
    writeFileSync(path, bytes);
    const candidateId = await prepareAssetCandidate(
      { ...scope, sessionId: f.sessionId, epoch: desktopSessionEpoch(), ownerId: owner },
      path,
      () => true,
      async () => ({ status: 'ready', durationSec: 3 }),
    );
    const entry: ParticipantEvidence = {
      assetId: candidateId,
      sha256: assetBytesHash(Buffer.from(bytes)),
      startMs: null,
      endMs: null,
      local: { kind: 'new', candidateId, displayName: 'Statement', sourceText: 'fieldwork' },
    };
    return { path, candidateId, entry };
  };
  const prepare = (evidence: ParticipantEvidence[], id: string | null = null) => {
    const { basis, data } = detail(id);
    const input = {
      id,
      basis,
      operationId: randomUUID(),
      action: 'save',
      data: {
        ...data,
        evidence,
        fields: { ...data.fields, name: 'Witness', pseudonym: id !== null ? 'Changed' : 'Lake' },
      },
    };
    return () =>
      callDesktopSessionWithVerifiedFiles(f.sessionId, 'participants.save', input) as Promise<{
        id: string;
      }>;
  };
  const step = (direction: 'undo' | 'redo') =>
    callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      'history.' + direction,
      f.request(f.projectScope, direction, randomUUID()),
    );
  const summary = () =>
    f.call<ReturnType<typeof readHistorySummary>>('history.readSummary', {
      scopeId: f.projectScope,
    });
  const jump = (frameId: string) => {
    const { epoch, revisions, scopeId } = summary();
    return callDesktopSessionWithVerifiedFiles(f.sessionId, 'history.jump', {
      scopeId,
      epoch,
      revisions,
      target: { kind: 'after', frameId },
      operationId: randomUUID(),
    });
  };
  return { f, scope, detail, files, select, prepare, step, summary, jump };
}

it('rolls back bytes and rows on receipt failure, retries one save, and consumes candidates only on commit', async () => {
  const { f, detail, files, select, prepare, summary, step } = setup();
  const one = await select(),
    two = await select('speech.wav', 'speech');
  const save = prepare([one.entry, two.entry]);
  const initial = summary();
  f.db.exec(
    "CREATE TEMP TRIGGER interrupt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'receipt fault'); END",
  );
  await expect(save()).rejects.toThrow('receipt fault');
  expect(summary()).toEqual(initial);
  expect(files('objects')).toEqual([]);
  expect(files('tmp')).toHaveLength(2);
  expect(detail().assets).toHaveLength(1);
  expect(f.call('participants.directory')).toEqual([]);
  f.db.exec('DROP TRIGGER interrupt');
  const { id } = await save();
  expect(await save()).toEqual({ id });
  expect(summary().rows).toHaveLength(initial.rows.length + 1);
  expect(summary().rows.at(-1)?.people).toMatchObject({
    action: 'create',
    identities: [{ alias: 'Lake', code: 'P001' }],
    proof: 'import',
  });
  expect(files('tmp')).toEqual([]);
  const saved = detail(id).data;
  expect(saved.evidence).toHaveLength(2);
  const paths = saved.evidence.map((e) =>
    join(f.folder, assetContentFile(f.db, e.assetId).relpath),
  );
  expect(paths.every((p) => existsSync(p))).toBe(true);
  expect(JSON.stringify(summary())).not.toMatch(/Statement|fieldwork|Witness|speech.wav/);
  for (const direction of ['undo', 'redo'] as const) {
    f.db.exec(
      "CREATE TEMP TRIGGER interrupt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'history fault'); END",
    );
    const before = summary();
    await expect(step(direction)).rejects.toThrow('history fault');
    expect(summary()).toEqual(before);
    expect(paths.map((p) => existsSync(p))).toEqual([direction === 'undo', direction === 'undo']);
    expect(files('tmp')).toHaveLength(direction === 'undo' ? 0 : 2);
    f.db.exec('DROP TRIGGER interrupt');
    await step(direction);
    expect(paths.map((p) => existsSync(p))).toEqual([direction === 'redo', direction === 'redo']);
  }
  f.reopen();
  expect(detail(id).data).toEqual(saved);
  expect(readFileSync(one.path, 'utf8')).toBe('sample');
});

it('requires current scope, unchanged local file and a distinct, explicit duplicate choice', async () => {
  const { f, scope, detail, select, files, prepare, step } = setup();
  const foreign = await select('private.txt', 'other', 1);
  await expect(prepare([foreign.entry])()).rejects.toThrow('participant candidate stale');
  cancelAssetCandidate({ ...scope, ownerId: 1 }, foreign.candidateId);
  const changed = await select();
  writeFileSync(changed.path, 'changed');
  await expect(prepare([changed.entry])()).rejects.toThrow(
    'participant candidate stale ' + changed.candidateId,
  );
  cancelAssetCandidate(scope, changed.candidateId);
  const first = await select('original.txt');
  const second = await select('identical.txt');
  await expect(prepare([first.entry, second.entry])()).rejects.toThrow(
    'participant candidate stale',
  );
  expect(files('objects')).toEqual([]);
  await prepare([first.entry])();
  await expect(prepare([second.entry])()).rejects.toThrow('participant candidate stale');
  const original = describeAssetCandidate(f.db, scope, second.candidateId).duplicates[0]!;
  const reuse: ParticipantEvidence = {
    ...second.entry,
    assetId: original.id,
    local: {
      kind: 'reuse',
      candidateId: second.candidateId,
      assetExpectedRevision: original.metadata_revision,
    },
  };
  const { id } = await prepare([reuse])();
  expect(detail(id).data.evidence[0]?.assetId).toBe(original.id);
  await step('undo');
  expect(f.call('assets.get', { assetId: original.id })).toMatchObject({ asset: original });
  expect(files('objects')).toEqual([first.entry.sha256]);
  expect(files('tmp')).toEqual([]);
  await step('undo');
  expect(files('tmp')).toHaveLength(1);
  await prepare([])();
  expect(files('tmp')).toEqual([]);
  expect(readFileSync(second.path, 'utf8')).toBe('sample');
});

it('jumps past later profile edits, verifies the redo copies, and blocks a shared original without partial replay', async () => {
  const { f, select, prepare, detail, summary, jump, files, step } = setup();
  const start = summary().current!;
  const { id } = await prepare([
    (await select('statement.wav', 'recording')).entry,
    (await select()).entry,
  ])();
  const saved = detail(id).data;
  await prepare(saved.evidence, id)();
  const end = summary().current!;
  await expect(jump(start)).resolves.toMatchObject({ status: 'committed', moved: 2 });
  expect(files('tmp')).toHaveLength(2);
  await expect(jump(end)).resolves.toMatchObject({ status: 'committed', moved: 2 });
  expect(files('tmp')).toEqual([]);
  const assetId = saved.evidence[1]!.assetId;
  f.db
    .prepare(
      "INSERT INTO project_asset_links(id,asset_id,manuscript_id,created_at,updated_at) VALUES('shared',?,?,'now','now')",
    )
    .run(assetId, f.a.scope.slice(11));
  const before = summary();
  await expect(jump(start)).resolves.toMatchObject({
    status: 'blocked',
    reason: 'proofReferenced',
    safeSteps: 1,
  });
  expect(summary()).toEqual(before);
  expect(detail(id).data.fields.pseudonym).toBe('Changed');
  expect(files('tmp')).toEqual([]);
  await step('undo');
  await expect(step('undo')).rejects.toThrow('participant proof referenced');
  f.reopen();
  expect(detail(id).data).toEqual(saved);
  for (const e of saved.evidence) {
    expect(
      assetBytesHash(readFileSync(join(f.folder, assetContentFile(f.db, e.assetId).relpath))),
    ).toBe(e.sha256);
  }
});

it('explains identical originals that are missing or in deleted materials before accepting a draft', async () => {
  const { f, scope, select, prepare, detail } = setup();
  const first = await select();
  const { id } = await prepare([first.entry])();
  const assetId = detail(id).data.evidence[0]!.assetId;
  await prepare([], id)();
  const second = await select('renamed.txt');
  const view = () => describeAssetCandidate(f.db, scope, second.candidateId);
  expect(view().unavailableOriginal).toBeUndefined();
  writeFileSync(join(f.folder, assetContentFile(f.db, assetId).relpath), 'corrupt');
  expect(view()).toMatchObject({ unavailableOriginal: true, unavailableProofIds: [assetId] });
  f.db
    .prepare(
      "UPDATE project_assets SET deleted_at='2026-12-20T00:00:00.000Z',retain_until='2027-02-01T00:00:00.000Z' WHERE id=?",
    )
    .run(assetId);
  f.reopen();
  const again = await select('selected.txt');
  expect(
    describeAssetCandidate(
      f.db,
      { ...scope, sessionId: f.sessionId, epoch: desktopSessionEpoch() },
      again.candidateId,
    ),
  ).toMatchObject({ duplicates: [], unavailableOriginal: true });
});

it('keeps live redo storage on session refresh but expires it when the session ends', async () => {
  const { f, step, select, prepare, detail, files } = setup();
  const { id } = await prepare([(await select()).entry])();
  const saved = detail(id).data;
  await step('undo');
  f.call('reopen');
  expect(files('tmp')).toHaveLength(1);
  await step('redo');
  expect(detail(id).data).toEqual(saved);
  await step('undo');
  f.reopen();
  expect(files('tmp')).toEqual([]);
  expect(f.state(f.projectScope).redo).toEqual([]);
});

it('recovers interrupted publications, keeping registered originals and independently replaced files', async () => {
  const { f, select, prepare, detail, files } = setup();
  const { id } = await prepare([(await select()).entry])();
  const { assetId, sha256 } = detail(id).data.evidence[0]!;
  const live = assetContentFile(f.db, assetId).relpath;
  markProofCopy(f.folder, join(f.folder, live), live, sha256);
  const interrupted = await select('proof.wav', 'speech');
  const relpath = 'media/' + interrupted.entry.sha256 + '.wav';
  // Simulate process loss after publication. Neither transaction callback runs.
  publishCopy(
    f.folder,
    interrupted.path,
    relpath,
    interrupted.entry.sha256,
    () => {},
    () => {},
  );
  const changed = await select('new.txt', 'other');
  const replacement = 'attachments/objects/' + changed.entry.sha256;
  markProofCopy(f.folder, changed.path, replacement, changed.entry.sha256);
  writeFileSync(join(f.folder, replacement), 'other');
  f.reopen();
  expect(files('tmp')).toEqual([]);
  expect(existsSync(join(f.folder, relpath))).toBe(false);
  expect(readFileSync(join(f.folder, live), 'utf8')).toBe('sample');
  expect(readFileSync(join(f.folder, replacement), 'utf8')).toBe('other');
  expect(readFileSync(interrupted.path, 'utf8')).toBe('speech');
});

it('never promotes or revises a protected original during automatic repair or explicit reuse', async () => {
  const { f, scope, prepare, step, detail } = setup();
  const path = join(tempFolder('jieyu-proof-probe-'), 'proof.wav');
  writeFileSync(path, 'speech');
  const candidateId = await prepareAssetCandidate(
    scope,
    path,
    () => true,
    async () => ({ status: 'unavailable' }),
  );
  const sha256 = assetBytesHash(Buffer.from('speech'));
  const { id } = await prepare([
    {
      assetId: candidateId,
      sha256,
      startMs: null,
      endMs: null,
      local: { kind: 'new', candidateId, displayName: 'Test', sourceText: null },
    },
  ])();
  const assetId = detail(id).data.evidence[0]!.assetId;
  const snapshot = f.call<{ asset: { metadata_revision: number } }>('assets.get', { assetId });
  for (const status of ['no-audio', 'ready'] as const) {
    await callDesktopSessionWithVerifiedFiles(
      f.sessionId,
      'assets.catalog',
      {},
      undefined,
      0,
      () => true,
      undefined,
      async () => (status === 'ready' ? { status, durationSec: 2 } : { status }),
    );
  }
  const again = await prepareAssetCandidate(
    scope,
    path,
    () => true,
    async () => ({ status: 'ready', durationSec: 2 }),
  );
  expect(() =>
    f.call('assets.import', {
      candidateId: again,
      choice: { kind: 'reuse', assetId, assetExpectedRevision: snapshot.asset.metadata_revision },
      association: null,
      operationId: randomUUID(),
    }),
  ).toThrow('evidence in use');
  expect(f.call('assets.get', { assetId })).toEqual(snapshot);
  await step('undo');
  expect(existsSync(join(f.folder, 'media', sha256 + '.wav'))).toBe(false);
  await step('redo');
  expect(detail(id).data.evidence[0]?.assetId).toBe(assetId);
});
