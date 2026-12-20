import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { unzipSync } from 'fflate';
import { expect, it } from 'vitest';
import { restoreDailyBackup, saveDailyProjectBackup } from './dailyBackup';
import { callDesktopSessionWithVerifiedFiles } from './desktopCall';
import { fixture, tempFolder } from './historyCoverage.fixture';
import { openProject } from './openProject';
import { participantData } from './participantRead';
import type { ParticipantDetail, ParticipantEvidence } from './participantTypes';
import { readAssetUses } from './projectAssetAssociations';
import { prepareAssetCandidate } from './projectAssetCandidates';
import { assetContentFile } from './projectAssetContent';
import { assetBytesHash } from './projectAssetFiles';
import {
  exportDesktopJym,
  exportDesktopJyt,
  exportDesktopManuscriptJyt,
  importDesktopJym,
  importDesktopJyt,
} from './projectExchange';
import { desktopSessionEpoch } from './projectSession';

const originals = [
  {
    name: 'signed.png',
    bytes: Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aizsAAAAASUVORK5CYII=',
      'base64',
    ),
    startMs: null,
    endMs: null,
  },
  {
    name: 'spoken.wav',
    bytes: Buffer.from('synthetic proof recording'),
    startMs: 500,
    endMs: 1250,
  },
];
type Fixture = ReturnType<typeof fixture>;

async function prepareProofs(f: Fixture) {
  const source = tempFolder('jieyu-proof-source-');
  const evidence: ParticipantEvidence[] = [];
  for (const { name, bytes, startMs, endMs } of originals) {
    const file = join(source, name);
    writeFileSync(file, bytes);
    const candidateId = await prepareAssetCandidate(
      { sessionId: f.sessionId, epoch: desktopSessionEpoch(), ownerId: 0, folder: f.folder },
      file,
      () => true,
      async () => ({ status: 'ready', durationSec: 2 }),
    );
    evidence.push({
      assetId: candidateId,
      sha256: assetBytesHash(bytes),
      startMs,
      endMs,
      local: { kind: 'new', candidateId, displayName: name, sourceText: null },
    });
  }
  return evidence;
}

async function save(f: Fixture, evidence: ParticipantEvidence[], id: string | null = null) {
  const { basis, data } = f.call<ParticipantDetail>('participants.detail', { id });
  const result = (await callDesktopSessionWithVerifiedFiles(f.sessionId, 'participants.save', {
    operationId: randomUUID(),
    action: 'save',
    basis,
    id,
    data: { ...data, fields: { name: 'Witness' }, evidence },
  })) as { id: string };
  return result.id;
}

function verifyProofs(db: Fixture['db'], folder: string, id: string, withFiles = true) {
  const profile = participantData(db, id);
  expect(profile.fields.name).toBe('Witness');
  expect(profile.evidence).toHaveLength(originals.length);
  for (const { name, bytes, startMs, endMs } of originals) {
    const sha256 = assetBytesHash(bytes);
    const proof = profile.evidence.find((item) => item.sha256 === sha256);
    expect(proof).toEqual({ assetId: expect.any(String), sha256, startMs, endMs });
    const { assetId } = proof!;
    expect(readAssetUses(db, assetId)).toMatchObject({
      snapshot: { asset: { display_name: name, source_text: null } },
      sensitivity: { consentPeople: 1 },
      total: 1,
    });
    expect(
      db.prepare('SELECT category FROM asset_sensitivity WHERE asset_id=?').all(assetId),
    ).toContainEqual({ category: 'consent' });
    const file = assetContentFile(db, assetId);
    expect(file.sha256).toBe(sha256);
    const path = join(folder, file.relpath);
    if (withFiles) expect(readFileSync(path)).toEqual(bytes);
    else expect(existsSync(path)).toBe(false);
  }
  expect(db.pragma('foreign_key_check')).toEqual([]);
  return profile.evidence;
}

function daily(f: Fixture) {
  return {
    db: f.db,
    folder: f.folder,
    backupDir: tempFolder('jieyu-proof-backup-'),
    now: new Date(2026, 11, 20),
  };
}

function verifyRestored(
  restore: (destination: string) => void,
  verify: (db: Fixture['db'], folder: string) => void,
) {
  const destination = tempFolder('jieyu-proof-restore-');
  restore(destination);
  openProject(destination).close();
  const project = openProject(destination);
  try {
    verify(project.db, destination);
  } finally {
    project.close();
  }
}

it('restores local signatures and recording ranges with their sensitive associations through exchange and daily backup', async () => {
  const f = fixture();
  const id = await save(f, await prepareProofs(f));
  const expected = verifyProofs(f.db, f.folder, id);
  f.reopen();
  const verify = (db: Fixture['db'], folder: string, withFiles = true) =>
    expect(verifyProofs(db, folder, id, withFiles)).toEqual(expected);
  verify(f.db, f.folder);
  verifyRestored((dest) => importDesktopJym(dest, exportDesktopJym(f.db, f.folder)), verify);
  verifyRestored(
    (dest) => importDesktopJyt(dest, exportDesktopJyt(f.db)),
    (db, folder) => verify(db, folder, false),
  );

  const backup = daily(f);
  const saved = saveDailyProjectBackup(backup);
  const valid = readFileSync(saved);
  const signature = expected.find((item) => item.startMs === null)!;
  writeFileSync(join(f.folder, assetContentFile(f.db, signature.assetId).relpath), 'damaged');
  expect(() => saveDailyProjectBackup(backup)).toThrow('attachment hash does not match');
  expect(readFileSync(saved)).toEqual(valid);
  verifyRestored(
    (destination) =>
      restoreDailyBackup({ backupDir: backup.backupDir, day: '2026-12-20', destination }),
    verify,
  );
});

function expectNoProofs(bytes: Uint8Array) {
  for (const [path, entry] of Object.entries(unzipSync(bytes))) {
    const body = Buffer.from(entry);
    for (const original of originals) {
      expect(path).not.toContain(assetBytesHash(original.bytes));
      expect(body.includes(original.bytes)).toBe(false);
      expect(body.includes(assetBytesHash(original.bytes))).toBe(false);
      expect(body.includes(original.name)).toBe(false);
    }
  }
}

it('rejects a manuscript using a local proof even after unlink and reopen, while unrelated exports stay clean', async () => {
  const f = fixture();
  const id = await save(f, await prepareProofs(f));
  const { assetId } = participantData(f.db, id).evidence.find((item) => item.startMs === null)!;
  f.call('assets.link', {
    assetId,
    assetExpectedRevision: readAssetUses(f.db, assetId).snapshot.asset.metadata_revision,
    target: { kind: 'manuscript', id: f.a.scope.slice(11) },
    operationId: randomUUID(),
  });
  const share = () => exportDesktopManuscriptJyt(f.db, [f.a.scope.slice(11)]);
  expect(share).toThrow('restricted original');
  expectNoProofs(exportDesktopManuscriptJyt(f.db, [f.b.scope.slice(11)]));
  await save(f, [], id);
  f.reopen();
  expect(participantData(f.db, id).evidence).toEqual([]);
  expect(readAssetUses(f.db, assetId).sensitivity?.consentPeople).toBe(0);
  expect(share).toThrow('restricted original');
});

it('excludes pending and undone proofs from project packages without breaking redo', async () => {
  const f = fixture();
  const check = () => {
    expectNoProofs(exportDesktopJyt(f.db));
    expectNoProofs(exportDesktopJym(f.db, f.folder));
    const backup = daily(f);
    expectNoProofs(readFileSync(saveDailyProjectBackup(backup)));
    return backup;
  };
  const pending = await prepareProofs(f);
  check();
  const id = await save(f, pending);
  const expected = verifyProofs(f.db, f.folder, id);
  f.call('history.undo', f.request(f.projectScope, 'undo', randomUUID()));
  const { backupDir } = check();
  verifyRestored(
    (destination) => restoreDailyBackup({ backupDir, day: '2026-12-20', destination }),
    (db) => {
      expect(() => participantData(db, id)).toThrow('speaker is missing');
      for (const proof of expected) {
        expect(() => assetContentFile(db, proof.assetId)).toThrow('asset is missing');
      }
    },
  );
  f.call('history.redo', f.request(f.projectScope, 'redo', randomUUID()));
  expect(verifyProofs(f.db, f.folder, id)).toEqual(expected);
});
