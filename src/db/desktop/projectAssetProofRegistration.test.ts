import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { registrationProject } from './projectAssetRegistration.fixture';
import { checkParticipantSave } from './desktopInputChecks';
import { withEditReceipt } from './editReceipts';
import { replaySessionHistory } from './historyCommands';
import { participantDetail } from './participantRead';
import type { ParticipantEvidence } from './participantTypes';
import { saveParticipant } from './participantWrite';
import {
  describeAssetCandidate,
  prepareAssetCandidate,
  resetAssetCandidates,
} from './projectAssetCandidates';
import { assetContentFile } from './projectAssetContent';
import { assetBytesHash } from './projectAssetFiles';
import { assertProjectBusinessIntegrity } from './projectIntegrity';
import { bindSessionEdit, expireSessionEdit } from './sessionEdit';
import { historyState, withHistoryTransaction } from './sessionHistory';

afterEach(() => {
  resetAssetCandidates();
  expireSessionEdit();
});

// Synthetic file signatures and WebM video + audio track descriptors. Only duration is stubbed.
const originals = [
  ['photo.png', Buffer.from('89504e470d0a1a0a', 'hex')],
  ['voice.wav', Buffer.from('RIFF0000WAVEfmt ')],
  [
    'clip.webm',
    Buffer.from('1a45dfa3874282847765626d18538067ff1654ae6b8aae83838101ae83838102', 'hex'),
  ],
  ['statement.txt', Buffer.from('statement')],
] as const;

function fixture() {
  const f = registrationProject();
  const sessionId = randomUUID();
  bindSessionEdit(sessionId);
  const scope = { folder: f.folder, sessionId, ownerId: 0, epoch: 1 };
  const detail = (id: string | null) => participantDetail(f.db, sessionId, id);
  async function select([
    filename,
    bytes,
  ]: (typeof originals)[number]): Promise<ParticipantEvidence> {
    const path = join(f.folder, filename);
    writeFileSync(path, bytes);
    const candidateId = await prepareAssetCandidate(
      scope,
      path,
      () => true,
      async () => ({ status: 'ready', durationSec: 2 }),
    );
    expect(describeAssetCandidate(f.db, scope, candidateId).sha256).toBe(assetBytesHash(bytes));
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
    const { scopeId } = f;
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
  const assets = () => f.db.prepare('SELECT id,display_name FROM project_assets ORDER BY id').all();
  return { f, scope, select, detail, prepare, step, assets };
}

it('rolls back a mixed proof save, replays the receipt, and preserves asset IDs on undo, redo and reopen', async () => {
  const { f, select, prepare, detail, step, assets } = fixture();
  const entries = await Promise.all(originals.map(select));
  const save = prepare(entries, 'River');
  f.db.exec(
    "CREATE TEMP TRIGGER fail_proof_receipt BEFORE INSERT ON edit_receipts BEGIN SELECT RAISE(ABORT,'proof receipt fault'); END",
  );
  expect(save).toThrow('proof receipt fault');
  expect(assets()).toEqual([]);
  expect(readdirSync(join(f.folder, 'attachments', 'objects'))).toEqual([]);
  expect(readdirSync(join(f.folder, 'media'))).toEqual([]);
  f.db.exec('DROP TRIGGER fail_proof_receipt');
  const { id } = save();
  expect(save()).toEqual({ id });
  const evidence = detail(id).data.evidence;
  expect(evidence).toHaveLength(originals.length);
  const ids = assets();
  const paths = originals.map(([, bytes]) => {
    const assetId = evidence.find((e) => e.sha256 === assetBytesHash(bytes))!.assetId;
    expect(ids).toContainEqual({ id: assetId, display_name: 'Statement.pdf' });
    return join(f.folder, assetContentFile(f.db, assetId).relpath);
  });
  step('undo');
  expect(assets()).toEqual([]);
  expect(paths.some((p) => existsSync(p))).toBe(false);
  step('redo');
  expect(assets()).toEqual(ids);
  expireSessionEdit();
  f.reopen();
  assertProjectBusinessIntegrity(f.db);
  expect(detail(id).data.evidence).toEqual(evidence);
  expect(assets()).toEqual(ids);
  paths.forEach((path, i) => expect(readFileSync(path)).toEqual(originals[i]![1]));
});

it('does not create another asset for explicit reuse of an existing proof or undoing its second link', async () => {
  const { select, prepare, detail, step, assets } = fixture();
  const first = prepare([await select(originals[0])], 'River')();
  const assetId = detail(first.id).data.evidence[0]!.assetId;
  const before = assets();
  const duplicate = await select(originals[0]);
  const reuse: ParticipantEvidence = {
    ...duplicate,
    assetId,
    local: { kind: 'reuse', candidateId: duplicate.assetId, assetExpectedRevision: 0 },
  };
  const second = prepare([reuse], 'Lake')();
  expect(detail(second.id).data.evidence[0]?.assetId).toBe(assetId);
  expect(assets()).toEqual(before);
  step('undo');
  expect(detail(first.id).data.evidence[0]?.assetId).toBe(assetId);
  expect(assets()).toEqual(before);
});

it('rolls back all proofs on a changed source and allows a fresh selection', async () => {
  const { f, select, prepare, assets } = fixture();
  const entries = [await select(originals[0]), await select(originals[1])];
  const save = prepare(entries, 'Lake');
  writeFileSync(join(f.folder, originals[1][0]), 'bad');
  expect(save).toThrow('stale');
  expect(assets()).toEqual([]);
  expect(readdirSync(join(f.folder, 'attachments', 'objects'))).toEqual([]);
  prepare([entries[0]!, await select(originals[1])], 'Lake')();
  expect(assets()).toHaveLength(2);
});
