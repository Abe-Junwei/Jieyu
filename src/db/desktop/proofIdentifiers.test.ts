import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { numberedProject } from '../../test/projectIdentifierFixture';
import { checkParticipantSave } from './desktopInputChecks';
import { withEditReceipt } from './editReceipts';
import { replaySessionHistory } from './historyCommands';
import { participantDetail } from './participantRead';
import type { ParticipantEvidence } from './participantTypes';
import { saveParticipant } from './participantWrite';
import {
  describeAssetCandidate,
  requireAssetCandidate,
  prepareAssetCandidate,
  resetAssetCandidates,
} from './projectAssetCandidates';
import { assetContentFile } from './projectAssetContent';
import { assetBytesHash } from './projectAssetFiles';
import { readNumberState } from './projectIdentifiers';
import { assertProjectBusinessIntegrity } from './projectIntegrity';
import { bindSessionEdit, expireSessionEdit } from './sessionEdit';
import { historyState, withHistoryTransaction } from './sessionHistory';

afterEach(() => {
  resetAssetCandidates();
  expireSessionEdit();
});

// Synthetic file signatures and WebM video + audio track descriptors. Only duration is stubbed.
const originals = [
  ['photo.png', Buffer.from('89504e470d0a1a0a', 'hex'), 'img'],
  ['voice.wav', Buffer.from('RIFF0000WAVEfmt '), 'aud'],
  [
    'clip.webm',
    Buffer.from('1a45dfa3874282847765626d18538067ff1654ae6b8aae83838101ae83838102', 'hex'),
    'vid',
  ],
  ['statement.txt', Buffer.from('statement'), 'res'],
] as const;

function fixture() {
  const f = numberedProject();
  const sessionId = randomUUID();
  bindSessionEdit(sessionId);
  const scope = { folder: f.folder, sessionId, ownerId: 0, epoch: 1 };
  const detail = (id: string | null) => participantDetail(f.db, sessionId, id);
  async function select([
    filename,
    bytes,
    kind,
  ]: (typeof originals)[number]): Promise<ParticipantEvidence> {
    const path = join(f.folder, filename);
    writeFileSync(path, bytes);
    const candidateId = await prepareAssetCandidate(
      scope,
      path,
      () => true,
      async () => ({ status: 'ready', durationSec: 2 }),
    );
    expect(describeAssetCandidate(f.db, scope, candidateId).numberKind).toBe(kind);
    return {
      assetId: candidateId,
      sha256: assetBytesHash(bytes),
      startMs: null,
      endMs: null,
      local: { kind: 'new', candidateId, displayName: 'Statement.pdf', sourceText: null },
    };
  }
  function prepare(evidence: ParticipantEvidence[], alias: string) {
    const { basis, data } = detail(null);
    const input = checkParticipantSave({
      id: null,
      basis,
      operationId: randomUUID(),
      action: 'save',
      data: { ...data, fields: { pseudonym: alias }, evidence },
    });
    return () =>
      withHistoryTransaction(
        f.db,
        () =>
          withEditReceipt(
            f.db,
            {
              operationId: input.operationId,
              kind: 'participantSave',
              payload: { ...input },
              manuscriptId: () => null,
            },
            () => saveParticipant(f.db, sessionId, input, scope),
          ),
        { operationId: input.operationId },
      );
  }
  function step(direction: 'undo' | 'redo') {
    const scopeId = 'project/p';
    const state = historyState(sessionId, scopeId);
    const frameId = state[direction].at(-1)!.frameId;
    return withHistoryTransaction(f.db, () =>
      replaySessionHistory(
        f.db,
        sessionId,
        {
          scopeId,
          frameId,
          revisions: { [scopeId]: state.revision },
          operationId: randomUUID(),
        },
        direction,
      ),
    );
  }
  const numbers = () =>
    f.db.prepare('SELECT id,number_kind,serial FROM project_assets ORDER BY id').all();
  const counts = () =>
    Object.fromEntries(
      (
        f.db.prepare('SELECT kind,high_water FROM identifier_counters').all() as {
          kind: string;
          high_water: number;
        }[]
      ).map((row) => [row.kind, row.high_water]),
    );
  return { f, scope, select, detail, prepare, step, numbers, counts };
}

it('rolls back a mixed proof save, replays the receipt, and preserves original numbers on undo, redo and reopen', async () => {
  const { f, select, prepare, detail, step, numbers, counts } = fixture();
  const entries = await Promise.all(originals.map(select));
  const save = prepare(entries, 'River');
  f.db.exec(
    "CREATE TEMP TRIGGER fail_proof_receipt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'proof receipt fault'); END",
  );
  expect(save).toThrow('proof receipt fault');
  expect(numbers()).toEqual([]);
  expect(counts()).toEqual({ doc: 0, aud: 0, vid: 0, img: 0, res: 0 });
  expect(readNumberState(f.db).locked).toBe(false);
  expect(readdirSync(join(f.folder, 'attachments', 'objects'))).toEqual([]);
  expect(readdirSync(join(f.folder, 'media'))).toEqual([]);
  f.db.exec('DROP TRIGGER fail_proof_receipt');
  const { id } = save();
  expect(save()).toEqual({ id });
  const evidence = detail(id).data.evidence;
  expect(evidence).toHaveLength(originals.length);
  const ids = numbers();
  const paths = originals.map(([, bytes, kind]) => {
    const assetId = evidence.find((e) => e.sha256 === assetBytesHash(bytes))!.assetId;
    expect(ids).toContainEqual({ id: assetId, number_kind: kind, serial: 1 });
    return join(f.folder, assetContentFile(f.db, assetId).relpath);
  });
  const once = { doc: 0, aud: 1, vid: 1, img: 1, res: 1 };
  expect(counts()).toEqual(once);
  step('undo');
  expect(numbers()).toEqual([]);
  expect(paths.some((p) => existsSync(p))).toBe(false);
  expect(counts()).toEqual(once);
  expect(readNumberState(f.db).locked).toBe(true);
  step('redo');
  expect(numbers()).toEqual(ids);
  expect(counts()).toEqual(once);
  expireSessionEdit();
  f.reopen();
  assertProjectBusinessIntegrity(f.db);
  expect(detail(id).data.evidence).toEqual(evidence);
  expect(numbers()).toEqual(ids);
  expect(counts()).toEqual(once);
  paths.forEach((path, i) => expect(readFileSync(path)).toEqual(originals[i]![1]));
});

it('does not allocate for explicit reuse of an existing proof or undoing its second link', async () => {
  const { select, prepare, detail, step, numbers, counts } = fixture();
  const first = prepare([await select(originals[0])], 'River')();
  const assetId = detail(first.id).data.evidence[0]!.assetId;
  const before = numbers();
  const duplicate = await select(originals[0]);
  const reuse: ParticipantEvidence = {
    ...duplicate,
    assetId,
    local: { kind: 'reuse', candidateId: duplicate.assetId, assetExpectedRevision: 0 },
  };
  const second = prepare([reuse], 'Lake')();
  expect(detail(second.id).data.evidence[0]?.assetId).toBe(assetId);
  expect(numbers()).toEqual(before);
  step('undo');
  expect(detail(first.id).data.evidence[0]?.assetId).toBe(assetId);
  expect(numbers()).toEqual(before);
  expect(counts()).toEqual({ doc: 0, aud: 0, vid: 0, img: 1, res: 0 });
});

it('rolls back all proofs on a stale kind and accepts the same candidate after a new preview', async () => {
  const { f, scope, select, prepare, numbers } = fixture();
  const entries = [await select(originals[0]), await select(originals[1])];
  const candidateId = entries[1]!.assetId;
  const save = prepare(entries, 'Lake');
  requireAssetCandidate(scope, candidateId).previewNumberKind = 'vid';
  expect(save).toThrow('asset number kind changed');
  expect(numbers()).toEqual([]);
  expect(readNumberState(f.db).locked).toBe(false);
  expect(readdirSync(join(f.folder, 'attachments', 'objects'))).toEqual([]);
  expect(readdirSync(join(f.folder, 'media'))).toEqual([]);
  expect(describeAssetCandidate(f.db, scope, candidateId).numberKind).toBe('aud');
  save();
  expect(numbers()).toHaveLength(2);
});
