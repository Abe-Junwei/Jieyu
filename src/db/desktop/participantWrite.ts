import type { AssetScope } from './projectAssetCandidates';
import {
  type ProofImport,
  resolveProofs,
  restoreProofImports,
  undoProofImports,
} from './participantProofImport';
import { randomUUID } from 'node:crypto';
import { readProfile } from './speakers';
import { missingFields } from './customFields';
import type Database from 'better-sqlite3';
import { rememberHistoryFrame } from './sessionHistory';
import { getProjectIdentity } from './projectIdentity';

import { participantBasis, participantReferenced, participantRestricted } from './participantRead';
import type { ParticipantSnapshot, ParticipantSave } from './participantTypes';
import { retargetParticipant } from './participantHistory';
import { draft, readState, storeState, type State } from './participantWriteRows';
import {
  applyConsent,
  applyTerms,
  dependencies,
  isConsent,
  provisionRoles,
  same,
  verifyProof,
} from './participantWriteRelations';

type Db = InstanceType<typeof Database>;
export type ParticipantUndo = {
  sessionId: string;
  folder: string;
  id: string;
  before: State | null;
  after: State | null;
  added: ReturnType<typeof provisionRoles>['added'];
  consent: string[];
  imports: ProofImport[];
  proofFiles: ReturnType<typeof verifyProof>[];
  dependencies: ReturnType<typeof dependencies>;
};

function stale(): never {
  throw Error('participant is stale');
}

function checkInputs(
  db: Db,
  folder: string,
  before: ParticipantSnapshot | null,
  after: ParticipantSnapshot | null,
  added: ParticipantUndo['added'],
) {
  const items = [before, after].filter((item): item is ParticipantSnapshot => item !== null);
  const proofFiles = items.flatMap((item) =>
    item.evidence.map((entry) => verifyProof(db, folder, entry)),
  );
  return { proofFiles, dependencies: dependencies(db, items, added) };
}

function checkIntent(db: Db, input: ParticipantSave, prior: ParticipantSnapshot['fields'] | null) {
  if (input.id === null ? input.action !== 'save' : prior === null) stale();
  if (prior && participantRestricted({ accessRights: prior.accessRights ?? null }))
    throw Error('participant is restricted');
  if (participantBasis(db, input.id) !== input.basis) stale();
}

// Only read bytes after checking access. The transaction checks the request
// again since the project can change while the main process hashes a file.
export function participantProofIds(db: Db, input: ParticipantSave) {
  const ids =
    input.action === 'save'
      ? input.data.evidence.filter((e) => e.local?.kind !== 'new').map((e) => e.assetId)
      : [];
  if (input.id !== null) {
    const prior = db
      .prepare('SELECT asset_id FROM speaker_consent_evidence WHERE speaker_id=?')
      .all(input.id) as { asset_id: string }[];
    for (const row of prior) ids.push(row.asset_id);
  }
  if (ids.length > 0 || (input.action === 'save' && input.data.evidence.length > 0))
    checkIntent(db, input, input.id === null ? null : readProfile(db, input.id));
  return ids;
}

// The caller owns the transaction, receipt and transaction-local history book.
export function saveParticipant(
  db: Db,
  sessionId: string | null,
  input: ParticipantSave,
  scope: AssetScope | null,
) {
  if (sessionId === null || scope === null) {
    if (
      sessionId !== null ||
      scope !== null ||
      input.id !== null ||
      input.action !== 'save' ||
      input.data.evidence.length !== 0 ||
      Object.keys(input.data.fields).some((k) => k.startsWith('consent') || k === 'accessRights')
    )
      stale();
  }
  const folder = scope?.folder ?? '';
  const imports: ProofImport[] = [];
  if (!db.inTransaction) stale();
  const id = input.id ?? randomUUID();
  const before = input.id === null ? null : readState(db, id);
  checkIntent(db, input, before?.data.fields ?? null);
  let data: ParticipantSnapshot | null = null;
  let added: ParticipantUndo['added'] = [];
  if (input.action === 'save') {
    const provision = provisionRoles(db, input.data.projectRoles, input.data.newRoles);
    added = provision.added;
    // Do not create a membership row when editing unrelated fields on an old profile.
    const roles =
      before?.data.projectRoles === null && provision.roles.length === 0 ? null : provision.roles;
    data = draft(
      db,
      id,
      before,
      {
        ...input.data,
        evidence: scope === null ? [] : resolveProofs(db, scope, input.data.evidence, imports),
      },
      roles,
    );
    if (
      before &&
      same(before.data.fieldValues, data.fieldValues) &&
      missingFields(db, 'speaker', id).length > 0
    )
      throw Error('speaker is missing a required field');
  } else {
    if (input.action !== 'delete' || sessionId === null) stale();
    if (participantReferenced(db, sessionId, id)) throw Error('participant is referenced');
  }
  if (same(before?.data, data)) return { id };
  const checked = checkInputs(db, folder, before?.data ?? null, data, added);
  if (before && before.data.evidence.some((e) => !isConsent(db, e.assetId))) stale();
  const consent = (data?.evidence ?? [])
    .map((e) => e.assetId)
    .filter((assetId) => !isConsent(db, assetId));
  applyTerms(db, added, true);
  applyConsent(db, consent, true);
  const after = storeState(db, sessionId, id, before, data);
  if (sessionId === null) return { id };
  const undo: ParticipantUndo = {
    sessionId,
    id,
    folder,
    before,
    after,
    added,
    consent,
    imports,
    ...checked,
  };
  rememberHistoryFrame(sessionId, { kind: 'participant', undo: structuredClone(undo) }, [
    `project/${getProjectIdentity(db)!.id}`,
  ]);
  return { id };
}

export function replayParticipant(db: Db, undo: ParticipantUndo, redo: boolean) {
  const { id, sessionId, before, after, added, consent } = undo;
  const current = readState(db, id);
  const target = redo ? after : before;
  if (!db.inTransaction || !same(current, redo ? before : after)) stale();
  if (redo) restoreProofImports(db, undo.folder, undo.imports);
  else
    for (const assetId of consent) {
      if (
        db
          .prepare('SELECT 1 FROM speaker_consent_evidence WHERE asset_id=? AND speaker_id<>?')
          .get(assetId, id) !== undefined
      )
        throw Error('participant proof referenced');
    }
  const checked = checkInputs(db, undo.folder, before?.data ?? null, after?.data ?? null, added);
  if (!same(checked.dependencies, undo.dependencies) || !same(checked.proofFiles, undo.proofFiles))
    stale();
  if (current && current.data.evidence.some((e) => !isConsent(db, e.assetId))) stale();
  if (redo) {
    applyTerms(db, added, true);
    applyConsent(db, consent, true);
  }
  const saved = storeState(db, sessionId, id, current, target?.data ?? null, target?.stamp);
  if (!redo) {
    applyConsent(db, consent, false);
    undoProofImports(db, undo.folder, undo.imports);
    applyTerms(db, added, false);
  }
  if (saved && target) {
    retargetParticipant(db, sessionId, id, redo, target.stamp, saved.stamp);
    if (redo) undo.after = saved;
    else undo.before = saved;
  }
}
