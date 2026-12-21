import type Database from 'better-sqlite3';
import { withEditReceipt } from './editReceipts';
import { readHistory, rememberHistoryFrame, withHistoryTransaction } from './sessionHistory';
import { materialTerms } from './materialOptions';
import { writeRelations } from './materialRelations';
import { same } from './participantWriteRelations';
import type { MaterialRelations, MaterialTerm } from './materialTypes';
import type {
  BatchSelection,
  BatchAction,
  BatchRead,
  BatchInput,
  BatchResult,
} from './fieldworkBatchTypes';
import { BatchError, checkBatchInput, checkBatchSelection } from './fieldworkBatchInput';
import {
  requireProject,
  batchScopes,
  currentTarget,
  advance,
  verifyTarget,
} from './fieldworkBatchHistory';

type Db = InstanceType<typeof Database>;
function revisions(terms: MaterialTerm[]) {
  return Object.fromEntries(terms.map((t) => [t.id, t.revision]));
}
export function readFieldworkBatch(db: Db, raw: BatchSelection): BatchRead {
  const { projectId, kind, ids } = checkBatchSelection(raw);
  return db.transaction(() => {
    requireProject(db, projectId);
    return {
      projectId,
      kind,
      targets: ids.map((id) => currentTarget(db, { id, kind }).row),
      termRevisions: revisions(materialTerms(db)),
    };
  })();
}
function values<T>(change?: BatchAction<T>) {
  return change && change.action !== 'keep' ? change.values : [];
}
function validateReferences(db: Db, { patch, termRevisions }: BatchInput) {
  const terms = materialTerms(db);
  const byId = new Map(terms.map((t) => [t.id, t]));
  function check(id: string, kind: MaterialTerm['kind']) {
    const term = byId.get(id);
    if (term?.kind !== kind || term.revision !== termRevisions[id])
      throw new BatchError(
        'TERM_CONFLICT',
        kind === 'role' ? 'patch.people.roles' : 'patch.' + kind + 's',
      );
  }
  for (const person of values(patch.people)) {
    if (db.prepare('SELECT 1 FROM speakers WHERE id=?').get(person.personId) === undefined)
      throw new BatchError('MISSING_PERSON', 'patch.people');
    for (const role of person.roles) check(role, 'role');
  }
  for (const id of values(patch.genres)) check(id, 'genre');
  for (const id of values(patch.keywords)) check(id, 'keyword');
  return revisions(terms);
}
function union(left: string[], right: string[]) {
  return [...new Set([...left, ...right])].sort();
}
function plan(before: MaterialRelations, patch: BatchInput['patch']): MaterialRelations {
  const roles = new Map(before.people.map((p) => [p.personId, p.roles]));
  if (patch.people?.action === 'replace') roles.clear();
  for (const person of values(patch.people))
    roles.set(person.personId, union(roles.get(person.personId) ?? [], person.roles));
  const terms = (key: 'genres' | 'keywords') =>
    patch[key]?.action === 'replace' ? patch[key].values : union(before[key], values(patch[key]));
  return {
    people: [...roles.keys()].sort().map((personId) => ({ personId, roles: roles.get(personId)! })),
    genres: terms('genres'),
    keywords: terms('keywords'),
  };
}
function commit(db: Db, sessionId: string, input: BatchInput): BatchResult {
  const { projectId, kind, operationId, patch } = input;
  const termRevisions = validateReferences(db, input);
  const selection = input.targets.map((basis) => {
    const target = { kind, id: basis.id };
    const { row, side } = currentTarget(db, target);
    if (row.expectedGeneration !== basis.expectedGeneration)
      throw new BatchError('STALE_GENERATION', 'expectedGeneration', target);
    if (row.expectedRevision !== basis.expectedRevision)
      throw new BatchError('STALE_REVISION', 'expectedRevision', target);
    return { basis, target, side, before: row.relations, after: plan(row.relations, patch) };
  });
  batchScopes(
    db,
    selection.filter((t) => same(t.before, t.after)).map((t) => t.target),
  );
  const changes = selection.filter((t) => !same(t.before, t.after));
  const scopes = batchScopes(
    db,
    changes.map((t) => t.target),
  );
  const written = changes.map(({ target, after, before, basis }) => {
    const material = writeRelations(db, target, {
      ...after,
      newPeople: [],
      newTerms: [],
      termRevisions,
    });
    if (!same(before, material.before)) throw Error('fieldwork target is stale');
    advance(db, target, basis);
    return material;
  });
  const targets = changes.map(({ basis, side, target, after }, i) => {
    const stored = verifyTarget(db, target, basis, side, after);
    return {
      ...basis,
      expectedRevision: stored.row.expectedRevision,
      before: side,
      after: stored.side,
      material: written[i]!,
    };
  });
  let frameId: string | null = null;
  if (targets.length > 0) {
    rememberHistoryFrame(
      sessionId,
      { kind: 'fieldworkBatch', undo: { projectId, targets, scopes } },
      scopes,
      { operationId },
    );
    frameId = readHistory().books.get(sessionId)!.get(scopes[0]!)!.undo.at(-1)!.frameId;
  }
  const changed = targets.map(({ id, expectedRevision, expectedGeneration }) => ({
    id,
    expectedRevision,
    expectedGeneration,
  }));
  return {
    projectId,
    kind,
    changed,
    frameId,
    selectedCount: selection.length,
    changedCount: changed.length,
  };
}
export function editFieldworkBatch(db: Db, sessionId: string, raw: BatchInput): BatchResult {
  const input = checkBatchInput(raw);
  return withHistoryTransaction(db, () => {
    requireProject(db, input.projectId);
    return withEditReceipt(
      db,
      {
        operationId: input.operationId,
        kind: 'fieldworkBatch',
        payload: { ...input },
        manuscriptId: () => null,
      },
      () => commit(db, sessionId, input),
    );
  });
}
